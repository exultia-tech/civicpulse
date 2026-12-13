import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb, ROOT_DIR } from './db/schema.mjs';
import { seedDatabase } from './db/seed.mjs';
import { seedCrmAndPrograms } from './db/crm-seed.mjs';
import { isDemoMode, startDemoAutoReset, checkRateLimit } from './lib/demo-mode.mjs';
import { handleApiOrFeed } from './routes/api.mjs';
import { renderCitizenPortalHtml } from './routes/public-pages.mjs';
import { renderAdminConsoleHtml } from './routes/admin-pages.mjs';

const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const NODE_MODULES_DIR = path.join(ROOT_DIR, 'node_modules');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.ics': 'text/calendar; charset=utf-8'
};

// Allowlisted progressive-enhancement polyfills served directly from node_modules without copying
const VENDOR_MOUNTS = {
  '/vendor/dompurify/purify.es.mjs': path.join(NODE_MODULES_DIR, 'dompurify', 'dist', 'purify.es.mjs'),
  '/vendor/popover-polyfill/popover.min.js': path.join(NODE_MODULES_DIR, '@oddbird', 'popover-polyfill', 'dist', 'popover.min.js'),
  '/vendor/invokers-polyfill/invoker.min.js': path.join(NODE_MODULES_DIR, 'invokers-polyfill', 'invoker.min.js')
};

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isDemoMode()) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
  }
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none';"
  );
}

const PUBLIC_REAL = fs.realpathSync(PUBLIC_DIR);

function isInsideDir(realTarget, realBase) {
  const normTarget = process.platform === 'win32' ? realTarget.toLowerCase() : realTarget;
  const normBase = process.platform === 'win32' ? realBase.toLowerCase() : realBase;
  return normTarget.startsWith(normBase + path.sep);
}

function safeResolvePublicFile(rawPathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return null;
  }
  if (!decoded || decoded.includes('\0') || decoded.includes('\\') || decoded.includes(':')) {
    return null;
  }
  const rel = decoded.replace(/^\/+/, '');
  if (!rel) return null;
  const candidate = path.resolve(PUBLIC_DIR, rel);
  if (!isInsideDir(candidate, PUBLIC_DIR)) return null;
  if (!fs.existsSync(candidate)) return null;
  let real;
  try {
    real = fs.realpathSync(candidate);
  } catch {
    return null;
  }
  if (!isInsideDir(real, PUBLIC_REAL)) return null;
  if (!fs.statSync(real).isFile()) return null;
  return real;
}

function serveFile(res, filePath) {
  if (!filePath || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) return false;
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300'
  });
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
  return true;
}

export function createAppServer() {
  if (isDemoMode()) {
    startDemoAutoReset();
  }
  const initDb = getDb();
  seedDatabase(initDb, { force: false });
  seedCrmAndPrograms(initDb, { force: false });

  const server = http.createServer(async (req, res) => {
    try {
      setSecurityHeaders(res);
      let urlObj;
      try {
        const rawHost = String(req.headers.host || 'localhost').replace(/[^a-zA-Z0-9.:-]/g, '') || 'localhost';
        urlObj = new URL(req.url || '/', `http://${rawHost}`);
      } catch {
        res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end('400 Bad Request');
      }
      const pathname = urlObj.pathname;

      // 0. Block search engine indexing explicitly in isolated Demo Mode
      if (req.method === 'GET' && pathname === '/robots.txt') {
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(isDemoMode() ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n');
      }

      // 0b. Rate limiting for public demo hardening
      const rl = checkRateLimit(req);
      if (!rl.allowed) {
        res.writeHead(429, { 'Content-Type': 'application/json; charset=utf-8', 'Retry-After': String(rl.retryAfterSec) });
        return res.end(JSON.stringify({ error: 'Demo rate limit exceeded. Please wait a moment and retry.' }));
      }

      // 1. Vendor progressive-enhancement fallback mounts (strict exact-match allowlist)
      if (req.method === 'GET' && Object.hasOwn(VENDOR_MOUNTS, pathname)) {
        if (serveFile(res, VENDOR_MOUNTS[pathname])) return;
      }

      // 2. API & Feeds (RSS / iCal / OpenAPI / Export)
      if (pathname.startsWith('/api/v1') || pathname.startsWith('/feeds/')) {
        const handled = await handleApiOrFeed(req, res, urlObj);
        if (handled !== false) return;
      }

      // 3. Static public assets (/css/*, /js/*, etc.) with realpath + Windows traversal containment
      if (req.method === 'GET' && pathname !== '/' && pathname !== '/admin' && !pathname.startsWith('/admin/')) {
        const safePath = safeResolvePublicFile(pathname);
        if (safePath && serveFile(res, safePath)) {
          return;
        }
      }

      // 4. Admin Console SSR Shell (always fetch live DB handle so hourly demo resets never leave a closed handle)
      if (req.method === 'GET' && (pathname === '/admin' || pathname === '/admin/')) {
        const html = renderAdminConsoleHtml(getDb());
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end(html);
      }

      // 5. Public Citizen Portal SSR Shell
      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const html = renderCitizenPortalHtml(getDb());
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        return res.end(html);
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('404 Not Found');
    } catch (err) {
      console.error('[CivicPulse HTTP 500]', req.method, req.url, err?.message || err);
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      }
      res.end('Internal Server Error');
    }
  });

  // Slowloris / connection timeout hardening
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
  server.keepAliveTimeout = 15000;
  return server;
}

const isMain = import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || /[\\/]server\.mjs$/.test(process.argv[1] || '');
if (isMain) {
  const PORT = Number(process.env.PORT || 3080);
  const HOST = process.env.HOST || '127.0.0.1';
  const server = createAppServer();
  server.listen(PORT, HOST, () => {
    console.log(`CivicPulse Citizen Portal running at http://${HOST}:${PORT}/`);
    console.log(`CivicPulse Admin CMS Studio running at http://${HOST}:${PORT}/admin`);
    console.log(`OpenAPI 3.1 Specification available at http://${HOST}:${PORT}/api/v1/openapi.json`);
  });
}
