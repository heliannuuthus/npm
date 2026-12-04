import { visit, setHast } from "../directive-utils";
import type { Term } from "../glossary";

const extractText = (node: any): string => {
  if (node.type === "text") return node.value || "";
  if (Array.isArray(node.children)) return node.children.map(extractText).join("");
  return "";
};

export interface RemarkTerminologyOptions {
  source?: string;
  resolveTerm: (slug: string) => Pick<Term, "title" | "definition"> | undefined;
}

export const remarkTerminology = ({ source, resolveTerm }: RemarkTerminologyOptions) =>
  (tree: any, file: any) => {
    visit(tree, (node: any) => {
      if (node.type !== "textDirective" || node.name !== "term") return;
      const attrs = node.attributes || {};
      const slug = attrs.slug || attrs.id || attrs.class || "";

      const term = resolveTerm(slug);

      if (slug && file?.data) {
        const list: string[] = Array.isArray(file.data.terms) ? file.data.terms : [];
        if (!list.includes(slug)) list.push(slug);
        file.data.terms = list;
      }

      if (!term) {
        const pos = node.position?.start;
        const loc = pos ? `:${pos.line}:${pos.column}` : "";
        const src = node.data?.source || source || file?.path || file?.history?.[0] || "";
        const label = extractText(node);
        console.warn(
          `\x1b[33m⚠ [term]\x1b[0m slug \x1b[1m"${slug}"\x1b[0m not found in terminologies` +
          (label ? ` (text: "${label}")` : "") +
          (src ? ` — ${src}${loc}` : loc ? ` — at ${loc}` : "")
        );
      }

      setHast(node, "span", {
        className: "text-emerald-600 dark:text-emerald-400 border-b border-dotted border-emerald-400/50 hover:border-emerald-400 transition-colors cursor-pointer",
        "data-island": "TermPreview",
        "data-slug": slug,
        "data-term-title": term?.title || "",
        "data-definition": term?.definition || "",
      });
    });
  };
