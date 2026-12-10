/**
 * Workspace store (mock adapter). Holds the whole tenant dataset in memory and mirrors it to this browser's storage.
 * Screens never touch storage directly: they read with useDb() and change data via services/*.ts.
 * Demo (mock) data. Screens move onto the ports in services/data module by module (ADR-005); api mode uses services/data/http.
 */
import { useSyncExternalStore } from 'react';
import { createSeed, DB_VERSION, type Db } from '../data/seed';
import { local } from '../lib/storage';
import { todayISO } from '../data/seed/util';

const KEY = 'ss-db-v3';
let db: Db = load();
const subs = new Set<() => void>();

function load(): Db {
  const raw = local.get(KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Db;
      if (parsed.version === DB_VERSION) return parsed;
    } catch { /* fall through to a fresh seed */ }
  }
  return createSeed();
}
function persist() { local.set(KEY, JSON.stringify(db)); }

export const getDb = () => db;
export function subscribe(fn: () => void) { subs.add(fn); return () => subs.delete(fn); }
function emit() { persist(); subs.forEach((f) => f()); }

/** Apply a change atomically. The callback receives a draft copy; returning a value passes it through. */
export function update<T>(fn: (draft: Db) => T): T {
  const draft = structuredClone(db);
  const out = fn(draft);
  db = draft;
  emit();
  return out;
}
export function resetDb() { db = createSeed(); emit(); }

export function useDb(): Db { return useSyncExternalStore(subscribe, getDb, getDb); }

/** Business "today" — the date the workspace data is anchored to. */
export const today = () => todayISO();
export const nowISO = () => new Date().toISOString().slice(0, 19);

/** Sequential document numbers, e.g. nextId(d, 'quote', 'BG-2026-', 4). */
export function nextId(d: Db, counter: string, prefix: string, pad = 4) {
  d.counters[counter] = (d.counters[counter] ?? 0) + 1;
  return prefix + String(d.counters[counter]).padStart(pad, '0');
}
export const uid = (p: string) => `${p}-${Math.random().toString(36).slice(2, 9)}`;

/** Simulated network latency so loading states are exercised the same way an HTTP adapter would. */
export const latency = (ms = 350) => new Promise((r) => setTimeout(r, ms));
