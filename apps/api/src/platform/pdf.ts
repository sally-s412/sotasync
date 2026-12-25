/**
 * Printable PDF for quotations and payment requests, rendered on the server with an embedded Vietnamese-capable font, pre-subset to Latin + Vietnamese (pdf-lib's own subsetting breaks glyphs, so the files are embedded whole)
 * (Noto Sans, SIL Open Font License; files in assets/fonts, copied to dist/assets at build). A4 portrait, one or more
 * pages; the line table repeats its header on each page. Pure function of its input: no database access here.
 */
import fontkit from '@pdf-lib/fontkit';
import { readFileSync } from 'node:fs';
import { PDFDocument, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

let fonts: { regular: Uint8Array; bold: Uint8Array } | null = null;
function fontBytes() {
  if (!fonts) {
    const at = (f: string) => new Uint8Array(readFileSync(new URL(`../assets/fonts/${f}`, import.meta.url)));
    fonts = { regular: at('NotoSans-Regular.ttf'), bold: at('NotoSans-Bold.ttf') };
  }
  return fonts;
}

export interface PdfLine { no: number; description: string; unit: string; quantity: string; unitPrice: string; discount: string; total: string }
export interface PdfDoc {
  title: string;
  number: string;
  subtitle?: string;
  issuer: string;
  party: { label: string; name: string; lines: string[] };
  meta: [string, string][];
  lines?: PdfLine[];
  totals: [string, string, boolean?][];
  notes: string[];
  footer: string;
}

const A4 = { w: 595.28, h: 841.89 };
const M = 48;
const INK = rgb(0.09, 0.11, 0.16), MUTED = rgb(0.38, 0.42, 0.5), LINE = rgb(0.86, 0.88, 0.91), BRAND = rgb(0.09, 0.27, 0.71), FILL = rgb(0.96, 0.97, 0.98);

/** Splits text into lines that fit `width` at `size` (breaks on spaces; very long words are cut). */
function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.replace(/\r/g, '').split('\n')) {
    let cur = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) { cur = next; continue; }
      if (cur) out.push(cur);
      let w = word;
      while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
        let n = w.length - 1;
        while (n > 1 && font.widthOfTextAtSize(w.slice(0, n), size) > width) n--;
        out.push(w.slice(0, n)); w = w.slice(n);
      }
      cur = w;
    }
    out.push(cur);
  }
  return out;
}

export async function renderPdf(d: PdfDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const f = fontBytes();
  const reg = await pdf.embedFont(f.regular, { subset: false });
  const bold = await pdf.embedFont(f.bold, { subset: false });
  pdf.setTitle(`${d.title} ${d.number}`); pdf.setCreator('SotaSync'); pdf.setProducer('SotaSync');

  const pages: PDFPage[] = [];
  let page!: PDFPage; let y = 0;
  const newPage = () => { page = pdf.addPage([A4.w, A4.h]); pages.push(page); y = A4.h - M; };
  const text = (s: string, x: number, yy: number, o: { size?: number; font?: PDFFont; color?: ReturnType<typeof rgb>; right?: number } = {}) => {
    const size = o.size ?? 10, font = o.font ?? reg;
    const xx = o.right !== undefined ? o.right - font.widthOfTextAtSize(s, size) : x;
    page.drawText(s, { x: xx, y: yy, size, font, color: o.color ?? INK });
  };
  const ensure = (h: number, onBreak?: () => void) => { if (y - h < M + 30) { newPage(); onBreak?.(); } };

  newPage();
  // Header: issuer on the left, document title and number on the right.
  text(d.issuer, M, y - 12, { size: 13, font: bold });
  text(d.title, 0, y - 14, { size: 20, font: bold, color: BRAND, right: A4.w - M });
  text(`Số: ${d.number}`, 0, y - 32, { size: 10.5, font: bold, right: A4.w - M });
  y -= 40;
  if (d.subtitle) for (const l of wrap(d.subtitle, reg, 8.5, 360)) { text(l, 0, y - 6, { size: 8.5, color: MUTED, right: A4.w - M }); y -= 12; }
  y -= 14;
  page.drawLine({ start: { x: M, y }, end: { x: A4.w - M, y }, thickness: 1, color: LINE });
  y -= 20;

  // Party (left) and meta (right).
  const colW = (A4.w - 2 * M) / 2 - 10;
  const top = y;
  text(d.party.label.toUpperCase(), M, y, { size: 8, font: bold, color: MUTED }); y -= 15;
  for (const l of wrap(d.party.name, bold, 11.5, colW)) { text(l, M, y, { size: 11.5, font: bold }); y -= 15; }
  for (const pl of d.party.lines) for (const l of wrap(pl, reg, 9.5, colW)) { text(l, M, y, { size: 9.5, color: MUTED }); y -= 13; }
  let ym = top; const mx = M + colW + 20;
  for (const [k, v] of d.meta) {
    text(k, mx, ym, { size: 9, color: MUTED });
    const vl = wrap(v, reg, 9.5, colW - 95);
    vl.forEach((l, i) => text(l, mx + 95, ym - i * 13, { size: 9.5 }));
    ym -= 13 * vl.length + 3;
  }
  y = Math.min(y, ym) - 18;

  // Line table.
  if (d.lines?.length) {
    const cols = [
      { k: 'no', label: '#', w: 22, right: false }, { k: 'description', label: 'Mô tả', w: 0, right: false }, { k: 'unit', label: 'ĐVT', w: 44, right: false },
      { k: 'quantity', label: 'SL', w: 40, right: true }, { k: 'unitPrice', label: 'Đơn giá', w: 82, right: true }, { k: 'discount', label: 'CK', w: 34, right: true },
      { k: 'total', label: 'Thành tiền', w: 90, right: true },
    ];
    const fixed = cols.reduce((n, c) => n + c.w, 0);
    cols[1].w = A4.w - 2 * M - fixed;
    const head = () => {
      page.drawRectangle({ x: M, y: y - 20, width: A4.w - 2 * M, height: 20, color: FILL });
      let x = M;
      for (const c of cols) { text(c.label, x + 5, y - 14, { size: 8.5, font: bold, color: MUTED, ...(c.right ? { right: x + c.w - 5 } : {}) }); x += c.w; }
      y -= 20;
    };
    head();
    for (const l of d.lines) {
      const desc = wrap(l.description, reg, 9.5, cols[1].w - 10);
      const h = 8 + desc.length * 13;
      ensure(h, head);
      let x = M;
      for (const c of cols) {
        if (c.k === 'description') desc.forEach((s, i) => text(s, x + 5, y - 13 - i * 13, { size: 9.5 }));
        else { const v = String((l as unknown as Record<string, unknown>)[c.k] ?? ''); text(v, x + 5, y - 13, { size: 9.5, ...(c.right ? { right: x + c.w - 5 } : {}) }); }
        x += c.w;
      }
      y -= h;
      page.drawLine({ start: { x: M, y }, end: { x: A4.w - M, y }, thickness: 0.5, color: LINE });
    }
    y -= 10;
  }

  // Totals, right-aligned.
  for (const [k, v, strong] of d.totals) {
    ensure(20);
    const size = strong ? 11.5 : 10;
    text(k, 0, y - 12, { size, font: strong ? bold : reg, color: strong ? INK : MUTED, right: A4.w - M - 130 });
    text(v, 0, y - 12, { size, font: strong ? bold : reg, right: A4.w - M });
    y -= strong ? 20 : 16;
  }
  y -= 12;

  // Notes.
  for (const n of d.notes) {
    const ls = wrap(n, reg, 9, A4.w - 2 * M);
    ensure(ls.length * 12 + 4);
    ls.forEach((l) => { text(l, M, y - 10, { size: 9, color: MUTED }); y -= 12; });
    y -= 4;
  }

  pages.forEach((p, i) => {
    page = p;
    text(d.footer, M, M - 20, { size: 7.5, color: MUTED });
    text(`Trang ${i + 1}/${pages.length}`, 0, M - 20, { size: 7.5, color: MUTED, right: A4.w - M });
  });
  return pdf.save();
}

/** "12.500.000 ₫" style; amounts are whole đồng. */
export const vnd = (n: number, currency = 'VND') => `${new Intl.NumberFormat('vi-VN').format(n)} ${currency === 'VND' ? '₫' : currency}`;
export const dmy = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/');
/** ASCII file name for Content-Disposition (the number is ASCII already). */
export const pdfName = (prefix: string, number: string) => `${prefix}-${number.replace(/[^A-Za-z0-9._-]+/g, '-')}.pdf`;
