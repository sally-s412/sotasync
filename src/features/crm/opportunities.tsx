import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Opportunity, OppStage } from '../../domain/types';
import { OPP_STAGE, OPP_STAGES, QUOTE_STATUS } from '../../domain/labels';
import { quoteTotals, daysBetween } from '../../domain/rules';
import { useDb, today } from '../../services/store';
import { accountName, can, userName } from '../../services/core';
import { moveOpportunity, saveOpportunity } from '../../services/crm';
import { createDraft } from '../../services/ai';
import { Btn, Card, Pill } from '../../components/ui/primitives';
import { BarList, ColumnChart, DL, DataTable, FormDrawer, History, Kanban, Kpi, NotFoundCard, Seg, Stack100, confirmDialog, run, toast, useLoading, type FieldDef } from '../../components/kit/kit';
import { dt, short, vnd } from '../../components/kit/format';
import { Header, Owner, Status, accountOptions, opts, usersWith } from '../shared';
import { ActivityList } from './activities';
import { addDays } from '../../data/seed/util';

const stageColor = Object.fromEntries(OPP_STAGES.map((s, i) => [s.id, ['var(--kk-border-strong)', 'var(--viz-3)', 'var(--viz-1)', 'var(--viz-4)', 'var(--viz-2)', 'var(--kk-danger)'][i]]));
function oppFields(d: ReturnType<typeof useDb>, accountFixed?: boolean): FieldDef[] {
  return [
    { name: 'name', label: 'Tên cơ hội', required: true, full: true },
    { name: 'accountId', label: 'Khách hàng', type: 'select', options: accountOptions(d), required: true, full: true, disabled: accountFixed },
    { name: 'value', label: 'Giá trị (₫)', type: 'money', required: true },
    { name: 'closeDate', label: 'Dự kiến chốt', type: 'date', required: true },
    { name: 'ownerId', label: 'Phụ trách', type: 'select', options: usersWith(d, 'crm.edit'), required: true, disabled: !can(d, 'crm.assign') },
    { name: 'source', label: 'Nguồn', placeholder: 'Giới thiệu, Hội thảo…' },
    { name: 'nextStep', label: 'Bước tiếp theo', full: true },
  ];
}

export async function moveWithChecks(o: Opportunity, stage: OppStage) {
  let reason: string | undefined;
  if (stage === 'lost') { const r = await confirmDialog({ title: `Đánh dấu thất bại: ${o.name}?`, input: { label: 'Lý do thất bại', required: true, options: ['Giá cao hơn đối thủ', 'Khách chọn giải pháp nội bộ', 'Chưa có ngân sách', 'Không liên lạc được', 'Khác'].map((x) => ({ value: x, label: x })) }, confirm: 'Xác nhận' }); if (!r) return; reason = r; }
  if (stage === 'won') { if (!(await confirmDialog({ title: 'Đánh dấu thành công?', body: 'Thông thường cơ hội chuyển sang Thành công khi tạo đơn bán từ báo giá đã được khách chấp nhận. Xác nhận nếu hợp đồng đã ký ngoài SotaSync.', confirm: 'Đánh dấu thành công' }))) return; }
  run(() => moveOpportunity(o.id, stage, reason), `Đã chuyển sang “${OPP_STAGE[stage].label}”`);
}

export function OpportunitiesPage() {
  const d = useDb();
  const nav = useNavigate();
  const loading = useLoading();
  const [sp, setSp] = useSearchParams();
  const view = (sp.get('view') as 'board' | 'list') ?? 'board';
  const [owner, setOwner] = useState('');
  const [add, setAdd] = useState<string | null>(sp.get('new'));
  useEffect(() => { if (sp.get('new')) setAdd(sp.get('new')); }, [sp]);
  const rows = d.opportunities.filter((o) => !owner || o.ownerId === owner);
  const open = rows.filter((o) => !['won', 'lost'].includes(o.stage));
  const weighted = open.reduce((s, o) => s + (o.value * o.probability) / 100, 0);
  const T = today();
  const init = useMemo(() => ({ name: '', accountId: add && add !== '1' ? add : '', value: '', closeDate: addDays(T, 30), ownerId: d.currentUserId, source: '', nextStep: '' }), [add, T, d.currentUserId]);
  const viewSeg = <Seg label="Chế độ xem" value={view} onChange={(v) => setSp({ view: v })} options={[{ value: 'board', label: 'Pipeline' }, { value: 'list', label: 'Danh sách' }]} />;
  return (
    <>
      <Header crumbs={['CRM']} title="Cơ hội bán hàng" sub={`${open.length} cơ hội mở · Tổng ${short(open.reduce((s, o) => s + o.value, 0))} · Có trọng số ${short(weighted)}`}
        actions={can(d, 'crm.edit') && <Btn kind="primary" icon="chart" onClick={() => setAdd('1')}>Thêm cơ hội</Btn>} />
      {view === 'board' ? (
        <>
          <div className="toolbar">
            <select className="sel" aria-label="Phụ trách" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Phụ trách: Tất cả</option>{usersWith(d, 'crm.edit').map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</select>
            <span className="grow" />{viewSeg}
          </div>
          <div className="stagebar" aria-hidden>{OPP_STAGES.filter((s) => s.id !== 'lost').map((s) => { const v = rows.filter((o) => o.stage === s.id).reduce((a, o) => a + o.value, 0); return <span key={s.id} style={{ flex: Math.max(v, 1), background: stageColor[s.id] }} />; })}</div>
          <Kanban items={rows} colOf={(o) => o.stage} onMove={(o, s) => moveWithChecks(o, s as OppStage)}
            columns={OPP_STAGES.map((s) => ({ id: s.id, label: s.label, color: stageColor[s.id] }))}
            colExtra={(_, list) => short(list.reduce((a, o) => a + o.value, 0))}
            card={(o) => {
              const q = d.quotes.find((x) => x.opportunityId === o.id && !['declined', 'expired'].includes(x.status));
              const late = !['won', 'lost'].includes(o.stage) && o.closeDate < T;
              return (
                <>
                  <Link to={`/app/crm/opportunities/${o.id}`} className="kcard-t">{accountName(d, o.accountId)}</Link>
                  <span className="kcard-m">{o.name}</span>
                  <div className="kcard-v"><span>{short(o.value)}</span><span className="kcard-m">{o.probability}%</span></div>
                  <span className="kcard-m">{userName(d, o.ownerId)} · chốt {dt(o.closeDate)}</span>
                  {q && <span className="kcard-note"><Link className="rl" to={`/app/erp/quotes/${q.id}`}>{q.id}</Link>&nbsp;· {QUOTE_STATUS[q.status].label}</span>}
                  {late && <span className="kcard-note warn">Quá ngày dự kiến chốt</span>}
                  {!q && o.nextStep && !late && <span className="kcard-note">{o.nextStep}</span>}
                </>
              );
            }} />
        </>
      ) : (
        <DataTable rows={rows} loading={loading} rowTo={(o) => `/app/crm/opportunities/${o.id}`} initialSort={{ key: 'close', dir: 'asc' }} views={<>
          <select className="sel" aria-label="Phụ trách" value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">Phụ trách: Tất cả</option>{usersWith(d, 'crm.edit').map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}</select>{viewSeg}</>}
          search={(o) => `${o.name} ${accountName(d, o.accountId)}`}
          filters={[{ key: 'stage', label: 'Giai đoạn', options: opts(OPP_STAGE), test: (o, v) => o.stage === v }]}
          cols={[
            { key: 'name', label: 'Cơ hội', sort: (o) => accountName(d, o.accountId), render: (o) => <><Link className="id" to={`/app/crm/opportunities/${o.id}`}>{accountName(d, o.accountId)}</Link><small>{o.name}</small></> },
            { key: 'stage', label: 'Giai đoạn', sort: (o) => OPP_STAGES.findIndex((s) => s.id === o.stage), render: (o) => <Status m={OPP_STAGE} v={o.stage} /> },
            { key: 'value', label: 'Giá trị', num: true, sort: (o) => o.value, render: (o) => vnd(o.value) },
            { key: 'prob', label: 'Xác suất', num: true, sort: (o) => o.probability, render: (o) => `${o.probability}%` },
            { key: 'close', label: 'Dự kiến chốt', sort: (o) => o.closeDate, render: (o) => <span style={{ color: !['won', 'lost'].includes(o.stage) && o.closeDate < T ? 'var(--kk-danger)' : undefined }}>{dt(o.closeDate)}</span> },
            { key: 'owner', label: 'Phụ trách', sort: (o) => userName(d, o.ownerId), render: (o) => <Owner id={o.ownerId} /> },
          ]} />
      )}
      <FormDrawer open={!!add} onClose={() => { setAdd(null); if (sp.get('new')) { sp.delete('new'); setSp(sp, { replace: true }); } }} title="Thêm cơ hội" fields={oppFields(d)} initial={init}
        onSubmit={(v) => { const o = saveOpportunity({ ...(v as unknown as Opportunity), value: Number(v.value) }); toast('Đã tạo cơ hội'); nav(`/app/crm/opportunities/${o.id}`); }} />
    </>
  );
}

export function OpportunityDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const o = d.opportunities.find((x) => x.id === id);
  if (!o) return <NotFoundCard what="cơ hội" back="/app/crm/opportunities" />;
  const acc = d.accounts.find((a) => a.id === o.accountId);
  const contact = d.contacts.find((c) => c.id === o.contactId);
  const quotes = d.quotes.filter((q) => q.opportunityId === o.id);
  const acts = d.activities.filter((a) => a.related?.type === 'opportunity' && a.related.id === o.id);
  const editable = can(d, 'crm.edit');
  const closed = ['won', 'lost'].includes(o.stage);
  return (
    <>
      <Header crumbs={['CRM', { label: 'Cơ hội', to: '/app/crm/opportunities' }]} title={o.name} status={<Status m={OPP_STAGE} v={o.stage} />} sub={<><Link className="rl" to={`/app/crm/accounts/${o.accountId}`}>{acc?.name}</Link> · {vnd(o.value)} · dự kiến chốt {dt(o.closeDate)}</>}
        actions={<>
          {can(d, 'ai.use') && !closed && <Btn icon="sparkles" onClick={() => { const m = run(() => createDraft('follow_up', { type: 'opportunity', id: o.id })); if (m) nav(`/app/ai/compose/${m.id}`); }}>Soạn email</Btn>}
          {editable && <Btn onClick={() => setEdit(true)}>Sửa</Btn>}
          {can(d, 'erp.edit') && !closed && <Btn kind="primary" icon="file" onClick={() => nav(`/app/erp/quotes/new?opp=${o.id}`)}>Tạo báo giá</Btn>}
        </>} />
      {o.stage === 'lost' && <div className="banner danger"><span className="ic">!</span><div><b>Cơ hội thất bại</b>{o.lostReason}</div></div>}
      <Card title="Giai đoạn">
        <div className="row" style={{ gap: 6 }}>
          {OPP_STAGES.map((s) => (
            <Btn key={s.id} kind={o.stage === s.id ? 'primary' : 'secondary'} disabled={!editable} aria-pressed={o.stage === s.id} onClick={() => o.stage !== s.id && moveWithChecks(o, s.id)}>{s.label}</Btn>
          ))}
        </div>
        <p className="note" style={{ marginTop: 10 }}>Xác suất theo giai đoạn: {o.probability}% · Giá trị có trọng số {vnd(Math.round((o.value * o.probability) / 100))}</p>
      </Card>
      <div className="dgrid" style={{ marginTop: 20 }}>
        <div className="stack">
          <Card pad={false} title="Báo giá" extra={can(d, 'erp.edit') && !closed && <Link className="btn ghost" to={`/app/erp/quotes/new?opp=${o.id}`}>Tạo báo giá</Link>}>
            <table className="tbl"><thead><tr><th>Số</th><th>Trạng thái</th><th className="num">Tổng</th><th>Phiên bản</th><th>Đơn bán</th></tr></thead><tbody>
              {quotes.map((q) => <tr key={q.id}><td><Link className="id" to={`/app/erp/quotes/${q.id}`}>{q.id}</Link></td><td><Status m={QUOTE_STATUS} v={q.status} /></td><td className="num">{vnd(quoteTotals(q).total)}</td><td>v{q.version}</td><td>{q.orderId ? <Link className="rl" to={`/app/erp/orders/${q.orderId}`}>{q.orderId}</Link> : '—'}</td></tr>)}
            </tbody></table>
            {!quotes.length && <p className="note" style={{ padding: 20 }}>Chưa có báo giá. Quy trình: Cơ hội → Báo giá → Duyệt → Khách chấp nhận → Đơn bán.</p>}
          </Card>
          <Card title="Hoạt động"><ActivityList items={acts} related={{ type: 'opportunity', id: o.id }} compact /></Card>
        </div>
        <div className="stack">
          <Card title="Chi tiết"><DL items={[['Khách hàng', <Link key="a" className="rl" to={`/app/crm/accounts/${o.accountId}`}>{acc?.name}</Link>], ['Liên hệ', contact ? <Link className="rl" to={`/app/crm/contacts/${contact.id}`}>{contact.name}</Link> : '—'], ['Phụ trách', <Owner key="o" id={o.ownerId} />], ['Nguồn', o.source], ['Bước tiếp theo', o.nextStep], ['Tạo ngày', dt(o.createdAt)], ['Tuổi', `${daysBetween(o.createdAt, today())} ngày`]]} /></Card>
          <Card title="Lịch sử"><History id={o.id} extraIds={quotes.map((q) => q.id)} /></Card>
        </div>
      </div>
      <FormDrawer open={edit} onClose={() => setEdit(false)} title="Sửa cơ hội" fields={[...oppFields(d, true), { name: 'contactId', label: 'Liên hệ', type: 'select', options: d.contacts.filter((c) => c.accountId === o.accountId).map((c) => ({ value: c.id, label: c.name })) }]}
        initial={o as unknown as Record<string, unknown>} onSubmit={(v) => { saveOpportunity({ ...(v as unknown as Opportunity), id: o.id, value: Number(v.value) }); toast('Đã cập nhật cơ hội'); }} />
    </>
  );
}

export function CrmReports() {
  const d = useDb();
  const T = today();
  const [range, setRange] = useState<'90' | '365'>('365');
  const since = addDays(T, -Number(range));
  const opps = d.opportunities.filter((o) => o.createdAt >= since || ['won', 'lost'].includes(o.stage));
  const won = opps.filter((o) => o.stage === 'won'), lost = opps.filter((o) => o.stage === 'lost');
  const winRate = won.length + lost.length ? (won.length / (won.length + lost.length)) * 100 : 0;
  const bySource = Object.entries(d.leads.reduce<Record<string, number>>((a, l) => { a[l.source] = (a[l.source] ?? 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]);
  const owners = usersWith(d, 'crm.edit');
  const stageData = OPP_STAGES.filter((s) => s.id !== 'lost').map((s) => ({ label: s.label, value: d.opportunities.filter((o) => o.stage === s.id).reduce((a, o) => a + o.value, 0), to: `/app/crm/opportunities?view=list&stage=${s.id}` }));
  const leadStatus = (['new', 'contacted', 'qualified', 'converted'] as const).map((s) => ({ label: { new: 'Mới', contacted: 'Đã liên hệ', qualified: 'Đủ điều kiện', converted: 'Đã chuyển đổi' }[s], value: d.leads.filter((l) => l.status === s).length, to: `/app/crm/leads?status=${s}` }));
  return (
    <>
      <Header crumbs={['CRM']} title="Báo cáo CRM" sub="Số liệu tính trực tiếp từ lead, cơ hội và hoạt động trong không gian làm việc."
        actions={<Seg label="Khoảng thời gian" value={range} onChange={setRange} options={[{ value: '90', label: '90 ngày' }, { value: '365', label: '12 tháng' }]} />} />
      <div className="kpis">
        <Kpi label="Lead" value={d.leads.length} sub={`${d.leads.filter((l) => l.status === 'new').length} chưa liên hệ`} to="/app/crm/leads" />
        <Kpi label="Tỷ lệ thắng" value={`${Math.round(winRate)}%`} sub={`${won.length} thắng · ${lost.length} thua`} />
        <Kpi label="Doanh số đã ký" value={short(won.reduce((a, o) => a + o.value, 0))} to="/app/crm/opportunities?view=list&stage=won" />
        <Kpi label="Hoạt động quá hạn" value={d.activities.filter((a) => !a.done && a.due < T).length} to="/app/crm/activities?state=overdue" tone="warn" />
      </div>
      <div className="cols-2">
        <Card title="Pipeline theo giai đoạn"><ColumnChart label="Giai đoạn" data={stageData} format={short} /></Card>
        <Card title="Trạng thái lead"><Stack100 parts={leadStatus} /></Card>
        <Card title="Lead theo nguồn"><BarList items={bySource.map(([label, value]) => ({ label, value, to: `/app/crm/leads?source=${encodeURIComponent(label)}` }))} /></Card>
        <Card title="Theo người phụ trách" pad={false}>
          <table className="tbl"><thead><tr><th>Nhân viên</th><th className="num">Cơ hội mở</th><th className="num">Pipeline</th><th className="num">Đã ký</th><th className="num">Hoạt động mở</th></tr></thead><tbody>
            {owners.map((u) => { const mine = d.opportunities.filter((o) => o.ownerId === u.value); const op = mine.filter((o) => !['won', 'lost'].includes(o.stage)); return (
              <tr key={u.value}><td><Link className="rl" to={`/app/crm/opportunities?view=list`} onClick={() => undefined}>{u.label}</Link></td><td className="num">{op.length}</td><td className="num">{short(op.reduce((a, o) => a + o.value, 0))}</td><td className="num">{short(mine.filter((o) => o.stage === 'won').reduce((a, o) => a + o.value, 0))}</td><td className="num">{d.activities.filter((a) => a.ownerId === u.value && !a.done).length}</td></tr>); })}
          </tbody></table>
        </Card>
      </div>
      <p className="note" style={{ marginTop: 16 }}><Pill tone="neutral" dot={false}>Ghi chú</Pill> Xuất báo cáo ra Excel/PDF sẽ có trong phiên bản tiếp theo.</p>
    </>
  );
}
