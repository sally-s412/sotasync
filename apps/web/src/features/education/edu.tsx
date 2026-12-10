import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Inquiry, InquiryStage, Program } from '../../domain/types';
import { APP_STATUS, INQUIRY_STAGES } from '../../domain/labels';
import { appDocsComplete, daysBetween } from '../../domain/rules';
import { useDb, today } from '../../services/store';
import { can, me, userName } from '../../services/core';
import { assignCounselor, createApplication, moveInquiry, nextAppStatuses, saveInquiry, saveProgram, setApplicationStatus, toggleDoc, toggleInterest, validateInquiry } from '../../services/edu';
import { createDraft } from '../../services/ai';
import { Btn, Card, Pill, Tabs } from '../../components/ui/primitives';
import { BarList, DL, DataTable, FormDrawer, Funnel, History, Kanban, Kpi, NotFoundCard, Seg, Stack100, confirmDialog, run, toast, useLoading } from '../../components/kit/kit';
import { dt, dtt, vnd } from '../../components/kit/format';
import { Header, Owner, Status } from '../shared';
import type { Db } from '../../data/seed';

const STAGE: Record<string, { label: string; tone: 'info' | 'ai' | 'warning' | 'success' | 'neutral' }> = Object.fromEntries(INQUIRY_STAGES.map((s, i) => [s.id, { label: s.label, tone: (['info', 'ai', 'ai', 'warning', 'success', 'neutral'] as const)[i] }]));
const stageColor = ['var(--viz-1)', 'var(--viz-3)', 'var(--viz-2)', 'var(--viz-4)', 'var(--kk-success)', 'var(--kk-border-strong)'];
const prog = (d: Db, id?: string) => d.programs.find((p) => p.id === id);
const counselors = (d: Db) => d.counselors.map((c) => ({ value: c.userId, label: `${userName(d, c.userId)} · ${c.group}` }));
const load = (d: Db, uid: string) => d.inquiries.filter((q) => q.counselorId === uid && !['closed', 'applied'].includes(q.stage)).length;
const SOURCES = ['Biểu mẫu web', 'Ngày hội tư vấn', 'Email', 'Facebook', 'Giới thiệu', 'Điện thoại', 'Nhập tay'];

async function moveStage(d: Db, q: Inquiry, s: InquiryStage) {
  let reason: string | undefined;
  if (s === 'closed') { const r = await confirmDialog({ title: `Không tiếp tục với ${q.name}?`, input: { label: 'Lý do', required: true, options: ['Thí sinh chọn trường khác', 'Không đủ điều kiện', 'Không liên lạc được', 'Hoãn sang năm sau', 'Khác'].map((x) => ({ value: x, label: x })) } }); if (!r) return; reason = r; }
  if (s === 'applied' && !d.applications.some((a) => a.inquiryId === q.id)) { toast('Tạo hồ sơ đăng ký trên trang thí sinh trước.', 'info'); return; }
  run(() => moveInquiry(q.id, s, reason), `Đã chuyển ${q.name} sang “${STAGE[s].label}”`);
}
function assignDialog(d: Db, q: Inquiry) {
  return confirmDialog({ title: `Phân công tư vấn viên · ${q.name}`, body: <>Ngành quan tâm: <b>{prog(d, q.programId)?.name ?? '—'}</b>. Khối lượng hiện tại: {d.counselors.map((c) => `${userName(d, c.userId)} ${load(d, c.userId)}/${c.capacity}`).join(' · ')}</>, input: { label: 'Tư vấn viên', required: true, options: counselors(d), initial: q.counselorId } })
    .then((r) => { if (r) run(() => assignCounselor(q.id, r), `Đã phân công ${userName(d, r)}`); });
}

function InquiryForm({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: Inquiry }) {
  const d = useDb();
  const nav = useNavigate();
  return (
    <FormDrawer open={open} onClose={onClose} title={initial ? 'Sửa hồ sơ thí sinh' : 'Thêm thắc mắc'}
      fields={[
        { name: 'name', label: 'Họ tên thí sinh', required: true }, { name: 'phone', label: 'Điện thoại', type: 'tel' }, { name: 'email', label: 'Email', type: 'email' },
        { name: 'dob', label: 'Ngày sinh', type: 'date' }, { name: 'school', label: 'Trường THPT' }, { name: 'city', label: 'Tỉnh/thành' },
        { name: 'programId', label: 'Ngành quan tâm', type: 'select', options: d.programs.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name })) },
        { name: 'source', label: 'Nguồn', type: 'select', options: SOURCES.map((s) => ({ value: s, label: s })), required: true },
        { name: 'gName', label: 'Phụ huynh', placeholder: 'Họ tên' }, { name: 'gRel', label: 'Quan hệ', type: 'select', options: ['Bố', 'Mẹ', 'Người giám hộ'].map((x) => ({ value: x, label: x })) }, { name: 'gPhone', label: 'SĐT phụ huynh', type: 'tel' },
        { name: 'notes', label: 'Ghi chú', type: 'textarea' },
        { name: 'consent', label: 'Đồng ý', type: 'checkbox', placeholder: 'Thí sinh/phụ huynh đồng ý cho nhà trường lưu và xử lý dữ liệu để tư vấn tuyển sinh', full: true },
      ]}
      initial={initial ? { ...initial, gName: initial.guardian?.name ?? '', gRel: initial.guardian?.relation ?? '', gPhone: initial.guardian?.phone ?? '', dob: initial.dob ?? '' } as unknown as Record<string, unknown> : { name: '', phone: '', email: '', dob: '', school: '', city: '', programId: '', source: 'Nhập tay', gName: '', gRel: 'Mẹ', gPhone: '', notes: '', consent: false }}
      validate={(v) => validateInquiry(v as Partial<Inquiry>)}
      onSubmit={(v) => {
        const guardian = v.gName ? { name: String(v.gName), relation: String(v.gRel || 'Phụ huynh'), phone: String(v.gPhone || '') } : undefined;
        const { gName: _a, gRel: _b, gPhone: _c, ...rest } = v;
        const q = saveInquiry({ ...(initial ?? {}), ...(rest as Partial<Inquiry>), programId: (v.programId as string) || undefined, dob: (v.dob as string) || undefined, guardian });
        toast(initial ? 'Đã cập nhật hồ sơ' : `Đã thêm ${q.name} (${q.code})`);
        if (!initial) nav(`/app/edu/inquiries/${q.id}`);
      }} />
  );
}

export function InquiriesPage() {
  const d = useDb();
  const loading = useLoading();
  const [add, setAdd] = useState(false);
  const mine = !can(d, 'edu.assign');
  const rows = mine ? d.inquiries.filter((q) => q.counselorId === d.currentUserId || !q.counselorId) : d.inquiries;
  return (
    <>
      <Header crumbs={['Tuyển sinh']} title="Thắc mắc & thí sinh" sub={mine ? 'Thí sinh được giao cho bạn và thí sinh chưa phân công.' : 'Toàn bộ thí sinh của kỳ tuyển sinh.'} actions={can(d, 'edu.edit') && <Btn kind="primary" icon="users" onClick={() => setAdd(true)}>Thêm thắc mắc</Btn>} />
      <DataTable rows={rows} loading={loading} rowTo={(q) => `/app/edu/inquiries/${q.id}`} initialSort={{ key: 'created', dir: 'desc' }} search={(q) => `${q.name} ${q.code} ${q.phone} ${q.email} ${q.school}`}
        filters={[
          { key: 'stage', label: 'Giai đoạn', options: INQUIRY_STAGES.map((s) => ({ value: s.id, label: s.label })), test: (q, v) => q.stage === v },
          { key: 'counselor', label: 'Tư vấn viên', options: [{ value: 'none', label: 'Chưa phân công' }, ...counselors(d)], test: (q, v) => (v === 'none' ? !q.counselorId : q.counselorId === v) },
          { key: 'program', label: 'Ngành', options: d.programs.map((p) => ({ value: p.id, label: p.name })), test: (q, v) => q.interests.includes(v) },
          { key: 'source', label: 'Nguồn', options: SOURCES.map((s) => ({ value: s, label: s })), test: (q, v) => q.source === v },
        ]}
        cols={[
          { key: 'name', label: 'Thí sinh', sort: (q) => q.name, render: (q) => <><Link className="id" to={`/app/edu/inquiries/${q.id}`}>{q.name}</Link><small>{q.code} · {q.school}</small></> },
          { key: 'program', label: 'Ngành quan tâm', render: (q) => prog(d, q.programId)?.name ?? '—' },
          { key: 'stage', label: 'Giai đoạn', sort: (q) => INQUIRY_STAGES.findIndex((s) => s.id === q.stage), render: (q) => <Status m={STAGE} v={q.stage} /> },
          { key: 'counselor', label: 'Tư vấn viên', sort: (q) => userName(d, q.counselorId), render: (q) => (q.counselorId ? <Owner id={q.counselorId} /> : can(d, 'edu.assign') ? <button className="link" onClick={() => assignDialog(d, q)}>Phân công</button> : <Pill tone="warning">Chưa phân công</Pill>) },
          { key: 'source', label: 'Nguồn', render: (q) => q.source },
          { key: 'created', label: 'Ngày tạo', sort: (q) => q.createdAt, render: (q) => dt(q.createdAt) },
        ]} />
      <InquiryForm open={add} onClose={() => setAdd(false)} />
    </>
  );
}

export function PipelinePage() {
  const d = useDb();
  const [who, setWho] = useState<'all' | 'me'>(can(d, 'edu.assign') ? 'all' : 'me');
  const rows = d.inquiries.filter((q) => who === 'all' || q.counselorId === d.currentUserId);
  return (
    <>
      <Header crumbs={['Tuyển sinh']} title="Pipeline tuyển sinh" sub="Kéo thẻ để chuyển giai đoạn. Chuyển sang “Đã nộp hồ sơ” cần có hồ sơ đăng ký."
        actions={<Seg label="Phạm vi" value={who} onChange={setWho} options={[{ value: 'me', label: 'Của tôi' }, { value: 'all', label: 'Tất cả' }]} />} />
      <Kanban items={rows} colOf={(q) => q.stage} onMove={(q, s) => moveStage(d, q, s as InquiryStage)}
        columns={INQUIRY_STAGES.map((s, i) => ({ id: s.id, label: s.label, color: stageColor[i] }))}
        card={(q) => (
          <>
            <Link to={`/app/edu/inquiries/${q.id}`} className="kcard-t">{q.name}</Link>
            <span className="kcard-m">{q.code} · {prog(d, q.programId)?.code ?? '—'}</span>
            <span className="kcard-m">{q.counselorId ? userName(d, q.counselorId) : <b style={{ color: 'var(--kk-warning)' }}>Chưa phân công</b>}</span>
            {q.lastContactAt && daysBetween(q.lastContactAt, today()) > 5 && !['applied', 'closed'].includes(q.stage) && <span className="kcard-note warn">{daysBetween(q.lastContactAt, today())} ngày chưa liên hệ</span>}
          </>
        )} />
    </>
  );
}

export function InquiryDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? 'profile';
  const [edit, setEdit] = useState(false);
  const q = d.inquiries.find((x) => x.id === id);
  if (!q) return <NotFoundCard what="thí sinh" back="/app/edu/inquiries" />;
  const apps = d.applications.filter((a) => a.inquiryId === q.id);
  const msgs = d.messages.filter((m) => (m.related.type === 'inquiry' && m.related.id === q.id) || apps.some((a) => m.related.id === a.id));
  const editable = can(d, 'edu.edit');
  const draft = (tpl: 'admission_advice' | 'docs_reminder', ref = { type: 'inquiry' as const, id: q.id }) => { const m = run(() => createDraft(tpl, ref)); if (m) nav(`/app/ai/compose/${m.id}`); };
  return (
    <>
      <Header crumbs={['Tuyển sinh', { label: 'Thắc mắc & thí sinh', to: '/app/edu/inquiries' }]} title={q.name} status={<Status m={STAGE} v={q.stage} />} sub={`${q.code} · ${q.school || '—'} · ${q.city || '—'} · ${q.source}`}
        actions={<>
          {can(d, 'edu.assign') && <Btn onClick={() => assignDialog(d, q)}>{q.counselorId ? 'Đổi tư vấn viên' : 'Phân công'}</Btn>}
          {can(d, 'ai.use') && q.consent && <Btn icon="sparkles" onClick={() => draft('admission_advice')}>Soạn email tư vấn</Btn>}
          {editable && <Btn kind="primary" onClick={() => setEdit(true)}>Sửa hồ sơ</Btn>}
        </>}
        tabs={<Tabs active={tab} onChange={(t) => setSp({ tab: t })} items={[{ id: 'profile', label: 'Hồ sơ' }, { id: 'programs', label: `Ngành quan tâm (${q.interests.length})` }, { id: 'apps', label: `Hồ sơ đăng ký (${apps.length})` }, { id: 'comms', label: `Trao đổi (${msgs.length})` }, { id: 'history', label: 'Lịch sử' }]} />} />
      {!q.counselorId && <div className="banner warn"><span className="ic">!</span><div><b>Chưa phân công tư vấn viên</b>Dữ liệu thí sinh chỉ hiển thị đầy đủ cho tư vấn viên được giao và trưởng nhóm tuyển sinh.</div></div>}
      {!q.consent && <div className="banner danger"><span className="ic">!</span><div><b>Chưa có đồng ý xử lý dữ liệu</b>Không gửi email cho thí sinh cho đến khi ghi nhận đồng ý.</div></div>}
      {editable && q.counselorId && (
        <Card title="Giai đoạn">
          <div className="row" style={{ gap: 6 }}>{INQUIRY_STAGES.map((s) => <Btn key={s.id} kind={q.stage === s.id ? 'primary' : s.id === 'closed' ? 'danger' : 'secondary'} aria-pressed={q.stage === s.id} onClick={() => q.stage !== s.id && moveStage(d, q, s.id)}>{s.label}</Btn>)}</div>
          {q.closeReason && q.stage === 'closed' && <p className="note" style={{ marginTop: 8 }}>Lý do: {q.closeReason}</p>}
        </Card>
      )}
      <div style={{ height: 20 }} />
      {tab === 'profile' && (
        <div className="dgrid">
          <div className="stack">
            <Card title="Thí sinh"><DL items={[['Họ tên', q.name], ['Điện thoại', q.phone], ['Email', q.email], ['Ngày sinh', dt(q.dob)], ['Trường THPT', q.school], ['Năm tốt nghiệp', q.gradYear], ['Tỉnh/thành', q.city], ['Ghi chú', q.notes]]} /></Card>
            <Card title="Phụ huynh">{q.guardian ? <DL items={[['Họ tên', q.guardian.name], ['Quan hệ', q.guardian.relation], ['Điện thoại', q.guardian.phone], ['Email', q.guardian.email]]} /> : <p className="note">Chưa có thông tin phụ huynh.</p>}</Card>
          </div>
          <div className="stack">
            <Card title="Tư vấn"><DL items={[['Tư vấn viên', q.counselorId ? <Owner key="c" id={q.counselorId} /> : '—'], ['Liên hệ gần nhất', dtt(q.lastContactAt)], ['Tạo lúc', dtt(q.createdAt)], ['Đồng ý dữ liệu', q.consent ? 'Có' : 'Chưa']]} /></Card>
          </div>
        </div>
      )}
      {tab === 'programs' && (
        <Card title="Ngành quan tâm" extra={<span className="note">Ngành đầu tiên được chọn là ngành ưu tiên</span>}>
          <div className="cols-2">{d.programs.filter((p) => p.active).map((p) => { const on = q.interests.includes(p.id); return (
            <label key={p.id} className={`opt ${on ? 'on' : ''}`}><input type="checkbox" checked={on} disabled={!editable} onChange={() => run(() => toggleInterest(q.id, p.id))} /><span><b>{p.name}{q.programId === p.id && ' · ưu tiên'}</b><span>{p.faculty} · {p.duration} · học phí {vnd(p.tuition)}/năm · chỉ tiêu {p.quota}</span></span></label>); })}</div>
        </Card>
      )}
      {tab === 'apps' && (
        <Card pad={false} title="Hồ sơ đăng ký" extra={editable && q.interests.length > 0 && <Btn kind="ghost" onClick={async () => { const r = await confirmDialog({ title: 'Tạo hồ sơ đăng ký', input: { label: 'Ngành', required: true, options: q.interests.map((p) => ({ value: p, label: prog(d, p)?.name ?? p })), initial: q.programId } }); if (r) { const a = run(() => createApplication(q.id, r)); if (a) { toast(`Đã tạo ${a.id}`); nav(`/app/edu/applications/${a.id}`); } } }}>Tạo hồ sơ</Btn>}>
          <table className="tbl"><thead><tr><th>Mã</th><th>Ngành</th><th>Trạng thái</th><th>Giấy tờ</th></tr></thead><tbody>
            {apps.map((a) => <tr key={a.id}><td><Link className="id" to={`/app/edu/applications/${a.id}`}>{a.id}</Link></td><td>{prog(d, a.programId)?.name}</td><td><Status m={APP_STATUS} v={a.status} /></td><td>{a.docs.filter((x) => x.required && x.received).length}/{a.docs.filter((x) => x.required).length}</td></tr>)}
          </tbody></table>{!apps.length && <p className="note" style={{ padding: 20 }}>{q.interests.length ? 'Chưa có hồ sơ đăng ký.' : 'Chọn ngành quan tâm trước khi tạo hồ sơ.'}</p>}
        </Card>
      )}
      {tab === 'comms' && (
        <Card title="Email" extra={can(d, 'ai.use') && q.consent && <Btn kind="ghost" icon="sparkles" onClick={() => draft('admission_advice')}>Soạn email tư vấn</Btn>}>
          {msgs.length ? <div className="hlist">{msgs.map((m) => <div key={m.id}><span className="grow"><Link className="rl" to={`/app/ai/compose/${m.id}`}>{m.subject}</Link><small>{m.id} · {m.to.email} · {dtt(m.createdAt)}</small></span><Pill tone={m.status === 'queued' ? 'ai' : m.status === 'failed' ? 'danger' : 'neutral'}>{{ draft: 'Bản nháp', reviewed: 'Đã duyệt', verified: 'Đã xác minh', queued: 'Trong hàng đợi', failed: 'Lỗi', cancelled: 'Đã huỷ' }[m.status]}</Pill></div>)}</div> : <p className="note">Chưa có trao đổi qua email.</p>}
        </Card>
      )}
      {tab === 'history' && <Card title="Lịch sử"><History id={q.id} extraIds={apps.map((a) => a.id)} limit={30} /></Card>}
      <InquiryForm open={edit} onClose={() => setEdit(false)} initial={q} />
    </>
  );
}

export function ApplicationsPage() {
  const d = useDb();
  const loading = useLoading();
  const name = (id: string) => d.inquiries.find((q) => q.id === id)?.name ?? '—';
  return (
    <>
      <Header crumbs={['Tuyển sinh']} title="Hồ sơ đăng ký" sub="Theo dõi giấy tờ và trạng thái xét tuyển." />
      <DataTable rows={d.applications} loading={loading} rowTo={(a) => `/app/edu/applications/${a.id}`} initialSort={{ key: 'created', dir: 'desc' }} search={(a) => `${a.id} ${name(a.inquiryId)}`}
        filters={[{ key: 'status', label: 'Trạng thái', options: Object.entries(APP_STATUS).map(([value, v]) => ({ value, label: v.label })), test: (a, v) => a.status === v }, { key: 'program', label: 'Ngành', options: d.programs.map((p) => ({ value: p.id, label: p.name })), test: (a, v) => a.programId === v }]}
        cols={[
          { key: 'id', label: 'Mã hồ sơ', sort: (a) => a.id, render: (a) => <Link className="id" to={`/app/edu/applications/${a.id}`}>{a.id}</Link> },
          { key: 'name', label: 'Thí sinh', sort: (a) => name(a.inquiryId), render: (a) => <Link className="rl" to={`/app/edu/inquiries/${a.inquiryId}`}>{name(a.inquiryId)}</Link> },
          { key: 'program', label: 'Ngành', render: (a) => prog(d, a.programId)?.name },
          { key: 'docs', label: 'Giấy tờ bắt buộc', sort: (a) => a.docs.filter((x) => x.required && x.received).length, render: (a) => <Pill tone={appDocsComplete(a) ? 'success' : 'warning'}>{a.docs.filter((x) => x.required && x.received).length}/{a.docs.filter((x) => x.required).length}</Pill> },
          { key: 'status', label: 'Trạng thái', sort: (a) => a.status, render: (a) => <Status m={APP_STATUS} v={a.status} /> },
          { key: 'created', label: 'Tạo ngày', sort: (a) => a.createdAt, render: (a) => dt(a.createdAt) },
        ]} />
    </>
  );
}

export function ApplicationDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const a = d.applications.find((x) => x.id === id);
  if (!a) return <NotFoundCard what="hồ sơ đăng ký" back="/app/edu/applications" />;
  const q = d.inquiries.find((x) => x.id === a.inquiryId)!;
  const editable = can(d, 'edu.edit') && !['offered', 'rejected', 'withdrawn'].includes(a.status);
  const LABEL: Record<string, string> = { submitted: 'Đánh dấu đã nộp', under_review: 'Chuyển xét duyệt', missing_docs: 'Báo thiếu giấy tờ', offered: 'Trúng tuyển', rejected: 'Không đạt', withdrawn: 'Thí sinh rút hồ sơ' };
  return (
    <>
      <Header crumbs={['Tuyển sinh', { label: 'Hồ sơ đăng ký', to: '/app/edu/applications' }]} title={`${a.id} · ${q.name}`} status={<Status m={APP_STATUS} v={a.status} />} sub={`${prog(d, a.programId)?.name} · ${a.intake}`}
        actions={<>
          {can(d, 'ai.use') && !appDocsComplete(a) && <Btn icon="sparkles" onClick={() => { const m = run(() => createDraft('docs_reminder', { type: 'application', id: a.id })); if (m) nav(`/app/ai/compose/${m.id}`); }}>Soạn email nhắc giấy tờ</Btn>}
          {can(d, 'edu.edit') && nextAppStatuses(a).map((s) => <Btn key={s} kind={s === 'offered' ? 'primary' : s === 'rejected' || s === 'withdrawn' ? 'danger' : 'secondary'} onClick={async () => { const r = await confirmDialog({ title: `${LABEL[s]}?`, confirm: LABEL[s], danger: s === 'rejected' || s === 'withdrawn', input: s === 'rejected' ? { label: 'Lý do', required: true } : undefined }); if (r) run(() => setApplicationStatus(a.id, s, r === 'ok' ? undefined : r), `Đã cập nhật: ${APP_STATUS[s].label}`); }}>{LABEL[s]}</Btn>)}
        </>} />
      {a.status === 'offered' && <div className="banner success"><span className="ic">✓</span><div><b>Trúng tuyển</b>Bước nhập học và quản lý sinh viên thuộc hệ thống quản lý đào tạo của nhà trường.</div></div>}
      <div className="dgrid">
        <Card title="Giấy tờ">
          <div className="stack" style={{ gap: 8 }}>{a.docs.map((x, i) => <label key={x.name} className={`opt ${x.received ? 'on' : ''}`}><input type="checkbox" checked={x.received} disabled={!editable} onChange={() => run(() => toggleDoc(a.id, i))} /><span><b>{x.name}</b><span>{x.required ? 'Bắt buộc' : 'Không bắt buộc'} · {x.received ? 'Đã nhận' : 'Chưa nhận'}</span></span></label>)}</div>
          {!appDocsComplete(a) && <p className="note" style={{ marginTop: 10 }}>Hồ sơ cần đủ giấy tờ bắt buộc trước khi chuyển xét duyệt.</p>}
        </Card>
        <div className="stack">
          <Card title="Thí sinh"><DL items={[['Họ tên', <Link key="q" className="rl" to={`/app/edu/inquiries/${q.id}`}>{q.name}</Link>], ['Mã', q.code], ['Điện thoại', q.phone], ['Email', q.email], ['Tư vấn viên', <Owner key="c" id={q.counselorId} />], ['Ngày nộp', dt(a.submittedAt)]]} /></Card>
          <Card title="Lịch sử"><History type="application" id={a.id} /></Card>
        </div>
      </div>
    </>
  );
}

export function ProgramsPage() {
  const d = useDb();
  const [ed, setEd] = useState<Partial<Program> | null>(null);
  const editable = can(d, 'edu.assign');
  return (
    <>
      <Header crumbs={['Tuyển sinh']} title="Ngành đào tạo" sub="Danh mục ngành dùng cho tư vấn và hồ sơ đăng ký." actions={editable && <Btn kind="primary" icon="graduation" onClick={() => setEd({})}>Thêm ngành</Btn>} />
      <Card pad={false}><table className="tbl"><thead><tr><th>Mã</th><th>Ngành</th><th>Khoa</th><th className="num">Chỉ tiêu</th><th className="num">Quan tâm</th><th className="num">Hồ sơ</th><th className="num">Học phí/năm</th><th /></tr></thead><tbody>
        {d.programs.map((p) => { const apps = d.applications.filter((a) => a.programId === p.id && a.status !== 'withdrawn').length; return (
          <tr key={p.id}><td><code>{p.code}</code></td><td><b>{p.name}</b><small>{p.duration} · {p.intake}{!p.active && ' · Tạm dừng'}</small></td><td>{p.faculty}</td><td className="num">{p.quota}</td><td className="num"><Link className="rl" to={`/app/edu/inquiries?program=${p.id}`}>{d.inquiries.filter((q) => q.interests.includes(p.id)).length}</Link></td><td className="num">{apps}<small>{Math.round((apps / p.quota) * 100)}% chỉ tiêu</small></td><td className="num">{vnd(p.tuition)}</td>
            <td className="actions">{editable && <><button className="link" onClick={() => setEd(p)}>Sửa</button>{' '}<button className="link" onClick={() => run(() => saveProgram({ ...p, active: !p.active }), p.active ? 'Đã tạm dừng tuyển' : 'Đã mở tuyển')}>{p.active ? 'Tạm dừng' : 'Mở tuyển'}</button></>}</td></tr>); })}
      </tbody></table></Card>
      <FormDrawer open={!!ed} onClose={() => setEd(null)} title={ed?.id ? 'Sửa ngành' : 'Thêm ngành'}
        fields={[{ name: 'name', label: 'Tên ngành', required: true, full: true }, { name: 'code', label: 'Mã ngành', required: true }, { name: 'faculty', label: 'Khoa', required: true }, { name: 'quota', label: 'Chỉ tiêu', type: 'number', required: true, min: 1 }, { name: 'tuition', label: 'Học phí/năm (₫)', type: 'money', required: true }, { name: 'duration', label: 'Thời gian đào tạo' }, { name: 'intake', label: 'Đợt tuyển' }, { name: 'description', label: 'Mô tả', type: 'textarea' }]}
        initial={{ name: '', code: '', faculty: '', quota: 50, tuition: '', duration: '3 năm', intake: `Đợt 1/${Number(today().slice(0, 4)) + 1}`, description: '', ...ed }}
        onSubmit={(v) => { saveProgram({ ...(ed ?? {}), ...(v as unknown as Program), code: String(v.code).toUpperCase(), quota: Number(v.quota), tuition: Number(v.tuition) }); toast('Đã lưu ngành'); }} />
    </>
  );
}

export function FollowUps() {
  const d = useDb();
  const T = today();
  const mine = (q: Inquiry) => can(d, 'edu.assign') || q.counselorId === d.currentUserId;
  const stale = d.inquiries.filter((q) => mine(q) && !['applied', 'closed', 'new'].includes(q.stage) && (!q.lastContactAt || daysBetween(q.lastContactAt, T) > 5));
  const unassigned = d.inquiries.filter((q) => !q.counselorId && q.stage !== 'closed');
  const fresh = d.inquiries.filter((q) => mine(q) && q.stage === 'new' && q.counselorId);
  const missing = d.applications.filter((a) => a.status === 'missing_docs' && mine(d.inquiries.find((q) => q.id === a.inquiryId)!));
  const Sec = ({ title, list, action }: { title: string; list: Inquiry[]; action?: (q: Inquiry) => JSX.Element }) => (
    <Card title={`${title} (${list.length})`}>{list.length ? <div className="hlist">{list.slice(0, 8).map((q) => <div key={q.id}><span className="grow"><Link className="rl" to={`/app/edu/inquiries/${q.id}`}>{q.name}</Link><small>{q.code} · {prog(d, q.programId)?.name ?? '—'} · {q.lastContactAt ? `liên hệ ${dt(q.lastContactAt)}` : `tạo ${dt(q.createdAt)}`}</small></span>{action?.(q)}</div>)}</div> : <p className="note">Không có.</p>}</Card>
  );
  return (
    <>
      <Header crumbs={['Tuyển sinh']} title="Việc cần theo dõi" sub="Danh sách tính từ trạng thái thí sinh và hồ sơ trong kỳ tuyển sinh." />
      <div className="cols-2">
        {can(d, 'edu.assign') && <Sec title="Chưa phân công" list={unassigned} action={(q) => <button className="link" onClick={() => assignDialog(d, q)}>Phân công</button>} />}
        <Sec title="Thí sinh mới cần liên hệ" list={fresh} action={(q) => <button className="link" onClick={() => run(() => moveInquiry(q.id, 'contacted'), 'Đã đánh dấu đã liên hệ')}>Đã liên hệ</button>} />
        <Sec title="Hơn 5 ngày chưa liên hệ" list={stale} />
        <Card title={`Hồ sơ thiếu giấy tờ (${missing.length})`}>{missing.length ? <div className="hlist">{missing.map((a) => <div key={a.id}><span className="grow"><Link className="rl" to={`/app/edu/applications/${a.id}`}>{a.id} · {d.inquiries.find((q) => q.id === a.inquiryId)?.name}</Link><small>Thiếu: {a.docs.filter((x) => x.required && !x.received).map((x) => x.name).join(', ')}</small></span></div>)}</div> : <p className="note">Không có.</p>}</Card>
      </div>
    </>
  );
}

export function CounselorWorkspace() {
  const d = useDb();
  const u = me(d);
  const T = today();
  const lead = can(d, 'edu.assign');
  const mine = d.inquiries.filter((q) => lead || q.counselorId === u.id);
  const c = d.counselors.find((x) => x.userId === u.id);
  return (
    <>
      <Header crumbs={['Tuyển sinh']} title={`Bàn làm việc · ${u.name}`} sub={lead ? 'Tổng quan tuyển sinh của nhóm' : `${c?.group ?? 'Tư vấn tuyển sinh'} · đang phụ trách ${load(d, u.id)}/${c?.capacity ?? '—'} thí sinh`} actions={<Link className="btn primary" to="/app/edu/inquiries">Thắc mắc & thí sinh</Link>} />
      <div className="kpis">
        <Kpi label={lead ? 'Chưa phân công' : 'Thí sinh mới của tôi'} value={lead ? d.inquiries.filter((q) => !q.counselorId).length : mine.filter((q) => q.stage === 'new').length} to={lead ? '/app/edu/inquiries?counselor=none' : '/app/edu/follow-ups'} tone="warn" />
        <Kpi label="Đang tư vấn" value={mine.filter((q) => ['contacted', 'advising', 'interested'].includes(q.stage)).length} to="/app/edu/pipeline" />
        <Kpi label="Đã nộp hồ sơ" value={mine.filter((q) => q.stage === 'applied').length} to="/app/edu/applications" />
        <Kpi label="Cần liên hệ lại" value={mine.filter((q) => !['applied', 'closed', 'new'].includes(q.stage) && (!q.lastContactAt || daysBetween(q.lastContactAt, T) > 5)).length} to="/app/edu/follow-ups" />
      </div>
      <div className="dgrid">
        <Card title="Thí sinh gần đây" pad={false}>
          <table className="tbl"><thead><tr><th>Thí sinh</th><th>Ngành</th><th>Giai đoạn</th><th>Tạo lúc</th></tr></thead><tbody>
            {mine.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8).map((q) => <tr key={q.id}><td><Link className="id" to={`/app/edu/inquiries/${q.id}`}>{q.name}</Link><small>{q.code}</small></td><td>{prog(d, q.programId)?.code ?? '—'}</td><td><Status m={STAGE} v={q.stage} /></td><td>{dtt(q.createdAt)}</td></tr>)}
          </tbody></table>
        </Card>
        <div className="stack">
          <Card title="Email đang soạn">{d.messages.filter((m) => m.createdBy === u.id && ['draft', 'reviewed', 'verified'].includes(m.status)).map((m) => <p key={m.id}><Link className="rl" to={`/app/ai/compose/${m.id}`}>{m.subject}</Link></p>)}{!d.messages.some((m) => m.createdBy === u.id && ['draft', 'reviewed', 'verified'].includes(m.status)) && <p className="note">Không có bản nháp.</p>}</Card>
          <Card title="Khối lượng tư vấn viên"><BarList items={d.counselors.map((x) => ({ label: userName(d, x.userId), value: load(d, x.userId), sub: `/${x.capacity}` }))} max={Math.max(...d.counselors.map((x) => x.capacity))} format={(n) => `${n}`} /></Card>
        </div>
      </div>
    </>
  );
}

export function EduDashboard() {
  const d = useDb();
  const counts = INQUIRY_STAGES.map((s) => ({ label: s.label, value: d.inquiries.filter((q) => q.stage === s.id).length, to: `/app/edu/inquiries?stage=${s.id}` }));
  const reach = (i: number) => d.inquiries.filter((q) => INQUIRY_STAGES.findIndex((s) => s.id === q.stage) >= i && q.stage !== 'closed').length;
  return (
    <>
      <Header crumbs={['Tuyển sinh']} title="Dashboard tuyển sinh" sub={`${d.eduTenant.name} · kỳ tuyển sinh ${d.programs[0]?.intake ?? ''}`} />
      <div className="kpis">
        <Kpi label="Tổng thí sinh" value={d.inquiries.length} to="/app/edu/inquiries" />
        <Kpi label="Chưa phân công" value={d.inquiries.filter((q) => !q.counselorId && q.stage !== 'closed').length} to="/app/edu/inquiries?counselor=none" tone="warn" />
        <Kpi label="Hồ sơ đăng ký" value={d.applications.length} sub={`${d.applications.filter((a) => a.status === 'missing_docs').length} thiếu giấy tờ`} to="/app/edu/applications" />
        <Kpi label="Tỷ lệ nộp hồ sơ" value={`${Math.round((reach(4) / Math.max(1, d.inquiries.length)) * 100)}%`} sub="trên tổng thí sinh" />
      </div>
      <div className="cols-2">
        <Card title="Phễu tuyển sinh (đã đạt tới giai đoạn)"><Funnel steps={INQUIRY_STAGES.slice(0, 5).map((s, i) => ({ label: s.label, value: reach(i), to: `/app/edu/inquiries?stage=${s.id}` }))} /></Card>
        <Card title="Phân bố hiện tại"><BarList items={counts} /></Card>
        <Card title="Nguồn thí sinh"><BarList items={SOURCES.map((s) => ({ label: s, value: d.inquiries.filter((q) => q.source === s).length, to: `/app/edu/inquiries?source=${encodeURIComponent(s)}` })).filter((x) => x.value).sort((a, b) => b.value - a.value)} /></Card>
        <Card title="Trạng thái hồ sơ"><Stack100 parts={[{ label: 'Thiếu giấy tờ', value: d.applications.filter((a) => a.status === 'missing_docs').length, to: '/app/edu/applications?status=missing_docs' }, { label: 'Đã nộp', value: d.applications.filter((a) => a.status === 'submitted').length, to: '/app/edu/applications?status=submitted' }, { label: 'Đang xét', value: d.applications.filter((a) => a.status === 'under_review').length, to: '/app/edu/applications?status=under_review' }, { label: 'Trúng tuyển', value: d.applications.filter((a) => a.status === 'offered').length, to: '/app/edu/applications?status=offered' }]} /></Card>
      </div>
    </>
  );
}

export function EduReports() {
  const d = useDb();
  return (
    <>
      <Header crumbs={['Tuyển sinh']} title="Báo cáo tuyển sinh" sub="Theo ngành và theo tư vấn viên." />
      <div className="stack">
        <Card pad={false} title="Theo ngành"><table className="tbl"><thead><tr><th>Ngành</th><th className="num">Quan tâm</th><th className="num">Hồ sơ</th><th className="num">Trúng tuyển</th><th className="num">Chỉ tiêu</th><th className="num">% chỉ tiêu</th></tr></thead><tbody>
          {d.programs.map((p) => { const apps = d.applications.filter((a) => a.programId === p.id && a.status !== 'withdrawn'); return <tr key={p.id}><td><b>{p.name}</b><small>{p.code}</small></td><td className="num">{d.inquiries.filter((q) => q.interests.includes(p.id)).length}</td><td className="num">{apps.length}</td><td className="num">{apps.filter((a) => a.status === 'offered').length}</td><td className="num">{p.quota}</td><td className="num">{Math.round((apps.length / p.quota) * 100)}%</td></tr>; })}
        </tbody></table></Card>
        <Card pad={false} title="Theo tư vấn viên"><table className="tbl"><thead><tr><th>Tư vấn viên</th><th className="num">Đang phụ trách</th><th className="num">Đã nộp hồ sơ</th><th className="num">Không tiếp tục</th><th className="num">Tỷ lệ chuyển đổi</th></tr></thead><tbody>
          {d.counselors.map((c) => { const mine = d.inquiries.filter((q) => q.counselorId === c.userId); const ap = mine.filter((q) => q.stage === 'applied').length; return <tr key={c.userId}><td><Owner id={c.userId} /><small>{c.group}</small></td><td className="num">{load(d, c.userId)}</td><td className="num">{ap}</td><td className="num">{mine.filter((q) => q.stage === 'closed').length}</td><td className="num">{mine.length ? Math.round((ap / mine.length) * 100) : 0}%</td></tr>; })}
        </tbody></table></Card>
      </div>
    </>
  );
}
