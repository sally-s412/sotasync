import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Activity, RelatedRef } from '../../domain/types';
import { ACTIVITY_TYPE } from '../../domain/labels';
import { useDb, today } from '../../services/store';
import { can, refLink } from '../../services/core';
import { deleteActivity, saveActivity, toggleActivity } from '../../services/crm';
import { Btn, Card, Empty } from '../../components/ui/primitives';
import { DataTable, FormDrawer, RefLink, Seg, confirmDialog, run, useLoading, type FieldDef } from '../../components/kit/kit';
import { dt } from '../../components/kit/format';
import { addDays } from '../../data/seed/util';
import { Header, Owner, opts, usersWith } from '../shared';
import { Icon } from '../../design-system/Icon';

export function ActivityDrawer({ open, onClose, related, initial }: { open: boolean; onClose: () => void; related?: RelatedRef; initial?: Partial<Activity> }) {
  const d = useDb();
  const fields: FieldDef[] = [
    { name: 'type', label: 'Loại', type: 'select', options: opts(ACTIVITY_TYPE), required: true },
    { name: 'ownerId', label: 'Người thực hiện', type: 'select', options: d.users.filter((u) => u.status === 'active').map((u) => ({ value: u.id, label: u.name })), required: true },
    { name: 'subject', label: 'Tiêu đề', required: true, full: true, placeholder: 'VD: Gọi xác nhận lịch demo' },
    { name: 'due', label: 'Ngày', type: 'date', required: true },
    { name: 'time', label: 'Giờ', placeholder: 'HH:MM' },
    { name: 'notes', label: 'Ghi chú', type: 'textarea' },
  ];
  const init = useMemo(() => ({ type: 'call', ownerId: d.currentUserId, due: today(), subject: '', time: '', notes: '', ...initial }), [initial, d.currentUserId, open]); // eslint-disable-line
  return (
    <FormDrawer open={open} onClose={onClose} title={initial?.id ? 'Sửa hoạt động' : 'Thêm hoạt động'} sub={related ? <>Liên quan: <RefLink type={related.type} id={related.id} /></> : undefined}
      fields={fields} initial={init}
      validate={(v): Record<string, string> => (v.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v.time)) ? { time: 'Giờ theo định dạng HH:MM' } : {})}
      onSubmit={(v) => { saveActivity({ ...(initial ?? {}), ...(v as Partial<Activity>), related: initial?.related ?? related } as Activity); run(() => null, initial?.id ? 'Đã cập nhật hoạt động' : 'Đã thêm hoạt động'); }} />
  );
}

export function ActivityList({ items, related, compact }: { items: Activity[]; related?: RelatedRef; compact?: boolean }) {
  const [edit, setEdit] = useState<Activity | null>(null);
  const [add, setAdd] = useState(false);
  const T = today();
  const sorted = [...items].sort((a, b) => Number(a.done) - Number(b.done) || a.due.localeCompare(b.due));
  return (
    <>
      <div className="hlist">
        {sorted.map((a) => (
          <div key={a.id}>
            <input type="checkbox" aria-label={`Hoàn thành: ${a.subject}`} checked={a.done} onChange={() => run(() => toggleActivity(a.id), a.done ? 'Đã mở lại công việc' : 'Đã hoàn thành')} />
            <span className="tl-ic"><Icon name={ACTIVITY_TYPE[a.type].icon} size={13} /></span>
            <span className="grow" style={{ opacity: a.done ? 0.6 : 1 }}>
              <b style={{ textDecoration: a.done ? 'line-through' : undefined }}>{a.subject}</b>
              <small>{ACTIVITY_TYPE[a.type].label} · {dt(a.due)}{a.time ? ` ${a.time}` : ''} · <Owner id={a.ownerId} />{!a.done && a.due < T && <span style={{ color: 'var(--kk-danger)' }}> · Quá hạn</span>}</small>
              {a.outcome && <small>Kết quả: {a.outcome}</small>}
              {!compact && a.related && <small><RefLink type={a.related.type} id={a.related.id} /></small>}
            </span>
            <button className="link" onClick={() => setEdit(a)}>Sửa</button>
          </div>
        ))}
      </div>
      {!items.length && <p className="note">Chưa có hoạt động.</p>}
      {related && <Btn kind="ghost" icon="check" onClick={() => setAdd(true)} style={{ marginTop: 8 }}>Thêm hoạt động</Btn>}
      <ActivityDrawer open={add} onClose={() => setAdd(false)} related={related} />
      <ActivityDrawer open={!!edit} onClose={() => setEdit(null)} initial={edit ?? undefined} />
    </>
  );
}

export function ActivitiesPage() {
  const d = useDb();
  const loading = useLoading();
  const [add, setAdd] = useState(false);
  const [edit, setEdit] = useState<Activity | null>(null);
  const T = today();
  const rows = d.activities;
  return (
    <>
      <Header crumbs={['CRM']} title="Hoạt động & công việc" sub="Cuộc gọi, cuộc họp, email và việc cần làm của đội kinh doanh."
        actions={<Btn kind="primary" icon="check" onClick={() => setAdd(true)}>Thêm hoạt động</Btn>} />
      <DataTable rows={rows} loading={loading} initialSort={{ key: 'due', dir: 'asc' }}
        search={(a) => `${a.subject} ${a.related ? refLink(d, a.related.type, a.related.id).label : ''}`}
        filters={[
          { key: 'state', label: 'Trạng thái', options: [{ value: 'open', label: 'Chưa xong' }, { value: 'overdue', label: 'Quá hạn' }, { value: 'today', label: 'Hôm nay' }, { value: 'done', label: 'Đã xong' }],
            test: (a, v) => (v === 'open' ? !a.done : v === 'done' ? a.done : v === 'today' ? a.due === T : !a.done && a.due < T) },
          { key: 'type', label: 'Loại', options: opts(ACTIVITY_TYPE), test: (a, v) => a.type === v },
          { key: 'owner', label: 'Người thực hiện', options: d.users.map((u) => ({ value: u.id, label: u.name })), test: (a, v) => a.ownerId === v },
        ]}
        cols={[
          { key: 'done', label: '', width: 40, render: (a) => <input type="checkbox" aria-label="Hoàn thành" checked={a.done} onChange={() => run(() => toggleActivity(a.id), a.done ? 'Đã mở lại' : 'Đã hoàn thành')} /> },
          { key: 'subject', label: 'Tiêu đề', sort: (a) => a.subject, render: (a) => <><b style={{ textDecoration: a.done ? 'line-through' : undefined }}>{a.subject}</b><small>{ACTIVITY_TYPE[a.type].label}</small></> },
          { key: 'rel', label: 'Liên quan', render: (a) => (a.related ? <RefLink type={a.related.type} id={a.related.id} /> : '—') },
          { key: 'due', label: 'Ngày', sort: (a) => a.due + (a.time ?? ''), render: (a) => <span style={{ color: !a.done && a.due < T ? 'var(--kk-danger)' : undefined }}>{dt(a.due)} {a.time}</span> },
          { key: 'owner', label: 'Người thực hiện', sort: (a) => a.ownerId, render: (a) => <Owner id={a.ownerId} /> },
          { key: 'act', label: '', render: (a) => <span className="row" style={{ gap: 10, justifyContent: 'flex-end' }}><button className="link" onClick={() => setEdit(a)}>Sửa</button><button className="link" style={{ color: 'var(--kk-danger)' }} onClick={async () => { if (await confirmDialog({ title: 'Xoá hoạt động?', body: a.subject, confirm: 'Xoá', danger: true })) run(() => deleteActivity(a.id), 'Đã xoá hoạt động'); }}>Xoá</button></span> },
        ]}
        empty={{ title: 'Chưa có hoạt động', body: 'Ghi lại cuộc gọi, cuộc họp hoặc việc cần làm để cả đội cùng theo dõi.' }} />
      <ActivityDrawer open={add} onClose={() => setAdd(false)} />
      <ActivityDrawer open={!!edit} onClose={() => setEdit(null)} initial={edit ?? undefined} />
    </>
  );
}

const WD = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
export function CalendarPage() {
  const d = useDb();
  const nav = useNavigate();
  const T = today();
  const [month, setMonth] = useState(T.slice(0, 7));
  const [who, setWho] = useState<'me' | 'team'>(can(d, 'crm.assign') ? 'team' : 'me');
  const [add, setAdd] = useState<string | null>(null);
  const first = `${month}-01`;
  const startOffset = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const start = addDays(first, -startOffset);
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const acts = d.activities.filter((a) => who === 'team' || a.ownerId === d.currentUserId);
  const shift = (n: number) => { const [y, m] = month.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); setMonth(t.toISOString().slice(0, 7)); };
  const [y, m] = month.split('-');
  return (
    <>
      <Header crumbs={['CRM']} title="Lịch bán hàng" sub="Cuộc họp, cuộc gọi và hạn theo dõi trong tháng."
        actions={<><Seg label="Phạm vi" value={who} onChange={setWho} options={[{ value: 'me', label: 'Của tôi' }, { value: 'team', label: 'Cả nhóm' }]} /><Btn kind="primary" icon="check" onClick={() => setAdd(T)}>Thêm lịch</Btn></>} />
      <div className="toolbar">
        <Btn onClick={() => shift(-1)} aria-label="Tháng trước">‹</Btn>
        <b style={{ minWidth: 120, textAlign: 'center' }}>Tháng {Number(m)}/{y}</b>
        <Btn onClick={() => shift(1)} aria-label="Tháng sau">›</Btn>
        <Btn kind="ghost" onClick={() => setMonth(T.slice(0, 7))}>Hôm nay</Btn>
      </div>
      <div className="tbl-wrap">
        <div className="cal" style={{ minWidth: 720 }}>
          {WD.map((w) => <div key={w} className="ch">{w}</div>)}
          {days.map((day) => {
            const evs = acts.filter((a) => a.due === day).sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
            return (
              <div key={day} className={`cd ${day.slice(0, 7) !== month ? 'out' : ''} ${day === T ? 'today' : ''}`} onDoubleClick={() => setAdd(day)}>
                <span className="dn">{Number(day.slice(8))}</span>
                {evs.slice(0, 3).map((a) => (
                  <button key={a.id} className={`ev ${a.done ? 'done' : ''}`} title={`${a.time ?? ''} ${a.subject}`} onClick={() => (a.related ? nav(refLink(d, a.related.type, a.related.id).to) : nav('/app/crm/activities'))}>{a.time && `${a.time} `}{a.subject}</button>
                ))}
                {evs.length > 3 && <Link to={`/app/crm/activities?q=`} className="note">+{evs.length - 3} nữa</Link>}
              </div>
            );
          })}
        </div>
      </div>
      <p className="note" style={{ marginTop: 10 }}>Nhấp đúp vào một ngày để thêm lịch. Đồng bộ với Google/Microsoft Calendar có trong Quản trị › Tích hợp khi được kết nối.</p>
      {!acts.length && <Card><Empty title="Chưa có lịch" /></Card>}
      <ActivityDrawer open={!!add} onClose={() => setAdd(null)} initial={add ? { due: add, type: 'meeting', ownerId: d.currentUserId } : undefined} />
    </>
  );
}
export { usersWith };
