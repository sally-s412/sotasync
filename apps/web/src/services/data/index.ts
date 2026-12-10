/** Adapter selection happens once, from the build-time data mode. No fallback between adapters. */
import { DATA_MODE } from './mode';
import type { LeadsPort } from './ports';
import { httpLeads } from './http/leads';
import { mockLeads } from './mock/leads';
export const leadsPort: LeadsPort = DATA_MODE === 'api' ? httpLeads : mockLeads;
export { httpSession as sessionPort } from './http/session';
