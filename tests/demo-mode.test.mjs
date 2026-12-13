import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const origEnv = {
  DEMO_MODE: process.env.DEMO_MODE,
  DEMO_AUTO_RESET: process.env.DEMO_AUTO_RESET,
  DEMO_RESET_SCHEDULE: process.env.DEMO_RESET_SCHEDULE,
  DEMO_RESET_HOUR_UTC: process.env.DEMO_RESET_HOUR_UTC,
  CIVICPULSE_GOLDEN_DB: process.env.CIVICPULSE_GOLDEN_DB,
  CIVICPULSE_DB: process.env.CIVICPULSE_DB,
};

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'civicpulse-demo-mode-test-'));
const goldenDbPath = path.join(tmpDir, 'civic-falls-golden.sqlite');
const runtimeDbPath = path.join(tmpDir, 'demo-runtime.sqlite');

process.env.DEMO_MODE = '1';
process.env.DEMO_AUTO_RESET = '1';
process.env.DEMO_RESET_SCHEDULE = 'nightly';
process.env.DEMO_RESET_HOUR_UTC = '8';
process.env.CIVICPULSE_GOLDEN_DB = goldenDbPath;
process.env.CIVICPULSE_DB = runtimeDbPath;

const { getDb, closeDb } = await import('../src/db/schema.mjs');
const { seedDatabase } = await import('../src/db/seed.mjs');
const { seedCrmAndPrograms } = await import('../src/db/crm-seed.mjs');
const {
  computeNextNightlyResetMs,
  getDemoConfig,
  getDemoStatus,
  resetDemoDatabase,
  startDemoAutoReset,
  stopDemoAutoReset,
} = await import('../src/lib/demo-mode.mjs');

describe('Demo Mode Nightly Reset', () => {
  before(() => {
    const gDb = getDb(goldenDbPath);
    seedDatabase(gDb, { force: true });
    seedCrmAndPrograms(gDb, { force: true });
    gDb.exec('PRAGMA wal_checkpoint(TRUNCATE);');
    gDb.exec('PRAGMA journal_mode = DELETE;');
    closeDb();
  });

  after(() => {
    stopDemoAutoReset();
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    for (const [k, v] of Object.entries(origEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });

  it('computes the next UTC nightly reset boundary cleanly', () => {
    const before = Date.UTC(2026, 11, 13, 7, 59, 59);
    assert.equal(computeNextNightlyResetMs(before, 8), Date.UTC(2026, 11, 13, 8, 0, 0));

    const exact = Date.UTC(2026, 11, 13, 8, 0, 0);
    assert.equal(computeNextNightlyResetMs(exact, 8), Date.UTC(2026, 11, 14, 8, 0, 0));

    const after = Date.UTC(2026, 11, 13, 14, 53, 0);
    assert.equal(computeNextNightlyResetMs(after, 8), Date.UTC(2026, 11, 14, 8, 0, 0));

    const yearEnd = Date.UTC(2026, 11, 31, 8, 0, 0);
    assert.equal(computeNextNightlyResetMs(yearEnd, 8), Date.UTC(2027, 0, 1, 8, 0, 0));

    // Clamping / fallback for out-of-range hours
    assert.equal(computeNextNightlyResetMs(before, -3), Date.UTC(2026, 11, 14, 0, 0, 0));
    assert.equal(computeNextNightlyResetMs(before, 99), Date.UTC(2026, 11, 13, 23, 0, 0));
    assert.equal(computeNextNightlyResetMs(before, 'bad'), Date.UTC(2026, 11, 13, 8, 0, 0));
  });

  it('reports nightly schedule metadata and resets mutated runtime DB cleanly from golden City of Civic Falls DB', () => {
    startDemoAutoReset();

    const cfg = getDemoConfig();
    assert.equal(cfg.enabled, true);
    assert.equal(cfg.autoResetEnabled, true);
    assert.equal(cfg.resetSchedule, 'nightly');
    assert.equal(cfg.resetHourUtc, 8);
    assert.equal(cfg.resetSummary, 'resets nightly at 08:00 UTC');

    const status = getDemoStatus();
    assert.equal(status.demoMode, true);
    assert.equal(status.autoResetEnabled, true);
    assert.equal(status.resetSchedule, 'nightly');
    assert.equal(status.resetHourUtc, 8);
    assert.ok(status.lastResetAt);
    assert.ok(status.nextResetAt.endsWith('T08:00:00.000Z'));
    assert.match(status.disclaimer, /City of Civic Falls/);
    assert.match(status.disclaimer, /resets nightly at 08:00 UTC/);

    // Mutate runtime database
    const rDb = getDb(runtimeDbPath);
    rDb.prepare("UPDATE site_settings SET value = 'Mutated Test City' WHERE key = 'site_name'").run();
    rDb.prepare(`
      INSERT INTO service_requests (ticket_code, category, title, description, location_address, department, priority, status, reporter_name, reporter_email)
      VALUES ('SR-9999-0001', 'Streets & Potholes', 'Temp Bug', 'Should disappear on reset', '1 Test Way', 'Public Works', 'normal', 'submitted', 'Tester', 'test@example.com')
    `).run();

    assert.equal(rDb.prepare("SELECT value FROM site_settings WHERE key = 'site_name'").get().value, 'Mutated Test City');
    assert.ok(rDb.prepare("SELECT id FROM service_requests WHERE ticket_code = 'SR-9999-0001'").get());

    // Trigger reset
    const res = resetDemoDatabase();
    assert.ok(res && res.resetAt);

    const restoredDb = getDb(runtimeDbPath);
    assert.equal(
      restoredDb.prepare("SELECT value FROM site_settings WHERE key = 'site_name'").get().value,
      'City of Civic Falls'
    );
    assert.equal(
      restoredDb.prepare("SELECT id FROM service_requests WHERE ticket_code = 'SR-9999-0001'").get(),
      undefined
    );

    stopDemoAutoReset();
  });

  it('seeds fictional City of Civic Falls data directly when golden DB does not exist', () => {
    closeDb();
    fs.rmSync(goldenDbPath, { force: true });
    fs.rmSync(runtimeDbPath, { force: true });

    const res = resetDemoDatabase();
    assert.ok(res && res.resetAt);

    const db = getDb(runtimeDbPath);
    const siteName = db.prepare("SELECT value FROM site_settings WHERE key = 'site_name'").get()?.value;
    const usersCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
    const programsCount = db.prepare('SELECT COUNT(*) AS c FROM programs').get().c;
    assert.equal(siteName, 'City of Civic Falls');
    assert.ok(usersCount >= 4);
    assert.ok(programsCount >= 1);
  });
});
