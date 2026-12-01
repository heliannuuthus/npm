import { build } from "esbuild";
import { copyFile, mkdir, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readGlossary } from "@heliannuuthus/unified/glossary";

const { values } = parseArgs({ options: { "glossary-dir": { type: "string" } } });
const pluginDir = fileURLToPath(new URL("./", import.meta.url));
const manifest = JSON.parse(await readFile(new URL("manifest.json", import.meta.url), "utf8"));
const output = `dist/${manifest.id}`;
const outputUrl = new URL(`${output}/`, import.meta.url);
const glossaryDir = values["glossary-dir"];
const terms = glossaryDir ? readGlossary(glossaryDir).map(({ slug, title, definition, aliases }) => ({
  slug, title, definition, aliases
})) : [];

await rm(outputUrl, { recursive: true, force: true });
await mkdir(outputUrl, { recursive: true });

await build({
  absWorkingDir: pluginDir,
  entryPoints: ["main.ts"],
  outfile: `${output}/main.js`,
  bundle: true,
  platform: "browser",
  format: "cjs",
  target: "es2021",
  external: ["obsidian"],
  define: { BLOG_TERMS: JSON.stringify(terms) },
  minify: true,
  logLevel: "info"
});

await Promise.all(["manifest.json", "styles.css"].map((name) =>
  copyFile(new URL(name, import.meta.url), new URL(name, outputUrl))
));
