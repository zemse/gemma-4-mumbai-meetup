import Dexie from 'dexie';
import { canonicalize } from './canonical.js';

export const db = new Dexie('BloodTestTracker');

db.version(1).stores({
  reports: '++id, date, createdAt'
});

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function toNum(v) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function toStr(v) {
  if (v == null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}

export async function saveReport(reportInput) {
  const { date, lab, source, tests = [] } = reportInput || {};
  const normalizedTests = tests.map((t) => ({
    name: toStr(t.name),
    canonical: t.canonical || canonicalize(t.name || ''),
    value: toNum(t.value),
    unit: toStr(t.unit),
    refLow: toNum(t.refLow),
    refHigh: toNum(t.refHigh),
    note: toStr(t.note)
  }));
  const record = {
    date: date || todayIso(),
    lab: lab ?? null,
    source: source ?? null,
    createdAt: new Date().toISOString(),
    tests: normalizedTests
  };
  return db.reports.add(record);
}

export async function listReports() {
  const all = await db.reports.toArray();
  return all.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return 0;
  });
}

export async function getReport(id) {
  return db.reports.get(Number(id));
}

export async function deleteReport(id) {
  await db.reports.delete(Number(id));
}

export async function getTimeSeries(canonicalName) {
  const all = await db.reports.toArray();
  const points = [];
  for (const r of all) {
    for (const t of r.tests || []) {
      if (t.canonical === canonicalName && t.value != null) {
        points.push({
          date: r.date,
          value: t.value,
          unit: t.unit ?? null,
          refLow: t.refLow ?? null,
          refHigh: t.refHigh ?? null,
          lab: r.lab ?? null
        });
      }
    }
  }
  points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return points;
}

export async function listCanonicalTests() {
  const all = await db.reports.toArray();
  const sorted = [...all].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1;
    return 0;
  });
  const agg = new Map();
  for (const r of sorted) {
    const seenInReport = new Set();
    for (const t of r.tests || []) {
      const key = t.canonical;
      if (!key) continue;
      if (!agg.has(key)) {
        agg.set(key, {
          canonical: key,
          displayName: t.name || key,
          count: 0,
          latestUnit: t.unit ?? null,
          latestRefLow: t.refLow ?? null,
          latestRefHigh: t.refHigh ?? null
        });
      }
      if (!seenInReport.has(key)) {
        agg.get(key).count += 1;
        seenInReport.add(key);
      }
    }
  }
  return Array.from(agg.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.displayName.localeCompare(b.displayName);
  });
}
