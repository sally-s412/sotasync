/**
 * Bell in the top bar. The badge counts what needs attention now: overdue or due-today work plus unread changes.
 * Opening the panel marks changes as read. Refreshes every minute and when the tab regains focus.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useI18n } from '../i18n';
import { toast } from '../components/kit/kit';
import { invalidate, useQuery } from '../services/data/hooks';
import { notificationsApi, type NotifGroup } from '../services/data/http/notifications';

const KEY = 'notifications';
const ago = (iso: string, t: (s: string) => string) => {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return t('vừa xong');
  if (m < 60) return `${m} ${t('phút trước')}`;
  if (m < 1440) return `${Math.round(m / 60)} ${t('giờ trước')}`;
  return `${Math.round(m / 1440)} ${t('ngày trước')}`;
};
const Bell = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </svg>
);

export function NotificationBell() {
  const { t } = useI18n();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const { data } = useQuery(KEY, () => notificationsApi.list());
  useEffect(() => {
    const id = window.setInterval(() => invalidate(KEY), 60_000);
    const focus = () => invalidate(KEY);
    window.addEventListener('focus', focus);
    return () => { window.clearInterval(id); window.removeEventListener('focus', focus); };
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', close);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close); };
  }, [open]);
  const toggle = () => {
    const next = !open; setOpen(next);
    if (next && data?.unread) void notificationsApi.seen().then(() => invalidate(KEY)).catch(() => undefined);
  };
  const go = (to: string) => { setOpen(false); nav(to); };
  const [saving, setSaving] = useState(false);
  const [mailOn, setMailOn] = useState<boolean | null>(null); // optimistic until the saved value comes back
  const setEmail = async (on: boolean) => {
    setSaving(true); setMailOn(on);
    try { await notificationsApi.setEmail(on); invalidate(KEY); toast(t(on ? 'Đã bật email thông báo' : 'Đã tắt email thông báo')); }
    catch { setMailOn(null); toast(t('Không lưu được. Vui lòng thử lại.'), 'danger'); }
    finally { setSaving(false); }
  };
  const badge = (data?.pending ?? 0) + (data?.unread ?? 0);
  const groups = (data?.groups ?? []).filter((g) => g.late + g.today + g.future > 0);
  const cell = (g: NotifGroup, k: 'late' | 'today' | 'future', label: string) => (
    <span className={`nb-n ${g[k] ? `on ${k}` : ''}`}>{g[k]} {t(label)}</span>
  );
  return (
    <div className="nb-wrap" ref={wrap}>
      <button className="nb-btn" aria-label={`${t('Thông báo')}${badge ? ` (${badge})` : ''}`} aria-expanded={open} onClick={toggle}>
        <Bell />{badge > 0 && <span className="nb-badge">{badge > 99 ? '99+' : badge}</span>}
      </button>
      {open && (
        <div className="nb-pop" role="dialog" aria-label={t('Thông báo')}>
          <p className="nb-h">{t('Việc cần làm')}</p>
          {groups.length ? groups.map((g) => (
            <button key={g.key} className="nb-group" onClick={() => go(g.link)}>
              <b>{t(g.label)}</b>
              <span className="nb-counts">{cell(g, 'late', 'Quá hạn')}{cell(g, 'today', 'Hôm nay')}{cell(g, 'future', 'Sắp tới')}</span>
            </button>
          )) : <p className="nb-empty">{t('Không có việc nào đang chờ bạn.')}</p>}
          <p className="nb-h">{t('Cập nhật gần đây')}</p>
          {data?.feed.length ? data.feed.slice(0, 15).map((f) => (
            <button key={f.id} className={`nb-item ${f.unread ? 'unread' : ''}`} onClick={() => go(f.link)}>
              <span><b>{f.actor}</b> {t(f.verb)} <b>{f.title}</b></span>
              <small>{ago(f.at, t)}</small>
            </button>
          )) : <p className="nb-empty">{t('Chưa có cập nhật nào trong 30 ngày qua.')}</p>}
          {data && (
            <div className="nb-foot">
              <label className="nb-mail">
                <input type="checkbox" checked={mailOn ?? data.email.enabled} disabled={saving} onChange={(e) => void setEmail(e.target.checked)} />
                <span>{t('Gửi cho tôi qua email')}</span>
              </label>
              <small>{data.email.configured
                ? t('Email khi có việc cần bạn duyệt, khi báo giá hoặc đơn nghỉ của bạn được xử lý, và khi được giao yêu cầu hỗ trợ.')
                : t('Hệ thống chưa bật gửi email. Thông báo vẫn hiện ở đây; email sẽ được gửi khi quản trị viên cấu hình.')}</small>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
