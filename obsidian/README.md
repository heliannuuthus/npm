# @heliannuuthus/obsidian

基于 `@heliannuuthus/unified` 的 Obsidian 预览插件（`heliannuuthus-unified`），内置预构建产物和跨平台安装 CLI（Windows / macOS / Linux）。

## 一键安装到 Obsidian Vault

自动检测本机 `obsidian.json` 中当前打开或最近使用的 Vault 并安装、启用插件：

```sh
npx @heliannuuthus/obsidian
```

指定 Vault 路径（例如 Windows）：

```sh
npx @heliannuuthus/obsidian --vault "D:\Notes"
```

如需给当前 Vault 额外导入自定义术语表，可按需传 `--glossary-dir`（默认不内置任何术语数据）：

```sh
npx @heliannuuthus/obsidian --vault "D:\Notes" --glossary-dir "D:\path\to\terminologies"
```

查看所有参数：

```sh
npx @heliannuuthus/obsidian --help
```

## 在 Obsidian 中使用

1. 安装完成后重载 Obsidian（首次启用社区插件时需关闭安全模式 / 确认信任 Vault）。
2. 打开 `.md` 笔记，在命令面板运行 **Heliannuuthus Unified: Open preview**；`.mdx` 文件会直接以预览视图打开。
3. 源文件或引用的 partial 保存时预览会自动刷新。
