/**
 * Finds Chinese, Japanese or Korean prose in a Markdown page.
 *
 * README.md is the English page; other languages have their own files behind the
 * switcher. Code, links and HTML tags may carry any language, since they are
 * examples or names, not prose. The page is read in Markdown's own two steps:
 * `proseBlocks` follows CommonMark's block structure (quotes and list items hold
 * fences, indented code, tables and paragraphs), then code spans are matched inside
 * one block at a time. HTML blocks are read as paragraphs.
 */

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff01-\uff60]/;

const QUOTE = /^ {0,3}> ?/;
const LIST_ITEM = /^( {0,3}(?:[-*+]|(\d{1,9})[.)]))( +|$)/;
const RULE = /^ {0,3}([-*_])(?: *\1){2,} *$/;
const HEADING = /^ {0,3}#{1,6}(?: |$)/;
const UNDERLINE = /^ {0,3}(?:=+|-+) *$/;
// Text after a backtick fence cannot hold a backtick; "```a```" on one line is inline code.
const FENCE = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/;
const TABLE_RULE = /^ {0,3}(?:\| *)?:?-+:? *(?:\| *:?-+:? *)*\|? *$/;

const indentOf = (text) => text.length - text.trimStart().length;
/** Tabs count to the next multiple of four columns. */
const expandTabs = (text) => text.replace(/([^\t]*)\t/g, (_, before) => before + " ".repeat(4 - (before.length % 4)));
const cells = (row) => row.trim().replace(/^\||(?<!\\)\|$/g, "").split(/(?<!\\)\|/);

/**
 * The page's text blocks outside code, as `{ line, text }`, without quote and list
 * markers. Inline code never runs from one block into the next.
 */
function proseBlocks(markdown) {
  const blocks = [];
  const add = (line, text) => blocks[blocks.push({ line, text }) - 1];
  let containers = []; // open quotes and list items, outermost first
  let leaf = null; // what the innermost container is in the middle of

  markdown.split(/\r?\n/).forEach((raw, i) => {
    const number = i + 1;
    let rest = expandTabs(raw);

    // Which open containers does this line continue?
    let depth = 0;
    for (const c of containers) {
      // A blank line belongs to its list item, unless the item has nothing in it yet.
      const continues = c.quote ? QUOTE.test(rest) : rest.trim() ? indentOf(rest) >= c.indent : c.emptyAt !== i;
      if (!continues) break;
      rest = c.quote ? rest.replace(QUOTE, "") : rest.slice(c.indent);
      depth++;
    }
    let inside = depth === containers.length;
    const leave = () => {
      if (!inside) leaf = null;
      containers = containers.slice(0, depth);
      inside = true;
    };

    if (leaf?.fence && inside) {
      const close = rest.match(/^ {0,3}(`{3,}|~{3,}) *$/);
      if (close && close[1][0] === leaf.fence[0] && close[1].length >= leaf.fence.length) leaf = null;
      return;
    }
    if (leaf?.paragraph && inside && UNDERLINE.test(rest)) {
      leaf = null;
      return;
    }

    // Does it open new ones?
    while (indentOf(rest) < 4 && !RULE.test(rest)) {
      const item = rest.match(LIST_ITEM);
      // Only a non-empty item, numbered 1 if at all, can interrupt a paragraph.
      const blocked = item && leaf?.paragraph && inside && (!rest.slice(item[0].length).trim() || Number(item[2] ?? 1) !== 1);
      if (!QUOTE.test(rest) && (!item || blocked)) break;
      leave();
      leaf = null;
      if (QUOTE.test(rest)) {
        containers.push({ quote: true });
        rest = rest.replace(QUOTE, "");
      } else {
        const text = rest.slice(item[0].length);
        const indent = item[1].length + (text && item[3].length < 5 ? item[3].length : 1);
        containers.push({ indent, emptyAt: text.trim() ? 0 : number });
        rest = rest.slice(indent);
      }
      depth++;
    }

    // What is left is the line's own content.
    if (!rest.trim()) {
      leave();
      leaf = null;
      return;
    }
    const indented = indentOf(rest) >= 4;
    const fence = rest.match(FENCE);
    if (indented && !leaf?.paragraph) {
      leave(); // indented code
      leaf = null;
    } else if (!indented && fence) {
      leave();
      leaf = { fence: fence[1] };
    } else if (!indented && (RULE.test(rest) || HEADING.test(rest))) {
      leave();
      leaf = null;
      add(number, rest);
    } else if (leaf?.paragraph) {
      // A paragraph goes on even where the line drops its quote or list indent.
      const { paragraph } = leaf;
      const lines = paragraph.text.split("\n");
      const header = lines[lines.length - 1];
      if (inside && TABLE_RULE.test(rest) && cells(header).length === cells(rest).length) {
        paragraph.text = lines.slice(0, -1).join("\n");
        cells(header).forEach((cell) => add(number - 1, cell));
        leaf = { table: true };
      } else {
        paragraph.text += `\n${rest}`;
      }
    } else if (leaf?.table && inside) {
      cells(rest).forEach((cell) => add(number, cell));
    } else {
      leave();
      leaf = { paragraph: add(number, rest) };
    }
  });
  return blocks;
}

/** Blank out text but keep its line breaks, so line numbers stay true. */
const blank = (text) => text.replace(/[^\n]/g, " ");

/** Blank out code spans: a run of N backticks closes at the next run of exactly N. An unmatched run is plain text. */
function blankCodeSpans(text) {
  const token = /\\[^\n]|`+/g;
  let out = "";
  let from = 0;
  for (let open; (open = token.exec(text)); ) {
    if (open[0][0] === "\\") continue;
    const close = [...text.slice(token.lastIndex).matchAll(/`+/g)].find((run) => run[0].length === open[0].length);
    if (!close) continue;
    const end = token.lastIndex + close.index + close[0].length;
    out += text.slice(from, open.index) + blank(text.slice(open.index, end));
    from = token.lastIndex = end;
  }
  return out + text.slice(from);
}

/** Every line of a Markdown page whose prose holds Chinese, Japanese or Korean text, as `{ line, text }`. */
export function cjkProse(markdown) {
  return proseBlocks(markdown).flatMap((block) =>
    blankCodeSpans(block.text)
      .replace(/!?\[[^\]]*\]\([^)]*\)/g, blank)
      .replace(/<a\b[^>]*>[^<]*<\/a>/gi, blank)
      .replace(/<[a-z/!?][^>]*>/gi, blank)
      .split("\n")
      .map((text, i) => ({ line: block.line + i, text: text.trim() }))
      .filter(({ text }) => CJK.test(text))
  );
}
