/**
 * Data mode is fixed at build time (ADR-005). `mock` = Demo (browser storage, no network).
 * `api` = Staging/Production (real backend). There is no runtime fallback from api to mock.
 */
export type DataMode = 'mock' | 'api';
export const DATA_MODE: DataMode = import.meta.env.VITE_DATA_MODE === 'api' ? 'api' : 'mock';
/** Base path of the API. Same-site in every environment (`/api/v1` proxied in dev, custom domain in Staging/Production). */
export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api/v1';
