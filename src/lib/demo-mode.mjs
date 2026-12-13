/**
 * Isolated Demo Sandbox Utilities (activated when DEMO_MODE=1).
 * - Clones golden SQLite DB into an ephemeral runtime copy (never mutates master DB)
 * - Auto-resets sandbox cleanly on a nightly UTC schedule or fixed interval
 * - Sliding-window per-IP rate limiter (honors CF-Connecting-IP / X-Forwarded-For)
 * - Prevents search engine indexing (robots.txt + X-Robots-Tag)
 */

import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, closeDb, getDb } from '../db/schema.mjs';
import { seedDatabase } from '../db/seed.mjs';
import { seedCrmAndPrograms } from '../db/crm-seed.mjs';

export function isDemoMode() {
  return process.env.DEMO_MODE === '1' || process.env.DEMO_MODE === 'true';
}

function parseResetHourUtc(raw = process.env.DEMO_RESET_HOUR_UTC) {
  if (raw === undefined || raw === null || String(raw).trim() === '') return 8;
  const n = Number(raw);
  if (!Number.isFinite(n)) return 8;
  return Math.min(23, Math.max(0, Math.floor(n)));
}

export function computeNextNightlyResetMs(nowMs = Date.now(), hourUtc = 8) {
  const h = parseResetHourUtc(hourUtc);
  const d = new Date(nowMs);
  let target = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h, 0, 0, 0);
  if (target <= nowMs) {
    target = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, h, 0, 0, 0);
  }
  return target;
}

let _lastResetAt = null;
let _resetTimer = null;
let _nextResetAtMs = null;

export function getDemoConfig() {
  const goldenDb = process.env.CIVICPULSE_GOLDEN_DB || path.join(ROOT_DIR, 'data', 'civicpulse.sqlite');
  const runtimeDb = process.env.CIVICPULSE_DB || path.join(ROOT_DIR, 'data', 'demo-runtime.sqlite');
  const rawAuto = process.env.DEMO_AUTO_RESET;
  const rawSchedule = String(process.env.DEMO_RESET_SCHEDULE || '').trim().toLowerCase();
  const rawMinutes = process.env.DEMO_RESET_MINUTES;
  const isNightly = rawSchedule === 'nightly';
  const autoDisabled = rawAuto === '0' || rawAuto === 'false';
  const autoResetEnabled =
    !autoDisabled &&
    (isNightly || rawMinutes === undefined || Number(rawMinutes) > 0);

  if (!autoResetEnabled) {
    return {
      enabled: isDemoMode(),
      autoResetEnabled: false,
      resetSchedule: 'disabled',
      resetHourUtc: null,
      goldenDb,
      runtimeDb,
      resetMinutes: 0,
      nextResetAt: null,
      resetSummary: 'automatic reset timer is disabled'
    };
  }

  if (isNightly) {
    const resetHourUtc = parseResetHourUtc(process.env.DEMO_RESET_HOUR_UTC);
    const nextMs = _nextResetAtMs || computeNextNightlyResetMs(Date.now(), resetHourUtc);
    return {
      enabled: isDemoMode(),
      autoResetEnabled: true,
      resetSchedule: 'nightly',
      resetHourUtc,
      goldenDb,
      runtimeDb,
      resetMinutes: 1440,
      nextResetAt: new Date(nextMs).toISOString(),
      resetSummary: `resets nightly at ${String(resetHourUtc).padStart(2, '0')}:00 UTC`
    };
  }

  const resetMinutes = Math.max(5, Number(rawMinutes || 60));
  const nextMs = _nextResetAtMs || (Date.now() + resetMinutes * 60 * 1000);
  return {
    enabled: isDemoMode(),
    autoResetEnabled: true,
    resetSchedule: 'interval',
    resetHourUtc: null,
    goldenDb,
    runtimeDb,
    resetMinutes,
    nextResetAt: new Date(nextMs).toISOString(),
    resetSummary: `resets every ${resetMinutes} minutes`
  };
}

export function resetDemoDatabase() {
  const cfg = getDemoConfig();
  if (!cfg.enabled) return null;
  if (path.resolve(cfg.goldenDb) === path.resolve(cfg.runtimeDb)) {
    throw new Error('DEMO_MODE safety check: runtime DB must be separate from golden DB!');
  }
  closeDb();
  fs.mkdirSync(path.dirname(cfg.runtimeDb), { recursive: true });
  for (const suffix of ['', '-wal', '-shm']) {
    const p = cfg.runtimeDb + suffix;
    if (fs.existsSync(p)) {
      try { fs.unlinkSync(p); } catch {}
    }
  }
  const hasGolden = fs.existsSync(cfg.goldenDb);
  if (hasGolden) {
    fs.copyFileSync(cfg.goldenDb, cfg.runtimeDb);
    try { fs.chmodSync(cfg.runtimeDb, 0o600); } catch {}
  }
  // Re-open fresh DB connection (and seed placeholder City of Civic Falls data if no golden DB was provided)
  const db = getDb(cfg.runtimeDb);
  if (!hasGolden) {
    seedDatabase(db, { force: false });
    seedCrmAndPrograms(db, { force: false });
  }
  buckets.clear();
  _lastResetAt = new Date().toISOString();
  return { resetAt: _lastResetAt, runtimeDb: cfg.runtimeDb };
}

export function stopDemoAutoReset() {
  if (_resetTimer) {
    clearInterval(_resetTimer);
    _resetTimer = null;
  }
  _nextResetAtMs = null;
}

export function startDemoAutoReset() {
  const cfg = getDemoConfig();
  if (!cfg.enabled) return;
  resetDemoDatabase();
  stopDemoAutoReset();
  if (!cfg.autoResetEnabled) {
    console.log('[CivicPulse DEMO] Auto-reset timer is disabled (static placeholder demo mode).');
    return;
  }
  if (cfg.resetSchedule === 'nightly') {
    const hourUtc = cfg.resetHourUtc;
    _nextResetAtMs = computeNextNightlyResetMs(Date.now(), hourUtc);
    console.log(`[CivicPulse DEMO] Nightly reset enabled (${cfg.resetSummary}; next reset: ${new Date(_nextResetAtMs).toISOString()})`);
    _resetTimer = setInterval(() => {
      const now = Date.now();
      if (_nextResetAtMs && now >= _nextResetAtMs) {
        try {
          resetDemoDatabase();
          _nextResetAtMs = computeNextNightlyResetMs(now + 1000, hourUtc);
          console.log(`[CivicPulse DEMO] Ephemeral sandbox database cleanly reset at ${_lastResetAt} (next reset: ${new Date(_nextResetAtMs).toISOString()})`);
        } catch (err) {
          console.error('[CivicPulse DEMO] Nightly auto-reset error:', err.message);
        }
      }
    }, 60 * 1000);
    _resetTimer.unref?.();
    return;
  }
  _nextResetAtMs = Date.now() + cfg.resetMinutes * 60 * 1000;
  _resetTimer = setInterval(() => {
    try {
      resetDemoDatabase();
      _nextResetAtMs = Date.now() + cfg.resetMinutes * 60 * 1000;
      console.log(`[CivicPulse DEMO] Ephemeral sandbox database cleanly reset at ${_lastResetAt}`);
    } catch (err) {
      console.error('[CivicPulse DEMO] Auto-reset error:', err.message);
    }
  }, cfg.resetMinutes * 60 * 1000);
  _resetTimer.unref?.();
}

export function getDemoStatus() {
  const cfg = getDemoConfig();
  let disclaimer = 'Open-Source Research Proof-of-Concept Demo (City of Civic Falls). Automatic reset timer is disabled.';
  if (cfg.resetSchedule === 'nightly') {
    disclaimer = `Open-Source Research Proof-of-Concept Demo (City of Civic Falls). Sample data resets nightly at ${String(cfg.resetHourUtc).padStart(2, '0')}:00 UTC.`;
  } else if (cfg.resetSchedule === 'interval') {
    disclaimer = `Open-Source Research Proof-of-Concept Demo (City of Civic Falls). Sample data resets automatically every ${cfg.resetMinutes} minutes.`;
  }
  return {
    demoMode: cfg.enabled,
    autoResetEnabled: cfg.autoResetEnabled,
    resetSchedule: cfg.resetSchedule,
    resetHourUtc: cfg.resetHourUtc,
    resetIntervalMinutes: cfg.resetMinutes,
    lastResetAt: _lastResetAt,
    nextResetAt: cfg.nextResetAt,
    disclaimer
  };
}

// Lightweight sliding-window IP rate limiter for public demo hardening
const buckets = new Map();

export function checkRateLimit(req) {
  if (!isDemoMode()) return { allowed: true };
  const ip = String(
    req.headers['cf-connecting-ip'] ||
    (req.headers['x-forwarded-for'] || '').split(',')[0] ||
    req.socket?.remoteAddress ||
    'unknown'
  ).trim();

  const isMutation = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  const key = `${ip}:${isMutation ? 'w' : 'r'}`;
  const windowMs = isMutation ? 15 * 60 * 1000 : 60 * 1000;
  const maxReqs = isMutation ? 80 : 300;
  const now = Date.now();

  let entry = buckets.get(key);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    buckets.set(key, entry);
  }
  entry.count++;

  // Periodically prune stale IP entries
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) {
      if (now > v.resetAt) buckets.delete(k);
    }
  }

  if (entry.count > maxReqs) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}
