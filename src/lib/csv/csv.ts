/**
 * RFC 4180 CSV: quoted fields, doubled quotes, commas and newlines inside
 * quotes, CRLF or LF line endings, optional UTF-8 BOM.
 */

export class CsvParseError extends Error {
  constructor(
    message: string,
    public readonly line: number,
  ) {
    super(`${message} (line ${line})`);
  }
}

/** Parse CSV text into rows of raw string cells. Blank lines are skipped. */
export function parseCsv(text: string): string[][] {
  const input = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let fieldStarted = false;
  let line = 1;
  let quoteLine = 1;

  const endRow = () => {
    row.push(field);
    if (!(row.length === 1 && row[0] === "" && !fieldStarted)) rows.push(row);
    row = [];
    field = "";
    fieldStarted = false;
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") line++;
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      if (field !== "") throw new CsvParseError("Unexpected quote inside a field", line);
      inQuotes = true;
      fieldStarted = true;
      quoteLine = line;
    } else if (ch === ",") {
      row.push(field);
      field = "";
      fieldStarted = true;
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && input[i + 1] === "\n") i++;
      endRow();
      line++;
    } else {
      field += ch;
      fieldStarted = true;
    }
  }
  if (inQuotes) throw new CsvParseError("Unclosed quote", quoteLine);
  if (field !== "" || row.length > 0 || fieldStarted) endRow();
  return rows;
}

/**
 * Header row + data rows → records keyed by (trimmed, lowercased) header.
 * `line` is the 1-based row number as a spreadsheet would show it.
 */
export function csvToRecords(text: string): {
  headers: string[];
  records: { line: number; values: Record<string, string> }[];
} {
  const [headerRow, ...dataRows] = parseCsv(text);
  if (!headerRow) return { headers: [], records: [] };
  const headers = headerRow.map((h) => h.trim().toLowerCase());
  const records = dataRows
    .map((cells, index) => ({
      line: index + 2,
      values: Object.fromEntries(headers.map((h, i) => [h, (cells[i] ?? "").trim()])),
    }))
    .filter((r) => Object.values(r.values).some((v) => v !== ""));
  return { headers, records };
}

function escapeCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let text = String(value);
  // Spreadsheet formula injection: neutralize cells a spreadsheet would execute.
  if (/^[=+\-@\t\r]/.test(text) && !/^-?\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Rows → CSV text (CRLF line endings, as Excel expects). */
export function toCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return [headers, ...rows].map((r) => r.map(escapeCell).join(",")).join("\r\n") + "\r\n";
}
