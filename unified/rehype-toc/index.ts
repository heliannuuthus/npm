import { visit } from "../directive-utils";

export interface TocItem {
  depth: number;
  text: string;
  id: string;
  children: TocItem[];
}

export interface RehypeTocOptions {
  /** Minimum heading depth to include (default: 2) */
  minDepth?: number;
  /** Maximum heading depth to include (default: 6) */
  maxDepth?: number;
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

export const rehypeToc = ({ minDepth = 2, maxDepth = 6 }: RehypeTocOptions = {}) =>
  (tree: any, file?: any) => {
    if (!file?.data) return;
    const flat: Array<{ depth: number; text: string; id: string }> = [];

    visit(tree, (node: any) => {
      if (node.type !== "element" || typeof node.tagName !== "string") return;
      const match = /^h([1-6])$/.exec(node.tagName);
      if (!match) return;
      const depth = Number(match[1]);
      if (depth < minDepth || depth > maxDepth) return;
      const id = typeof node.properties?.id === "string" ? node.properties.id : "";
      const text = extractHastText(node).trim();
      if (!id || !text) return;
      flat.push({ depth, text, id });
    });

    file.data.toc = buildTocTree(flat);
  };
