// Small RFC 4180 CSV reader/writer. Handles quoted fields, doubled quotes,
// commas and newlines inside quotes, CRLF line ends and a UTF-8 BOM.

/**
 * Parse CSV text into rows of strings.
 * @param {string} text
 * @returns {{ rows: string[][], lines: number[] }} lines[i] = 1-based line where row i starts
 */
export function parseCsvRows(text) {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows = [];
  const lines = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let line = 1;
  let rowLine = 1;
  let fieldStarted = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === '\n') line += 1;
        field += ch;
      }
      continue;
    }
    if (ch === '"' && !fieldStarted) {
      inQuotes = true;
      fieldStarted = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
      fieldStarted = false;
    } else if (ch === '\r') {
      // ignore, the \n that follows ends the row
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      lines.push(rowLine);
      row = [];
      field = '';
      fieldStarted = false;
      line += 1;
      rowLine = line;
    } else {
      field += ch;
      fieldStarted = true;
    }
  }
  if (inQuotes) {
    const err = new Error(`unclosed quote starting on line ${rowLine}`);
    err.line = rowLine;
    throw err;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
    lines.push(rowLine);
  }
  return { rows, lines };
}

/**
 * Parse CSV with a header row into objects. Blank lines are skipped.
 * Header names are trimmed and lowercased.
 * @returns {{ header: string[], records: Array<{line: number, values: Record<string,string>}> }}
 */
export function parseCsv(text) {
  const { rows, lines } = parseCsvRows(text);
  const first = rows.findIndex((r) => !(r.length === 1 && r[0].trim() === ''));
  if (first === -1) return { header: [], records: [] };
  const header = rows[first].map((h) => h.trim().toLowerCase());
  const records = [];
  for (let i = first + 1; i < rows.length; i += 1) {
    const r = rows[i];
    if (r.length === 1 && r[0].trim() === '') continue;
    const values = {};
    header.forEach((h, idx) => {
      values[h] = (r[idx] ?? '').trim();
    });
    if (r.length > header.length) values.__extra = r.slice(header.length);
    records.push({ line: lines[i], values });
  }
  return { header, records };
}

function quote(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Write rows as CSV.
 * @param {string[]} columns
 * @param {object[]} records values read by column name
 */
export function toCsv(columns, records) {
  const out = [columns.map(quote).join(',')];
  for (const rec of records) out.push(columns.map((c) => quote(rec[c])).join(','));
  return `${out.join('\n')}\n`;
}
