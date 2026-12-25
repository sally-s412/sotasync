/**
 * Bulk import from Excel/CSV: download a template, pick a file, see every problem row by row, then import all at once.
 * The browser reads the file; the server checks every row with the same rules as a single create and writes all-or-nothing.
 */
import { useState } from 'react';
import { Btn, Drawer } from '../components/ui/primitives';
import { toast } from '../components/kit/kit';
import { invalidate } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { newRequestKey, request } from '../services/data/http/client';
import { downloadXlsx, readSpreadsheet } from '../lib/xlsx';

export type ImportKind = 'customers' | 'products' | 'employees';
type Col = { field: string; label: string; required?: boolean; aliases?: string[]; example: string | number; map?: (v: string) => unknown };
type Report = { total: number; valid: number; errors: { row: number; field: string; message: string }[]; created: number; departmentsCreated: string[] };

const PRODUCT_TYPES: Record<string, string> = { 'dịch vụ': 'service', 'bản quyền': 'license', 'thiết bị': 'hardware', khác: 'other' };
export const IMPORT: Record<ImportKind, { title: string; file: string; noun: string; invalidates: string; cols: Col[] }> = {
  customers: { title: 'Nhập khách hàng từ Excel', file: 'mau-nhap-khach-hang', noun: 'khách hàng', invalidates: 'sales:customers', cols: [
    { field: 'name', label: 'Tên khách hàng', required: true, aliases: ['khách hàng', 'tên', 'công ty'], example: 'Công ty TNHH Ánh Dương' },
    { field: 'industry', label: 'Ngành', required: true, aliases: ['lĩnh vực'], example: 'Bán lẻ' },
    { field: 'taxCode', label: 'Mã số thuế', aliases: ['mst'], example: '0312345678' },
    { field: 'city', label: 'Thành phố', aliases: ['tỉnh/thành', 'tỉnh', 'thành phố/tỉnh'], example: 'TP. Hồ Chí Minh' },
    { field: 'contactName', label: 'Người liên hệ', aliases: ['liên hệ'], example: 'Lê Văn Bình' },
    { field: 'contactEmail', label: 'Email', aliases: ['email liên hệ'], example: 'binh@anhduong.vn' },
    { field: 'contactPhone', label: 'Điện thoại', aliases: ['số điện thoại', 'sđt'], example: '0903 111 222' },
    { field: 'contactJobTitle', label: 'Chức danh', aliases: ['chức vụ'], example: 'Giám đốc mua hàng' },
    { field: 'ownerEmail', label: 'Email người phụ trách', aliases: ['phụ trách', 'người phụ trách'], example: '' },
  ] },
  products: { title: 'Nhập sản phẩm từ Excel', file: 'mau-nhap-san-pham', noun: 'sản phẩm', invalidates: 'sales:products', cols: [
    { field: 'sku', label: 'SKU', required: true, aliases: ['mã', 'mã sản phẩm'], example: 'SVC-IMPL-CRM' },
    { field: 'name', label: 'Tên', required: true, aliases: ['tên sản phẩm', 'sản phẩm'], example: 'Triển khai CRM' },
    { field: 'type', label: 'Loại', aliases: [], example: 'Dịch vụ', map: (v) => PRODUCT_TYPES[v.trim().toLowerCase()] ?? v },
    { field: 'unit', label: 'Đơn vị tính', required: true, aliases: ['đơn vị', 'đvt'], example: 'gói' },
    { field: 'unitPrice', label: 'Đơn giá (₫)', required: true, aliases: ['đơn giá', 'giá'], example: 50000000 },
    { field: 'description', label: 'Mô tả', aliases: [], example: '' },
  ] },
  employees: { title: 'Nhập nhân viên từ Excel', file: 'mau-nhap-nhan-vien', noun: 'nhân viên', invalidates: 'hr:', cols: [
    { field: 'fullName', label: 'Họ tên', required: true, aliases: ['họ và tên', 'nhân viên', 'tên'], example: 'Phạm Thu Trang' },
    { field: 'email', label: 'Email', aliases: [], example: 'trang.pham@congty.vn' },
    { field: 'phone', label: 'Điện thoại', aliases: ['số điện thoại', 'sđt'], example: '0912 345 678' },
    { field: 'jobTitle', label: 'Chức danh', aliases: ['chức vụ'], example: 'Kế toán viên' },
    { field: 'department', label: 'Phòng ban', aliases: ['bộ phận'], example: 'Kế toán' },
    { field: 'managerEmail', label: 'Email quản lý trực tiếp', aliases: ['quản lý', 'email quản lý'], example: '' },
    { field: 'startDate', label: 'Ngày vào làm (YYYY-MM-DD)', aliases: ['ngày vào làm', 'ngày bắt đầu'], example: '2026-01-05' },
    { field: 'annualLeaveDays', label: 'Số ngày phép năm', aliases: ['ngày phép', 'phép năm'], example: 12 },
  ] },
};

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\(.*?\)/g, '').replace(/[*:]/g, '').replace(/\s+/g, ' ').trim();
/** dd/mm/yyyy → yyyy-mm-dd; other text unchanged. */
const isoDate = (v: string) => { const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v.trim()); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : v; };

export function ImportDrawer({ kind, open, onClose }: { kind: ImportKind; open: boolean; onClose: () => void }) {
  const spec = IMPORT[kind];
  const [file, setFile] = useState<string>('');
  const [rows, setRows] = useState<Record<string, unknown>[]>([]);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(newRequestKey);
  const reset = () => { setFile(''); setRows([]); setIgnored([]); setMissing([]); setReport(null); setKey(newRequestKey()); };
  const close = () => { reset(); onClose(); };
  const label = (field: string) => spec.cols.find((c) => c.field === field)?.label ?? field;

  const pick = async (f: File | undefined) => {
    if (!f) return;
    reset(); setBusy(true); setFile(f.name);
    try {
      const table = await readSpreadsheet(f);
      if (table.length < 2) throw new Error('Tệp chỉ có dòng tiêu đề hoặc trống.');
      const head = table[0].map((h) => norm(h));
      const at = new Map<string, number>();
      spec.cols.forEach((c) => { const i = head.findIndex((h) => h === norm(c.label) || h === norm(c.field) || (c.aliases ?? []).some((a) => norm(a) === h)); if (i >= 0) at.set(c.field, i); });
      const miss = spec.cols.filter((c) => c.required && !at.has(c.field)).map((c) => c.label);
      setMissing(miss);
      setIgnored(table[0].filter((h, i) => h && ![...at.values()].includes(i)));
      if (miss.length) return;
      const body = table.slice(1).map((r) => Object.fromEntries(spec.cols.filter((c) => at.has(c.field)).map((c) => {
        const raw = (r[at.get(c.field)!] ?? '').trim();
        const v = c.field === 'startDate' ? isoDate(raw) : raw;
        return [c.field, c.map && v ? c.map(v) : v];
      })));
      setRows(body);
      setReport(await request<Report>(`/imports/${kind}`, { method: 'POST', body: { rows: body, dryRun: true } }));
    } catch (e) {
      toast(e instanceof ApiError ? e.message : e instanceof Error ? e.message : 'Không đọc được tệp.', 'danger');
      setFile('');
    } finally { setBusy(false); }
  };

  const commit = async () => {
    setBusy(true);
    try {
      const r = await request<Report>(`/imports/${kind}`, { method: 'POST', body: { rows }, idempotencyKey: key });
      invalidate(spec.invalidates);
      toast(`Đã nhập ${r.created} ${spec.noun}${r.departmentsCreated.length ? ` và tạo phòng ban: ${r.departmentsCreated.join(', ')}` : ''}`);
      close();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Không nhập được. Vui lòng thử lại.', 'danger');
    } finally { setBusy(false); }
  };

  const ok = report && !report.errors.length;
  return (
    <Drawer open={open} onClose={close} title={spec.title} sub="Tệp .xlsx hoặc .csv, dòng đầu là tiêu đề cột. Tối đa 1.000 dòng mỗi lần."
      footer={<>
        <Btn kind="ghost" onClick={close}>Huỷ</Btn>
        <Btn kind="primary" disabled={!ok || busy} onClick={commit}>{ok ? `Nhập ${report!.total} ${spec.noun}` : 'Nhập'}</Btn>
      </>}>
      <div className="stack">
        <ol className="note" style={{ margin: 0, paddingLeft: 18 }}>
          <li>Tải tệp mẫu, điền mỗi {spec.noun} một dòng. Cột có dấu * là bắt buộc.</li>
          <li>Chọn tệp. Hệ thống kiểm tra từng dòng trước khi nhập.</li>
          <li>Chỉ khi mọi dòng hợp lệ mới nhập được; không có dòng nào được lưu dở dang.</li>
        </ol>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <Btn icon="file" onClick={() => downloadXlsx(spec.file, spec.cols.map((c) => `${c.label}${c.required ? ' *' : ''}`), [spec.cols.map((c) => c.example)], spec.noun)}>Tải tệp mẫu</Btn>
          <label className="btn secondary" style={{ cursor: 'pointer' }}>
            {file ? 'Chọn tệp khác' : 'Chọn tệp'}
            <input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style={{ display: 'none' }}
              aria-label="Chọn tệp Excel hoặc CSV" onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
        </div>
        {file && <p className="note">Tệp: <b>{file}</b>{busy && ' · đang kiểm tra…'}</p>}
        {missing.length > 0 && <div className="banner warn" role="alert">Thiếu cột bắt buộc: {missing.join(', ')}. Hãy dùng tệp mẫu.</div>}
        {ignored.length > 0 && <p className="note">Bỏ qua các cột không dùng: {ignored.join(', ')}.</p>}
        {report && (ok
          ? <div className="banner" role="status">{report.total} dòng hợp lệ, sẵn sàng nhập.</div>
          : <>
            <div className="banner warn" role="alert">{report.total - report.valid}/{report.total} dòng có lỗi. Sửa trong tệp rồi chọn lại; chưa có gì được lưu.</div>
            <div className="tbl-wrap"><table className="tbl">
              <thead><tr><th>Dòng</th><th>Cột</th><th>Lỗi</th></tr></thead>
              <tbody>{report.errors.slice(0, 200).map((e, i) => <tr key={i}><td>{e.row + 2}</td><td>{label(e.field)}</td><td>{e.message}</td></tr>)}</tbody>
            </table></div>
            {report.errors.length > 200 && <p className="note">Đang hiện 200 lỗi đầu tiên.</p>}
          </>)}
      </div>
    </Drawer>
  );
}
