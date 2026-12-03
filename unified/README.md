# @heliannuuthus/unified

[![npm version](https://img.shields.io/npm/v/@heliannuuthus/unified.svg)](https://www.npmjs.com/package/@heliannuuthus/unified)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](https://nodejs.org)

A shared [`unified`](https://unifiedjs.com/) (`remark` / `rehype`) Markdown compiler, custom directive plugin suite, AST-level MDX partial & external code-file import plugins, and glossary loader — designed so the exact same `.md` / `.mdx` source renders identically in web apps (Next.js) and [Obsidian](https://www.npmjs.com/package/@heliannuuthus/obsidian).

## Installation

```bash
pnpm add @heliannuuthus/unified
```

## Quick Start

### Shared Processor

`createMarkdownProcessor` wires up `remark-parse`, `remark-gfm`, `remark-math`, `remark-directive`, `remark-mdx-imports`, `remark-code-import`, all built-in directive plugins, `remark-rehype` (including directive handlers), `rehype-slug`, and heading TOC collection (`vfile.data.toc`):

```ts
import fs from "node:fs";
import path from "node:path";
import { createMarkdownProcessor } from "@heliannuuthus/unified";
import { rehypeProseClasses } from "@heliannuuthus/unified/rehype-prose-classes";
import { remarkMermaid } from "@heliannuuthus/unified/remark-mermaid";
import rehypeStringify from "rehype-stringify";

const vfile = await createMarkdownProcessor({
  source: "posts/example.mdx",
  resolveFile: (specifier, fromSource) => {
    const base = fromSource ? path.dirname(fromSource) : process.cwd();
    const full = path.resolve(base, specifier);
    if (!fs.existsSync(full)) return undefined;
    return { path: full, content: fs.readFileSync(full, "utf8") };
  },
  resolveTerm: (slug) => terms.get(slug),
  mermaid: remarkMermaid,
})
  .use(rehypeProseClasses)
  .use(rehypeStringify, { allowDangerousHtml: true })
  .process(markdown);

const html = String(vfile);
const toc = vfile.data.toc;
```

### Individual Plugins

Every plugin and utility is exposed as an explicit ESM subpath with TypeScript declarations:

```ts
import { remarkAdmonition } from "@heliannuuthus/unified/remark-admonition";
import { remarkTabs } from "@heliannuuthus/unified/remark-tabs";
import { readGlossary } from "@heliannuuthus/unified/glossary";
```

> When composing directive plugins into your own `unified` pipeline, register `remark-directive` before them and configure `containerDirective` / `textDirective` / `leafDirective` handlers on `remark-rehype`. `createMarkdownProcessor` handles both automatically.

## Package Exports

| Subpath | Export | Purpose |
|---|---|---|
| `@heliannuuthus/unified` | `createMarkdownProcessor`, `TocItem`, `ResolveFile`, `ResolvedFile` | Complete shared `unified` compilation pipeline |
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
