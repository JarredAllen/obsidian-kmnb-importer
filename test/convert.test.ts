import assert from "node:assert/strict";
import { test } from "node:test";
import { convertNote, findNoteKey, htmlToText, noteKey, sanitizeName, textToMarkdown } from "../src/convert";

const note = (over = {}) => ({
  id: "-9190852034848201376", title: "Title", html: '<p dir="ltr">Body</p>', deleted: false,
  created: 1767000000000, modified: 1767000001000, ...over,
});

test("paragraphs, breaks and entities", () => {
  const { text, unknown } = htmlToText('<p dir="ltr">a<br>\nb &amp; c&#160;d</p>\n<p dir="ltr">&#128077; &lt;x&gt;</p>');
  assert.equal(text, "a\nb & c d\n\n\u{1F44D} <x>");
  assert.deepEqual(unknown, []);
});

test("entities are decoded once", () => assert.equal(htmlToText("<p>&amp;lt;</p>").text, "&lt;"));

test("unknown tags keep their text and are reported", () =>
  assert.deepEqual(htmlToText("<p><b>hi</b></p>"), { text: "hi", unknown: ["<b>"] }));

test("markdown syntax is escaped", () => {
  const cases: [string, string][] = [
    ["# not heading", "\\# not heading"],
    ["#tag and Bag #56", "\\#tag and Bag \\#56"],
    ["[[link]]", "\\[\\[link\\]\\]"],
    ["a*b* <i> `c`", "a\\*b\\* \\<i> \\`c\\`"],
    ["_x_ snake_case", "\\_x\\_ snake_case"],
    ["text\n---", "text\n\\---"],
    ["> quote", "\\> quote"],
    ["    indented", "indented"],
    ["&lt;", "\\&lt;"],
    ["==a== $1 $2", "\\==a\\== \\$1 \\$2"],
  ];
  for (const [input, expected] of cases) assert.equal(textToMarkdown(input), expected);
});

test("lists and URLs survive", () => {
  for (const s of ["- a\n  - b\n1. c", "see https://x.test/a_b_#c*d ok"]) assert.equal(textToMarkdown(s), s);
});

test("file names", () => {
  assert.equal(sanitizeName(' a/b: "c"? '), "a b c");
  assert.equal(sanitizeName("..."), "");
  assert.equal(sanitizeName("CON"), "CON_");
  assert.equal([...sanitizeName("\u{1F44D}".repeat(300))].length, 100);
});

test("names fall back and avoid collisions", () => {
  const free = () => false;
  assert.equal(convertNote(note({ title: "" }), free).name, "Body");
  assert.equal(convertNote(note({ title: "", html: "" }), free).name, "Untitled");
  assert.equal(convertNote(note(), (n) => ["Title", "Title 2"].includes(n)).name, "Title 3");
});

test("frontmatter keeps the original title and a readable key", () => {
  const n = note({ title: 'A/"B"' });
  const { content } = convertNote(n, () => false);
  assert.match(content, /^title: "A\/\\"B\\""$/m);
  assert.equal(findNoteKey(content), noteKey(n));
  assert.equal(findNoteKey('kmnb_id: "1-2"'), undefined);
});
