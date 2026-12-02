import {
  type App,
  type MarkdownPostProcessor,
  type MarkdownPostProcessorContext,
  MarkdownRenderChild,
  type Plugin,
} from "obsidian";
import {
  type DocumentScan,
  parseDirectiveAttrs,
  scanDocument,
  scanInlineDirectives,
} from "./directive-scanner";
import {
  createInlineDirectiveElement,
  renderMarkdownFragment,
  renderMarkmapInto,
  type TermEntry,
} from "./render-markdown";

const SKIP_TAGS = new Set(["CODE", "PRE", "SCRIPT", "STYLE", "SVG", "MATH", "TEXTAREA", "INPUT"]);
const INLINE_QUICK_RE = /:(?:hint|term|text)\[/;
const CROSS_OPEN_RE = /(?:^|[^:\\]):(hint|term|text)\[/g;

export function registerMarkmapCodeBlock(plugin: Plugin) {
  plugin.registerMarkdownCodeBlockProcessor("markmap", (source, el, ctx) => {
    const child = new MarkdownRenderChild(el);
    ctx.addChild(child);
    renderMarkmapInto(el, source, child);
  });
}

function getSliceByLines(text: string, startLine: number, endLine: number): string {
  const lines = text.split(/\r?\n/);
  return lines.slice(startLine, endLine + 1).join("\n");
}

function parseClosingBracketAndAttrs(
  text: string,
  fromIndex: number
): { closeBracket: number; end: number; attrs: Record<string, string> } | null {
  const closeBracket = text.indexOf("]", fromIndex);
  if (closeBracket === -1) return null;

  let end = closeBracket + 1;
  let attrs: Record<string, string> = {};

  if (end < text.length && text[end] === "{") {
    let k = end + 1;
    let quote = "";
    while (k < text.length) {
      const c = text[k];
      if (c === "\\") {
        k += 2;
        continue;
      }
      if (quote) {
        if (c === quote) quote = "";
      } else {
        if (c === '"' || c === "'") quote = c;
        else if (c === "}") break;
      }
      k++;
    }
    if (k < text.length && text[k] === "}") {
      attrs = parseDirectiveAttrs(text.slice(end + 1, k));
      end = k + 1;
    }
  }

  return { closeBracket, end, attrs };
}

function replaceSingleTextNodeDirectives(
  app: App,
  textNode: Text,
  terms: ReadonlyMap<string, TermEntry>
): boolean {
  const data = textNode.data;
  if (!INLINE_QUICK_RE.test(data)) return false;

  const matches = scanInlineDirectives(data);
  if (!matches.length) return false;

  const doc = textNode.ownerDocument;
  const fragment = doc.createDocumentFragment();
  let cursor = 0;

  for (const match of matches) {
    if (match.from > cursor) {
      fragment.append(doc.createTextNode(data.slice(cursor, match.from)));
    }
    fragment.append(createInlineDirectiveElement(app, match, terms));
    cursor = match.to;
  }

  if (cursor < data.length) {
    fragment.append(doc.createTextNode(data.slice(cursor)));
  }

  textNode.replaceWith(fragment);
  return true;
}

function replaceCrossNodeDirectives(
  app: App,
  parent: HTMLElement,
  terms: ReadonlyMap<string, TermEntry>
) {
  let changed = true;
  while (changed) {
    changed = false;
    const children = [...parent.childNodes];

    for (let i = 0; i < children.length; i++) {
      const node = children[i];
      if (node.nodeType !== Node.TEXT_NODE) continue;
      const text = (node as Text).data;

      CROSS_OPEN_RE.lastIndex = 0;
      let openMatch: RegExpExecArray | null = null;
      let candidate: RegExpExecArray | null;
      while ((candidate = CROSS_OPEN_RE.exec(text)) !== null) {
        openMatch = candidate;
      }
      if (!openMatch) continue;

      const colonIdx = openMatch.index + openMatch[0].indexOf(":");
      const name = openMatch[1] as "hint" | "term" | "text";
      const labelStart = colonIdx + 1 + name.length + 1; // right after `[`
      // Only treat as cross-node if `]` is NOT closed in the same text node
      if (text.indexOf("]", labelStart) !== -1) continue;

      // Look ahead for the closing `]` in a later sibling text node
      let closeNodeIdx = -1;
      let closeInfo: { closeBracket: number; end: number; attrs: Record<string, string> } | null = null;
      for (let j = i + 1; j < children.length; j++) {
        const sibling = children[j];
        if (sibling.nodeType !== Node.TEXT_NODE) continue;
        const parsed = parseClosingBracketAndAttrs((sibling as Text).data, 0);
        if (parsed) {
          closeNodeIdx = j;
          closeInfo = parsed;
          break;
        }
      }

      if (closeNodeIdx === -1 || !closeInfo) continue;

      const doc = parent.ownerDocument;
      const beforeOpen = text.slice(0, colonIdx);
      const openingLabelText = text.slice(labelStart);
      const closingNode = children[closeNodeIdx] as Text;
      const closingLabelText = closingNode.data.slice(0, closeInfo.closeBracket);
      const afterClose = closingNode.data.slice(closeInfo.end);

      const contentNodes: Node[] = [];
      if (openingLabelText) contentNodes.push(doc.createTextNode(openingLabelText));
      for (let k = i + 1; k < closeNodeIdx; k++) {
        contentNodes.push(children[k]);
      }
      if (closingLabelText) contentNodes.push(doc.createTextNode(closingLabelText));

      const widget = createInlineDirectiveElement(
        app,
        { name, label: "", attrs: closeInfo.attrs },
        terms,
        contentNodes
      );

      const replacement = doc.createDocumentFragment();
      if (beforeOpen) replacement.append(doc.createTextNode(beforeOpen));
      replacement.append(widget);
      if (afterClose) replacement.append(doc.createTextNode(afterClose));

      parent.insertBefore(replacement, node);
      node.remove();
      closingNode.remove();
      changed = true;
      break;
    }
  }
}

export function enhanceInlineDirectivesInDom(
  app: App,
  root: HTMLElement,
  terms: ReadonlyMap<string, TermEntry>
) {
  if (!INLINE_QUICK_RE.test(root.textContent ?? "")) return;

  const walk = (element: HTMLElement) => {
    if (SKIP_TAGS.has(element.tagName)) return;
    if (element.classList.contains("math") || element.classList.contains("heliannuuthus-unified")) return;

    const children = [...element.childNodes];
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        walk(child as HTMLElement);
      } else if (child.nodeType === Node.TEXT_NODE) {
        replaceSingleTextNodeDirectives(app, child as Text, terms);
      }
    }

    if (INLINE_QUICK_RE.test(element.textContent ?? "")) {
      replaceCrossNodeDirectives(app, element, terms);
    }
  };

  walk(root);
}

class UnifiedFragmentChild extends MarkdownRenderChild {
  private disposed = false;

  constructor(
    containerEl: HTMLElement,
    private readonly app: App,
    private readonly sourcePath: string,
    private readonly source: string,
    private readonly terms: ReadonlyMap<string, TermEntry>
  ) {
    super(containerEl);
  }

  onload(): void {
    void renderMarkdownFragment(this.app, this.sourcePath, this.source, this.terms)
      .then((preview) => {
        if (this.disposed) {
          preview.component.unload();
          return;
        }
        this.addChild(preview.component);
        this.containerEl.replaceChildren(preview.element);
        preview.enhance();
      })
      .catch((error: unknown) => {
        if (this.disposed) return;
        this.containerEl.createEl("p", {
          text: `Unable to render directive. ${error instanceof Error ? error.message : String(error)}`,
        });
      });
  }

  onunload(): void {
    this.disposed = true;
  }
}

export function createReadingViewPostProcessor(
  app: App,
  getTerms: () => ReadonlyMap<string, TermEntry>
): MarkdownPostProcessor {
  let cachedText = "";
  let cachedScan: DocumentScan | null = null;

  const getScan = (text: string): DocumentScan => {
    if (cachedScan && cachedText === text) return cachedScan;
    cachedText = text;
    cachedScan = scanDocument(text);
    return cachedScan;
  };

  return (el: HTMLElement, ctx: MarkdownPostProcessorContext) => {
    if (el.closest(".heliannuuthus-unified")) return;

    const info = ctx.getSectionInfo(el);
    if (info) {
      const scan = getScan(info.text);
      const overlapping = scan.containers.filter(
        (block) => block.startLine <= info.lineEnd && block.endLine >= info.lineStart
      );

      if (overlapping.length > 0) {
        const first = overlapping[0];
        const last = overlapping[overlapping.length - 1];

        if (info.lineStart > first.startLine) {
          if (info.lineEnd <= first.endLine) {
            el.empty();
            el.addClass("heliannuuthus-unified-consumed");
            return;
          }
          // Section starts inside `first` (already rendered) and continues past it
          const tailStart = first.endLine + 1;
          const tailEnd = Math.max(info.lineEnd, last.endLine);
          const slice = getSliceByLines(info.text, tailStart, tailEnd);
          el.empty();
          ctx.addChild(new UnifiedFragmentChild(el, app, ctx.sourcePath, slice, getTerms()));
          return;
        }

        const sliceStart = info.lineStart;
        const sliceEnd = Math.max(info.lineEnd, last.endLine);
        const slice = getSliceByLines(info.text, sliceStart, sliceEnd);
        el.empty();
        ctx.addChild(new UnifiedFragmentChild(el, app, ctx.sourcePath, slice, getTerms()));
        return;
      }
    }

    enhanceInlineDirectivesInDom(app, el, getTerms());
  };
}
