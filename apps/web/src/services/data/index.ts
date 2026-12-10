/**
 * Adapter selection happens once, from the build-time data mode. No fallback between adapters:
 * `api` uses HTTP only (a failing endpoint shows an error state, never mock data);
 * `api-mock` uses in-memory adapters only (UI development/QA build, refused for Vercel Production).
 */
import { DATA_MODE } from './mode';
import type { AccountPort, LeadsPort, SessionPort } from './ports';
import { httpLeads } from './http/leads';
import { httpSession } from './http/session';
import { httpAccount } from './http/account';
import { mockLeads } from './mock/leads';
import { mockAccount, mockSession } from './mock/platform';

const real = DATA_MODE === 'api';
export const leadsPort: LeadsPort = real ? httpLeads : mockLeads;
export const sessionPort: SessionPort = DATA_MODE === 'api-mock' ? mockSession : httpSession;
export const accountPort: AccountPort = DATA_MODE === 'api-mock' ? mockAccount : httpAccount;
