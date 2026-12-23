/** Developer access (Demo): API keys and webhooks. Keys are shown once and only a prefix + last 4 are stored.
 * The Demo never calls webhook URLs, so the delivery log stays empty. */
import type { ApiKey, Webhook } from '../domain/types';
import { assertCan, audit, fail } from './core';
import { nextId, nowISO, update } from './store';

export const API_SCOPES: { value: string; label: string }[] = [
  { value: 'crm.read', label: 'CRM · đọc' }, { value: 'crm.write', label: 'CRM · ghi' },
  { value: 'erp.read', label: 'ERP · đọc' }, { value: 'erp.write', label: 'ERP · ghi' }, { value: 'hrm.read', label: 'Nhân sự · đọc' },
];
export const WEBHOOK_EVENTS: { value: string; label: string }[] = [
  { value: 'lead.created', label: 'Lead mới' }, { value: 'quote.accepted', label: 'Khách chấp nhận báo giá' }, { value: 'order.created', label: 'Đơn bán mới' },
  { value: 'invoice.overdue', label: 'Hoá đơn quá hạn' }, { value: 'payment.recorded', label: 'Ghi nhận thanh toán' }, { value: 'ticket.created', label: 'Yêu cầu CSKH mới' },
];
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const randomToken = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => ALPHA[b % ALPHA.length]).join('');

export function createApiKey(v: { name: string; scopes: string[] }) {
  return update((d) => {
    assertCan(d, 'admin.settings');
    if (!v.name.trim()) fail('Nhập tên khoá');
    if (!v.scopes.length) fail('Chọn ít nhất một quyền');
    const secret = `ss_demo_${randomToken(32)}`;
    const k: ApiKey = { id: nextId(d, 'key', 'key-'), name: v.name.trim(), prefix: 'ss_demo_', last4: secret.slice(-4), scopes: v.scopes, createdBy: d.currentUserId, createdAt: nowISO() };
    d.apiKeys.unshift(k);
    audit(d, 'settings', k.id, 'Tạo khoá API', `${k.name} · ${k.scopes.join(', ')}`);
    return { key: k, secret };
  });
}
export function revokeApiKey(id: string) {
  update((d) => {
    assertCan(d, 'admin.settings');
    const k = d.apiKeys.find((x) => x.id === id) ?? fail('Không tìm thấy khoá');
    if (k.revokedAt) fail('Khoá đã bị thu hồi');
    k.revokedAt = nowISO(); k.revokedBy = d.currentUserId;
    audit(d, 'settings', k.id, 'Thu hồi khoá API', k.name);
  });
}
/** HTTPS only, public host names only (no localhost, IP addresses or internal names). */
export function validateWebhookUrl(raw: string) {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return 'Địa chỉ không hợp lệ'; }
  if (u.protocol !== 'https:') return 'Chỉ chấp nhận địa chỉ https://';
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':')) return 'Dùng tên miền công khai, không dùng localhost, IP hay tên nội bộ';
  if (u.username || u.password) return 'Không đưa thông tin đăng nhập vào địa chỉ';
  return '';
}
export function saveWebhook(v: { id?: string; url: string; events: string[] }) {
  return update((d) => {
    assertCan(d, 'admin.settings');
    const err = validateWebhookUrl(v.url); if (err) fail(err);
    if (!v.events.length) fail('Chọn ít nhất một sự kiện');
    const url = new URL(v.url.trim()).toString();
    if (v.id) {
      const w = d.webhooks.find((x) => x.id === v.id) ?? fail('Không tìm thấy webhook');
      Object.assign(w, { url, events: v.events });
      audit(d, 'settings', w.id, 'Sửa webhook', url);
      return { hook: w, secret: '' };
    }
    if (d.webhooks.some((x) => x.url === url)) fail('Địa chỉ đã được đăng ký');
    const secret = `whsec_${randomToken(24)}`;
    const w: Webhook = { id: nextId(d, 'hook', 'wh-'), url, events: v.events, enabled: true, secretLast4: secret.slice(-4), createdBy: d.currentUserId, createdAt: nowISO() };
    d.webhooks.unshift(w);
    audit(d, 'settings', w.id, 'Thêm webhook', `${url} · ${v.events.join(', ')}`);
    return { hook: w, secret };
  });
}
export function toggleWebhook(id: string) {
  update((d) => {
    assertCan(d, 'admin.settings');
    const w = d.webhooks.find((x) => x.id === id) ?? fail('Không tìm thấy webhook');
    w.enabled = !w.enabled;
    audit(d, 'settings', w.id, w.enabled ? 'Bật webhook' : 'Tắt webhook', w.url);
  });
}
export function deleteWebhook(id: string) {
  update((d) => {
    assertCan(d, 'admin.settings');
    const w = d.webhooks.find((x) => x.id === id) ?? fail('Không tìm thấy webhook');
    d.webhooks = d.webhooks.filter((x) => x.id !== id);
    audit(d, 'settings', id, 'Xoá webhook', w.url);
  });
}
