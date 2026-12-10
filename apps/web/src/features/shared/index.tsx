/** Small helpers shared by feature screens. */
import type { ReactNode } from 'react';
import type { Db } from '../../data/seed';
import type { Permission } from '../../domain/types';
import { can, userName } from '../../services/core';
import { useDb } from '../../services/store';
import { PageHeader, Pill, type Tone } from '../../components/ui/primitives';
import { useI18n } from '../../i18n';

export const usersWith = (d: Db, p: Permission) => d.users.filter((u) => u.status === 'active' && can(d, p, u)).map((u) => ({ value: u.id, label: u.name }));
export const accountOptions = (d: Db) => d.accounts.map((a) => ({ value: a.id, label: a.name })).sort((a, b) => a.label.localeCompare(b.label, 'vi'));
export const opts = (rec: Record<string, { label: string } | string>) => Object.entries(rec).map(([value, v]) => ({ value, label: typeof v === 'string' ? v : v.label }));

export function Owner({ id }: { id?: string }) {
  const d = useDb();
  const u = d.users.find((x) => x.id === id);
  return <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}><span className="av sm blue">{u?.initials ?? '—'}</span>{userName(d, id)}</span>;
}
export function Status({ m, v }: { m: Record<string, { label: string; tone: Tone }>; v: string }) {
  const { t } = useI18n();
  const s = m[v];
  return s ? <Pill tone={s.tone}>{t(s.label)}</Pill> : null;
}
/** PageHeader with translated title/crumbs. */
export function Header(p: { crumbs: (string | { label: string; to: string })[]; title: string; status?: ReactNode; sub?: ReactNode; actions?: ReactNode; tabs?: ReactNode }) {
  const { t } = useI18n();
  return <PageHeader {...p} title={t(p.title)} crumbs={p.crumbs.map((c) => (typeof c === 'string' ? t(c) : { ...c, label: t(c.label) }))} sub={typeof p.sub === 'string' ? t(p.sub) : p.sub} />;
}
