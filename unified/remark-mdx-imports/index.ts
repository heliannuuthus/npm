import { visit } from "../directive-utils";

export interface MarkdownParserHost {
  parse: (document: string) => any;
}

export interface ResolvedFile {
  path: string;
  content: string;
}

export type ResolveFile = (
  specifier: string,
  fromSource?: string
) => ResolvedFile | undefined | Promise<ResolvedFile | undefined>;

export interface RemarkMdxImportsOptions {
  source?: string;
  resolveFile?: ResolveFile;
  /** Strip everything up to and including `<!-- truncate -->` at root (default: true) */
  stripTruncate?: boolean;
}

type MaybePromise<T> = T | Promise<T>;

function isPromiseLike<T>(value: MaybePromise<T>): value is Promise<T> {
  return typeof (value as Promise<T> | undefined)?.then === "function";
}

function maybeThen<T, R>(
  value: MaybePromise<T>,
  fn: (resolved: T) => MaybePromise<R>
): MaybePromise<R> {
  return isPromiseLike(value) ? value.then(fn) : fn(value);
}

function runSequential<T>(
  items: readonly T[],
  step: (item: T, index: number) => MaybePromise<void>
): MaybePromise<void> {
  let i = 0;
  const next = (): MaybePromise<void> => {
    while (i < items.length) {
      const idx = i++;
      const res = step(items[idx], idx);
      if (isPromiseLike(res)) {
        return res.then(next);
      }
    }
  };
  return next();
}

const FRONTMATTER_RE = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/;
const YAML_LINE_RE = /^(?:[ \t]*#.*|[ \t]+.*|-\s.*|[A-Za-z0-9_."'-]+\s*:.*)$/;
const TRUNCATE_COMMENT_RE = /<!--\s*truncate\s*-->/i;
const ESM_IMPORT_STMT_RE =
  /^[ \t]*import\s+(?:type\s+)?(?:([\w*{},\s$]+?)\s+from\s+)?["']([^"'\r\n]+)["'][ \t]*;?[ \t]*(?:\r?\n|$)/;
const MD_EXT_RE = /\.mdx?(?:[?#].*)?$/i;
const HTML_COMMENT_OR_TAG_RE = /<!--[\s\S]*?-->|<([A-Za-z_$][\w$]*)\s*(?:\/>|><\/\1>)/g;

export function stripFrontmatter(raw: string): string {
  if (!raw.startsWith("---")) return raw;
  const match = FRONTMATTER_RE.exec(raw);
  if (!match) return raw;
  const body = match[1] ?? "";
  if (!body.trim()) return raw.slice(match[0].length);
  const lines = body.split(/\r?\n/);
  const valid = lines.every((line) => !line.trim() || YAML_LINE_RE.test(line));
  return valid ? raw.slice(match[0].length) : raw;
}

function extractDefaultBinding(clause: string): string | undefined {
  const trimmed = clause.trim();
  if (!trimmed || trimmed.startsWith("{") || trimmed.startsWith("*")) return undefined;
  const match = /^([A-Za-z_$][\w$]*)(?:\s*,|$)/.exec(trimmed);
  return match?.[1];
}

function consumeEsmImports(
  rawText: string,
  imports: Map<string, string>
): { matched: boolean; remainder: string } {
  let cursor = 0;
  let matched = false;

  while (cursor < rawText.length) {
    const blankMatch = /^[ \t]*\r?\n/.exec(rawText.slice(cursor));
    if (blankMatch) {
      cursor += blankMatch[0].length;
      continue;
    }

    const stmtMatch = ESM_IMPORT_STMT_RE.exec(rawText.slice(cursor));
    if (!stmtMatch) break;

    matched = true;
    const [, clause, specifier] = stmtMatch;
    if (clause && specifier && MD_EXT_RE.test(specifier)) {
      const binding = extractDefaultBinding(clause);
      if (binding) imports.set(binding, specifier);
    }
    cursor += stmtMatch[0].length;
  }

  return { matched, remainder: rawText.slice(cursor) };
}

function getRawNodeText(node: any, rawDoc: string): string {
  const start = node.position?.start?.offset;
  const end = node.position?.end?.offset;
  if (typeof start === "number" && typeof end === "number" && rawDoc) {
    return rawDoc.slice(start, end);
  }
  if (typeof node.value === "string") return node.value;
  if (Array.isArray(node.children) && node.children.every((c: any) => c.type === "text")) {
    return node.children.map((c: any) => c.value).join("");
  }
  return "";
}


function trimInlineEdges(nodes: any[]): any[] {
  const list = [...nodes];
  while (list.length > 0 && list[0].type === "text" && !list[0].value.trim()) {
    list.shift();
  }
  while (
    list.length > 0 &&
    list[list.length - 1].type === "text" &&
    !list[list.length - 1].value.trim()
  ) {
    list.pop();
  }
  return list;
}

function htmlNeedsTransform(value: string, imports: ReadonlyMap<string, string>): boolean {
  if (value.includes("<!--")) return true;
  if (!value.includes("<") || imports.size === 0) return false;
  HTML_COMMENT_OR_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HTML_COMMENT_OR_TAG_RE.exec(value)) !== null) {
    if (match[0].startsWith("<!--")) return true;
    if (match[1] && imports.has(match[1])) return true;
  }
  return false;
}

export function remarkMdxImports(
  this: MarkdownParserHost | void,
  options: RemarkMdxImportsOptions = {}
) {
  const { source, resolveFile, stripTruncate = true } = options;

  const parseMarkdown = (markdown: string): any => {
    if (!this || typeof this.parse !== "function") {
      throw new Error(
        "[remark-mdx-imports] requires a unified processor with a parser (e.g. .use(remarkParse))"
      );
    }
    return this.parse(markdown);
  };

  return (tree: any, file?: any): MaybePromise<void> => {
    const rootSource: string | undefined =
      source || file?.path || file?.history?.[0] || undefined;
    const rootDoc = typeof file?.value === "string" ? file.value : String(file ?? "");
    const initialAncestors = new Set<string>();
    if (rootSource) initialAncestors.add(rootSource);

    const transformTree = (
      currentTree: any,
      rawDoc: string,
      currentSource: string | undefined,
      ancestors: ReadonlySet<string>,
      isRoot: boolean
    ): MaybePromise<void> => {
      if (!Array.isArray(currentTree?.children)) return;

      const imports = new Map<string, string>();

      if (isRoot && stripTruncate) {
        for (let i = 0; i < currentTree.children.length; i++) {
          const node = currentTree.children[i];
          if (node.type === "html" && typeof node.value === "string") {
            const match = TRUNCATE_COMMENT_RE.exec(node.value);
            if (match) {
              const remainder = node.value.slice(match.index + match[0].length);
              if (remainder.trim()) {
                currentTree.children.splice(0, i + 1, { type: "html", value: remainder });
              } else {
                currentTree.children.splice(0, i + 1);
              }
              break;
            }
          } else if (node.type === "paragraph" && Array.isArray(node.children)) {
            let found = false;
            for (let j = 0; j < node.children.length; j++) {
              const inline = node.children[j];
              if (inline.type === "html" && typeof inline.value === "string") {
                const match = TRUNCATE_COMMENT_RE.exec(inline.value);
                if (match) {
                  const afterHtml = inline.value.slice(match.index + match[0].length);
                  const tailInlines = node.children.slice(j + 1);
                  if (afterHtml) {
                    tailInlines.unshift({ type: "html", value: afterHtml });
                  }
                  const trimmed = trimInlineEdges(tailInlines);
                  if (trimmed.length > 0) {
                    currentTree.children.splice(0, i + 1, { type: "paragraph", children: trimmed });
                  } else {
                    currentTree.children.splice(0, i + 1);
                  }
                  found = true;
                  break;
                }
              }
            }
            if (found) break;
          }

          // Preserve ESM imports declared above <!-- truncate -->
          if (node.type === "mdxjsEsm" || node.type === "paragraph") {
            const rawText = getRawNodeText(node, rawDoc);
            if (node.type === "mdxjsEsm" || /^[ \t]*import\s/.test(rawText)) {
              consumeEsmImports(rawText, imports);
            }
          }
        }
      }
      const topChildren: any[] = [];

      for (const child of currentTree.children) {
        if (child.type === "mdxjsEsm") {
          const rawText = getRawNodeText(child, rawDoc);
          consumeEsmImports(rawText, imports);
          continue;
        }

        if (child.type === "paragraph") {
          const rawText = getRawNodeText(child, rawDoc);
          if (/^[ \t]*import\s/.test(rawText)) {
            const { matched, remainder } = consumeEsmImports(rawText, imports);
            if (matched) {
              if (remainder.trim()) {
                const tailTree = parseMarkdown(remainder);
                if (Array.isArray(tailTree?.children)) {
                  topChildren.push(...tailTree.children);
                }
              }
              continue;
            }
          }
        }

        topChildren.push(child);
      }

      currentTree.children = topChildren;

      const partialCache = new Map<string, any[]>();

      const loadPartial = (specifier: string): MaybePromise<any[]> => {
        const cached = partialCache.get(specifier);
        if (cached) return structuredClone(cached);

        if (!resolveFile) {
          console.warn(
            `\x1b[33m⚠ [mdx-imports]\x1b[0m cannot resolve "${specifier}" without resolveFile option` +
              (currentSource ? ` — ${currentSource}` : "")
          );
          partialCache.set(specifier, []);
          return [];
        }

        return maybeThen(resolveFile(specifier, currentSource), (resolved) => {
          if (!resolved) {
            console.warn(
              `\x1b[33m⚠ [mdx-imports]\x1b[0m file not found: "${specifier}"` +
                (currentSource ? ` — from ${currentSource}` : "")
            );
            partialCache.set(specifier, []);
            return [];
          }

          if (ancestors.has(resolved.path)) {
            throw new Error(
              `Circular Markdown import: ${[...ancestors, resolved.path].join(" -> ")}`
            );
          }

          const body = stripFrontmatter(resolved.content);
          const partialTree = parseMarkdown(body);
          const nextAncestors = new Set(ancestors);
          nextAncestors.add(resolved.path);

          return maybeThen(
            transformTree(partialTree, body, resolved.path, nextAncestors, false),
            () => {
              visit(partialTree, (n: any) => {
                if (n === partialTree) return;
                n.data = n.data || {};
                if (!n.data.source) n.data.source = resolved.path;
              });
              const nodes = Array.isArray(partialTree.children) ? partialTree.children : [];
              partialCache.set(specifier, nodes);
              return structuredClone(nodes);
            }
          );
        });
      };

      const expandHtmlValue = (
        value: string,
        asInline: boolean
      ): MaybePromise<Array<{ kind: "partial"; nodes: any[] } | { kind: "html"; node: any }>> => {
        const tokens: Array<{ type: "html"; value: string } | { type: "import"; specifier: string }> =
          [];
        HTML_COMMENT_OR_TAG_RE.lastIndex = 0;
        let lastIndex = 0;
        let match: RegExpExecArray | null;

        while ((match = HTML_COMMENT_OR_TAG_RE.exec(value)) !== null) {
          if (match.index > lastIndex) {
            const chunk = value.slice(lastIndex, match.index);
            if (asInline ? chunk.length > 0 : chunk.trim().length > 0) {
              tokens.push({ type: "html", value: chunk });
            }
          }
          const full = match[0];
          const tagName = match[1];
          if (!full.startsWith("<!--")) {
            const specifier = tagName ? imports.get(tagName) : undefined;
            if (specifier) {
              tokens.push({ type: "import", specifier });
            } else {
              tokens.push({ type: "html", value: full });
            }
          }
          lastIndex = match.index + full.length;
        }

        if (lastIndex < value.length) {
          const tail = value.slice(lastIndex);
          if (asInline ? tail.length > 0 : tail.trim().length > 0) {
            tokens.push({ type: "html", value: tail });
          }
        }

        const out: Array<{ kind: "partial"; nodes: any[] } | { kind: "html"; node: any }> = [];
        return maybeThen(
          runSequential(tokens, (tok) => {
            if (tok.type === "html") {
              out.push({ kind: "html", node: { type: "html", value: tok.value } });
              return;
            }
            return maybeThen(loadPartial(tok.specifier), (nodes) => {
              out.push({ kind: "partial", nodes });
            });
          }),
          () => out
        );
      };

      const expandContainer = (parent: any): MaybePromise<void> => {
        if (!Array.isArray(parent?.children) || parent.children.length === 0) return;

        const nextChildren: any[] = [];

        return maybeThen(
          runSequential(parent.children, (child: any) => {
            if (
              child.type === "mdxJsxFlowElement" &&
              typeof child.name === "string" &&
              imports.has(child.name)
            ) {
              return maybeThen(loadPartial(imports.get(child.name)!), (nodes) => {
                nextChildren.push(...nodes);
              });
            }

            if (child.type === "html" && typeof child.value === "string") {
              if (!htmlNeedsTransform(child.value, imports)) {
                nextChildren.push(child);
                return;
              }
              return maybeThen(expandHtmlValue(child.value, false), (pieces) => {
                for (const piece of pieces) {
                  if (piece.kind === "partial") nextChildren.push(...piece.nodes);
                  else nextChildren.push(piece.node);
                }
              });
            }

            if (child.type === "paragraph" && Array.isArray(child.children)) {
              const needsSplit = child.children.some(
                (inline: any) =>
                  (inline.type === "mdxJsxTextElement" &&
                    typeof inline.name === "string" &&
                    imports.has(inline.name)) ||
                  (inline.type === "html" &&
                    typeof inline.value === "string" &&
                    htmlNeedsTransform(inline.value, imports))
              );

              if (!needsSplit) {
                nextChildren.push(child);
                return;
              }

              let inlineBuffer: any[] = [];
              const flushInline = () => {
                const trimmed = trimInlineEdges(inlineBuffer);
                inlineBuffer = [];
                if (trimmed.length > 0) {
                  nextChildren.push({ type: "paragraph", children: trimmed });
                }
              };

              return maybeThen(
                runSequential(child.children, (inline: any) => {
                  if (
                    inline.type === "mdxJsxTextElement" &&
                    typeof inline.name === "string" &&
                    imports.has(inline.name)
                  ) {
                    flushInline();
                    return maybeThen(loadPartial(imports.get(inline.name)!), (nodes) => {
                      nextChildren.push(...nodes);
                    });
                  }

                  if (
                    inline.type === "html" &&
                    typeof inline.value === "string" &&
                    htmlNeedsTransform(inline.value, imports)
                  ) {
                    return maybeThen(expandHtmlValue(inline.value, true), (pieces) => {
                      for (const piece of pieces) {
                        if (piece.kind === "partial") {
                          flushInline();
                          nextChildren.push(...piece.nodes);
                        } else {
                          inlineBuffer.push(piece.node);
                        }
                      }
                    });
                  }

                  inlineBuffer.push(inline);
                }),
                () => {
                  flushInline();
                }
              );
            }

            nextChildren.push(child);
            if (Array.isArray(child.children)) {
              return expandContainer(child);
            }
          }),
          () => {
            parent.children = nextChildren;
          }
        );
      };

      return expandContainer(currentTree);
    };

    return transformTree(tree, rootDoc, rootSource, initialAncestors, true);
  };
}
