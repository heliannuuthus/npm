# @heliannuuthus/obsidian

基于 `@heliannuuthus/unified` 的 Obsidian 预览插件（**Shared Blog Markdown**），内置预构建产物和跨平台安装 CLI（Windows / macOS / Linux）。

## 一键安装到 Obsidian Vault

自动检测本机 `obsidian.json` 中当前打开或最近使用的 Vault 并安装、启用插件：

```sh
npx @heliannuuthus/obsidian
```

指定 Vault 路径（例如 Windows）：

```sh
npx @heliannuuthus/obsidian --vault "D:\Notes"
```

同步加载博客术语表（写入插件的 `data.json`，无需重新编译插件）：

```sh
npx @heliannuuthus/obsidian --vault "D:\Notes" --glossary-dir "D:\blog\terminologies"
```

查看所有参数：

```sh
npx @heliannuuthus/obsidian --help
```

## 在 Obsidian 中使用

1. 安装完成后重载 Obsidian（首次启用社区插件时需关闭安全模式 / 确认信任 Vault）。
2. 打开 `.md` 笔记，在命令面板运行 **Shared Blog Markdown: Open blog preview**；`.mdx` 文件会直接以预览视图打开。
3. 源文件或引用的 partial 保存时预览会自动刷新。
