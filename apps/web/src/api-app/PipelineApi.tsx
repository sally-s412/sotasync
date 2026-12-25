/**
 * Product catalogue, opportunity pipeline and activities for api mode (real backend only).
 * Response shapes follow crm-workspace.yaml, which carries customer ids only, so names come from /customers.
 */
import { useMemo, useState } from 'react';
import { CommentsCard } from './CommentsApi';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Btn, Card, Pill, type Tone } from '../components/ui/primitives';
import { DL, DataTable, FormDrawer, Kanban, Kpi, Seg, confirmDialog, toast, type FieldDef } from '../components/kit/kit';
import { dt, dtt, vnd } from '../components/kit/format';
import { Header, Status } from '../features/shared';
import { sessionPort } from '../services/data';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { newRequestKey } from '../services/data/http/client';
import { salesApi, VND, type Activity, type LostReason, type Opportunity, type OpportunityStage, type Product, type ProductType } from '../services/data/http/sales';
import { ConflictBanner, ErrorState, LoadingState } from './states';
import { today } from './QuotationsApi';
import { ComposeEmailDrawer, EmailList } from './EmailApi';
import { AiPanel } from './AiApi';
import { ImportDrawer } from './ImportApi';

export const STAGE: Record<OpportunityStage, { label: string; tone: Tone }> = {
  new: { label: 'Mới', tone: 'neutral' }, discovery: { label: 'Tìm hiểu nhu cầu', tone: 'info' }, proposal: { label: 'Đề xuất', tone: 'info' },
  negotiation: { label: 'Đàm phán', tone: 'warning' }, won: { label: 'Thắng', tone: 'success' }, lost: { label: 'Thua', tone: 'danger' },
};
const OPEN_STAGES: OpportunityStage[] = ['new', 'discovery', 'proposal', 'negotiation'];
const ALL_STAGES: OpportunityStage[] = [...OPEN_STAGES, 'won', 'lost'];
const STAGE_COLOR: Record<OpportunityStage, string> = { new: 'var(--kk-border-strong)', discovery: 'var(--viz-3)', proposal: 'var(--viz-1)', negotiation: 'var(--viz-4)', won: 'var(--viz-2)', lost: 'var(--kk-danger)' };
export const LOST_REASON: Record<LostReason, string> = { price: 'Giá', competitor: 'Chọn đối thủ', no_budget: 'Không có ngân sách', no_decision: 'Không ra quyết định', timing: 'Chưa đúng thời điểm', other: 'Khác' };
const isClosed = (o: Opportunity) => o.stage === 'won' || o.stage === 'lost';
const weighted = (rows: Opportunity[]) => Math.round(rows.reduce((s, o) => s + (o.amount * o.probability) / 100, 0));
const PRODUCT_TYPE: Record<ProductType, string> = { service: 'Dịch vụ', license: 'Bản quyền', hardware: 'Thiết bị', other: 'Khác' };
const KIND: Record<string, string> = { call: 'Gọi điện', meeting: 'Gặp mặt', email: 'Email', task: 'Việc cần làm' };
const ACT_STATE: Record<string, { label: string; tone: Tone }> = {
  planned: { label: 'Đã lên lịch', tone: 'info' }, overdue: { label: 'Quá hạn', tone: 'danger' }, done: { label: 'Hoàn thành', tone: 'success' }, cancelled: { label: 'Đã huỷ', tone: 'neutral' },
};
export const activityState = (a: Activity) => (a.status === 'planned' && a.dueAt < new Date().toISOString() ? 'overdue' : a.status);
const useMe = () => useQuery('session:me', () => sessionPort.me()).data;
const usePerms = () => useMe()?.permissions ?? [];
export function useCustomerNames() {
  const q = useQuery('sales:customers', () => salesApi.customers());
  return useMemo(() => new Map((q.data?.items ?? []).map((c) => [c.id, c.name])), [q.data]);
}
const fail = (e: unknown, onConflict?: () => void) => {
  if (e instanceof ApiError && e.kind === 'precondition' && onConflict) { onConflict(); return; }
  toast(e instanceof ApiError ? e.message : 'Không thể hoàn tất thao tác. Vui lòng thử lại.', 'danger');
};
/** Due time from a date field: 09:00 local time on that day. */
const dueIso = (d: string) => new Date(`${d}T09:00:00`).toISOString();

/* ------------------------------------------------ Products */
const productFields: FieldDef[] = [
  { name: 'name', label: 'Tên', required: true, full: true },
  { name: 'sku', label: 'SKU', required: true, placeholder: 'SVC-IMPL-CRM', hint: 'Chữ in hoa, số, dấu gạch' },
  { name: 'type', label: 'Loại', type: 'select', required: true, options: Object.entries(PRODUCT_TYPE).map(([value, label]) => ({ value, label })) },
  { name: 'unit', label: 'Đơn vị tính', required: true },
  { name: 'price', label: 'Đơn giá (₫, chưa thuế)', type: 'money', required: true },
  { name: 'description', label: 'Mô tả', type: 'textarea' },
];
export function ProductsApiPage() {
  const perms = usePerms();
  const list = useQuery('sales:products', () => salesApi.products());
  const [edit, setEdit] = useState<Product | 'new' | null>(null);
  const [imp, setImp] = useState(false);
  const [key, setKey] = useState(newRequestKey);
  const canWrite = perms.includes('product:write');
  const init = useMemo(() => (edit && edit !== 'new'
    ? { name: edit.name, sku: edit.sku, type: edit.type, unit: edit.unit, price: edit.unitPrice.amount, description: edit.description ?? '' }
    : { name: '', sku: '', type: 'service', unit: 'gói', price: '', description: '' }), [edit]);
  const toggle = async (p: Product) => {
    try { await salesApi.updateProduct(p.id, { active: !p.active }, p.version); invalidate('sales:products'); toast(p.active ? 'Đã ngừng bán' : 'Đã mở bán lại'); } catch (e) { fail(e); }
  };
  return (
    <>
      <Header crumbs={['ERP Lite']} title="Sản phẩm & dịch vụ" sub="Danh mục dùng để lập báo giá. Giá chưa bao gồm thuế. Chỉ chủ sở hữu và quản trị viên sửa được bảng giá."
        actions={canWrite && <><Btn icon="file" onClick={() => setImp(true)}>Nhập Excel</Btn><Btn kind="primary" icon="layers" onClick={() => setEdit('new')}>Thêm sản phẩm</Btn></>} />
      <ImportDrawer kind="products" open={imp} onClose={() => setImp(false)} />
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <DataTable rows={list.data?.items ?? []} loading={list.loading} initialSort={{ key: 'name', dir: 'asc' }} search={(p) => `${p.name} ${p.sku}`}
          exportAs={{ file: 'san-pham', cols: [{ label: 'SKU', value: (p) => p.sku }, { label: 'Tên', value: (p) => p.name }, { label: 'Loại', value: (p) => PRODUCT_TYPE[p.type] },
            { label: 'Đơn vị tính', value: (p) => p.unit }, { label: 'Đơn giá (₫)', value: (p) => p.unitPrice.amount }, { label: 'Mô tả', value: (p) => p.description ?? '' }, { label: 'Đang bán', value: (p) => (p.active ? 'Có' : 'Không') }] }}
          filters={[{ key: 'type', label: 'Loại', options: Object.entries(PRODUCT_TYPE).map(([value, label]) => ({ value, label })), test: (p, v) => p.type === v },
            { key: 'active', label: 'Trạng thái', options: [{ value: '1', label: 'Đang bán' }, { value: '0', label: 'Ngừng bán' }], test: (p, v) => String(Number(p.active)) === v }]}
          cols={[
            { key: 'name', label: 'Sản phẩm', sort: (p) => p.name, render: (p) => <><b>{p.name}</b><small><code>{p.sku}</code>{p.description ? ` · ${p.description}` : ''}</small></> },
            { key: 'type', label: 'Loại', sort: (p) => p.type, render: (p) => PRODUCT_TYPE[p.type], hideSm: true },
            { key: 'price', label: 'Đơn giá', num: true, sort: (p) => p.unitPrice.amount, render: (p) => <>{vnd(p.unitPrice.amount)}<small>/{p.unit}</small></> },
            { key: 'active', label: 'Trạng thái', sort: (p) => Number(p.active), render: (p) => <Pill tone={p.active ? 'success' : 'neutral'}>{p.active ? 'Đang bán' : 'Ngừng bán'}</Pill> },
            { key: 'act', label: '', render: (p) => canWrite && <span className="row" style={{ gap: 10, justifyContent: 'flex-end' }}><button className="link" onClick={() => setEdit(p)}>Sửa</button><button className="link" onClick={() => toggle(p)}>{p.active ? 'Ngừng bán' : 'Mở bán'}</button></span> },
          ]}
          empty={{ title: 'Chưa có sản phẩm', body: canWrite ? 'Thêm sản phẩm để chọn nhanh khi lập báo giá.' : 'Chủ sở hữu hoặc quản trị viên thêm sản phẩm vào danh mục.' }} />
      )}
      <FormDrawer open={!!edit} onClose={() => setEdit(null)} title={edit && edit !== 'new' ? 'Sửa sản phẩm' : 'Thêm sản phẩm'} fields={productFields} initial={init}
        validate={(v): Record<string, string> => (/^[A-Za-z0-9][A-Za-z0-9-]{1,39}$/.test(String(v.sku ?? '').trim()) ? {} : { sku: 'SKU gồm chữ, số và dấu gạch ngang (2–40 ký tự)' })}
        onSubmit={async (v) => {
          const body = { name: String(v.name).trim(), sku: String(v.sku).trim().toUpperCase(), type: v.type as ProductType, unit: String(v.unit).trim(), unitPrice: VND(Number(v.price)), description: String(v.description ?? '').trim() || null };
          if (edit && edit !== 'new') await salesApi.updateProduct(edit.id, body, edit.version);
          else { await salesApi.createProduct(body, key); setKey(newRequestKey()); }
          invalidate('sales:products'); toast(edit && edit !== 'new' ? 'Đã cập nhật sản phẩm' : 'Đã thêm sản phẩm');
        }} />
    </>
  );
}

/* ------------------------------------------------ Opportunities */
export function OpportunityDrawer({ open, onClose, customerId, onCreated }: { open: boolean; onClose: () => void; customerId?: string; onCreated?: (o: Opportunity) => void }) {
  const customers = useQuery('sales:customers', () => salesApi.customers());
  const [key, setKey] = useState(newRequestKey);
  const init = useMemo(() => ({ customerId: customerId ?? '', title: '', amount: '', expectedClose: '' }), [customerId]);
  return (
    <FormDrawer open={open} onClose={onClose} title="Thêm cơ hội" initial={init}
      fields={[
        { name: 'customerId', label: 'Khách hàng', type: 'select', required: true, full: true, disabled: !!customerId, options: (customers.data?.items ?? []).map((c) => ({ value: c.id, label: c.name })) },
        { name: 'title', label: 'Tên cơ hội', required: true, full: true },
        { name: 'amount', label: 'Giá trị dự kiến (₫)', type: 'money', required: true },
        { name: 'expectedClose', label: 'Dự kiến chốt', type: 'date' },
      ]}
      onSubmit={async (v) => {
        const o = await salesApi.createOpportunity({ customerId: String(v.customerId), title: String(v.title).trim(), amount: Number(v.amount), expectedClose: v.expectedClose ? String(v.expectedClose) : null }, key);
        setKey(newRequestKey()); invalidate('sales:opportunities'); toast(`Đã thêm cơ hội ${o.title}`); onCreated?.(o);
      }} />
  );
}

/** Marking an opportunity lost asks why; the reason feeds win/loss analysis. */
function LostDrawer({ opp, onClose, onConflict }: { opp: Opportunity | null; onClose: () => void; onConflict?: () => void }) {
  return (
    <FormDrawer open={!!opp} onClose={onClose} title="Đánh dấu thua" initial={{ lostReason: '', lostNote: '' }}
      fields={[
        { name: 'lostReason', label: 'Lý do thua', type: 'select', required: true, full: true, options: Object.entries(LOST_REASON).map(([value, label]) => ({ value, label })) },
        { name: 'lostNote', label: 'Ghi chú', type: 'textarea', full: true, hint: 'Cơ hội đã đóng sẽ không sửa được nữa.' },
      ]}
      onSubmit={async (v) => {
        try { await salesApi.updateOpportunity(opp!.id, { stage: 'lost', lostReason: v.lostReason as LostReason, lostNote: String(v.lostNote ?? '').trim() || null }, opp!.version); }
        catch (e) { if (e instanceof ApiError && e.kind === 'precondition' && onConflict) { onConflict(); onClose(); return; } throw e; }
        invalidate('sales:'); toast(`Đã đánh dấu thua: ${opp!.title}`);
      }} />
  );
}

export function OpportunitiesApiPage() {
  const nav = useNavigate();
  const me = useMe();
  const perms = me?.permissions ?? [];
  const names = useCustomerNames();
  const [sp, setSp] = useSearchParams();
  const view = sp.get('view') === 'list' ? 'list' : 'board';
  const [add, setAdd] = useState(false);
  const [lost, setLost] = useState<Opportunity | null>(null);
  const [mineOnly, setMineOnly] = useState(false);
  const list = useQuery('sales:opportunities', () => salesApi.opportunities());
  const rows = list.data?.items ?? [];
  const open = rows.filter((o) => OPEN_STAGES.includes(o.stage));
  const canWrite = perms.includes('opportunity:write');
  const move = async (o: Opportunity, to: OpportunityStage) => {
    if (!canWrite) { toast('Bạn không có quyền sửa cơ hội.', 'danger'); return; }
    if (isClosed(o)) { toast('Cơ hội đã đóng (thắng hoặc thua), không chuyển được nữa.', 'danger'); return; }
    if (to === 'lost') { setLost(o); return; }
    if (to === 'won' && !(await confirmDialog({ title: 'Đánh dấu thắng?', body: `${o.title} · ${vnd(o.amount)}. Cơ hội đã đóng sẽ không sửa được nữa.`, confirm: 'Đánh dấu thắng' }))) return;
    try { await salesApi.updateOpportunity(o.id, { stage: to }, o.version); invalidate('sales:'); toast(`${o.title}: ${STAGE[to].label}`); }
    catch (e) { if (e instanceof ApiError && e.kind === 'precondition') { invalidate('sales:opportunities'); toast('Cơ hội vừa được người khác cập nhật. Đã tải lại.', 'danger'); } else fail(e); }
  };
  const viewSeg = <Seg label="Chế độ xem" value={view} onChange={(v) => { const n = new URLSearchParams(sp); if (v === 'board') n.delete('view'); else n.set('view', v); setSp(n, { replace: true }); }}
    options={[{ value: 'board', label: 'Pipeline' }, { value: 'list', label: 'Danh sách' }]} />;
  const boardRows = rows.filter((o) => !mineOnly || o.owner.id === me?.id);
  return (
    <>
      <Header crumbs={['CRM']} title="Cơ hội" sub="Theo dõi các thương vụ từ khi phát sinh nhu cầu tới khi thắng hoặc thua. Kéo thẻ giữa các cột để chuyển giai đoạn."
        actions={canWrite && <Btn kind="primary" icon="chart" onClick={() => setAdd(true)}>Thêm cơ hội</Btn>} />
      {!list.error && <div className="kpis">
        <Kpi label="Đang theo đuổi" value={vnd(open.reduce((s, o) => s + o.amount, 0))} sub={`${open.length} cơ hội`} />
        <Kpi label="Dự báo có trọng số" value={vnd(weighted(open))} sub="giá trị × xác suất" />
        <Kpi label="Đã thắng" value={vnd(rows.filter((o) => o.stage === 'won').reduce((s, o) => s + o.amount, 0))} sub={`${rows.filter((o) => o.stage === 'won').length} cơ hội`} />
        <Kpi label="Tỷ lệ thắng" value={(() => { const closed = rows.filter(isClosed); return closed.length ? `${Math.round((100 * rows.filter((o) => o.stage === 'won').length) / closed.length)}%` : '—'; })()} sub="trên các cơ hội đã đóng" />
      </div>}
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : view === 'board' ? (
        <>
          <div className="toolbar">
            <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={mineOnly} onChange={(e) => setMineOnly(e.target.checked)} /> Tôi phụ trách</label>
            <span className="grow" />{viewSeg}
          </div>
          {list.loading && !rows.length ? <LoadingState rows={3} height={80} /> : (
            <Kanban items={boardRows} colOf={(o) => o.stage} onMove={(o, to) => void move(o, to as OpportunityStage)}
              columns={ALL_STAGES.map((s) => ({ id: s, label: STAGE[s].label, color: STAGE_COLOR[s] }))}
              colExtra={(_, l) => vnd(l.reduce((a, o) => a + o.amount, 0))}
              card={(o) => {
                const late = !isClosed(o) && !!o.expectedClose && o.expectedClose < today();
                return (
                  <>
                    <Link to={`/app/crm/opportunities/${o.id}`} className="kcard-t">{o.title}</Link>
                    <span className="kcard-m">{names.get(o.customerId) ?? ''}</span>
                    <div className="kcard-v"><span>{vnd(o.amount)}</span><span className="kcard-m">{o.probability}%</span></div>
                    <span className="kcard-m">{o.owner.displayName}{o.expectedClose ? ` · chốt ${dt(o.expectedClose)}` : ''}</span>
                    {late && <span className="kcard-note warn">Quá ngày dự kiến chốt</span>}
                    {o.stage === 'lost' && o.lostReason && <span className="kcard-note">{LOST_REASON[o.lostReason]}</span>}
                  </>
                );
              }} />
          )}
        </>
      ) : (
        <DataTable rows={rows} loading={list.loading} rowTo={(o) => `/app/crm/opportunities/${o.id}`} initialSort={{ key: 'updated', dir: 'desc' }} views={viewSeg}
          search={(o) => `${o.title} ${names.get(o.customerId) ?? ''}`}
          filters={[{ key: 'stage', label: 'Giai đoạn', options: Object.entries(STAGE).map(([value, s]) => ({ value, label: s.label })), test: (o, v) => o.stage === v },
            { key: 'mine', label: 'Phạm vi', options: [{ value: 'me', label: 'Tôi phụ trách' }], test: (o) => o.owner.id === me?.id }]}
          exportAs={{ file: 'co-hoi', cols: [
            { label: 'Cơ hội', value: (o) => o.title }, { label: 'Khách hàng', value: (o) => names.get(o.customerId) ?? '' },
            { label: 'Giai đoạn', value: (o) => STAGE[o.stage].label }, { label: 'Giá trị (₫)', value: (o) => o.amount }, { label: 'Xác suất (%)', value: (o) => o.probability },
            { label: 'Dự kiến chốt', value: (o) => o.expectedClose ?? '' }, { label: 'Phụ trách', value: (o) => o.owner.displayName },
            { label: 'Lý do thua', value: (o) => (o.lostReason ? LOST_REASON[o.lostReason] : '') }, { label: 'Ghi chú thua', value: (o) => o.lostNote ?? '' },
            { label: 'Cập nhật', value: (o) => o.updatedAt.slice(0, 10) }] }}
          cols={[
            { key: 'title', label: 'Cơ hội', sort: (o) => o.title, render: (o) => <><Link className="id" to={`/app/crm/opportunities/${o.id}`}>{o.title}</Link><small>{names.get(o.customerId) ?? ''}</small></> },
            { key: 'stage', label: 'Giai đoạn', sort: (o) => ALL_STAGES.indexOf(o.stage), render: (o) => <Status m={STAGE} v={o.stage} /> },
            { key: 'amount', label: 'Giá trị', num: true, sort: (o) => o.amount, render: (o) => vnd(o.amount) },
            { key: 'prob', label: 'Xác suất', num: true, sort: (o) => o.probability, render: (o) => `${o.probability}%`, hideSm: true },
            { key: 'close', label: 'Dự kiến chốt', sort: (o) => o.expectedClose ?? '', render: (o) => dt(o.expectedClose ?? undefined), hideSm: true },
            { key: 'owner', label: 'Phụ trách', sort: (o) => o.owner.displayName, render: (o) => o.owner.displayName },
            { key: 'updated', label: 'Cập nhật', sort: (o) => o.updatedAt, render: (o) => dt(o.updatedAt), hideSm: true },
          ]}
          empty={{ title: 'Chưa có cơ hội', body: 'Thêm cơ hội cho một khách hàng để theo dõi thương vụ.', action: canWrite && <Btn kind="primary" onClick={() => setAdd(true)}>Thêm cơ hội</Btn> }} />
      )}
      <OpportunityDrawer open={add} onClose={() => setAdd(false)} onCreated={(o) => nav(`/app/crm/opportunities/${o.id}`)} />
      <LostDrawer opp={lost} onClose={() => setLost(null)} onConflict={() => { invalidate('sales:opportunities'); toast('Cơ hội vừa được người khác cập nhật. Đã tải lại.', 'danger'); }} />
    </>
  );
}

export function OpportunityApiDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const perms = usePerms();
  const names = useCustomerNames();
  const [conflict, setConflict] = useState(false);
  const [addAct, setAddAct] = useState(false);
  const [lostOpen, setLostOpen] = useState(false);
  const [probOpen, setProbOpen] = useState(false);
  const q = useQuery(`sales:opportunity:${id}`, () => salesApi.opportunity(id));
  const acts = useQuery(q.data ? `sales:activities:customer:${q.data.customerId}` : null, () => salesApi.activities({ customerId: q.data!.customerId }));
  if (q.loading && !q.data) return <LoadingState rows={3} height={80} />;
  if (q.error) return <ErrorState error={q.error} retry={q.refetch} notFound={{ title: 'Không tìm thấy cơ hội', back: '/app/crm/opportunities', backLabel: 'Quay lại danh sách' }} />;
  const o = q.data!;
  const closed = o.stage === 'won' || o.stage === 'lost';
  const canWrite = perms.includes('opportunity:write') && !closed;
  const move = async (stage: OpportunityStage) => {
    if (stage === 'lost') { setLostOpen(true); return; }
    if (stage === 'won' && !(await confirmDialog({ title: 'Đánh dấu thắng?', body: 'Cơ hội đã đóng sẽ không sửa được nữa.', confirm: 'Đánh dấu thắng' }))) return;
    try { await salesApi.updateOpportunity(o.id, { stage }, o.version); invalidate('sales:'); toast(`Đã chuyển sang ${STAGE[stage].label}`); } catch (e) { fail(e, () => setConflict(true)); }
  };
  const mine = (acts.data?.items ?? []).filter((a) => a.opportunityId === o.id);
  return (
    <>
      <Header crumbs={['CRM', { label: 'Cơ hội', to: '/app/crm/opportunities' }]} title={o.title} status={<Status m={STAGE} v={o.stage} />}
        sub={<><Link className="rl" to={`/app/crm/customers/${o.customerId}`}>{names.get(o.customerId) ?? 'Khách hàng'}</Link> · phụ trách {o.owner.displayName}</>}
        actions={<>
          {canWrite && <Btn kind="danger" onClick={() => move('lost')}>Thua</Btn>}
          {canWrite && <Btn kind="primary" icon="check" onClick={() => move('won')}>Thắng</Btn>}
          {perms.includes('quotation:create') && <Btn onClick={() => nav(`/app/sales/quotations/new?customer=${o.customerId}`)}>Lập báo giá</Btn>}
        </>} />
      {conflict && <ConflictBanner onReload={() => { setConflict(false); void q.refetch(); }} onDismiss={() => setConflict(false)} />}
      <ol className="flow">{OPEN_STAGES.map((s, i) => {
        const at = OPEN_STAGES.indexOf(o.stage);
        return <li key={s} className={o.stage === 'won' || i < at ? 'done' : i === at ? 'cur' : ''}>
          <b>{STAGE[s].label}</b>
          <span>{canWrite && i !== at ? <button className="link" onClick={() => move(s)}>Chuyển tới</button> : i === at ? 'Hiện tại' : '—'}</span>
        </li>;
      })}</ol>
      <div className="dgrid">
        <div className="stack">
          <Card pad={false} title="Hoạt động" extra={perms.includes('activity:write') && <Btn kind="ghost" onClick={() => setAddAct(true)}>Thêm hoạt động</Btn>}>
            <ActivityTable rows={mine} loading={acts.loading} />
          </Card>
          <CommentsCard entityType="opportunity" entityId={id} />
        </div>
        <div className="stack">
          <Card title="Chi tiết" extra={canWrite && <Btn kind="ghost" onClick={() => setProbOpen(true)}>Sửa xác suất</Btn>}><DL items={[['Giá trị dự kiến', vnd(o.amount)],
            ['Xác suất thắng', `${o.probability}%${o.probabilityManual ? ' (nhập tay)' : closed ? '' : ' (theo giai đoạn)'}`], ['Giá trị có trọng số', vnd(Math.round((o.amount * o.probability) / 100))],
            ['Dự kiến chốt', dt(o.expectedClose ?? undefined)], ['Phụ trách', o.owner.displayName],
            ...(o.stage === 'lost' ? [['Lý do thua', o.lostReason ? LOST_REASON[o.lostReason] : '—'] as [string, string], ...(o.lostNote ? [['Ghi chú', o.lostNote] as [string, string]] : [])] : []),
            ['Cập nhật', dtt(o.updatedAt)], ['Phiên bản', String(o.version)]]} /></Card>
        </div>
      </div>
      <ActivityDrawer open={addAct} onClose={() => setAddAct(false)} customerId={o.customerId} opportunityId={o.id} />
      <LostDrawer opp={lostOpen ? o : null} onClose={() => setLostOpen(false)} onConflict={() => setConflict(true)} />
      <FormDrawer open={probOpen} onClose={() => setProbOpen(false)} title="Xác suất thắng" initial={{ probability: String(o.probability) }}
        fields={[{ name: 'probability', label: 'Xác suất (%)', type: 'number', min: 0, max: 100, full: true, hint: 'Để trống để dùng mặc định của giai đoạn. Chuyển giai đoạn sẽ trả về mặc định.' }]}
        validate={(v): Record<string, string> => { const t = String(v.probability ?? '').trim(); return t === '' || (/^\d+$/.test(t) && Number(t) <= 100) ? {} : { probability: 'Nhập số nguyên 0–100' }; }}
        onSubmit={async (v) => {
          const t = String(v.probability ?? '').trim();
          try { await salesApi.updateOpportunity(o.id, { probability: t === '' ? null : Number(t) }, o.version); }
          catch (e) { if (e instanceof ApiError && e.kind === 'precondition') { setConflict(true); setProbOpen(false); return; } throw e; }
          invalidate('sales:'); toast('Đã cập nhật xác suất');
        }} />
    </>
  );
}

/* ------------------------------------------------ Activities */
export function ActivityDrawer({ open, onClose, customerId, opportunityId }: { open: boolean; onClose: () => void; customerId?: string; opportunityId?: string }) {
  const customers = useQuery('sales:customers', () => salesApi.customers());
  const [key, setKey] = useState(newRequestKey);
  const init = useMemo(() => ({ customerId: customerId ?? '', subject: '', kind: 'call', due: today() }), [customerId]);
  return (
    <FormDrawer open={open} onClose={onClose} title="Thêm hoạt động" initial={init}
      fields={[
        { name: 'customerId', label: 'Khách hàng', type: 'select', required: true, full: true, disabled: !!customerId, options: (customers.data?.items ?? []).map((c) => ({ value: c.id, label: c.name })) },
        { name: 'subject', label: 'Nội dung', required: true, full: true },
        { name: 'kind', label: 'Loại', type: 'select', required: true, options: Object.entries(KIND).map(([value, label]) => ({ value, label })) },
        { name: 'due', label: 'Hạn', type: 'date', required: true },
      ]}
      onSubmit={async (v) => {
        await salesApi.createActivity({ customerId: String(v.customerId), subject: String(v.subject).trim(), kind: v.kind as Activity['kind'], dueAt: dueIso(String(v.due)), opportunityId: opportunityId ?? null }, key);
        setKey(newRequestKey()); invalidate('sales:activities'); toast('Đã thêm hoạt động');
      }} />
  );
}

function ActivityTable({ rows, loading, showCustomer }: { rows: Activity[]; loading?: boolean; showCustomer?: boolean }) {
  const perms = usePerms();
  const names = useCustomerNames();
  const canWrite = perms.includes('activity:write');
  const close = async (a: Activity, status: 'done' | 'cancelled') => {
    const r = await confirmDialog({ title: status === 'done' ? 'Hoàn thành hoạt động?' : 'Huỷ hoạt động?', body: a.subject, confirm: status === 'done' ? 'Hoàn thành' : 'Huỷ hoạt động', danger: status === 'cancelled',
      input: { label: status === 'done' ? 'Kết quả' : 'Lý do (không bắt buộc)', required: status === 'done', multiline: true } });
    if (r === false) return;
    try { await salesApi.updateActivity(a.id, { status, result: r || null }, a.version); invalidate('sales:activities'); toast(status === 'done' ? 'Đã hoàn thành hoạt động' : 'Đã huỷ hoạt động'); } catch (e) { fail(e); }
  };
  if (loading && !rows.length) return <LoadingState rows={2} height={44} />;
  if (!rows.length) return <p className="note" style={{ padding: '0 22px 18px' }}>Chưa có hoạt động.</p>;
  return (
    <div className="tbl-wrap"><table className="tbl" data-state="activities"><thead><tr><th>Nội dung</th><th>Loại</th><th>Hạn</th><th>Trạng thái</th><th /></tr></thead><tbody>
      {[...rows].sort((a, b) => a.dueAt.localeCompare(b.dueAt)).map((a) => (
        <tr key={a.id}>
          <td><b>{a.subject}</b>{showCustomer && <small><Link className="rl" to={`/app/crm/customers/${a.customerId}`}>{names.get(a.customerId) ?? ''}</Link></small>}{a.result && <small>{a.result}</small>}</td>
          <td>{KIND[a.kind]}</td>
          <td>{dt(a.dueAt)}<small>{a.owner.displayName}</small></td>
          <td><Status m={ACT_STATE} v={activityState(a)} /></td>
          <td>{canWrite && a.status === 'planned' && <span className="row" style={{ gap: 10, justifyContent: 'flex-end' }}><button className="link" onClick={() => close(a, 'done')}>Hoàn thành</button><button className="link" onClick={() => close(a, 'cancelled')}>Huỷ</button></span>}</td>
        </tr>
      ))}
    </tbody></table></div>
  );
}

export function ActivitiesApiPage() {
  const perms = usePerms();
  const [add, setAdd] = useState(false);
  const [view, setView] = useState<'open' | 'all'>('open');
  const list = useQuery('sales:activities', () => salesApi.activities());
  const rows = (list.data?.items ?? []).filter((a) => view === 'all' || a.status === 'planned');
  const overdue = (list.data?.items ?? []).filter((a) => activityState(a) === 'overdue').length;
  return (
    <>
      <Header crumbs={['CRM']} title="Hoạt động" sub="Cuộc gọi, cuộc gặp và việc cần làm với khách hàng."
        actions={perms.includes('activity:write') && <Btn kind="primary" icon="clock" onClick={() => setAdd(true)}>Thêm hoạt động</Btn>} />
      {overdue > 0 && <div className="banner warn"><span className="ic">!</span><div><b>{overdue} hoạt động quá hạn</b>Hoàn thành hoặc huỷ để danh sách luôn đúng.</div></div>}
      <div className="row" style={{ gap: 8, marginBottom: 12 }}>
        <Btn kind={view === 'open' ? 'primary' : 'secondary'} onClick={() => setView('open')}>Cần làm</Btn>
        <Btn kind={view === 'all' ? 'primary' : 'secondary'} onClick={() => setView('all')}>Tất cả</Btn>
      </div>
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : <Card pad={false}><ActivityTable rows={rows} loading={list.loading} showCustomer /></Card>}
      <ActivityDrawer open={add} onClose={() => setAdd(false)} />
    </>
  );
}

/* ------------------------------------------------ Customer 360 */
export function CustomerApiDetail() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const perms = usePerms();
  const [addOpp, setAddOpp] = useState(false);
  const [addAct, setAddAct] = useState(false);
  const [mail, setMail] = useState(false);
  const c = useQuery(`sales:customer:${id}`, () => salesApi.customer(id));
  const opps = useQuery(`sales:opportunities:customer:${id}`, () => salesApi.opportunities({ customerId: id }));
  const acts = useQuery(`sales:activities:customer:${id}`, () => salesApi.activities({ customerId: id }));
  const quotes = useQuery(perms.includes('quotation:read') ? `sales:quotations:customer:${id}` : null, () => salesApi.quotations({ customerId: id }));
  const mails = useQuery(perms.includes('email:read') ? `email:customer:${id}` : null, () => salesApi.emails({ entityType: 'customer', entityId: id }));
  if (c.loading && !c.data) return <LoadingState rows={3} height={80} />;
  if (c.error) return <ErrorState error={c.error} retry={c.refetch} notFound={{ title: 'Không tìm thấy khách hàng', back: '/app/crm/customers', backLabel: 'Quay lại danh sách' }} />;
  const x = c.data!;
  return (
    <>
      <Header crumbs={['CRM', { label: 'Khách hàng', to: '/app/crm/customers' }]} title={x.name} sub={`${x.industry}${x.city ? ` · ${x.city}` : ''} · phụ trách ${x.owner.displayName}`}
        actions={<>
          {perms.includes('email:send') && <Btn icon="mail" onClick={() => setMail(true)}>Gửi email</Btn>}
          {perms.includes('activity:write') && <Btn onClick={() => setAddAct(true)}>Thêm hoạt động</Btn>}
          {perms.includes('opportunity:write') && <Btn onClick={() => setAddOpp(true)}>Thêm cơ hội</Btn>}
          {perms.includes('quotation:create') && <Btn kind="primary" icon="file" onClick={() => nav(`/app/sales/quotations/new?customer=${x.id}`)}>Tạo báo giá</Btn>}
        </>} />
      <div className="dgrid">
        <div className="stack">
          <Card pad={false} title="Cơ hội">
            {(opps.data?.items.length ?? 0) === 0 ? <p className="note" style={{ padding: '0 22px 18px' }}>Chưa có cơ hội.</p> : (
              <div className="tbl-wrap"><table className="tbl"><tbody>{opps.data!.items.map((o) => <tr key={o.id}><td><Link className="id" to={`/app/crm/opportunities/${o.id}`}>{o.title}</Link></td><td><Status m={STAGE} v={o.stage} /></td><td className="num">{vnd(o.amount)}</td></tr>)}</tbody></table></div>
            )}
          </Card>
          <Card pad={false} title="Hoạt động"><ActivityTable rows={acts.data?.items ?? []} loading={acts.loading} /></Card>
          {quotes.data && <Card pad={false} title="Báo giá">
            {quotes.data.items.length === 0 ? <p className="note" style={{ padding: '0 22px 18px' }}>Chưa có báo giá.</p> : (
              <div className="tbl-wrap"><table className="tbl"><tbody>{quotes.data.items.map((q) => <tr key={q.id}><td><Link className="id" to={`/app/sales/quotations/${q.id}`}>{q.number}</Link><small>{q.title}</small></td><td className="num">{vnd(q.grandTotal.amount)}</td><td>{dt(q.validUntil)}</td></tr>)}</tbody></table></div>
            )}
          </Card>}
          {mails.data && mails.data.items.length > 0 && <Card pad={false} title="Email"><EmailList rows={mails.data.items} /></Card>}
          <CommentsCard entityType="customer" entityId={id} />
        </div>
        <div className="stack">
          <AiPanel subject={{ type: 'customer', id: x.id }} />
          <Card title="Thông tin"><DL items={[['Mã số thuế', x.taxCode ?? '—'], ['Ngành', x.industry], ['Tỉnh / thành', x.city ?? '—'], ['Người liên hệ', x.primaryContact ? `${x.primaryContact.fullName}${x.primaryContact.jobTitle ? ` · ${x.primaryContact.jobTitle}` : ''}` : '—'],
            ['Email', x.primaryContact?.email ?? '—'], ['Điện thoại', x.primaryContact?.phone ?? '—'], ['Từ lead', x.sourceLeadId ? 'Có' : 'Không'], ['Tạo lúc', dtt(x.audit.createdAt)]]} /></Card>
        </div>
      </div>
      <OpportunityDrawer open={addOpp} onClose={() => setAddOpp(false)} customerId={x.id} />
      <ActivityDrawer open={addAct} onClose={() => setAddAct(false)} customerId={x.id} />
      <ComposeEmailDrawer open={mail} onClose={() => setMail(false)} to={x.primaryContact?.email} toName={x.primaryContact?.fullName} entity={{ type: 'customer', id: x.id }} />
    </>
  );
}
