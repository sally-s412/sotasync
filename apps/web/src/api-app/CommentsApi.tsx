/**
 * Comments on a record with @mentions. Typing "@" suggests colleagues; a mentioned colleague is told in the bell and
 * by email (item + link only). Anyone who can see the record can read and add comments; authors can withdraw theirs.
 */
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Btn, Card } from '../components/ui/primitives';
import { confirmDialog, toast } from '../components/kit/kit';
import { dtt } from '../components/kit/format';
import { invalidate, useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { request } from '../services/data/http/client';

export type CommentEntity = 'quotation' | 'customer' | 'opportunity' | 'ticket';
type Ref = { id: string; displayName: string };
type Comment = { id: string; body: string | null; deleted: boolean; author: Ref; mentions: Ref[]; createdAt: string; mine: boolean };
const enc = encodeURIComponent;

/** Splits a comment into text and highlighted @mentions of the people it actually mentions. */
function Body({ c }: { c: Comment }) {
  if (c.deleted || !c.body) return <em className="note">Bình luận đã được xoá.</em>;
  const names = c.mentions.map((m) => `@${m.displayName}`).filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
  if (!names.length) return <>{c.body}</>;
  const re = new RegExp(`(${names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'g');
  return <>{c.body.split(re).map((part, i) => (names.includes(part) ? <b key={i} className="cm-at">{part}</b> : part))}</>;
}

export function CommentsCard({ entityType, entityId }: { entityType: CommentEntity; entityId: string }) {
  const k = `comments:${entityType}:${entityId}`;
  const list = useQuery(k, () => request<{ items: Comment[] }>('/comments', { query: { entityType, entityId } }));
  const ppl = useQuery('comments:people', () => request<{ items: Ref[] }>('/comments/people'));
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<Ref[]>([]);
  const [at, setAt] = useState<{ start: number; q: string } | null>(null);
  const [hi, setHi] = useState(0);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  const matches = useMemo(() => {
    if (!at) return [];
    const q = at.q.toLowerCase().normalize('NFC');
    return (ppl.data?.items ?? []).filter((p) => p.displayName.toLowerCase().normalize('NFC').includes(q)).slice(0, 6);
  }, [at, ppl.data]);

  const onChange = (v: string, caret: number) => {
    setText(v);
    const before = v.slice(0, caret);
    const m = /(^|\s)@([^\s@]{0,30}(?: [^\s@]{0,30}){0,3})$/.exec(before);
    if (m) { setAt({ start: caret - m[2].length - 1, q: m[2] }); setHi(0); } else setAt(null);
  };
  const choose = (p: Ref) => {
    if (!at) return;
    const caret = at.start + 1 + at.q.length;
    const v = `${text.slice(0, at.start)}@${p.displayName} ${text.slice(caret)}`;
    setText(v); setAt(null);
    setPicked((cur) => (cur.some((x) => x.id === p.id) ? cur : [...cur, p]));
    requestAnimationFrame(() => { const pos = at.start + p.displayName.length + 2; box.current?.focus(); box.current?.setSelectionRange(pos, pos); });
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (at && matches.length) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % matches.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h - 1 + matches.length) % matches.length); return; }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); choose(matches[hi]); return; }
      if (e.key === 'Escape') { e.preventDefault(); setAt(null); return; }
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send(); }
  };
  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    const mentions = picked.filter((p) => body.includes(`@${p.displayName}`)).map((p) => p.id);
    setBusy(true);
    try {
      await request('/comments', { method: 'POST', body: { entityType, entityId, body, mentions } });
      setText(''); setPicked([]); invalidate(k);
      if (mentions.length) toast(`Đã gửi và báo cho ${mentions.length} người được nhắc`);
    } catch (e) { toast(e instanceof ApiError ? e.message : 'Không gửi được bình luận. Vui lòng thử lại.', 'danger'); }
    finally { setBusy(false); }
  };
  const remove = async (c: Comment) => {
    if (!(await confirmDialog({ title: 'Xoá bình luận?', body: 'Mọi người sẽ thấy "Bình luận đã được xoá".', confirm: 'Xoá', danger: true }))) return;
    try { await request(`/comments/${enc(c.id)}`, { method: 'DELETE' }); invalidate(k); } catch (e) { toast(e instanceof ApiError ? e.message : 'Không xoá được.', 'danger'); }
  };

  const items = list.data?.items ?? [];
  return (
    <Card title={`Bình luận${items.length ? ` (${items.filter((c) => !c.deleted).length})` : ''}`}>
      <div className="cm">
        {list.loading && !items.length ? <p className="note">Đang tải…</p> : !items.length ? <p className="note">Chưa có bình luận. Gõ @ để nhắc đồng nghiệp.</p> : (
          <ol className="cm-list" data-state="comments">
            {items.map((c) => (
              <li key={c.id} className={c.deleted ? 'muted' : ''}>
                <div className="cm-head"><b>{c.author.displayName || 'Thành viên'}</b><span>{dtt(c.createdAt)}</span>
                  {c.mine && !c.deleted && <button className="link" onClick={() => remove(c)}>Xoá</button>}</div>
                <p className="cm-body"><Body c={c} /></p>
              </li>
            ))}
          </ol>
        )}
        <div className="cm-new">
          <label className="sr-only" htmlFor={`cm-${entityId}`}>Viết bình luận</label>
          <textarea id={`cm-${entityId}`} ref={box} rows={3} value={text} maxLength={4000} placeholder="Viết bình luận… Gõ @ để nhắc đồng nghiệp"
            onChange={(e) => onChange(e.target.value, e.target.selectionStart ?? e.target.value.length)} onKeyDown={onKey} onBlur={() => setTimeout(() => setAt(null), 150)}
            aria-autocomplete="list" aria-expanded={!!(at && matches.length)} aria-controls={`cm-pick-${entityId}`} />
          {at && matches.length > 0 && (
            <ul className="cm-pick" id={`cm-pick-${entityId}`} role="listbox" aria-label="Chọn người để nhắc">
              {matches.map((p, i) => <li key={p.id} role="option" aria-selected={i === hi} className={i === hi ? 'on' : ''} onMouseDown={(e) => { e.preventDefault(); choose(p); }}>{p.displayName}</li>)}
            </ul>
          )}
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <small className="note">Ctrl + Enter để gửi</small>
            <Btn kind="primary" disabled={!text.trim() || busy} onClick={() => void send()}>Gửi bình luận</Btn>
          </div>
        </div>
      </div>
    </Card>
  );
}
