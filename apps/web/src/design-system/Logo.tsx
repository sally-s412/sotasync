/**
 * Canonical SotaSync brand — mirrors Figma component set "SotaSync / Brand" (node 400:22390).
 * PROVISIONAL: Orbit concept, pending PO approval (Orbit vs Node Path). Every placement uses this.
 */
import logoLight from './brand/sotasync-logo-light.svg';
import logoDark from './brand/sotasync-logo-dark.svg';
import symbolLight from './brand/sotasync-symbol-light.svg';
import symbolDark from './brand/sotasync-symbol-dark.svg';
import appLight from './brand/sotasync-app-icon-light.svg';
import appDark from './brand/sotasync-app-icon-dark.svg';

type Variant = 'horizontal' | 'compact' | 'symbol' | 'app-icon';
type Tone = 'light' | 'dark';

const src: Record<Variant, Record<Tone, string>> = {
  horizontal: { light: logoLight, dark: logoDark },
  compact: { light: logoLight, dark: logoDark },
  symbol: { light: symbolLight, dark: symbolDark },
  'app-icon': { light: appLight, dark: appDark },
};
const size: Record<Variant, [number, number]> = {
  horizontal: [144, 36],
  compact: [128, 32],
  symbol: [28, 28],
  'app-icon': [40, 40],
};

/** tone = the logo variant: "light" for light surfaces, "dark" for navy/dark surfaces. */
export function Logo({ variant = 'horizontal', tone = 'light', className }: { variant?: Variant; tone?: Tone; className?: string }) {
  const [w, h] = size[variant];
  return <img src={src[variant][tone]} width={w} height={h} alt="SotaSync" className={className} />;
}
