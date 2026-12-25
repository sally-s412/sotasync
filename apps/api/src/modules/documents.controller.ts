/**
 * Printable documents: `GET /quotations/{id}/pdf` and `GET /invoices/{id}/pdf`.
 * A quotation that is not approved yet is stamped "Bản nháp". The invoice document is a payment request referring to
 * the invoice: it is not a VAT e-invoice (hoá đơn điện tử) and says so on the page.
 */
import { Controller, Get, Param, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { requireTenant } from '../platform/auth.js';
import { withTenant, type Tx } from '../platform/db.js';
import { dmy, pdfName, renderPdf, vnd, type PdfDoc } from '../platform/pdf.js';
import { isoDate } from '../platform/present.js';
import { problems } from '../platform/problem.js';

type Money = { amount: number; currency: string };
type QLine = { description: string; unit: string | null; quantity: number; unitPrice: Money; discountPercent: number; lineTotal: Money; lineNo: number };
type QTotals = { subtotal: Money; discountTotal: Money; taxTotal: Money; grandTotal: Money };
type Contact = { fullName?: string; email?: string | null; phone?: string | null } | null;
const DRAFT = new Set(['draft', 'pending_approval', 'changes_requested']);
const num = (n: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(n);

async function displayName(tx: Tx, tenantId: string, memberId: string) {
  const m = await tx.membership.findFirst({ where: { id: memberId, tenantId } });
  const u = m ? await tx.user.findUnique({ where: { id: m.userId }, select: { displayName: true } }) : null;
  return u?.displayName ?? '';
}
function partyLines(c: { taxCode: string | null; city: string | null; primaryContact: unknown }) {
  const p = c.primaryContact as Contact;
  return [c.taxCode ? `MST: ${c.taxCode}` : '', c.city ?? '', p?.fullName ? `Người liên hệ: ${p.fullName}${p.phone ? ` · ${p.phone}` : ''}` : '', p?.email ?? ''].filter(Boolean);
}

/** The quotation as a PDF, or null when it does not exist in the workspace. */
export async function quotationPdf(tx: Tx, tenantId: string, id: string) {
  const q = await tx.quotation.findUnique({ where: { id } });
  if (!q) return null;
  const [t, c, owner] = await Promise.all([tx.tenant.findUniqueOrThrow({ where: { id: tenantId } }), tx.customer.findUnique({ where: { id: q.customerId } }), displayName(tx, tenantId, q.ownerId)]);
  const lines = q.lines as unknown as QLine[]; const tot = q.totals as unknown as QTotals; const cur = q.currency;
  const doc: PdfDoc = {
    title: 'BÁO GIÁ', number: q.number, issuer: t.name,
    subtitle: DRAFT.has(q.status) ? 'Bản nháp — chưa được duyệt, chưa có giá trị chào giá chính thức.' : undefined,
    party: { label: 'Kính gửi', name: c?.name ?? '', lines: c ? partyLines(c) : [] },
    meta: [['Tiêu đề', q.title], ['Ngày lập', dmy(q.createdAt.toISOString())], ['Hiệu lực đến', dmy(isoDate(q.validUntil))], ['Người phụ trách', owner || '—'], ['Tiền tệ', cur]],
    lines: lines.map((l) => ({ no: l.lineNo, description: l.description, unit: l.unit ?? '', quantity: num(l.quantity), unitPrice: vnd(l.unitPrice.amount, cur), discount: l.discountPercent ? `${num(l.discountPercent)}%` : '', total: vnd(l.lineTotal.amount, cur) })),
    totals: [
      ['Cộng tiền hàng', vnd(tot.subtotal.amount + tot.discountTotal.amount, cur)],
      ...(tot.discountTotal.amount ? [['Chiết khấu', `−${vnd(tot.discountTotal.amount, cur)}`] as [string, string]] : []),
      ...(tot.taxTotal.amount ? [['Thuế', vnd(tot.taxTotal.amount, cur)] as [string, string]] : []),
      ['Tổng cộng', vnd(tot.grandTotal.amount, cur), true],
    ],
    notes: [
      ...(q.paymentTerms ? [`Điều khoản thanh toán: ${q.paymentTerms}`] : []),
      ...(tot.taxTotal.amount ? [] : ['Giá chưa bao gồm thuế GTGT.']),
      `Báo giá có hiệu lực đến hết ngày ${dmy(isoDate(q.validUntil))}.`,
    ],
    footer: `${t.name} · Tạo bởi SotaSync`,
  };
  return { bytes: await renderPdf(doc), name: pdfName('bao-gia', q.number) };
}

/** A payment request for the invoice as a PDF, or null when it does not exist in the workspace. */
export async function invoicePdf(tx: Tx, tenantId: string, id: string) {
  const inv = await tx.invoice.findUnique({ where: { id } });
  if (!inv) return null;
  const [t, c, so] = await Promise.all([tx.tenant.findUniqueOrThrow({ where: { id: tenantId } }), tx.customer.findUnique({ where: { id: inv.customerId } }),
    tx.salesOrder.findUnique({ where: { id: inv.salesOrderId }, select: { number: true } })]);
  const cur = inv.currency, amount = Number(inv.amount), paid = Number(inv.paidAmount);
  const doc: PdfDoc = {
    title: 'ĐỀ NGHỊ THANH TOÁN', number: inv.number, issuer: t.name,
    subtitle: inv.cancelledAt ? 'ĐÃ HUỶ — chứng từ này không còn hiệu lực.' : 'Chứng từ nội bộ, không thay thế hoá đơn GTGT / hoá đơn điện tử theo quy định.',
    party: { label: 'Kính gửi', name: c?.name ?? '', lines: c ? partyLines(c) : [] },
    meta: [['Ngày lập', dmy(isoDate(inv.issueDate))], ['Hạn thanh toán', dmy(isoDate(inv.dueDate))], ['Đơn bán', so?.number ?? '—'], ['Tiền tệ', cur]],
    lines: [{ no: 1, description: inv.description, unit: '', quantity: '', unitPrice: '', discount: '', total: vnd(amount, cur) }],
    totals: [['Số tiền', vnd(amount, cur)], ...(paid ? [['Đã thanh toán', `−${vnd(paid, cur)}`] as [string, string]] : []), ['Còn phải thanh toán', vnd(amount - paid, cur), true]],
    notes: [`Vui lòng thanh toán trước ngày ${dmy(isoDate(inv.dueDate))} và ghi số ${inv.number} trong nội dung chuyển khoản.`],
    footer: `${t.name} · Tạo bởi SotaSync`,
  };
  return { bytes: await renderPdf(doc), name: pdfName('de-nghi-thanh-toan', inv.number) };
}

function send(res: Response, f: { bytes: Uint8Array; name: string }) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${f.name}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.end(Buffer.from(f.bytes));
}

@Controller()
export class DocumentsController {
  @Get('quotations/:id/pdf')
  async quotation(@Req() req: Request, @Param('id') id: string, @Res() res: Response) {
    const c = await requireTenant(req, { permission: 'quotation:read', module: 'sales' });
    const f = await withTenant(c.tenantId, (tx) => quotationPdf(tx, c.tenantId, id));
    if (!f) throw problems.notFound('Báo giá');
    send(res, f);
  }

  @Get('invoices/:id/pdf')
  async invoice(@Req() req: Request, @Param('id') id: string, @Res() res: Response) {
    const c = await requireTenant(req, { permission: 'invoice:read', module: 'sales' });
    const f = await withTenant(c.tenantId, (tx) => invoicePdf(tx, c.tenantId, id));
    if (!f) throw problems.notFound('Hoá đơn');
    send(res, f);
  }
}
