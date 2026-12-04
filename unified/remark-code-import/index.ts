import { visit } from "../directive-utils";
import type { ResolveFile, ResolvedFile } from "../remark-mdx-imports";

export type { ResolveFile, ResolvedFile };

export interface RemarkCodeImportOptions {
  source?: string;
  resolveFile?: ResolveFile;
}

type MaybePromise<T> = T | Promise<T>;

function isPromiseLike<T>(value: MaybePromise<T>): value is Promise<T> {
  return typeof (value as Promise<T> | undefined)?.then === "function";
}

const FILE_META_RE = /(?:^|\s)file=(?:"([^"]+)"|'([^']+)'|([^\s"']+))/;
const LINE_RANGE_RE = /^(.*?)#L(\d+)(?:-L?(\d+))?$/i;
const BARE_SHOW_LINE_NUMBERS_RE = /(^|\s)showLineNumbers(?=\s|$)/;

const EXT_LANG_MAP: Record<string, string> = {
  cjs: "js",
  cts: "ts",
  h: "c",
  hpp: "cpp",
  kt: "kotlin",
  mjs: "js",
  mts: "ts",
  proto: "protobuf",
  py: "python",
  rb: "ruby",
  rs: "rust",
  sh: "bash",
  yml: "yaml",
  zsh: "bash",
};

function inferLang(filePath: string): string | undefined {
  const clean = filePath.split(/[?#]/, 1)[0];
  const base = clean.split("/").pop() || "";
  if (base.toLowerCase() === "dockerfile") return "dockerfile";
  const extMatch = /\.([a-z0-9]+)$/i.exec(base);
  if (!extMatch) return undefined;
  const ext = extMatch[1].toLowerCase();
  return EXT_LANG_MAP[ext] || ext;
}

function dedentLines(lines: string[]): string[] {
  let commonPrefix: string | null = null;
  for (const line of lines) {
    if (!line.trim()) continue;
    const indent = /^[ \t]*/.exec(line)?.[0] ?? "";
    if (commonPrefix === null) {
      commonPrefix = indent;
    } else {
      let i = 0;
      while (i < commonPrefix.length && i < indent.length && commonPrefix[i] === indent[i]) {
        i++;
      }
      commonPrefix = commonPrefix.slice(0, i);
      if (commonPrefix.length === 0) break;
    }
  }
  if (!commonPrefix) return lines;
  const len = commonPrefix.length;
  return lines.map((line) => (line.trim() ? line.slice(len) : ""));
}

function extractCodeContent(
  rawContent: string,
  startLine?: number,
  endLine?: number
): string {
  const normalized = rawContent.replace(/\r\n?/g, "\n");
  if (startLine === undefined) {
    return normalized.replace(/\n+$/, "");
  }
  const lines = normalized.split("\n");
  const from = Math.max(0, startLine - 1);
  const to = endLine !== undefined ? Math.max(from, endLine) : from + 1;
  return dedentLines(lines.slice(from, to)).join("\n").replace(/\n+$/, "");
}

export const remarkCodeImport = ({ source, resolveFile }: RemarkCodeImportOptions = {}) =>
  (tree: any, file?: any): MaybePromise<void> => {
    const defaultSource: string | undefined =
      source || file?.path || file?.history?.[0] || undefined;

    const targets: Array<{
      node: any;
      filePath: string;
      fromSource: string | undefined;
      startLine?: number;
      endLine?: number;
    }> = [];

    visit(tree, (node: any) => {
      if (node.type !== "code") return;

      let rawTarget: string | undefined;
      let cleanedMeta = typeof node.meta === "string" ? node.meta : "";
      let langWasFile = false;

      if (typeof node.lang === "string" && FILE_META_RE.test(node.lang)) {
        const langMatch = FILE_META_RE.exec(node.lang);
        if (langMatch && langMatch.index === 0 && langMatch[0].length === node.lang.length) {
          rawTarget = langMatch[1] ?? langMatch[2] ?? langMatch[3];
          langWasFile = true;
        }
      }

      if (!rawTarget && typeof node.meta === "string") {
        const match = FILE_META_RE.exec(node.meta);
        if (match) {
          rawTarget = match[1] ?? match[2] ?? match[3];
          cleanedMeta = (
            node.meta.slice(0, match.index) +
            node.meta.slice(match.index + match[0].length)
          )
            .replace(/\s{2,}/g, " ")
            .trim();
        }
      }

      if (!rawTarget) return;

      const rangeMatch = LINE_RANGE_RE.exec(rawTarget);
      const filePath = rangeMatch ? rangeMatch[1] : rawTarget;
      const startLine = rangeMatch ? Number(rangeMatch[2]) : undefined;
      const endLine =
        rangeMatch && rangeMatch[3] ? Number(rangeMatch[3]) : startLine;

      const fromSource = node.data?.source ?? defaultSource;

      if (
        startLine !== undefined &&
        (startLine < 1 || (endLine !== undefined && endLine < startLine))
      ) {
        console.warn(
          `\x1b[33m⚠ [code-import]\x1b[0m invalid line range in "${rawTarget}"` +
            (fromSource ? ` — from ${fromSource}` : "")
        );
        return;
      }

      cleanedMeta = cleanedMeta.replace(/\s{2,}/g, " ").trim();
      if (startLine !== undefined && startLine > 1 && BARE_SHOW_LINE_NUMBERS_RE.test(cleanedMeta)) {
        cleanedMeta = cleanedMeta.replace(
          BARE_SHOW_LINE_NUMBERS_RE,
          `$1showLineNumbers{${startLine}}`
        );
      }

      node.meta = cleanedMeta || null;
      if (langWasFile || !node.lang) {
        node.lang = inferLang(filePath) ?? null;
      }

      targets.push({
        node,
        filePath,
        fromSource,
        startLine,
        endLine,
      });
    });

    if (targets.length === 0) return;

    if (!resolveFile) {
      for (const t of targets) {
        console.warn(
          `\x1b[33m⚠ [code-import]\x1b[0m cannot resolve "${t.filePath}" without resolveFile option` +
            (t.fromSource ? ` — ${t.fromSource}` : "")
        );
      }
      return;
    }

    let idx = 0;
    const next = (): MaybePromise<void> => {
      while (idx < targets.length) {
        const t = targets[idx++];
        const res = resolveFile(t.filePath, t.fromSource);
        const apply = (resolved: { path: string; content: string } | undefined) => {
          if (!resolved) {
            console.warn(
              `\x1b[33m⚠ [code-import]\x1b[0m file not found: "${t.filePath}"` +
                (t.fromSource ? ` — from ${t.fromSource}` : "")
            );
            return;
          }
          t.node.value = extractCodeContent(
            resolved.content,
            t.startLine,
            t.endLine
          );
        };
        if (isPromiseLike(res)) {
          return res.then(apply).then(next);
        }
        apply(res);
      }
    };

    return next();
  };
