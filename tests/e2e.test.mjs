import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Use an isolated temporary SQLite database for automated tests
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'civicpulse-test-'));
process.env.CIVICPULSE_DB = path.join(tmpDir, 'test.sqlite');

const { createAppServer } = await import('../src/server.mjs');
const { closeDb } = await import('../src/db/schema.mjs');

let server;
let baseUrl;
let adminCookie = '';
let adminCsrf = '';

async function req(urlPath, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (opts.auth && adminCookie) headers.Cookie = adminCookie;
  if (opts.csrf && adminCsrf) headers['X-CSRF-Token'] = adminCsrf;
  const res = await fetch(`${baseUrl}${urlPath}`, { ...opts, headers });
  const ct = res.headers.get('content-type') || '';
  const body = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, headers: res.headers, body };
}

describe('CivicPulse End-to-End Test Suite', () => {
  before(async () => {
    server = createAppServer();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('serves Citizen Portal HTML, Admin Studio HTML, and security headers', async () => {
    const portal = await req('/');
    assert.equal(portal.status, 200);
    assert.match(portal.body, /City of Civic Falls/);
    assert.match(portal.body, /Skip to main content/);
    assert.ok(portal.headers.get('content-security-policy'));

    const admin = await req('/admin');
    assert.equal(admin.status, 200);
    assert.match(admin.body, /CivicPulse Studio/);
  });

  it('exposes OpenAPI 3.1 spec, bootstrap data, and unified civic search', async () => {
    const health = await req('/api/v1/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'ok');

    const openapi = await req('/api/v1/openapi.json');
    assert.equal(openapi.status, 200);
    assert.equal(openapi.body.openapi, '3.1.0');

    const boot = await req('/api/v1/bootstrap');
    assert.equal(boot.status, 200);
    assert.ok(boot.body.menus.length >= 10);
    assert.ok(boot.body.alerts.length >= 1);

    const search = await req('/api/v1/search?q=water');
    assert.equal(search.status, 200);
    assert.ok(search.body.count >= 3);
  });

  it('generates valid RSS 2.0 XML and RFC 5545 iCalendar (.ics) feeds', async () => {
    const newsRss = await req('/feeds/news.xml');
    assert.equal(newsRss.status, 200);
    assert.match(newsRss.body, /<rss version="2.0"/);

    const calIcs = await req('/feeds/calendar.ics');
    assert.equal(calIcs.status, 200);
    assert.match(calIcs.body, /BEGIN:VCALENDAR/);
    assert.match(calIcs.body, /BEGIN:VEVENT/);
  });

  it('handles citizen submissions: 311 Service Request, FOIA, Dynamic Form, Public Comment, Bid, Job, Community Alerts', async () => {
    // 311 Ticket + Tracking Lookup
    const sr = await req('/api/v1/service-requests', {
      method: 'POST',
      body: JSON.stringify({
        category: 'Streets & Potholes',
        title: 'Cracked curb ramp on 5th Ave',
        description: 'Concrete curb ramp needs ADA repair.',
        location_address: '501 Main St',
        reporter_name: 'Alex Civic',
        reporter_email: 'alex@example.com'
      })
    });
    assert.equal(sr.status, 201);
    assert.match(sr.body.ticket_code, /^SR-\d{4}-\d{4}$/);

    const srTrack = await req(`/api/v1/service-requests?ticket=${sr.body.ticket_code}`);
    assert.equal(srTrack.status, 200);
    assert.equal(srTrack.body.request.ticket_code, sr.body.ticket_code);

    // FOIA Request
    const foia = await req('/api/v1/foia', {
      method: 'POST',
      body: JSON.stringify({
        requester_name: 'Open Gov Reporter',
        requester_email: 'press@example.org',
        department: 'City Clerk',
        subject: 'FY2026 Road Paving Contracts',
        details: 'Copies of all municipal street paving contracts executed in 2026.'
      })
    });
    assert.equal(foia.status, 201);
    assert.match(foia.body.tracking_code, /^FOIA-\d{4}-\d{4}$/);
    assert.ok(foia.body.due_date);

    // Dynamic Form Submission
    const frm = await req('/api/v1/forms/park-pavilion-reservation/submit', {
      method: 'POST',
      body: JSON.stringify({
        submitter_name: 'Sam Rivera',
        submitter_email: 'sam@example.com',
        data: { facility: 'Riverfront Park Pavilion', event_date: '2027-02-10', attendees: '35' }
      })
    });
    assert.equal(frm.status, 201);
    assert.match(frm.body.reference_code, /^FRM-\d{4}-\d{4}$/);

    // Meeting Public Comment
    const mtgs = await req('/api/v1/meetings');
    const firstMeetingId = mtgs.body.meetings[0].id;
    const comment = await req(`/api/v1/meetings/${firstMeetingId}/comments`, {
      method: 'POST',
      body: JSON.stringify({
        citizen_name: 'Morgan Lee',
        position: 'Support',
        comment_text: 'Please adopt the open-source transparency ordinance!'
      })
    });
    assert.equal(comment.status, 201);

    // Community Alert Subscription
    const sub = await req('/api/v1/subscriptions', {
      method: 'POST',
      body: JSON.stringify({
        email: 'citizen@example.com',
        phone: '+15559990000',
        topics: ['emergency-alerts', 'city-news']
      })
    });
    assert.equal(sub.status, 201);
    assert.equal(sub.body.channel, 'both');
  });

  it('enforces authentication, CSRF protection, XSS sanitization, and WCAG 2.2 AA auditing', async () => {
    // Unauthenticated write rejected
    const unauth = await req('/api/v1/pages', { method: 'POST', body: JSON.stringify({ title: 'Fail' }) });
    assert.equal(unauth.status, 401);

    // Sign in as Admin
    const login = await req('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'CivicAdmin2026!' })
    });
    assert.equal(login.status, 200);
    adminCsrf = login.body.csrfToken;
    const setCookie = login.headers.get('set-cookie');
    assert.ok(setCookie && setCookie.includes('ogw_session='));
    adminCookie = setCookie.split(';')[0];

    // Missing CSRF token rejected
    const noCsrf = await req('/api/v1/pages', {
      method: 'POST',
      auth: true,
      csrf: false,
      body: JSON.stringify({ title: 'CSRF Test' })
    });
    assert.equal(noCsrf.status, 403);

    // Create page with XSS payload + WCAG issues -> XSS stripped & WCAG issues caught
    const created = await req('/api/v1/pages', {
      method: 'POST',
      auth: true,
      csrf: true,
      body: JSON.stringify({
        title: 'Sanitization & WCAG Verification Page',
        summary: 'Verifies server HTML sanitization and WCAG auditing.',
        department: 'Information Technology',
        status: 'published',
        content_html: '<h2>Valid Heading</h2><script>alert("xss")</script><img src="/x.png"><a href="/doc.pdf">click here</a>'
      })
    });
    assert.equal(created.status, 201);
    assert.ok(created.body.wcag.issues.length >= 1, 'WCAG scanner should flag non-descriptive link text');

    const fetched = await req(`/api/v1/pages/${created.body.slug}`);
    assert.equal(fetched.status, 200);
    assert.ok(!fetched.body.page.content_html.includes('<script>'), 'Script tag must be stripped');
    assert.ok(fetched.body.page.content_html.includes('alt=""'), 'Image must have fallback alt attribute');

    // Site-wide WCAG audit
    const siteAudit = await req('/api/v1/accessibility/audit-site', { method: 'POST', auth: true, csrf: true, body: '{}' });
    assert.equal(siteAudit.status, 200);
    assert.ok(siteAudit.body.totalItems >= 5);
  });

  it('supports zero-lock-in exports, GCP blueprint, SharePoint Graph sync plan, and community alert broadcast', async () => {
    const jsonExport = await req('/api/v1/export/json');
    assert.equal(jsonExport.status, 200);
    assert.equal(jsonExport.body.schema, 'civicpulse-portable-archive/v1');
    assert.ok(jsonExport.body.tables.pages.length >= 5);

    const csvBids = await req('/api/v1/export/csv/bids');
    assert.equal(csvBids.status, 200);
    assert.match(csvBids.body, /RFP-2026-014/);

    const spPlan = await req('/api/v1/integrations/sharepoint-plan');
    assert.equal(spPlan.status, 200);
    assert.ok(spPlan.body.totalRecordsMapped >= 10);

    const gcp = await req('/api/v1/integrations/gcp-blueprint');
    assert.equal(gcp.status, 200);
    assert.ok(gcp.body.costComparison.annualSavingsUsd > 50000);

    const bcast = await req('/api/v1/broadcasts', {
      method: 'POST',
      auth: true,
      csrf: true,
      body: JSON.stringify({
        topic_slug: 'emergency-alerts',
        subject: 'Test Drill Broadcast',
        body: 'Confirming community alert fan-out delivery.',
        channel: 'both'
      })
    });
    assert.equal(bcast.status, 201);
    assert.ok(bcast.body.recipients >= 2);
  });

  it('supports universal presets, Resident/Household CRM, program pricing, waitlist auto-promotion, bookings, and CRM segments', async () => {
    // 1. Verify universal adaptive presets (city, hoa, nonprofit)
    const presetsRes = await req('/api/v1/presets');
    assert.equal(presetsRes.status, 200);
    assert.ok(presetsRes.body.presets.city && presetsRes.body.presets.hoa && presetsRes.body.presets.nonprofit);

    // 2. Register a new verified resident account (ZIP 54321 -> auto-verified)
    const regMember = await req('/api/v1/member/register', {
      method: 'POST',
      body: JSON.stringify({
        full_name: 'Casey Park',
        email: 'casey.park@example.com',
        password: 'MyCivicPassword9!',
        street_address: '500 Main Street',
        city: 'Civic Falls',
        postal_code: '54321'
      })
    });
    assert.equal(regMember.status, 201);
    assert.equal(regMember.body.member.is_verified_resident, true);
    const memberCookie = regMember.headers.get('set-cookie').split(';')[0];
    const memberCsrf = regMember.body.csrfToken;

    const mReq = (p, o = {}) => fetch(`${baseUrl}${p}`, {
      ...o,
      headers: {
        'Content-Type': 'application/json',
        Cookie: memberCookie,
        'X-CSRF-Token': memberCsrf,
        ...(o.headers || {})
      }
    }).then(async (r) => ({ status: r.status, body: await r.json() }));

    // 3. Add a household child dependent
    const hh = await mReq('/api/v1/member/household', {
      method: 'POST',
      body: JSON.stringify({ full_name: 'Riley Park', relationship: 'Child/Dependent', birth_year: 2018 })
    });
    assert.equal(hh.status, 201);

    // 4. Register child for full small-group Swim class (AQU-2026-405 capacity=2, already 2/2 enrolled) -> automatically waitlisted!
    const progs = await req('/api/v1/programs');
    const swim = progs.body.programs.find((p) => p.code === 'AQU-2026-405');
    assert.ok(swim && swim.is_full === true);

    const waitReg = await mReq(`/api/v1/programs/${swim.id}/register`, {
      method: 'POST',
      body: JSON.stringify({ household_member_id: hh.body.id, waiver_accepted: true })
    });
    assert.equal(waitReg.status, 201);
    assert.equal(waitReg.body.status, 'waitlisted');
    assert.equal(waitReg.body.pricing_tier, 'resident');

    // 5. Staff inspects roster and cancels one confirmed seat -> waitlisted Riley Park auto-promoted to confirmed!
    const roster = await req(`/api/v1/programs/${swim.id}/roster`, { auth: true });
    assert.equal(roster.status, 200);
    const firstConfirmed = roster.body.roster.find((r) => r.status === 'confirmed');
    const cancelRes = await req(`/api/v1/registrations/${firstConfirmed.id}/cancel`, {
      method: 'POST', auth: true, csrf: true, body: '{}'
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.promoted.participant_name, 'Riley Park');

    // 6. Facility booking + double-booking conflict protection
    const facs = await req('/api/v1/facilities');
    const resFac = facs.body.facilities.find((f) => f.reservable);
    const b1 = await mReq(`/api/v1/facilities/${resFac.id}/book`, {
      method: 'POST',
      body: JSON.stringify({ booking_date: '2027-04-10', time_slot: 'Morning (8:00 AM – 12:00 PM)', event_purpose: 'Community Picnic', guest_count: 30 })
    });
    assert.equal(b1.status, 201);
    const b2 = await mReq(`/api/v1/facilities/${resFac.id}/book`, {
      method: 'POST',
      body: JSON.stringify({ booking_date: '2027-04-10', time_slot: 'Morning (8:00 AM – 12:00 PM)', event_purpose: 'Duplicate Clash', guest_count: 15 })
    });
    assert.equal(b2.status, 409);

    // 7. Member unified activity dashboard & Staff CRM 360° + Segment Broadcast
    const act = await mReq('/api/v1/member/activity');
    assert.equal(act.status, 200);
    assert.equal(act.body.household.length, 1);
    assert.equal(act.body.registrations.length, 1);
    assert.equal(act.body.registrations[0].status, 'confirmed');
    assert.equal(act.body.bookings.length, 1);

    const seg = await req('/api/v1/crm/segment-broadcast', {
      method: 'POST', auth: true, csrf: true,
      body: JSON.stringify({ segment: `program:${swim.id}`, subject: 'Pool Heater Ready', body: 'Swim class is on!', channel: 'both' })
    });
    assert.equal(seg.status, 201);
    assert.ok(seg.body.recipient_count >= 1);
  });

  it('blocks path traversal, Windows backslash/drive escapes, directory streams, bad percent-encoding, and javascript: URL injection', async () => {
    const attacks = [
      '/%2e%2e/package.json',
      '/..%5cpackage.json',
      '/css/%2e%2e/%2e%2e/package.json',
      '/C:/Windows/win.ini',
      '/%E0%A4%A',
      '/api/v1/archive/vault/pdf/../../package.json',
      '/api/v1/archive/vault/pdf/%2e%2e%2f%2e%2e%2fpackage.json',
      '/api/v1/archive/vault/pdf/pdfs',
      '/api/v1/archive/vault/pdf/%E0%A4%A',
      '/api/v1/archive/vault/file/../../package.json'
    ];
    for (const p of attacks) {
      const r = await fetch(`${baseUrl}${p}`);
      assert.ok(r.status === 400 || r.status === 404, `Expected 400/404 for ${p}, got ${r.status}`);
    }

    // Reject javascript: URL injection in alerts and menus
    const badAlert = await req('/api/v1/alerts', {
      method: 'POST', auth: true, csrf: true,
      body: JSON.stringify({ title: 'XSS Link', message: 'Test', severity: 'info', link_url: 'javascript:alert(1)' })
    });
    assert.equal(badAlert.status, 400);

    const badMenu = await req('/api/v1/menus', {
      method: 'POST', auth: true, csrf: true,
      body: JSON.stringify({ label: 'Evil', url: 'javascript:alert(1)' })
    });
    assert.equal(badMenu.status, 400);

    const badResource = await req('/api/v1/resources', {
      method: 'POST', auth: true, csrf: true,
      body: JSON.stringify({ title: 'Bad Doc', description: 'Test', url_or_path: 'javascript:alert(1)' })
    });
    assert.equal(badResource.status, 400);

    // Malformed percent-encoded cookies must not throw or crash auth endpoints
    const badCookieRes = await fetch(`${baseUrl}/api/v1/auth/me`, {
      headers: { Cookie: 'ogw_session=%E0%A4%A; __proto__=polluted' }
    });
    assert.equal(badCookieRes.status, 200);

    // Public JSON open-data export must redact citizen emails & phone numbers
    const exp = await req('/api/v1/export/json');
    assert.equal(exp.status, 200);
    for (const sr of exp.body.tables.service_requests || []) {
      assert.equal(sr.reporter_email, undefined);
      assert.equal(sr.reporter_phone, undefined);
    }
    for (const c of exp.body.tables.public_comments || []) {
      assert.equal(c.citizen_email, undefined);
    }

    // Server must remain healthy after all fuzz/traversal probes
    const health = await req('/api/v1/health');
    assert.equal(health.status, 200);
  });
});
