import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { Account, Contact } from '../../domain/types';
import { INVOICE_STATE, OPP_STAGE, QUOTE_STATUS, TICKET_STATUS, ORDER_STATUS } from '../../domain/labels';
import { invoiceBalance, invoiceState, quoteTotals } from '../../domain/rules';
import { useDb, today } from '../../services/store';
import { can, userName } from '../../services/core';
import { deleteContact, saveAccount, saveContact } from '../../services/crm';
import { Btn, Card, Pill, Tabs } from '../../components/ui/primitives';
import { DL, DataTable, FormDrawer, History, Kpi, NotFoundCard, confirmDialog, run, toast, useLoading, type FieldDef } from '../../components/kit/kit';
import { dt, short, vnd } from '../../components/kit/format';
import { Header, Owner, Status, accountOptions, usersWith } from '../shared';
import { ActivityList } from './activities';

const TIER = { strategic: { label: 'Chiến lược', tone: 'ai' as const }, growth: { label: 'Tăng trưởng', tone: 'info' as const }, standard: { label: 'Tiêu chuẩn', tone: 'neutral' as const } };
const TYPE = { customer: { label: 'Khách hàng', tone: 'success' as const }, prospect: { label: 'Tiềm năng', tone: 'neutral' as const } };
const INDUSTRIES = ['Sản xuất', 'Bán lẻ', 'Bất động sản', 'Y tế', 'Giáo dục', 'Logistics', 'Tài chính', 'Truyền thông', 'F&B', 'Dịch vụ', 'Khác'];

function accountFields(d: ReturnType<typeof useDb>): FieldDef[] {
  return [
    { name: 'name', label: 'Tên khách hàng', required: true, full: true },
    { name: 'industry', label: 'Ngành', type: 'select', options: INDUSTRIES.map((s) => ({ value: s, label: s })), required: true },
    { name: 'city', label: 'Tỉnh/thành', required: true },
    { name: 'taxCode', label: 'Mã số thuế', placeholder: '10 chữ số' },
    { name: 'website', label: 'Tên miền', placeholder: 'congty.vn', hint: 'Dùng để kiểm tra người nhận khi gửi email' },
    { name: 'phone', label: 'Điện thoại' },
    { name: 'employees', label: 'Quy mô (người)', type: 'number', min: 0 },
    { name: 'tier', label: 'Phân hạng', type: 'select', options: Object.entries(TIER).map(([value, v]) => ({ value, label: v.label })), required: true },
    { name: 'type', label: 'Loại', type: 'select', options: Object.entries(TYPE).map(([value, v]) => ({ value, label: v.label })), required: true },
    { name: 'ownerId', label: 'Người phụ trách', type: 'select', options: usersWith(d, 'crm.edit'), required: true },
  ];
}

export function AccountsPage() {
  const d = useDb();
  const nav = useNavigate();
  const loading = useLoading();
  const [add, setAdd] = useState(false);
  const T = today();
  const ar = (a: Account) => d.invoices.filter((i) => i.accountId === a.id).reduce((s, i) => s + invoiceBalance(i, d.payments).remaining, 0);
  const pipe = (a: Account) => d.opportunities.filter((o) => o.accountId === a.id && !['won', 'lost'].includes(o.stage)).reduce((s, o) => s + o.value, 0);
  const overdue = (a: Account) => d.invoices.some((i) => i.accountId === a.id && invoiceState(i, d.payments, T) === 'overdue');
  return (
    <>
      <Header crumbs={['CRM']} title="Khách hàng" sub="Danh sách doanh nghiệp khách hàng và tiềm năng, mở Customer 360 để xem toàn cảnh."
        actions={can(d, 'crm.edit') && <Btn kind="primary" icon="building" onClick={() => setAdd(true)}>Thêm khách hàng</Btn>} />
      <DataTable rows={d.accounts} loading={loading} rowTo={(a) => `/app/crm/accounts/${a.id}`} initialSort={{ key: 'name', dir: 'asc' }}
        search={(a) => `${a.name} ${a.taxCode ?? ''} ${a.city} ${a.website ?? ''}`}
        filters={[
          { key: 'type', label: 'Loại', options: Object.entries(TYPE).map(([value, v]) => ({ value, label: v.label })), test: (a, v) => a.type === v },
          { key: 'tier', label: 'Phân hạng', options: Object.entries(TIER).map(([value, v]) => ({ value, label: v.label })), test: (a, v) => a.tier === v },
          { key: 'industry', label: 'Ngành', options: Array.from(new Set(d.accounts.map((a) => a.industry))).map((s) => ({ value: s, label: s })), test: (a, v) => a.industry === v },
          { key: 'owner', label: 'Phụ trách', options: usersWith(d, 'crm.edit'), test: (a, v) => a.ownerId === v },
        ]}
        cols={[
          { key: 'name', label: 'Khách hàng', sort: (a) => a.name, render: (a) => <><Link className="id" to={`/app/crm/accounts/${a.id}`}>{a.name}</Link><small>{a.industry} · {a.city}</small></> },
          { key: 'type', label: 'Loại', sort: (a) => a.type, render: (a) => <Status m={TYPE} v={a.type} /> },
          { key: 'tier', label: 'Phân hạng', sort: (a) => a.tier, render: (a) => <Status m={TIER} v={a.tier} /> },
          { key: 'pipe', label: 'Pipeline mở', num: true, sort: pipe, render: (a) => (pipe(a) ? short(pipe(a)) : '—') },
          { key: 'ar', label: 'Còn phải thu', num: true, sort: ar, render: (a) => (ar(a) ? <span style={{ color: overdue(a) ? 'var(--kk-danger)' : undefined }}>{short(ar(a))}</span> : '—') },
          { key: 'owner', label: 'Phụ trách', sort: (a) => userName(d, a.ownerId), render: (a) => <Owner id={a.ownerId} /> },
        ]} />
      <FormDrawer open={add} onClose={() => setAdd(false)} title="Thêm khách hàng" fields={accountFields(d)}
        initial={{ name: '', industry: '', city: '', taxCode: '', website: '', phone: '', employees: '', tier: 'standard', type: 'prospect', ownerId: d.currentUserId }}
        onSubmit={(v) => { const a = saveAccount({ ...(v as unknown as Account), employees: v.employees === '' ? undefined : Number(v.employees) }); toast(`Đã thêm ${a.name}`); nav(`/app/crm/accounts/${a.id}`); }} />
    </>
  );
}

export function ContactDrawer({ open, onClose, initial, accountId }: { open: boolean; onClose: () => void; initial?: Partial<Contact>; accountId?: string }) {
  const d = useDb();
  return (
    <FormDrawer open={open} onClose={onClose} title={initial?.id ? 'Sửa liên hệ' : 'Thêm liên hệ'}
      fields={[
        { name: 'name', label: 'Họ tên', required: true },
        { name: 'title', label: 'Chức danh' },
        { name: 'accountId', label: 'Khách hàng', type: 'select', options: accountOptions(d), required: true, full: true, disabled: !!accountId },
        { name: 'email', label: 'Email', type: 'email' },
        { name: 'phone', label: 'Điện thoại', type: 'tel' },
        { name: 'primary', label: 'Liên hệ chính', type: 'checkbox', placeholder: 'Đặt làm liên hệ chính của khách hàng' },
      ]}
      initial={{ name: '', title: '', email: '', phone: '', primary: false, accountId: accountId ?? '', ...initial }}
      onSubmit={(v) => { saveContact({ ...(initial ?? {}), ...(v as unknown as Contact) }); toast(initial?.id ? 'Đã cập nhật liên hệ' : 'Đã thêm liên hệ'); }} />
  );
}

export function Customer360() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('tab') ?? 'overview';
  const [edit, setEdit] = useState(false);
  const [contact, setContact] = useState<Partial<Contact> | null>(null);
  const a = d.accounts.find((x) => x.id === id);
  if (!a) return <NotFoundCard what="khách hàng" back="/app/crm/accounts" />;
  const T = today();
  const contacts = d.contacts.filter((c) => c.accountId === a.id);
  const opps = d.opportunities.filter((o) => o.accountId === a.id);
  const quotes = d.quotes.filter((q) => q.accountId === a.id);
  const orders = d.orders.filter((o) => o.accountId === a.id);
  const invs = d.invoices.filter((i) => i.accountId === a.id);
  const tickets = d.tickets.filter((t) => t.accountId === a.id);
  const relIds = [a.id, ...opps.map((o) => o.id), ...contacts.map((c) => c.id)];
  const acts = d.activities.filter((x) => x.related && relIds.includes(x.related.id));
  const ar = invs.reduce((s, i) => s + invoiceBalance(i, d.payments).remaining, 0);
  const od = invs.filter((i) => invoiceState(i, d.payments, T) === 'overdue');
  const openOpp = opps.filter((o) => !['won', 'lost'].includes(o.stage));
  const openT = tickets.filter((t) => !['resolved', 'closed'].includes(t.status));
  const won = opps.filter((o) => o.stage === 'won').reduce((s, o) => s + o.value, 0);
  const summary = [
    `${TIER[a.tier].label.toLowerCase() === 'chiến lược' ? 'Khách hàng chiến lược' : `Khách hàng ${TIER[a.tier].label.toLowerCase()}`}, ${a.industry.toLowerCase()} tại ${a.city}.`,
    openOpp.length ? `${openOpp.length} cơ hội mở trị giá ${short(openOpp.reduce((s, o) => s + o.value, 0))}.` : 'Không có cơ hội mở.',
    quotes.some((q) => q.status === 'pending') ? `${quotes.filter((q) => q.status === 'pending').length} báo giá đang chờ duyệt.` : '',
    ar ? `Còn phải thu ${short(ar)}${od.length ? `, trong đó ${od.length} hoá đơn quá hạn` : ', không có khoản quá hạn'}.` : 'Không có công nợ.',
    `${openT.length} yêu cầu hỗ trợ đang mở.`,
  ].filter(Boolean).join(' ');
  return (
    <>
      <Header crumbs={['CRM', { label: 'Khách hàng', to: '/app/crm/accounts' }]} title={a.name} status={<><Status m={TYPE} v={a.type} /><Status m={TIER} v={a.tier} /></>} sub={`${a.industry} · ${a.city}${a.taxCode ? ` · MST ${a.taxCode}` : ''}`}
        actions={<>
          {can(d, 'erp.edit') && <Btn icon="file" onClick={() => nav(`/app/erp/quotes/new?account=${a.id}`)}>Tạo báo giá</Btn>}
          {can(d, 'crm.edit') && <Btn kind="primary" onClick={() => setEdit(true)}>Sửa</Btn>}
        </>}
        tabs={<Tabs active={tab} onChange={(t) => setSp({ tab: t })} items={[
          { id: 'overview', label: 'Tổng quan' }, { id: 'contacts', label: `Liên hệ (${contacts.length})` }, { id: 'opps', label: `Cơ hội (${opps.length})` },
          { id: 'sales', label: `Báo giá & đơn (${quotes.length + orders.length})` }, { id: 'ar', label: `Công nợ (${invs.length})` }, { id: 'care', label: `Hỗ trợ (${tickets.length})` }, { id: 'history', label: 'Lịch sử' },
        ]} />} />
      <div className="kpis">
        <Kpi label="Pipeline mở" value={short(openOpp.reduce((s, o) => s + o.value, 0))} sub={`${openOpp.length} cơ hội`} />
        <Kpi label="Đã ký" value={short(won)} sub={`${opps.filter((o) => o.stage === 'won').length} hợp đồng`} />
        <Kpi label="Còn phải thu" value={short(ar)} sub={od.length ? `${od.length} hoá đơn quá hạn` : 'Không quá hạn'} tone={od.length ? 'danger' : undefined} />
        <Kpi label="Yêu cầu hỗ trợ mở" value={openT.length} sub={`${tickets.length} tổng`} tone={openT.some((t) => t.priority === 'urgent' || t.priority === 'high') ? 'warn' : undefined} />
      </div>
      {tab === 'overview' && (
        <div className="dgrid">
          <div className="stack">
            <Card title={<span className="row" style={{ gap: 8 }}>Tóm tắt khách hàng <Pill tone="ai" dot={false}>Trợ lý</Pill></span>}>
              <p style={{ font: '400 14.5px/1.6 var(--font-app)' }}>{summary}</p>
              <p className="note" style={{ marginTop: 8 }}>Tổng hợp tự động từ CRM, báo giá, công nợ và hỗ trợ trong không gian làm việc.</p>
            </Card>
            <Card title="Hoạt động gần đây"><ActivityList items={acts.slice(0, 8)} related={{ type: 'account', id: a.id }} /></Card>
          </div>
          <div className="stack">
            <Card title="Thông tin"><DL items={[['Phụ trách', <Owner key="o" id={a.ownerId} />], ['Điện thoại', a.phone], ['Tên miền', a.website], ['Quy mô', a.employees ? `${a.employees} người` : '—'], ['Khách từ', dt(a.createdAt)]]} /></Card>
            <Card title="Liên hệ chính">{contacts.filter((c) => c.primary).map((c) => <div key={c.id}><Link className="rl" to={`/app/crm/contacts/${c.id}`}>{c.name}</Link><p className="note">{c.title} · {c.email}</p></div>)}{!contacts.some((c) => c.primary) && <p className="note">Chưa đặt liên hệ chính.</p>}</Card>
          </div>
        </div>
      )}
      {tab === 'contacts' && (
        <Card pad={false} title="Liên hệ" extra={can(d, 'crm.edit') && <Btn kind="ghost" onClick={() => setContact({})}>Thêm liên hệ</Btn>}>
          <table className="tbl"><thead><tr><th>Họ tên</th><th>Chức danh</th><th>Email</th><th>Điện thoại</th><th /></tr></thead><tbody>
            {contacts.map((c) => <tr key={c.id}><td><Link className="id" to={`/app/crm/contacts/${c.id}`}>{c.name}</Link>{c.primary && <small>Liên hệ chính</small>}</td><td>{c.title}</td><td>{c.email}</td><td>{c.phone}</td>
              <td className="actions">{can(d, 'crm.edit') && <><button className="link" onClick={() => setContact(c)}>Sửa</button>{' '}<button className="link" style={{ color: 'var(--kk-danger)' }} onClick={async () => { if (await confirmDialog({ title: `Xoá liên hệ ${c.name}?`, confirm: 'Xoá', danger: true })) run(() => deleteContact(c.id), 'Đã xoá liên hệ'); }}>Xoá</button></>}</td></tr>)}
          </tbody></table>
          {!contacts.length && <p className="note" style={{ padding: 20 }}>Chưa có liên hệ.</p>}
        </Card>
      )}
      {tab === 'opps' && (
        <Card pad={false} title="Cơ hội" extra={can(d, 'crm.edit') && <Link className="btn ghost" to={`/app/crm/opportunities?new=${a.id}`}>Thêm cơ hội</Link>}>
          <table className="tbl"><thead><tr><th>Cơ hội</th><th>Giai đoạn</th><th className="num">Giá trị</th><th>Dự kiến chốt</th><th>Phụ trách</th></tr></thead><tbody>
            {opps.map((o) => <tr key={o.id}><td><Link className="id" to={`/app/crm/opportunities/${o.id}`}>{o.name}</Link></td><td><Status m={OPP_STAGE} v={o.stage} /></td><td className="num">{vnd(o.value)}</td><td>{dt(o.closeDate)}</td><td><Owner id={o.ownerId} /></td></tr>)}
          </tbody></table>
          {!opps.length && <p className="note" style={{ padding: 20 }}>Chưa có cơ hội.</p>}
        </Card>
      )}
      {tab === 'sales' && (
        <div className="stack">
          <Card pad={false} title="Báo giá"><table className="tbl"><thead><tr><th>Số</th><th>Nội dung</th><th>Trạng thái</th><th className="num">Tổng</th><th>Hiệu lực</th></tr></thead><tbody>
            {quotes.map((q) => <tr key={q.id}><td><Link className="id" to={`/app/erp/quotes/${q.id}`}>{q.id}</Link></td><td>{q.title}</td><td><Status m={QUOTE_STATUS} v={q.status} /></td><td className="num">{vnd(quoteTotals(q).total)}</td><td>{dt(q.validUntil)}</td></tr>)}
          </tbody></table>{!quotes.length && <p className="note" style={{ padding: 20 }}>Chưa có báo giá.</p>}</Card>
          <Card pad={false} title="Đơn bán"><table className="tbl"><thead><tr><th>Số</th><th>Từ báo giá</th><th>Trạng thái</th><th className="num">Giá trị</th></tr></thead><tbody>
            {orders.map((o) => <tr key={o.id}><td><Link className="id" to={`/app/erp/orders/${o.id}`}>{o.id}</Link></td><td>{o.quoteId}</td><td><Status m={ORDER_STATUS} v={o.status} /></td><td className="num">{vnd(o.total)}</td></tr>)}
          </tbody></table>{!orders.length && <p className="note" style={{ padding: 20 }}>Chưa có đơn bán.</p>}</Card>
        </div>
      )}
      {tab === 'ar' && (
        <Card pad={false} title="Công nợ"><table className="tbl"><thead><tr><th>Hoá đơn</th><th>Nội dung</th><th>Hạn</th><th>Trạng thái</th><th className="num">Còn phải thu</th></tr></thead><tbody>
          {invs.map((i) => <tr key={i.id}><td><Link className="id" to={`/app/erp/receivables/${i.id}`}>{i.id}</Link></td><td>{i.description}</td><td>{dt(i.dueDate)}</td><td><Status m={INVOICE_STATE} v={invoiceState(i, d.payments, T)} /></td><td className="num">{vnd(invoiceBalance(i, d.payments).remaining)}</td></tr>)}
        </tbody></table>{!invs.length && <p className="note" style={{ padding: 20 }}>Không có công nợ.</p>}</Card>
      )}
      {tab === 'care' && (
        <Card pad={false} title="Yêu cầu hỗ trợ" extra={<Link className="btn ghost" to={`/app/erp/tickets?new=${a.id}`}>Tạo yêu cầu</Link>}><table className="tbl"><thead><tr><th>Mã</th><th>Tiêu đề</th><th>Trạng thái</th><th>Người xử lý</th></tr></thead><tbody>
          {tickets.map((t) => <tr key={t.id}><td><Link className="id" to={`/app/erp/tickets/${t.id}`}>{t.id}</Link></td><td>{t.subject}</td><td><Status m={TICKET_STATUS} v={t.status} /></td><td><Owner id={t.ownerId} /></td></tr>)}
        </tbody></table>{!tickets.length && <p className="note" style={{ padding: 20 }}>Chưa có yêu cầu hỗ trợ.</p>}</Card>
      )}
      {tab === 'history' && <Card title="Lịch sử"><History id={a.id} extraIds={[...opps.map((o) => o.id), ...quotes.map((q) => q.id), ...invs.map((i) => i.id), ...tickets.map((t) => t.id)]} limit={40} /></Card>}
      <FormDrawer open={edit} onClose={() => setEdit(false)} title="Sửa khách hàng" fields={accountFields(d)} initial={{ ...a, employees: a.employees ?? '' } as unknown as Record<string, unknown>}
        onSubmit={(v) => { saveAccount({ ...(v as unknown as Account), id: a.id, employees: v.employees === '' ? undefined : Number(v.employees) }); toast('Đã cập nhật khách hàng'); }} />
      <ContactDrawer open={!!contact} onClose={() => setContact(null)} initial={contact ?? undefined} accountId={a.id} />
    </>
  );
}

export function ContactsPage() {
  const d = useDb();
  const loading = useLoading();
  const [add, setAdd] = useState(false);
  return (
    <>
      <Header crumbs={['CRM']} title="Liên hệ" sub="Người liên hệ tại các doanh nghiệp khách hàng." actions={can(d, 'crm.edit') && <Btn kind="primary" icon="users" onClick={() => setAdd(true)}>Thêm liên hệ</Btn>} />
      <DataTable rows={d.contacts} loading={loading} rowTo={(c) => `/app/crm/contacts/${c.id}`} initialSort={{ key: 'name', dir: 'asc' }}
        search={(c) => `${c.name} ${c.email} ${c.phone} ${d.accounts.find((a) => a.id === c.accountId)?.name}`}
        filters={[{ key: 'account', label: 'Khách hàng', options: accountOptions(d), test: (c, v) => c.accountId === v }, { key: 'primary', label: 'Vai trò', options: [{ value: '1', label: 'Liên hệ chính' }], test: (c) => !!c.primary }]}
        cols={[
          { key: 'name', label: 'Họ tên', sort: (c) => c.name, render: (c) => <><Link className="id" to={`/app/crm/contacts/${c.id}`}>{c.name}</Link><small>{c.title}</small></> },
          { key: 'acc', label: 'Khách hàng', sort: (c) => d.accounts.find((a) => a.id === c.accountId)?.name ?? '', render: (c) => <Link className="rl" to={`/app/crm/accounts/${c.accountId}`}>{d.accounts.find((a) => a.id === c.accountId)?.name}</Link> },
          { key: 'email', label: 'Email', render: (c) => c.email || '—' },
          { key: 'phone', label: 'Điện thoại', render: (c) => c.phone || '—' },
          { key: 'owner', label: 'Phụ trách', render: (c) => <Owner id={c.ownerId} /> },
        ]} />
      <ContactDrawer open={add} onClose={() => setAdd(false)} />
    </>
  );
}

export function ContactDetail() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const [edit, setEdit] = useState(false);
  const c = d.contacts.find((x) => x.id === id);
  if (!c) return <NotFoundCard what="liên hệ" back="/app/crm/contacts" />;
  const acc = d.accounts.find((a) => a.id === c.accountId);
  const opps = d.opportunities.filter((o) => o.contactId === c.id);
  const msgs = d.messages.filter((m) => m.to.email.toLowerCase() === c.email.toLowerCase());
  return (
    <>
      <Header crumbs={['CRM', { label: 'Liên hệ', to: '/app/crm/contacts' }]} title={c.name} sub={`${c.title}${acc ? ` · ${acc.name}` : ''}`} status={c.primary ? <Pill tone="info">Liên hệ chính</Pill> : undefined}
        actions={can(d, 'crm.edit') && <><Btn onClick={() => setEdit(true)}>Sửa</Btn><Btn kind="danger" onClick={async () => { if (await confirmDialog({ title: `Xoá liên hệ ${c.name}?`, confirm: 'Xoá', danger: true })) { if (run(() => deleteContact(c.id), 'Đã xoá liên hệ') !== undefined) nav('/app/crm/contacts'); } }}>Xoá</Btn></>} />
      <div className="dgrid">
        <div className="stack">
          <Card title="Thông tin liên hệ"><DL items={[['Khách hàng', acc ? <Link className="rl" to={`/app/crm/accounts/${acc.id}`}>{acc.name}</Link> : '—'], ['Chức danh', c.title], ['Email', c.email ? <a className="rl" href={`mailto:${c.email}`}>{c.email}</a> : '—'], ['Điện thoại', c.phone], ['Phụ trách', <Owner key="o" id={c.ownerId} />], ['Tạo ngày', dt(c.createdAt)]]} /></Card>
          <Card title="Cơ hội liên quan">{opps.length ? <div className="hlist">{opps.map((o) => <div key={o.id}><span className="grow"><Link className="rl" to={`/app/crm/opportunities/${o.id}`}>{o.name}</Link><small>{vnd(o.value)}</small></span><Status m={OPP_STAGE} v={o.stage} /></div>)}</div> : <p className="note">Chưa có cơ hội.</p>}</Card>
          <Card title="Email đã soạn">{msgs.length ? <div className="hlist">{msgs.map((m) => <div key={m.id}><span className="grow"><Link className="rl" to={`/app/ai/outbox/${m.id}`}>{m.subject}</Link><small>{m.id}</small></span></div>)}</div> : <p className="note">Chưa có email.</p>}</Card>
        </div>
        <Card title="Lịch sử"><History type="contact" id={c.id} /></Card>
      </div>
      <ContactDrawer open={edit} onClose={() => setEdit(false)} initial={c} />
    </>
  );
}
export { userName };
