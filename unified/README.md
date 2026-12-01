# @heliannuuthus/unified

基于 `unified`（`remark` / `rehype`）的增强 Markdown 编译器、自定义指令插件、partial 导入处理与术语表工具，供博客与 Obsidian 预览插件共用。

## 安装

```sh
pnpm add @heliannuuthus/unified
```

## 导出入口

总入口 `@heliannuuthus/unified` 导出 `createMarkdownProcessor`，同时支持按子路径导入单个插件或工具：

| 入口 | 导出 | 说明 |
|---|---|---|
| `@heliannuuthus/unified` | `createMarkdownProcessor` | 完整共享 `unified` 管线（已配置 `remark-directive` 与 directive `remark-rehype` handlers） |
| `@heliannuuthus/unified/source` | `getMarkdownImports`、`inlineMarkdownImports`、`cleanMarkdownBody` | Markdown / MDX partial 导入与正文清理 |
| `@heliannuuthus/unified/glossary` | `readGlossary`、`Term` | 读取 YAML / MDX 术语表 |
| `@heliannuuthus/unified/remark-admonition` | `remarkAdmonition` | `:::note`、`:::tip` 等提示块 |
| `@heliannuuthus/unified/remark-collapse` | `remarkCollapse` | `:::collapse` 折叠块 |
| `@heliannuuthus/unified/remark-hint` | `remarkHint` | `:hint` 行内提示 |
| `@heliannuuthus/unified/remark-terminology` | `remarkTerminology` | `:term` 术语查找与弹窗标记 |
| `@heliannuuthus/unified/remark-tabs` | `remarkTabs` | `:::tabs` / `:::tab` |
| `@heliannuuthus/unified/remark-steps` | `remarkSteps` | `:::steps` / `:::step` |
| `@heliannuuthus/unified/remark-text` | `remarkText` | `:text` / `:::text` |
| `@heliannuuthus/unified/remark-external-link` | `remarkExternalLink` | 外链属性和标记 |
| `@heliannuuthus/unified/remark-mermaid` | `remarkMermaid` | Mermaid 图表（Node SSR + client fallback） |
| `@heliannuuthus/unified/remark-markmap` | `remarkMarkmap` | Markmap 思维导图标记 |
| `@heliannuuthus/unified/rehype-prose-classes` | `rehypeProseClasses` | 文章 Tailwind / HeroUI 样式类 |

使用 `:::` 或行内 directive 的独立管线需先注册 `remark-directive`，生成 HTML 时需配置 directive 节点的 `remark-rehype` handlers；直接用 `createMarkdownProcessor` 则已内置这两步。
