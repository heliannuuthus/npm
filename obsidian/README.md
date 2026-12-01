# @heliannuuthus/obsidian

[![npm version](https://img.shields.io/npm/v/@heliannuuthus/obsidian.svg)](https://www.npmjs.com/package/@heliannuuthus/obsidian)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Node.js >= 24](https://img.shields.io/badge/node-%3E%3D24-brightgreen.svg)](https://nodejs.org)

An [Obsidian](https://obsidian.md) preview plugin (**Heliannuuthus Unified**, ID: `heliannuuthus-unified`) powered by [`@heliannuuthus/unified`](https://www.npmjs.com/package/@heliannuuthus/unified), bundled with a zero-build cross-platform CLI installer for Windows, macOS, and Linux.

## Features

- **Full `@heliannuuthus/unified` directive rendering**: admonitions (`:::note`, `:::tip`, etc.), collapsible blocks (`:::collapse`), interactive tabs (`::::tabs`), steps (`::::steps`), inline hints (`:hint`), terminology tooltips/modals (`:term`), and styled text (`:text`).
- **Diagrams, mind maps & math**: native Obsidian Mermaid, interactive Markmap SVG, Prism syntax highlighting, and MathJax.
- **Live partial imports**: resolves relative `import Part from "./_partials/part.mdx"` + `<Part />` and refreshes automatically when the note or any imported partial changes.
- **Native `.mdx` & `.md` support**: opens `.mdx` files directly in preview mode and adds a split-pane preview command for `.md` notes.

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
2. Open any `.md` note and run **`Heliannuuthus Unified: Open preview`** from the Command Palette (`Ctrl+P` / `⌘P`) to open a synced split preview.
3. `.mdx` files open directly in the preview view.

## License

[MIT](./LICENSE) © heliannuuthus
