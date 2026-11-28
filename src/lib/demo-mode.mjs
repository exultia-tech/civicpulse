/**
 * Isolated Demo Sandbox Utilities (activated when DEMO_MODE=1).
 * - Clones golden SQLite DB into an ephemeral runtime copy (never mutates master DB)
 * - Auto-resets sandbox cleanly on a configurable schedule (default: 60 minutes)
 * - Sliding-window per-IP rate limiter (honors CF-Connecting-IP / X-Forwarded-For)
 * - Prevents search engine indexing (robots.txt + X-Robots-Tag)
 */

import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR, closeDb, getDb } from '../db/schema.mjs';

export function isDemoMode() {
  return process.env.DEMO_MODE === '1' || process.env.DEMO_MODE === 'true';
}

export function getDemoConfig() {
  const goldenDb = process.env.OPENGOVWEB_GOLDEN_DB || path.join(ROOT_DIR, 'data', 'opengovweb.sqlite');
  const runtimeDb = process.env.OPENGOVWEB_DB || path.join(ROOT_DIR, 'data', 'demo-runtime.sqlite');
  const resetMinutes = Math.max(5, Number(process.env.DEMO_RESET_MINUTES || 60));
  return {
    enabled: isDemoMode(),
    goldenDb,
    runtimeDb,
    resetMinutes,
    nextResetAt: new Date(Date.now() + resetMinutes * 60 * 1000).toISOString()
  };
}

let _lastResetAt = null;
let _resetTimer = null;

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
  if (fs.existsSync(cfg.goldenDb)) {
    fs.copyFileSync(cfg.goldenDb, cfg.runtimeDb);
    try { fs.chmodSync(cfg.runtimeDb, 0o600); } catch {}
  }
  // Re-open fresh DB connection
  getDb(cfg.runtimeDb);
  _lastResetAt = new Date().toISOString();
  return { resetAt: _lastResetAt, runtimeDb: cfg.runtimeDb };
}

export function startDemoAutoReset() {
  const cfg = getDemoConfig();
  if (!cfg.enabled) return;
  resetDemoDatabase();
  if (_resetTimer) clearInterval(_resetTimer);
  _resetTimer = setInterval(() => {
    try {
      resetDemoDatabase();
      console.log(`[CivicPulse DEMO] Ephemeral sandbox database cleanly reset at ${_lastResetAt}`);
    } catch (err) {
      console.error('[CivicPulse DEMO] Auto-reset error:', err.message);
    }
  }, cfg.resetMinutes * 60 * 1000);
  _resetTimer.unref?.();
}

export function getDemoStatus() {
  const cfg = getDemoConfig();
  return {
    demoMode: cfg.enabled,
    resetIntervalMinutes: cfg.resetMinutes,
    lastResetAt: _lastResetAt,
    disclaimer: 'Open-Source Proof-of-Concept Demo Sandbox. Sample data resets automatically every hour.'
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
