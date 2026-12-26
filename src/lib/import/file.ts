import "server-only";
import ExcelJS from "exceljs";
import { readTab, type SheetRow, type SheetTab } from "./columns";

/** What a cell shows, as text. */
function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v !== "object") return String(v).trim();
  if ("richText" in v) return v.richText.map((r) => r.text).join("").trim();
  if ("text" in v) return cellText(v.text as ExcelJS.CellValue);
  if ("result" in v) return cellText(v.result as ExcelJS.CellValue);
  return ""; // error cell, or a formula without a saved result
}

/** Excel saves CSV in UTF-8, UTF-16 or the old Windows code page. */
function decode(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    // Arabic Windows writes letters as runs of high bytes; French has them one at a time.
    const runs = Buffer.from(bytes).toString("latin1").match(/[\xc0-\xff]{3,}/g)?.length ?? 0;
    return new TextDecoder(runs > 0 ? "windows-1256" : "windows-1252").decode(bytes);
  }
}

export function parseCsv(text: string): SheetRow[] {
  const first = text.split(/\r?\n/, 1)[0];
  const sep = [";", "\t", ","].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const rows: SheetRow[] = [];
  let cells: string[] = [];
  let cell = "";
  let quoted = false;
  const endCell = () => {
    cells.push(cell.trim());
    cell = "";
  };
  const endRow = () => {
    endCell();
    rows.push({ line: rows.length + 1, cells });
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.trim()) {
      quoted = true;
      cell = "";
    } else if (c === sep) endCell();
    else if (c === "\n") endRow();
    else if (c !== "\r") cell += c;
  }
  if (cell || cells.length) endRow();
  return rows;
}

/** The sheets of an .xlsx or .csv file that hold something. Throws when the file can't be read. */
export async function readFile(name: string, bytes: Uint8Array): Promise<SheetTab[]> {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK": .xlsx is a zip
  if (!zip) {
    const tab = readTab(name, parseCsv(decode(bytes)));
    return tab ? [tab] : [];
  }
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(bytes.slice().buffer);
  return wb.worksheets.flatMap((ws) => {
    const rows: SheetRow[] = [];
    ws.eachRow((row, line) => {
      const cells: string[] = [];
      row.eachCell((cell, col) => {
        // A merged title repeats its text in every cell it covers.
        cells[col - 1] = cell.isMerged && cell.master !== cell ? "" : cellText(cell.value);
      });
      rows.push({ line, cells: Array.from(cells, (c) => c ?? "") });
    });
    const tab = readTab(ws.name, rows);
    return tab && tab.rows.length > 0 ? [tab] : [];
  });
}
