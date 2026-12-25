/**
 * CRM Lead screens for api mode: first real integration slice (create → update → reload, persisted in PostgreSQL).
 * Reuses the app kit (Header, DataTable, FormDrawer, DL) so the Production UI matches the Demo design.
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Btn, Card } from '../components/ui/primitives';
import { ConflictBanner, ErrorState, LoadingState } from './states';
import { DL, DataTable, FormDrawer, toast, type FieldDef } from '../components/kit/kit';
import { dtt } from '../components/kit/format';
import { Header, Status } from '../features/shared';
import { LEAD_STATUS } from '../domain/labels';
import { leadsPort, sessionPort } from '../services/data';
import { useMutation, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import type { LeadDraft, LeadRecord } from '../services/data/ports';

const SOURCES = ['Biểu mẫu web', 'Giới thiệu', 'Hội thảo', 'Gọi ra', 'LinkedIn', 'Sự kiện'];
const fields: FieldDef[] = [
  { name: 'company', label: 'Công ty', required: true, full: true },
  { name: 'contactName', label: 'Người liên hệ', required: true },
  { name: 'jobTitle', label: 'Chức danh' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'phone', label: 'Điện thoại', type: 'tel', placeholder: '0903 112 457' },
  { name: 'source', label: 'Nguồn', type: 'select', options: SOURCES.map((s) => ({ value: s, label: s })), required: true },
  { name: 'notes', label: 'Ghi chú', type: 'textarea' },
];
const validate = (v: Record<string, unknown>) => {
  const e: Record<string, string> = {};
  if (String(v.company ?? '').trim().length < 2) e.company = 'Tên công ty cần ít nhất 2 ký tự';
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.email))) e.email = 'Email không hợp lệ';
  return e;
};
const toDraft = (v: Record<string, unknown>, ownerId: string): LeadDraft => ({
  company: String(v.company ?? ''), contactName: String(v.contactName ?? ''), jobTitle: String(v.jobTitle ?? ''), email: String(v.email ?? ''),
  phone: String(v.phone ?? ''), source: String(v.source ?? ''), notes: String(v.notes ?? ''), ownerId,
});

export function LeadsApiPage() {
  const nav = useNavigate();
  const [add, setAdd] = useState(false);
  const me = useQuery('session:me', () => sessionPort.me());
  const list = useQuery('leads:list', () => leadsPort.list({ limit: 100 }));
  const create = useMutation((d: LeadDraft, key: string) => leadsPort.create(d, key), { invalidates: ['leads:'] });
  const canWrite = !!me.data?.permissions.includes('lead:write');
  const init = useMemo(() => ({ company: '', contactName: '', jobTitle: '', email: '', phone: '', source: 'Biểu mẫu web', notes: '' }), []);
  return (
    <>
      <Header crumbs={['CRM']} title="Lead" sub="Tiếp nhận và phân loại lead của doanh nghiệp."
        actions={canWrite && <Btn kind="primary" icon="users" onClick={() => setAdd(true)}>Thêm lead</Btn>} />
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <DataTable rows={list.data?.items ?? []} loading={list.loading} rowTo={(l) => `/app/crm/leads/${l.id}`} initialSort={{ key: 'created', dir: 'desc' }}
          exportAs={{ file: 'lead', cols: [{ label: 'Công ty', value: (l) => l.company }, { label: 'Người liên hệ', value: (l) => l.contactName }, { label: 'Chức danh', value: (l) => l.jobTitle ?? '' },
            { label: 'Email', value: (l) => l.email ?? '' }, { label: 'Điện thoại', value: (l) => l.phone ?? '' }, { label: 'Nguồn', value: (l) => l.source },
            { label: 'Trạng thái', value: (l) => LEAD_STATUS[l.status]?.label ?? l.status }, { label: 'Phụ trách', value: (l) => l.owner.name }, { label: 'Ngày tạo', value: (l) => l.createdAt.slice(0, 10) }] }}
          search={(l) => `${l.company} ${l.contactName} ${l.email ?? ''} ${l.phone ?? ''}`}
          filters={[{ key: 'status', label: 'Trạng thái', options: Object.entries(LEAD_STATUS).filter(([k]) => k !== 'contacted').map(([value, x]) => ({ value, label: x.label })), test: (l, v) => l.status === v }]}
          cols={[
            { key: 'company', label: 'Lead', sort: (l) => l.company, render: (l) => <><Link className="id" to={`/app/crm/leads/${l.id}`}>{l.company}</Link><small>{l.contactName}{l.jobTitle ? ` · ${l.jobTitle}` : ''}</small></> },
            { key: 'source', label: 'Nguồn', sort: (l) => l.source, render: (l) => l.source, hideSm: true },
            { key: 'status', label: 'Trạng thái', sort: (l) => l.status, render: (l) => <Status m={LEAD_STATUS} v={l.status} /> },
            { key: 'owner', label: 'Phụ trách', sort: (l) => l.owner.name, render: (l) => l.owner.name },
            { key: 'created', label: 'Ngày tạo', sort: (l) => l.createdAt, render: (l) => dtt(l.createdAt) },
          ]}
          empty={{ title: 'Chưa có lead', body: 'Lead bạn tạo sẽ được lưu trong không gian làm việc này.', action: canWrite && <Btn kind="primary" onClick={() => setAdd(true)}>Thêm lead</Btn> }} />
      )}
      {list.data?.hasMore && <p className="note">Đang hiển thị 100 lead mới nhất.</p>}
      <FormDrawer open={add} onClose={() => { setAdd(false); create.reset(); }} title="Thêm lead" fields={fields} initial={init} validate={validate}
        onSubmit={async (v) => {
          const l = await create.mutate(toDraft(v, me.data?.id ?? ''));
          if (l) { toast(`Đã thêm lead ${l.company}`); nav(`/app/crm/leads/${l.id}`); }
        }} />
    </>
  );
}

export function LeadApiDetail() {
  const { id = '' } = useParams();
  const [edit, setEdit] = useState(false);
  const [conflict, setConflict] = useState(false);
  const me = useQuery('session:me', () => sessionPort.me());
  const q = useQuery(`leads:item:${id}`, () => leadsPort.get(id));
  const save = useMutation(({ l, v }: { l: LeadRecord; v: Record<string, unknown> }) => leadsPort.update(l.id, toDraft(v, l.owner.id), l.version), { invalidates: ['leads:'] });
  if (q.loading && !q.data) return <LoadingState rows={3} height={80} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} notFound={{ title: 'Không tìm thấy lead', body: 'Lead có thể đã bị xoá, thuộc không gian làm việc khác hoặc bạn không có quyền xem.', back: '/app/crm/leads', backLabel: 'Quay lại danh sách' }} />;
  const l = q.data!;
  const canWrite = !!me.data?.permissions.includes('lead:write') && l.status !== 'converted';
  return (
    <>
      <Header crumbs={['CRM', { label: 'Lead', to: '/app/crm/leads' }]} title={l.company} status={<Status m={LEAD_STATUS} v={l.status} />}
        sub={`${l.contactName}${l.jobTitle ? ` · ${l.jobTitle}` : ''} · ${l.source}`}
        actions={canWrite && <Btn icon="file" onClick={() => setEdit(true)}>Sửa</Btn>} />
      {conflict && <ConflictBanner onReload={() => { setConflict(false); void q.refetch(); }} onDismiss={() => setConflict(false)} />}
      <div className="dgrid">
        <div className="stack">
          <Card title="Thông tin lead">
            <DL items={[['Công ty', l.company], ['Người liên hệ', l.contactName], ['Chức danh', l.jobTitle], ['Email', l.email], ['Điện thoại', l.phone], ['Nguồn', l.source], ['Ghi chú', l.notes]]} />
          </Card>
        </div>
        <div className="stack">
          <Card title="Người phụ trách"><b>{l.owner.name}</b></Card>
          <Card title="Cập nhật"><DL items={[['Tạo lúc', dtt(l.createdAt)], ['Cập nhật lúc', dtt(l.updatedAt)], ['Cập nhật bởi', l.updatedBy], ['Phiên bản', String(l.version)]]} /></Card>
        </div>
      </div>
      <FormDrawer open={edit} onClose={() => { setEdit(false); save.reset(); }} title="Sửa lead" fields={fields} validate={validate}
        initial={{ company: l.company, contactName: l.contactName, jobTitle: l.jobTitle ?? '', email: l.email ?? '', phone: l.phone ?? '', source: l.source, notes: l.notes ?? '' }}
        onSubmit={async (v) => {
          try { await save.mutate({ l, v }); toast('Đã cập nhật lead'); }
          catch (e) { if (e instanceof ApiError && (e.kind === 'precondition' || e.kind === 'conflict')) { setConflict(true); setEdit(false); return; } throw e; }
        }} />
    </>
  );
}
