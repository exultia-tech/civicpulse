/**
 * Zero-Lock-In Portable Exporter & Cloud/SharePoint Interoperability Engine.
 * Exports full JSON data archives, CSV datasets, Static HTML snapshots (for GCS/Cloud CDN/GitHub Pages),
 * and Microsoft SharePoint Online / Graph API List & Document Library Sync Manifests.
 */

import fs from 'node:fs';
import path from 'node:path';
import { escapeHtml } from './sanitizer.mjs';

const EXPORT_QUERIES = {
  site_settings: 'SELECT * FROM site_settings',
  menu_items: 'SELECT * FROM menu_items',
  pages: "SELECT * FROM pages WHERE status = 'published'",
  page_revisions: 'SELECT id, page_id, version_num, title, status, editor_name, change_note, created_at FROM page_revisions',
  alerts: 'SELECT * FROM alerts',
  news_releases: "SELECT * FROM news_releases WHERE status = 'published'",
  meetings: 'SELECT * FROM meetings',
  agenda_items: 'SELECT * FROM agenda_items',
  public_comments: 'SELECT id, meeting_id, agenda_item_id, citizen_name, position, comment_text, approved, created_at FROM public_comments WHERE approved = 1',
  calendar_events: 'SELECT * FROM calendar_events',
  bids: 'SELECT * FROM bids',
  jobs: 'SELECT * FROM jobs',
  facilities: 'SELECT * FROM facilities',
  staff_directory: 'SELECT * FROM staff_directory',
  resources: 'SELECT * FROM resources',
  forms: 'SELECT * FROM forms WHERE active = 1',
  service_requests: 'SELECT id, ticket_code, category, title, description, location_address, department, priority, status, staff_notes, created_at, updated_at FROM service_requests',
  foia_requests: 'SELECT id, tracking_code, department, subject, due_date, status, response_notes, is_public_release, created_at, updated_at FROM foia_requests WHERE is_public_release = 1',
  subscription_topics: 'SELECT * FROM subscription_topics',
  broadcasts: 'SELECT * FROM broadcasts'
};

export function exportFullJson(db) {
  const payload = {
    schema: 'civicpulse-portable-archive/v1',
    license: 'Open Data / Public Domain',
    exportedAt: new Date().toISOString(),
    tables: {}
  };
  for (const [table, sql] of Object.entries(EXPORT_QUERIES)) {
    payload.tables[table] = db.prepare(sql).all();
  }
  return payload;
}

export function toCsv(rows = []) {
  if (!rows.length) return '';
  const headers = Object.keys(rows[0]);
  const escapeCell = (val) => {
    const s = val == null ? '' : String(val);
    if (/[",\r\n]/.test(s)) return `"${s.replaceAll('"', '""')}"`;
    return s;
  };
  return [
    headers.map(escapeCell).join(','),
    ...rows.map((r) => headers.map((h) => escapeCell(r[h])).join(','))
  ].join('\r\n') + '\r\n';
}

export function buildSharePointSyncPlan(db, config = {}) {
  const siteUrl = config.siteUrl || process.env.SHAREPOINT_SITE_URL || 'https://civicfalls.sharepoint.com/sites/PublicPortal';
  const tenantId = config.tenantId || process.env.AZURE_TENANT_ID || '<your-entra-tenant-id>';

  const pages = db.prepare("SELECT id, slug, title, department, status, summary, updated_at FROM pages WHERE status = 'published'").all();
  const meetings = db.prepare('SELECT id, body_name, title, meeting_date, status, location FROM meetings').all();
  const resources = db.prepare('SELECT id, title, category, department, resource_type, url_or_path FROM resources').all();
  const staff = db.prepare('SELECT id, full_name, title, department, email, phone FROM staff_directory').all();
  const bids = db.prepare('SELECT id, bid_number, title, department, close_date, status FROM bids').all();

  return {
    connector: 'Microsoft Graph / SharePoint Online Sync',
    mode: config.live ? 'live' : 'dry-run',
    generatedAt: new Date().toISOString(),
    target: {
      tenantId,
      siteUrl,
      graphBase: 'https://graph.microsoft.com/v1.0/sites/{site-id}'
    },
    listsAndLibraries: [
      {
        sourceModule: 'CMS Pages (govAccess)',
        sharePointTarget: 'Site Pages Library (/SitePages)',
        graphEndpoint: 'POST /sites/{site-id}/pages',
        recordCount: pages.length,
        samplePayload: pages.slice(0, 2).map((p) => ({
          name: `${p.slug}.aspx`,
          title: p.title,
          pageLayout: 'article',
          description: p.summary,
          fields: { Department: p.department, CivicPulseSlug: p.slug }
        }))
      },
      {
        sourceModule: 'Agendas & Minutes (govMeetings)',
        sharePointTarget: 'Public Meetings List (/Lists/PublicMeetings)',
        graphEndpoint: 'POST /sites/{site-id}/lists/{list-id}/items',
        recordCount: meetings.length,
        samplePayload: meetings.slice(0, 2).map((m) => ({
          fields: {
            Title: m.title,
            GoverningBody: m.body_name,
            MeetingDate: m.meeting_date,
            Status: m.status,
            Location: m.location
          }
        }))
      },
      {
        sourceModule: 'Resource & Document Center',
        sharePointTarget: 'Public Documents Library (/Shared Documents/Public)',
        graphEndpoint: 'PUT /sites/{site-id}/drive/root:/Public/{filename}:/content',
        recordCount: resources.length,
        samplePayload: resources.slice(0, 2)
      },
      {
        sourceModule: 'Staff & Elected Officials Directory',
        sharePointTarget: 'Staff Directory List (/Lists/StaffDirectory)',
        graphEndpoint: 'POST /sites/{site-id}/lists/{list-id}/items',
        recordCount: staff.length,
        samplePayload: staff.slice(0, 2)
      },
      {
        sourceModule: 'Procurement Bids & RFPs',
        sharePointTarget: 'Procurement Solicitations List (/Lists/BidsRFPs)',
        graphEndpoint: 'POST /sites/{site-id}/lists/{list-id}/items',
        recordCount: bids.length,
        samplePayload: bids.slice(0, 2)
      }
    ],
    totalRecordsMapped: pages.length + meetings.length + resources.length + staff.length + bids.length
  };
}

export function exportStaticSite(db, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const settings = Object.fromEntries(db.prepare('SELECT key, value FROM site_settings').all().map((r) => [r.key, r.value]));
  const pages = db.prepare("SELECT * FROM pages WHERE status = 'published' ORDER BY title").all();
  const news = db.prepare("SELECT * FROM news_releases WHERE status = 'published' ORDER BY published_at DESC").all();
  const meetings = db.prepare('SELECT * FROM meetings ORDER BY meeting_date DESC').all();
  const bids = db.prepare('SELECT * FROM bids ORDER BY close_date DESC').all();
  const jobs = db.prepare('SELECT * FROM jobs ORDER BY close_date DESC').all();

  const cityName = settings.site_name || 'City of Civic Falls';
  const wrap = (title, body) => `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} | ${escapeHtml(cityName)}</title>
  <style>
    body{font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#111827;max-width:60rem;margin:0 auto;padding:1.5rem;}
    header{border-bottom:3px solid #003366;padding-bottom:1rem;margin-bottom:2rem;}
    nav a{margin-right:1rem;color:#004488;font-weight:600;}
    footer{margin-top:3rem;padding-top:1rem;border-top:1px solid #d1d5db;font-size:.9rem;color:#4b5563;}
    table{width:100%;border-collapse:collapse;margin:1rem 0;}
    th,td{border:1px solid #d1d5db;padding:.5rem;text-align:left;}
    th{background:#f3f4f6;}
  </style>
</head>
<body>
  <header>
    <p><strong>${escapeHtml(cityName)}</strong> — Static Open-Data Failover Snapshot</p>
    <nav aria-label="Primary"><a href="index.html">Home</a> <a href="meetings.html">Meetings</a> <a href="news.html">News</a> <a href="bids.html">Bids</a> <a href="jobs.html">Jobs</a></nav>
  </header>
  <main><h1>${escapeHtml(title)}</h1>${body}</main>
  <footer>Generated by CivicPulse (MIT Open Source) on ${new Date().toISOString()} — Ready for Google Cloud Storage, Cloud CDN, or SharePoint static hosting.</footer>
</body>
</html>`;

  const written = [];
  const write = (rel, content) => {
    const full = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, 'utf8');
    written.push(rel);
  };

  write('index.html', wrap(cityName, `
    <p>${escapeHtml(settings.tagline || '')}</p>
    <h2>Published Pages</h2>
    <ul>${pages.map((p) => `<li><a href="pages/${encodeURIComponent(p.slug)}.html">${escapeHtml(p.title)}</a> — ${escapeHtml(p.summary)}</li>`).join('')}</ul>
  `));

  for (const p of pages) {
    write(`pages/${p.slug}.html`, wrap(p.title, `<p><em>Department: ${escapeHtml(p.department)}</em></p>${p.content_html}`));
  }

  write('news.html', wrap('News Releases', news.map((n) => `<article><h2>${escapeHtml(n.title)}</h2><p>${escapeHtml(n.summary)}</p>${n.body_html}</article>`).join('<hr>')));
  write('meetings.html', wrap('Public Meetings & Agendas', `<table><caption>Public Meetings</caption><thead><tr><th scope="col">Date</th><th scope="col">Body</th><th scope="col">Meeting</th><th scope="col">Status</th></tr></thead><tbody>${meetings.map((m) => `<tr><td>${escapeHtml(m.meeting_date)}</td><td>${escapeHtml(m.body_name)}</td><td>${escapeHtml(m.title)}</td><td>${escapeHtml(m.status)}</td></tr>`).join('')}</tbody></table>`));
  write('bids.html', wrap('Bids & RFPs', `<table><caption>Procurement Solicitations</caption><thead><tr><th scope="col">Number</th><th scope="col">Title</th><th scope="col">Department</th><th scope="col">Closes</th><th scope="col">Status</th></tr></thead><tbody>${bids.map((b) => `<tr><td>${escapeHtml(b.bid_number)}</td><td>${escapeHtml(b.title)}</td><td>${escapeHtml(b.department)}</td><td>${escapeHtml(b.close_date)}</td><td>${escapeHtml(b.status)}</td></tr>`).join('')}</tbody></table>`));
  write('jobs.html', wrap('Careers & Job Openings', `<table><caption>Open Positions</caption><thead><tr><th scope="col">Code</th><th scope="col">Title</th><th scope="col">Department</th><th scope="col">Salary</th><th scope="col">Closes</th></tr></thead><tbody>${jobs.map((j) => `<tr><td>${escapeHtml(j.job_code)}</td><td>${escapeHtml(j.title)}</td><td>${escapeHtml(j.department)}</td><td>${escapeHtml(j.salary_range)}</td><td>${escapeHtml(j.close_date)}</td></tr>`).join('')}</tbody></table>`));
  write('open-data.json', JSON.stringify(exportFullJson(db), null, 2));

  return { outDir, fileCount: written.length, files: written };
}
