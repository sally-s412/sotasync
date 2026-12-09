import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Lead, LeadStatus } from '../../domain/types';
import { LEAD_STATUS } from '../../domain/labels';
import { useDb, today } from '../../services/store';
import { can, userName } from '../../services/core';
import { convertLead, createLead, deleteLead, updateLead, validateLead, type LeadInput } from '../../services/crm';
import { createDraft } from '../../services/ai';
import { Btn, Card, Pill } from '../../components/ui/primitives';
import { DL, DataTable, FormDrawer, History, Kanban, NotFoundCard, Seg, confirmDialog, run, toast, useLoading, type FieldDef } from '../../components/kit/kit';
import { dt, dtt, short, vnd } from '../../components/kit/format';
import { Header, Owner, Status, opts, usersWith } from '../shared';
import { ActivityList } from './activities';
import { addDays } from '../../data/seed/util';

const SOURCES = ['Biểu mẫu web', 'Giới thiệu', 'Hội thảo Chuyển đổi số 2026', 'Gọi ra', 'LinkedIn', 'Sự kiện'];
const INDUSTRIES = ['Sản xuất', 'Bán lẻ', 'Y tế', 'Giáo dục', 'Logistics', 'Tài chính', 'Xây dựng', 'Dịch vụ', 'Thực phẩm', 'Khác'];
export function leadFields(d: ReturnType<typeof useDb>): FieldDef[] {
  return [
    { name: 'company', label: 'Công ty', required: true, full: true },
    { name: 'contactName', label: 'Người liên hệ', required: true },
    { name: 'title', label: 'Chức danh' },
    { name: 'email', label: 'Email', type: 'email' },
    { name: 'phone', label: 'Điện thoại', type: 'tel', placeholder: '0903 112 457' },
    { name: 'source', label: 'Nguồn', type: 'select', options: SOURCES.map((s) => ({ value: s, label: s })), required: true },
    { name: 'industry', label: 'Ngành', type: 'select', options: INDUSTRIES.map((s) => ({ value: s, label: s })), required: true },
    { name: 'city', label: 'Tỉnh/thành', required: true },
    { name: 'estValue', label: 'Giá trị ước tính (₫)', type: 'money' },
    { name: 'ownerId', label: 'Người phụ trách', type: 'select', options: usersWith(d, 'crm.edit'), required: true, disabled: !can(d, 'crm.assign') },
    { name: 'notes', label: 'Ghi chú', type: 'textarea' },
  ];
}

function LeadCard({ l }: { l: Lead }) {
  const d = useDb();
  return (
    <>
      <Link to={`/app/crm/leads/${l.id}`} className="kcard-t">{l.company}</Link>
      <span className="kcard-m">{l.contactName} · {l.source}</span>
      <div className="kcard-v"><span>{short(l.estValue)}</span><span className="pill neutral" title="Điểm lead">{l.score}</span></div>
      <span className="kcard-m">{userName(d, l.ownerId)} · {dt(l.createdAt)}</span>
    </>
  );
}

export function LeadsPage() {
  const d = useDb();
  const nav = useNavigate();
  const loading = useLoading();
  const [sp, setSp] = useSearchParams();
  const view = (sp.get('view') as 'list' | 'board') ?? 'list';
  const [add, setAdd] = useState(false);
  const rows = d.leads;
  const editable = can(d, 'crm.edit');
  const init = useMemo(() => ({ company: '', contactName: '', title: '', email: '', phone: '', source: 'Biểu mẫu web', industry: '', city: '', estValue: '', ownerId: d.currentUserId, notes: '' }), [d.currentUserId]);
  const move = async (l: Lead, s: string) => {
    if (s === 'converted') { toast('Mở lead để chuyển đổi thành khách hàng và cơ hội.', 'info'); nav(`/app/crm/leads/${l.id}`); return; }
    let reason: string | undefined;
    if (s === 'disqualified') { const r = await confirmDialog({ title: `Loại lead ${l.company}?`, input: { label: 'Lý do', required: true }, confirm: 'Loại lead' }); if (!r) return; reason = r; }
    run(() => updateLead(l.id, { status: s as LeadStatus, disqualifyReason: reason }), `Đã chuyển ${l.company} sang “${LEAD_STATUS[s as LeadStatus].label}”`);
  };
  return (
    <>
      <Header crumbs={['CRM']} title="Lead" sub="Tiếp nhận, phân loại và chuyển đổi lead thành khách hàng và cơ hội."
        actions={editable && <Btn kind="primary" icon="users" onClick={() => setAdd(true)}>Thêm lead</Btn>} />
      {view === 'board' ? (
        <>
          <div className="toolbar"><span className="grow" /><Seg label="Chế độ xem" value={view} onChange={(v) => setSp({ view: v })} options={[{ value: 'list', label: 'Danh sách' }, { value: 'board', label: 'Bảng' }]} /></div>
          <Kanban items={rows} colOf={(l) => l.status} onMove={move} card={(l) => <LeadCard l={l} />}
            columns={(['new', 'contacted', 'qualified', 'disqualified', 'converted'] as const).map((s, i) => ({ id: s, label: LEAD_STATUS[s].label, color: ['var(--viz-1)', 'var(--viz-3)', 'var(--viz-2)', 'var(--kk-border-strong)', 'var(--kk-success)'][i] }))}
            colExtra={(_, list) => short(list.reduce((a, l) => a + l.estValue, 0))} />
        </>
      ) : (
        <DataTable rows={rows} loading={loading} rowTo={(l) => `/app/crm/leads/${l.id}`} initialSort={{ key: 'created', dir: 'desc' }}
          views={<Seg label="Chế độ xem" value={view} onChange={(v) => setSp({ view: v })} options={[{ value: 'list', label: 'Danh sách' }, { value: 'board', label: 'Bảng' }]} />}
          search={(l) => `${l.company} ${l.contactName} ${l.email} ${l.phone}`}
          filters={[
            { key: 'status', label: 'Trạng thái', options: opts(LEAD_STATUS), test: (l, v) => l.status === v },
            { key: 'owner', label: 'Phụ trách', options: usersWith(d, 'crm.edit'), test: (l, v) => l.ownerId === v },
            { key: 'source', label: 'Nguồn', options: Array.from(new Set(rows.map((l) => l.source))).map((s) => ({ value: s, label: s })), test: (l, v) => l.source === v },
          ]}
          cols={[
            { key: 'company', label: 'Lead', sort: (l) => l.company, render: (l) => <><Link className="id" to={`/app/crm/leads/${l.id}`}>{l.company}</Link><small>{l.contactName}{l.title ? ` · ${l.title}` : ''}</small></> },
            { key: 'source', label: 'Nguồn', sort: (l) => l.source, render: (l) => l.source, hideSm: true },
            { key: 'status', label: 'Trạng thái', sort: (l) => l.status, render: (l) => <Status m={LEAD_STATUS} v={l.status} /> },
            { key: 'score', label: 'Điểm', num: true, sort: (l) => l.score, render: (l) => l.score },
            { key: 'value', label: 'Ước tính', num: true, sort: (l) => l.estValue, render: (l) => short(l.estValue) },
            { key: 'owner', label: 'Phụ trách', sort: (l) => userName(d, l.ownerId), render: (l) => <Owner id={l.ownerId} /> },
            { key: 'created', label: 'Ngày tạo', sort: (l) => l.createdAt, render: (l) => dt(l.createdAt) },
          ]}
          empty={{ title: 'Chưa có lead', body: 'Thêm lead đầu tiên hoặc kết nối biểu mẫu website.', action: editable && <Btn kind="primary" onClick={() => setAdd(true)}>Thêm lead</Btn> }} />
      )}
      <FormDrawer open={add} onClose={() => setAdd(false)} title="Thêm lead" fields={leadFields(d)} initial={init}
        validate={(v) => validateLead({ ...v, estValue: v.estValue === '' ? 0 : Number(v.estValue) } as LeadInput)}
        onSubmit={(v) => { const l = createLead({ ...(v as LeadInput), estValue: Number(v.estValue || 0) }); toast(`Đã thêm lead ${l.company}`); nav(`/app/crm/leads/${l.id}`); }} />
    </>
  );
}

export function LeadDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const [conv, setConv] = useState(false);
  const l = d.leads.find((x) => x.id === id);
  if (!l) return <NotFoundCard what="lead" back="/app/crm/leads" />;
  const editable = can(d, 'crm.edit') && l.status !== 'converted';
  const acts = d.activities.filter((a) => a.related?.type === 'lead' && a.related.id === l.id);
  const setStatus = async (s: LeadStatus) => {
    let reason: string | undefined;
    if (s === 'disqualified') { const r = await confirmDialog({ title: 'Loại lead này?', body: 'Lead bị loại vẫn được lưu để tham khảo và có thể mở lại.', input: { label: 'Lý do loại', required: true }, confirm: 'Loại lead' }); if (!r) return; reason = r; }
    run(() => updateLead(l.id, { status: s, disqualifyReason: reason }), `Đã cập nhật: ${LEAD_STATUS[s].label}`);
  };
  const assign = async () => {
    const r = await confirmDialog({ title: 'Phân công người phụ trách', body: <>Hiện tại: <b>{userName(d, l.ownerId)}</b></>, input: { label: 'Người phụ trách mới', required: true, options: usersWith(d, 'crm.edit'), initial: l.ownerId } });
    if (r && r !== l.ownerId) run(() => updateLead(l.id, { ownerId: r }), `Đã giao cho ${userName(d, r)}`);
  };
  return (
    <>
      <Header crumbs={['CRM', { label: 'Lead', to: '/app/crm/leads' }]} title={l.company} status={<Status m={LEAD_STATUS} v={l.status} />} sub={`${l.contactName}${l.title ? ` · ${l.title}` : ''} · ${l.source}`}
        actions={<>
          {can(d, 'ai.use') && l.status !== 'converted' && <Btn icon="sparkles" onClick={() => { const m = run(() => createDraft('follow_up', { type: 'lead', id: l.id })); if (m) nav(`/app/ai/compose/${m.id}`); }}>Soạn email</Btn>}
          {editable && <Btn icon="file" onClick={() => setEdit(true)}>Sửa</Btn>}
          {editable && l.status === 'qualified' && <Btn kind="primary" icon="arrow-right" onClick={() => setConv(true)}>Chuyển đổi</Btn>}
        </>} />
      {l.status === 'converted' && l.convertedTo && (
        <div className="banner success"><span className="ic">✓</span><div><b>Lead đã chuyển đổi</b>
          <span className="row" style={{ gap: 14 }}><Link className="rl" to={`/app/crm/accounts/${l.convertedTo.accountId}`}>Khách hàng →</Link><Link className="rl" to={`/app/crm/contacts/${l.convertedTo.contactId}`}>Liên hệ →</Link><Link className="rl" to={`/app/crm/opportunities/${l.convertedTo.opportunityId}`}>Cơ hội →</Link></span></div></div>
      )}
      {l.status === 'disqualified' && <div className="banner warn"><span className="ic">!</span><div><b>Lead đã bị loại</b>{l.disqualifyReason}</div></div>}
      <div className="dgrid">
        <div className="stack">
          {editable && (
            <Card title="Phân loại">
              <div className="row" style={{ gap: 8 }}>
                {(['new', 'contacted', 'qualified'] as LeadStatus[]).map((s) => <Btn key={s} kind={l.status === s ? 'primary' : 'secondary'} onClick={() => l.status !== s && setStatus(s)} aria-pressed={l.status === s}>{LEAD_STATUS[s].label}</Btn>)}
                <Btn kind="danger" onClick={() => setStatus('disqualified')} disabled={l.status === 'disqualified'}>Loại</Btn>
              </div>
              <p className="note" style={{ marginTop: 10 }}>Quy trình: Lead → Đủ điều kiện → Chuyển đổi thành Khách hàng + Liên hệ + Cơ hội → Báo giá.</p>
            </Card>
          )}
          <Card title="Thông tin lead">
            <DL items={[['Công ty', l.company], ['Người liên hệ', l.contactName], ['Email', l.email ? <a className="rl" href={`mailto:${l.email}`}>{l.email}</a> : '—'], ['Điện thoại', l.phone], ['Ngành', l.industry], ['Tỉnh/thành', l.city], ['Nguồn', l.source], ['Giá trị ước tính', vnd(l.estValue)], ['Điểm lead', <Pill key="s" tone={l.score >= 70 ? 'success' : l.score >= 50 ? 'info' : 'neutral'}>{l.score}/100</Pill>], ['Ngày tạo', dtt(l.createdAt)], ['Ghi chú', l.notes]]} />
          </Card>
          <Card title="Hoạt động"><ActivityList items={acts} related={l.status !== 'converted' ? { type: 'lead', id: l.id } : undefined} compact /></Card>
        </div>
        <div className="stack">
          <Card title="Người phụ trách" extra={can(d, 'crm.assign') && l.status !== 'converted' && <button className="link" onClick={assign}>Đổi</button>}><Owner id={l.ownerId} /></Card>
          <Card title="Lịch sử"><History type="lead" id={l.id} /></Card>
          {editable && <Btn kind="danger" onClick={async () => { if (await confirmDialog({ title: `Xoá lead ${l.company}?`, body: 'Hoạt động gắn với lead cũng bị xoá. Thao tác không thể hoàn tác.', confirm: 'Xoá lead', danger: true })) { if (run(() => deleteLead(l.id), 'Đã xoá lead') !== undefined) nav('/app/crm/leads'); } }}>Xoá lead</Btn>}
        </div>
      </div>
      <FormDrawer open={edit} onClose={() => setEdit(false)} title="Sửa lead" fields={leadFields(d)} initial={l as unknown as Record<string, unknown>}
        validate={(v) => validateLead({ ...v, estValue: Number(v.estValue || 0) } as LeadInput)}
        onSubmit={(v) => { updateLead(l.id, { ...(v as Partial<Lead>), estValue: Number(v.estValue || 0) }); toast('Đã cập nhật lead'); }} />
      <FormDrawer open={conv} onClose={() => setConv(false)} title="Chuyển đổi lead" submitLabel="Chuyển đổi"
        sub={d.accounts.some((a) => a.name.toLowerCase() === l.company.toLowerCase()) ? 'Đã có khách hàng cùng tên — liên hệ và cơ hội sẽ được gắn vào khách hàng đó.' : 'Tạo mới khách hàng, liên hệ và cơ hội từ thông tin lead.'}
        fields={[{ name: 'opportunityName', label: 'Tên cơ hội', required: true, full: true }, { name: 'value', label: 'Giá trị (₫)', type: 'money', required: true }, { name: 'closeDate', label: 'Dự kiến chốt', type: 'date', required: true }]}
        initial={{ opportunityName: `${l.industry === 'Giáo dục' ? 'Quản lý tuyển sinh' : 'Triển khai SotaSync'} · ${l.company}`, value: l.estValue, closeDate: addDays(today(), 45) }}
        onSubmit={(v) => { const r = convertLead(l.id, { opportunityName: String(v.opportunityName), value: Number(v.value), closeDate: String(v.closeDate) }); toast(`Đã chuyển đổi: ${r.account.name}`); nav(`/app/crm/opportunities/${r.opportunity.id}`); }} />
    </>
  );
}
