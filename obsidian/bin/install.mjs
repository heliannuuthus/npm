#!/usr/bin/env node
import fs from "node:fs";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import yaml from "js-yaml";

const PLUGIN_FILES = ["main.js", "manifest.json", "styles.css"];

function printHelp() {
  console.log(`Usage:
  npx @heliannuuthus/obsidian [vault-path] [options]

Install the Heliannuuthus Unified plugin (heliannuuthus-unified) into an Obsidian vault.
If no vault path is provided, the active or most recently used vault in
Obsidian's obsidian.json registry is selected automatically.

Options:
  -v, --vault <path>         Target Obsidian vault directory
  -g, --glossary-dir <path>  Optional terminologies/ directory to write into data.json
      --no-enable            Copy plugin files without adding it to community-plugins.json
      --list                 List vaults found in Obsidian's registry and exit
  -h, --help                 Show this help message
`);
}

function getObsidianRegistryPath() {
  if (process.platform === "win32") {
    const appData = process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming");
    return path.join(appData, "obsidian", "obsidian.json");
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", "obsidian", "obsidian.json");
  }
  const configHome = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(configHome, "obsidian", "obsidian.json");
}

async function discoverVaults() {
  const registryPath = getObsidianRegistryPath();
  if (!fs.existsSync(registryPath)) return { registryPath, vaults: [] };

  try {
    const raw = await readFile(registryPath, "utf8");
    const parsed = JSON.parse(raw);
    const entries = Object.values(parsed?.vaults ?? {})
      .filter((entry) => entry && typeof entry.path === "string" && entry.path.length > 0)
      .sort((a, b) => {
        const openDiff = Number(Boolean(b.open)) - Number(Boolean(a.open));
        if (openDiff !== 0) return openDiff;
        return Number(b.ts ?? 0) - Number(a.ts ?? 0);
      })
      .map((entry) => ({
        path: entry.path,
        open: Boolean(entry.open),
        exists: fs.existsSync(entry.path) && fs.statSync(entry.path).isDirectory()
      }));
    return { registryPath, vaults: entries };
  } catch {
    return { registryPath, vaults: [] };
  }
}

function parseYmlTerms(file) {
  const raw = fs.readFileSync(file, "utf8");
  const entries = yaml.load(raw);
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((entry) => entry && entry.slug && entry.title)
    .map((entry) => ({
      slug: String(entry.slug),
      title: String(entry.title),
      definition: entry.definition ? String(entry.definition) : "",
      ...(Array.isArray(entry.aliases) ? { aliases: entry.aliases.map(String) } : {})
    }));
}

function parseMdxTerms(file) {
  const raw = fs.readFileSync(file, "utf8").replace(/\r\n?/g, "\n");
  const lines = raw.split("\n");
  const terms = [];
  const dashLines = [];

  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === "---") dashLines.push(i);
  }

  for (let d = 0; d + 1 < dashLines.length; d++) {
    const yamlBlock = lines.slice(dashLines[d] + 1, dashLines[d + 1]).join("\n").trim();
    if (!yamlBlock) continue;
    try {
      const data = yaml.load(yamlBlock);
      if (!data || typeof data !== "object" || !data.slug || !data.title) continue;
      terms.push({
        slug: String(data.slug),
        title: String(data.title),
        definition: data.definition ? String(data.definition) : "",
        ...(Array.isArray(data.aliases) ? { aliases: data.aliases.map(String) } : {})
      });
      d++;
    } catch {
      continue;
    }
  }
  return terms;
}

function loadGlossaryTerms(dir) {
  const terms = [];
  const files = fs.readdirSync(dir).sort();
  for (const file of files) {
    const fullPath = path.join(dir, file);
    if (/\.ya?ml$/.test(file)) {
      terms.push(...parseYmlTerms(fullPath));
    } else if (/\.mdx?$/.test(file)) {
      terms.push(...parseMdxTerms(fullPath));
    }
  }
  return terms;
}

async function readJsonOrDefault(filePath, fallback) {
  try {
    const raw = await readFile(filePath, "utf8");
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      vault: { type: "string", short: "v" },
      "glossary-dir": { type: "string", short: "g" },
      "no-enable": { type: "boolean", default: false },
      list: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false }
    }
  });

  if (values.help) {
    printHelp();
    return;
  }

  const discovered = await discoverVaults();

  if (values.list) {
    if (discovered.vaults.length === 0) {
      console.log(`No Obsidian vaults found in ${discovered.registryPath}`);
      return;
    }
    console.log(`Vaults in ${discovered.registryPath}:`);
    for (const vault of discovered.vaults) {
      const tags = [vault.open ? "open" : null, vault.exists ? null : "missing"].filter(Boolean);
      const suffix = tags.length > 0 ? ` (${tags.join(", ")})` : "";
      console.log(`  - ${vault.path}${suffix}`);
    }
    return;
  }

  const explicitVault = values.vault ?? positionals[0];
  let vaultDir;
  if (explicitVault) {
    vaultDir = path.resolve(explicitVault);
  } else {
    const matched = discovered.vaults.find((vault) => vault.exists);
    if (!matched) {
      console.error(
        `Could not auto-detect an existing Obsidian vault from ${discovered.registryPath}.\n` +
        `Pass your vault directory explicitly, e.g.:\n` +
        `  npx @heliannuuthus/obsidian --vault "/path/to/your/vault"`
      );
      process.exitCode = 1;
      return;
    }
    vaultDir = matched.path;
  }

  let vaultStat;
  try {
    vaultStat = await stat(vaultDir);
  } catch {
    console.error(`Vault directory does not exist: ${vaultDir}`);
    process.exitCode = 1;
    return;
  }
  if (!vaultStat.isDirectory()) {
    console.error(`Vault path is not a directory: ${vaultDir}`);
    process.exitCode = 1;
    return;
  }

  const pkgRoot = fileURLToPath(new URL("..", import.meta.url));
  const distBase = path.join(pkgRoot, "dist", "heliannuuthus-unified");
  const manifestPath = path.join(distBase, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    console.error(
      `Prebuilt plugin artifacts not found in ${distBase}.\n` +
      `If running from source, run "pnpm build" first.`
    );
    process.exitCode = 1;
    return;
  }

  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const pluginId = manifest.id || "heliannuuthus-unified";
  const obsidianConfigDir = path.join(vaultDir, ".obsidian");
  const targetPluginDir = path.join(obsidianConfigDir, "plugins", pluginId);

  await mkdir(targetPluginDir, { recursive: true });
  await Promise.all(
    PLUGIN_FILES.map((file) => copyFile(path.join(distBase, file), path.join(targetPluginDir, file)))
  );

  let termCount = null;
  if (values["glossary-dir"]) {
    const glossaryDir = path.resolve(values["glossary-dir"]);
    if (!fs.existsSync(glossaryDir) || !fs.statSync(glossaryDir).isDirectory()) {
      console.error(`Glossary directory does not exist: ${glossaryDir}`);
      process.exitCode = 1;
      return;
    }
    const terms = loadGlossaryTerms(glossaryDir);
    const dataPath = path.join(targetPluginDir, "data.json");
    const existingData = await readJsonOrDefault(dataPath, {});
    const nextData = existingData && typeof existingData === "object" && !Array.isArray(existingData)
      ? { ...existingData, terms }
      : { terms };
    await writeFile(dataPath, `${JSON.stringify(nextData, null, 2)}\n`, "utf8");
    termCount = terms.length;
  }

  let enabled = false;
  if (!values["no-enable"]) {
    const communityPluginsPath = path.join(obsidianConfigDir, "community-plugins.json");
    const current = await readJsonOrDefault(communityPluginsPath, []);
    const list = Array.isArray(current) ? current : [];
    if (!list.includes(pluginId)) {
      list.push(pluginId);
      await writeFile(communityPluginsPath, `${JSON.stringify(list, null, 2)}\n`, "utf8");
    }
    enabled = true;
  }

  console.log(`Installed ${manifest.name} (${pluginId} v${manifest.version})`);
  console.log(`  Vault:  ${vaultDir}`);
  console.log(`  Plugin: ${targetPluginDir}`);
  if (termCount !== null) {
    console.log(`  Terms:  ${termCount} loaded into data.json`);
  }
  console.log(
    enabled
      ? `  Status: registered in community-plugins.json (reload Obsidian to activate)`
      : `  Status: copied without enabling (--no-enable)`
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
