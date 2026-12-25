/**
 * Reusable page/section states for Production screens (gap matrix A9–A11). Every api-app screen uses these
 * instead of ad-hoc markup, so loading, empty, error, 403, 404, not-enabled, conflict and unknown-outcome
 * look and read the same everywhere. Text is VI-keyed and translated through the i18n dictionary.
 */
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Btn, Empty } from '../components/ui/primitives';
import { useI18n } from '../i18n';
import { ApiError } from '../services/data/errors';
import { Icon } from '../design-system/Icon';

export function LoadingState({ rows = 3, height = 52, label = 'Đang tải…' }: { rows?: number; height?: number; label?: string }) {
  const { t } = useI18n();
  return (
    <div className="card state-card" aria-busy="true" aria-live="polite" data-state="loading">
      <span className="sr-only">{t(label)}</span>
      <div className="stack" style={{ gap: 10 }}>{Array.from({ length: rows }, (_, i) => <div key={i} className="skel" style={{ height }} />)}</div>
    </div>
  );
}

export function EmptyState({ title, body, action, icon = 'inbox' }: { title: string; body?: string; action?: ReactNode; icon?: Parameters<typeof Empty>[0]['icon'] }) {
  return <div className="card state-card" data-state="empty"><Empty icon={icon} title={title} body={body} action={action} /></div>;
}

export function ForbiddenState({ back = '/app' }: { back?: string }) {
  const { t } = useI18n();
  return (
    <div className="card state-card" data-state="forbidden" role="alert">
      <Empty icon="lock" title="Bạn không có quyền truy cập trang này" body="Vai trò của bạn trong không gian làm việc này không bao gồm quyền xem nội dung này. Liên hệ quản trị viên nếu bạn cần quyền."
        action={<Link className="btn secondary" to={back}>{t('Về trang chính')}</Link>} />
      <p className="state-code">403</p>
    </div>
  );
}

export function NotFoundState({ title = 'Không tìm thấy trang', body = 'Đường dẫn không tồn tại, đã bị xoá, hoặc thuộc một không gian làm việc khác.', back = '/app', backLabel = 'Về trang chính' }: { title?: string; body?: string; back?: string; backLabel?: string }) {
  const { t } = useI18n();
  return (
    <div className="card state-card" data-state="not-found">
      <Empty icon="file" title={title} body={body} action={<Link className="btn secondary" to={back}>{t(backLabel)}</Link>} />
      <p className="state-code">404</p>
    </div>
  );
}

const MODULE_LABEL: Record<string, string> = { crm: 'CRM', sales: 'ERP Lite', care: 'Chăm sóc khách hàng', hrm: 'Nhân sự' };
export function NotEnabledState({ module, canManage }: { module: string; canManage: boolean }) {
  const { t } = useI18n();
  return (
    <div className="card state-card" data-state="not-enabled">
      <Empty icon="layers" title={`${t('Phân hệ chưa được bật')}: ${t(MODULE_LABEL[module] ?? module)}`}
        body={canManage ? 'Bật phân hệ trong Quản trị → Phân hệ để thành viên có thể sử dụng.' : 'Quản trị viên của không gian làm việc chưa bật phân hệ này.'}
        action={canManage ? <Link className="btn primary" to="/app/admin/modules">{t('Quản lý phân hệ')}</Link> : <Link className="btn secondary" to="/app">{t('Về trang chính')}</Link>} />
    </div>
  );
}

/** Maps any ApiError to the right state. 401 never reaches here: the client clears the session and the shell redirects. */
export function ErrorState({ error, retry, notFound }: { error: ApiError; retry?: () => void; notFound?: { title: string; body?: string; back: string; backLabel?: string } }) {
  const { t } = useI18n();
  if (error.kind === 'forbidden') return <ForbiddenState />;
  if (error.kind === 'not_found') return <NotFoundState {...notFound} />;
  const offline = error.kind === 'network' || error.kind === 'timeout';
  return (
    <div className="card state-card" data-state={offline ? 'offline' : 'error'} role="alert">
      <Empty icon="x" title={offline ? 'Không kết nối được máy chủ' : 'Không tải được dữ liệu'} body={error.message}
        action={retry && <Btn onClick={retry}>{t('Thử lại')}</Btn>} />
    </div>
  );
}

/** 409/412: someone else changed the record. Offers reload; never overwrites silently. */
export function ConflictBanner({ onReload, onDismiss }: { onReload: () => void; onDismiss?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="state-banner warning" role="alert" data-state="conflict">
      <Icon name="clock" size={18} />
      <div><b>{t('Bản ghi đã thay đổi')}</b><p>{t('Người khác vừa cập nhật bản ghi này. Tải lại để xem phiên bản mới nhất trước khi sửa tiếp. Thay đổi của bạn chưa được lưu.')}</p></div>
      <div className="row"><Btn kind="primary" onClick={onReload}>{t('Tải lại')}</Btn>{onDismiss && <Btn kind="ghost" onClick={onDismiss}>{t('Đóng')}</Btn>}</div>
    </div>
  );
}

/** A write whose result is unknown (network drop, timeout, 5xx). Retrying reuses the same request key. */
export function OutcomeUnknownNotice({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <div className="state-banner info" role="status" data-state="outcome-unknown">
      <Icon name="clock" size={18} />
      <div><b>{t('Chưa xác nhận được kết quả')}</b><p>{t('Yêu cầu có thể đã đến máy chủ. Thử lại sẽ không tạo bản ghi trùng.')}</p></div>
      <Btn onClick={onRetry}>{t('Thử lại')}</Btn>
    </div>
  );
}
