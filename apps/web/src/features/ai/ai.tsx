import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Message } from '../../domain/types';
import { MESSAGE_STATUS } from '../../domain/labels';
import { useDb } from '../../services/store';
import { canSeeRef, can, refLink, userName } from '../../services/core';
import { SuppressionCard } from '../platform/p2';
import { TEMPLATES, answer, cancelMessage, confirmSend, createDraft, editDraft, emailIntegrationConnected, evaluateRules, markReviewed, recipientChecks, resolveSuggestion, retryMessage, saveAiSettings, toggleAutomation, verifyRecipient, type Template } from '../../services/ai';
import { Btn, Card, Field, Pill } from '../../components/ui/primitives';
import { DL, DataTable, History, Kpi, NotFoundCard, RefLink, confirmDialog, run, toast, useLoading } from '../../components/kit/kit';
import { dtt } from '../../components/kit/format';
import { Header, Owner, Status, opts } from '../shared';
import { Icon } from '../../design-system/Icon';

const SG_KIND = { follow_up: 'Theo dõi', reminder: 'Nhắc việc', risk: 'Rủi ro', summary: 'Tóm tắt', assignment: 'Phân công' };

/* ------------------------------------------------ Assistant workspace */
export function AssistantPage() {
  const d = useDb();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [log, setLog] = useState<{ q: string; a: ReturnType<typeof answer> }[]>([]);
  const sugs = d.suggestions.filter((s) => s.status === 'open' && canSeeRef(d, s.related?.type));
  const ask = (text: string) => { if (text.trim()) { setLog((l) => [...l, { q: text, a: answer(d, text) }]); setQ(''); } };
  const drafts = d.messages.filter((m) => ['draft', 'reviewed', 'verified'].includes(m.status));
  return (
    <>
      <Header crumbs={['AI & Tự động hóa']} title="Trợ lý SotaSync" sub="Hỏi đáp trên dữ liệu của bạn, gợi ý việc cần làm và soạn email để bạn duyệt."
        actions={<><Btn icon="layers" onClick={() => { const n = run(() => evaluateRules()); if (n !== undefined) toast(n ? `Có ${n} gợi ý mới` : 'Không có gợi ý mới', 'info'); }}>Quét gợi ý</Btn><Btn kind="primary" icon="mail" onClick={() => nav('/app/ai/compose')}>Soạn email</Btn></>} />
      <div className="kpis">
        <Kpi label="Gợi ý đang mở" value={sugs.length} />
        <Kpi label="Email chờ duyệt / xác minh" value={drafts.length} to="/app/ai/review" />
        <Kpi label="Trong hàng đợi gửi" value={d.messages.filter((m) => m.status === 'queued').length} to="/app/ai/outbox?status=queued" />
        <Kpi label="Quy tắc đang bật" value={d.automations.filter((a) => a.enabled).length} sub={`/${d.automations.length}`} to="/app/ai/automations" />
      </div>
      <div className="dgrid">
        <div className="stack">
          <Card title="Hỏi SotaSync">
            <div className="ask-log" style={{ minHeight: 120, maxHeight: 360 }}>
              {log.map((l, i) => (
                <div key={i} className="ask-turn"><p className="ask-q">{l.q}</p>
                  {l.a ? <div className="ask-a"><p>{l.a.text}</p><div className="row" style={{ gap: 10 }}>{l.a.links.map((k) => <Link key={k.to} className="rl" to={k.to}>{k.label} →</Link>)}</div></div> : <p className="ask-a">Mình chưa trả lời được câu hỏi này. Hãy hỏi về công nợ, pipeline, việc chờ duyệt, ticket, tuyển sinh hoặc nhân sự.</p>}
                </div>
              ))}
              {!log.length && <p className="note">Ví dụ: “Công nợ quá hạn bao nhiêu?”, “Pipeline hiện tại thế nào?”</p>}
            </div>
            <div className="chipset" style={{ margin: '10px 0' }}>{['Công nợ quá hạn bao nhiêu?', 'Pipeline hiện tại thế nào?', 'Có gì đang chờ duyệt?', 'Ticket nào quá SLA?', 'Tình hình tuyển sinh?'].map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>
            <form className="ask-form" onSubmit={(e) => { e.preventDefault(); ask(q); }}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Đặt câu hỏi…" aria-label="Câu hỏi" /><button className="btn primary">Hỏi</button></form>
          </Card>
          <Card title="Gợi ý" pad={false}>
            <table className="tbl"><thead><tr><th>Gợi ý</th><th>Loại</th><th>Độ tin cậy</th><th /></tr></thead><tbody>
              {sugs.map((s) => { const r = s.related ? refLink(d, s.related.type, s.related.id) : null; return (
                <tr key={s.id}><td>{r ? <Link className="id" to={r.to}>{s.title}</Link> : <b>{s.title}</b>}<small>{s.detail}</small><small>Căn cứ: {s.source}</small></td><td>{SG_KIND[s.kind]}</td><td><Pill tone={s.confidence === 'high' ? 'success' : s.confidence === 'medium' ? 'info' : 'neutral'}>{{ high: 'Cao', medium: 'Trung bình', low: 'Thấp' }[s.confidence]}</Pill></td>
                  <td className="actions"><button className="link" onClick={() => { run(() => resolveSuggestion(s.id, 'accepted')); if (r) nav(r.to); }}>Xử lý</button>{' '}<button className="link" onClick={() => run(() => resolveSuggestion(s.id, 'dismissed'), 'Đã bỏ qua')}>Bỏ qua</button></td></tr>); })}
            </tbody></table>
            {!sugs.length && <p className="note" style={{ padding: 20 }}>Không có gợi ý đang mở. Nhấn “Quét gợi ý” để đánh giá lại các quy tắc.</p>}
          </Card>
        </div>
        <div className="stack">
          <Card title="Nguyên tắc an toàn">
            <ol className="hist" style={{ listStyle: 'decimal', paddingLeft: 18 }}>
              <li>Trợ lý soạn nháp từ mẫu và dữ liệu hồ sơ — không tự gửi.</li>
              <li>Người dùng xem lại và duyệt nội dung.</li>
              <li>Hệ thống xác minh người nhận khớp hồ sơ.</li>
              <li>Người dùng xác nhận gửi.</li>
              <li>Mọi bước được ghi vào nhật ký kiểm toán.</li>
            </ol>
          </Card>
          <Card title="Trạng thái gửi email">
            {emailIntegrationConnected(d) ? <Pill tone="success">Máy chủ email đã kết nối</Pill> : <><Pill tone="warning">Chưa kết nối máy chủ email</Pill><p className="note" style={{ marginTop: 8 }}>Email đã xác nhận sẽ nằm trong hàng đợi cho đến khi quản trị viên kết nối máy chủ email trong <Link className="rl" to="/app/admin/integrations">Tích hợp</Link>.</p></>}
          </Card>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------ Compose (draft → review → verify → confirm) */
export function ComposePage() {
  const { id } = useParams();
  const d = useDb();
  const nav = useNavigate();
  const m = id ? d.messages.find((x) => x.id === id) : undefined;
  const [tpl, setTpl] = useState<Template>('quote_send');
  const [ref, setRef] = useState('');
  const [draft, setDraft] = useState<Message | null>(m ?? null);
  useEffect(() => { setDraft(m ? structuredClone(m) : null); }, [m]);
  if (id && !m) return <NotFoundCard what="email" back="/app/ai/outbox" />;
  if (!m) {
    const mod = TEMPLATES[tpl].module;
    const refOpts = tpl === 'quote_send' ? d.quotes.filter((q) => ['approved', 'sent'].includes(q.status)).map((q) => ({ value: `quote:${q.id}`, label: `${q.id} · ${refLink(d, 'account', q.accountId).label}` }))
      : tpl === 'payment_reminder' ? d.invoices.filter((i) => d.payments.filter((p) => p.invoiceId === i.id).reduce((a, p) => a + p.amount, 0) < i.amount).map((i) => ({ value: `invoice:${i.id}`, label: `${i.id} · ${refLink(d, 'account', i.accountId).label}` }))
      : tpl === 'follow_up' ? [...d.opportunities.filter((o) => !['won', 'lost'].includes(o.stage)).map((o) => ({ value: `opportunity:${o.id}`, label: refLink(d, 'opportunity', o.id).label })), ...d.leads.filter((l) => ['new', 'contacted', 'qualified'].includes(l.status)).map((l) => ({ value: `lead:${l.id}`, label: `Lead · ${l.contactName} · ${l.company}` }))]
      : tpl === 'docs_reminder' ? d.applications.filter((a) => a.docs.some((x) => x.required && !x.received)).map((a) => ({ value: `application:${a.id}`, label: refLink(d, 'inquiry', a.inquiryId).label + ` · ${a.id}` }))
      : d.inquiries.filter((q) => q.stage !== 'closed').map((q) => ({ value: `inquiry:${q.id}`, label: refLink(d, 'inquiry', q.id).label }));
    return (
      <>
        <Header crumbs={['AI & Tự động hóa']} title="Soạn email" sub="Chọn mẫu và hồ sơ liên quan. Trợ lý soạn bản nháp để bạn xem lại trước khi gửi." />
        <Card>
          <div className="form-grid">
            <Field label="Mẫu email" htmlFor="c-t"><select id="c-t" value={tpl} onChange={(e) => { setTpl(e.target.value as Template); setRef(''); }}>{Object.entries(TEMPLATES).filter(([, v]) => (v.module === 'edu' ? can(d, 'edu.view') : can(d, 'crm.view'))).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></Field>
            <Field label="Hồ sơ liên quan" htmlFor="c-r" hint={mod === 'edu' ? 'Thí sinh / hồ sơ đăng ký' : 'Báo giá, hoá đơn, cơ hội hoặc lead'}><select id="c-r" value={ref} onChange={(e) => setRef(e.target.value)}><option value="">— Chọn —</option>{refOpts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>
          </div>
          <div className="row" style={{ marginTop: 16 }}><Btn kind="primary" icon="sparkles" disabled={!ref} onClick={() => { const [type, rid] = ref.split(':'); const x = run(() => createDraft(tpl, { type: type as Message['related']['type'], id: rid })); if (x) nav(`/app/ai/compose/${x.id}`, { replace: true }); }}>Tạo bản nháp</Btn>{!refOpts.length && <span className="note">Không có hồ sơ phù hợp với mẫu này.</span>}</div>
        </Card>
      </>
    );
  }
  const editable = ['draft', 'reviewed', 'verified', 'failed'].includes(m.status) && m.status !== 'failed';
  const dirty = draft && (JSON.stringify(draft.body) !== JSON.stringify(m.body) || draft.subject !== m.subject || draft.to.email !== m.to.email || draft.to.name !== m.to.name);
  const checks = m.checks.length ? m.checks : recipientChecks(d, m);
  const stepIdx = { draft: 0, reviewed: 1, verified: 2, queued: 3, failed: 3, cancelled: 3 }[m.status];
  const saveEdits = () => draft && run(() => editDraft(m.id, { to: draft.to, subject: draft.subject, body: draft.body }), 'Đã lưu chỉnh sửa. Cần duyệt lại nội dung.');
  return (
    <>
      <Header crumbs={['AI & Tự động hóa', { label: 'Hàng đợi duyệt', to: '/app/ai/review' }]} title={m.subject} status={<Status m={MESSAGE_STATUS} v={m.status} />}
        sub={<>{TEMPLATES[m.template as Template]?.label} · <RefLink type={m.related.type} id={m.related.id} /> · {m.id}</>}
        actions={<>
          {['draft', 'reviewed', 'verified', 'queued'].includes(m.status) && <Btn kind="danger" onClick={async () => { if (await confirmDialog({ title: 'Huỷ email này?', confirm: 'Huỷ email', danger: true })) run(() => cancelMessage(m.id), 'Đã huỷ email'); }}>Huỷ email</Btn>}
          {m.status === 'failed' && <Btn kind="primary" onClick={() => run(() => retryMessage(m.id), 'Đã mở lại bản nháp để kiểm tra')}>Kiểm tra và gửi lại</Btn>}
        </>} />
      <ol className="flow">{['Bản nháp', 'Duyệt nội dung', 'Xác minh người nhận', 'Xác nhận gửi'].map((s, i) => <li key={s} className={i < stepIdx || m.status === 'queued' ? 'done' : i === stepIdx ? 'cur' : ''}><b>{i + 1}. {s}</b></li>)}</ol>
      {m.status === 'queued' && <div className="banner"><span className="ic">✉</span><div><b>Đã đưa vào hàng đợi gửi</b>{emailIntegrationConnected(d) ? 'Email sẽ được máy chủ email gửi theo thứ tự hàng đợi.' : 'Máy chủ email chưa được kết nối nên email chưa được gửi đi. Email sẽ được gửi khi quản trị viên kết nối máy chủ email.'}</div></div>}
      {m.status === 'failed' && <div className="banner danger"><span className="ic">!</span><div><b>Gửi không thành công</b>Máy chủ thư từ chối địa chỉ người nhận. Kiểm tra lại email người nhận rồi gửi lại.</div></div>}
      <div className="dgrid">
        <Card title="Nội dung" extra={m.aiGenerated && <Pill tone="ai" dot={false}>Trợ lý soạn · {m.editedParagraphs.length} đoạn đã sửa</Pill>}>
          {draft && (
            <div className="stack" style={{ gap: 12 }}>
              <div className="form-grid">
                <Field label="Người nhận" htmlFor="m-n"><input id="m-n" value={draft.to.name} disabled={!editable} onChange={(e) => setDraft({ ...draft, to: { ...draft.to, name: e.target.value } })} /></Field>
                <Field label="Email" htmlFor="m-e"><input id="m-e" type="email" value={draft.to.email} disabled={!editable} onChange={(e) => setDraft({ ...draft, to: { ...draft.to, email: e.target.value } })} /></Field>
                <div className="full"><Field label="Tiêu đề" htmlFor="m-s"><input id="m-s" value={draft.subject} disabled={!editable} onChange={(e) => setDraft({ ...draft, subject: e.target.value })} /></Field></div>
              </div>
              {draft.body.map((p, i) => (
                <div key={i} className={`para ${m.editedParagraphs.includes(i) ? 'edited' : ''}`}>
                  <textarea className="input" aria-label={`Đoạn ${i + 1}`} style={{ height: 'auto', minHeight: 44, padding: 10, lineHeight: 1.5, whiteSpace: 'pre-wrap' }} rows={Math.max(2, p.split('\n').length + 1)} value={p} disabled={!editable} onChange={(e) => setDraft({ ...draft, body: draft.body.map((x, j) => (j === i ? e.target.value : x)) })} />
                </div>
              ))}
              {editable && dirty && <div className="row"><Btn kind="primary" onClick={saveEdits}>Lưu chỉnh sửa</Btn><Btn onClick={() => setDraft(structuredClone(m))}>Hoàn tác</Btn></div>}
            </div>
          )}
        </Card>
        <div className="stack">
          <Card title="Kiểm tra trước khi gửi">
            <ul className="checks">{checks.map((c) => <li key={c.id} className={m.checks.length ? (c.pass ? 'ok' : 'bad') : ''}><Icon name={m.checks.length ? (c.pass ? 'check' : 'x') : 'clock'} size={14} /><span><b>{c.label}</b><small>{c.detail}</small></span></li>)}</ul>
            {!m.checks.length && <p className="note">Kết quả chính thức được ghi lại khi bạn bấm “Xác minh người nhận”.</p>}
            <div className="stack" style={{ gap: 8, marginTop: 14 }}>
              {m.status === 'draft' && <Btn kind="primary" disabled={!!dirty} onClick={() => run(() => markReviewed(m.id), 'Đã duyệt nội dung')}>Duyệt nội dung</Btn>}
              {m.status === 'reviewed' && <Btn kind="primary" onClick={() => { const ok = run(() => verifyRecipient(m.id)); if (ok === true) toast('Người nhận đã được xác minh'); else if (ok === false) toast('Xác minh chưa đạt. Kiểm tra các mục được đánh dấu.', 'danger'); }}>Xác minh người nhận</Btn>}
              {m.status === 'verified' && can(d, 'ai.send') && <Btn kind="primary" icon="send-arrow" onClick={async () => { if (await confirmDialog({ title: 'Xác nhận gửi email?', body: <>Gửi tới <b>{m.to.email}</b>. Bạn chịu trách nhiệm về nội dung đã duyệt.</>, confirm: 'Xác nhận gửi' })) { const r = run(() => confirmSend(m.id)); if (r) toast(r.connected ? 'Đã đưa vào hàng đợi gửi' : 'Đã đưa vào hàng đợi. Email sẽ được gửi khi máy chủ email được kết nối.', 'info'); } }}>Xác nhận gửi</Btn>}
              {m.status === 'verified' && !can(d, 'ai.send') && <p className="note">Vai trò của bạn không có quyền gửi email.</p>}
              {dirty && <p className="note">Lưu chỉnh sửa trước khi duyệt.</p>}
            </div>
          </Card>
          <Card title="Chi tiết"><DL items={[['Soạn bởi', `${userName(d, m.createdBy)} · ${dtt(m.createdAt)}`], ['Duyệt nội dung', m.reviewedBy ? userName(d, m.reviewedBy) : '—'], ['Xác minh', m.verifiedBy ? userName(d, m.verifiedBy) : '—'], ['Vào hàng đợi', m.queuedAt ? dtt(m.queuedAt) : '—']]} /></Card>
          <Card title="Lịch sử"><History type="message" id={m.id} /></Card>
        </div>
      </div>
    </>
  );
}

/* ------------------------------------------------ Queues */
function MessageTable({ rows, title, sub, empty }: { rows: Message[]; title: string; sub: string; empty: string }) {
  const d = useDb();
  const loading = useLoading();
  return (
    <>
      <Header crumbs={['AI & Tự động hóa']} title={title} sub={sub} actions={<Link className="btn primary" to="/app/ai/compose">Soạn email</Link>} />
      <DataTable rows={rows} loading={loading} rowTo={(m) => `/app/ai/compose/${m.id}`} initialSort={{ key: 'created', dir: 'desc' }} search={(m) => `${m.id} ${m.subject} ${m.to.email} ${m.to.name}`}
        filters={[{ key: 'status', label: 'Trạng thái', options: opts(MESSAGE_STATUS), test: (m, v) => m.status === v }, { key: 'mine', label: 'Phạm vi', options: [{ value: '1', label: 'Của tôi' }], test: (m) => m.createdBy === d.currentUserId }]}
        cols={[
          { key: 'subject', label: 'Email', sort: (m) => m.subject, render: (m) => <><Link className="id" to={`/app/ai/compose/${m.id}`}>{m.subject}</Link><small>{m.id} · {TEMPLATES[m.template as Template]?.label}</small></> },
          { key: 'to', label: 'Người nhận', sort: (m) => m.to.email, render: (m) => <>{m.to.name}<small>{m.to.email || '—'}</small></> },
          { key: 'rel', label: 'Hồ sơ', render: (m) => <RefLink type={m.related.type} id={m.related.id} /> },
          { key: 'status', label: 'Trạng thái', sort: (m) => m.status, render: (m) => <Status m={MESSAGE_STATUS} v={m.status} /> },
          { key: 'by', label: 'Người soạn', render: (m) => <Owner id={m.createdBy} /> },
          { key: 'created', label: 'Tạo lúc', sort: (m) => m.createdAt, render: (m) => dtt(m.createdAt) },
        ]} empty={{ title: empty }} />
    </>
  );
}
export const ReviewQueue = () => { const d = useDb(); return <MessageTable rows={d.messages.filter((m) => ['draft', 'reviewed', 'verified'].includes(m.status))} title="Hàng đợi duyệt" sub="Bản nháp cần duyệt nội dung, xác minh người nhận và xác nhận gửi." empty="Không có email chờ duyệt" />; };
export const Outbox = () => { const d = useDb(); return <MessageTable rows={d.messages.filter((m) => ['queued', 'failed', 'cancelled'].includes(m.status))} title="Hàng đợi gửi" sub={emailIntegrationConnected(d) ? 'Email đã xác nhận gửi và kết quả gửi.' : 'Email đã xác nhận gửi. Máy chủ email chưa kết nối nên email trong hàng đợi chưa được gửi đi.'} empty="Hàng đợi trống" />; };

/* ------------------------------------------------ Automations, history, settings */
export function AutomationsPage() {
  const d = useDb();
  const editable = can(d, 'ai.settings');
  const MOD = { crm: 'CRM', erp: 'ERP Lite', edu: 'Tuyển sinh', hrm: 'HRM Lite' };
  return (
    <>
      <Header crumbs={['AI & Tự động hóa']} title="Quy tắc tự động" sub="Quy tắc tạo gợi ý và bản nháp. Mọi thao tác gửi ra ngoài đều chờ người duyệt."
        actions={<Btn kind="primary" icon="layers" onClick={() => { const n = run(() => evaluateRules()); if (n !== undefined) toast(n ? `Đã tạo ${n} gợi ý mới` : 'Không có gợi ý mới', 'info'); }}>Đánh giá ngay</Btn>} />
      <div className="banner"><span className="ic">i</span><div><b>Cách quy tắc chạy</b>Quy tắc được đánh giá khi bạn bấm “Đánh giá ngay”. Chạy theo lịch (ví dụ 08:00 hằng ngày) cần dịch vụ máy chủ và sẽ được bật khi tích hợp sẵn sàng.</div></div>
      <Card pad={false}>
        <table className="tbl"><thead><tr><th>Quy tắc</th><th>Phân hệ</th><th>Khi</th><th>Điều kiện</th><th>Hành động</th><th>Bật</th></tr></thead><tbody>
          {d.automations.map((a) => <tr key={a.id}><td><b>{a.name}</b>{a.requiresApproval && <small>Cần người duyệt</small>}</td><td>{MOD[a.module]}</td><td>{a.trigger}</td><td>{a.condition}</td><td>{a.action}</td>
            <td><label className="switch"><input type="checkbox" role="switch" checked={a.enabled} disabled={!editable} aria-label={`Bật ${a.name}`} onChange={() => run(() => toggleAutomation(a.id), a.enabled ? 'Đã tắt quy tắc' : 'Đã bật quy tắc')} /><span /></label></td></tr>)}
        </tbody></table>
      </Card>
    </>
  );
}

export function AiHistory() {
  const d = useDb();
  const loading = useLoading();
  const rows = d.audit.filter((e) => e.entity === 'message' || e.entity === 'ai' || e.actorId === 'ai');
  return (
    <>
      <Header crumbs={['AI & Tự động hóa']} title="Lịch sử AI" sub="Bản nháp, duyệt, xác minh, gửi và gợi ý — ai làm gì, khi nào." />
      <DataTable rows={rows} loading={loading} initialSort={{ key: 'at', dir: 'desc' }} search={(e) => `${e.action} ${e.refId} ${e.detail ?? ''}`} pageSize={20}
        filters={[{ key: 'actor', label: 'Thực hiện bởi', options: [{ value: 'ai', label: 'Trợ lý AI' }, { value: 'system', label: 'Hệ thống' }, { value: 'user', label: 'Người dùng' }], test: (e, v) => (v === 'user' ? !['ai', 'system'].includes(e.actorId) : e.actorId === v) }]}
        cols={[
          { key: 'at', label: 'Thời điểm', sort: (e) => e.at, render: (e) => dtt(e.at) },
          { key: 'actor', label: 'Thực hiện', render: (e) => (e.actorId === 'ai' ? <Pill tone="ai" dot={false}>Trợ lý AI</Pill> : userName(d, e.actorId)) },
          { key: 'action', label: 'Hành động', sort: (e) => e.action, render: (e) => <><b>{e.action}</b>{e.detail && <small>{e.detail}</small>}</> },
          { key: 'ref', label: 'Đối tượng', render: (e) => (e.entity === 'message' ? <Link className="rl" to={`/app/ai/compose/${e.refId}`}>{e.refId}</Link> : e.refId) },
        ]} />
    </>
  );
}

export function AiSettingsPage() {
  const d = useDb();
  const s = d.aiSettings;
  const [sig, setSig] = useState(s.signature);
  return (
    <>
      <Header crumbs={['AI & Tự động hóa']} title="Cài đặt AI" sub="Giọng văn, phạm vi dữ liệu và kiểm soát gửi." />
      <div className="cols-2">
        <Card title="Giọng văn & chữ ký">
          <div className="stack" style={{ gap: 12 }}>
            <Field label="Giọng văn" htmlFor="ai-tone"><select id="ai-tone" value={s.tone} onChange={(e) => run(() => saveAiSettings({ tone: e.target.value as 'formal' | 'friendly' }), 'Đã lưu')}><option value="formal">Trang trọng</option><option value="friendly">Thân thiện</option></select></Field>
            <Field label="Chữ ký" htmlFor="ai-sig"><textarea id="ai-sig" rows={3} value={sig} onChange={(e) => setSig(e.target.value)} /></Field>
            <div><Btn kind="primary" disabled={sig === s.signature} onClick={() => run(() => saveAiSettings({ signature: sig }), 'Đã lưu chữ ký')}>Lưu chữ ký</Btn></div>
          </div>
        </Card>
        <Card title="Kiểm soát">
          <div className="stack" style={{ gap: 12 }}>
            <label className="chkline row"><input type="checkbox" checked disabled /> <span><b>Luôn yêu cầu người duyệt trước khi gửi</b><br /><span className="note">Không thể tắt.</span></span></label>
            <label className="chkline row"><input type="checkbox" checked={s.allowedDomainsOnly} onChange={(e) => run(() => saveAiSettings({ allowedDomainsOnly: e.target.checked }), 'Đã lưu')} /> <span><b>Chỉ gửi tới tên miền đã lưu của khách hàng</b></span></label>
            <p className="side-label" style={{ padding: '8px 0 0' }}>PHẠM VI DỮ LIỆU TRỢ LÝ ĐƯỢC DÙNG</p>
            {(['crm', 'erp', 'hrm', 'edu'] as const).map((k) => <label key={k} className="chkline row"><input type="checkbox" checked={s.dataScopes[k]} onChange={(e) => run(() => saveAiSettings({ dataScopes: { ...s.dataScopes, [k]: e.target.checked } }), 'Đã lưu')} /> {{ crm: 'CRM', erp: 'ERP Lite', hrm: 'HRM Lite (thông tin nhân sự)', edu: 'Tuyển sinh' }[k]}</label>)}
          </div>
        </Card>
      </div>
      <SuppressionCard />
    </>
  );
}
