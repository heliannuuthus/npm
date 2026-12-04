# heliannuuthus/npm

[![CI](https://github.com/heliannuuthus/npm/actions/workflows/pipeline.yml/badge.svg)](https://github.com/heliannuuthus/npm/actions/workflows/pipeline.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

A flat pnpm workspace monorepo hosting publishable `@heliannuuthus/*` TypeScript packages and editor plugins.

## Packages

| Directory | Package | Version | Description |
|---|---|---|---|
| [`unified/`](unified/) | [`@heliannuuthus/unified`](unified/README.md) | [![npm](https://img.shields.io/npm/v/@heliannuuthus/unified.svg)](https://www.npmjs.com/package/@heliannuuthus/unified) | Standalone `unified` (`remark` / `rehype`) plugins for MDX/code imports, directives, TOC, prose classes, and glossary utilities |
| [`obsidian/`](obsidian/) | [`@heliannuuthus/obsidian`](obsidian/README.md) | [![npm](https://img.shields.io/npm/v/@heliannuuthus/obsidian.svg)](https://www.npmjs.com/package/@heliannuuthus/obsidian) | Obsidian preview plugin (`heliannuuthus-unified`) and cross-platform Vault installer CLI |

## Development

Requires Node.js 24+ and pnpm:

```bash
pnpm install
pnpm lint
pnpm build
pnpm test
```

Build an individual package:

```bash
pnpm build:unified
pnpm build:obsidian
```

## Release

Packages are published to npm with OIDC provenance via GitHub Actions (`pipeline.yml`) when pushing a `v*` tag to `main`:

```bash
git tag v1.0.0
git push origin v1.0.0
```

## License

[MIT](./LICENSE) © heliannuuthus
