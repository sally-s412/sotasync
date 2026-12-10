/**
 * Icons are the exact SVGs exported from Figma (src/assets/icons). Their hard-coded
 * stroke/fill colours are replaced with currentColor so they follow tokens in Light/Dark.
 */
const raw = import.meta.glob('../assets/icons/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const icons: Record<string, string> = {};
for (const [path, svg] of Object.entries(raw)) {
  const name = path.split('/').pop()!.replace('.svg', '');
  icons[name] = svg
    .replace(/\s(width|height|preserveAspectRatio|overflow|style)="[^"]*"/g, (m, _a, off) => (off < svg.indexOf('>') ? '' : m))
    .replace(/(stroke|fill)="(?!none)[^"]*"/g, '$1="currentColor"')
    .replace(/\sid="[^"]*"/g, '');
}

export type IconName =
  | 'arrow-right' | 'building' | 'chart' | 'check' | 'chevron-down' | 'clock' | 'file' | 'globe' | 'graduation'
  | 'inbox' | 'layers' | 'lock' | 'mail' | 'send-arrow' | 'shield' | 'sparkles' | 'users' | 'x'
  | 'nav-home' | 'nav-dashboard' | 'nav-crm' | 'nav-erp' | 'nav-ops' | 'nav-hrm' | 'nav-office' | 'nav-ai' | 'nav-admin';

export function Icon({ name, size = 16, className, label }: { name: IconName; size?: number; className?: string; label?: string }) {
  return (
    <span
      className={`ic ${className ?? ''}`}
      style={{ width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      dangerouslySetInnerHTML={{ __html: icons[name] ?? '' }}
    />
  );
}
