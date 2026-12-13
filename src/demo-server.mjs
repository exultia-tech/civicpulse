import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

process.env.DEMO_MODE = '1';
process.env.DEMO_AUTO_RESET = process.env.DEMO_AUTO_RESET ?? '1';
process.env.DEMO_RESET_MINUTES = process.env.DEMO_RESET_MINUTES ?? '60';
process.env.CIVICPULSE_GOLDEN_DB = process.env.CIVICPULSE_GOLDEN_DB || path.join(rootDir, 'data', 'civicpulse.sqlite');
process.env.CIVICPULSE_DB = process.env.CIVICPULSE_DB || path.join(rootDir, 'data', 'demo-runtime.sqlite');

const PORT = Number(process.env.PORT || 3090);
const HOST = process.env.HOST || '127.0.0.1';

const { createAppServer } = await import('./server.mjs');
const { getDemoConfig } = await import('./lib/demo-mode.mjs');
const server = createAppServer();
server.listen(PORT, HOST, () => {
  const cfg = getDemoConfig();
  const resetInfo = cfg.autoResetEnabled
    ? `auto-resets every ${cfg.resetMinutes}m`
    : 'auto-reset disabled';
  console.log(`[CivicPulse ISOLATED DEMO] Listening at http://${HOST}:${PORT}/`);
  console.log(`[CivicPulse ISOLATED DEMO] Ephemeral DB: ${process.env.CIVICPULSE_DB} (${resetInfo})`);
  console.log(`[CivicPulse ISOLATED DEMO] Search indexing blocked (robots.txt + X-Robots-Tag: noindex)`);
});
