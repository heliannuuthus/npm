# @heliannuuthus/obsidian

[![npm version](https://img.shields.io/npm/v/@heliannuuthus/obsidian.svg)](https://www.npmjs.com/package/@heliannuuthus/obsidian)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](https://nodejs.org)

An [Obsidian](https://obsidian.md) plugin (**Heliannuuthus Unified**, ID: `heliannuuthus-unified`) that brings [`@heliannuuthus/unified`](https://www.npmjs.com/package/@heliannuuthus/unified) directives and Markmap directly into Obsidian's **native Live Preview and Reading View** — bundled with a zero-build cross-platform CLI installer for Windows, macOS, and Linux.

## Features

- **Native Live Preview & Reading View**: renders `@heliannuuthus/unified` container blocks (`:::note`, `:::tip`, `:::info`, `:::warning`, `:::caution`, `:::danger`, `:::nerd`, `:::collapse`, `::::tabs`, `::::steps`, `:::text`) directly inside regular Obsidian `.md` / `.mdx` notes — move the cursor out to render, click or move the cursor in to edit the source.
- **Native inline directives**: renders `:hint[label]{title="..."}`, `:term[label]{slug=...}`, and `:text[label]{type=danger strong=true}` inline inside native paragraphs, lists, tables, and headings while preserving Obsidian's own formatting and wikilinks.
- **Native Markmap code blocks**: renders ```` ```markmap ```` blocks natively in both Live Preview and Reading View.
- **External code imports & MDX partials**: resolves ```` ```lang file=path/to/Code.ext#L10-L25 ```` code blocks inside directive previews and expands MDX partial imports (`import Part from "./_partials/part.mdx"` + `<Part />`) in **`Heliannuuthus Unified: Open full preview`** with automatic vault file watching.

## Quick Install

Install or upgrade directly into your active / most recently used Obsidian vault (Windows, macOS, or Linux):

```bash
npx @heliannuuthus/obsidian
```

Target a specific vault directory:

```bash
npx @heliannuuthus/obsidian --vault "D:\Notes"
```

Optionally import a custom terminology directory into the plugin's `data.json` (no terminology data is bundled by default):

```bash
npx @heliannuuthus/obsidian --vault "D:\Notes" --glossary-dir "D:\path\to\terminologies"
```

### CLI Options

| Option | Description |
|---|---|
| `-v, --vault <path>` | Target Obsidian vault directory (auto-detected from `obsidian.json` if omitted) |
| `-g, --glossary-dir <path>` | Optional directory of `.yml` / `.yaml` / `.md` / `.mdx` term definitions to write into `data.json` |
| `--no-enable` | Copy plugin files without modifying `.obsidian/community-plugins.json` |
| `--list` | List vaults discovered in Obsidian's registry and exit |
| `-h, --help` | Display usage help |

## Usage in Obsidian

1. Reload Obsidian after installation. If this is your first community plugin in the vault, disable Restricted Mode under **Settings → Community plugins** and verify **Heliannuuthus Unified** is enabled.
2. Write `@heliannuuthus/unified` directives (`:::note`, `:::collapse`, `::::tabs`, `::::steps`, `:hint`, `:term`, `:text`, ```` ```markmap ````) directly in any normal `.md` (or `.mdx`) note — they render automatically in both **Live Preview** and **Reading View**.
3. In Live Preview, click a directive block (or its top-right `</>` button) or move your cursor into it to edit the Markdown source; `Alt/Option+click` edits `:hint` / `:term` inline directives.

## License

[MIT](./LICENSE) © heliannuuthus
