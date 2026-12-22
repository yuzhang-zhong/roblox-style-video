/**
 * Finds Chinese, Japanese or Korean prose in a Markdown page.
 *
 * README.md is the English page; other languages have their own files behind the
 * switcher. Code, links and HTML tags may carry any language, since they are
 * examples or names, not prose. The page is read the way Markdown reads it (fences,
 * then blocks, then inline spans), so what counts as code here is what GitHub shows as code.
 */

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uf900-\ufaff\uff01-\uff60]/;

/** Blank out text but keep its line breaks, so line numbers stay true. */
const blank = (text) => text.replace(/[^\n]/g, " ");

/** Lines outside fenced code. A fence closes only on its own character, at least as long as it opened. */
function linesOutsideFences(markdown) {
  let fence = null;
  return markdown.split(/\r?\n/).map((line) => {
    if (fence) {
      const close = line.match(/^\s*(`{3,}|~{3,})\s*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
      return "";
    }
    // Text after a backtick fence cannot hold a backtick; "```a```" on one line is inline code.
    const open = line.match(/^\s*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}(?=[^`]*$)|~{3,})/);
    if (!open) return line;
    fence = open[1];
    return "";
  });
}

/** Group lines into blocks. Inline code, links and tags never run from one block into the next. */
function toBlocks(lines) {
  const startsBlock = /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|\|)/;
  const blocks = [];
  let current = null;
  lines.forEach((line, i) => {
    const previous = lines[i - 1] || "";
    if (!line.trim()) {
      current = null;
      return;
    }
    const newBlock = startsBlock.test(line) || /^\s*#{1,6}\s/.test(previous) || (/^\s*>/.test(line) && !/^\s*>/.test(previous));
    if (!current || newBlock) blocks.push((current = { line: i + 1, lines: [] }));
    current.lines.push(line);
  });
  return blocks.map((b) => ({ line: b.line, text: b.lines.join("\n") }));
}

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
  return toBlocks(linesOutsideFences(markdown)).flatMap((block) =>
    blankCodeSpans(block.text)
      .replace(/!?\[[^\]]*\]\([^)]*\)/g, blank)
      .replace(/<a\b[^>]*>[^<]*<\/a>/gi, blank)
      .replace(/<[a-z/!?][^>]*>/gi, blank)
      .split("\n")
      .map((text, i) => ({ line: block.line + i, text: text.trim() }))
      .filter(({ text }) => CJK.test(text))
  );
}
