import { escapeHtml } from '../lib/sanitizer.mjs';
import { getDemoConfig } from '../lib/demo-mode.mjs';

export function renderCitizenPortalHtml(db) {
  const settings = Object.fromEntries(db.prepare('SELECT key, value FROM site_settings').all().map((r) => [r.key, r.value]));
  const siteName = settings.site_name || 'City of Civic Falls';
  const tagline = settings.tagline || 'Open, Accessible Municipal Government';
  const initials = siteName.replace(/^City of\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'OG';
  const demoCfg = getDemoConfig();
  const demo = demoCfg.enabled;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${demo ? '<meta name="robots" content="noindex, nofollow, noarchive">' : ''}
  <title>${demo ? '[DEMO] ' : ''}${escapeHtml(siteName)} | Open-Source Civic Portal</title>
  <meta name="description" content="${escapeHtml(tagline)}">
  <link rel="stylesheet" href="/css/tokens.css">
  <link rel="stylesheet" href="/css/civic.css">
</head>
<body>
  <a href="#main-heading" class="skip-link visually-hidden">Skip to main content</a>
  ${demo ? `
  <div role="region" aria-label="Unofficial Proof of Concept Demo Notice" style="background:#ffbe2e;color:#111827;padding:0.55rem 1rem;border-block-end:2px solid #92400e;font-size:0.88rem;">
    <div style="max-inline-size:var(--container-max);margin-inline:auto;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:0.65rem;">
      <div>
        <strong>OPEN-SOURCE RESEARCH PROOF-OF-CONCEPT DEMO</strong> — Fictional <strong>City of Civic Falls</strong> placeholder data. Not an official city website. ${demoCfg.autoResetEnabled ? `Isolated sandbox ${demoCfg.resetSummary}.` : 'Automatic reset timer is disabled.'}
      </div>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
        <button type="button" id="btn-council-brief" style="background:#0b2d52;color:#ffffff;border:0;border-radius:0.35rem;padding:0.35rem 0.75rem;font:inherit;font-weight:700;cursor:pointer;">Council Executive Brief &amp; Cost Comparison</button>
      </div>
    </div>
  </div>` : ''}

  <div class="gov-banner">
    <div class="gov-banner-inner">
      <div class="gov-banner-left">
        <span aria-hidden="true">🏛️</span>
        <span id="banner-text" data-i18n="banner_official">An official open-source municipal portal · Zero proprietary lock-in · WCAG 2.2 AA</span>
      </div>
      <div class="gov-banner-controls">
        <label for="preset-switcher" class="visually-hidden">Interface Mode</label>
        <select id="preset-switcher" class="lang-select" aria-label="Adapt interface mode (City, HOA, or Nonprofit)">
          <option value="city">Mode: City / Gov</option>
          <option value="hoa">Mode: HOA / Condo</option>
          <option value="nonprofit">Mode: Nonprofit / Org</option>
        </select>
        <label for="lang-switcher" class="visually-hidden">Language</label>
        <select id="lang-switcher" class="lang-select" aria-label="Select portal language">
          <option value="en">English</option>
          <option value="es">Español</option>
          <option value="fr">Français</option>
        </select>
        <button type="button" id="btn-member-account" class="lang-select" style="cursor:pointer;font-weight:700;">My Account / Sign In</button>
        <a href="/admin" data-i18n="admin_studio">Staff Admin Studio</a>
      </div>
    </div>
  </div>

  <div id="alerts-region" class="alerts-region" aria-label="Active Municipal Alerts"></div>

  <header class="site-header" id="site-header">
    <div class="header-inner">
      <a class="site-brand" href="#home" id="brand-link">
        <span class="brand-seal" aria-hidden="true">${escapeHtml(initials)}</span>
        <span class="brand-text">
          <span class="brand-name" id="brand-name">${escapeHtml(siteName)}</span>
          <span class="brand-sub" id="brand-sub">${escapeHtml(settings.municipality_type || 'Municipal Government')}</span>
        </span>
      </a>

      <nav class="site-nav" aria-label="Primary">
        <button
          class="menu-button"
          type="button"
          popovertarget="site-menu"
          popovertargetaction="toggle"
          aria-controls="site-menu"
        >
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <line x1="3" y1="6" x2="21" y2="6"></line>
            <line x1="3" y1="12" x2="21" y2="12"></line>
            <line x1="3" y1="18" x2="21" y2="18"></line>
          </svg>
          <span data-i18n="menu">Menu</span>
        </button>

        <ul id="site-menu" class="site-menu" popover="auto">
          <li><a href="#home" aria-current="page">Home</a></li>
        </ul>
      </nav>
    </div>
  </header>

  <section class="civic-hero" id="portal-hero">
    <div class="hero-inner">
      <div>
        <div class="hero-eyebrow" data-i18n="hero_eyebrow">CivicPulse · Civic Transparency &amp; Digital Services</div>
        <h1 id="hero-title">${escapeHtml(siteName)}</h1>
        <p class="hero-lead" id="hero-tagline">${escapeHtml(tagline)}</p>
        <search>
          <form id="global-search-form" class="hero-search-form" role="search" action="#search" method="GET">
            <label for="global-search-input" class="visually-hidden">Search municipal services, agendas, bids, jobs, and pages</label>
            <input
              id="global-search-input"
              name="q"
              type="search"
              placeholder="Search permits, council agendas, bids, jobs, parks, staff..."
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
              enterkeyhint="search"
            >
            <button type="submit" class="btn" data-i18n="search_btn">Search</button>
          </form>
        </search>
      </div>

      <aside class="hero-quick-card" aria-label="Top Community Services">
        <h2 id="quick-heading" data-i18n="quick_services">How Can We Help You Today?</h2>
        <div class="quick-actions-grid" id="quick-actions-grid">
          <a class="quick-action-btn" href="#programs">
            Classes, Camps &amp; Events
            <span>Register for parks, arts &amp; tours</span>
          </a>
          <a class="quick-action-btn" href="#meetings">
            Agendas &amp; Minutes
            <span>14-year archive, votes &amp; comments</span>
          </a>
          <a class="quick-action-btn" href="#services">
            311 Service Requests
            <span>Report potholes, lights, sanitation</span>
          </a>
          <a class="quick-action-btn" href="#facilities">
            Parks &amp; Facilities
            <span>Book pavilions &amp; historic venues</span>
          </a>
          <a class="quick-action-btn" href="#forms">
            Online Forms &amp; Permits
            <span>Permits, rentals &amp; boards</span>
          </a>
          <a class="quick-action-btn" href="#account">
            My Civic Account
            <span>Household, classes &amp; tickets</span>
          </a>
        </div>
      </aside>
    </div>
  </section>

  <main class="portal-main" id="portal-main">
    <div id="search-results-slot" hidden></div>
    <div id="view-root">
      <h1 id="main-heading" tabindex="-1">Loading Civic Services...</h1>
    </div>
  </main>

  <!-- Native Modal Dialog for Citizen Actions (Public Comment, Bid Submission, Job Apply, Facility Inquiry) -->
  <dialog id="citizen-modal" aria-labelledby="citizen-modal-title" closedby="any">
    <div class="dialog-header">
      <h1 id="citizen-modal-title">Action</h1>
      <button type="button" class="btn btn-ghost btn-sm" id="citizen-modal-close" aria-label="Close dialog">Close</button>
    </div>
    <div class="dialog-body" id="citizen-modal-body"></div>
  </dialog>

  <footer class="site-footer">
    <div class="footer-inner">
      <div>
        <h2 id="footer-city-name">${escapeHtml(siteName)}</h2>
        <p id="footer-address">${escapeHtml(settings.address || '')}</p>
        <p id="footer-hours">${escapeHtml(settings.hours || '')}</p>
        <p><strong id="footer-phone">${escapeHtml(settings.phone || '')}</strong> · <a id="footer-email" href="mailto:${escapeHtml(settings.email || '')}">${escapeHtml(settings.email || '')}</a></p>
      </div>
      <div>
        <h2>Citizen Services &amp; Civic Apps</h2>
        <ul>
          <li><a href="#meetings">Agendas, Minutes &amp; Votes</a></li>
          <li><a href="#services">311 Service Requests</a></li>
          <li><a href="#subscribe">Community Alert Subscriptions</a></li>
          <li><a href="#forms">Online Civic Forms</a></li>
          <li><a href="#foia">FOIA &amp; Public Records</a></li>
        </ul>
      </div>
      <div>
        <h2>Open Standards &amp; Zero Lock-In</h2>
        <ul id="footer-links">
          <li><a href="/api/v1/openapi.json">OpenAPI 3.1 REST Specification</a></li>
          <li><a href="/api/v1/export/json">Download Full Open-Data Archive (JSON)</a></li>
          <li><a href="/feeds/news.xml">News Releases RSS 2.0 Feed</a></li>
          <li><a href="/feeds/calendar.ics">Civic Calendar iCal (.ics)</a></li>
          <li><a href="/admin">Staff Admin CMS &amp; Cloud Portability</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <span>Powered by <strong>CivicPulse</strong> (GNU GPLv3 · Copyright (C) 2026 William Strika / Exultia Technologies, PBC) — Built to replace proprietary municipal CMS lock-in.</span>
      <span>WCAG 2.2 Level AA · Section 508 · GCP &amp; SharePoint Portable</span>
    </div>
  </footer>

  <script type="module" src="/js/portal.mjs"></script>
</body>
</html>`;
}
