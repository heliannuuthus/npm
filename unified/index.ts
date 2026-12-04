import type { Element, Properties } from "hast";
import { rehypeProseClasses } from "./rehype-prose-classes";
import { rehypeToc, type RehypeTocOptions, type TocItem } from "./rehype-toc";
import { remarkAdmonition } from "./remark-admonition";
import { remarkCodeImport, type RemarkCodeImportOptions } from "./remark-code-import";
import { remarkCollapse } from "./remark-collapse";
import { remarkExternalLink } from "./remark-external-link";
import { remarkHint } from "./remark-hint";
import { remarkMarkmap } from "./remark-markmap";
import {
  remarkMdxImports,
  stripFrontmatter,
  type MarkdownParserHost,
  type RemarkMdxImportsOptions,
  type ResolveFile,
  type ResolvedFile,
} from "./remark-mdx-imports";
import { remarkSteps } from "./remark-steps";
import { remarkTabs } from "./remark-tabs";
import { remarkTerminology, type RemarkTerminologyOptions } from "./remark-terminology";
import { remarkText } from "./remark-text";

export {
  rehypeProseClasses,
  rehypeToc,
  remarkAdmonition,
  remarkCodeImport,
  remarkCollapse,
  remarkExternalLink,
  remarkHint,
  remarkMarkmap,
  remarkMdxImports,
  remarkSteps,
  remarkTabs,
  remarkTerminology,
  remarkText,
  stripFrontmatter,
};

export type {
  MarkdownParserHost,
  RehypeTocOptions,
  RemarkCodeImportOptions,
  RemarkMdxImportsOptions,
  RemarkTerminologyOptions,
  ResolveFile,
  ResolvedFile,
  TocItem,
};

export interface DirectiveNode {
  type: string;
  data?: { hName?: string; hProperties?: Properties };
  children?: DirectiveNode[];
}

export function directiveHandler(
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

/**
 * `remark-rehype` handlers for `remark-directive` nodes transformed by these plugins.
 */
export const directiveHandlers: Record<
  "containerDirective" | "textDirective" | "leafDirective",
  any
> = {
  containerDirective: directiveHandler,
  textDirective: directiveHandler,
  leafDirective: directiveHandler,
};

export interface RemarkDirectivesOptions {
  source?: string;
  resolveTerm?: RemarkTerminologyOptions["resolveTerm"];
  mermaid?: (...args: any[]) => any;
}

export interface UnifiedPreset {
  plugins: Array<any>;
}

/**
 * Standard unified preset bundling the custom remark directive and diagram plugins.
 * Register `remark-parse` and `remark-directive` in your own `unified()` pipeline first.
 */
export function remarkDirectives({
  source,
  resolveTerm,
  mermaid,
}: RemarkDirectivesOptions = {}): UnifiedPreset {
  const plugins: Array<any> = [
    remarkAdmonition,
    remarkCollapse,
    remarkHint,
  ];

  if (resolveTerm) {
    plugins.push([remarkTerminology, { source, resolveTerm }]);
  }

  plugins.push(remarkTabs);

  if (mermaid) {
    plugins.push(mermaid);
  }

  plugins.push(
    remarkMarkmap,
    remarkExternalLink,
    remarkText,
    remarkSteps
  );

  return { plugins };
}
