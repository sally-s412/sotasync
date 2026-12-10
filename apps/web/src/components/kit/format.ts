/** Display formatters (vi-VN). */
export const vnd = (n: number) => `${Math.round(n).toLocaleString('vi-VN')} ₫`;
export function short(n: number) {
  const a = Math.abs(n);
  if (a >= 1e9) return `${(n / 1e9).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tỷ`;
  if (a >= 1e6) return `${(n / 1e6).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} tr`;
  return n.toLocaleString('vi-VN');
}
export const dt = (iso?: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '—');
export const dtt = (iso?: string) => (iso ? `${dt(iso)} ${iso.length > 10 ? iso.slice(11, 16) : ''}`.trim() : '—');
export const pct = (n: number) => `${Math.round(n)}%`;
