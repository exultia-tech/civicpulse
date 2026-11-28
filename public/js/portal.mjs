import {
  loadConditionalPolyfills,
  safeSetHTML,
  announcePolite,
  enhanceDialogs,
  initAccessibleFormValidation,
  initResponsiveNavbar,
  escapeText
} from './web-platform.mjs';
import { createCrmController } from './portal-crm.mjs';

loadConditionalPolyfills();

const state = {
  bootstrap: null,
  activePreset: null,
  member: null,
  household: [],
  memberCsrf: '',
  lang: 'en',
  currentHash: '#home'
};

// Multi-language UI dictionary (English / Español / Français)
const I18N = {
  en: {
    banner_official: 'An official open-source municipal portal · Zero proprietary lock-in · WCAG 2.2 AA',
    admin_studio: 'Staff Admin Studio',
    menu: 'Menu',
    hero_eyebrow: 'CivicPulse · Civic Transparency & Digital Services',
    search_btn: 'Search',
    quick_services: 'How Can We Help You Today?'
  },
  es: {
    banner_official: 'Portal municipal oficial de código abierto · Sin dependencia de proveedores · WCAG 2.2 AA',
    admin_studio: 'Estudio de Administración',
    menu: 'Menú',
    hero_eyebrow: 'CivicPulse · Transparencia Cívica y Servicios Digitales',
    search_btn: 'Buscar',
    quick_services: '¿Cómo Podemos Ayudarle Hoy?'
  },
  fr: {
    banner_official: 'Portail municipal officiel open source · Sans verrouillage propriétaire · WCAG 2.2 AA',
    admin_studio: 'Studio d’Administration',
    menu: 'Menu',
    hero_eyebrow: 'CivicPulse · Transparence Civique et Services Numériques',
    search_btn: 'Rechercher',
    quick_services: 'Comment Pouvons-Nous Vous Aider ?'
  }
};

async function api(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const modal = document.getElementById('citizen-modal');
const modalTitle = document.getElementById('citizen-modal-title');
const modalBody = document.getElementById('citizen-modal-body');
const modalClose = document.getElementById('citizen-modal-close');
const viewRoot = document.getElementById('view-root');
const heroEl = document.getElementById('portal-hero');
const searchSlot = document.getElementById('search-results-slot');
const formValidator = initAccessibleFormValidation(document);

enhanceDialogs(document);
modalClose.addEventListener('click', () => modal.close('cancel'));

function updateMemberButton() {
  const btn = document.getElementById('btn-member-account');
  if (!btn) return;
  if (state.member) {
    btn.textContent = `${state.member.full_name} (${state.member.is_verified_resident ? 'Verified' : 'Guest'})`;
  } else {
    btn.textContent = `${state.activePreset?.accountLabel || 'My Account'} / Sign In`;
  }
}

const crm = createCrmController({
  state,
  api,
  openModal,
  closeModal: (val) => modal.close(val),
  statusBadge,
  viewRoot,
  heroEl,
  setPageTitle,
  formValidator,
  onMemberChanged: updateMemberButton
});

function applyUniversalPreset(presetId) {
  const presets = state.bootstrap?.presets || {};
  const preset = presets[presetId] || state.bootstrap?.activePreset;
  if (!preset) return;
  state.activePreset = preset;

  const switcher = document.getElementById('preset-switcher');
  if (switcher && switcher.value !== preset.id) switcher.value = preset.id;

  const bannerText = document.getElementById('banner-text');
  if (bannerText) bannerText.textContent = preset.bannerText;

  const eyebrow = document.querySelector('.hero-eyebrow');
  if (eyebrow) eyebrow.textContent = preset.heroEyebrow;

  const quickH = document.getElementById('quick-heading');
  if (quickH) quickH.textContent = preset.quickHeading;

  const searchIn = document.getElementById('global-search-input');
  if (searchIn) searchIn.placeholder = preset.searchPlaceholder;

  const quickGrid = document.getElementById('quick-actions-grid');
  if (quickGrid) {
    const L = preset.labels;
    const cards = [
      ['#programs', L.programs, L.programsSub],
      ['#meetings', L.meetings, L.meetingsSub],
      ['#services', L.services, L.servicesSub],
      ['#facilities', L.facilities, L.facilitiesSub],
      ['#forms', L.forms, L.formsSub],
      ['#account', preset.accountLabel, 'Household, classes, bookings & tickets']
    ];
    quickGrid.innerHTML = cards.map(([href, title, sub]) => `
      <a class="quick-action-btn" href="${href}">${escapeText(title)}<span>${escapeText(sub)}</span></a>
    `).join('');
  }

  renderAdaptiveNavigation();
  updateMemberButton();
}

function renderAdaptiveNavigation() {
  const preset = state.activePreset;
  if (!preset) return;
  const L = preset.labels;
  const enabled = new Set(preset.enabledModules || []);
  const menuEl = document.getElementById('site-menu');

  const govKids = [
    enabled.has('meetings') && ['#meetings', L.meetings],
    enabled.has('directory') && ['#directory', L.directory],
    enabled.has('foia') && ['#foia', L.foia],
    enabled.has('resources') && ['#resources', L.resources]
  ].filter(Boolean);

  const svcKids = [
    enabled.has('programs') && ['#programs', L.programs],
    enabled.has('services') && ['#services', L.services],
    enabled.has('forms') && ['#forms', L.forms],
    enabled.has('facilities') && ['#facilities', L.facilities],
    enabled.has('pages') && ['#pages', L.pages]
  ].filter(Boolean);

  const bizKids = [
    enabled.has('bids') && ['#bids', L.bids],
    enabled.has('jobs') && ['#jobs', L.jobs]
  ].filter(Boolean);

  const renderDrop = (id, label, items) => {
    if (!items.length) return '';
    return `
      <li class="nav-dropdown">
        <button class="dropdown-trigger" type="button" aria-expanded="false" aria-controls="${id}" popovertarget="${id}">
          <span>${escapeText(label)}</span><span aria-hidden="true">▾</span>
        </button>
        <ul id="${id}" class="dropdown-list">
          ${items.map(([u, t]) => `<li><a href="${u}">${escapeText(t)}</a></li>`).join('')}
        </ul>
      </li>
    `;
  };

  const navProgLabel = preset.id === 'hoa' ? 'Classes & Socials' : (preset.id === 'nonprofit' ? 'Workshops & Events' : 'Classes & Events');
  const navNewsLabel = preset.id === 'hoa' ? 'Bulletins' : (preset.id === 'nonprofit' ? 'Impact News' : 'News Releases');
  menuEl.innerHTML = [
    '<li><a href="#home">Home</a></li>',
    enabled.has('programs') ? `<li><a href="#programs">${escapeText(navProgLabel)}</a></li>` : '',
    renderDrop('submenu-gov', preset.id === 'city' ? 'Government' : 'Governance', govKids),
    renderDrop('submenu-svc', preset.id === 'hoa' ? 'Amenities & ARC' : 'Services', svcKids),
    bizKids.length ? renderDrop('submenu-biz', preset.id === 'city' ? 'Business & Jobs' : 'Vendors & RFPs', bizKids) : '',
    enabled.has('news') ? `<li><a href="#news">${escapeText(navNewsLabel)}</a></li>` : '',
    enabled.has('calendar') ? `<li><a href="#calendar">Calendar</a></li>` : '',
    '<li><a href="#account">My Account</a></li>'
  ].join('');

  navController = initResponsiveNavbar(document.getElementById('site-header'));
  updateCurrentNavLink(state.currentHash);
}

function openModal(title, htmlContent, onMount) {
  modalTitle.textContent = title;
  modalBody.innerHTML = htmlContent;
  formValidator.primeFields(modalBody);
  modal.showModal();
  if (onMount) onMount(modalBody);
}

function setPageTitle(sectionTitle) {
  const city = state.bootstrap?.settings?.site_name || 'City of Civic Falls';
  document.title = sectionTitle ? `${sectionTitle} | ${city}` : `${city} | Official Municipal Portal`;
}

function updateCurrentNavLink(hash) {
  const base = hash.split('/')[0] || '#home';
  for (const a of document.querySelectorAll('#site-menu a')) {
    const href = a.getAttribute('href');
    if (href === base || (base === '#page' && href === '#pages')) {
      a.setAttribute('aria-current', 'page');
    } else {
      a.removeAttribute('aria-current');
    }
  }
  // Close mobile popover menu after navigating
  const menu = document.getElementById('site-menu');
  if (menu?.matches?.(':popover-open, .\\:popover-open') && typeof menu.hidePopover === 'function') {
    try { menu.hidePopover(); } catch {}
  }
}

function renderAlerts(alerts = []) {
  const region = document.getElementById('alerts-region');
  if (!alerts.length) {
    region.innerHTML = '';
    return;
  }
  region.innerHTML = alerts.map((a) => `
    <div class="alert-banner severity-${escapeText(a.severity)}" role="${a.severity === 'emergency' ? 'alert' : 'region'}" aria-label="${escapeText(a.severity)} alert">
      <div class="alert-banner-inner">
        <div>
          <strong>[${escapeText(a.severity.toUpperCase())}] ${escapeText(a.title)}:</strong>
          <span>${escapeText(a.message)}</span>
        </div>
        ${a.link_url ? `<a href="${escapeText(a.link_url)}">${escapeText(a.link_label || 'Learn more')}</a>` : ''}
      </div>
    </div>
  `).join('');
}

let navController = null;
function renderNavigation(menus = []) {
  const primary = menus.filter((m) => m.location === 'primary');
  const roots = primary.filter((m) => !m.parent_id);
  const childrenByParent = new Map();
  for (const m of primary.filter((x) => x.parent_id)) {
    const list = childrenByParent.get(m.parent_id) || [];
    list.push(m);
    childrenByParent.set(m.parent_id, list);
  }

  const menuEl = document.getElementById('site-menu');
  menuEl.innerHTML = roots.map((item) => {
    const kids = childrenByParent.get(item.id) || [];
    if (!kids.length) {
      return `<li><a href="${escapeText(item.url)}">${escapeText(item.label)}</a></li>`;
    }
    const subId = `submenu-${item.id}`;
    return `
      <li class="nav-dropdown">
        <button
          class="dropdown-trigger"
          type="button"
          aria-expanded="false"
          aria-controls="${subId}"
          popovertarget="${subId}"
        >
          <span>${escapeText(item.label)}</span>
          <span aria-hidden="true">▾</span>
        </button>
        <ul id="${subId}" class="dropdown-list">
          ${kids.map((k) => `<li><a href="${escapeText(k.url)}">${escapeText(k.label)}</a></li>`).join('')}
        </ul>
      </li>
    `;
  }).join('');

  navController = initResponsiveNavbar(document.getElementById('site-header'));
}

function statusBadge(status = '') {
  const s = String(status).toLowerCase();
  let cls = 'badge-neutral';
  if (['published', 'open', 'passed', 'resolved', 'fulfilled', 'completed'].includes(s)) cls = 'badge-success';
  else if (['in_progress', 'assigned', 'in_review', 'gathering', 'scheduled', 'received'].includes(s)) cls = 'badge-info';
  else if (['warning', 'pending', 'tabled', 'legal_review', 'high'].includes(s)) cls = 'badge-warning';
  else if (['emergency', 'urgent', 'failed', 'denied', 'cancelled'].includes(s)) cls = 'badge-danger';
  return `<span class="badge ${cls}">${escapeText(status.replaceAll('_', ' '))}</span>`;
}

// ==================== VIEWS ====================

async function renderHomeView() {
  heroEl.hidden = false;
  setPageTitle('');
  const preset = state.activePreset || state.bootstrap.activePreset;
  const L = preset.labels;
  const [pagesRes, newsRes, meetingsRes, calRes, progRes] = await Promise.all([
    api('/api/v1/pages'),
    api('/api/v1/news'),
    api('/api/v1/meetings?limit=3'),
    api('/api/v1/calendar'),
    api('/api/v1/programs')
  ]);
  const stats = state.bootstrap.stats;
  const legacyCost = Number(state.bootstrap.settings.legacy_cms_cost_annual || 58000);
  const cloudCost = Number(state.bootstrap.settings.opengovweb_cloud_cost_annual || 420);
  const annualSavings = Math.max(0, legacyCost - cloudCost).toLocaleString();

  viewRoot.innerHTML = `
    <h2 id="main-heading" tabindex="-1" class="visually-hidden">${escapeText(state.bootstrap.settings.site_name || 'Portal')} Overview &amp; Transparency Metrics</h2>

    <section aria-label="Portal Highlights">
      <div class="stats-strip">
        <div class="stat-tile">
          <div class="stat-value">${(stats.totalMeetings || 0).toLocaleString()}</div>
          <div class="stat-label">${escapeText(L.meetings)} Archived</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">${stats.openPrograms || 0} Active</div>
          <div class="stat-label">${escapeText(L.programs)}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">${stats.totalMembers || 0} Households</div>
          <div class="stat-label">Unified CRM Accounts</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">${stats.openServiceRequests} Open / ${stats.resolvedServiceRequests} Resolved</div>
          <div class="stat-label">${escapeText(L.services)}</div>
        </div>
        <div class="stat-tile">
          <div class="stat-value">$${annualSavings}/yr</div>
          <div class="stat-label">Saved vs Proprietary SaaS</div>
        </div>
      </div>
    </section>

    <section aria-labelledby="home-progs-heading" style="margin-block-end:2.5rem;">
      <div class="section-header">
        <div>
          <h2 id="home-progs-heading">${escapeText(L.programs)}</h2>
          <p>${escapeText(L.programsSub)} — unified under one ${escapeText(preset.accountLabel)}.</p>
        </div>
        <a class="btn btn-primary btn-sm" href="#programs">Browse All (${progRes.programs.length})</a>
      </div>
      <div class="card-grid">
        ${progRes.programs.slice(0, 3).map((p) => `
          <article class="card">
            <div class="card-meta">
              <span class="badge badge-info">${escapeText(p.category)}</span>
              ${p.is_full ? '<span class="badge badge-warning">Waitlist Open</span>' : `<span class="badge badge-success">${p.seats_remaining} seats left</span>`}
            </div>
            <h3>${escapeText(p.title)}</h3>
            <p><strong>${escapeText(p.facility_name)}</strong> · ${escapeText(p.schedule_text)}</p>
            <div class="card-actions">
              <a class="btn btn-secondary btn-sm" href="#programs">Register / Details</a>
            </div>
          </article>
        `).join('')}
      </div>
    </section>

    <section aria-labelledby="home-news-heading" style="margin-block-end:2.5rem;">
      <div class="section-header">
        <div>
          <h2 id="home-news-heading">${escapeText(L.news)}</h2>
          <p>Official updates, recaps, and community announcements.</p>
        </div>
        <a class="btn btn-secondary btn-sm" href="#news">View All</a>
      </div>
      <div class="card-grid">
        ${newsRes.news.slice(0, 3).map((n) => `
          <article class="card">
            <div class="card-meta">
              <span class="badge badge-info">${escapeText(n.category)}</span>
              <time datetime="${escapeText(n.published_at)}">${escapeText(n.published_at.slice(0, 10))}</time>
            </div>
            <h3>${escapeText(n.title)}</h3>
            <p>${escapeText(n.summary)}</p>
            <div class="card-actions">
              <a class="btn btn-ghost btn-sm" href="#news">Read Release <span class="visually-hidden">: ${escapeText(n.title)}</span></a>
            </div>
          </article>
        `).join('')}
      </div>
    </section>

    <div class="card-grid-2" style="margin-block-end:2.5rem;">
      <section aria-labelledby="home-meetings-heading">
        <div class="section-header">
          <div>
            <h2 id="home-meetings-heading">Agendas &amp; Minutes</h2>
            <p>Accessible HTML meeting packets, roll-call votes, and public comment.</p>
          </div>
          <a class="btn btn-secondary btn-sm" href="#meetings">All Meetings</a>
        </div>
        <div style="display:grid;gap:0.85rem;">
          ${meetingsRes.meetings.slice(0, 3).map((m) => `
            <article class="card">
              <div class="card-meta">
                ${statusBadge(m.status)}
                <strong>${escapeText(m.body_name)}</strong>
                <span>${escapeText(m.meeting_date)} at ${escapeText(m.start_time)}</span>
              </div>
              <h3>${escapeText(m.title)}</h3>
              <p>${escapeText(m.packet_summary)}</p>
              <div class="card-actions">
                <a class="btn btn-primary btn-sm" href="#meetings/${m.id}">Open Agenda Packet (${m.agenda_count} items)</a>
                <a class="btn btn-ghost btn-sm" href="/feeds/meetings/${m.id}.ics">Download .ics</a>
              </div>
            </article>
          `).join('')}
        </div>
      </section>

      <section aria-labelledby="home-events-heading">
        <div class="section-header">
          <div>
            <h2 id="home-events-heading">Community Calendar</h2>
            <p>Public hearings, recycling drop-offs, library workshops, and city events.</p>
          </div>
          <a class="btn btn-secondary btn-sm" href="#calendar">Full Calendar</a>
        </div>
        <div style="display:grid;gap:0.85rem;">
          ${calRes.events.slice(0, 3).map((ev) => `
            <article class="card">
              <div class="card-meta">
                <span class="badge badge-neutral">${escapeText(ev.category)}</span>
                <strong>${escapeText(ev.event_date)} · ${escapeText(ev.start_time)}–${escapeText(ev.end_time)}</strong>
              </div>
              <h3>${escapeText(ev.title)}</h3>
              <p>${escapeText(ev.location)} — ${escapeText(ev.description)}</p>
            </article>
          `).join('')}
        </div>
      </section>
    </div>

    <section aria-labelledby="home-pages-heading">
      <div class="section-header">
        <div>
          <h2 id="home-pages-heading">Department Guides &amp; Civic Services</h2>
          <p>Managed via CivicPulse CMS (govAccess replacement) with built-in WCAG 2.2 AA auditing.</p>
        </div>
        <a class="btn btn-secondary btn-sm" href="#pages">Browse All Pages</a>
      </div>
      <div class="card-grid">
        ${pagesRes.pages.map((p) => `
          <article class="card">
            <div class="card-meta">
              <span class="badge badge-info">${escapeText(p.department)}</span>
              <span class="badge badge-success">WCAG ${p.wcag_score}/100</span>
            </div>
            <h3>${escapeText(p.title)}</h3>
            <p>${escapeText(p.summary)}</p>
            <div class="card-actions">
              <a class="btn btn-secondary btn-sm" href="#page/${encodeURIComponent(p.slug)}">Open Guide <span class="visually-hidden">: ${escapeText(p.title)}</span></a>
            </div>
          </article>
        `).join('')}
      </div>
    </section>
  `;
}

async function renderPagesListView() {
  heroEl.hidden = true;
  setPageTitle('Department Pages & Guides');
  const { pages } = await api('/api/v1/pages');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Department Pages &amp; Civic Guides</h1>
        <p>Every published municipal page is automatically checked against WCAG 2.2 AA &amp; Section 508 standards.</p>
      </div>
      <a class="btn btn-ghost btn-sm" href="#home">Back to Home</a>
    </div>
    <div class="card-grid">
      ${pages.map((p) => `
        <article class="card">
          <div class="card-meta">
            <span class="badge badge-info">${escapeText(p.department)}</span>
            <span class="badge badge-success">WCAG ${p.wcag_score}/100</span>
          </div>
          <h2>${escapeText(p.title)}</h2>
          <p>${escapeText(p.summary)}</p>
          <div class="card-actions">
            <a class="btn btn-primary btn-sm" href="#page/${encodeURIComponent(p.slug)}">Read Page</a>
          </div>
        </article>
      `).join('')}
    </div>
  `;
}

async function renderSinglePageView(slug) {
  heroEl.hidden = true;
  const { page } = await api(`/api/v1/pages/${encodeURIComponent(slug)}`);
  setPageTitle(page.title);
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <div class="card-meta" style="margin-block-end:0.4rem;">
          <span class="badge badge-info">${escapeText(page.department)}</span>
          <span class="badge badge-success">WCAG Score: ${page.wcag_score}/100</span>
          <span>Updated ${escapeText((page.updated_at || '').slice(0, 10))}</span>
        </div>
        <h1 id="main-heading" tabindex="-1">${escapeText(page.title)}</h1>
        <p>${escapeText(page.summary)}</p>
      </div>
      <a class="btn btn-ghost btn-sm" href="#pages">All Department Pages</a>
    </div>
    <article class="prose-article" id="cms-page-body"></article>
  `;
  await safeSetHTML(document.getElementById('cms-page-body'), page.content_html);
}

async function renderMeetingsView(selectedId = null) {
  heroEl.hidden = true;
  if (selectedId) {
    const { meeting, agendaItems, comments } = await api(`/api/v1/meetings/${selectedId}`);
    setPageTitle(`${meeting.body_name}: ${meeting.title}`);
    viewRoot.innerHTML = `
      <div class="section-header">
        <div>
          <div class="card-meta" style="margin-block-end:0.4rem;">
            ${statusBadge(meeting.status)}
            <strong>${escapeText(meeting.body_name)}</strong>
            <span>${escapeText(meeting.meeting_date)} at ${escapeText(meeting.start_time)}</span>
          </div>
          <h1 id="main-heading" tabindex="-1">${escapeText(meeting.title)}</h1>
          <p>${escapeText(meeting.location)}</p>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <a class="btn btn-ghost btn-sm" href="#meetings">All Meetings</a>
          <a class="btn btn-secondary btn-sm" href="/feeds/meetings/${meeting.id}.ics">Add to Calendar (.ics)</a>
          <button type="button" class="btn btn-primary btn-sm" id="btn-open-comment">Submit Public Comment</button>
        </div>
      </div>

      <div class="notice-box">
        <strong>Agenda Packet Summary:</strong> ${escapeText(meeting.packet_summary)}
        <div style="display:flex;gap:0.45rem;flex-wrap:wrap;margin-top:0.65rem;">
          ${meeting.agenda_url ? `<a class="btn btn-secondary btn-sm" href="${escapeText(meeting.agenda_url)}" target="_blank" rel="noopener noreferrer">Agenda PDF</a>` : ''}
          ${meeting.packet_url ? `<a class="btn btn-secondary btn-sm" href="${escapeText(meeting.packet_url)}" target="_blank" rel="noopener noreferrer">Full Packet PDF</a>` : ''}
          ${meeting.brief_minutes_url ? `<a class="btn btn-secondary btn-sm" href="${escapeText(meeting.brief_minutes_url)}" target="_blank" rel="noopener noreferrer">Brief Minutes PDF</a>` : ''}
          ${meeting.minutes_pdf_url ? `<a class="btn btn-secondary btn-sm" href="${escapeText(meeting.minutes_pdf_url)}" target="_blank" rel="noopener noreferrer">Official Minutes PDF</a>` : ''}
          ${meeting.local_minutes_path ? `<a class="btn btn-primary btn-sm" href="/api/v1/archive/granicus/pdf/${encodeURIComponent(meeting.local_minutes_path)}" target="_blank" rel="noopener noreferrer">Local Offline Minutes PDF</a>` : ''}
          ${meeting.video_url ? `<a class="btn btn-ghost btn-sm" href="${escapeText(meeting.video_url)}" target="_blank" rel="noopener noreferrer">Audio / Video</a>` : ''}
        </div>
      </div>

      <section aria-labelledby="agenda-items-heading" style="margin-block:1.75rem;">
        <h2 id="agenda-items-heading">Agenda Items, Staff Reports &amp; Votes (${agendaItems.length})</h2>
        <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="agenda-table-cap">
          <table class="civic-table">
            <caption id="agenda-table-cap">Official Agenda Items &amp; Legislative Dossiers for ${escapeText(meeting.title)}</caption>
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col">Topic, Staff Report &amp; Attachments</th>
                <th scope="col">Dept / Presenter</th>
                <th scope="col">Vote Tally</th>
                <th scope="col">Outcome</th>
              </tr>
            </thead>
            <tbody>
              ${agendaItems.map((it) => {
                let atts = [];
                try { atts = JSON.parse(it.attachments_json || '[]'); } catch {}
                return `
                <tr>
                  <th scope="row">${escapeText(it.item_number)}${it.legifile_id ? `<br><small><code>#${escapeText(it.legifile_id)}</code></small>` : ''}</th>
                  <td data-label="Topic">
                    <strong>${escapeText(it.title)}</strong>
                    ${it.description ? `<div style="font-size:0.86rem;color:var(--text-secondary);margin-top:0.2rem;">${escapeText(it.description)}</div>` : ''}
                    ${it.recommendation ? `<div style="font-size:0.84rem;color:var(--navy-800);margin-top:0.2rem;"><em>Recommendation: ${escapeText(it.recommendation)}</em></div>` : ''}
                    ${it.staff_report ? `<details style="margin-top:0.45rem;"><summary style="cursor:pointer;font-weight:600;color:var(--blue-600);">Read Full Archived Staff Report</summary><div style="white-space:pre-wrap;font-size:0.85rem;background:var(--surface-subtle);padding:0.75rem;border-radius:var(--radius-sm);margin-top:0.4rem;">${escapeText(it.staff_report)}</div></details>` : ''}
                    ${atts.length ? `<div style="margin-top:0.35rem;display:flex;gap:0.4rem;flex-wrap:wrap;">${atts.map((a) => {
                      const u = typeof a === 'string' ? a : a.url;
                      const lbl = typeof a === 'string' ? 'Attachment PDF' : (a.label || 'Attachment PDF');
                      return `<a class="badge badge-info" href="${escapeText(u)}" target="_blank" rel="noopener noreferrer">${escapeText(lbl)}</a>`;
                    }).join('')}</div>` : ''}
                    ${it.legifile_url ? `<div style="margin-top:0.25rem;font-size:0.8rem;"><a href="${escapeText(it.legifile_url)}" target="_blank" rel="noopener noreferrer">Source Legislative File</a>${it.media_position ? ` · Video @ ${Math.round(Number(it.media_position))}s` : ''}</div>` : ''}
                  </td>
                  <td data-label="Dept / Presenter">${escapeText(it.department || '—')}${it.presenter ? `<br><small>${escapeText(it.presenter)}</small>` : ''}</td>
                  <td data-label="Vote Tally">
                    ${(it.vote_ayes + it.vote_nays + it.vote_abstains) > 0
                      ? `<span class="vote-pill">Aye ${it.vote_ayes} · Nay ${it.vote_nays} · Abs ${it.vote_abstains}</span>`
                      : '—'}
                  </td>
                  <td data-label="Outcome">${statusBadge(it.outcome)}</td>
                </tr>
              `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>

      ${meeting.minutes_html ? `
        <section aria-labelledby="minutes-heading" style="margin-block:1.75rem;">
          <h2 id="minutes-heading">Official Meeting Minutes</h2>
          <article class="prose-article" id="meeting-minutes-body"></article>
        </section>
      ` : ''}

      <section aria-labelledby="comments-heading" style="margin-block:1.75rem;">
        <h2 id="comments-heading">Recorded Citizen Public Comments (${comments.length})</h2>
        <div class="card-grid">
          ${comments.length ? comments.map((c) => `
            <article class="card">
              <div class="card-meta">
                <strong>${escapeText(c.citizen_name)}</strong>
                ${statusBadge(c.position)}
                <span>${escapeText((c.created_at || '').slice(0, 10))}</span>
              </div>
              <p>${escapeText(c.comment_text)}</p>
            </article>
          `).join('') : '<p>No written public comments have been submitted yet. Be the first to submit testimony for the public record.</p>'}
        </div>
      </section>
    `;

    if (meeting.minutes_html) {
      await safeSetHTML(document.getElementById('meeting-minutes-body'), meeting.minutes_html);
    }

    document.getElementById('btn-open-comment').addEventListener('click', () => {
      openModal(`Public Comment — ${meeting.title}`, `
        <form id="public-comment-form" novalidate>
          <input type="text" name="website_hp" tabindex="-1" aria-hidden="true" class="visually-hidden" autocomplete="off">
          <div class="field">
            <label for="pc-name">Full Name <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="pc-name" name="citizen_name" required autocomplete="name" data-error="pc-name-err" autofocus>
            <div id="pc-name-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter your full name for the public record.</div>
          </div>
          <div class="field">
            <label for="pc-email">Email Address</label>
            <span id="pc-email-hint" class="hint">Optional — used only if the Clerk needs to verify your submission.</span>
            <input id="pc-email" name="citizen_email" type="email" autocomplete="email" aria-describedby="pc-email-hint" data-error="pc-email-err">
            <div id="pc-email-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a valid email address (you@example.com).</div>
          </div>
          <div class="field">
            <label for="pc-item">Agenda Item</label>
            <select id="pc-item" name="agenda_item_id">
              <option value="">General Public Comment</option>
              ${agendaItems.map((it) => `<option value="${it.id}">${escapeText(it.item_number)} — ${escapeText(it.title)}</option>`).join('')}
            </select>
          </div>
          <fieldset class="civic-fieldset">
            <legend>Position on Agenda Item</legend>
            <div class="check-row"><input type="radio" id="pos-sup" name="position" value="Support" checked><label for="pos-sup">Support</label></div>
            <div class="check-row"><input type="radio" id="pos-opp" name="position" value="Oppose"><label for="pos-opp">Oppose</label></div>
            <div class="check-row"><input type="radio" id="pos-neu" name="position" value="Neutral"><label for="pos-neu">Neutral / Informational</label></div>
          </fieldset>
          <div class="field">
            <label for="pc-text">Written Testimony <span class="req-mark" aria-hidden="true">*</span></label>
            <textarea id="pc-text" name="comment_text" required minlength="10" data-error="pc-text-err"></textarea>
            <div id="pc-text-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter at least 10 characters of comment text.</div>
          </div>
          <div id="pc-feedback"></div>
          <div style="display:flex;justify-content:flex-end;gap:0.65rem;">
            <button type="button" class="btn btn-ghost" id="pc-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Record Public Comment</button>
          </div>
        </form>
      `, (body) => {
        body.querySelector('#pc-cancel').addEventListener('click', () => modal.close('cancel'));
        const form = body.querySelector('#public-comment-form');
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!form.reportValidity()) return;
          const fd = new FormData(form);
          const payload = Object.fromEntries(fd.entries());
          try {
            await api(`/api/v1/meetings/${meeting.id}/comments`, { method: 'POST', body: JSON.stringify(payload) });
            modal.close('submitted');
            announcePolite('Your public comment has been recorded.');
            await renderMeetingsView(meeting.id);
          } catch (err) {
            body.querySelector('#pc-feedback').innerHTML = `<div class="notice-box error" role="alert">${escapeText(err.message)}</div>`;
          }
        });
      });
    });
    return;
  }

  setPageTitle('Agendas, Minutes & Public Meetings Archive');
  const filterState = state.meetingFilter || { year: '', body: '', q: '', page: 1 };
  const qs = new URLSearchParams({ limit: '40', page: String(filterState.page) });
  if (filterState.year) qs.set('year', filterState.year);
  if (filterState.body) qs.set('body', filterState.body);
  if (filterState.q) qs.set('q', filterState.q);

  const [data, archRes] = await Promise.all([
    api(`/api/v1/meetings?${qs.toString()}`),
    api('/api/v1/archive/granicus').catch(() => ({ available: false }))
  ]);

  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Public Meetings, Agendas &amp; Minutes Archive</h1>
        <p>Open-source replacement for legacy municipal meeting portals. Showing <strong>${data.total.toLocaleString()}</strong> archived meetings across <strong>${data.years.length}</strong> years and <strong>${data.bodies.length}</strong> governing bodies.</p>
      </div>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
        ${archRes.available ? `<a class="btn btn-primary btn-sm" href="/api/v1/archive/granicus/file/meetings-all.csv">Full Archive CSV</a>
        <a class="btn btn-secondary btn-sm" href="/api/v1/archive/granicus/file/agenda-items-all.csv">All Agenda Items CSV</a>
        <a class="btn btn-secondary btn-sm" href="/api/v1/archive/granicus/file/documents-manifest.csv">All PDFs Manifest CSV</a>` : `<a class="btn btn-secondary btn-sm" href="/api/v1/export/csv/meetings">Export CSV</a>`}
        <a class="btn btn-ghost btn-sm" href="/feeds/calendar.ics">Subscribe (.ics)</a>
      </div>
    </div>

    ${archRes.available ? `
      <div class="notice-box success" style="margin-bottom:1.25rem;">
        <strong>Historical Archive Vault Active (${escapeText(archRes.summary.yearSpan)}):</strong>
        Preserved <strong>${archRes.summary.totalMeetings.toLocaleString()}</strong> meetings,
        <strong>${archRes.summary.totalAgendaItems.toLocaleString()}</strong> agenda items,
        <strong>${archRes.summary.totalLegislativeDossiers.toLocaleString()}</strong> full staff reports,
        <strong>${archRes.summary.totalDocumentLinks.toLocaleString()}</strong> document/video links, and
        <strong>${archRes.summary.localPdfsDownloaded}</strong> local offline Minutes PDFs (${archRes.summary.localPdfsSizeMb} MB).
      </div>
    ` : ''}

    <search>
      <form id="meetings-filter-form" class="card" style="margin-bottom:1.25rem;flex-direction:row;flex-wrap:wrap;align-items:flex-end;gap:0.75rem;">
        <div class="field" style="margin:0;min-width:9rem;">
          <label for="mf-year">Year</label>
          <select id="mf-year" name="year">
            <option value="">All Years (${data.years[data.years.length - 1] || ''}–${data.years[0] || ''})</option>
            ${data.years.map((y) => `<option value="${y}" ${String(filterState.year) === String(y) ? 'selected' : ''}>${y}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="margin:0;flex:1 1 14rem;">
          <label for="mf-body">Board or Commission</label>
          <select id="mf-body" name="body">
            <option value="">All Governing Bodies (${data.bodies.length})</option>
            ${data.bodies.map((b) => `<option value="${escapeText(b)}" ${filterState.body === b ? 'selected' : ''}>${escapeText(b)}</option>`).join('')}
          </select>
        </div>
        <div class="field" style="margin:0;flex:2 1 16rem;">
          <label for="mf-q">Search Agendas, Ordinances, Vendors &amp; Staff Reports</label>
          <input id="mf-q" name="q" type="search" value="${escapeText(filterState.q)}" placeholder="e.g. Main Street, budget, zoning, parking, bond...">
        </div>
        <div style="display:flex;gap:0.45rem;">
          <button type="submit" class="btn btn-primary">Filter Archive</button>
          <button type="button" id="mf-reset" class="btn btn-ghost">Reset</button>
        </div>
      </form>
    </search>

    <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="meetings-cap">
      <table class="civic-table">
        <caption id="meetings-cap">Archived Meetings (Page ${data.page} of ${data.totalPages} · ${data.total.toLocaleString()} matching records)</caption>
        <thead>
          <tr>
            <th scope="col">Date &amp; Time</th>
            <th scope="col">Governing Body</th>
            <th scope="col">Meeting &amp; Archived Documents</th>
            <th scope="col">Status</th>
            <th scope="col">Packet</th>
          </tr>
        </thead>
        <tbody>
          ${data.meetings.map((m) => `
            <tr>
              <th scope="row">${escapeText(m.meeting_date)}<br><small>${escapeText(m.start_time)}</small></th>
              <td data-label="Body"><strong>${escapeText(m.body_name)}</strong></td>
              <td data-label="Meeting">
                <strong>${escapeText(m.title)}</strong>
                <div style="display:flex;gap:0.35rem;flex-wrap:wrap;margin-top:0.35rem;">
                  ${m.agenda_url ? `<a class="badge badge-neutral" href="${escapeText(m.agenda_url)}" target="_blank" rel="noopener noreferrer">Agenda</a>` : ''}
                  ${m.packet_url ? `<a class="badge badge-neutral" href="${escapeText(m.packet_url)}" target="_blank" rel="noopener noreferrer">Packet</a>` : ''}
                  ${m.brief_minutes_url ? `<a class="badge badge-neutral" href="${escapeText(m.brief_minutes_url)}" target="_blank" rel="noopener noreferrer">Brief Min</a>` : ''}
                  ${m.minutes_pdf_url ? `<a class="badge badge-info" href="${escapeText(m.minutes_pdf_url)}" target="_blank" rel="noopener noreferrer">Minutes PDF</a>` : ''}
                  ${m.local_minutes_path ? `<a class="badge badge-success" href="/api/v1/archive/granicus/pdf/${encodeURIComponent(m.local_minutes_path)}" target="_blank" rel="noopener noreferrer">Offline PDF</a>` : ''}
                  ${m.video_url ? `<a class="badge badge-warning" href="${escapeText(m.video_url)}" target="_blank" rel="noopener noreferrer">Video</a>` : ''}
                </div>
              </td>
              <td data-label="Status">${statusBadge(m.status)}</td>
              <td data-label="Packet">
                <a class="btn btn-primary btn-sm" href="#meetings/${m.id}">Items (${m.agenda_count})</a>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:1rem;flex-wrap:wrap;gap:0.5rem;">
      <span>Page <strong>${data.page}</strong> of <strong>${data.totalPages}</strong> (${data.total.toLocaleString()} meetings)</span>
      <div style="display:flex;gap:0.5rem;">
        <button type="button" class="btn btn-secondary btn-sm" id="mf-prev" ${data.page <= 1 ? 'disabled' : ''}>← Previous Page</button>
        <button type="button" class="btn btn-secondary btn-sm" id="mf-next" ${data.page >= data.totalPages ? 'disabled' : ''}>Next Page →</button>
      </div>
    </div>
  `;

  document.getElementById('meetings-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    state.meetingFilter = { year: String(fd.get('year') || ''), body: String(fd.get('body') || ''), q: String(fd.get('q') || '').trim(), page: 1 };
    renderMeetingsView(null);
  });
  document.getElementById('mf-reset').addEventListener('click', () => {
    state.meetingFilter = { year: '', body: '', q: '', page: 1 };
    renderMeetingsView(null);
  });
  document.getElementById('mf-prev').addEventListener('click', () => {
    state.meetingFilter = { ...filterState, page: Math.max(1, data.page - 1) };
    renderMeetingsView(null);
  });
  document.getElementById('mf-next').addEventListener('click', () => {
    state.meetingFilter = { ...filterState, page: Math.min(data.totalPages, data.page + 1) };
    renderMeetingsView(null);
  });
}

async function renderServices311View() {
  heroEl.hidden = true;
  setPageTitle('311 Citizen Service Requests');
  const { requests } = await api('/api/v1/service-requests');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">311 Citizen Service Request Portal</h1>
        <p>Report non-emergency neighborhood issues (potholes, streetlights, water, parks, ADA barriers) and track department resolution live — replacing Granicus govService.</p>
      </div>
      <a class="btn btn-secondary btn-sm" href="/api/v1/export/csv/service_requests">Open Data CSV</a>
    </div>

    <div class="card-grid-2" style="margin-block-end:2rem;">
      <section class="card" aria-labelledby="sr-submit-h">
        <h2 id="sr-submit-h">Submit a New 311 Request</h2>
        <form id="sr-create-form" novalidate>
          <input type="text" name="website_hp" tabindex="-1" aria-hidden="true" class="visually-hidden" autocomplete="off">
          <div class="field">
            <label for="sr-cat">Issue Category <span class="req-mark" aria-hidden="true">*</span></label>
            <select id="sr-cat" name="category" required>
              <option value="Streets & Potholes">Streets &amp; Potholes</option>
              <option value="Streetlights & Signals">Streetlights &amp; Signals</option>
              <option value="Water & Sewer">Water &amp; Sewer</option>
              <option value="Sanitation & Recycling">Sanitation &amp; Recycling</option>
              <option value="Parks & Trails">Parks &amp; Trails</option>
              <option value="Code Enforcement">Code Enforcement</option>
              <option value="Website / ADA Barrier">Website / ADA Barrier</option>
            </select>
          </div>
          <div class="field">
            <label for="sr-title">Short Summary <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="sr-title" name="title" required minlength="5" data-error="sr-title-err">
            <div id="sr-title-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a short title describing the issue (at least 5 characters).</div>
          </div>
          <div class="field">
            <label for="sr-loc">Street Address or Intersection <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="sr-loc" name="location_address" required autocomplete="street-address" data-error="sr-loc-err">
            <div id="sr-loc-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter the location or nearest cross street.</div>
          </div>
          <div class="field">
            <label for="sr-desc">Details <span class="req-mark" aria-hidden="true">*</span></label>
            <textarea id="sr-desc" name="description" required minlength="10" data-error="sr-desc-err"></textarea>
            <div id="sr-desc-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Describe the issue so field crews can locate and fix it.</div>
          </div>
          <div class="field">
            <label for="sr-name">Your Full Name <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="sr-name" name="reporter_name" required autocomplete="name" data-error="sr-name-err">
            <div id="sr-name-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter your name.</div>
          </div>
          <div class="field">
            <label for="sr-email">Email for Status Updates</label>
            <span id="sr-email-hint" class="hint">Format: you@example.com</span>
            <input id="sr-email" name="reporter_email" type="email" autocomplete="email" aria-describedby="sr-email-hint" data-error="sr-email-err">
            <div id="sr-email-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a valid email address.</div>
          </div>
          <div id="sr-create-result" role="status" aria-live="polite"></div>
          <button type="submit" class="btn btn-primary">Submit 311 Request</button>
        </form>
      </section>

      <section class="card" aria-labelledby="sr-track-h">
        <h2 id="sr-track-h">Track an Existing Ticket</h2>
        <p>Enter your tracking number (for example <code>SR-2026-0002</code>) to check live crew status.</p>
        <search>
          <form id="sr-track-form" style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-block:0.75rem;">
            <label for="sr-track-input" class="visually-hidden">Ticket Number</label>
            <input id="sr-track-input" name="ticket" type="search" placeholder="SR-2026-0002" required style="flex:1;min-block-size:48px;padding:0.6rem;border:2px solid var(--border-strong);border-radius:var(--radius-sm);font:inherit;">
            <button type="submit" class="btn btn-secondary">Lookup Ticket</button>
          </form>
        </search>
        <div id="sr-track-result" role="status" aria-live="polite"></div>
      </section>
    </div>

    <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="sr-table-cap">
      <table class="civic-table">
        <caption id="sr-table-cap">Recent Public 311 Service Requests</caption>
        <thead>
          <tr>
            <th scope="col">Ticket #</th>
            <th scope="col">Category &amp; Issue</th>
            <th scope="col">Location</th>
            <th scope="col">Department</th>
            <th scope="col">Status &amp; Notes</th>
          </tr>
        </thead>
        <tbody>
          ${requests.map((r) => `
            <tr>
              <th scope="row"><code>${escapeText(r.ticket_code)}</code></th>
              <td data-label="Issue"><strong>${escapeText(r.title)}</strong><br><small>${escapeText(r.category)}</small></td>
              <td data-label="Location">${escapeText(r.location_address)}</td>
              <td data-label="Department">${escapeText(r.department)}</td>
              <td data-label="Status">
                ${statusBadge(r.status)}
                ${r.staff_notes ? `<div style="font-size:0.84rem;margin-top:0.3rem;color:var(--text-secondary);">${escapeText(r.staff_notes)}</div>` : ''}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  formValidator.primeFields(viewRoot);

  document.getElementById('sr-create-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    const payload = Object.fromEntries(new FormData(form).entries());
    const out = document.getElementById('sr-create-result');
    try {
      const res = await api('/api/v1/service-requests', { method: 'POST', body: JSON.stringify(payload) });
      out.innerHTML = `<div class="notice-box success"><strong>Submitted!</strong> Your 311 Ticket Number is <code>${escapeText(res.ticket_code)}</code> (Routed to ${escapeText(res.department)}).</div>`;
      form.reset();
      announcePolite(`Service request created with ticket ${res.ticket_code}`);
      setTimeout(() => renderServices311View(), 1200);
    } catch (err) {
      out.innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
    }
  });

  document.getElementById('sr-track-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ticket = document.getElementById('sr-track-input').value.trim();
    const out = document.getElementById('sr-track-result');
    try {
      const { request } = await api(`/api/v1/service-requests?ticket=${encodeURIComponent(ticket)}`);
      out.innerHTML = `
        <div class="notice-box success">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <strong>${escapeText(request.ticket_code)} — ${escapeText(request.title)}</strong>
            ${statusBadge(request.status)}
          </div>
          <p style="margin:0.4rem 0;"><strong>Department:</strong> ${escapeText(request.department)} · <strong>Location:</strong> ${escapeText(request.location_address)}</p>
          <p style="margin:0.4rem 0;">${escapeText(request.description)}</p>
          ${request.staff_notes ? `<p style="margin:0.4rem 0;"><strong>Staff Resolution Note:</strong> ${escapeText(request.staff_notes)}</p>` : ''}
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
    }
  });
}

async function renderFoiaView() {
  heroEl.hidden = true;
  setPageTitle('FOIA & Public Records Portal');
  const { requests } = await api('/api/v1/foia');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">FOIA &amp; Public Records Center</h1>
        <p>Submit statutory public records requests with automatic 5-business-day SLA tracking and browse publicly released records — replacing Granicus GovQA.</p>
      </div>
      <a class="btn btn-secondary btn-sm" href="/api/v1/export/csv/foia_requests">Public Releases CSV</a>
    </div>

    <div class="card-grid-2" style="margin-block-end:2rem;">
      <section class="card" aria-labelledby="foia-sub-h">
        <h2 id="foia-sub-h">Request Public Records</h2>
        <form id="foia-form" novalidate>
          <input type="text" name="website_hp" tabindex="-1" aria-hidden="true" class="visually-hidden" autocomplete="off">
          <div class="field">
            <label for="foia-name">Requester Name <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="foia-name" name="requester_name" required autocomplete="name" data-error="foia-name-err">
            <div id="foia-name-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter your full name or organization.</div>
          </div>
          <div class="field">
            <label for="foia-email">Email Address <span class="req-mark" aria-hidden="true">*</span></label>
            <span id="foia-email-hint" class="hint">Format: you@example.com</span>
            <input id="foia-email" name="requester_email" type="email" required autocomplete="email" aria-describedby="foia-email-hint" data-error="foia-email-err">
            <div id="foia-email-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a valid email address for records delivery.</div>
          </div>
          <div class="field">
            <label for="foia-dept">Department</label>
            <select id="foia-dept" name="department">
              <option value="City Clerk">City Clerk (General)</option>
              <option value="Information Technology">Information Technology</option>
              <option value="Public Works">Public Works</option>
              <option value="Finance">Finance &amp; Procurement</option>
              <option value="Community Development">Community Development</option>
            </select>
          </div>
          <div class="field">
            <label for="foia-subj">Subject <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="foia-subj" name="subject" required data-error="foia-subj-err">
            <div id="foia-subj-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a brief subject for the requested records.</div>
          </div>
          <div class="field">
            <label for="foia-det">Records Description &amp; Date Range <span class="req-mark" aria-hidden="true">*</span></label>
            <textarea id="foia-det" name="details" required minlength="10" data-error="foia-det-err"></textarea>
            <div id="foia-det-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Specify which documents and date ranges you are requesting.</div>
          </div>
          <div id="foia-out" role="status" aria-live="polite"></div>
          <button type="submit" class="btn btn-primary">Submit FOIA Request</button>
        </form>
      </section>

      <section class="card" aria-labelledby="foia-track-h">
        <h2 id="foia-track-h">Track Request &amp; Public Reading Room</h2>
        <search>
          <form id="foia-track-form" style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-block:0.5rem 1rem;">
            <label for="foia-code" class="visually-hidden">FOIA Tracking Code</label>
            <input id="foia-code" type="search" placeholder="FOIA-2026-0001" required style="flex:1;min-block-size:48px;padding:0.6rem;border:2px solid var(--border-strong);border-radius:var(--radius-sm);font:inherit;">
            <button type="submit" class="btn btn-secondary">Check Status</button>
          </form>
        </search>
        <div id="foia-track-out" role="status" aria-live="polite"></div>

        <h3 style="margin-block:1rem 0.5rem;">Publicly Released Records Archive</h3>
        ${requests.map((r) => `
          <div style="padding:0.85rem;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);margin-block-end:0.65rem;">
            <div class="card-meta"><code>${escapeText(r.tracking_code)}</code> ${statusBadge(r.status)} <span>${escapeText(r.department)}</span></div>
            <strong>${escapeText(r.subject)}</strong>
            <p style="font-size:0.88rem;margin-top:0.25rem;">${escapeText(r.response_notes)}</p>
          </div>
        `).join('')}
      </section>
    </div>
  `;
  formValidator.primeFields(viewRoot);

  document.getElementById('foia-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    const out = document.getElementById('foia-out');
    try {
      const res = await api('/api/v1/foia', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
      out.innerHTML = `<div class="notice-box success"><strong>FOIA Request Logged!</strong> Tracking Code: <code>${escapeText(res.tracking_code)}</code> · Statutory Response Due: <strong>${escapeText(res.due_date)}</strong>.</div>`;
      form.reset();
    } catch (err) {
      out.innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
    }
  });

  document.getElementById('foia-track-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('foia-code').value.trim();
    const out = document.getElementById('foia-track-out');
    try {
      const { request } = await api(`/api/v1/foia?tracking=${encodeURIComponent(code)}`);
      out.innerHTML = `
        <div class="notice-box success">
          <strong>${escapeText(request.tracking_code)}</strong> ${statusBadge(request.status)}
          <p style="margin:0.35rem 0;"><strong>${escapeText(request.subject)}</strong> (${escapeText(request.department)})</p>
          <p style="margin:0.25rem 0;">Statutory Due Date: <strong>${escapeText(request.due_date)}</strong></p>
          ${request.response_notes ? `<p style="margin:0.25rem 0;">${escapeText(request.response_notes)}</p>` : ''}
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
    }
  });
}

async function renderFormsView() {
  heroEl.hidden = true;
  setPageTitle('Online Civic Forms & Permits');
  const { forms } = await api('/api/v1/forms');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Online Civic Forms &amp; Permits</h1>
        <p>Dynamic accessible digital forms managed in CivicPulse — replacing GovWeb Forms and Granicus OpenForms.</p>
      </div>
    </div>
    <div class="card-grid">
      ${forms.map((f) => `
        <article class="card">
          <div class="card-meta"><span class="badge badge-info">${escapeText(f.department)}</span> <span>${f.fields.length} fields</span></div>
          <h2>${escapeText(f.title)}</h2>
          <p>${escapeText(f.description)}</p>
          <div class="card-actions">
            <button type="button" class="btn btn-primary btn-sm open-dynamic-form" data-slug="${escapeText(f.slug)}">Open &amp; Complete Form</button>
          </div>
        </article>
      `).join('')}
    </div>
  `;

  for (const btn of viewRoot.querySelectorAll('.open-dynamic-form')) {
    btn.addEventListener('click', () => {
      const formDef = forms.find((x) => x.slug === btn.dataset.slug);
      if (!formDef) return;
      const fieldsHtml = formDef.fields.map((fld, idx) => {
        const fid = `dyn-${formDef.slug}-${idx}`;
        const req = fld.required ? 'required' : '';
        const reqMark = fld.required ? '<span class="req-mark" aria-hidden="true">*</span>' : '';
        const hintHtml = fld.hint ? `<span id="${fid}-hint" class="hint">${escapeText(fld.hint)}</span>` : '';
        const desc = fld.hint ? `aria-describedby="${fid}-hint"` : '';
        let control = '';
        if (fld.type === 'select') {
          control = `<select id="${fid}" name="${escapeText(fld.name)}" ${req} ${desc}>${(fld.options || []).map((o) => `<option value="${escapeText(o)}">${escapeText(o)}</option>`).join('')}</select>`;
        } else if (fld.type === 'textarea') {
          control = `<textarea id="${fid}" name="${escapeText(fld.name)}" ${req} ${desc} data-error="${fid}-err"></textarea>`;
        } else if (fld.type === 'address') {
          control = `<textarea id="${fid}" name="${escapeText(fld.name)}" autocomplete="street-address" ${req} ${desc} data-error="${fid}-err"></textarea>`;
        } else {
          const t = ['date', 'email', 'tel'].includes(fld.type) ? fld.type : 'text';
          control = `<input id="${fid}" name="${escapeText(fld.name)}" type="${t}" ${req} ${desc} data-error="${fid}-err">`;
        }
        return `
          <div class="field">
            <label for="${fid}">${escapeText(fld.label)} ${reqMark}</label>
            ${hintHtml}
            ${control}
            <div id="${fid}-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Please complete "${escapeText(fld.label)}".</div>
          </div>
        `;
      }).join('');

      openModal(formDef.title, `
        <p style="margin-top:0;color:var(--text-secondary);">${escapeText(formDef.description)}</p>
        <form id="dyn-submit-form" novalidate>
          <input type="text" name="website_hp" tabindex="-1" aria-hidden="true" class="visually-hidden" autocomplete="off">
          <div class="field">
            <label for="dyn-sname">Your Full Name <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="dyn-sname" name="_submitter_name" required autocomplete="name" data-error="dyn-sname-err" autofocus>
            <div id="dyn-sname-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter your full name.</div>
          </div>
          <div class="field">
            <label for="dyn-semail">Your Email Address <span class="req-mark" aria-hidden="true">*</span></label>
            <input id="dyn-semail" name="_submitter_email" type="email" required autocomplete="email" data-error="dyn-semail-err">
            <div id="dyn-semail-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a valid email address.</div>
          </div>
          ${fieldsHtml}
          <div id="dyn-out" role="status" aria-live="polite"></div>
          <div style="display:flex;justify-content:flex-end;gap:0.65rem;">
            <button type="button" class="btn btn-ghost" id="dyn-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Submit Form</button>
          </div>
        </form>
      `, (body) => {
        body.querySelector('#dyn-cancel').addEventListener('click', () => modal.close('cancel'));
        const fEl = body.querySelector('#dyn-submit-form');
        fEl.addEventListener('submit', async (e) => {
          e.preventDefault();
          if (!fEl.reportValidity()) return;
          const entries = Object.fromEntries(new FormData(fEl).entries());
          const submitter_name = entries._submitter_name;
          const submitter_email = entries._submitter_email;
          const website_hp = entries.website_hp;
          delete entries._submitter_name;
          delete entries._submitter_email;
          delete entries.website_hp;
          try {
            const res = await api(`/api/v1/forms/${encodeURIComponent(formDef.slug)}/submit`, {
              method: 'POST',
              body: JSON.stringify({ submitter_name, submitter_email, website_hp, data: entries })
            });
            body.querySelector('#dyn-out').innerHTML = `<div class="notice-box success"><strong>Submission Received!</strong> Reference Code: <code>${escapeText(res.reference_code)}</code>.</div>`;
            fEl.querySelector('button[type="submit"]').disabled = true;
            announcePolite(`Form submitted. Reference code ${res.reference_code}`);
          } catch (err) {
            body.querySelector('#dyn-out').innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
          }
        });
      });
    });
  }
}

async function renderBidsView() {
  heroEl.hidden = true;
  setPageTitle('Bids & RFPs Procurement Portal');
  const { bids } = await api('/api/v1/bids');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Bids, RFPs &amp; Municipal Procurement</h1>
        <p>Transparent open bidding with online vendor submission, RSS notifications, and CSV open-data export.</p>
      </div>
      <div style="display:flex;gap:0.5rem;">
        <a class="btn btn-secondary btn-sm" href="/api/v1/export/csv/bids">Download CSV</a>
        <a class="btn btn-secondary btn-sm" href="/feeds/bids.xml">Bids RSS Feed</a>
      </div>
    </div>
    <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="bids-cap">
      <table class="civic-table">
        <caption id="bids-cap">Municipal RFPs, Bids &amp; Contract Awards</caption>
        <thead>
          <tr>
            <th scope="col">Solicitation #</th>
            <th scope="col">Project &amp; Scope</th>
            <th scope="col">Department</th>
            <th scope="col">Est. Value</th>
            <th scope="col">Closing Date</th>
            <th scope="col">Status &amp; Action</th>
          </tr>
        </thead>
        <tbody>
          ${bids.map((b) => `
            <tr>
              <th scope="row"><code>${escapeText(b.bid_number)}</code></th>
              <td data-label="Project"><strong>${escapeText(b.title)}</strong><div style="font-size:0.85rem;color:var(--text-secondary);">${escapeText(b.description)}</div></td>
              <td data-label="Department">${escapeText(b.department)}</td>
              <td data-label="Est. Value">${escapeText(b.estimated_value)}</td>
              <td data-label="Closing Date">${escapeText(b.close_date)}</td>
              <td data-label="Status">
                ${statusBadge(b.status)}
                ${b.awarded_vendor ? `<div style="font-size:0.83rem;margin-top:0.25rem;">Awarded: <strong>${escapeText(b.awarded_vendor)}</strong></div>` : ''}
                ${b.status === 'open' ? `<div style="margin-top:0.45rem;"><button type="button" class="btn btn-primary btn-sm submit-bid-btn" data-id="${b.id}">Submit Proposal</button></div>` : ''}
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  for (const btn of viewRoot.querySelectorAll('.submit-bid-btn')) {
    btn.addEventListener('click', () => {
      const bid = bids.find((x) => x.id === Number(btn.dataset.id));
      openModal(`Submit Bid Proposal — ${bid.bid_number}`, `
        <p style="margin-top:0;"><strong>${escapeText(bid.title)}</strong> (Closes ${escapeText(bid.close_date)})</p>
        <form id="bid-sub-form" novalidate>
          <div class="field"><label for="bs-vendor">Company / Vendor Name <span class="req-mark" aria-hidden="true">*</span></label><input id="bs-vendor" name="vendor_name" required autofocus data-error="bs-v-err"><div id="bs-v-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter legal vendor name.</div></div>
          <div class="field"><label for="bs-cname">Contact Person <span class="req-mark" aria-hidden="true">*</span></label><input id="bs-cname" name="contact_name" required autocomplete="name" data-error="bs-c-err"><div id="bs-c-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter primary contact name.</div></div>
          <div class="field"><label for="bs-email">Contact Email <span class="req-mark" aria-hidden="true">*</span></label><input id="bs-email" name="contact_email" type="email" required autocomplete="email" data-error="bs-e-err"><div id="bs-e-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a valid email.</div></div>
          <div class="field"><label for="bs-amt">Proposed Bid Amount <span class="req-mark" aria-hidden="true">*</span></label><input id="bs-amt" name="proposed_amount" required placeholder="$125,000" data-error="bs-a-err"><div id="bs-a-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter proposed contract amount.</div></div>
          <div class="field"><label for="bs-notes">Proposal Summary &amp; Qualifications</label><textarea id="bs-notes" name="proposal_notes"></textarea></div>
          <div id="bs-out" role="status" aria-live="polite"></div>
          <div style="display:flex;justify-content:flex-end;gap:0.65rem;">
            <button type="button" class="btn btn-ghost" id="bs-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Submit Sealed Proposal</button>
          </div>
        </form>
      `, (body) => {
        body.querySelector('#bs-cancel').addEventListener('click', () => modal.close('cancel'));
        body.querySelector('#bid-sub-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          if (!form.reportValidity()) return;
          try {
            const res = await api(`/api/v1/bids/${bid.id}/submissions`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
            body.querySelector('#bs-out').innerHTML = `<div class="notice-box success"><strong>Bid Recorded!</strong> Confirmation: <code>${escapeText(res.confirmation)}</code>.</div>`;
            form.querySelector('button[type="submit"]').disabled = true;
          } catch (err) {
            body.querySelector('#bs-out').innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
          }
        });
      });
    });
  }
}

async function renderJobsView() {
  heroEl.hidden = true;
  setPageTitle('Municipal Jobs & Careers');
  const { jobs } = await api('/api/v1/jobs');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Municipal Careers &amp; Job Openings</h1>
        <p>Serve your community. Equal Opportunity Employer with transparent salary ranges and direct online applications.</p>
      </div>
      <a class="btn btn-secondary btn-sm" href="/api/v1/export/csv/jobs">Download CSV</a>
    </div>
    <div class="card-grid">
      ${jobs.map((j) => `
        <article class="card">
          <div class="card-meta">
            <code>${escapeText(j.job_code)}</code>
            <span class="badge badge-info">${escapeText(j.department)}</span>
            ${statusBadge(j.status)}
          </div>
          <h2>${escapeText(j.title)}</h2>
          <p><strong>${escapeText(j.salary_range)}</strong> · ${escapeText(j.employment_type)} · ${escapeText(j.location)}</p>
          <p>${escapeText(j.description)}</p>
          <p style="font-size:0.86rem;"><strong>Requirements:</strong> ${escapeText(j.requirements)}</p>
          <div class="card-actions">
            ${j.status === 'open' ? `<button type="button" class="btn btn-primary btn-sm apply-job-btn" data-id="${j.id}">Apply Online (Closes ${escapeText(j.close_date)})</button>` : ''}
          </div>
        </article>
      `).join('')}
    </div>
  `;

  for (const btn of viewRoot.querySelectorAll('.apply-job-btn')) {
    btn.addEventListener('click', () => {
      const job = jobs.find((x) => x.id === Number(btn.dataset.id));
      openModal(`Apply for ${job.title}`, `
        <p style="margin-top:0;"><code>${escapeText(job.job_code)}</code> · ${escapeText(job.department)} · ${escapeText(job.salary_range)}</p>
        <form id="job-apply-form" novalidate>
          <div class="field"><label for="ja-name">Full Name <span class="req-mark" aria-hidden="true">*</span></label><input id="ja-name" name="applicant_name" required autocomplete="name" autofocus data-error="ja-n-err"><div id="ja-n-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter your full name.</div></div>
          <div class="field"><label for="ja-email">Email Address <span class="req-mark" aria-hidden="true">*</span></label><input id="ja-email" name="applicant_email" type="email" required autocomplete="email" data-error="ja-e-err"><div id="ja-e-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a valid email address.</div></div>
          <div class="field"><label for="ja-phone">Phone Number</label><input id="ja-phone" name="applicant_phone" type="tel" autocomplete="tel"></div>
          <div class="field"><label for="ja-cl">Qualifications &amp; Cover Letter <span class="req-mark" aria-hidden="true">*</span></label><textarea id="ja-cl" name="cover_letter" required minlength="20" data-error="ja-c-err"></textarea><div id="ja-c-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Summarize your qualifications (at least 20 characters).</div></div>
          <div id="ja-out" role="status" aria-live="polite"></div>
          <div style="display:flex;justify-content:flex-end;gap:0.65rem;">
            <button type="button" class="btn btn-ghost" id="ja-cancel">Cancel</button>
            <button type="submit" class="btn btn-primary">Submit Application</button>
          </div>
        </form>
      `, (body) => {
        body.querySelector('#ja-cancel').addEventListener('click', () => modal.close('cancel'));
        body.querySelector('#job-apply-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          if (!form.reportValidity()) return;
          try {
            const res = await api(`/api/v1/jobs/${job.id}/apply`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
            body.querySelector('#ja-out').innerHTML = `<div class="notice-box success"><strong>Application Submitted!</strong> Confirmation ID: <code>${escapeText(res.confirmation)}</code>.</div>`;
            form.querySelector('button[type="submit"]').disabled = true;
          } catch (err) {
            body.querySelector('#ja-out').innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
          }
        });
      });
    });
  }
}

async function renderFacilitiesView() {
  heroEl.hidden = true;
  setPageTitle('Facilities & Parks Directory');
  const { facilities } = await api('/api/v1/facilities');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Public Facilities, Parks &amp; Libraries</h1>
        <p>Locations, operating hours, amenities, and verified ADA accessibility details.</p>
      </div>
      <a class="btn btn-secondary btn-sm" href="/api/v1/export/csv/facilities">Download CSV</a>
    </div>
    <div class="card-grid">
      ${facilities.map((f) => `
        <article class="card">
          <div class="card-meta">
            <span class="badge badge-info">${escapeText(f.facility_type)}</span>
            ${f.reservable ? '<span class="badge badge-success">Reservable</span>' : ''}
          </div>
          <h2>${escapeText(f.name)}</h2>
          <p><strong>Address:</strong> ${escapeText(f.address)}<br><strong>Hours:</strong> ${escapeText(f.hours)}<br><strong>Phone:</strong> ${escapeText(f.phone)}</p>
          <p>${escapeText(f.description)}</p>
          <p style="font-size:0.86rem;"><strong>Amenities:</strong> ${escapeText(f.amenities)}</p>
          <p style="font-size:0.86rem;color:var(--status-success);"><strong>ADA Accessibility:</strong> ${escapeText(f.ada_features)}</p>
          ${f.reservable ? `<div class="card-actions"><button type="button" class="btn btn-primary btn-sm book-fac-btn" data-id="${f.id}">Book Facility / Pavilion</button></div>` : ''}
        </article>
      `).join('')}
    </div>
  `;

  for (const btn of viewRoot.querySelectorAll('.book-fac-btn')) {
    btn.addEventListener('click', () => {
      const fac = facilities.find((x) => x.id === Number(btn.dataset.id));
      if (fac) crm.openFacilityBookingModal(fac);
    });
  }
}

async function renderCalendarView() {
  heroEl.hidden = true;
  setPageTitle('Community & Municipal Calendar');
  const { events } = await api('/api/v1/calendar');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Community &amp; Municipal Calendar</h1>
        <p>Public hearings, civic workshops, parks events, and sanitation schedules. Export directly to Google Calendar, Outlook, or Apple Calendar.</p>
      </div>
      <a class="btn btn-primary btn-sm" href="/feeds/calendar.ics">Download Full iCalendar (.ics)</a>
    </div>
    <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="cal-cap">
      <table class="civic-table">
        <caption id="cal-cap">Upcoming Civic Falls Events</caption>
        <thead>
          <tr><th scope="col">Date &amp; Time</th><th scope="col">Event</th><th scope="col">Category</th><th scope="col">Location</th></tr>
        </thead>
        <tbody>
          ${events.map((ev) => `
            <tr>
              <th scope="row">${escapeText(ev.event_date)}<br><small>${escapeText(ev.start_time)}–${escapeText(ev.end_time)}</small></th>
              <td data-label="Event"><strong>${escapeText(ev.title)}</strong><div style="font-size:0.86rem;color:var(--text-secondary);">${escapeText(ev.description)}</div></td>
              <td data-label="Category"><span class="badge badge-info">${escapeText(ev.category)}</span></td>
              <td data-label="Location">${escapeText(ev.location)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function renderNewsView() {
  heroEl.hidden = true;
  setPageTitle('News Releases & Press Room');
  const { news } = await api('/api/v1/news');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Official News Releases &amp; Press Room</h1>
        <p>Verified municipal press releases with standard RSS 2.0 syndication.</p>
      </div>
      <a class="btn btn-secondary btn-sm" href="/feeds/news.xml">RSS 2.0 Feed</a>
    </div>
    <div style="display:grid;gap:1.5rem;" id="news-articles-list">
      ${news.map((n, idx) => `
        <article class="prose-article">
          <div class="card-meta" style="margin-block-end:0.5rem;">
            <span class="badge badge-info">${escapeText(n.category)}</span>
            <time datetime="${escapeText(n.published_at)}">${escapeText(n.published_at.slice(0, 10))}</time>
            <span>By ${escapeText(n.author_name)}</span>
          </div>
          <h2 style="margin-top:0;border:0;padding:0;">${escapeText(n.title)}</h2>
          <p style="font-weight:600;color:var(--text-secondary);">${escapeText(n.summary)}</p>
          <div class="news-body-slot" data-idx="${idx}"></div>
        </article>
      `).join('')}
    </div>
  `;
  const slots = viewRoot.querySelectorAll('.news-body-slot');
  for (let i = 0; i < news.length; i++) {
    await safeSetHTML(slots[i], news[i].body_html);
  }
}

async function renderDirectoryView() {
  heroEl.hidden = true;
  setPageTitle('Staff & Elected Officials Directory');
  const { staff } = await api('/api/v1/staff');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Staff &amp; Elected Officials Directory</h1>
        <p>Direct municipal contact information for Mayor, City Council, and department leadership.</p>
      </div>
      <a class="btn btn-secondary btn-sm" href="/api/v1/export/csv/staff">Download CSV</a>
    </div>
    <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="dir-cap">
      <table class="civic-table">
        <caption id="dir-cap">City of Civic Falls Leadership &amp; Department Contacts</caption>
        <thead>
          <tr><th scope="col">Name &amp; Role</th><th scope="col">Department</th><th scope="col">Email &amp; Phone</th><th scope="col">Office</th></tr>
        </thead>
        <tbody>
          ${staff.map((s) => `
            <tr>
              <th scope="row">${escapeText(s.full_name)} ${s.is_elected ? '<span class="badge badge-warning">Elected</span>' : ''}<br><small style="font-weight:500;color:var(--text-secondary);">${escapeText(s.title)}</small></th>
              <td data-label="Department">${escapeText(s.department)}</td>
              <td data-label="Contact"><a href="mailto:${escapeText(s.email)}">${escapeText(s.email)}</a><br>${escapeText(s.phone)}</td>
              <td data-label="Office">${escapeText(s.office_location)}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function renderResourcesView() {
  heroEl.hidden = true;
  setPageTitle('Resource Directory & Open Data');
  const { resources } = await api('/api/v1/resources');
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Resource Directory &amp; Open Data Hub</h1>
        <p>Municipal ordinances, open budgets, ADA plans, and machine-readable datasets with zero vendor lock-in.</p>
      </div>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
        <a class="btn btn-primary btn-sm" href="/api/v1/export/json">Full Open-Data Archive (JSON)</a>
        <a class="btn btn-secondary btn-sm" href="/api/v1/openapi.json">OpenAPI 3.1 Spec</a>
      </div>
    </div>
    <div class="card-grid">
      ${resources.map((r) => `
        <article class="card">
          <div class="card-meta">
            <span class="badge badge-info">${escapeText(r.category)}</span>
            <span class="badge badge-neutral">${escapeText(r.resource_type)}</span>
          </div>
          <h2>${escapeText(r.title)}</h2>
          <p>${escapeText(r.description)}</p>
          ${r.html_accessible_summary ? `<p style="font-size:0.86rem;background:var(--surface-subtle);padding:0.6rem;border-radius:var(--radius-sm);"><strong>Accessible HTML Summary:</strong> ${escapeText(r.html_accessible_summary)}</p>` : ''}
          <div class="card-actions">
            ${r.url_or_path ? `<a class="btn btn-secondary btn-sm" href="${escapeText(r.url_or_path)}">Open Resource</a>` : ''}
          </div>
        </article>
      `).join('')}
    </div>
  `;
}

async function renderSubscribeView() {
  heroEl.hidden = true;
  setPageTitle('Looped In — Citizen Notifications');
  const topics = state.bootstrap.topics || [];
  viewRoot.innerHTML = `
    <div class="section-header">
      <div>
        <h1 id="main-heading" tabindex="-1">Looped In — Email &amp; SMS Alert Subscriptions</h1>
        <p>Open-source replacement for Granicus govDelivery &amp; GovWeb Looped In. Subscribe only to the civic topics you care about.</p>
      </div>
    </div>
    <section class="card" style="max-inline-size:44rem;">
      <form id="subscribe-form" novalidate>
        <div class="field">
          <label for="sub-email">Email Address</label>
          <span id="sub-email-hint" class="hint">Format: resident@example.com (provide email, SMS phone, or both).</span>
          <input id="sub-email" name="email" type="email" autocomplete="email" aria-describedby="sub-email-hint" data-error="sub-email-err">
          <div id="sub-email-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a valid email address.</div>
        </div>
        <div class="field">
          <label for="sub-phone">Mobile Phone (SMS Alerts)</label>
          <span id="sub-phone-hint" class="hint">Optional — e.g. +1 555-234-5678 for Emergency Snow &amp; Water alerts.</span>
          <input id="sub-phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" aria-describedby="sub-phone-hint">
        </div>
        <fieldset class="civic-fieldset">
          <legend>Choose Notification Topics</legend>
          ${topics.map((t, i) => `
            <div class="check-row">
              <input type="checkbox" id="topic-${i}" name="topics" value="${escapeText(t.slug)}" ${i < 2 ? 'checked' : ''}>
              <label for="topic-${i}"><strong>${escapeText(t.name)}</strong> — <span style="color:var(--text-secondary);font-size:0.88rem;">${escapeText(t.description)}</span></label>
            </div>
          `).join('')}
        </fieldset>
        <div id="sub-result" role="status" aria-live="polite"></div>
        <button type="submit" class="btn btn-primary">Subscribe to Civic Alerts</button>
      </form>
    </section>
  `;
  formValidator.primeFields(viewRoot);

  document.getElementById('subscribe-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    const email = form.querySelector('#sub-email').value.trim();
    const phone = form.querySelector('#sub-phone').value.trim();
    const selected = [...form.querySelectorAll('input[name="topics"]:checked')].map((el) => el.value);
    const out = document.getElementById('sub-result');
    try {
      const res = await api('/api/v1/subscriptions', { method: 'POST', body: JSON.stringify({ email, phone, topics: selected }) });
      out.innerHTML = `<div class="notice-box success"><strong>Subscribed!</strong> You are enrolled via <strong>${escapeText(res.channel)}</strong> for ${res.topics.length} topic(s). Unsubscribe token: <code>${escapeText(res.unsubscribe_token)}</code>.</div>`;
      form.reset();
      announcePolite('Subscription saved successfully.');
    } catch (err) {
      out.innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
    }
  });
}

// ==================== SEARCH & ROUTING ====================

document.getElementById('global-search-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const q = document.getElementById('global-search-input').value.trim();
  if (!q) {
    searchSlot.hidden = true;
    searchSlot.innerHTML = '';
    return;
  }
  const res = await api(`/api/v1/search?q=${encodeURIComponent(q)}`);
  searchSlot.hidden = false;
  searchSlot.innerHTML = `
    <section class="search-results-box" aria-labelledby="search-res-h">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;">
        <h2 id="search-res-h" style="margin:0;">Search Results for “${escapeText(q)}” (${res.count})</h2>
        <button type="button" class="btn btn-ghost btn-sm" id="clear-search-btn">Clear Search</button>
      </div>
      ${res.results.length ? `
        <ul class="search-result-list">
          ${res.results.map((r) => `
            <li>
              <div class="card-meta"><span class="badge badge-info">${escapeText(r.module)}</span> <span>${escapeText(r.meta)}</span></div>
              <a href="${escapeText(r.link)}" style="font-weight:700;color:var(--navy-900);">${escapeText(r.title)}</a>
              <span style="font-size:0.88rem;color:var(--text-secondary);">${escapeText(r.snippet)}</span>
            </li>
          `).join('')}
        </ul>
      ` : '<p style="margin:0.75rem 0 0;">No matching records found. Try searching for "water", "budget", "engineer", "council", or "park".</p>'}
    </section>
  `;
  announcePolite(`Found ${res.count} search results for ${q}.`);
  document.getElementById('clear-search-btn').addEventListener('click', () => {
    searchSlot.hidden = true;
    searchSlot.innerHTML = '';
    document.getElementById('global-search-input').value = '';
  });
});

document.getElementById('lang-switcher').addEventListener('change', (e) => {
  const lang = e.target.value;
  state.lang = lang;
  document.documentElement.setAttribute('lang', lang);
  const dict = I18N[lang] || I18N.en;
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const key = el.dataset.i18n;
    if (dict[key]) el.textContent = dict[key];
  }
  if (navController) navController.syncLayout();
  announcePolite(`Language changed to ${lang}`);
});

async function router() {
  const hash = window.location.hash || '#home';
  state.currentHash = hash;
  updateCurrentNavLink(hash);

  try {
    if (hash === '#home' || hash === '#' || hash === '') {
      await renderHomeView();
    } else if (hash === '#programs') {
      await crm.renderProgramsView();
    } else if (hash === '#account') {
      await crm.renderAccountView();
    } else if (hash === '#pages') {
      await renderPagesListView();
    } else if (hash.startsWith('#page/')) {
      await renderSinglePageView(decodeURIComponent(hash.slice(6)));
    } else if (hash === '#meetings') {
      await renderMeetingsView(null);
    } else if (hash.startsWith('#meetings/')) {
      await renderMeetingsView(Number(hash.slice(10)));
    } else if (hash === '#services') {
      await renderServices311View();
    } else if (hash === '#foia') {
      await renderFoiaView();
    } else if (hash === '#forms') {
      await renderFormsView();
    } else if (hash === '#bids') {
      await renderBidsView();
    } else if (hash === '#jobs') {
      await renderJobsView();
    } else if (hash === '#facilities') {
      await renderFacilitiesView();
    } else if (hash === '#calendar') {
      await renderCalendarView();
    } else if (hash === '#news') {
      await renderNewsView();
    } else if (hash === '#directory') {
      await renderDirectoryView();
    } else if (hash === '#resources') {
      await renderResourcesView();
    } else if (hash === '#subscribe') {
      await renderSubscribeView();
    } else {
      await renderHomeView();
    }
  } catch (err) {
    viewRoot.innerHTML = `<div class="notice-box error" role="alert"><strong>Error:</strong> ${escapeText(err.message)}</div>`;
  }
}

document.getElementById('preset-switcher')?.addEventListener('change', (e) => {
  const mode = e.target.value;
  localStorage.setItem('ogw_preview_preset', mode);
  applyUniversalPreset(mode);
  router();
  announcePolite(`Switched interface mode to ${state.activePreset?.name || mode}`);
});

document.getElementById('btn-member-account')?.addEventListener('click', () => {
  if (state.member) {
    window.location.hash = '#account';
  } else {
    crm.openMemberAuthModal(() => {
      if (window.location.hash === '#account') crm.renderAccountView();
      else router();
    });
  }
});

document.getElementById('btn-council-brief')?.addEventListener('click', () => {
  const st = state.bootstrap?.stats || {};
  openModal('Executive Brief: Why Open Source Beats Legacy Municipal SaaS', `
    <div class="notice-box success" style="margin-top:0;">
      <strong>Bottom Line:</strong> CivicPulse replaces <strong>GovWeb + Granicus govMeetings + CivicRec/ActiveNet + SeeClickFix + GovQA + govDelivery</strong> with a single MIT-licensed platform running on standard cloud or existing Microsoft 365 / SharePoint infrastructure — <strong>$0/year in software licensing</strong> and <strong>zero vendor lock-in</strong>.
    </div>
    <h2 style="font-size:1.05rem;color:var(--navy-900);margin:1rem 0 0.5rem;">What Is Included in This Live Sandbox</h2>
    <ul style="margin:0 0 1rem;padding-inline-start:1.25rem;display:grid;gap:0.35rem;">
      <li><strong>Open Legislative Meetings &amp; Public Comment:</strong> ${(st.totalMeetings || 0).toLocaleString()} public meetings and ${(st.totalAgendaItems || 0).toLocaleString()} searchable agenda items with roll-call voting and HTML minutes.</li>
      <li><strong>Built-In WCAG 2.2 AA Auditor:</strong> Source-level automated accessibility checking on every draft and published page (averaging ${st.avgWcagScore || 100}/100).</li>
      <li><strong>Unified Resident &amp; Household CRM:</strong> One account for classes &amp; events, automatic resident/non-resident pricing, waitlist auto-promotion, facility bookings, 311 tickets, online forms, FOIA, and community alerts.</li>
      <li><strong>Universal Adaptive Modes &amp; 100% Data Ownership:</strong> Switch cleanly between Municipality, HOA, and Nonprofit modes with OpenAPI 3.1, JSON/CSV exports, static HTML failover, and Microsoft SharePoint Graph sync.</li>
    </ul>
    <h2 style="font-size:1.05rem;color:var(--navy-900);margin:0.75rem 0 0.5rem;">Recommended 3-Minute Demo Tour</h2>
    <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:1rem;">
      <a class="btn btn-primary btn-sm brief-nav-link" href="#meetings">1. Explore Agendas &amp; Minutes</a>
      <a class="btn btn-secondary btn-sm brief-nav-link" href="#programs">2. Try Class Registration &amp; Waitlist</a>
      <a class="btn btn-secondary btn-sm brief-nav-link" href="#account">3. View Unified Household CRM</a>
      <a class="btn btn-secondary btn-sm" href="/admin">4. Open Staff CMS &amp; WCAG Auditor</a>
    </div>
    <p style="font-size:0.84rem;color:var(--text-muted);margin:0;"><em>Note: Sandboxed demo data resets automatically every hour.</em></p>
  `, (body) => {
    for (const a of body.querySelectorAll('.brief-nav-link')) {
      a.addEventListener('click', () => modal.close('tour'));
    }
  });
});

async function init() {
  state.bootstrap = await api('/api/v1/bootstrap');
  renderAlerts(state.bootstrap.alerts);
  const savedPreview = localStorage.getItem('ogw_preview_preset');
  const initialPreset = savedPreview && state.bootstrap.presets?.[savedPreview]
    ? savedPreview
    : (state.bootstrap.activePreset?.id || 'city');
  await crm.refreshMemberSession();
  applyUniversalPreset(initialPreset);
  window.addEventListener('hashchange', router);
  await router();
}

init();
