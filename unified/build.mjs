import { build } from "esbuild";
import { readdir, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const pkgDir = fileURLToPath(new URL("./", import.meta.url));
const distDir = fileURLToPath(new URL("./dist", import.meta.url));

await rm(distDir, { recursive: true, force: true });

const entries = await readdir(pkgDir, { withFileTypes: true });
const pluginEntries = entries
  .filter((entry) => entry.isDirectory() && (entry.name.startsWith("remark-") || entry.name.startsWith("rehype-")))
  .map((entry) => `${entry.name}/index.ts`)
  .sort();

await build({
  absWorkingDir: pkgDir,
  entryPoints: ["index.ts", "source.ts", "glossary.ts", ...pluginEntries],
  outdir: "dist",
  outbase: ".",
  bundle: true,
  splitting: true,
  chunkNames: "chunks/[name]-[hash]",
  format: "esm",
  platform: "neutral",
  target: "es2022",
  packages: "external",
  logLevel: "info"
});
