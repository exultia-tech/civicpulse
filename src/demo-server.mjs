import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

process.env.DEMO_MODE = '1';
process.env.DEMO_RESET_MINUTES = process.env.DEMO_RESET_MINUTES || '60';
process.env.OPENGOVWEB_GOLDEN_DB = process.env.OPENGOVWEB_GOLDEN_DB || path.join(rootDir, 'data', 'opengovweb.sqlite');
process.env.OPENGOVWEB_DB = process.env.OPENGOVWEB_DB || path.join(rootDir, 'data', 'demo-runtime.sqlite');

const PORT = Number(process.env.PORT || 3090);
const HOST = process.env.HOST || '127.0.0.1';

const { createAppServer } = await import('./server.mjs');
const server = createAppServer();
server.listen(PORT, HOST, () => {
  console.log(`[CivicPulse ISOLATED DEMO] Listening at http://${HOST}:${PORT}/`);
  console.log(`[CivicPulse ISOLATED DEMO] Ephemeral DB: ${process.env.OPENGOVWEB_DB} (auto-resets every ${process.env.DEMO_RESET_MINUTES}m)`);
  console.log(`[CivicPulse ISOLATED DEMO] Search indexing blocked (robots.txt + X-Robots-Tag: noindex)`);
});
