import type { KmnNote } from "./kmnb";

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** Decode HTML to plain text. Reports tags and entities it does not understand. */
export function htmlToText(html: string): { text: string; unknown: string[] } {
  const unknown = new Set<string>();
  const text = html
    .replace(/\r\n?/g, "\n")
    // Newlines in the source are formatting, not content: only tags break lines.
    .replace(/<br\s*\/?>\n?/gi, "\0")
    .replace(/<\/p>\n?/gi, "\0\0")
    .replace(/<p(\s[^>]*)?>/gi, "")
    .replace(/<\/?([a-z][\w-]*)[^>]*>/gi, (_, name: string) => {
      unknown.add(`<${name.toLowerCase()}>`);
      return "";
    })
    .replace(/\n/g, " ")
    .replace(/\0/g, "\n")
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) => {
      if (name !== undefined) {
        const char = NAMED[name.toLowerCase()];
        if (char === undefined) unknown.add(all);
        return char ?? all;
      }
      const code = dec !== undefined ? parseInt(dec, 10) : parseInt(hex!, 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "\ufffd";
    })
    .replace(/\u00a0/g, " ")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .replace(/^\n+|\n+$/g, "");
  return { text, unknown: [...unknown] };
}

const URL_PATTERN = /(\bhttps?:\/\/[^\s<>]+)/i;
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])(\s+)(.*)$/;

function escapeInline(text: string): string {
  return text
    .split(URL_PATTERN)
    .map((part, i) => {
      if (i % 2 === 1) return part; // a URL: escaping would break it
      return part
        .replace(/\\(?=[!-/:-@[-`{-~])/g, "\\\\")
        .replace(/[*`<$]|\[|\]|~(?=~)|=(?==)|%(?=%)/g, "\\$&")
        // Underscores inside a word are literal. No lookbehind: iOS before 16.4 lacks it.
        .replace(/_/g, (_, at: number, s: string) =>
          /[\p{L}\p{N}]$/u.test(s.slice(0, at)) && /^[\p{L}\p{N}]/u.test(s.slice(at + 1)) ? "_" : "\\_",
        )
        .replace(/(^|\s)#(?=[^\s#])/g, "$1\\#")
        .replace(/&(?=#?\w+;)/g, "\\&");
    })
    .join("");
}

/** Escape plain text so Obsidian shows it as typed. Typed lists stay lists. */
export function textToMarkdown(text: string): string {
  let inList = false;
  return text
    .split("\n")
    .map((line) => {
      if (line.trim() === "") return "";
      // "---" and "===" would become a rule or turn the line above into a heading.
      if (/^\s*([-=_*])(\s*\1)+\s*$/.test(line)) return "\\" + line.trim();
      const item = LIST_ITEM.exec(line);
      if (item) {
        // Indentation only means nesting below another item; elsewhere it makes a code block.
        const indent = inList ? item[1]! : "";
        inList = true;
        return indent + item[2]! + item[3]! + escapeInline(item[4]!);
      }
      inList = false;
      return escapeInline(line.trimStart()).replace(/^(#{1,6}(?=\s|$)|>|[-+=](?=$))/, "\\$1");
    })
    .join("\n");
}

const MAX_NAME = 100;

export function sanitizeName(raw: string): string {
  const clean = (s: string) => s.replace(/^[.\s]+|[.\s]+$/g, "");
  const name = clean(raw.replace(/[\\/:*?"<>|#^[\]\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " "));
  const short = clean([...name].slice(0, MAX_NAME).join(""));
  // Reserved device names on Windows.
  return /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(short) ? `${short}_` : short;
}

function localIso(ms: number): string {
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function noteKey(note: KmnNote): string {
  return `${note.id}-${note.created}`;
}

/** Read the kmnb_id back out of an imported file. */
export function findNoteKey(markdown: string): string | undefined {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown)?.[1];
  return frontmatter && /^kmnb_id:\s*["']?(-?\d+--?\d+)["']?\s*$/m.exec(frontmatter)?.[1];
}

export interface ConvertedNote {
  name: string;
  content: string;
  unknown: string[];
}

/** Convert a note. `isTaken` says whether a file name (without extension) is in use. */
export function convertNote(note: KmnNote, isTaken: (name: string) => boolean): ConvertedNote {
  const { text, unknown } = htmlToText(note.html);
  const title = note.title.trim();
  const firstLine = text.split("\n").find((l) => sanitizeName(l) !== "") ?? "";
  const base = sanitizeName(title) || sanitizeName(firstLine) || "Untitled";
  let name = base;
  for (let i = 2; isTaken(name); i++) name = `${base} ${i}`;

  const frontmatter = [
    "---",
    ...(title !== "" && title !== name ? [`title: ${JSON.stringify(title)}`] : []),
    `created: ${localIso(note.created)}`,
    `modified: ${localIso(note.modified)}`,
    `kmnb_id: "${noteKey(note)}"`,
    "---",
  ].join("\n");
  const body = textToMarkdown(text);
  return { name, content: body === "" ? `${frontmatter}\n` : `${frontmatter}\n\n${body}\n`, unknown };
}
