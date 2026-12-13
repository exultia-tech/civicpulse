import { escapeHtml } from '../lib/sanitizer.mjs';
import { getDemoConfig } from '../lib/demo-mode.mjs';

export function renderAdminConsoleHtml(db) {
  const settings = Object.fromEntries(db.prepare('SELECT key, value FROM site_settings').all().map((r) => [r.key, r.value]));
  const siteName = settings.site_name || 'City of Civic Falls';
  const demoCfg = getDemoConfig();
  const demo = demoCfg.enabled;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${demo ? '<meta name="robots" content="noindex, nofollow, noarchive">' : ''}
  <title>${demo ? '[DEMO] ' : ''}Staff Admin CMS Studio | ${escapeHtml(siteName)}</title>
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/admin.css">
</head>
<body class="admin-body">
  <a href="#admin-heading" class="skip-link visually-hidden">Skip to admin workspace</a>
  ${demo ? `
  <div role="region" aria-label="Isolated Demo Sandbox Notice" style="background:#ffbe2e;color:#111827;padding:0.5rem 1.25rem;border-block-end:2px solid #92400e;font-size:0.86rem;font-weight:600;">
    OPEN-SOURCE RESEARCH DEMO SANDBOX (CITY OF CIVIC FALLS) — Test any admin workflow safely using fictional placeholder city data. ${demoCfg.autoResetEnabled ? `Sandbox database resets cleanly every ${demoCfg.resetMinutes} minutes.` : 'Automatic reset timer is disabled.'}
  </div>` : ''}

  <header class="admin-topbar">
    <div class="admin-topbar-left">
      <span class="brand-seal" aria-hidden="true">CP</span>
      <div>
        <strong class="admin-brand-title">CivicPulse Studio</strong>
        <span class="admin-brand-sub">${escapeHtml(siteName)} · Open-Source Civic CMS, DMS &amp; CRM</span>
      </div>
    </div>
    <div class="admin-topbar-right">
      <a class="btn btn-ghost btn-sm admin-top-link" href="/">View Citizen Portal</a>
      <span id="admin-user-pill" class="admin-user-pill" hidden></span>
      <button type="button" id="btn-logout" class="btn btn-secondary btn-sm" hidden>Sign Out</button>
    </div>
  </header>

  <!-- Authentication Gate (shown when unauthenticated) -->
  <main id="admin-login-screen" class="admin-login-screen">
    <section class="card admin-login-card" aria-labelledby="login-heading">
      <h1 id="login-heading">Sign In to Municipal Admin Studio</h1>
      <p>Role-Based Access Control (RBAC) with PBKDF2-SHA512 authentication, HttpOnly sessions, and CSRF protection.</p>

      <form id="admin-login-form" novalidate>
        <div class="field">
          <label for="login-user">Username or Email <span class="req-mark" aria-hidden="true">*</span></label>
          <input id="login-user" name="username" required autocomplete="username" autocorrect="off" autocapitalize="none" spellcheck="false" data-error="login-user-err">
          <div id="login-user-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter your staff username.</div>
        </div>
        <div class="field">
          <label for="login-pass">Password <span class="req-mark" aria-hidden="true">*</span></label>
          <input id="login-pass" name="password" type="password" required autocomplete="current-password" data-error="login-pass-err">
          <div id="login-pass-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter your password.</div>
        </div>
        <div id="login-error" role="alert"></div>
        <button type="submit" class="btn btn-primary" style="inline-size:100%;">Sign In</button>
      </form>

      <div class="demo-roles-box">
        <h2>Demo Municipal Staff Accounts (One-Click Fill)</h2>
        <div class="demo-roles-grid">
          <button type="button" class="btn btn-ghost btn-sm demo-fill-btn" data-u="admin" data-p="CivicAdmin2026!">System Admin (Full)</button>
          <button type="button" class="btn btn-ghost btn-sm demo-fill-btn" data-u="editor" data-p="WebEditor2026!">Web Editor (CMS/News)</button>
          <button type="button" class="btn btn-ghost btn-sm demo-fill-btn" data-u="clerk" data-p="CityClerk2026!">City Clerk (Meetings/FOIA)</button>
          <button type="button" class="btn btn-ghost btn-sm demo-fill-btn" data-u="publicworks" data-p="DeptLead2026!">Public Works (311/Bids)</button>
        </div>
      </div>
    </section>
  </main>

  <!-- Authenticated Admin Workspace -->
  <div id="admin-shell" class="admin-shell" hidden>
    <nav class="admin-sidebar" aria-label="Admin Modules">
      <div class="sidebar-group-label">Core CMS</div>
      <button type="button" class="sidebar-btn" data-tab="dashboard" aria-current="page">Dashboard &amp; TCO</button>
      <button type="button" class="sidebar-btn" data-tab="pages">Pages &amp; Workflow</button>
      <button type="button" class="sidebar-btn" data-tab="accessibility">WCAG 2.2 AA Auditor</button>
      <button type="button" class="sidebar-btn" data-tab="menus">Menus &amp; Navigation</button>

      <div class="sidebar-group-label">Meetings &amp; Outreach</div>
      <button type="button" class="sidebar-btn" data-tab="meetings">Agendas, Minutes &amp; Votes</button>
      <button type="button" class="sidebar-btn" data-tab="alerts">Emergency Alerts</button>
      <button type="button" class="sidebar-btn" data-tab="communications">Alerts &amp; Broadcasts</button>

      <div class="sidebar-group-label">Resident / Member CRM</div>
      <button type="button" class="sidebar-btn" data-tab="crm">CRM 360° &amp; Segment Outreach</button>
      <button type="button" class="sidebar-btn" data-tab="programs">Classes, Rosters &amp; Bookings</button>

      <div class="sidebar-group-label">Citizen Services</div>
      <button type="button" class="sidebar-btn" data-tab="requests">311 &amp; FOIA Cases</button>
      <button type="button" class="sidebar-btn" data-tab="forms">Online Form Builder</button>
      <button type="button" class="sidebar-btn" data-tab="apps">Civic Apps (Bids/Jobs/News)</button>

      <div class="sidebar-group-label">Zero Lock-In &amp; Admin</div>
      <button type="button" class="sidebar-btn" data-tab="portability">GCP &amp; SharePoint Portability</button>
      <button type="button" class="sidebar-btn" data-tab="settings">Users, Settings &amp; Audit Log</button>
    </nav>

    <main class="admin-workspace" id="admin-workspace">
      <h1 id="admin-heading" tabindex="-1">Dashboard</h1>
      <div id="admin-content"></div>
    </main>
  </div>

  <!-- Native Modal Dialog for Admin Editors -->
  <dialog id="admin-modal" aria-labelledby="admin-modal-title" closedby="closerequest">
    <div class="dialog-header">
      <h1 id="admin-modal-title">Editor</h1>
      <button type="button" class="btn btn-ghost btn-sm" id="admin-modal-close">Close</button>
    </div>
    <div class="dialog-body" id="admin-modal-body"></div>
  </dialog>

  <script type="module" src="/js/admin.mjs"></script>
</body>
</html>`;
}
