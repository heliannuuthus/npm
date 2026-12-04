import { Transformer } from "markmap-lib";
import { Markmap } from "markmap-view";
import {
  type App, type TFile, Component, MarkdownRenderer, Modal,
  finishRenderMath, loadMathJax, loadPrism, normalizePath, renderMath, sanitizeHTMLToDom, setTooltip
} from "obsidian";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkDirective from "remark-directive";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import rehypeStringify from "rehype-stringify";
import {
  directiveHandlers,
  remarkCodeImport,
  remarkDirectives,
  remarkMdxImports,
  type ResolveFile,
} from "@heliannuuthus/unified";
import type { Term } from "@heliannuuthus/unified/glossary";
import type { InlineDirectiveMatch } from "./directive-scanner";

export type TermEntry = Pick<Term, "slug" | "title" | "definition" | "aliases">;
declare const BLOG_TERMS: TermEntry[];

const TEXT_COLOR_MAP: Record<string, string> = {
  danger: "text-danger",
  warning: "text-warning",
  success: "text-success",
};

export function buildTermIndex(entries: readonly TermEntry[] = []): Map<string, TermEntry> {
  const index = new Map<string, TermEntry>();
  for (const term of entries) {
    if (!term?.slug) continue;
    index.set(term.slug, term);
    index.set(term.slug.toLowerCase(), term);
    for (const alias of term.aliases ?? []) index.set(alias.toLowerCase(), term);
  }
  return index;
}

const bundledTerms = buildTermIndex(typeof BLOG_TERMS !== "undefined" ? BLOG_TERMS : []);

export function resolveTermEntry(
  slug: string,
  extraTerms?: ReadonlyMap<string, TermEntry>
): TermEntry | undefined {
  if (!slug) return undefined;
  const lower = slug.toLowerCase();
  return (
    extraTerms?.get(slug) ??
    extraTerms?.get(lower) ??
    bundledTerms.get(slug) ??
    bundledTerms.get(lower)
  );
}

export interface MarkdownPreview {
  element: HTMLElement;
  component: Component;
  enhance: () => void;
}

function resolveVaultPath(specifier: string, fromSource?: string): string | null {
  const clean = specifier.split(/[?#]/, 1)[0];
  if (!clean) return null;
  const baseDir = fromSource ? fromSource.split("/").slice(0, -1) : [];
  const parts = clean.startsWith("/") ? [] : baseDir.filter(Boolean);

  for (const part of clean.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.pop()) return null;
    } else {
      parts.push(part);
    }
  }

  return parts.length > 0 ? normalizePath(parts.join("/")) : null;
}

export function createVaultFileResolver(
  app: App,
  onDependency?: (vaultPath: string) => void
): ResolveFile {
  return async (specifier, fromSource) => {
    const vaultPath = resolveVaultPath(specifier, fromSource);
    if (!vaultPath) return undefined;
    onDependency?.(vaultPath);
    const target = app.vault.getFileByPath(vaultPath);
    if (!target) return undefined;
    const content = await app.vault.cachedRead(target);
    return { path: target.path, content };
  };
}

async function renderUnified(
  app: App,
  sourcePath: string,
  source: string,
  wrapperClass: string,
  extraTerms?: ReadonlyMap<string, TermEntry>,
  onDependency?: (vaultPath: string) => void,
  stripTruncate = true
): Promise<MarkdownPreview> {
  const resolveTerm = (slug: string) => resolveTermEntry(slug, extraTerms);
  const resolveFile = createVaultFileResolver(app, onDependency);

  const html = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .use(remarkMdxImports, {
      source: sourcePath,
      resolveFile,
      stripTruncate,
    })
    .use(remarkCodeImport, {
      source: sourcePath,
      resolveFile,
    })
    .use(remarkDirectives({ source: sourcePath, resolveTerm }))
    .use(remarkRehype, {
      allowDangerousHtml: true,
      handlers: directiveHandlers,
    })
    .use(rehypeSlug)
    .use(rehypeStringify, { allowDangerousHtml: true })
    .process(source);

  const element = createDiv({ cls: wrapperClass });
  element.append(sanitizeHTMLToDom(String(html)));
  const component = new Component();

  resolveLinks(app, element, sourcePath);
  for (const island of element.querySelectorAll<HTMLElement>("[data-island]")) {
    const kind = island.dataset.island;
    if (kind === "Tabs" || kind === "Steps") renderSwitchable(island, kind === "Tabs");
    if (kind === "Hint" || kind === "TermPreview") renderInlineInfo(app, island);
  }

  return {
    element,
    component,
    enhance() {
      void renderCodeAndMath(app, element, sourcePath, component).catch((error: unknown) => {
        console.error("Heliannuuthus Unified could not enhance code or math", error);
      });
      for (const island of element.querySelectorAll<HTMLElement>('[data-island="Markmap"]')) {
        const value = island.dataset.value;
        if (value) renderMarkmapInto(island, value, component);
      }
    },
  };
}

export async function renderMarkdown(
  app: App,
  file: TFile,
  source: string,
  extraTerms?: ReadonlyMap<string, TermEntry>,
  onDependency?: (vaultPath: string) => void
): Promise<MarkdownPreview> {
  return renderUnified(
    app,
    file.path,
    source,
    "markdown-rendered heliannuuthus-unified heliannuuthus-unified-page",
    extraTerms,
    onDependency,
    true
  );
}

export async function renderMarkdownFragment(
  app: App,
  sourcePath: string,
  source: string,
  extraTerms?: ReadonlyMap<string, TermEntry>
): Promise<MarkdownPreview> {
  return renderUnified(
    app,
    sourcePath,
    source,
    "heliannuuthus-unified heliannuuthus-unified-block",
    extraTerms,
    undefined,
    false
  );
}

export function createInlineDirectiveElement(
  app: App,
  match: Pick<InlineDirectiveMatch, "name" | "label" | "attrs">,
  extraTerms?: ReadonlyMap<string, TermEntry>,
  contentNodes?: Node[]
): HTMLElement {
  const { name, label, attrs } = match;
  const appendContent = (target: HTMLElement) => {
    if (contentNodes && contentNodes.length > 0) {
      target.append(...contentNodes);
    } else {
      target.setText(label);
    }
  };

  if (name === "text") {
    const classes = ["heliannuuthus-unified-text"];
    if (attrs.type && TEXT_COLOR_MAP[attrs.type]) classes.push(TEXT_COLOR_MAP[attrs.type]);
    if (attrs.align === "center") classes.push("text-center");
    const tag = attrs.strong ? "strong" : attrs.align ? "div" : "span";
    const el = createEl(tag, { cls: classes.join(" ") });
    appendContent(el);
    return el;
  }

  if (name === "hint") {
    const tip = attrs.id || attrs.title || attrs["#"] || "";
    if (!tip) {
      const span = createEl("span", { cls: "heliannuuthus-unified-inline heliannuuthus-unified-hint" });
      appendContent(span);
      return span;
    }
    const button = createEl("button", {
      cls: "heliannuuthus-unified-inline heliannuuthus-unified-hint",
      attr: { type: "button" },
    });
    appendContent(button);
    attachInfoInteraction(app, button, button.textContent || "Hint", tip);
    return button;
  }

  // :term
  const slug = attrs.slug || attrs.id || attrs.class || "";
  const term = resolveTermEntry(slug, extraTerms);
  const definition = term?.definition || "";
  if (definition) {
    const button = createEl("button", {
      cls: "heliannuuthus-unified-inline heliannuuthus-unified-term",
      attr: { type: "button", "data-slug": slug },
    });
    appendContent(button);
    attachInfoInteraction(app, button, term?.title || button.textContent || slug || "Term", definition);
    return button;
  }

  const span = createEl("span", {
    cls: "heliannuuthus-unified-inline heliannuuthus-unified-term",
    attr: { "data-slug": slug },
  });
  appendContent(span);
  if (term?.title || slug) {
    setTooltip(span, term?.title || slug);
  }
  return span;
}

function attachInfoInteraction(app: App, button: HTMLElement, title: string, body: string) {
  setTooltip(button, body);
  button.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const modal = new Modal(app);
    modal.setTitle(title);
    modal.setContent(body);
    modal.open();
  });
}

function renderSwitchable(island: HTMLElement, tabs: boolean) {
  const panels = [...island.querySelectorAll<HTMLElement>(tabs ? ":scope > [data-tab]" : ":scope > [data-step]")];
  if (!panels.length) return;
  const header = tabs ? island.createDiv({ cls: "heliannuuthus-unified-tabs", prepend: true }) : null;
  const bodies: HTMLElement[] = [];
  const buttons = panels.map((panel, index) => {
    const title = tabs ? panel.dataset.tab || "Tab" : panel.dataset.step || `Step ${index + 1}`;
    if (header) {
      bodies.push(panel);
      return header.createEl("button", { text: title, attr: { type: "button" } });
    }
    const body = panel.createDiv({ cls: "heliannuuthus-unified-step-body" });
    while (panel.firstChild !== body) body.append(panel.firstChild!);
    bodies.push(body);
    return panel.createEl("button", {
      text: `${index + 1}. ${title}`,
      cls: "heliannuuthus-unified-step-trigger",
      attr: { type: "button" },
      prepend: true,
    });
  });
  const select = (active: number) => {
    buttons.forEach((button, index) => {
      button.setAttribute("aria-pressed", String(index === active));
      bodies[index].hidden = index !== active;
    });
  };
  buttons.forEach((button, index) =>
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      select(index);
    })
  );
  select(0);
}

function renderInlineInfo(app: App, island: HTMLElement) {
  const { island: kind, tip, slug, termTitle, definition } = island.dataset;
  const variantClass = kind === "TermPreview" ? "heliannuuthus-unified-term" : "heliannuuthus-unified-hint";
  const body = tip || definition;
  if (!body) {
    island.addClass("heliannuuthus-unified-inline", variantClass);
    if (termTitle || slug) setTooltip(island, termTitle || slug || "");
    return;
  }
  const button = createEl("button", {
    cls: `heliannuuthus-unified-inline ${variantClass}`,
    attr: { type: "button" },
  });
  button.append(...island.childNodes);
  island.replaceWith(button);
  attachInfoInteraction(app, button, termTitle || button.textContent || slug || "Details", body);
}

function resolveLinks(app: App, element: HTMLElement, source: string) {
  const absolute = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
  for (const image of element.querySelectorAll<HTMLImageElement>("img[src]")) {
    const src = image.getAttribute("src")!;
    if (absolute.test(src)) continue;
    const path = src.split(/[?#]/, 1)[0];
    const file = app.metadataCache.getFirstLinkpathDest(parseEncoded(path), source);
    const asset = file ?? (path.startsWith("/") ? app.vault.getFileByPath(`public${parseEncoded(path)}`) : null);
    if (asset) image.src = app.vault.getResourcePath(asset);
  }
  element.addEventListener("click", (event) => {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>("a[href]");
    const href = link?.getAttribute("href");
    if (!href || absolute.test(href)) return;
    if (href.startsWith("#")) {
      const id = parseEncoded(href.slice(1));
      const target = [...element.querySelectorAll<HTMLElement>("[id]")].find((node) => node.id === id);
      if (target) {
        event.preventDefault();
        target.scrollIntoView({ block: "start" });
        return;
      }
    }
    event.preventDefault();
    void app.workspace.openLinkText(parseEncoded(href), source, event.metaKey || event.ctrlKey);
  });
}

function parseEncoded(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

async function renderCodeAndMath(app: App, element: HTMLElement, source: string, component: Component) {
  const math = [...element.querySelectorAll<HTMLElement>("code.language-math")];
  const syntax = [...element.querySelectorAll<HTMLElement>("pre > code[class^=language-]")];
  const diagrams = syntax.filter((code) => code.classList.contains("language-mermaid"));
  const codeBlocks = syntax.filter((code) =>
    !code.classList.contains("language-mermaid") && !code.classList.contains("language-math")
  );
  await Promise.all([
    ...diagrams.map(async (code) => {
      const body = code.textContent ?? "";
      let fence = "```";
      while (body.includes(fence)) fence += "`";
      const diagram = createDiv();
      code.parentElement?.replaceWith(diagram);
      await MarkdownRenderer.render(app, `${fence}mermaid\n${body}\n${fence}`, diagram, source, component);
    }),
    (async () => {
      if (!math.length) return;
      await loadMathJax();
      if (!element.isConnected) return;
      for (const code of math) {
        const display = code.classList.contains("math-display");
        const target = display ? code.parentElement ?? code : code;
        target.replaceWith(renderMath(code.textContent ?? "", display));
      }
      await finishRenderMath();
    })(),
    (async () => {
      if (!codeBlocks.length) return;
      const prism = await loadPrism();
      if (element.isConnected) codeBlocks.forEach((code) => prism.highlightElement(code));
    })(),
  ]);
}

export function renderMarkmapInto(container: HTMLElement, source: string, component: Component) {
  const trimmed = source.trim();
  if (!trimmed) return;
  container.addClass("heliannuuthus-unified-markmap");

  let rendered = false;
  const mount = () => {
    if (rendered || !container.isConnected || !container.clientWidth) return;
    rendered = true;
    observer.disconnect();
    try {
      const { root } = new Transformer().transform(trimmed);
      const sanitized = createDiv();
      const nodes = [root];
      for (const node of nodes) {
        sanitized.replaceChildren(sanitizeHTMLToDom(node.content));
        node.content = sanitized.innerHTML;
        nodes.push(...node.children);
      }
      const svg = container.ownerDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
      container.replaceChildren(svg);
      const map = Markmap.create(svg, { autoFit: true }, root);
      component.register(() => map.destroy());
    } catch (error) {
      container.setText(`Unable to render mind map. ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const observer = new ResizeObserver(mount);
  observer.observe(container);
  component.register(() => observer.disconnect());
  requestAnimationFrame(mount);
}
