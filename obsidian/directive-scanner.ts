export const CONTAINER_DIRECTIVE_NAMES = new Set([
  "tip",
  "note",
  "warning",
  "danger",
  "info",
  "caution",
  "nerd",
  "collapse",
  "tabs",
  "steps",
  "text",
]);

export const INLINE_DIRECTIVE_NAMES = new Set(["hint", "term", "text"]);

export interface ContainerBlock {
  /** 0-based inclusive start line */
  startLine: number;
  /** 0-based inclusive end line */
  endLine: number;
  /** Character offset of the opening fence line start */
  from: number;
  /** Character offset of the closing fence line end (excluding trailing newline) */
  to: number;
  /** Outer directive name */
  name: string;
  /** Exact raw Markdown slice of this container block */
  raw: string;
}

export interface DocumentScan {
  containers: ContainerBlock[];
  /** 0-based line numbers inside YAML frontmatter, fenced code blocks, or container blocks */
  ignoredLines: Set<number>;
}

export interface InlineDirectiveMatch {
  from: number;
  to: number;
  name: "hint" | "term" | "text";
  label: string;
  attrs: Record<string, string>;
  raw: string;
}

const OPEN_DIRECTIVE_RE = /^[ \t]{0,3}(:{3,})([a-zA-Z][\w-]*)(?=$|[\s[{])/;
const CLOSE_DIRECTIVE_RE = /^[ \t]{0,3}(:{3,})[ \t]*$/;
const FENCE_OPEN_RE = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/;

interface OpenContainer {
  colons: number;
  startLine: number;
  from: number;
  name: string;
}

interface LineSpan {
  text: string;
  from: number;
  to: number;
}

function splitLinesWithOffsets(docText: string): LineSpan[] {
  const lines: LineSpan[] = [];
  let offset = 0;
  const len = docText.length;

  while (offset <= len) {
    const nl = docText.indexOf("\n", offset);
    if (nl === -1) {
      const end = len;
      const textEnd = end > offset && docText[end - 1] === "\r" ? end - 1 : end;
      lines.push({ text: docText.slice(offset, textEnd), from: offset, to: textEnd });
      break;
    }
    const textEnd = nl > offset && docText[nl - 1] === "\r" ? nl - 1 : nl;
    lines.push({ text: docText.slice(offset, textEnd), from: offset, to: textEnd });
    offset = nl + 1;
  }

  return lines;
}

export function scanDocument(docText: string): DocumentScan {
  const lines = splitLinesWithOffsets(docText);
  const containers: ContainerBlock[] = [];
  const ignoredLines = new Set<number>();

  let i = 0;

  // Skip YAML frontmatter at line 0
  if (lines.length > 1 && lines[0].text.trim() === "---") {
    for (let j = 1; j < lines.length; j++) {
      const trimmed = lines[j].text.trim();
      if (trimmed === "---" || trimmed === "...") {
        for (let k = 0; k <= j; k++) ignoredLines.add(k);
        i = j + 1;
        break;
      }
    }
  }

  let codeFenceChar = "";
  let codeFenceLen = 0;
  const stack: OpenContainer[] = [];

  for (; i < lines.length; i++) {
    const line = lines[i];

    // Inside a fenced code block
    if (codeFenceChar) {
      ignoredLines.add(i);
      const closeMatch = line.text.match(/^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/);
      if (
        closeMatch &&
        closeMatch[1][0] === codeFenceChar &&
        closeMatch[1].length >= codeFenceLen
      ) {
        codeFenceChar = "";
        codeFenceLen = 0;
      }
      continue;
    }

    // Check opening fenced code block
    const fenceMatch = line.text.match(FENCE_OPEN_RE);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      const info = fenceMatch[2];
      if (!(marker[0] === "`" && info.includes("`"))) {
        codeFenceChar = marker[0];
        codeFenceLen = marker.length;
        ignoredLines.add(i);
        continue;
      }
    }

    if (stack.length === 0) {
      const openMatch = line.text.match(OPEN_DIRECTIVE_RE);
      if (openMatch && CONTAINER_DIRECTIVE_NAMES.has(openMatch[2])) {
        stack.push({
          colons: openMatch[1].length,
          startLine: i,
          from: line.from,
          name: openMatch[2],
        });
      }
      continue;
    }

    // Inside an open container directive
    const closeMatch = line.text.match(CLOSE_DIRECTIVE_RE);
    if (closeMatch) {
      const colons = closeMatch[1].length;
      if (colons >= stack[stack.length - 1].colons) {
        let closed: OpenContainer | undefined;
        while (stack.length > 0 && colons > stack[stack.length - 1].colons) {
          closed = stack.pop();
        }
        if (stack.length > 0 && colons >= stack[stack.length - 1].colons) {
          closed = stack.pop();
        }
        if (stack.length === 0 && closed) {
          for (let k = closed.startLine; k <= i; k++) ignoredLines.add(k);
          containers.push({
            startLine: closed.startLine,
            endLine: i,
            from: closed.from,
            to: line.to,
            name: closed.name,
            raw: docText.slice(closed.from, line.to),
          });
        }
      }
      continue;
    }

    const nestedOpen = line.text.match(OPEN_DIRECTIVE_RE);
    if (nestedOpen) {
      stack.push({
        colons: nestedOpen[1].length,
        startLine: i,
        from: line.from,
        name: nestedOpen[2],
      });
    }
  }

  return { containers, ignoredLines };
}

export function parseDirectiveAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  let i = 0;
  const len = raw.length;

  const skipWs = () => {
    while (i < len && /\s/.test(raw[i])) i++;
  };

  while (i < len) {
    skipWs();
    if (i >= len) break;

    const ch = raw[i];
    if (ch === "#" || ch === ".") {
      i++;
      const start = i;
      while (i < len && !/[\s"'=<>`{}]/.test(raw[i])) i++;
      const val = raw.slice(start, i);
      if (val) {
        if (ch === "#") {
          attrs.id = val;
        } else {
          attrs.class = attrs.class ? `${attrs.class} ${val}` : val;
        }
      }
      continue;
    }

    const keyStart = i;
    while (i < len && !/[\s"'=<>`{}]/.test(raw[i])) i++;
    const key = raw.slice(keyStart, i);
    if (!key) {
      i++;
      continue;
    }

    skipWs();
    if (i < len && raw[i] === "=") {
      i++;
      skipWs();
      if (i < len && (raw[i] === '"' || raw[i] === "'")) {
        const quote = raw[i++];
        let value = "";
        while (i < len && raw[i] !== quote) {
          if (raw[i] === "\\" && i + 1 < len) {
            i++;
          }
          value += raw[i++];
        }
        if (i < len && raw[i] === quote) i++;
        attrs[key] = value;
      } else {
        const valStart = i;
        while (i < len && !/[\s"'=<>`{}]/.test(raw[i])) i++;
        attrs[key] = raw.slice(valStart, i);
      }
    } else {
      attrs[key] = "";
    }
  }

  return attrs;
}

export function scanInlineDirectives(text: string): InlineDirectiveMatch[] {
  if (!text.includes(":")) return [];

  const matches: InlineDirectiveMatch[] = [];
  let i = 0;
  const len = text.length;

  while (i < len) {
    const ch = text[i];

    // Skip escaped characters
    if (ch === "\\") {
      i += 2;
      continue;
    }

    // Skip inline code spans (`...`)
    if (ch === "`") {
      let tickCount = 0;
      while (i + tickCount < len && text[i + tickCount] === "`") tickCount++;
      const closing = text.indexOf("`".repeat(tickCount), i + tickCount);
      if (closing !== -1) {
        i = closing + tickCount;
        continue;
      }
      i += tickCount;
      continue;
    }

    if (ch === ":") {
      const prev = i > 0 ? text[i - 1] : "";
      if (prev === ":" || prev === "\\") {
        i++;
        continue;
      }

      const nameMatch = text.slice(i + 1).match(/^(hint|term|text)\[/);
      if (!nameMatch) {
        i++;
        continue;
      }

      const name = nameMatch[1] as "hint" | "term" | "text";
      const labelStart = i + 1 + name.length + 1; // after `[`
      let j = labelStart;
      let depth = 1;

      while (j < len && depth > 0) {
        const c = text[j];
        if (c === "\\") {
          j += 2;
          continue;
        }
        if (c === "`") {
          let ticks = 0;
          while (j + ticks < len && text[j + ticks] === "`") ticks++;
          const close = text.indexOf("`".repeat(ticks), j + ticks);
          if (close !== -1) {
            j = close + ticks;
            continue;
          }
          j += ticks;
          continue;
        }
        if (c === "[") depth++;
        else if (c === "]") depth--;
        j++;
      }

      if (depth !== 0) {
        i++;
        continue;
      }

      const labelEnd = j - 1;
      const label = text.slice(labelStart, labelEnd);
      let end = j;
      let attrs: Record<string, string> = {};

      if (end < len && text[end] === "{") {
        let k = end + 1;
        let quote = "";
        while (k < len) {
          const c = text[k];
          if (c === "\\") {
            k += 2;
            continue;
          }
          if (quote) {
            if (c === quote) quote = "";
          } else {
            if (c === '"' || c === "'") quote = c;
            else if (c === "}") break;
          }
          k++;
        }
        if (k < len && text[k] === "}") {
          attrs = parseDirectiveAttrs(text.slice(end + 1, k));
          end = k + 1;
        }
      }

      matches.push({
        from: i,
        to: end,
        name,
        label,
        attrs,
        raw: text.slice(i, end),
      });
      i = end;
      continue;
    }

    i++;
  }

  return matches;
}
