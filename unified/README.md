# @heliannuuthus/unified

[![npm version](https://img.shields.io/npm/v/@heliannuuthus/unified.svg)](https://www.npmjs.com/package/@heliannuuthus/unified)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](https://nodejs.org)

Standalone [`unified`](https://unifiedjs.com/) (`remark` / `rehype`) plugins for AST-level MDX partial imports, external code-file imports, custom directives, heading TOC extraction, prose utility classes, and glossary loading — bring your own `unified()` pipeline in Next.js, Node, or [Obsidian](https://www.npmjs.com/package/@heliannuuthus/obsidian).

## Installation

```bash
pnpm add @heliannuuthus/unified
```

Install the standard `unified` pipeline packages you use in your host project (for example `unified`, `remark-parse`, `remark-directive`, `remark-rehype`, `rehype-slug`, `rehype-stringify`).

## Quick Start

### Composing into Your Own `unified()` Pipeline

Use individual plugins directly or bundle the directive plugins with the standard `remarkDirectives` preset and `directiveHandlers` for `remark-rehype`:

```ts
import fs from "node:fs";
import path from "node:path";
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
  remarkDirectives,
  type ResolveFile,
} from "@heliannuuthus/unified";
import { remarkMdxImports } from "@heliannuuthus/unified/remark-mdx-imports";
import { remarkCodeImport } from "@heliannuuthus/unified/remark-code-import";
import { remarkMermaid } from "@heliannuuthus/unified/remark-mermaid";
import { rehypeProseClasses } from "@heliannuuthus/unified/rehype-prose-classes";
import { rehypeToc } from "@heliannuuthus/unified/rehype-toc";

const resolveFile: ResolveFile = (specifier, fromSource) => {
  const base = fromSource ? path.dirname(fromSource) : process.cwd();
  const full = path.resolve(base, specifier);
  if (!fs.existsSync(full)) return undefined;
  return { path: full, content: fs.readFileSync(full, "utf8") };
};

const vfile = await unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkDirective)
  .use(remarkMdxImports, { source: "posts/example.mdx", resolveFile })
  .use(remarkCodeImport, { source: "posts/example.mdx", resolveFile })
  .use(remarkDirectives({
    source: "posts/example.mdx",
    resolveTerm: (slug) => terms.get(slug),
    mermaid: remarkMermaid,
  }))
  .use(remarkRehype, { allowDangerousHtml: true, handlers: directiveHandlers })
  .use(rehypeSlug)
  .use(rehypeToc)
  .use(rehypeProseClasses)
  .use(rehypeStringify, { allowDangerousHtml: true })
  .process(markdown);

const html = String(vfile);
const toc = vfile.data.toc;
```

### Individual Subpath Imports

Every plugin and utility is exposed as an explicit ESM subpath with TypeScript declarations:

```ts
import { remarkMdxImports } from "@heliannuuthus/unified/remark-mdx-imports";
import { remarkCodeImport } from "@heliannuuthus/unified/remark-code-import";
import { remarkAdmonition } from "@heliannuuthus/unified/remark-admonition";
import { rehypeToc } from "@heliannuuthus/unified/rehype-toc";
import { readGlossary } from "@heliannuuthus/unified/glossary";
```

> When using directive plugins, register `remark-directive` before them and pass `directiveHandlers` to `remark-rehype`.

## Package Exports

| Subpath | Export | Purpose |
|---|---|---|
| `@heliannuuthus/unified` | `remarkDirectives`, `directiveHandlers`, `directiveHandler`, all plugins & types | Root re-exports, `remark-rehype` directive handlers, and standard remark preset |
| `@heliannuuthus/unified/glossary` | `readGlossary`, `Term` | Parse YAML and MDX terminology definitions |
| `@heliannuuthus/unified/remark-mdx-imports` | `remarkMdxImports`, `stripFrontmatter` | AST-level `import X from "...mdx"` + `<X />` partial expansion and `<!-- truncate -->` cleanup |
| `@heliannuuthus/unified/remark-code-import` | `remarkCodeImport` | AST-level ```` ```lang file=... ```` external source loading with `#Lstart-Lend` line slicing |
| `@heliannuuthus/unified/remark-admonition` | `remarkAdmonition` | `:::note`, `:::tip`, `:::info`, `:::warning`, `:::caution`, `:::danger`, `:::nerd` callouts |
| `@heliannuuthus/unified/remark-collapse` | `remarkCollapse` | `:::collapse{title="..."}` collapsible `<details>` blocks |
| `@heliannuuthus/unified/remark-tabs` | `remarkTabs` | `::::tabs` / `:::tab{label="..."}` switchable tab panels |
| `@heliannuuthus/unified/remark-steps` | `remarkSteps` | `::::steps` / `:::step{title="..."}` ordered step blocks |
| `@heliannuuthus/unified/remark-hint` | `remarkHint` | `:hint[label]{title="..."}` inline tooltip hints |
| `@heliannuuthus/unified/remark-terminology` | `remarkTerminology` | `:term[label]{slug=...}` terminology lookup and preview markers |
| `@heliannuuthus/unified/remark-text` | `remarkText` | `:text[...]{type=danger strong=true}` and `:::text{align=center}` emphasis |
| `@heliannuuthus/unified/remark-external-link` | `remarkExternalLink` | External link attributes (`target`, `rel`) and styling |
| `@heliannuuthus/unified/remark-mermaid` | `remarkMermaid` | Server-side Mermaid SVG rendering with client island fallback |
| `@heliannuuthus/unified/remark-markmap` | `remarkMarkmap` | ```` ```markmap ```` interactive mind-map islands |
| `@heliannuuthus/unified/rehype-toc` | `rehypeToc`, `TocItem` | Collects nested heading TOC tree onto `vfile.data.toc` |
| `@heliannuuthus/unified/rehype-prose-classes` | `rehypeProseClasses` | Tailwind / prose utility classes for headings, tables, code, and media |

## Directive Syntax Examples

```markdown
:::tip[Heads up]
Supports `note`, `tip`, `info`, `warning`, `caution`, `danger`, and `nerd`.
:::

:::collapse{title="Show details"}
Collapsible body content.
:::

::::tabs
:::tab{label="pnpm"}
`pnpm add @heliannuuthus/unified`
:::
:::tab{label="npm"}
`npm install @heliannuuthus/unified`
:::
::::

Inline :hint[tooltip]{title="Shown on hover or click"} and :term[OAuth 2.0]{slug=oauth2}.
```

## Companion Obsidian Plugin

Preview these directives live inside Obsidian using [`@heliannuuthus/obsidian`](https://www.npmjs.com/package/@heliannuuthus/obsidian):

```bash
npx @heliannuuthus/obsidian
```

## License

[MIT](./LICENSE) © heliannuuthus
