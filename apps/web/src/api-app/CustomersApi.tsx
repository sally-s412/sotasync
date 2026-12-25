/** CRM customers for api mode: list, search and create (customers also come from converted leads). */
import { useMemo, useState } from 'react';
import { ImportDrawer } from './ImportApi';
import { Link } from 'react-router-dom';
import { Btn } from '../components/ui/primitives';
import { DataTable, FormDrawer, toast, type FieldDef } from '../components/kit/kit';
import { dt } from '../components/kit/format';
import { Header } from '../features/shared';
import { sessionPort } from '../services/data';
import { useMutation, useQuery } from '../services/data/hooks';
import { salesApi, type CustomerInput } from '../services/data/http/sales';
import { ErrorState } from './states';

const INDUSTRIES = ['Bán lẻ', 'Sản xuất', 'Công nghệ', 'Giáo dục', 'Tài chính', 'Logistics', 'Y tế', 'Xây dựng', 'Khác'];
const fields: FieldDef[] = [
  { name: 'name', label: 'Tên khách hàng', required: true, full: true },
  { name: 'taxCode', label: 'Mã số thuế', hint: '10 hoặc 13 chữ số' },
  { name: 'industry', label: 'Ngành', type: 'select', required: true, options: INDUSTRIES.map((x) => ({ value: x, label: x })) },
  { name: 'city', label: 'Tỉnh / thành phố' },
  { name: 'contactName', label: 'Người liên hệ' },
  { name: 'email', label: 'Email', type: 'email' },
  { name: 'phone', label: 'Điện thoại', type: 'tel' },
];
const validate = (v: Record<string, unknown>) => {
  const e: Record<string, string> = {};
  if (String(v.name ?? '').trim().length < 2) e.name = 'Tên cần ít nhất 2 ký tự';
  const tax = String(v.taxCode ?? '').trim();
  if (tax && !/^\d{10}(\d{3})?$/.test(tax)) e.taxCode = 'Mã số thuế gồm 10 hoặc 13 chữ số';
  if (v.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v.email))) e.email = 'Email không hợp lệ';
  if ((v.email || v.phone) && !String(v.contactName ?? '').trim()) e.contactName = 'Nhập tên người liên hệ';
  return e;
};
const nn = (x: unknown) => (String(x ?? '').trim() || null);

export function CustomersApiPage() {
  const [add, setAdd] = useState(false);
  const [imp, setImp] = useState(false);
  const me = useQuery('session:me', () => sessionPort.me());
  const list = useQuery('sales:customers', () => salesApi.customers());
  const create = useMutation((d: CustomerInput, key: string) => salesApi.createCustomer(d, key), { invalidates: ['sales:customers'] });
  const perms = me.data?.permissions ?? [];
  const canWrite = perms.includes('customer:write');
  const canQuote = perms.includes('quotation:create');
  const init = useMemo(() => ({ name: '', taxCode: '', industry: '', city: '', contactName: '', email: '', phone: '' }), []);
  return (
    <>
      <Header crumbs={['CRM']} title="Khách hàng" sub="Khách hàng của doanh nghiệp, tạo trực tiếp hoặc chuyển đổi từ lead."
        actions={canWrite && <><Btn icon="file" onClick={() => setImp(true)}>Nhập Excel</Btn><Btn kind="primary" icon="users" onClick={() => setAdd(true)}>Thêm khách hàng</Btn></>} />
      <ImportDrawer kind="customers" open={imp} onClose={() => setImp(false)} />
      {list.error ? <ErrorState error={list.error} retry={list.refetch} /> : (
        <DataTable rows={list.data?.items ?? []} loading={list.loading} rowTo={(c) => `/app/crm/customers/${c.id}`} initialSort={{ key: 'created', dir: 'desc' }}
          exportAs={{ file: 'khach-hang', cols: [{ label: 'Khách hàng', value: (c) => c.name }, { label: 'Mã số thuế', value: (c) => c.taxCode ?? '' }, { label: 'Ngành', value: (c) => c.industry ?? '' },
            { label: 'Thành phố', value: (c) => c.city ?? '' }, { label: 'Người liên hệ', value: (c) => c.primaryContact?.fullName ?? '' }, { label: 'Email', value: (c) => c.primaryContact?.email ?? '' },
            { label: 'Điện thoại', value: (c) => c.primaryContact?.phone ?? '' }, { label: 'Phụ trách', value: (c) => c.owner.displayName }, { label: 'Ngày tạo', value: (c) => c.audit.createdAt.slice(0, 10) }] }}
          search={(c) => `${c.name} ${c.taxCode ?? ''} ${c.primaryContact?.fullName ?? ''} ${c.city ?? ''}`}
          cols={[
            { key: 'name', label: 'Khách hàng', sort: (c) => c.name, render: (c) => <><Link className="id" to={`/app/crm/customers/${c.id}`}>{c.name}</Link><small>{c.industry}{c.city ? ` · ${c.city}` : ''}</small></> },
            { key: 'tax', label: 'Mã số thuế', render: (c) => c.taxCode ?? '—', hideSm: true },
            { key: 'contact', label: 'Liên hệ', render: (c) => c.primaryContact ? <>{c.primaryContact.fullName}<small>{c.primaryContact.email ?? c.primaryContact.phone ?? ''}</small></> : '—' },
            { key: 'owner', label: 'Phụ trách', sort: (c) => c.owner.displayName, render: (c) => c.owner.displayName },
            { key: 'created', label: 'Ngày tạo', sort: (c) => c.audit.createdAt, render: (c) => dt(c.audit.createdAt), hideSm: true },
            { key: 'act', label: '', render: (c) => canQuote && <Link className="link" to={`/app/sales/quotations/new?customer=${c.id}`}>Tạo báo giá</Link> },
          ]}
          empty={{ title: 'Chưa có khách hàng', body: 'Thêm khách hàng hoặc chuyển đổi một lead đủ điều kiện.', action: canWrite && <Btn kind="primary" onClick={() => setAdd(true)}>Thêm khách hàng</Btn> }} />
      )}
      <FormDrawer open={add} onClose={() => { setAdd(false); create.reset(); }} title="Thêm khách hàng" fields={fields} initial={init} validate={validate}
        onSubmit={async (v) => {
          const c = await create.mutate({
            name: String(v.name).trim(), taxCode: nn(v.taxCode), industry: String(v.industry), city: nn(v.city), ownerId: me.data?.id ?? '',
            primaryContact: nn(v.contactName) ? { fullName: String(v.contactName).trim(), email: nn(v.email), phone: nn(v.phone) } : null,
          });
          if (c) toast(`Đã thêm khách hàng ${c.name}`);
        }} />
    </>
  );
}
