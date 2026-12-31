export type CsvError = { error: "invalid_csv"; line: number; column: number };
export const csvError = (line: number, column: number): CsvError => ({
  error: "invalid_csv",
  line,
  column,
});

export const maxCsvBytes = 2_000_000;
type Row = { line: number; cells: string[] };
type State = "start" | "quoted" | "closed" | "text";

const decode = (bytes: Uint8Array) => {
  try {
    return { input: new TextDecoder("utf-8", { fatal: true }).decode(bytes), invalid: -1 };
  } catch {
    // Match legitimate replacement characters back to their UTF-8 bytes.
    const input = new TextDecoder().decode(bytes);
    const encoder = new TextEncoder();
    const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    const cursor = { offset: bom ? 3 : 0, start: 0 };
    for (const match of input.matchAll(/\uFFFD/g)) {
      const index = match.index;
      cursor.offset += encoder.encode(input.slice(cursor.start, index)).length;
      const { offset } = cursor;
      if (bytes[offset] !== 0xef || bytes[offset + 1] !== 0xbf || bytes[offset + 2] !== 0xbd)
        return { input, invalid: index };
      cursor.offset += 3;
      cursor.start = index + 1;
    }
    return { input, invalid: 0 };
  }
};

const readRows = (input: string, invalid: number): Row[] | CsvError => {
  const rows: Row[] = [];
  const cursor: { cells: string[]; field: string; state: State; rowLine: number; line: number } = {
    cells: [],
    field: "",
    state: "start",
    rowLine: 1,
    line: 1,
  };
  const finishField = () => {
    cursor.cells.push(cursor.field);
    cursor.field = "";
    cursor.state = "start";
  };
  const finishRow = () => {
    finishField();
    rows.push({ line: cursor.rowLine, cells: cursor.cells });
    cursor.cells = [];
  };
  // let: escaped quotes and CRLF both consume a second character.
  for (let i = 0; i < input.length; i++) {
    if (i === invalid) return csvError(cursor.line, cursor.cells.length + 1);
    const char = input[i];
    if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i++;
      if (cursor.state === "quoted") cursor.field += "\n";
      else finishRow();
      cursor.line++;
      if (cursor.state !== "quoted") cursor.rowLine = cursor.line;
    } else if (cursor.state === "quoted") {
      if (char !== '"') cursor.field += char;
      else if (input[i + 1] === '"') {
        cursor.field += '"';
        i++;
      } else cursor.state = "closed";
    } else if (char === ";") {
      finishField();
    } else if (char === '"' && cursor.state === "start") {
      cursor.state = "quoted";
    } else if (char === '"' || cursor.state === "closed") {
      return csvError(cursor.line, cursor.cells.length + 1);
    } else {
      cursor.field += char;
      cursor.state = "text";
    }
  }
  if (cursor.state === "quoted") return csvError(cursor.line, cursor.cells.length + 1);
  if (cursor.cells.length || cursor.state !== "start") finishRow();
  return rows;
};

export const csvRows = (bytes: Uint8Array, header: readonly string[]): Row[] | CsvError => {
  if (bytes.length > maxCsvBytes) return csvError(1, 1);
  const { input, invalid } = decode(bytes);
  const rows = readRows(input, invalid);
  if ("error" in rows) return rows;
  const first = rows[0];
  const mismatch = header.findIndex((column, i) => first?.cells[i] !== column);
  if (mismatch !== -1) return csvError(1, mismatch + 1);
  for (const row of rows) {
    if (row.cells.length !== header.length)
      return csvError(row.line, Math.min(row.cells.length, header.length) + 1);
  }
  return rows.slice(1);
};
