// Plain-text tables for the CLI.
//
//   renderTable([{ key: 'name', title: 'Name' }, { key: 'hp', title: 'HP', align: 'right' }], rows)

function cellText(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) return value.join(', ');
  return String(value);
}

/** Display width; wide CJK/emoji count as 2 so columns stay lined up. */
export function displayWidth(text) {
  let w = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x300 && cp <= 0x36f) continue;
    w += cp >= 0x1100 && (cp <= 0x115f || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe4f) || (cp >= 0xff00 && cp <= 0xff60) || (cp >= 0x1f300 && cp <= 0x1faff)) ? 2 : 1;
  }
  return w;
}

function pad(text, width, align) {
  const gap = Math.max(0, width - displayWidth(text));
  return align === 'right' ? ' '.repeat(gap) + text : text + ' '.repeat(gap);
}

function truncate(text, max) {
  if (!max || displayWidth(text) <= max) return text;
  let out = '';
  for (const ch of text) {
    if (displayWidth(out + ch) > max - 1) break;
    out += ch;
  }
  return `${out}…`;
}

/**
 * @param {Array<{key: string, title?: string, align?: 'left'|'right', max?: number, format?: (v, row) => any}>} columns
 * @param {object[]} rows
 * @param {{ empty?: string }} [opts]
 */
export function renderTable(columns, rows, opts = {}) {
  if (!rows.length) return `${opts.empty ?? '(none)'}\n`;
  const cells = rows.map((row) => columns.map((c) => truncate(cellText(c.format ? c.format(row[c.key], row) : row[c.key]), c.max)));
  const titles = columns.map((c) => c.title ?? c.key);
  const widths = columns.map((c, i) => Math.max(displayWidth(titles[i]), ...cells.map((r) => displayWidth(r[i]))));
  const line = (parts) => parts.map((p, i) => pad(p, widths[i], columns[i].align)).join('  ').trimEnd();
  const out = [line(titles), line(widths.map((w) => '-'.repeat(w)))];
  for (const r of cells) out.push(line(r));
  return `${out.join('\n')}\n`;
}

/** "Key: value" lines with the keys lined up. */
export function renderPairs(pairs) {
  const entries = pairs.filter(([, v]) => v !== undefined);
  const width = Math.max(0, ...entries.map(([k]) => displayWidth(k)));
  return `${entries.map(([k, v]) => `${pad(`${k}:`, width + 1)} ${cellText(v)}`.trimEnd()).join('\n')}\n`;
}
