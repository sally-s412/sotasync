/**
 * Data mode is fixed at build time (ADR-005). `mock` = Demo (browser storage, no network).
 * `api` = Staging/Production (real backend). `api-mock` = Production UI on mock adapters (dev/QA only). There is no runtime fallback from api to mock.
 */
export type DataMode = 'mock' | 'api' | 'api-mock';
const raw = import.meta.env.VITE_DATA_MODE as string | undefined;
export const DATA_MODE: DataMode = raw === 'api' || raw === 'api-mock' ? raw : 'mock';
/**
 * `api-mock` renders the Production route tree (api-app) on in-memory adapters, for UI development and QA
 * before an endpoint exists. It is a build of its own and is refused for Vercel Production (vite.config.ts).
 */
export const USES_API_APP = DATA_MODE !== 'mock';
/** Base path of the API. Same-site in every environment (`/api/v1` proxied in dev, custom domain in Staging/Production). */
export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api/v1';
