import { build } from "esbuild";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { readGlossary } from "@heliannuuthus/unified/glossary";

const { values } = parseArgs({ options: { "glossary-dir": { type: "string" } } });
const pluginDir = fileURLToPath(new URL("./", import.meta.url));
const pkg = JSON.parse(await readFile(new URL("package.json", import.meta.url), "utf8"));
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
  external: ["obsidian", "@codemirror/state", "@codemirror/view"],
  define: { BLOG_TERMS: JSON.stringify(terms) },
  minify: true,
  logLevel: "info"
});

const builtManifest = { ...manifest, version: pkg.version || manifest.version };
await Promise.all([
  writeFile(new URL("manifest.json", outputUrl), `${JSON.stringify(builtManifest, null, 2)}\n`, "utf8"),
  copyFile(new URL("styles.css", import.meta.url), new URL("styles.css", outputUrl))
]);
