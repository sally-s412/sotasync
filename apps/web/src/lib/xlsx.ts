/**
 * Minimal .xlsx read/write for list export and bulk import. One sheet, inline strings, numbers as numbers.
 * Kept small on purpose (fflate only): no styles beyond a bold header, no formulas.
 */
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';

export type Cell = string | number | boolean | null | undefined;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
  // XML 1.0 forbids most control characters; Excel refuses the file if they appear.
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colName = (i: number) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

function cellXml(v: Cell, ref: string, style = 0) {
  const s = style ? ` s="${style}"` : '';
  if (v == null || v === '') return '';
  if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${s}><v>${v}</v></c>`;
  if (typeof v === 'boolean') return `<c r="${ref}"${s} t="b"><v>${v ? 1 : 0}</v></c>`;
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
}

/** Builds an .xlsx file: first row is the header (bold), then one row per record. */
export function buildXlsx(header: string[], rows: Cell[][], sheetName = 'Sheet1'): Uint8Array {
  const all = [header, ...rows];
  const widths = header.map((_, c) => Math.min(60, Math.max(8, ...all.map((r) => String(r[c] ?? '').length + 2))));
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${
  all.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => cellXml(v, `${colName(ci)}${ri + 1}`, ri === 0 ? 1 : 0)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheetName.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '))}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    'xl/worksheets/sheet1.xml': strToU8(sheet),
  };
  return zipSync(files);
}

export function downloadXlsx(fileName: string, header: string[], rows: Cell[][], sheetName?: string) {
  const blob = new Blob([buildXlsx(header, rows, sheetName) as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: fileName.endsWith('.xlsx') ? fileName : `${fileName}.xlsx` });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ------------------------------------------------ Reading (.xlsx and .csv) */

const colIndex = (ref: string) => { const m = /^([A-Z]+)/.exec(ref); let n = 0; for (const ch of m?.[1] ?? 'A') n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

/** Reads the first sheet of an .xlsx file into rows of trimmed strings. Dates stored as serial numbers come back as YYYY-MM-DD when the cell is date-formatted. */
export function readXlsx(data: Uint8Array): string[][] {
  const zip = unzipSync(data);
  const xml = (path: string) => (zip[path] ? new DOMParser().parseFromString(strFromU8(zip[path]), 'application/xml') : null);
  const shared = Array.from(xml('xl/sharedStrings.xml')?.getElementsByTagName('si') ?? []).map((si) => Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''));
  // Which style ids are date formats (built-in 14–22 or a custom code with d/m/y).
  const styles = xml('xl/styles.xml');
  const custom = new Map(Array.from(styles?.getElementsByTagName('numFmt') ?? []).map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']));
  const xfs = Array.from(styles?.getElementsByTagName('cellXfs')[0]?.getElementsByTagName('xf') ?? []);
  const isDate = xfs.map((xf) => { const id = Number(xf.getAttribute('numFmtId') ?? 0); return (id >= 14 && id <= 22) || (custom.has(id) && /[dmy]/i.test(custom.get(id)!.replace(/"[^"]*"/g, ''))); });
  const rels = xml('xl/_rels/workbook.xml.rels');
  const firstSheet = xml('xl/workbook.xml')?.getElementsByTagName('sheet')[0];
  const rid = firstSheet?.getAttribute('r:id') ?? firstSheet?.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
  const target = Array.from(rels?.getElementsByTagName('Relationship') ?? []).find((r) => r.getAttribute('Id') === rid)?.getAttribute('Target') ?? 'worksheets/sheet1.xml';
  const sheet = xml(`xl/${target.replace(/^\/?xl\//, '').replace(/^\//, '')}`);
  if (!sheet) throw new Error('Không đọc được trang tính đầu tiên.');
  const out: string[][] = [];
  for (const row of Array.from(sheet.getElementsByTagName('row'))) {
    const r: string[] = [];
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const t = c.getAttribute('t'); const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      let val = '';
      if (t === 's') val = shared[Number(v)] ?? '';
      else if (t === 'inlineStr') val = Array.from(c.getElementsByTagName('t')).map((x) => x.textContent ?? '').join('');
      else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
      else if (v !== '' && isDate[Number(c.getAttribute('s') ?? 0)]) val = new Date(Math.round((Number(v) - 25569) * 86400000)).toISOString().slice(0, 10);
      else val = v;
      r[colIndex(c.getAttribute('r') ?? 'A')] = val.trim();
    }
    out.push(Array.from(r, (x) => x ?? ''));
  }
  return out.filter((r) => r.some((x) => x !== ''));
}

/** RFC 4180 CSV (comma or semicolon, detected from the header line). */
export function readCsv(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] ?? '';
  const sep = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((x) => x !== ''));
}

export async function readSpreadsheet(file: File): Promise<string[][]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (/\.xlsx$/i.test(file.name) || (buf[0] === 0x50 && buf[1] === 0x4b)) return readXlsx(buf);
  if (/\.xls$/i.test(file.name)) throw new Error('Định dạng .xls cũ chưa được hỗ trợ. Hãy lưu lại dưới dạng .xlsx hoặc .csv.');
  return readCsv(new TextDecoder('utf-8').decode(buf));
}
