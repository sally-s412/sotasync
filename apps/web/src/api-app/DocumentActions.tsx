/**
 * "Tải PDF" and "Gửi email" (with the PDF attached) for a quotation or an invoice. The PDF is rendered by the server;
 * the email goes through the outbox with the PDF snapshotted at send time.
 */
import { useState } from 'react';
import { Btn } from '../components/ui/primitives';
import { toast } from '../components/kit/kit';
import { sessionPort } from '../services/data';
import { useQuery } from '../services/data/hooks';
import { ApiError } from '../services/data/errors';
import { download } from '../services/data/http/client';
import { salesApi } from '../services/data/http/sales';
import { ComposeEmailDrawer } from './EmailApi';

export function DocumentActions({ kind, id, number, customerId, subject, body }: { kind: 'quotation' | 'invoice'; id: string; number: string; customerId: string; subject: string; body: string }) {
  const perms = useQuery('session:me', () => sessionPort.me()).data?.permissions ?? [];
  const [busy, setBusy] = useState(false);
  const [mail, setMail] = useState(false);
  const readable = perms.includes('customer:read') && perms.includes('email:send');
  const cust = useQuery(readable ? `sales:customer:${customerId}` : null, () => salesApi.customer(customerId));
  const base = kind === 'quotation' ? 'quotations' : 'invoices';
  const get = async () => {
    setBusy(true);
    try { await download(`/${base}/${encodeURIComponent(id)}/pdf`, `${number}.pdf`); }
    catch (e) { toast(e instanceof ApiError ? e.message : 'Không tải được PDF. Vui lòng thử lại.', 'danger'); }
    finally { setBusy(false); }
  };
  const contact = cust.data?.primaryContact;
  return (
    <>
      <Btn icon="file" onClick={() => void get()} disabled={busy}>{busy ? 'Đang tạo PDF…' : 'Tải PDF'}</Btn>
      {perms.includes('email:send') && <Btn icon="mail" onClick={() => setMail(true)}>Gửi email</Btn>}
      {mail && (!readable || cust.data || cust.error) && <ComposeEmailDrawer open onClose={() => setMail(false)} to={contact?.email ?? ''} toName={contact?.fullName ?? null} entity={{ type: kind, id }}
        subject={subject} body={`${contact?.fullName ? `Kính gửi ${contact.fullName},\n\n` : ''}${body}`} pdf={kind === 'quotation' ? `báo giá ${number}` : `đề nghị thanh toán ${number}`} />}
    </>
  );
}
