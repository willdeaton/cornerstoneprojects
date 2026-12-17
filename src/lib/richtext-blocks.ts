/**
 * The block model of a rich-text description, for renderers that can't take
 * HTML — the quote PDF draws its text itself, one run at a time, so it needs
 * the paragraphs, lists and bold/italic/underline runs rather than the markup.
 *
 * Works on the output of `sanitizeRichText` only: that allowlist (b, strong,
 * i, em, u, ul, ol, li, br, p) is the whole grammar here. Anything else has
 * already been stripped, so an unknown tag is simply skipped. Tolerant of the
 * un-nested HTML a contentEditable produces (`<b>a<u>b</b>c</u>`): inline
 * styles are counted rather than stacked, so a close tag out of order still
 * does the right thing.
 *
 * Dependency-free and DOM-free on purpose, like the rest of the quote's
 * rendering path: the PDF is rendered in the browser during a backup export
 * and could as easily be rendered in Node.
 */

export interface RichRun {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface RichParagraph {
  type: 'paragraph';
  runs: RichRun[];
}

export interface RichList {
  type: 'list';
  ordered: boolean;
  items: RichListItem[];
}

/** One bullet: its own text as a paragraph, then any nested list or paragraph. */
export interface RichListItem {
  blocks: RichBlock[];
}

export type RichBlock = RichParagraph | RichList;

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
};

/** The entities a contentEditable or the sanitizer's own escaping produce. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code =
        body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : m;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? m;
  });
}

/** Does a block hold any visible text? */
function blockHasText(b: RichBlock): boolean {
  if (b.type === 'paragraph') return b.runs.some((r) => r.text.trim() !== '');
  return b.items.some((it) => it.blocks.some(blockHasText));
}

/**
 * Parse sanitized rich-text HTML into blocks. Whitespace is collapsed the way a
 * browser lays the same markup out: runs of spaces and newlines become one
 * space, a `<br>` becomes a newline, and a paragraph never starts or ends with
 * whitespace. Empty paragraphs and empty lists are dropped, so the result is
 * exactly what would show on screen.
 */
export function parseRichText(html: string | null | undefined): RichBlock[] {
  const src = (html ?? '').toString();
  if (src.trim() === '') return [];

  const root: RichBlock[] = [];
  // Where a finished paragraph goes: the open list item if there is one, else
  // the root. A list that opens inside an item nests under it.
  type Frame = { list: RichList; item: RichListItem | null };
  const stack: Frame[] = [];
  // Inline state is counted, not stacked — see the header comment.
  let bold = 0;
  let italic = 0;
  let underline = 0;
  let runs: RichRun[] = [];

  function target(): RichBlock[] {
    const top = stack[stack.length - 1];
    if (!top) return root;
    if (!top.item) {
      // Text inside a list but outside any <li> — give it a bullet of its own
      // rather than lose it.
      top.item = { blocks: [] };
      top.list.items.push(top.item);
    }
    return top.item.blocks;
  }

  function flush() {
    if (runs.length === 0) return;
    // Trim the paragraph's edges; the sanitizer's `<br>` runs become '\n' and
    // a trailing one is just a blank line nobody meant.
    const first = runs[0];
    first.text = first.text.replace(/^[\s\u00a0]+/, '');
    const last = runs[runs.length - 1];
    last.text = last.text.replace(/[\s\u00a0]+$/, '');
    const kept = runs.filter((r) => r.text !== '');
    runs = [];
    if (kept.length === 0) return;
    target().push({ type: 'paragraph', runs: kept });
  }

  function push(text: string) {
    if (text === '') return;
    const style = { bold: bold > 0, italic: italic > 0, underline: underline > 0 };
    const prev = runs[runs.length - 1];
    if (
      prev &&
      !!prev.bold === style.bold &&
      !!prev.italic === style.italic &&
      !!prev.underline === style.underline
    ) {
      prev.text += text;
      return;
    }
    runs.push({
      text,
      ...(style.bold ? { bold: true } : {}),
      ...(style.italic ? { italic: true } : {}),
      ...(style.underline ? { underline: true } : {}),
    });
  }

  const token = /<\s*(\/?)\s*([a-z0-9]+)\b[^>]*>|[^<]+/gi;
  let m: RegExpExecArray | null;
  while ((m = token.exec(src)) !== null) {
    if (m[2] === undefined) {
      // Text. Newlines in the source are whitespace, not line breaks — those
      // are the <br>s. Collapsed to one space as a browser would.
      push(decodeEntities(m[0]).replace(/[ \t\r\n\f]+/g, ' '));
      continue;
    }
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    switch (tag) {
      case 'b':
      case 'strong':
        bold = Math.max(0, bold + (closing ? -1 : 1));
        break;
      case 'i':
      case 'em':
        italic = Math.max(0, italic + (closing ? -1 : 1));
        break;
      case 'u':
        underline = Math.max(0, underline + (closing ? -1 : 1));
        break;
      case 'br':
        if (!closing) push('\n');
        break;
      case 'p':
        flush();
        break;
      case 'ul':
      case 'ol':
        flush();
        if (closing) {
          stack.pop();
        } else {
          const list: RichList = { type: 'list', ordered: tag === 'ol', items: [] };
          target().push(list);
          stack.push({ list, item: null });
        }
        break;
      case 'li': {
        flush();
        const top = stack[stack.length - 1];
        if (!top) break; // a stray <li> outside any list is just a paragraph break
        if (closing) {
          top.item = null;
        } else {
          top.item = { blocks: [] };
          top.list.items.push(top.item);
        }
        break;
      }
      default:
        // Not in the allowlist — the sanitizer has already removed it, but a
        // renderer handed raw markup by mistake shouldn't choke on it.
        break;
    }
  }
  flush();

  return prune(root);
}

/** Drop empty paragraphs, empty items and empty lists, recursively. */
function prune(blocks: RichBlock[]): RichBlock[] {
  const out: RichBlock[] = [];
  for (const b of blocks) {
    if (b.type === 'paragraph') {
      if (blockHasText(b)) out.push(b);
      continue;
    }
    const items = b.items
      .map((it) => ({ blocks: prune(it.blocks) }))
      .filter((it) => it.blocks.length > 0);
    if (items.length > 0) out.push({ type: 'list', ordered: b.ordered, items });
  }
  return out;
}
