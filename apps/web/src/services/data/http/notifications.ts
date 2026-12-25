/** Notification bell (real API only): work waiting on the member, and changes others made to their records. */
import { request } from './client';

export interface NotifGroup { key: string; label: string; link: string; late: number; today: number; future: number }
export interface NotifItem { id: string; at: string; actor: string; action: string; verb: string; title: string; link: string; unread: boolean }
export interface NotifEmail { enabled: boolean; configured: boolean }
export interface Notifications { groups: NotifGroup[]; feed: NotifItem[]; unread: number; pending: number; seenAt: string | null; email: NotifEmail }

export const notificationsApi = {
  list: () => request<Notifications>('/notifications'),
  setEmail: (email: boolean) => request<{ email: NotifEmail }>('/notifications/settings', { method: 'PATCH', body: { email } }),
  seen: () => request<{ seenAt: string }>('/notifications/seen', { method: 'POST', body: {} }),
};
