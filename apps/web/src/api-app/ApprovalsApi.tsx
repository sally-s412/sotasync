/**
 * "Chờ duyệt": one inbox for what is waiting on the signed-in member. Quotations waiting for internal approval
 * (ERP Lite, `quotation:approve`) and leave requests of their team (HRM, line managers and HR managers).
 * Quotations are decided on their own page, where the full content and the self-approval rule are shown.
 */
import { Link } from 'react-router-dom';
import { Card, Pill } from '../components/ui/primitives';
import { DataTable, confirmDialog, toast } from '../components/kit/kit';
import { dt, vnd } from '../components/kit/format';
import { Header } from '../features/shared';
import { useI18n } from '../i18n';
import { sessionPort } from '../services/data';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { salesApi } from '../services/data/http/sales';
import { hrApi, type Leave } from '../services/data/http/hr';
import { useSession } from './ApiShell';
import { EmptyState, ErrorState } from './states';

const LEAVE_TYPE: Record<string, string> = { annual: 'Phép năm', sick: 'Nghỉ ốm', unpaid: 'Nghỉ không lương', other: 'Khác' };
const fail = (e: unknown) => toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');

export function ApprovalsApiPage() {
  const { t } = useI18n();
  const s = useSession()!;
  const mods = s.modules ?? [];
  const me = useQuery('session:me', () => sessionPort.me()).data;
  const canQuote = mods.includes('sales') && !!me?.permissions.includes('quotation:approve');
  const quotes = useQuery(canQuote ? 'approvals:quotations' : null, () => salesApi.quotations({ status: 'pending_approval' }));
  const hr = useQuery(mods.includes('hrm') ? 'hr:me' : null, () => hrApi.me());
  const canLeave = !!hr.data && (hr.data.canManage || hr.data.reports > 0);
  const leave = useQuery(canLeave ? 'hr:leave:team:pending' : null, () => hrApi.leave('team', 'pending'));
  const decide = async (l: Leave, verb: 'approve' | 'reject') => {
    const r = await confirmDialog({ title: `${t(verb === 'approve' ? 'Duyệt đơn nghỉ' : 'Từ chối đơn nghỉ')} · ${l.employeeName}`, body: `${t(LEAVE_TYPE[l.type])}: ${dt(l.startDate)} – ${dt(l.endDate)} (${l.days} ${t('ngày')})`,
      confirm: t(verb === 'approve' ? 'Duyệt đơn nghỉ' : 'Từ chối đơn nghỉ'), danger: verb === 'reject', input: { label: verb === 'reject' ? t('Lý do từ chối') : t('Ghi chú (không bắt buộc)'), required: verb === 'reject' } });
    if (r === false) return;
    try { await hrApi.decide(l.id, verb, typeof r === 'string' && r.trim() ? r.trim() : undefined); invalidate('hr:'); toast(t(verb === 'approve' ? 'Đã duyệt' : 'Đã từ chối')); } catch (e) { fail(e); }
  };
  const nothing = !!me && !canQuote && (!mods.includes('hrm') || (!!hr.data && !canLeave));
  return (
    <>
      <Header crumbs={['Tổng quan']} title="Chờ duyệt" sub="Những việc đang chờ bạn quyết định." />
      {nothing && <EmptyState title="Bạn không có việc cần duyệt" body="Báo giá chờ duyệt hiện với người có quyền duyệt. Đơn nghỉ hiện với quản lý trực tiếp và quản trị viên." icon="check" />}
      {canQuote && <>
        <h3 style={{ margin: '8px 0 10px' }}>{t('Báo giá chờ duyệt')}{quotes.data && <> · {quotes.data.items.length}</>}</h3>
        {quotes.error ? <ErrorState error={quotes.error} retry={quotes.refetch} /> : (
          <Card pad={false}>
            <DataTable rows={quotes.data?.items ?? []} loading={quotes.loading} initialSort={{ key: 'total', dir: 'desc' }} rowTo={(q) => `/app/sales/quotations/${q.id}`}
              cols={[
                { key: 'no', label: 'Số', sort: (q) => q.number, render: (q) => <><b>{q.number}</b><small>{q.title}</small></> },
                { key: 'cust', label: 'Khách hàng', sort: (q) => q.customer.name, render: (q) => q.customer.name },
                { key: 'owner', label: 'Người lập', sort: (q) => q.owner.displayName, render: (q) => <>{q.owner.displayName}{q.owner.id === me?.id && <> <Pill tone="neutral">{t('Bạn lập')}</Pill></>}</> },
                { key: 'total', label: 'Tổng', num: true, sort: (q) => q.grandTotal.amount, render: (q) => vnd(q.grandTotal.amount) },
                { key: 'valid', label: 'Hiệu lực đến', sort: (q) => q.validUntil, render: (q) => dt(q.validUntil) },
                { key: 'act', label: '', render: (q) => <Link to={`/app/sales/quotations/${q.id}`}>{t('Xem và duyệt')}</Link> },
              ]}
              empty={{ title: 'Không có báo giá chờ duyệt' }} />
          </Card>
        )}
      </>}
      {canLeave && <>
        <h3 style={{ margin: '24px 0 10px' }}>{t('Đơn nghỉ chờ duyệt')}{leave.data && <> · {leave.data.items.length}</>}</h3>
        {leave.error ? <ErrorState error={leave.error} retry={leave.refetch} /> : (
          <Card pad={false}>
            <DataTable rows={leave.data?.items ?? []} loading={leave.loading} initialSort={{ key: 'when', dir: 'asc' }}
              cols={[
                { key: 'emp', label: 'Nhân viên', sort: (l) => l.employeeName, render: (l) => <b>{l.employeeName}</b> },
                { key: 'type', label: 'Loại', render: (l) => t(LEAVE_TYPE[l.type]) },
                { key: 'when', label: 'Thời gian', sort: (l) => l.startDate, render: (l) => <>{dt(l.startDate)}{l.endDate !== l.startDate && <> – {dt(l.endDate)}</>}</> },
                { key: 'days', label: 'Số ngày', num: true, render: (l) => l.days },
                { key: 'reason', label: 'Lý do', render: (l) => l.reason ?? '' },
                { key: 'act', label: '', render: (l) => <span className="row" style={{ gap: 12 }}><button className="link" onClick={() => decide(l, 'approve')}>{t('Duyệt')}</button><button className="link" onClick={() => decide(l, 'reject')}>{t('Từ chối')}</button></span> },
              ]}
              empty={{ title: 'Không có đơn nghỉ chờ duyệt' }} />
          </Card>
        )}
      </>}
    </>
  );
}
