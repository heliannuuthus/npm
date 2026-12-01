# npm

`@heliannuuthus/*` TypeScript 包与编辑器插件的 pnpm workspace 聚合仓，每个可发布包平铺在仓库根目录。

## 包清单

| 目录 | 包名 | 说明 |
|---|---|---|
| [`unified/`](unified/) | [`@heliannuuthus/unified`](unified/README.md) | 共享 `unified`（`remark` / `rehype`）Markdown 编译器、自定义指令插件、partial 处理与术语表解析 |
| [`obsidian/`](obsidian/) | [`@heliannuuthus/obsidian`](obsidian/README.md) | Obsidian 预览插件（`Shared Blog Markdown`）与跨平台 Vault 一键安装 CLI |

## 开发命令

需要 Node.js 24+ 和 pnpm：

```sh
pnpm install
pnpm typecheck
pnpm build
```

单独构建某个包：

```sh
pnpm build:unified
pnpm build:obsidian
```

## 快速在 Obsidian（Windows / macOS / Linux）安装插件

发布到 npm 后，任意系统一行命令即可安装到当前/最近打开的 Obsidian Vault：

```sh
npx @heliannuuthus/obsidian
```

也可以显式指定 Vault 目录和博客术语表目录：

```sh
npx @heliannuuthus/obsidian --vault "D:\Notes" --glossary-dir "D:\blog\terminologies"
```
