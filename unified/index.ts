import type { Element, Properties } from "hast";
import { unified, type Plugin } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkDirective from "remark-directive";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import { visit } from "./directive-utils";
import { remarkAdmonition } from "./remark-admonition";
import { remarkCodeImport } from "./remark-code-import";
import { remarkCollapse } from "./remark-collapse";
import { remarkHint } from "./remark-hint";
import {
  remarkMdxImports,
  type ResolveFile,
  type ResolvedFile,
} from "./remark-mdx-imports";
import { remarkTerminology } from "./remark-terminology";
import { remarkTabs } from "./remark-tabs";
import { remarkMarkmap } from "./remark-markmap";
import { remarkExternalLink } from "./remark-external-link";
import { remarkText } from "./remark-text";
import { remarkSteps } from "./remark-steps";

export type { ResolveFile, ResolvedFile };

export interface TocItem {
  depth: number;
  text: string;
  id: string;
  children: TocItem[];
}

export type MarkdownOptions = Parameters<typeof remarkTerminology>[0] & {
  mermaid?: Plugin;
  resolveFile?: ResolveFile;
  stripTruncate?: boolean;
};

interface DirectiveNode {
  type: string;
  data?: { hName?: string; hProperties?: Properties };
  children?: DirectiveNode[];
}

function directiveHandler(
  state: { all: (node: DirectiveNode) => Element[] },
  node: DirectiveNode
): Element {
  return {
    type: "element",
    tagName: node.data?.hName || (node.type === "textDirective" ? "span" : "div"),
    properties: node.data?.hProperties ?? {},
    children: state.all(node),
  };
}

function extractHastText(node: any): string {
  if (node.type === "text") return node.value || "";
  if (Array.isArray(node.children)) return node.children.map(extractHastText).join("");
  return "";
}

function buildTocTree(items: Array<{ depth: number; text: string; id: string }>): TocItem[] {
  const root: TocItem[] = [];
  const stack: TocItem[] = [];

  for (const item of items) {
    const node: TocItem = { ...item, children: [] };
    while (stack.length > 0 && stack[stack.length - 1].depth >= item.depth) {
      stack.pop();
    }
    if (stack.length === 0) {
      root.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
    stack.push(node);
  }

  return root;
}

const rehypeCollectToc = () => (tree: any, file?: any) => {
  if (!file?.data) return;
  const flat: Array<{ depth: number; text: string; id: string }> = [];

  visit(tree, (node: any) => {
    if (node.type !== "element" || typeof node.tagName !== "string") return;
    const match = /^h([2-6])$/.exec(node.tagName);
    if (!match) return;
    const id = typeof node.properties?.id === "string" ? node.properties.id : "";
    const text = extractHastText(node).trim();
    if (!id || !text) return;
    flat.push({ depth: Number(match[1]), text, id });
  });

  file.data.toc = buildTocTree(flat);
};

export function createMarkdownProcessor({
  mermaid,
  resolveFile,
  stripTruncate,
  ...terms
}: MarkdownOptions) {
  const processor = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkDirective)
    .use(remarkMdxImports, {
      source: terms.source,
      resolveFile,
      stripTruncate,
    })
    .use(remarkCodeImport, {
      source: terms.source,
      resolveFile,
    })
    .use(remarkAdmonition)
    .use(remarkCollapse)
    .use(remarkHint)
    .use(remarkTerminology, terms)
    .use(remarkTabs);

  if (mermaid) processor.use(mermaid);

  return processor
    .use(remarkMarkmap)
    .use(remarkExternalLink)
    .use(remarkText)
    .use(remarkSteps)
    // @ts-expect-error directive handlers use custom node types not in mdast spec
    .use(remarkRehype, {
      allowDangerousHtml: true,
      handlers: {
        containerDirective: directiveHandler,
        textDirective: directiveHandler,
        leafDirective: directiveHandler,
      },
    })
    .use(rehypeSlug)
    .use(rehypeCollectToc);
}
