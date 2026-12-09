/** PoC UI kit — maps to Figma KK/Direction components (Nav Item, Button, Pill, Card, Drawer, Dialog). */
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../../design-system/Icon';

export function PageHeader({ crumbs, title, status, sub, actions, tabs }: {
  crumbs: (string | { label: string; to: string })[];
  title: string;
  status?: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
}) {
  return (
    <header className="ph">
      <div className="ph-row">
        <div className="ph-left">
          <nav className="ph-crumbs" aria-label="Breadcrumb">
            {crumbs.map((c, i) => (
              <span key={i}>
                {i > 0 && <i aria-hidden> / </i>}
                {typeof c === 'string' ? c : <Link to={c.to}>{c.label}</Link>}
              </span>
            ))}
          </nav>
          <div className="ph-titlerow">
            <h1 className="ph-title">{title}</h1>
            {status}
          </div>
          {sub && <p className="ph-sub">{sub}</p>}
        </div>
        {actions && <div className="ph-actions">{actions}</div>}
      </div>
      {tabs}
    </header>
  );
}

export function Tabs({ items, active, onChange }: { items: { id: string; label: string; disabled?: boolean }[]; active: string; onChange?: (id: string) => void }) {
  return (
    <div className="tabs" role="tablist">
      {items.map((t) => (
        <button key={t.id} role="tab" aria-selected={t.id === active} className={t.id === active ? 'on' : ''} disabled={t.disabled} onClick={() => onChange?.(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export type Tone = 'info' | 'success' | 'warning' | 'danger' | 'neutral' | 'ai';
export function Pill({ tone = 'neutral', children, dot = true }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
  return <span className={`pill ${tone}`}>{dot && <i />}{children}</span>;
}

/** Demo truth-labels required by the brief: Preview / Demo Fixture / Unverified / Mô phỏng. */

export function Btn({ kind = 'secondary', icon, children, ...rest }: { kind?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: IconName; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...rest} className={`btn ${kind} ${rest.className ?? ''}`}>
      {icon && <Icon name={icon} size={16} />}
      {children}
    </button>
  );
}

export function Card({ title, extra, children, className = '', pad = true }: { title?: ReactNode; extra?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`card ${pad ? '' : 'nopad'} ${className}`}>
      {(title || extra) && (
        <div className="card-head">
          {title && <h2 className="card-title">{title}</h2>}
          {extra}
        </div>
      )}
      {children}
    </section>
  );
}

function useFocusTrap(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const focusables = () => Array.from(el?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select, textarea, a[href]') ?? []);
    (el?.querySelector<HTMLElement>('[data-autofocus]') ?? focusables()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'Tab') {
        const f = focusables();
        if (!f.length) return;
        if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      prev?.focus();
    };
  }, [open, onClose]);
  return ref;
}

export function Drawer({ open, title, sub, onClose, children, footer }: { open: boolean; title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useFocusTrap(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="app-root overlay">
      <div className="scrim" onClick={onClose} />
      <div ref={ref} className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
        <div className="drawer-head">
          <div>
            <h2 id="drawer-title">{title}</h2>
            {sub && <p>{sub}</p>}
          </div>
          <button className="link" onClick={onClose}>Đóng</button>
        </div>
        <div className="drawer-body">{children}</div>
        {footer && <div className="drawer-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Modal({ open, title, onClose, children, footer, width = 512 }: { open: boolean; title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useFocusTrap(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="app-root overlay center">
      <div className="scrim" onClick={onClose} />
      <div ref={ref} className="modal" style={{ width }} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 id="modal-title">{title}</h2>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Toast({ msg, onDone, tone = 'success' }: { msg: string | null; onDone: () => void; tone?: 'success' | 'info' | 'danger' }) {
  useEffect(() => {
    if (!msg) return;
    const id = window.setTimeout(onDone, 3600);
    return () => window.clearTimeout(id);
  }, [msg, onDone]);
  if (!msg) return null;
  return createPortal(
    <div className={`app-root toast ${tone}`} role="status" aria-live="polite">
      <Icon name={tone === 'danger' ? 'x' : 'check'} size={16} />
      {msg}
    </div>,
    document.body,
  );
}

export function Empty({ icon = 'inbox', title, body, action }: { icon?: IconName; title: string; body?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-ic"><Icon name={icon} size={22} /></span>
      <p className="empty-t">{title}</p>
      {body && <p className="empty-b">{body}</p>}
      {action}
    </div>
  );
}

export function Avatar({ initials, tone = 'blue' }: { initials: string; tone?: 'blue' | 'teal' | 'violet' }) {
  return <span className={`av ${tone}`}>{initials}</span>;
}

export function Field({ label, children, hint, error, htmlFor }: { label: string; children: ReactNode; hint?: ReactNode; error?: string; htmlFor?: string }) {
  return (
    <div className={`field ${error ? 'err' : ''}`}>
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <p className="field-err" role="alert">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
    </div>
  );
}
