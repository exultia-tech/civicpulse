import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDb, ROOT_DIR } from '../db/schema.mjs';
import {
  verifyPassword, hashPassword, createSession, destroySession,
  getSessionFromRequest, hasRole, hasMinRole, logAudit, verifyCsrf
} from '../lib/auth.mjs';
import { sanitizeHtml } from '../lib/sanitizer.mjs';
import { auditHtmlAccessibility, auditEntireSite } from '../lib/accessibility.mjs';
import { generateIcsFeed } from '../lib/ics.mjs';
import { generateRssFeed } from '../lib/rss.mjs';
import { exportFullJson, toCsv, buildSharePointSyncPlan, exportStaticSite } from '../lib/exporter.mjs';
import { handleCrmApi } from './crm-api.mjs';
import { ORG_PRESETS, getPresetConfig } from '../lib/presets.mjs';
import { isDemoMode, getDemoStatus, resetDemoDatabase } from '../lib/demo-mode.mjs';

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

export async function readJsonBody(req, maxBytes = isDemoMode() ? 128 * 1024 : 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Payload too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(Object.assign(new Error('Invalid JSON payload'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sanitizeSafeUrl(raw = '', { relativeOnlyInDemo = false } = {}) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const cleaned = s.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
  if (cleaned.startsWith('#') || (cleaned.startsWith('/') && !cleaned.startsWith('//'))) {
    return s;
  }
  if (relativeOnlyInDemo && isDemoMode()) {
    throw Object.assign(new Error('External URLs are restricted in isolated public demo mode; use an internal #hash or /path link.'), { status: 400 });
  }
  if (cleaned.startsWith('https://') || cleaned.startsWith('http://') || cleaned.startsWith('mailto:') || cleaned.startsWith('tel:')) {
    return s;
  }
  throw Object.assign(new Error('Invalid URL scheme. Only http(s), mailto, tel, /, or # links are allowed.'), { status: 400 });
}

function isSecureRequest(req) {
  return String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https');
}

function slugify(str = '') {
  return String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || `item-${Date.now()}`;
}

function addBusinessDays(date, days) {
  const d = new Date(date.getTime());
  let added = 0;
  while (added < days) {
    d.setDate(d.getDate() + 1);
    const dow = d.getDay();
    if (dow !== 0 && dow !== 6) added++;
  }
  return d.toISOString().slice(0, 10);
}

function nextCode(db, table, col, prefix) {
  const year = new Date().getFullYear();
  const count = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c + 1;
  return `${prefix}-${year}-${String(count).padStart(4, '0')}`;
}

function dispatchTopicBroadcast(db, { topicSlug, subject, body, channel = 'both', sentBy = 'System' }) {
  const subs = db.prepare('SELECT id, email, phone, channel, topics_json FROM subscribers WHERE verified = 1').all();
  let recipients = 0;
  for (const s of subs) {
    let topics = [];
    try { topics = JSON.parse(s.topics_json || '[]'); } catch {}
    if (topics.includes(topicSlug)) {
      if (channel === 'both' || s.channel === 'both' || s.channel === channel) recipients++;
    }
  }
  const provider = process.env.GCP_PUBSUB_TOPIC
    ? `gcp-pubsub:${process.env.GCP_PUBSUB_TOPIC}`
    : 'local-outbox (SMTP / Twilio / GCP Pub/Sub adapter ready)';
  const res = db.prepare(`
    INSERT INTO broadcasts (topic_slug, subject, body, channel, recipient_count, delivery_provider, status, sent_by)
    VALUES (?, ?, ?, ?, ?, ?, 'sent', ?)
  `).run(topicSlug, subject, body, channel, recipients, provider, sentBy);
  return { id: Number(res.lastInsertRowid), recipients, provider };
}

function getSettingsMap(db) {
  return Object.fromEntries(db.prepare('SELECT key, value FROM site_settings').all().map((r) => [r.key, r.value]));
}

function requireStaff(req, res, db, minRole = 'department_lead', checkCsrf = true) {
  const session = getSessionFromRequest(req, db);
  if (!session) {
    sendJson(res, 401, { error: 'Authentication required. Please sign in to the Admin Studio.' });
    return null;
  }
  if (!hasMinRole(session.user, minRole)) {
    sendJson(res, 403, { error: `Insufficient permissions. Requires role >= ${minRole}.` });
    return null;
  }
  if (checkCsrf && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !verifyCsrf(req, session)) {
    sendJson(res, 403, { error: 'Invalid or missing CSRF token.' });
    return null;
  }
  return session;
}

export function buildOpenApiSpec(baseUrl) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'CivicPulse Civic Platform API',
      version: '1.0.0',
      description: 'Open-source, zero-vendor-lock-in REST API replacing GovWeb & Granicus (govAccess, govMeetings, govDelivery, govService). Public read and citizen submission endpoints require no API key; administrative endpoints use session cookies + CSRF tokens.',
      license: { name: 'MIT', url: 'https://opensource.org/licenses/MIT' }
    },
    servers: [{ url: baseUrl }],
    paths: {
      '/api/v1/health': { get: { summary: 'Health & database status check' } },
      '/api/v1/bootstrap': { get: { summary: 'Public site settings, menus, active alerts, stats, and topics' } },
      '/api/v1/search': { get: { summary: 'Unified full-site civic search (?q=)' } },
      '/api/v1/pages': { get: { summary: 'List CMS pages (govAccess)' }, post: { summary: 'Create CMS page with WCAG audit (staff)' } },
      '/api/v1/pages/{slug}': { get: { summary: 'Retrieve published CMS page by slug' } },
      '/api/v1/alerts': { get: { summary: 'List emergency and public alerts' }, post: { summary: 'Publish alert & optionally notify Looped In subscribers' } },
      '/api/v1/news': { get: { summary: 'List municipal news releases' }, post: { summary: 'Create news release (staff)' } },
      '/api/v1/meetings': { get: { summary: 'List public legislative meetings (govMeetings)' }, post: { summary: 'Schedule public meeting (clerk/admin)' } },
      '/api/v1/meetings/{id}': { get: { summary: 'Get full meeting packet, agenda items, roll-call votes, and public comments' } },
      '/api/v1/meetings/{id}/comments': { post: { summary: 'Submit citizen public comment on an agenda item' } },
      '/api/v1/calendar': { get: { summary: 'List civic calendar events' } },
      '/api/v1/bids': { get: { summary: 'List procurement bids & RFPs' } },
      '/api/v1/bids/{id}/submissions': { post: { summary: 'Submit vendor bid proposal' } },
      '/api/v1/jobs': { get: { summary: 'List open municipal jobs' } },
      '/api/v1/jobs/{id}/apply': { post: { summary: 'Submit municipal job application' } },
      '/api/v1/facilities': { get: { summary: 'List public parks & municipal facilities' } },
      '/api/v1/staff': { get: { summary: 'List staff & elected officials directory' } },
      '/api/v1/resources': { get: { summary: 'List public resources & documents' } },
      '/api/v1/forms': { get: { summary: 'List active online civic forms (OpenForms)' } },
      '/api/v1/forms/{slug}/submit': { post: { summary: 'Submit a dynamic online civic form' } },
      '/api/v1/service-requests': { get: { summary: 'Track 311 citizen service requests (?ticket=)' }, post: { summary: 'Submit new 311 service request (govService)' } },
      '/api/v1/foia': { get: { summary: 'View public records releases or track request (?tracking=)' }, post: { summary: 'Submit FOIA / Public Records request' } },
      '/api/v1/subscriptions': { post: { summary: 'Subscribe to govDelivery / Looped In email & SMS alerts' } },
      '/api/v1/accessibility/audit-site': { post: { summary: 'Run automated WCAG 2.2 AA & Section 508 site-wide audit (staff)' } },
      '/api/v1/export/json': { get: { summary: 'Zero-lock-in complete open-data JSON archive export' } },
      '/api/v1/export/csv/{module}': { get: { summary: 'Download CSV dataset for any civic module' } },
      '/api/v1/export/static': { post: { summary: 'Build static HTML failover site for GCS/Cloud CDN (staff)' } },
      '/api/v1/integrations/sharepoint-plan': { get: { summary: 'Preview Microsoft SharePoint / Graph API sync plan' } },
      '/api/v1/integrations/gcp-blueprint': { get: { summary: 'Get GCP Cloud Run deployment blueprint & TCO savings' } },
      '/feeds/news.xml': { get: { summary: 'RSS 2.0 feed of municipal news releases' } },
      '/feeds/alerts.xml': { get: { summary: 'RSS 2.0 feed of emergency & public alerts' } },
      '/feeds/bids.xml': { get: { summary: 'RSS 2.0 feed of open procurement bids & RFPs' } },
      '/feeds/calendar.ics': { get: { summary: 'RFC 5545 iCalendar feed of civic events and public meetings' } }
    }
  };
}

export async function handleApiOrFeed(req, res, urlObj) {
  const db = getDb();
  const pathname = urlObj.pathname;
  const method = req.method;
  const host = String(req.headers.host || 'localhost:8080').replace(/[^a-zA-Z0-9.:-]/g, '') || 'localhost:8080';
  const baseUrl = `${isSecureRequest(req) ? 'https' : 'http'}://${host}`;

  // ==================== FEEDS (RSS 2.0 & iCalendar) ====================
  if (method === 'GET' && pathname === '/feeds/news.xml') {
    const settings = getSettingsMap(db);
    const news = db.prepare("SELECT * FROM news_releases WHERE status = 'published' ORDER BY published_at DESC LIMIT 30").all();
    const xml = generateRssFeed({
      title: `${settings.site_name || 'CivicPulse'} — News Releases`,
      link: `${baseUrl}/#news`,
      description: 'Official municipal news releases and press announcements.',
      items: news.map((n) => ({
        title: n.title,
        link: `${baseUrl}/#news/${n.slug}`,
        guid: `news-${n.id}`,
        pubDate: n.published_at,
        category: n.category,
        description: n.summary
      }))
    });
    res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
    return res.end(xml);
  }

  if (method === 'GET' && pathname === '/feeds/alerts.xml') {
    const settings = getSettingsMap(db);
    const alerts = db.prepare('SELECT * FROM alerts WHERE active = 1 ORDER BY created_at DESC LIMIT 20').all();
    const xml = generateRssFeed({
      title: `${settings.site_name || 'CivicPulse'} — Public Alerts`,
      link: `${baseUrl}/`,
      description: 'Active emergency and public service alerts.',
      items: alerts.map((a) => ({
        title: `[${a.severity.toUpperCase()}] ${a.title}`,
        link: `${baseUrl}/${a.link_url || ''}`,
        guid: `alert-${a.id}`,
        pubDate: a.created_at,
        category: a.severity,
        description: a.message
      }))
    });
    res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
    return res.end(xml);
  }

  if (method === 'GET' && pathname === '/feeds/bids.xml') {
    const settings = getSettingsMap(db);
    const bids = db.prepare("SELECT * FROM bids WHERE status = 'open' ORDER BY close_date ASC").all();
    const xml = generateRssFeed({
      title: `${settings.site_name || 'CivicPulse'} — Open Bids & RFPs`,
      link: `${baseUrl}/#bids`,
      description: 'Current municipal procurement solicitations.',
      items: bids.map((b) => ({
        title: `${b.bid_number}: ${b.title}`,
        link: `${baseUrl}/#bids`,
        guid: `bid-${b.id}`,
        pubDate: b.open_date,
        category: b.department,
        description: `${b.description} (Closes: ${b.close_date}, Est: ${b.estimated_value})`
      }))
    });
    res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
    return res.end(xml);
  }

  if (method === 'GET' && pathname === '/feeds/calendar.ics') {
    const settings = getSettingsMap(db);
    const events = db.prepare('SELECT * FROM calendar_events ORDER BY event_date ASC').all();
    const meetings = db.prepare('SELECT * FROM meetings ORDER BY meeting_date ASC').all().map((m) => ({
      uid: `meeting-${m.id}@civicpulse.local`,
      title: `[${m.body_name}] ${m.title}`,
      event_date: m.meeting_date,
      start_time: m.start_time,
      end_time: '20:00',
      location: m.location,
      description: m.packet_summary,
      category: m.body_name,
      all_day: 0
    }));
    const ics = generateIcsFeed([...events, ...meetings], `${settings.site_name || 'CivicPulse'} Civic Calendar`);
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="civic-calendar.ics"'
    });
    return res.end(ics);
  }

  const singleMeetingIcs = pathname.match(/^\/feeds\/meetings\/(\d+)\.ics$/);
  if (method === 'GET' && singleMeetingIcs) {
    const m = db.prepare('SELECT * FROM meetings WHERE id = ?').get(Number(singleMeetingIcs[1]));
    if (!m) return sendJson(res, 404, { error: 'Meeting not found' });
    const ics = generateIcsFeed([{
      uid: `meeting-${m.id}@civicpulse.local`,
      title: `${m.body_name}: ${m.title}`,
      event_date: m.meeting_date,
      start_time: m.start_time,
      end_time: '20:00',
      location: m.location,
      description: m.packet_summary,
      category: m.body_name
    }], m.title);
    res.writeHead(200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `attachment; filename="meeting-${m.id}.ics"`
    });
    return res.end(ics);
  }

  if (!pathname.startsWith('/api/v1')) return false;

  // ==================== API ROUTES ====================
  try {
    // Delegate Unified CRM, Programs/Classes, Household, Bookings & Presets routes
    const crmHandled = await handleCrmApi(req, res, urlObj, readJsonBody);
    if (crmHandled !== false) return;

    // Health & OpenAPI
    if (method === 'GET' && pathname === '/api/v1/health') {
      const pageCount = db.prepare('SELECT COUNT(*) AS c FROM pages').get().c;
      return sendJson(res, 200, {
        status: 'ok',
        platform: 'CivicPulse',
        version: '1.0.0',
        engine: isDemoMode() ? 'Node.js + SQLite (Isolated Sandbox)' : `Node.js ${process.version} + built-in SQLite`,
        pagesCount: pageCount,
        timestamp: new Date().toISOString()
      });
    }

    if (method === 'GET' && pathname === '/api/v1/openapi.json') {
      return sendJson(res, 200, buildOpenApiSpec(baseUrl));
    }

    // Bootstrap (public portal initial hydration)
    if (method === 'GET' && pathname === '/api/v1/bootstrap') {
      const settings = getSettingsMap(db);
      const menus = db.prepare('SELECT * FROM menu_items WHERE visible = 1 ORDER BY sort_order ASC, id ASC').all();
      const alerts = db.prepare('SELECT * FROM alerts WHERE active = 1 ORDER BY CASE severity WHEN \'emergency\' THEN 1 WHEN \'warning\' THEN 2 ELSE 3 END, created_at DESC').all();
      const topics = db.prepare('SELECT * FROM subscription_topics ORDER BY id ASC').all();
      const stats = {
        publishedPages: db.prepare("SELECT COUNT(*) AS c FROM pages WHERE status = 'published'").get().c,
        upcomingMeetings: db.prepare("SELECT COUNT(*) AS c FROM meetings WHERE status = 'scheduled'").get().c,
        totalMeetings: db.prepare('SELECT COUNT(*) AS c FROM meetings').get().c,
        totalAgendaItems: db.prepare('SELECT COUNT(*) AS c FROM agenda_items').get().c,
        openPrograms: db.prepare("SELECT COUNT(*) AS c FROM programs WHERE status = 'open'").get().c,
        totalMembers: db.prepare('SELECT COUNT(*) AS c FROM members').get().c,
        openBids: db.prepare("SELECT COUNT(*) AS c FROM bids WHERE status = 'open'").get().c,
        openJobs: db.prepare("SELECT COUNT(*) AS c FROM jobs WHERE status = 'open'").get().c,
        openServiceRequests: db.prepare("SELECT COUNT(*) AS c FROM service_requests WHERE status NOT IN ('resolved','closed')").get().c,
        resolvedServiceRequests: db.prepare("SELECT COUNT(*) AS c FROM service_requests WHERE status IN ('resolved','closed')").get().c,
        subscribers: db.prepare('SELECT COUNT(*) AS c FROM subscribers WHERE verified = 1').get().c,
        avgWcagScore: Math.round(db.prepare("SELECT AVG(wcag_score) AS a FROM pages WHERE status = 'published'").get().a || 100)
      };
      const presetId = settings.org_preset || 'city';
      let customMods = null;
      try { if (settings.enabled_modules_json) customMods = JSON.parse(settings.enabled_modules_json); } catch {}
      return sendJson(res, 200, {
        settings,
        menus,
        alerts,
        topics,
        stats,
        demo: getDemoStatus(),
        activePreset: getPresetConfig(presetId, customMods),
        presets: ORG_PRESETS
      });
    }

    // Unified Instant Civic Search
    if (method === 'GET' && pathname === '/api/v1/search') {
      const q = (urlObj.searchParams.get('q') || '').trim();
      if (!q) return sendJson(res, 200, { query: '', results: [] });
      const like = `%${q}%`;
      const results = [];

      for (const r of db.prepare("SELECT slug, title, summary, department FROM pages WHERE status = 'published' AND (title LIKE ? OR summary LIKE ? OR content_html LIKE ? OR department LIKE ?) LIMIT 8").all(like, like, like, like)) {
        results.push({ module: 'Page', title: r.title, snippet: r.summary, meta: r.department, link: `#page/${r.slug}` });
      }
      for (const r of db.prepare("SELECT slug, title, summary, category FROM news_releases WHERE status = 'published' AND (title LIKE ? OR summary LIKE ? OR body_html LIKE ?) LIMIT 6").all(like, like, like)) {
        results.push({ module: 'News', title: r.title, snippet: r.summary, meta: r.category, link: `#news` });
      }
      for (const r of db.prepare('SELECT id, body_name, title, meeting_date, packet_summary FROM meetings WHERE title LIKE ? OR body_name LIKE ? OR packet_summary LIKE ? OR minutes_html LIKE ? ORDER BY meeting_date DESC LIMIT 8').all(like, like, like, like)) {
        results.push({ module: 'Meeting', title: `${r.body_name}: ${r.title}`, snippet: r.packet_summary, meta: r.meeting_date, link: `#meetings/${r.id}` });
      }
      for (const r of db.prepare(`
        SELECT a.meeting_id, a.item_number, a.title, a.department, a.financial_impact, m.meeting_date, m.body_name
        FROM agenda_items a JOIN meetings m ON m.id = a.meeting_id
        WHERE a.title LIKE ? OR a.staff_report LIKE ? OR a.department LIKE ?
        ORDER BY m.meeting_date DESC LIMIT 10
      `).all(like, like, like)) {
        results.push({
          module: 'Agenda Item',
          title: `[${r.meeting_date}] Item ${r.item_number}: ${r.title}`,
          snippet: `${r.body_name}${r.department ? ' · ' + r.department : ''}${r.financial_impact ? ' · ' + r.financial_impact : ''}`,
          meta: r.meeting_date,
          link: `#meetings/${r.meeting_id}`
        });
      }
      for (const r of db.prepare('SELECT bid_number, title, department, status, description FROM bids WHERE bid_number LIKE ? OR title LIKE ? OR description LIKE ? LIMIT 5').all(like, like, like)) {
        results.push({ module: 'Bid / RFP', title: `${r.bid_number}: ${r.title}`, snippet: r.description, meta: `${r.department} (${r.status})`, link: `#bids` });
      }
      for (const r of db.prepare('SELECT job_code, title, department, salary_range, description FROM jobs WHERE title LIKE ? OR department LIKE ? OR description LIKE ? LIMIT 5').all(like, like, like)) {
        results.push({ module: 'Job', title: r.title, snippet: `${r.salary_range} — ${r.description}`, meta: r.department, link: `#jobs` });
      }
      for (const r of db.prepare('SELECT name, facility_type, address, amenities FROM facilities WHERE name LIKE ? OR amenities LIKE ? OR description LIKE ? LIMIT 5').all(like, like, like)) {
        results.push({ module: 'Facility', title: r.name, snippet: `${r.address} · ${r.amenities}`, meta: r.facility_type, link: `#facilities` });
      }
      for (const r of db.prepare('SELECT full_name, title, department, email, phone FROM staff_directory WHERE full_name LIKE ? OR title LIKE ? OR department LIKE ? LIMIT 5').all(like, like, like)) {
        results.push({ module: 'Directory', title: `${r.full_name} — ${r.title}`, snippet: `${r.email} · ${r.phone}`, meta: r.department, link: `#directory` });
      }
      for (const r of db.prepare('SELECT title, category, description, url_or_path FROM resources WHERE title LIKE ? OR description LIKE ? OR tags LIKE ? LIMIT 5').all(like, like, like)) {
        results.push({ module: 'Resource', title: r.title, snippet: r.description, meta: r.category, link: r.url_or_path || '#resources' });
      }
      for (const r of db.prepare("SELECT code, title, category, facility_name, schedule_text, description FROM programs WHERE status = 'open' AND (title LIKE ? OR description LIKE ? OR facility_name LIKE ? OR category LIKE ?) LIMIT 6").all(like, like, like, like)) {
        results.push({ module: 'Class / Event', title: `${r.title} (${r.code})`, snippet: `${r.facility_name} · ${r.schedule_text}`, meta: r.category, link: '#programs' });
      }
      for (const r of db.prepare('SELECT slug, title, department, description FROM forms WHERE active = 1 AND (title LIKE ? OR description LIKE ?) LIMIT 5').all(like, like)) {
        results.push({ module: 'Online Form', title: r.title, snippet: r.description, meta: r.department, link: `#forms` });
      }

      return sendJson(res, 200, { query: q, count: results.length, results });
    }

    // ==================== AUTH ====================
    if (method === 'POST' && pathname === '/api/v1/auth/login') {
      const body = await readJsonBody(req);
      const username = String(body.username || '').trim();
      const password = String(body.password || '');
      const user = db.prepare('SELECT * FROM users WHERE (username = ? OR email = ?) AND active = 1').get(username, username);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJson(res, 401, { error: 'Invalid username or password.' });
      }
      const sess = createSession(db, user.id);
      logAudit(db, user.full_name, user.role, 'LOGIN', 'session', user.username, 'Signed in to Admin Studio');
      const secureAttr = isSecureRequest(req) ? '; Secure' : '';
      return sendJson(res, 200, {
        user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, role: user.role, department: user.department },
        csrfToken: sess.csrfToken
      }, {
        'Set-Cookie': `ogw_session=${encodeURIComponent(sess.token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${secureAttr}`
      });
    }

    if (method === 'POST' && pathname === '/api/v1/auth/logout') {
      const session = getSessionFromRequest(req, db);
      if (session) {
        logAudit(db, session.user.full_name, session.user.role, 'LOGOUT', 'session', session.user.username, 'Signed out');
        destroySession(db, session.token);
      }
      return sendJson(res, 200, { ok: true }, {
        'Set-Cookie': 'ogw_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
      });
    }

    if (method === 'GET' && pathname === '/api/v1/auth/me') {
      const session = getSessionFromRequest(req, db);
      if (!session) return sendJson(res, 200, { authenticated: false, user: null });
      return sendJson(res, 200, { authenticated: true, user: session.user, csrfToken: session.csrfToken });
    }

    // ==================== USERS & SETTINGS ====================
    if (method === 'GET' && pathname === '/api/v1/users') {
      const session = requireStaff(req, res, db, 'admin', false);
      if (!session) return;
      const users = db.prepare('SELECT id, username, email, full_name, role, department, active, created_at FROM users ORDER BY id ASC').all();
      return sendJson(res, 200, { users });
    }

    if (method === 'POST' && pathname === '/api/v1/users') {
      const session = requireStaff(req, res, db, 'admin');
      if (!session) return;
      if (isDemoMode()) return sendJson(res, 403, { error: 'Creating new staff accounts is disabled in public demo mode.' });
      const b = await readJsonBody(req);
      if (!b.username || !b.email || !b.full_name || !b.password || b.password.length < 8) {
        return sendJson(res, 400, { error: 'Username, email, full_name, and password (min 8 chars) are required.' });
      }
      const role = ['admin', 'editor', 'clerk', 'department_lead', 'viewer'].includes(b.role) ? b.role : 'editor';
      const r = db.prepare('INSERT INTO users (username, email, full_name, role, department, password_hash) VALUES (?, ?, ?, ?, ?, ?)')
        .run(String(b.username).trim(), String(b.email).trim(), String(b.full_name).trim(), role, String(b.department || 'Administration'), hashPassword(b.password));
      logAudit(db, session.user.full_name, session.user.role, 'CREATE_USER', 'user', r.lastInsertRowid, `Created ${b.username} (${role})`);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), username: b.username, role });
    }

    if (method === 'GET' && pathname === '/api/v1/settings') {
      return sendJson(res, 200, { settings: getSettingsMap(db) });
    }

    if (method === 'PUT' && pathname === '/api/v1/settings') {
      const session = requireStaff(req, res, db, 'admin');
      if (!session) return;
      const b = await readJsonBody(req);
      const stmt = db.prepare("INSERT OR REPLACE INTO site_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))");
      for (const [k, v] of Object.entries(b)) {
        if (/^[a-z0-9_]{2,50}$/.test(k)) stmt.run(k, String(v ?? ''));
      }
      logAudit(db, session.user.full_name, session.user.role, 'UPDATE_SETTINGS', 'site_settings', 'global', Object.keys(b).join(', '));
      return sendJson(res, 200, { settings: getSettingsMap(db) });
    }

    // ==================== MENUS (GovWeb Menus) ====================
    if (method === 'GET' && pathname === '/api/v1/menus') {
      const items = db.prepare('SELECT * FROM menu_items ORDER BY location ASC, sort_order ASC, id ASC').all();
      return sendJson(res, 200, { items });
    }

    if (method === 'POST' && pathname === '/api/v1/menus') {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.label || !b.url) return sendJson(res, 400, { error: 'Label and URL are required.' });
      const safeUrl = sanitizeSafeUrl(b.url, { relativeOnlyInDemo: true });
      const loc = ['primary', 'footer', 'quick_links'].includes(b.location) ? b.location : 'primary';
      const r = db.prepare('INSERT INTO menu_items (location, parent_id, label, url, sort_order, visible) VALUES (?, ?, ?, ?, ?, ?)')
        .run(loc, b.parent_id ? Number(b.parent_id) : null, String(b.label).trim(), safeUrl, Number(b.sort_order || 10), b.visible === false ? 0 : 1);
      logAudit(db, session.user.full_name, session.user.role, 'CREATE_MENU_ITEM', 'menu', r.lastInsertRowid, b.label);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid) });
    }

    const menuIdMatch = pathname.match(/^\/api\/v1\/menus\/(\d+)$/);
    if (method === 'DELETE' && menuIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      db.prepare('DELETE FROM menu_items WHERE id = ?').run(Number(menuIdMatch[1]));
      logAudit(db, session.user.full_name, session.user.role, 'DELETE_MENU_ITEM', 'menu', menuIdMatch[1], 'Removed menu item');
      return sendJson(res, 200, { ok: true });
    }

    // ==================== CMS PAGES & WORKFLOW (govAccess / OpenCities) ====================
    if (method === 'GET' && pathname === '/api/v1/pages') {
      const session = getSessionFromRequest(req, db);
      const showAll = session && urlObj.searchParams.get('all') === '1';
      const rows = showAll
        ? db.prepare('SELECT id, slug, title, summary, department, template, status, wcag_score, wcag_issues_json, published_at, updated_at FROM pages ORDER BY updated_at DESC').all()
        : db.prepare("SELECT id, slug, title, summary, department, template, status, wcag_score, published_at, updated_at FROM pages WHERE status = 'published' ORDER BY title ASC").all();
      return sendJson(res, 200, { pages: rows });
    }

    const pageRollbackMatch = pathname.match(/^\/api\/v1\/pages\/(\d+)\/rollback$/);
    if (method === 'POST' && pageRollbackMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      const pageId = Number(pageRollbackMatch[1]);
      const b = await readJsonBody(req);
      const rev = db.prepare('SELECT * FROM page_revisions WHERE id = ? AND page_id = ?').get(Number(b.revision_id), pageId);
      if (!rev) return sendJson(res, 404, { error: 'Revision not found' });
      const audit = auditHtmlAccessibility(rev.content_html, rev.title);
      db.prepare(`
        UPDATE pages SET title = ?, summary = ?, content_html = ?, wcag_score = ?, wcag_issues_json = ?, updated_at = datetime('now') WHERE id = ?
      `).run(rev.title, rev.summary, rev.content_html, audit.score, JSON.stringify(audit.issues), pageId);
      const maxVer = db.prepare('SELECT MAX(version_num) AS m FROM page_revisions WHERE page_id = ?').get(pageId).m || 1;
      db.prepare('INSERT INTO page_revisions (page_id, version_num, title, summary, content_html, status, editor_name, change_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(pageId, maxVer + 1, rev.title, rev.summary, rev.content_html, rev.status, session.user.full_name, `Rolled back to version ${rev.version_num}`);
      logAudit(db, session.user.full_name, session.user.role, 'ROLLBACK_PAGE', 'page', pageId, `Restored v${rev.version_num}`);
      return sendJson(res, 200, { ok: true, wcag: audit });
    }

    const pageIdOrSlug = pathname.match(/^\/api\/v1\/pages\/([^/]+)$/);
    if (method === 'GET' && pageIdOrSlug) {
      let key;
      try { key = decodeURIComponent(pageIdOrSlug[1]); } catch { return sendJson(res, 400, { error: 'Invalid page identifier encoding.' }); }
      const session = getSessionFromRequest(req, db);
      const page = /^\d+$/.test(key)
        ? db.prepare('SELECT * FROM pages WHERE id = ?').get(Number(key))
        : db.prepare('SELECT * FROM pages WHERE slug = ?').get(key);
      if (!page || (page.status !== 'published' && !session)) {
        return sendJson(res, 404, { error: 'Page not found' });
      }
      const revisions = session
        ? db.prepare('SELECT id, version_num, title, status, editor_name, change_note, created_at FROM page_revisions WHERE page_id = ? ORDER BY version_num DESC').all(page.id)
        : [];
      return sendJson(res, 200, {
        page: { ...page, wcag_issues: JSON.parse(page.wcag_issues_json || '[]') },
        revisions
      });
    }

    if (method === 'POST' && pathname === '/api/v1/pages') {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.title) return sendJson(res, 400, { error: 'Page title is required.' });
      const slug = slugify(b.slug || b.title);
      const cleanHtml = sanitizeHtml(b.content_html || '');
      const audit = auditHtmlAccessibility(cleanHtml, b.title);
      const requestedStatus = ['draft', 'in_review', 'published', 'archived'].includes(b.status) ? b.status : 'draft';
      // Enforce editorial workflow: department leads submit for review; editors/admins can publish
      const finalStatus = (requestedStatus === 'published' && !hasRole(session.user, ['admin', 'editor'])) ? 'in_review' : requestedStatus;
      const pubAt = finalStatus === 'published' ? new Date().toISOString() : null;
      const template = ['standard', 'department', 'landing', 'service-guide'].includes(b.template) ? b.template : 'standard';

      const r = db.prepare(`
        INSERT INTO pages (slug, title, summary, department, template, content_html, status, author_id, reviewer_id, wcag_score, wcag_issues_json, published_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        slug, String(b.title).trim(), String(b.summary || '').trim(), String(b.department || session.user.department),
        template, cleanHtml, finalStatus, session.user.id, finalStatus === 'published' ? session.user.id : null,
        audit.score, JSON.stringify(audit.issues), pubAt
      );
      const pageId = Number(r.lastInsertRowid);
      db.prepare('INSERT INTO page_revisions (page_id, version_num, title, summary, content_html, status, editor_name, change_note) VALUES (?, 1, ?, ?, ?, ?, ?, ?)')
        .run(pageId, String(b.title).trim(), String(b.summary || '').trim(), cleanHtml, finalStatus, session.user.full_name, String(b.change_note || 'Created page'));
      logAudit(db, session.user.full_name, session.user.role, 'CREATE_PAGE', 'page', slug, `Status: ${finalStatus}, WCAG: ${audit.score}`);
      return sendJson(res, 201, { id: pageId, slug, status: finalStatus, wcag: audit });
    }

    if (method === 'PUT' && pageIdOrSlug && /^\d+$/.test(pageIdOrSlug[1])) {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const pageId = Number(pageIdOrSlug[1]);
      const existing = db.prepare('SELECT * FROM pages WHERE id = ?').get(pageId);
      if (!existing) return sendJson(res, 404, { error: 'Page not found' });
      const b = await readJsonBody(req);
      const title = String(b.title ?? existing.title).trim();
      const summary = String(b.summary ?? existing.summary).trim();
      const department = String(b.department ?? existing.department).trim();
      const template = ['standard', 'department', 'landing', 'service-guide'].includes(b.template) ? b.template : existing.template;
      const cleanHtml = b.content_html !== undefined ? sanitizeHtml(b.content_html) : existing.content_html;
      const requestedStatus = ['draft', 'in_review', 'published', 'archived'].includes(b.status) ? b.status : existing.status;
      const finalStatus = (requestedStatus === 'published' && !hasRole(session.user, ['admin', 'editor'])) ? 'in_review' : requestedStatus;
      const audit = auditHtmlAccessibility(cleanHtml, title);
      const pubAt = finalStatus === 'published' ? (existing.published_at || new Date().toISOString()) : existing.published_at;

      db.prepare(`
        UPDATE pages
        SET title = ?, summary = ?, department = ?, template = ?, content_html = ?, status = ?,
            reviewer_id = CASE WHEN ? = 'published' THEN ? ELSE reviewer_id END,
            wcag_score = ?, wcag_issues_json = ?, published_at = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(title, summary, department, template, cleanHtml, finalStatus, finalStatus, session.user.id, audit.score, JSON.stringify(audit.issues), pubAt, pageId);

      const maxVer = db.prepare('SELECT MAX(version_num) AS m FROM page_revisions WHERE page_id = ?').get(pageId).m || 0;
      db.prepare('INSERT INTO page_revisions (page_id, version_num, title, summary, content_html, status, editor_name, change_note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(pageId, maxVer + 1, title, summary, cleanHtml, finalStatus, session.user.full_name, String(b.change_note || `Updated (${finalStatus})`));
      logAudit(db, session.user.full_name, session.user.role, 'UPDATE_PAGE', 'page', existing.slug, `Status: ${finalStatus}, WCAG: ${audit.score}`);
      return sendJson(res, 200, { id: pageId, slug: existing.slug, status: finalStatus, wcag: audit });
    }

    if (method === 'DELETE' && pageIdOrSlug && /^\d+$/.test(pageIdOrSlug[1])) {
      const session = requireStaff(req, res, db, 'admin');
      if (!session) return;
      db.prepare('DELETE FROM pages WHERE id = ?').run(Number(pageIdOrSlug[1]));
      logAudit(db, session.user.full_name, session.user.role, 'DELETE_PAGE', 'page', pageIdOrSlug[1], 'Deleted page');
      return sendJson(res, 200, { ok: true });
    }

    // ==================== WCAG 2.2 AA ACCESSIBILITY AUDITOR ====================
    if (method === 'POST' && pathname === '/api/v1/accessibility/audit-html') {
      const b = await readJsonBody(req);
      const report = auditHtmlAccessibility(String(b.html || ''), String(b.title || 'Untitled Page'));
      return sendJson(res, 200, report);
    }

    if (method === 'POST' && pathname === '/api/v1/accessibility/audit-site') {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const report = auditEntireSite(db);
      logAudit(db, session.user.full_name, session.user.role, 'WCAG_SITE_AUDIT', 'accessibility', 'site', `Avg score: ${report.averageScore}, Errors: ${report.totalErrors}`);
      return sendJson(res, 200, report);
    }

    // ==================== ALERTS (GovWeb Alerts) ====================
    if (method === 'GET' && pathname === '/api/v1/alerts') {
      const session = getSessionFromRequest(req, db);
      const rows = (session && urlObj.searchParams.get('all') === '1')
        ? db.prepare('SELECT * FROM alerts ORDER BY active DESC, created_at DESC').all()
        : db.prepare('SELECT * FROM alerts WHERE active = 1 ORDER BY created_at DESC').all();
      return sendJson(res, 200, { alerts: rows });
    }

    if (method === 'POST' && pathname === '/api/v1/alerts') {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.title || !b.message) return sendJson(res, 400, { error: 'Title and message are required.' });
      const safeLinkUrl = sanitizeSafeUrl(b.link_url || '', { relativeOnlyInDemo: true });
      const sev = ['emergency', 'warning', 'info'].includes(b.severity) ? b.severity : 'info';
      const active = b.active === false ? 0 : 1;
      const r = db.prepare('INSERT INTO alerts (title, message, severity, link_label, link_url, active, expires_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(String(b.title).trim(), String(b.message).trim(), sev, String(b.link_label || ''), safeLinkUrl, active, b.expires_at || null, session.user.full_name);
      let broadcast = null;
      if (b.notify_subscribers && active) {
        broadcast = dispatchTopicBroadcast(db, {
          topicSlug: 'emergency-alerts',
          subject: `[${sev.toUpperCase()}] ${b.title}`,
          body: b.message,
          channel: 'both',
          sentBy: session.user.full_name
        });
      }
      logAudit(db, session.user.full_name, session.user.role, 'CREATE_ALERT', 'alert', r.lastInsertRowid, `${sev}: ${b.title}`);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), broadcast });
    }

    const alertIdMatch = pathname.match(/^\/api\/v1\/alerts\/(\d+)$/);
    if (method === 'PATCH' && alertIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      const b = await readJsonBody(req);
      const id = Number(alertIdMatch[1]);
      const existing = db.prepare('SELECT * FROM alerts WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Alert not found' });
      const active = b.active !== undefined ? (b.active ? 1 : 0) : existing.active;
      db.prepare('UPDATE alerts SET active = ?, title = ?, message = ?, severity = ? WHERE id = ?')
        .run(active, b.title ?? existing.title, b.message ?? existing.message, b.severity ?? existing.severity, id);
      logAudit(db, session.user.full_name, session.user.role, 'TOGGLE_ALERT', 'alert', id, `active=${active}`);
      return sendJson(res, 200, { ok: true, active });
    }

    if (method === 'DELETE' && alertIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      db.prepare('DELETE FROM alerts WHERE id = ?').run(Number(alertIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // ==================== NEWS RELEASES ====================
    if (method === 'GET' && pathname === '/api/v1/news') {
      const rows = db.prepare("SELECT * FROM news_releases WHERE status = 'published' ORDER BY published_at DESC").all();
      return sendJson(res, 200, { news: rows });
    }

    if (method === 'POST' && pathname === '/api/v1/news') {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.title || !b.summary) return sendJson(res, 400, { error: 'Title and summary are required.' });
      const slug = slugify(b.slug || b.title);
      const bodyHtml = sanitizeHtml(b.body_html || `<p>${b.summary}</p>`);
      const r = db.prepare("INSERT INTO news_releases (slug, title, category, summary, body_html, author_name, status) VALUES (?, ?, ?, ?, ?, ?, 'published')")
        .run(slug, String(b.title).trim(), String(b.category || 'City News'), String(b.summary).trim(), bodyHtml, session.user.full_name);
      let broadcast = null;
      if (b.notify_subscribers) {
        broadcast = dispatchTopicBroadcast(db, {
          topicSlug: 'city-news',
          subject: `News Release: ${b.title}`,
          body: b.summary,
          channel: 'email',
          sentBy: session.user.full_name
        });
      }
      logAudit(db, session.user.full_name, session.user.role, 'PUBLISH_NEWS', 'news', slug, b.title);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), slug, broadcast });
    }

    const newsIdMatch = pathname.match(/^\/api\/v1\/news\/(\d+)$/);
    if (method === 'DELETE' && newsIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      db.prepare('DELETE FROM news_releases WHERE id = ?').run(Number(newsIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // ==================== MEETINGS, AGENDAS & PUBLIC COMMENTS (govMeetings / Granicus Archive) ====================
    if (method === 'GET' && pathname === '/api/v1/meetings') {
      const yearParam = urlObj.searchParams.get('year');
      const bodyParam = (urlObj.searchParams.get('body') || '').trim();
      const qParam = (urlObj.searchParams.get('q') || '').trim();
      const pageNum = Math.max(1, Number(urlObj.searchParams.get('page') || 1));
      const limit = Math.min(200, Math.max(1, Number(urlObj.searchParams.get('limit') || 40)));
      const offset = (pageNum - 1) * limit;

      const where = [];
      const params = [];
      if (yearParam && /^\d{4}$/.test(yearParam)) {
        where.push('m.year = ?');
        params.push(Number(yearParam));
      }
      if (bodyParam) {
        where.push('m.body_name = ?');
        params.push(bodyParam);
      }
      if (qParam) {
        const like = `%${qParam}%`;
        where.push('(m.title LIKE ? OR m.body_name LIKE ? OR m.packet_summary LIKE ? OR EXISTS (SELECT 1 FROM agenda_items ai WHERE ai.meeting_id = m.id AND (ai.title LIKE ? OR ai.staff_report LIKE ? OR ai.department LIKE ?)))');
        params.push(like, like, like, like, like, like);
      }
      const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const total = db.prepare(`SELECT COUNT(*) AS c FROM meetings m ${whereSql}`).get(...params).c;

      const meetings = db.prepare(`
        SELECT m.*,
          (SELECT COUNT(*) FROM agenda_items a WHERE a.meeting_id = m.id) AS agenda_count,
          (SELECT COUNT(*) FROM public_comments c WHERE c.meeting_id = m.id AND c.approved = 1) AS comment_count
        FROM meetings m
        ${whereSql}
        ORDER BY m.meeting_date DESC, m.start_time DESC
        LIMIT ? OFFSET ?
      `).all(...params, limit, offset);

      const years = db.prepare('SELECT DISTINCT year FROM meetings WHERE year > 0 ORDER BY year DESC').all().map((r) => r.year);
      const bodies = db.prepare('SELECT DISTINCT body_name FROM meetings ORDER BY body_name ASC').all().map((r) => r.body_name);

      return sendJson(res, 200, {
        meetings,
        total,
        page: pageNum,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
        years,
        bodies
      });
    }

    const meetingCommentMatch = pathname.match(/^\/api\/v1\/meetings\/(\d+)\/comments$/);
    if (method === 'POST' && meetingCommentMatch) {
      const meetingId = Number(meetingCommentMatch[1]);
      const meeting = db.prepare('SELECT id FROM meetings WHERE id = ?').get(meetingId);
      if (!meeting) return sendJson(res, 404, { error: 'Meeting not found' });
      const b = await readJsonBody(req);
      if (b.website_hp) return sendJson(res, 200, { ok: true }); // Silent honeypot drop
      if (!b.citizen_name || !b.comment_text) {
        return sendJson(res, 400, { error: 'Name and public comment text are required.' });
      }
      const pos = ['Support', 'Oppose', 'Neutral'].includes(b.position) ? b.position : 'Neutral';
      const r = db.prepare(`
        INSERT INTO public_comments (meeting_id, agenda_item_id, citizen_name, citizen_email, position, comment_text)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(meetingId, b.agenda_item_id ? Number(b.agenda_item_id) : null, String(b.citizen_name).trim(), String(b.citizen_email || '').trim(), pos, String(b.comment_text).trim());
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), status: 'recorded' });
    }

    const meetingAgendaMatch = pathname.match(/^\/api\/v1\/meetings\/(\d+)\/agenda-items$/);
    if (method === 'POST' && meetingAgendaMatch) {
      const session = requireStaff(req, res, db, 'clerk');
      if (!session) return;
      const meetingId = Number(meetingAgendaMatch[1]);
      const b = await readJsonBody(req);
      if (!b.item_number || !b.title) return sendJson(res, 400, { error: 'Item number and title are required.' });
      const outcome = ['Pending', 'Passed', 'Failed', 'Tabled', 'Informational'].includes(b.outcome) ? b.outcome : 'Pending';
      const r = db.prepare(`
        INSERT INTO agenda_items (meeting_id, item_number, title, category, presenter, description, recommendation, vote_ayes, vote_nays, vote_abstains, outcome, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        meetingId, String(b.item_number).trim(), String(b.title).trim(), String(b.category || 'Regular Business'),
        String(b.presenter || ''), String(b.description || ''), String(b.recommendation || ''),
        Number(b.vote_ayes || 0), Number(b.vote_nays || 0), Number(b.vote_abstains || 0), outcome, Number(b.sort_order || 10)
      );
      logAudit(db, session.user.full_name, session.user.role, 'ADD_AGENDA_ITEM', 'meeting', meetingId, `${b.item_number} ${b.title}`);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid) });
    }

    const agendaItemIdMatch = pathname.match(/^\/api\/v1\/agenda-items\/(\d+)$/);
    if (method === 'PUT' && agendaItemIdMatch) {
      const session = requireStaff(req, res, db, 'clerk');
      if (!session) return;
      const id = Number(agendaItemIdMatch[1]);
      const existing = db.prepare('SELECT * FROM agenda_items WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Agenda item not found' });
      const b = await readJsonBody(req);
      const outcome = ['Pending', 'Passed', 'Failed', 'Tabled', 'Informational'].includes(b.outcome) ? b.outcome : existing.outcome;
      db.prepare('UPDATE agenda_items SET vote_ayes = ?, vote_nays = ?, vote_abstains = ?, outcome = ?, title = ?, recommendation = ? WHERE id = ?')
        .run(
          b.vote_ayes !== undefined ? Number(b.vote_ayes) : existing.vote_ayes,
          b.vote_nays !== undefined ? Number(b.vote_nays) : existing.vote_nays,
          b.vote_abstains !== undefined ? Number(b.vote_abstains) : existing.vote_abstains,
          outcome, b.title ?? existing.title, b.recommendation ?? existing.recommendation, id
        );
      logAudit(db, session.user.full_name, session.user.role, 'RECORD_VOTE', 'agenda_item', id, `Outcome: ${outcome}`);
      return sendJson(res, 200, { ok: true });
    }

    const meetingIdMatch = pathname.match(/^\/api\/v1\/meetings\/(\d+)$/);
    if (method === 'GET' && meetingIdMatch) {
      const id = Number(meetingIdMatch[1]);
      const meeting = db.prepare('SELECT * FROM meetings WHERE id = ?').get(id);
      if (!meeting) return sendJson(res, 404, { error: 'Meeting not found' });
      const agendaItems = db.prepare('SELECT * FROM agenda_items WHERE meeting_id = ? ORDER BY sort_order ASC, id ASC').all(id);
      const comments = db.prepare('SELECT id, agenda_item_id, citizen_name, position, comment_text, created_at FROM public_comments WHERE meeting_id = ? AND approved = 1 ORDER BY created_at DESC').all(id);
      return sendJson(res, 200, { meeting, agendaItems, comments });
    }

    if (method === 'POST' && pathname === '/api/v1/meetings') {
      const session = requireStaff(req, res, db, 'clerk');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.body_name || !b.title || !b.meeting_date) return sendJson(res, 400, { error: 'Governing body, title, and meeting date are required.' });
      const status = ['scheduled', 'in_progress', 'completed', 'cancelled'].includes(b.status) ? b.status : 'scheduled';
      const safeVideoUrl = sanitizeSafeUrl(b.video_url || '', { relativeOnlyInDemo: false });
      const r = db.prepare(`
        INSERT INTO meetings (body_name, title, meeting_date, start_time, location, video_url, packet_summary, minutes_html, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        String(b.body_name).trim(), String(b.title).trim(), String(b.meeting_date).trim(),
        String(b.start_time || '18:00'), String(b.location || 'City Hall Council Chambers'),
        safeVideoUrl, String(b.packet_summary || ''), sanitizeHtml(b.minutes_html || ''), status
      );
      if (b.notify_subscribers) {
        dispatchTopicBroadcast(db, {
          topicSlug: 'council-agendas',
          subject: `Meeting Agenda Posted: ${b.body_name} (${b.meeting_date})`,
          body: `${b.title} — ${b.packet_summary || 'Agenda available online.'}`,
          channel: 'email',
          sentBy: session.user.full_name
        });
      }
      logAudit(db, session.user.full_name, session.user.role, 'CREATE_MEETING', 'meeting', r.lastInsertRowid, b.title);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid) });
    }

    if (method === 'PUT' && meetingIdMatch) {
      const session = requireStaff(req, res, db, 'clerk');
      if (!session) return;
      const id = Number(meetingIdMatch[1]);
      const existing = db.prepare('SELECT * FROM meetings WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Meeting not found' });
      const b = await readJsonBody(req);
      const status = ['scheduled', 'in_progress', 'completed', 'cancelled'].includes(b.status) ? b.status : existing.status;
      const safeVideoUrl = b.video_url !== undefined ? sanitizeSafeUrl(b.video_url, { relativeOnlyInDemo: false }) : existing.video_url;
      db.prepare('UPDATE meetings SET status = ?, minutes_html = ?, video_url = ?, packet_summary = ? WHERE id = ?')
        .run(status, b.minutes_html !== undefined ? sanitizeHtml(b.minutes_html) : existing.minutes_html, safeVideoUrl, b.packet_summary ?? existing.packet_summary, id);
      logAudit(db, session.user.full_name, session.user.role, 'UPDATE_MEETING', 'meeting', id, `Status: ${status}`);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'DELETE' && meetingIdMatch) {
      const session = requireStaff(req, res, db, 'clerk');
      if (!session) return;
      db.prepare('DELETE FROM meetings WHERE id = ?').run(Number(meetingIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // ==================== CALENDAR EVENTS ====================
    if (method === 'GET' && pathname === '/api/v1/calendar') {
      const events = db.prepare('SELECT * FROM calendar_events ORDER BY event_date ASC, start_time ASC').all();
      return sendJson(res, 200, { events });
    }

    if (method === 'POST' && pathname === '/api/v1/calendar') {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.title || !b.event_date || !b.location) return sendJson(res, 400, { error: 'Title, date, and location are required.' });
      const r = db.prepare('INSERT INTO calendar_events (title, category, event_date, start_time, end_time, location, description, contact_email, all_day) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(String(b.title).trim(), String(b.category || 'Community'), String(b.event_date), String(b.start_time || '09:00'), String(b.end_time || '11:00'), String(b.location), String(b.description || ''), String(b.contact_email || ''), b.all_day ? 1 : 0);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid) });
    }

    const calIdMatch = pathname.match(/^\/api\/v1\/calendar\/(\d+)$/);
    if (method === 'DELETE' && calIdMatch) {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      db.prepare('DELETE FROM calendar_events WHERE id = ?').run(Number(calIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // ==================== BIDS & RFPs ====================
    if (method === 'GET' && pathname === '/api/v1/bids') {
      const bids = db.prepare(`
        SELECT b.*, (SELECT COUNT(*) FROM bid_submissions s WHERE s.bid_id = b.id) AS proposal_count
        FROM bids b ORDER BY CASE b.status WHEN 'open' THEN 1 ELSE 2 END, b.close_date ASC
      `).all();
      return sendJson(res, 200, { bids });
    }

    if (method === 'POST' && pathname === '/api/v1/bids') {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.title || !b.department || !b.close_date) return sendJson(res, 400, { error: 'Title, department, and closing date are required.' });
      const num = String(b.bid_number || nextCode(db, 'bids', 'bid_number', 'RFP')).trim();
      const r = db.prepare('INSERT INTO bids (bid_number, title, department, category, estimated_value, description, open_date, close_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(num, String(b.title).trim(), String(b.department).trim(), String(b.category || 'Services'), String(b.estimated_value || 'TBD'), String(b.description || ''), String(b.open_date || new Date().toISOString().slice(0, 10)), String(b.close_date), 'open');
      if (b.notify_subscribers) {
        dispatchTopicBroadcast(db, { topicSlug: 'bids-rfps', subject: `New Solicitation ${num}: ${b.title}`, body: `Closes ${b.close_date}. ${b.description || ''}`, channel: 'email', sentBy: session.user.full_name });
      }
      logAudit(db, session.user.full_name, session.user.role, 'CREATE_BID', 'bid', num, b.title);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), bid_number: num });
    }

    const bidSubMatch = pathname.match(/^\/api\/v1\/bids\/(\d+)\/submissions$/);
    if (method === 'POST' && bidSubMatch) {
      const bidId = Number(bidSubMatch[1]);
      const bid = db.prepare("SELECT * FROM bids WHERE id = ? AND status = 'open'").get(bidId);
      if (!bid) return sendJson(res, 404, { error: 'Open bid not found' });
      const b = await readJsonBody(req);
      if (!b.vendor_name || !b.contact_name || !b.contact_email || !b.proposed_amount) {
        return sendJson(res, 400, { error: 'Vendor name, contact name, email, and proposed amount are required.' });
      }
      const r = db.prepare('INSERT INTO bid_submissions (bid_id, vendor_name, contact_name, contact_email, proposed_amount, proposal_notes) VALUES (?, ?, ?, ?, ?, ?)')
        .run(bidId, String(b.vendor_name).trim(), String(b.contact_name).trim(), String(b.contact_email).trim(), String(b.proposed_amount).trim(), String(b.proposal_notes || '').trim());
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), confirmation: `BID-SUB-${r.lastInsertRowid}` });
    }

    if (method === 'GET' && pathname === '/api/v1/bid-submissions') {
      const session = requireStaff(req, res, db, 'department_lead', false);
      if (!session) return;
      const rows = db.prepare('SELECT s.*, b.bid_number, b.title AS bid_title FROM bid_submissions s JOIN bids b ON b.id = s.bid_id ORDER BY s.submitted_at DESC').all();
      return sendJson(res, 200, { submissions: rows });
    }

    const bidIdMatch = pathname.match(/^\/api\/v1\/bids\/(\d+)$/);
    if (method === 'PUT' && bidIdMatch) {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const b = await readJsonBody(req);
      const id = Number(bidIdMatch[1]);
      const status = ['open', 'closed', 'awarded', 'cancelled'].includes(b.status) ? b.status : 'open';
      db.prepare('UPDATE bids SET status = ?, awarded_vendor = ? WHERE id = ?').run(status, String(b.awarded_vendor || ''), id);
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'DELETE' && bidIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      db.prepare('DELETE FROM bids WHERE id = ?').run(Number(bidIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // ==================== JOBS & CAREERS ====================
    if (method === 'GET' && pathname === '/api/v1/jobs') {
      const jobs = db.prepare(`
        SELECT j.*, (SELECT COUNT(*) FROM job_applications a WHERE a.job_id = j.id) AS applicant_count
        FROM jobs j ORDER BY CASE j.status WHEN 'open' THEN 1 ELSE 2 END, j.close_date ASC
      `).all();
      return sendJson(res, 200, { jobs });
    }

    if (method === 'POST' && pathname === '/api/v1/jobs') {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.title || !b.department || !b.salary_range || !b.close_date) return sendJson(res, 400, { error: 'Title, department, salary range, and close date are required.' });
      const code = String(b.job_code || nextCode(db, 'jobs', 'job_code', 'JOB')).trim();
      const r = db.prepare('INSERT INTO jobs (job_code, title, department, employment_type, salary_range, location, description, requirements, close_date, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(code, String(b.title).trim(), String(b.department).trim(), String(b.employment_type || 'Full-Time'), String(b.salary_range).trim(), String(b.location || 'City Hall'), String(b.description || ''), String(b.requirements || ''), String(b.close_date), 'open');
      if (b.notify_subscribers) {
        dispatchTopicBroadcast(db, { topicSlug: 'job-openings', subject: `Now Hiring: ${b.title} (${b.department})`, body: `${b.salary_range}. Apply online before ${b.close_date}.`, channel: 'email', sentBy: session.user.full_name });
      }
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), job_code: code });
    }

    const jobApplyMatch = pathname.match(/^\/api\/v1\/jobs\/(\d+)\/apply$/);
    if (method === 'POST' && jobApplyMatch) {
      const jobId = Number(jobApplyMatch[1]);
      const job = db.prepare("SELECT * FROM jobs WHERE id = ? AND status = 'open'").get(jobId);
      if (!job) return sendJson(res, 404, { error: 'Open job posting not found' });
      const b = await readJsonBody(req);
      if (!b.applicant_name || !b.applicant_email || !b.cover_letter) {
        return sendJson(res, 400, { error: 'Full name, email, and cover letter/qualifications are required.' });
      }
      const r = db.prepare('INSERT INTO job_applications (job_id, applicant_name, applicant_email, applicant_phone, cover_letter) VALUES (?, ?, ?, ?, ?)')
        .run(jobId, String(b.applicant_name).trim(), String(b.applicant_email).trim(), String(b.applicant_phone || '').trim(), String(b.cover_letter).trim());
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), confirmation: `APP-${r.lastInsertRowid}` });
    }

    if (method === 'GET' && pathname === '/api/v1/job-applications') {
      const session = requireStaff(req, res, db, 'department_lead', false);
      if (!session) return;
      const rows = db.prepare('SELECT a.*, j.job_code, j.title AS job_title FROM job_applications a JOIN jobs j ON j.id = a.job_id ORDER BY a.submitted_at DESC').all();
      return sendJson(res, 200, { applications: rows });
    }

    const jobIdMatch = pathname.match(/^\/api\/v1\/jobs\/(\d+)$/);
    if (method === 'DELETE' && jobIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      db.prepare('DELETE FROM jobs WHERE id = ?').run(Number(jobIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // ==================== FACILITIES, STAFF & RESOURCES ====================
    if (method === 'GET' && pathname === '/api/v1/facilities') {
      return sendJson(res, 200, { facilities: db.prepare('SELECT * FROM facilities ORDER BY name ASC').all() });
    }
    if (method === 'POST' && pathname === '/api/v1/facilities') {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.name || !b.address) return sendJson(res, 400, { error: 'Name and address are required.' });
      const r = db.prepare('INSERT INTO facilities (name, facility_type, address, hours, phone, amenities, ada_features, reservable, description) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(String(b.name).trim(), String(b.facility_type || 'Facility'), String(b.address).trim(), String(b.hours || ''), String(b.phone || ''), String(b.amenities || ''), String(b.ada_features || 'ADA Accessible'), b.reservable === false ? 0 : 1, String(b.description || ''));
      return sendJson(res, 201, { id: Number(r.lastInsertRowid) });
    }
    const facIdMatch = pathname.match(/^\/api\/v1\/facilities\/(\d+)$/);
    if (method === 'DELETE' && facIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      db.prepare('DELETE FROM facilities WHERE id = ?').run(Number(facIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/v1/staff') {
      return sendJson(res, 200, { staff: db.prepare('SELECT * FROM staff_directory ORDER BY is_elected DESC, sort_order ASC, full_name ASC').all() });
    }
    if (method === 'POST' && pathname === '/api/v1/staff') {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.full_name || !b.title || !b.department) return sendJson(res, 400, { error: 'Full name, title, and department are required.' });
      const r = db.prepare('INSERT INTO staff_directory (full_name, title, department, email, phone, office_location, is_elected, bio) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(String(b.full_name).trim(), String(b.title).trim(), String(b.department).trim(), String(b.email || ''), String(b.phone || ''), String(b.office_location || 'City Hall'), b.is_elected ? 1 : 0, String(b.bio || ''));
      return sendJson(res, 201, { id: Number(r.lastInsertRowid) });
    }
    const staffIdMatch = pathname.match(/^\/api\/v1\/staff\/(\d+)$/);
    if (method === 'DELETE' && staffIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      db.prepare('DELETE FROM staff_directory WHERE id = ?').run(Number(staffIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/v1/resources') {
      return sendJson(res, 200, { resources: db.prepare('SELECT * FROM resources ORDER BY category ASC, title ASC').all() });
    }
    if (method === 'POST' && pathname === '/api/v1/resources') {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.title || !b.description) return sendJson(res, 400, { error: 'Title and description are required.' });
      const safeResourceUrl = sanitizeSafeUrl(b.url_or_path || '', { relativeOnlyInDemo: false });
      const r = db.prepare('INSERT INTO resources (title, category, department, resource_type, description, url_or_path, html_accessible_summary, tags) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .run(String(b.title).trim(), String(b.category || 'General'), String(b.department || 'Administration'), String(b.resource_type || 'Document'), String(b.description).trim(), safeResourceUrl, String(b.html_accessible_summary || ''), String(b.tags || ''));
      return sendJson(res, 201, { id: Number(r.lastInsertRowid) });
    }
    const resIdMatch = pathname.match(/^\/api\/v1\/resources\/(\d+)$/);
    if (method === 'DELETE' && resIdMatch) {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      db.prepare('DELETE FROM resources WHERE id = ?').run(Number(resIdMatch[1]));
      return sendJson(res, 200, { ok: true });
    }

    // ==================== DYNAMIC FORMS (GovWeb Forms / OpenForms) ====================
    if (method === 'GET' && pathname === '/api/v1/forms') {
      const forms = db.prepare(`
        SELECT f.*, (SELECT COUNT(*) FROM form_submissions s WHERE s.form_id = f.id) AS submission_count
        FROM forms f WHERE f.active = 1 ORDER BY f.title ASC
      `).all().map((f) => ({ ...f, fields: JSON.parse(f.fields_json || '[]') }));
      return sendJson(res, 200, { forms });
    }

    if (method === 'POST' && pathname === '/api/v1/forms') {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.title || !Array.isArray(b.fields) || !b.fields.length) {
        return sendJson(res, 400, { error: 'Form title and at least one field definition are required.' });
      }
      const slug = slugify(b.slug || b.title);
      const r = db.prepare('INSERT INTO forms (slug, title, department, description, fields_json, active) VALUES (?, ?, ?, ?, ?, 1)')
        .run(slug, String(b.title).trim(), String(b.department || 'Administration'), String(b.description || ''), JSON.stringify(b.fields));
      logAudit(db, session.user.full_name, session.user.role, 'CREATE_FORM', 'form', slug, b.title);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), slug });
    }

    const formSubmitMatch = pathname.match(/^\/api\/v1\/forms\/([^/]+)\/submit$/);
    if (method === 'POST' && formSubmitMatch) {
      let formSlug;
      try { formSlug = decodeURIComponent(formSubmitMatch[1]); } catch { return sendJson(res, 400, { error: 'Invalid form identifier encoding.' }); }
      const form = db.prepare("SELECT * FROM forms WHERE slug = ? AND active = 1").get(formSlug);
      if (!form) return sendJson(res, 404, { error: 'Form not found' });
      const b = await readJsonBody(req);
      if (b.website_hp) return sendJson(res, 200, { ok: true });
      const refCode = nextCode(db, 'form_submissions', 'reference_code', 'FRM');
      const r = db.prepare('INSERT INTO form_submissions (form_id, reference_code, submitter_name, submitter_email, data_json) VALUES (?, ?, ?, ?, ?)')
        .run(form.id, refCode, String(b.submitter_name || '').trim(), String(b.submitter_email || '').trim(), JSON.stringify(b.data || {}));
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), reference_code: refCode });
    }

    if (method === 'GET' && pathname === '/api/v1/form-submissions') {
      const session = requireStaff(req, res, db, 'department_lead', false);
      if (!session) return;
      const rows = db.prepare('SELECT s.*, f.title AS form_title, f.department FROM form_submissions s JOIN forms f ON f.id = s.form_id ORDER BY s.created_at DESC').all()
        .map((r) => ({ ...r, data: JSON.parse(r.data_json || '{}') }));
      return sendJson(res, 200, { submissions: rows });
    }

    const formSubIdMatch = pathname.match(/^\/api\/v1\/form-submissions\/(\d+)$/);
    if (method === 'PATCH' && formSubIdMatch) {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const b = await readJsonBody(req);
      const status = ['new', 'in_review', 'completed', 'archived'].includes(b.status) ? b.status : 'in_review';
      db.prepare('UPDATE form_submissions SET status = ? WHERE id = ?').run(status, Number(formSubIdMatch[1]));
      return sendJson(res, 200, { ok: true, status });
    }

    // ==================== 311 CITIZEN SERVICE REQUESTS (govService) ====================
    if (method === 'GET' && pathname === '/api/v1/service-requests') {
      const session = getSessionFromRequest(req, db);
      const ticket = (urlObj.searchParams.get('ticket') || '').trim().toUpperCase();
      if (ticket) {
        const row = db.prepare('SELECT id, ticket_code, category, title, description, location_address, department, priority, status, staff_notes, created_at, updated_at FROM service_requests WHERE UPPER(ticket_code) = ?').get(ticket);
        if (!row) return sendJson(res, 404, { error: `Ticket ${ticket} not found.` });
        return sendJson(res, 200, { request: row });
      }
      const rows = session
        ? db.prepare('SELECT * FROM service_requests ORDER BY created_at DESC').all()
        : db.prepare('SELECT id, ticket_code, category, title, location_address, department, priority, status, staff_notes, created_at, updated_at FROM service_requests ORDER BY created_at DESC LIMIT 25').all();
      return sendJson(res, 200, { requests: rows });
    }

    if (method === 'POST' && pathname === '/api/v1/service-requests') {
      const b = await readJsonBody(req);
      if (b.website_hp) return sendJson(res, 200, { ok: true });
      if (!b.category || !b.title || !b.description || !b.location_address || !b.reporter_name) {
        return sendJson(res, 400, { error: 'Category, title, description, location address, and your name are required.' });
      }
      const ticketCode = nextCode(db, 'service_requests', 'ticket_code', 'SR');
      const deptMap = {
        'Streets & Potholes': 'Public Works',
        'Streetlights & Signals': 'Public Works',
        'Water & Sewer': 'Public Works',
        'Sanitation & Recycling': 'Public Works',
        'Parks & Trails': 'Parks & Recreation',
        'Code Enforcement': 'Community Development',
        'Website / ADA Barrier': 'Information Technology'
      };
      const dept = deptMap[b.category] || 'Public Works';
      const priority = ['low', 'normal', 'high', 'urgent'].includes(b.priority) ? b.priority : 'normal';
      const r = db.prepare(`
        INSERT INTO service_requests (ticket_code, category, title, description, location_address, department, priority, reporter_name, reporter_email, reporter_phone)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(ticketCode, String(b.category), String(b.title).trim(), String(b.description).trim(), String(b.location_address).trim(), dept, priority, String(b.reporter_name).trim(), String(b.reporter_email || '').trim(), String(b.reporter_phone || '').trim());
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), ticket_code: ticketCode, department: dept, status: 'submitted' });
    }

    const srIdMatch = pathname.match(/^\/api\/v1\/service-requests\/(\d+)$/);
    if (method === 'PATCH' && srIdMatch) {
      const session = requireStaff(req, res, db, 'department_lead');
      if (!session) return;
      const id = Number(srIdMatch[1]);
      const existing = db.prepare('SELECT * FROM service_requests WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'Service request not found' });
      const b = await readJsonBody(req);
      const status = ['submitted', 'assigned', 'in_progress', 'resolved', 'closed'].includes(b.status) ? b.status : existing.status;
      db.prepare("UPDATE service_requests SET status = ?, department = ?, priority = ?, staff_notes = ?, updated_at = datetime('now') WHERE id = ?")
        .run(status, b.department ?? existing.department, b.priority ?? existing.priority, b.staff_notes ?? existing.staff_notes, id);
      logAudit(db, session.user.full_name, session.user.role, 'UPDATE_311', 'service_request', existing.ticket_code, `status=${status}`);
      return sendJson(res, 200, { ok: true, status });
    }

    // ==================== FOIA / PUBLIC RECORDS ====================
    if (method === 'GET' && pathname === '/api/v1/foia') {
      const session = getSessionFromRequest(req, db);
      const tracking = (urlObj.searchParams.get('tracking') || '').trim().toUpperCase();
      if (tracking) {
        const row = db.prepare('SELECT tracking_code, department, subject, due_date, status, response_notes, is_public_release, created_at, updated_at FROM foia_requests WHERE UPPER(tracking_code) = ?').get(tracking);
        if (!row) return sendJson(res, 404, { error: `FOIA request ${tracking} not found.` });
        return sendJson(res, 200, { request: row });
      }
      const rows = session
        ? db.prepare('SELECT * FROM foia_requests ORDER BY created_at DESC').all()
        : db.prepare('SELECT tracking_code, department, subject, due_date, status, response_notes, created_at FROM foia_requests WHERE is_public_release = 1 ORDER BY created_at DESC').all();
      return sendJson(res, 200, { requests: rows });
    }

    if (method === 'POST' && pathname === '/api/v1/foia') {
      const b = await readJsonBody(req);
      if (b.website_hp) return sendJson(res, 200, { ok: true });
      if (!b.requester_name || !b.requester_email || !b.subject || !b.details) {
        return sendJson(res, 400, { error: 'Name, email, subject, and record details are required.' });
      }
      const code = nextCode(db, 'foia_requests', 'tracking_code', 'FOIA');
      const dueDate = addBusinessDays(new Date(), 5); // 5 business day statutory SLA
      const r = db.prepare(`
        INSERT INTO foia_requests (tracking_code, requester_name, requester_email, department, subject, details, due_date)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(code, String(b.requester_name).trim(), String(b.requester_email).trim(), String(b.department || 'City Clerk'), String(b.subject).trim(), String(b.details).trim(), dueDate);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), tracking_code: code, due_date: dueDate, status: 'received' });
    }

    const foiaIdMatch = pathname.match(/^\/api\/v1\/foia\/(\d+)$/);
    if (method === 'PATCH' && foiaIdMatch) {
      const session = requireStaff(req, res, db, 'clerk');
      if (!session) return;
      const id = Number(foiaIdMatch[1]);
      const existing = db.prepare('SELECT * FROM foia_requests WHERE id = ?').get(id);
      if (!existing) return sendJson(res, 404, { error: 'FOIA request not found' });
      const b = await readJsonBody(req);
      const status = ['received', 'gathering', 'legal_review', 'fulfilled', 'denied'].includes(b.status) ? b.status : existing.status;
      const pubRel = b.is_public_release !== undefined ? (b.is_public_release ? 1 : 0) : existing.is_public_release;
      db.prepare("UPDATE foia_requests SET status = ?, response_notes = ?, is_public_release = ?, updated_at = datetime('now') WHERE id = ?")
        .run(status, b.response_notes ?? existing.response_notes, pubRel, id);
      logAudit(db, session.user.full_name, session.user.role, 'UPDATE_FOIA', 'foia_request', existing.tracking_code, `status=${status}, public=${pubRel}`);
      return sendJson(res, 200, { ok: true, status });
    }

    // ==================== govDelivery / "Looped In" COMMUNICATIONS ====================
    if (method === 'GET' && pathname === '/api/v1/subscriptions/topics') {
      const topics = db.prepare('SELECT * FROM subscription_topics ORDER BY id ASC').all();
      return sendJson(res, 200, { topics });
    }

    if (method === 'POST' && pathname === '/api/v1/subscriptions') {
      const b = await readJsonBody(req);
      const email = String(b.email || '').trim();
      const phone = String(b.phone || '').trim();
      const topics = Array.isArray(b.topics) ? b.topics.map(String) : [];
      if ((!email && !phone) || !topics.length) {
        return sendJson(res, 400, { error: 'Provide an email address or mobile phone number and select at least one topic.' });
      }
      const channel = email && phone ? 'both' : (phone ? 'sms' : 'email');
      const token = crypto.randomBytes(12).toString('hex');
      const r = db.prepare('INSERT INTO subscribers (email, phone, channel, topics_json, unsubscribe_token) VALUES (?, ?, ?, ?, ?)')
        .run(email || null, phone || null, channel, JSON.stringify(topics), token);
      return sendJson(res, 201, { id: Number(r.lastInsertRowid), channel, topics, unsubscribe_token: token });
    }

    if (method === 'GET' && pathname === '/api/v1/subscribers') {
      const session = requireStaff(req, res, db, 'editor', false);
      if (!session) return;
      const rows = db.prepare('SELECT id, email, phone, channel, topics_json, created_at FROM subscribers ORDER BY created_at DESC').all()
        .map((r) => ({ ...r, topics: JSON.parse(r.topics_json || '[]') }));
      return sendJson(res, 200, { subscribers: rows });
    }

    if (method === 'GET' && pathname === '/api/v1/broadcasts') {
      const session = requireStaff(req, res, db, 'department_lead', false);
      if (!session) return;
      const broadcasts = db.prepare('SELECT * FROM broadcasts ORDER BY created_at DESC LIMIT 50').all();
      return sendJson(res, 200, { broadcasts });
    }

    if (method === 'POST' && pathname === '/api/v1/broadcasts') {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      const b = await readJsonBody(req);
      if (!b.topic_slug || !b.subject || !b.body) return sendJson(res, 400, { error: 'Topic, subject, and message body are required.' });
      const channel = ['email', 'sms', 'both'].includes(b.channel) ? b.channel : 'email';
      const result = dispatchTopicBroadcast(db, {
        topicSlug: String(b.topic_slug),
        subject: String(b.subject).trim(),
        body: String(b.body).trim(),
        channel,
        sentBy: session.user.full_name
      });
      logAudit(db, session.user.full_name, session.user.role, 'SEND_BROADCAST', 'broadcast', result.id, `Topic ${b.topic_slug} -> ${result.recipients} subscribers`);
      return sendJson(res, 201, result);
    }

    // ==================== AUDIT LOG ====================
    if (method === 'GET' && pathname === '/api/v1/audit-log') {
      const session = requireStaff(req, res, db, 'department_lead', false);
      if (!session) return;
      const entries = db.prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 100').all();
      return sendJson(res, 200, { entries });
    }

    // ==================== ZERO-LOCK-IN PORTABILITY, GCP & SHAREPOINT ====================
    if (method === 'GET' && pathname === '/api/v1/export/json') {
      const archive = exportFullJson(db);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="civicpulse-open-data-archive.json"'
      });
      return res.end(JSON.stringify(archive, null, 2));
    }

    const csvMatch = pathname.match(/^\/api\/v1\/export\/csv\/([a-z_]+)$/);
    if (method === 'GET' && csvMatch) {
      const mod = csvMatch[1];
      const allowedPublic = {
        bids: 'SELECT bid_number, title, department, category, estimated_value, open_date, close_date, status, awarded_vendor FROM bids',
        jobs: 'SELECT job_code, title, department, employment_type, salary_range, location, close_date, status FROM jobs',
        meetings: 'SELECT id, body_name, title, meeting_date, start_time, location, status FROM meetings',
        staff: 'SELECT full_name, title, department, email, phone, office_location, is_elected FROM staff_directory',
        facilities: 'SELECT name, facility_type, address, hours, phone, amenities, ada_features, reservable FROM facilities',
        resources: 'SELECT title, category, department, resource_type, description, url_or_path FROM resources',
        service_requests: 'SELECT ticket_code, category, title, location_address, department, priority, status, created_at FROM service_requests',
        foia_requests: 'SELECT tracking_code, department, subject, due_date, status, is_public_release, created_at FROM foia_requests WHERE is_public_release = 1'
      };
      const sql = allowedPublic[mod];
      if (!sql) return sendJson(res, 400, { error: `Unknown CSV module "${mod}". Valid: ${Object.keys(allowedPublic).join(', ')}` });
      const csv = toCsv(db.prepare(sql).all());
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="civicpulse-${mod}.csv"`
      });
      return res.end(csv);
    }

    if (method === 'POST' && pathname === '/api/v1/export/static') {
      const session = requireStaff(req, res, db, 'editor');
      if (!session) return;
      if (isDemoMode()) {
        return sendJson(res, 200, {
          outDir: '(isolated demo mode — host disk write skipped)',
          fileCount: 29,
          files: ['index.html', 'meetings.html', 'news.html', 'bids.html', 'jobs.html', 'open-data.json', '...23 CMS pages']
        });
      }
      const outDir = path.join(ROOT_DIR, 'dist-static');
      const result = exportStaticSite(db, outDir);
      logAudit(db, session.user.full_name, session.user.role, 'EXPORT_STATIC_SITE', 'portability', 'dist-static', `Generated ${result.fileCount} static HTML/JSON files`);
      return sendJson(res, 200, result);
    }

    if (method === 'GET' && pathname === '/api/v1/integrations/sharepoint-plan') {
      const settings = getSettingsMap(db);
      const plan = buildSharePointSyncPlan(db, { siteUrl: settings.sharepoint_site_url });
      return sendJson(res, 200, plan);
    }

    if (method === 'POST' && pathname === '/api/v1/demo/reset') {
      const session = requireStaff(req, res, db, 'admin');
      if (!session) return;
      if (!isDemoMode()) return sendJson(res, 400, { error: 'Server is not running in DEMO_MODE.' });
      const resReset = resetDemoDatabase();
      return sendJson(res, 200, { ok: true, resetAt: resReset.resetAt });
    }

    // ==================== OPTIONAL STANDALONE LEGISLATIVE ARCHIVE VAULT ====================
    const archiveVaultDir = process.env.CIVICPULSE_ARCHIVE_DIR || path.join(ROOT_DIR, 'data', 'archive-vault');
    if (method === 'GET' && pathname === '/api/v1/archive/granicus') {
      const summaryPath = path.join(archiveVaultDir, 'archive-summary.json');
      if (!fs.existsSync(summaryPath)) {
        return sendJson(res, 200, { available: false, message: 'No external legislative archive vault configured.' });
      }
      const summary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
      return sendJson(res, 200, {
        available: true,
        vaultPath: isDemoMode() ? '(isolated read-only archive vault)' : archiveVaultDir,
        summary,
        downloads: [
          { label: 'All Archived Meetings (CSV)', url: '/api/v1/archive/granicus/file/meetings-all.csv' },
          { label: 'All Archived Meetings (JSON)', url: '/api/v1/archive/granicus/file/meetings-all.json' },
          { label: 'All Agenda Items (CSV)', url: '/api/v1/archive/granicus/file/agenda-items-all.csv' },
          { label: 'All Agenda Items (JSON)', url: '/api/v1/archive/granicus/file/agenda-items-all.json' },
          { label: 'Full Legislative Dossiers & Staff Reports (JSON)', url: '/api/v1/archive/granicus/file/legislative-files.json' },
          { label: 'All Document Links Manifest (CSV)', url: '/api/v1/archive/granicus/file/documents-manifest.csv' },
          { label: 'All Document Links Manifest (JSON)', url: '/api/v1/archive/granicus/file/documents-manifest.json' },
          { label: 'Governing Boards & Commissions (JSON)', url: '/api/v1/archive/granicus/file/boards.json' }
        ]
      });
    }

    const archFileMatch = pathname.match(/^\/api\/v1\/archive\/granicus\/file\/([a-z0-9._-]+)$/);
    if (method === 'GET' && archFileMatch) {
      const allowed = new Set([
        'archive-summary.json', 'boards.json', 'meetings-all.json', 'meetings-all.csv',
        'agenda-items-all.json', 'agenda-items-all.csv', 'legislative-files.json',
        'documents-manifest.json', 'documents-manifest.csv'
      ]);
      const fname = archFileMatch[1];
      const fullPath = path.join(archiveVaultDir, fname);
      if (!allowed.has(fname) || !fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
        return sendJson(res, 404, { error: 'Archive file not found' });
      }
      const ct = fname.endsWith('.csv') ? 'text/csv; charset=utf-8' : 'application/json; charset=utf-8';
      res.writeHead(200, { 'Content-Type': ct, 'Content-Disposition': `attachment; filename="civicpulse-archive-${fname}"` });
      const stream = fs.createReadStream(fullPath);
      stream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
      return stream.pipe(res);
    }

    const archPdfMatch = pathname.match(/^\/api\/v1\/archive\/granicus\/pdf\/(.+)$/);
    if (method === 'GET' && archPdfMatch) {
      let rel;
      try {
        rel = decodeURIComponent(archPdfMatch[1]);
      } catch {
        return sendJson(res, 400, { error: 'Invalid path encoding' });
      }
      if (!rel || rel.includes('\0') || rel.includes('\\') || rel.includes(':') || !rel.toLowerCase().endsWith('.pdf')) {
        return sendJson(res, 404, { error: 'Local archived PDF not found' });
      }
      const pdfRoot = path.resolve(archiveVaultDir, 'pdfs');
      if (!fs.existsSync(pdfRoot)) return sendJson(res, 404, { error: 'Local archived PDF not found' });
      const pdfRootReal = fs.realpathSync(pdfRoot);
      const fullPath = path.resolve(archiveVaultDir, rel.replace(/^\/+/, ''));
      if (!fs.existsSync(fullPath)) return sendJson(res, 404, { error: 'Local archived PDF not found' });
      let realFile;
      try {
        realFile = fs.realpathSync(fullPath);
      } catch {
        return sendJson(res, 404, { error: 'Local archived PDF not found' });
      }
      const normFile = process.platform === 'win32' ? realFile.toLowerCase() : realFile;
      const normRoot = process.platform === 'win32' ? pdfRootReal.toLowerCase() : pdfRootReal;
      if (!normFile.startsWith(normRoot + path.sep) || !fs.statSync(realFile).isFile()) {
        return sendJson(res, 404, { error: 'Local archived PDF not found' });
      }
      res.writeHead(200, {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `inline; filename="${path.basename(realFile).replace(/[^a-zA-Z0-9._-]/g, '_')}"`
      });
      const stream = fs.createReadStream(realFile);
      stream.on('error', () => { if (!res.headersSent) res.writeHead(500); res.end(); });
      return stream.pipe(res);
    }

    if (method === 'GET' && pathname === '/api/v1/integrations/gcp-blueprint') {
      const settings = getSettingsMap(db);
      const project = settings.gcp_project || 'civic-falls-gov-prod';
      const region = settings.gcp_region || 'us-central1';
      const legacyAnnual = Number(settings.legacy_cms_cost_annual || 58000);
      const cloudAnnual = Number(settings.opengovweb_cloud_cost_annual || 420);
      return sendJson(res, 200, {
        project,
        region,
        deployCommand: `gcloud builds submit --config cloudbuild.yaml --project=${project} --substitutions=_REGION=${region},_SERVICE=civicpulse`,
        staticFailoverCommand: `npm run export:static && gcloud storage rsync -r ./dist-static gs://${project}-civicpulse-static-failover`,
        terraformDir: 'deploy/gcp/main.tf',
        costComparison: {
          legacyProprietaryAnnualUsd: legacyAnnual,
          civicPulseGcpAnnualUsd: cloudAnnual,
          annualSavingsUsd: Math.max(0, legacyAnnual - cloudAnnual),
          fiveYearSavingsUsd: Math.max(0, (legacyAnnual - cloudAnnual) * 5),
          breakdown: [
            { service: 'Cloud Run (Scale-to-Zero Serverless Node.js)', monthlyUsd: 12 },
            { service: 'Cloud Storage + Cloud CDN (Assets & Static Failover)', monthlyUsd: 5 },
            { service: 'Cloud SQL / Persistent Disk Backups', monthlyUsd: 15 },
            { service: 'Cloud Pub/Sub + SendGrid/SES Notifications', monthlyUsd: 3 }
          ]
        }
      });
    }

    return sendJson(res, 404, { error: `API route not found: ${method} ${pathname}` });
  } catch (err) {
    const status = err.status || (String(err.message || '').includes('UNIQUE constraint') ? 409 : 500);
    const msg = (status === 500 && isDemoMode()) ? 'Internal server error' : (err.message || 'Internal Server Error');
    return sendJson(res, status, { error: msg });
  }
}
