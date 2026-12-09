import { Link } from 'react-router-dom';
import { OPP_STAGES, TICKET_STATUS, PRIORITY } from '../../domain/labels';
import { agingBucket, daysBetween, invoiceBalance, invoiceState, quoteTotals } from '../../domain/rules';
import { useDb, today, nowISO } from '../../services/store';
import { canSeeRef, accountName, can, me, refLink, roleOf, userName } from '../../services/core';
import { resolveSuggestion } from '../../services/ai';
import { Card, Pill } from '../../components/ui/primitives';
import { BarList, ColumnChart, Funnel, Kpi, Stack100, run } from '../../components/kit/kit';
import { dt, short, vnd } from '../../components/kit/format';
import { Header, Owner, Status } from '../shared';
import { ActivityList } from '../crm/activities';
import { addDays } from '../../data/seed/util';
import { Icon } from '../../design-system/Icon';
import type { Db } from '../../data/seed';

const open = (d: Db) => d.opportunities.filter((o) => !['won', 'lost'].includes(o.stage));
const ar = (d: Db) => d.invoices.reduce((a, i) => a + invoiceBalance(i, d.payments).remaining, 0);
const overdue = (d: Db, T: string) => d.invoices.filter((i) => invoiceState(i, d.payments, T) === 'overdue');
/** Collections by month (last 6 months) computed from recorded payments. */
function monthly(d: Db, T: string, pick: 'payments' | 'won') {
  const months = Array.from({ length: 6 }, (_, i) => { const t = new Date(Date.UTC(+T.slice(0, 4), +T.slice(5, 7) - 1 - (5 - i), 1)); return t.toISOString().slice(0, 7); });
  return months.map((m) => ({ label: `T${Number(m.slice(5))}`, value: pick === 'payments' ? d.payments.filter((p) => p.date.startsWith(m)).reduce((a, p) => a + p.amount, 0) : d.orders.filter((o) => o.createdAt.startsWith(m)).reduce((a, o) => a + o.total, 0) }));
}

function Suggestions() {
  const d = useDb();
  const list = d.suggestions.filter((s) => s.status === 'open' && canSeeRef(d, s.related?.type)).slice(0, 4);
  return (
    <Card title={<span className="row" style={{ gap: 8 }}><Icon name="sparkles" size={16} />Gợi ý cho bạn</span>} extra={<Link className="link" to="/app/ai">Tất cả</Link>}>
      {list.length ? <div className="hlist">{list.map((s) => { const r = s.related ? refLink(d, s.related.type, s.related.id) : null; return (
        <div key={s.id}><span className="grow">{r ? <Link className="rl" to={r.to}><b>{s.title}</b></Link> : <b>{s.title}</b>}<small>{s.detail}</small><small>Căn cứ: {s.source}</small></span>
          <button className="link" onClick={() => run(() => resolveSuggestion(s.id, 'dismissed'), 'Đã bỏ qua gợi ý')}>Bỏ qua</button></div>); })}</div>
        : <p className="note">Không có gợi ý mới.</p>}
    </Card>
  );
}

export function PersonalHome() {
  const d = useDb();
  const u = me(d);
  const T = today();
  const myActs = d.activities.filter((a) => a.ownerId === u.id && !a.done && a.due <= addDays(T, 2));
  const myApprovals = d.approvals.filter((a) => a.status === 'pending' && a.approverId === u.id);
  const myLeaves = can(d, 'hrm.approve') ? d.leaves.filter((l) => l.status === 'pending') : [];
  const myOpps = open(d).filter((o) => o.ownerId === u.id || can(d, 'dash.exec'));
  const myDrafts = d.messages.filter((m) => m.createdBy === u.id && ['draft', 'reviewed', 'verified'].includes(m.status));
  const myTickets = d.tickets.filter((t) => t.ownerId === u.id && !['resolved', 'closed'].includes(t.status));
  const hour = new Date().getHours();
  return (
    <>
      <Header crumbs={['Trang cá nhân']} title={`${hour < 11 ? 'Chào buổi sáng' : hour < 18 ? 'Chào buổi chiều' : 'Chào buổi tối'}, ${u.name.split(' ').slice(-1)[0]}`} sub={`${roleOf(d, u).name} · ${dt(T)}`} />
      <div className="kpis">
        <Kpi label="Việc cần làm (2 ngày tới)" value={myActs.length} sub={`${myActs.filter((a) => a.due < T).length} quá hạn`} to="/app/crm/activities?state=open" tone={myActs.some((a) => a.due < T) ? 'warn' : undefined} />
        {(myApprovals.length > 0 || can(d, 'erp.approve')) && <Kpi label="Chờ bạn duyệt" value={myApprovals.length + myLeaves.length} sub={`${myApprovals.length} báo giá · ${myLeaves.length} đơn nghỉ`} to="/app/erp/approvals?mine=me" />}
        {can(d, 'crm.view') && <Kpi label={can(d, 'dash.exec') ? 'Pipeline mở (toàn công ty)' : 'Pipeline của tôi'} value={short(myOpps.reduce((a, o) => a + o.value, 0))} sub={`${myOpps.length} cơ hội`} to="/app/crm/opportunities" />}
        {can(d, 'erp.payment') && <Kpi label="Công nợ quá hạn" value={short(overdue(d, T).reduce((a, i) => a + invoiceBalance(i, d.payments).remaining, 0))} sub={`${overdue(d, T).length} hoá đơn`} to="/app/erp/receivables?state=overdue" tone="danger" />}
        {myTickets.length > 0 && <Kpi label="Yêu cầu hỗ trợ của tôi" value={myTickets.length} to={`/app/erp/tickets?owner=${u.id}`} />}
        {can(d, 'ai.use') && <Kpi label="Email đang soạn" value={myDrafts.length} sub="Chờ duyệt / xác minh" to="/app/ai/review" />}
      </div>
      <div className="dgrid">
        <div className="stack">
          <Card title="Việc của tôi" extra={<Link className="link" to="/app/crm/calendar">Lịch</Link>}>
            <ActivityList items={myActs} />
          </Card>
          {myApprovals.length > 0 && (
            <Card title="Chờ bạn duyệt">
              <div className="hlist">{myApprovals.map((a) => <div key={a.id}><span className="grow"><Link className="rl" to={`/app/erp/approvals/${a.id}`}><b>{a.title}</b></Link><small>{userName(d, a.requesterId)} · {vnd(a.amount ?? 0)}</small></span><Pill tone="info">Chờ duyệt</Pill></div>)}</div>
            </Card>
          )}
          {can(d, 'crm.view') && (
            <Card title="Cơ hội sắp chốt" pad={false}>
              <table className="tbl"><thead><tr><th>Khách hàng</th><th>Giai đoạn</th><th className="num">Giá trị</th><th>Dự kiến chốt</th></tr></thead><tbody>
                {myOpps.sort((a, b) => a.closeDate.localeCompare(b.closeDate)).slice(0, 5).map((o) => <tr key={o.id}><td><Link className="id" to={`/app/crm/opportunities/${o.id}`}>{accountName(d, o.accountId)}</Link><small>{o.name}</small></td><td>{OPP_STAGES.find((s) => s.id === o.stage)?.label}</td><td className="num">{short(o.value)}</td><td style={{ color: o.closeDate < T ? 'var(--kk-danger)' : undefined }}>{dt(o.closeDate)}</td></tr>)}
              </tbody></table>
            </Card>
          )}
        </div>
        <div className="stack">
          {can(d, 'ai.use') && <Suggestions />}
          <Card title="Lối tắt">
            <div className="stack" style={{ gap: 8 }}>
              {can(d, 'crm.edit') && <Link className="rl" to="/app/crm/leads">+ Thêm lead</Link>}
              {can(d, 'erp.edit') && <Link className="rl" to="/app/erp/quotes/new">+ Tạo báo giá</Link>}
              {can(d, 'erp.payment') && <Link className="rl" to="/app/erp/receivables">Ghi nhận thanh toán</Link>}
              <Link className="rl" to="/app/hrm/leave">Tạo đơn nghỉ phép</Link>
              {can(d, 'dash.exec') && <Link className="rl" to="/app/dash/executive">Dashboard điều hành</Link>}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

export function ExecutiveDash() {
  const d = useDb();
  const T = today();
  const o = open(d);
  const won90 = d.orders.filter((x) => x.createdAt >= addDays(T, -90));
  const od = overdue(d, T);
  const tOpen = d.tickets.filter((t) => !['resolved', 'closed'].includes(t.status));
  const breach = tOpen.filter((t) => t.slaDue < nowISO());
  const head = d.employees.filter((e) => e.status !== 'resigned');
  return (
    <>
      <Header crumbs={['Dashboard']} title="Điều hành" sub={`Toàn cảnh kinh doanh, tài chính, vận hành và nhân sự · tính đến ${dt(T)}`} />
      <div className="kpis">
        <Kpi label="Pipeline mở" value={short(o.reduce((a, x) => a + x.value, 0))} sub={`Có trọng số ${short(o.reduce((a, x) => a + (x.value * x.probability) / 100, 0))}`} to="/app/dash/sales" />
        <Kpi label="Đơn bán 90 ngày" value={short(won90.reduce((a, x) => a + x.total, 0))} sub={`${won90.length} đơn`} to="/app/erp/orders" />
        <Kpi label="Còn phải thu" value={short(ar(d))} sub={`${od.length} hoá đơn quá hạn`} to="/app/dash/finance" tone={od.length ? 'warn' : undefined} />
        <Kpi label="Yêu cầu hỗ trợ mở" value={tOpen.length} sub={`${breach.length} quá SLA`} to="/app/dash/operations" tone={breach.length ? 'danger' : undefined} />
        <Kpi label="Nhân sự" value={head.length} sub={`${d.leaves.filter((l) => l.status === 'pending').length} đơn nghỉ chờ duyệt`} to="/app/hrm" />
      </div>
      <div className="cols-2">
        <Card title="Pipeline theo giai đoạn" extra={<Link className="link" to="/app/crm/opportunities">Chi tiết</Link>}>
          <ColumnChart label="Giai đoạn" format={short} data={OPP_STAGES.filter((s) => s.id !== 'lost').map((s) => ({ label: s.label, value: d.opportunities.filter((x) => x.stage === s.id).reduce((a, x) => a + x.value, 0), to: `/app/crm/opportunities?view=list&stage=${s.id}` }))} />
        </Card>
        <Card title="Thu tiền 6 tháng" extra={<Link className="link" to="/app/erp/payments">Chi tiết</Link>}>
          <ColumnChart label="Tháng" format={short} data={monthly(d, T, 'payments')} />
        </Card>
        <Card title="Khách hàng còn nợ nhiều nhất">
          <BarList format={short} items={Object.entries(d.invoices.reduce<Record<string, number>>((a, i) => { const r = invoiceBalance(i, d.payments).remaining; if (r) a[i.accountId] = (a[i.accountId] ?? 0) + r; return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([id, v]) => ({ label: accountName(d, id), value: v, to: `/app/crm/accounts/${id}?tab=ar` }))} />
        </Card>
        <Card title="Việc cần chú ý">
          <div className="hlist">
            {d.approvals.filter((a) => a.status === 'pending').map((a) => <div key={a.id}><Pill tone="info">Duyệt</Pill><span className="grow"><Link className="rl" to={`/app/erp/approvals/${a.id}`}>{a.title}</Link></span></div>)}
            {breach.slice(0, 3).map((t) => <div key={t.id}><Pill tone="danger">SLA</Pill><span className="grow"><Link className="rl" to={`/app/erp/tickets/${t.id}`}>{t.id} · {t.subject}</Link></span></div>)}
            {od.sort((a, b) => b.amount - a.amount).slice(0, 3).map((i) => <div key={i.id}><Pill tone="warning">Nợ</Pill><span className="grow"><Link className="rl" to={`/app/erp/receivables/${i.id}`}>{i.id} · {accountName(d, i.accountId)}</Link><small>Quá hạn {daysBetween(i.dueDate, T)} ngày · {vnd(invoiceBalance(i, d.payments).remaining)}</small></span></div>)}
          </div>
        </Card>
      </div>
    </>
  );
}

export function SalesDash() {
  const d = useDb();
  const T = today();
  const o = open(d);
  const closing = o.filter((x) => daysBetween(T, x.closeDate) <= 30);
  const won = d.opportunities.filter((x) => x.stage === 'won'), lost = d.opportunities.filter((x) => x.stage === 'lost');
  const quotesPending = d.quotes.filter((q) => ['pending', 'approved', 'sent'].includes(q.status));
  const owners = d.users.filter((u) => d.opportunities.some((x) => x.ownerId === u.id));
  return (
    <>
      <Header crumbs={['Dashboard']} title="Bán hàng" sub="Pipeline, báo giá và hiệu quả theo người phụ trách." />
      <div className="kpis">
        <Kpi label="Pipeline mở" value={short(o.reduce((a, x) => a + x.value, 0))} sub={`${o.length} cơ hội`} to="/app/crm/opportunities" />
        <Kpi label="Dự kiến chốt 30 ngày" value={short(closing.reduce((a, x) => a + x.value, 0))} sub={`${closing.length} cơ hội`} to="/app/crm/opportunities?view=list&sort=close" />
        <Kpi label="Tỷ lệ thắng" value={`${Math.round((won.length / Math.max(1, won.length + lost.length)) * 100)}%`} sub={`${won.length} thắng · ${lost.length} thua`} />
        <Kpi label="Báo giá đang mở" value={short(quotesPending.reduce((a, q) => a + quoteTotals(q).total, 0))} sub={`${quotesPending.length} báo giá`} to="/app/erp/quotes" />
      </div>
      <div className="cols-2">
        <Card title="Phễu theo giai đoạn (số cơ hội)"><Funnel steps={OPP_STAGES.filter((s) => s.id !== 'lost').map((s) => ({ label: s.label, value: d.opportunities.filter((x) => x.stage === s.id).length, to: `/app/crm/opportunities?view=list&stage=${s.id}` }))} /></Card>
        <Card title="Pipeline mở theo người phụ trách"><BarList format={short} items={owners.map((u) => ({ label: u.name, value: o.filter((x) => x.ownerId === u.id).reduce((a, x) => a + x.value, 0), to: `/app/crm/opportunities?view=list` }))} /></Card>
        <Card title="Đơn bán theo tháng"><ColumnChart label="Tháng" format={short} data={monthly(d, T, 'won')} /></Card>
        <Card title="Lead theo trạng thái"><Stack100 parts={(['new', 'contacted', 'qualified', 'converted'] as const).map((s) => ({ label: { new: 'Mới', contacted: 'Đã liên hệ', qualified: 'Đủ điều kiện', converted: 'Đã chuyển đổi' }[s], value: d.leads.filter((l) => l.status === s).length, to: `/app/crm/leads?status=${s}` }))} /></Card>
      </div>
    </>
  );
}

export function FinanceDash() {
  const d = useDb();
  const T = today();
  const od = overdue(d, T);
  const open = d.invoices.filter((i) => invoiceBalance(i, d.payments).remaining > 0);
  const buckets = (['current', '1-30', '31-60', '60+'] as const).map((b) => ({ b, v: open.filter((i) => agingBucket(i, T) === b).reduce((a, i) => a + invoiceBalance(i, d.payments).remaining, 0) }));
  const dueNext = open.filter((i) => i.dueDate >= T && i.dueDate <= addDays(T, 30));
  return (
    <>
      <Header crumbs={['Dashboard']} title="Tài chính" sub="Công nợ phải thu và dòng tiền đã ghi nhận. Không bao gồm hạch toán kế toán." />
      <div className="kpis">
        <Kpi label="Còn phải thu" value={short(ar(d))} sub={`${open.length} hoá đơn`} to="/app/erp/receivables" />
        <Kpi label="Quá hạn" value={short(od.reduce((a, i) => a + invoiceBalance(i, d.payments).remaining, 0))} sub={`${od.length} hoá đơn`} to="/app/erp/receivables?state=overdue" tone="danger" />
        <Kpi label="Đến hạn 30 ngày tới" value={short(dueNext.reduce((a, i) => a + invoiceBalance(i, d.payments).remaining, 0))} sub={`${dueNext.length} hoá đơn`} />
        <Kpi label="Đã thu tháng này" value={short(d.payments.filter((p) => p.date.startsWith(T.slice(0, 7))).reduce((a, p) => a + p.amount, 0))} to="/app/erp/payments" />
      </div>
      <div className="cols-2">
        <Card title="Tuổi nợ"><BarList format={short} items={buckets.map(({ b, v }) => ({ label: { current: 'Trong hạn', '1-30': '1–30 ngày', '31-60': '31–60 ngày', '60+': '> 60 ngày' }[b], value: v, to: `/app/erp/receivables?aging=${b}` }))} /></Card>
        <Card title="Thu tiền 6 tháng"><ColumnChart label="Tháng" format={short} data={monthly(d, T, 'payments')} /></Card>
        <Card title="Hoá đơn đến hạn sắp tới" pad={false}>
          <table className="tbl"><thead><tr><th>Hoá đơn</th><th>Hạn</th><th className="num">Còn phải thu</th></tr></thead><tbody>
            {dueNext.sort((a, b) => a.dueDate.localeCompare(b.dueDate)).map((i) => <tr key={i.id}><td><Link className="id" to={`/app/erp/receivables/${i.id}`}>{i.id}</Link><small>{accountName(d, i.accountId)}</small></td><td>{dt(i.dueDate)}</td><td className="num">{vnd(invoiceBalance(i, d.payments).remaining)}</td></tr>)}
          </tbody></table>{!dueNext.length && <p className="note" style={{ padding: 20 }}>Không có.</p>}
        </Card>
        <Card title="Thanh toán gần đây" pad={false}>
          <table className="tbl"><thead><tr><th>Phiếu</th><th>Ngày</th><th className="num">Số tiền</th></tr></thead><tbody>
            {d.payments.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6).map((p) => <tr key={p.id}><td>{p.id}<small><Link className="rl" to={`/app/erp/receivables/${p.invoiceId}`}>{p.invoiceId}</Link></small></td><td>{dt(p.date)}</td><td className="num">{vnd(p.amount)}</td></tr>)}
          </tbody></table>
        </Card>
      </div>
    </>
  );
}

export function OperationsDash() {
  const d = useDb();
  const now = nowISO();
  const tOpen = d.tickets.filter((t) => !['resolved', 'closed'].includes(t.status));
  const breach = tOpen.filter((t) => t.slaDue < now);
  const ordersActive = d.orders.filter((o) => ['open', 'in_progress'].includes(o.status));
  return (
    <>
      <Header crumbs={['Dashboard']} title="Vận hành & chăm sóc khách hàng" sub="Đơn bán đang triển khai và yêu cầu hỗ trợ theo SLA." />
      <div className="kpis">
        <Kpi label="Đơn đang triển khai" value={ordersActive.length} sub={short(ordersActive.reduce((a, o) => a + o.total, 0))} to="/app/erp/orders?status=in_progress" />
        <Kpi label="Yêu cầu hỗ trợ mở" value={tOpen.length} to="/app/erp/tickets?sla=open" />
        <Kpi label="Quá SLA" value={breach.length} to="/app/erp/tickets?sla=breach" tone={breach.length ? 'danger' : undefined} />
        <Kpi label="Đã giải quyết" value={d.tickets.filter((t) => ['resolved', 'closed'].includes(t.status)).length} sub="Tổng" />
      </div>
      <div className="cols-2">
        <Card title="Yêu cầu theo trạng thái"><BarList items={(['open', 'in_progress', 'waiting', 'resolved', 'closed'] as const).map((s) => ({ label: TICKET_STATUS[s].label, value: d.tickets.filter((t) => t.status === s).length, to: `/app/erp/tickets?status=${s}` }))} /></Card>
        <Card title="Yêu cầu mở theo ưu tiên"><BarList items={(['urgent', 'high', 'medium', 'low'] as const).map((s) => ({ label: PRIORITY[s].label, value: tOpen.filter((t) => t.priority === s).length, to: `/app/erp/tickets?priority=${s}` }))} /></Card>
        <Card title="Tải theo người xử lý"><BarList items={d.users.filter((u) => d.tickets.some((t) => t.ownerId === u.id)).map((u) => ({ label: u.name, value: tOpen.filter((t) => t.ownerId === u.id).length, to: `/app/erp/tickets?owner=${u.id}` }))} /></Card>
        <Card title="Quá SLA" pad={false}>
          <table className="tbl"><thead><tr><th>Mã</th><th>Ưu tiên</th><th>Người xử lý</th></tr></thead><tbody>
            {breach.map((t) => <tr key={t.id}><td><Link className="id" to={`/app/erp/tickets/${t.id}`}>{t.id}</Link><small>{t.subject}</small></td><td><Status m={PRIORITY} v={t.priority} /></td><td><Owner id={t.ownerId} /></td></tr>)}
          </tbody></table>{!breach.length && <p className="note" style={{ padding: 20 }}>Không có yêu cầu quá SLA.</p>}
        </Card>
      </div>
    </>
  );
}
