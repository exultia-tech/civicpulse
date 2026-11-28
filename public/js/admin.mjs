import {
  loadConditionalPolyfills,
  announcePolite,
  enhanceDialogs,
  initAccessibleFormValidation,
  escapeText
} from './web-platform.mjs';
import { createAdminCrmViews } from './admin-crm.mjs';

loadConditionalPolyfills();

const auth = { user: null, csrfToken: '' };
let currentTab = 'dashboard';
let currentAppsSubtab = 'news';

const loginScreen = document.getElementById('admin-login-screen');
const adminShell = document.getElementById('admin-shell');
const userPill = document.getElementById('admin-user-pill');
const btnLogout = document.getElementById('btn-logout');
const headingEl = document.getElementById('admin-heading');
const contentEl = document.getElementById('admin-content');
const modal = document.getElementById('admin-modal');
const modalTitle = document.getElementById('admin-modal-title');
const modalBody = document.getElementById('admin-modal-body');
const formValidator = initAccessibleFormValidation(document);

enhanceDialogs(document);
document.getElementById('admin-modal-close').addEventListener('click', () => modal.close('cancel'));

function openModal(title, html, onMount) {
  modalTitle.textContent = title;
  modalBody.innerHTML = html;
  formValidator.primeFields(modalBody);
  modal.showModal();
  if (onMount) onMount(modalBody);
}

async function api(path, opts = {}) {
  const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
  if (opts.method && opts.method !== 'GET' && auth.csrfToken) {
    headers['X-CSRF-Token'] = auth.csrfToken;
  }
  const res = await fetch(path, { credentials: 'same-origin', ...opts, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function badge(status = '') {
  const s = String(status).toLowerCase();
  let cls = 'badge-neutral';
  if (['published', 'open', 'passed', 'resolved', 'fulfilled', 'completed', 'active'].includes(s)) cls = 'badge-success';
  else if (['in_review', 'in_progress', 'assigned', 'scheduled', 'gathering', 'received', 'new'].includes(s)) cls = 'badge-info';
  else if (['draft', 'warning', 'pending', 'tabled', 'legal_review', 'high'].includes(s)) cls = 'badge-warning';
  else if (['emergency', 'urgent', 'failed', 'denied', 'inactive', 'error'].includes(s)) cls = 'badge-danger';
  return `<span class="badge ${cls}">${escapeText(String(status).replaceAll('_', ' '))}</span>`;
}

// ==================== AUTH FLOW ====================

for (const btn of document.querySelectorAll('.demo-fill-btn')) {
  btn.addEventListener('click', () => {
    document.getElementById('login-user').value = btn.dataset.u;
    document.getElementById('login-pass').value = btn.dataset.p;
    document.getElementById('login-user').focus();
  });
}

document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  if (!form.reportValidity()) return;
  const errEl = document.getElementById('login-error');
  errEl.innerHTML = '';
  try {
    const res = await api('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(Object.fromEntries(new FormData(form).entries()))
    });
    auth.user = res.user;
    auth.csrfToken = res.csrfToken;
    enterAdminStudio();
  } catch (err) {
    errEl.innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
  }
});

btnLogout.addEventListener('click', async () => {
  await api('/api/v1/auth/logout', { method: 'POST' }).catch(() => {});
  auth.user = null;
  auth.csrfToken = '';
  adminShell.hidden = true;
  loginScreen.hidden = false;
  userPill.hidden = true;
  btnLogout.hidden = true;
  document.title = 'Sign In | CivicPulse Studio';
});

function enterAdminStudio() {
  loginScreen.hidden = true;
  adminShell.hidden = false;
  userPill.hidden = false;
  btnLogout.hidden = false;
  userPill.textContent = `${auth.user.full_name} (${auth.user.role})`;
  loadTab(currentTab);
}

for (const btn of document.querySelectorAll('.sidebar-btn')) {
  btn.addEventListener('click', () => {
    currentTab = btn.dataset.tab;
    for (const b of document.querySelectorAll('.sidebar-btn')) {
      if (b === btn) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    }
    loadTab(currentTab);
  });
}

const adminCrm = createAdminCrmViews({
  api,
  badge,
  openModal,
  closeModal: (val) => modal.close(val),
  headingEl,
  contentEl
});

async function loadTab(tab) {
  contentEl.innerHTML = '<p>Loading workspace...</p>';
  try {
    switch (tab) {
      case 'dashboard': await renderDashboard(); break;
      case 'pages': await renderPagesTab(); break;
      case 'accessibility': await renderAccessibilityTab(); break;
      case 'menus': await renderMenusTab(); break;
      case 'meetings': await renderMeetingsTab(); break;
      case 'alerts': await renderAlertsTab(); break;
      case 'communications': await renderCommsTab(); break;
      case 'crm': await adminCrm.renderCrmTab(); break;
      case 'programs': await adminCrm.renderProgramsAdminTab(); break;
      case 'requests': await renderRequestsTab(); break;
      case 'forms': await renderFormsTab(); break;
      case 'apps': await renderAppsTab(); break;
      case 'portability': await renderPortabilityTab(); break;
      case 'settings': await renderSettingsTab(); break;
      default: await renderDashboard();
    }
  } catch (err) {
    contentEl.innerHTML = `<div class="notice-box error" role="alert">${escapeText(err.message)}</div>`;
  }
}

// ==================== 1. DASHBOARD & TCO ====================

async function renderDashboard() {
  headingEl.textContent = 'Executive Civic Dashboard & TCO Savings';
  document.title = 'Dashboard | CivicPulse Studio';
  const [boot, pagesRes, gcp, auditRes] = await Promise.all([
    api('/api/v1/bootstrap'),
    api('/api/v1/pages?all=1'),
    api('/api/v1/integrations/gcp-blueprint'),
    api('/api/v1/audit-log')
  ]);
  const pendingPages = pagesRes.pages.filter((p) => p.status === 'in_review').length;
  const savings = gcp.costComparison;

  contentEl.innerHTML = `
    <div class="kpi-grid">
      <div class="kpi-card savings">
        <div class="kpi-num">$${savings.annualSavingsUsd.toLocaleString()}/yr</div>
        <div class="kpi-label">Annual Savings vs GovWeb/Granicus ($${savings.fiveYearSavingsUsd.toLocaleString()} / 5 yr)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-num">${boot.stats.publishedPages} Live · ${pendingPages} In Review</div>
        <div class="kpi-label">CMS Pages (govAccess)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-num">${boot.stats.avgWcagScore}/100</div>
        <div class="kpi-label">Published WCAG 2.2 AA Score</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-num">${boot.stats.openServiceRequests} Open</div>
        <div class="kpi-label">311 Citizen Service Requests</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-num">${boot.stats.subscribers}</div>
        <div class="kpi-label">Looped In / govDelivery Subscribers</div>
      </div>
    </div>

    <div class="panel-grid">
      <section class="card">
        <h2>Zero-Lock-In Architecture Status</h2>
        <p>CivicPulse runs on standard Node.js + SQLite/Cloud SQL with open JSON/CSV/RSS/iCal outputs, replacing proprietary government MSP contracts.</p>
        <ul style="margin:0.25rem 0;padding-inline-start:1.2rem;">
          <li><strong>Legacy Proprietary Estimate:</strong> $${savings.legacyProprietaryAnnualUsd.toLocaleString()}/year</li>
          <li><strong>CivicPulse on GCP Cloud Run:</strong> ~$${savings.civicPulseGcpAnnualUsd.toLocaleString()}/year</li>
          <li><strong>SharePoint Sync Target:</strong> <code>${escapeText(boot.settings.sharepoint_site_url || '')}</code></li>
          <li><strong>License:</strong> MIT Open Source — Agency owns 100% of code, templates, and data.</li>
        </ul>
      </section>

      <section class="card">
        <h2>Pending Editorial Actions</h2>
        ${pendingPages ? `
          <div class="notice-box" style="margin:0;">
            <strong>${pendingPages} page(s) awaiting approval</strong> in the CMS workflow queue. Review WCAG compliance before publishing.
          </div>
          <div><button type="button" class="btn btn-primary btn-sm" id="dash-go-pages">Review Pending Pages</button></div>
        ` : '<p>All CMS pages are reviewed and up to date.</p>'}
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-top:0.5rem;">
          <button type="button" class="btn btn-secondary btn-sm" id="dash-go-audit">Run Site-Wide WCAG Audit</button>
          <button type="button" class="btn btn-ghost btn-sm" id="dash-go-port">GCP &amp; SharePoint Hub</button>
        </div>
      </section>
    </div>

    <section class="card">
      <h2>Recent Immutable Audit Log</h2>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="audit-dash-cap">
        <table class="civic-table">
          <caption id="audit-dash-cap">Recent Administrative &amp; Compliance Events</caption>
          <thead><tr><th scope="col">Time</th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Target</th><th scope="col">Details</th></tr></thead>
          <tbody>
            ${auditRes.entries.slice(0, 10).map((e) => `
              <tr>
                <th scope="row">${escapeText(e.created_at)}</th>
                <td data-label="Actor">${escapeText(e.actor)} <small>(${escapeText(e.role)})</small></td>
                <td data-label="Action"><code>${escapeText(e.action)}</code></td>
                <td data-label="Target">${escapeText(e.entity_type)}:${escapeText(e.entity_id)}</td>
                <td data-label="Details">${escapeText(e.details)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.getElementById('dash-go-pages')?.addEventListener('click', () => switchTab('pages'));
  document.getElementById('dash-go-audit')?.addEventListener('click', () => switchTab('accessibility'));
  document.getElementById('dash-go-port')?.addEventListener('click', () => switchTab('portability'));
}

function switchTab(tabName) {
  const btn = document.querySelector(`.sidebar-btn[data-tab="${tabName}"]`);
  if (btn) btn.click();
}

// ==================== 2. CMS PAGES & EDITORIAL WORKFLOW ====================

async function renderPagesTab() {
  headingEl.textContent = 'CMS Pages, Block Editor & Approval Workflow (govAccess)';
  document.title = 'Pages & Workflow | CivicPulse Studio';
  const { pages } = await api('/api/v1/pages?all=1');

  contentEl.innerHTML = `
    <div class="admin-toolbar">
      <p style="margin:0;color:var(--text-secondary);">Create structured pages, insert accessible HTML blocks, run real-time WCAG 2.2 AA checks, and roll back revisions.</p>
      <button type="button" class="btn btn-primary" id="btn-new-page">+ Create CMS Page</button>
    </div>
    <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="pages-tbl-cap">
      <table class="civic-table">
        <caption id="pages-tbl-cap">All Municipal CMS Pages (${pages.length})</caption>
        <thead>
          <tr>
            <th scope="col">Title &amp; Slug</th>
            <th scope="col">Department</th>
            <th scope="col">Workflow Status</th>
            <th scope="col">WCAG 2.2 AA</th>
            <th scope="col">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${pages.map((p) => `
            <tr>
              <th scope="row">${escapeText(p.title)}<br><small><code>#page/${escapeText(p.slug)}</code></small></th>
              <td data-label="Department">${escapeText(p.department)}</td>
              <td data-label="Status">${badge(p.status)}</td>
              <td data-label="WCAG">${badge(p.wcag_score >= 90 ? `${p.wcag_score}/100 Pass` : `${p.wcag_score}/100 Review`)}</td>
              <td data-label="Actions" style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                <button type="button" class="btn btn-secondary btn-sm edit-page-btn" data-id="${p.id}">Edit / Workflow</button>
                <a class="btn btn-ghost btn-sm" href="/#page/${encodeURIComponent(p.slug)}" target="_blank">Preview</a>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  document.getElementById('btn-new-page').addEventListener('click', () => openPageEditor(null));
  for (const btn of contentEl.querySelectorAll('.edit-page-btn')) {
    btn.addEventListener('click', async () => {
      const data = await api(`/api/v1/pages/${btn.dataset.id}`);
      openPageEditor(data.page, data.revisions);
    });
  }
}

function openPageEditor(page = null, revisions = []) {
  const isEdit = Boolean(page);
  const canPublish = ['admin', 'editor'].includes(auth.user.role);

  openModal(isEdit ? `Edit Page: ${page.title}` : 'Create New Municipal CMS Page', `
    <form id="page-editor-form" novalidate>
      <div class="field">
        <label for="pg-title">Page Title <span class="req-mark" aria-hidden="true">*</span></label>
        <input id="pg-title" name="title" value="${escapeText(page?.title || '')}" required autofocus data-error="pg-t-err">
        <div id="pg-t-err" class="error-msg"><span role="img" aria-label="Error">⚠</span> Enter a page title.</div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(12rem,1fr));gap:0.75rem;">
        <div class="field">
          <label for="pg-slug">URL Slug</label>
          <input id="pg-slug" name="slug" value="${escapeText(page?.slug || '')}" ${isEdit ? 'readonly' : ''} placeholder="auto-generated-from-title">
        </div>
        <div class="field">
          <label for="pg-dept">Department</label>
          <input id="pg-dept" name="department" value="${escapeText(page?.department || auth.user.department)}">
        </div>
        <div class="field">
          <label for="pg-status">Workflow Status</label>
          <select id="pg-status" name="status">
            <option value="draft" ${page?.status === 'draft' ? 'selected' : ''}>Draft</option>
            <option value="in_review" ${page?.status === 'in_review' ? 'selected' : ''}>Submit for Editorial Review</option>
            ${canPublish ? `<option value="published" ${page?.status === 'published' ? 'selected' : ''}>Approved &amp; Published</option>` : ''}
            ${canPublish ? `<option value="archived" ${page?.status === 'archived' ? 'selected' : ''}>Archived</option>` : ''}
          </select>
        </div>
      </div>
      <div class="field">
        <label for="pg-summary">Executive Summary (Search &amp; Card Preview)</label>
        <input id="pg-summary" name="summary" value="${escapeText(page?.summary || '')}">
      </div>

      <div class="field">
        <label for="pg-html">Page Content (Sanitized Semantic HTML)</label>
        <div class="editor-block-bar" role="toolbar" aria-label="Insert Accessible Content Blocks">
          <button type="button" class="btn btn-ghost btn-sm blk-ins" data-snippet="\n<h2>Section Heading</h2>\n<p>Describe this civic service clearly in plain language.</p>\n">+ H2 Section</button>
          <button type="button" class="btn btn-ghost btn-sm blk-ins" data-snippet="\n<h3>Sub-section</h3>\n<ul>\n  <li>Key requirement one</li>\n  <li>Key requirement two</li>\n</ul>\n">+ Bullet List</button>
          <button type="button" class="btn btn-ghost btn-sm blk-ins" data-snippet="\n<table>\n  <caption>Schedule of Fees</caption>\n  <thead><tr><th scope=&quot;col&quot;>Item</th><th scope=&quot;col&quot;>Fee</th></tr></thead>\n  <tbody><tr><th scope=&quot;row&quot;>Standard Permit</th><td>$45.00</td></tr></tbody>\n</table>\n">+ Accessible Table</button>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-live-wcag">Run Live WCAG Scan</button>
        </div>
        <textarea id="pg-html" name="content_html" style="min-block-size:12rem;font-family:var(--font-mono);font-size:0.88rem;">${escapeText(page?.content_html || '<h2>Overview</h2>\n<p></p>')}</textarea>
      </div>

      <div id="live-wcag-panel"></div>

      <div class="field">
        <label for="pg-note">Revision Change Note</label>
        <input id="pg-note" name="change_note" placeholder="e.g., Fixed heading hierarchy &amp; updated FY2027 figures">
      </div>

      <div id="pg-out" role="status" aria-live="polite"></div>

      <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.65rem;">
        <div>${isEdit && auth.user.role === 'admin' ? '<button type="button" class="btn btn-danger btn-sm" id="btn-del-page">Delete Page</button>' : ''}</div>
        <div style="display:flex;gap:0.5rem;">
          <button type="button" class="btn btn-ghost" id="pg-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? 'Save Revision' : 'Create Page'}</button>
        </div>
      </div>
    </form>

    ${revisions.length ? `
      <div style="margin-top:1.5rem;padding-top:1rem;border-top:1px solid var(--border-subtle);">
        <h2 style="font-size:1rem;margin:0 0 0.5rem;">Revision History (${revisions.length})</h2>
        <ul class="wcag-issue-list">
          ${revisions.map((r) => `
            <li style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
              <span><strong>v${r.version_num}</strong> (${escapeText(r.status)}) by ${escapeText(r.editor_name)} — ${escapeText(r.change_note)} <small>${escapeText(r.created_at)}</small></span>
              ${canPublish ? `<button type="button" class="btn btn-ghost btn-sm rollback-rev-btn" data-rev="${r.id}">Rollback</button>` : ''}
            </li>
          `).join('')}
        </ul>
      </div>
    ` : ''}
  `, (body) => {
    const htmlArea = body.querySelector('#pg-html');
    const titleInput = body.querySelector('#pg-title');
    const wcagPanel = body.querySelector('#live-wcag-panel');

    const runScan = async () => {
      const report = await api('/api/v1/accessibility/audit-html', {
        method: 'POST',
        body: JSON.stringify({ title: titleInput.value, html: htmlArea.value })
      });
      wcagPanel.innerHTML = `
        <div class="notice-box ${report.compliant ? 'success' : 'error'}" style="margin-block:0.5rem 1rem;">
          <strong>Live WCAG 2.2 AA Score: ${report.score}/100 (${escapeText(report.grade)})</strong>
          ${report.issues.length ? `
            <ul class="wcag-issue-list">
              ${report.issues.map((it) => `<li>${badge(it.severity)} <strong>${escapeText(it.wcag)}:</strong> ${escapeText(it.message)} <br><em>Fix: ${escapeText(it.remediation)}</em></li>`).join('')}
            </ul>
          ` : '<p style="margin:0.35rem 0 0;">Zero WCAG errors or warnings detected!</p>'}
        </div>
      `;
    };

    if (isEdit) runScan();

    body.querySelector('#btn-live-wcag').addEventListener('click', runScan);
    for (const b of body.querySelectorAll('.blk-ins')) {
      b.addEventListener('click', () => {
        htmlArea.value += b.dataset.snippet;
        htmlArea.focus();
      });
    }
    body.querySelector('#pg-cancel').addEventListener('click', () => modal.close('cancel'));

    body.querySelector('#btn-del-page')?.addEventListener('click', async () => {
      await api(`/api/v1/pages/${page.id}`, { method: 'DELETE' });
      modal.close('deleted');
      await renderPagesTab();
    });

    for (const rb of body.querySelectorAll('.rollback-rev-btn')) {
      rb.addEventListener('click', async () => {
        await api(`/api/v1/pages/${page.id}/rollback`, { method: 'POST', body: JSON.stringify({ revision_id: Number(rb.dataset.rev) }) });
        modal.close('rolled-back');
        announcePolite('Page rolled back to selected revision.');
        await renderPagesTab();
      });
    }

    body.querySelector('#page-editor-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (!form.reportValidity()) return;
      const payload = Object.fromEntries(new FormData(form).entries());
      try {
        if (isEdit) {
          await api(`/api/v1/pages/${page.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        } else {
          await api('/api/v1/pages', { method: 'POST', body: JSON.stringify(payload) });
        }
        modal.close('saved');
        announcePolite('Page saved successfully.');
        await renderPagesTab();
      } catch (err) {
        body.querySelector('#pg-out').innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
      }
    });
  });
}

// ==================== 3. WCAG 2.2 AA ACCESSIBILITY AUDITOR ====================

async function renderAccessibilityTab() {
  headingEl.textContent = 'Automated WCAG 2.2 AA & Section 508 Compliance Auditor';
  document.title = 'WCAG Auditor | CivicPulse Studio';
  const report = await api('/api/v1/accessibility/audit-site', { method: 'POST', body: '{}' });

  contentEl.innerHTML = `
    <div class="admin-toolbar">
      <p style="margin:0;color:var(--text-secondary);">Source-level compliance auditing replaces expensive third-party overlays (AudioEye/Monsido). Audited at ${escapeText(report.auditedAt)}.</p>
      <button type="button" class="btn btn-primary" id="btn-rerun-wcag">Re-Scan Entire Site</button>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card"><div class="kpi-num">${report.averageScore}/100</div><div class="kpi-label">Site-Wide Average Score</div></div>
      <div class="kpi-card"><div class="kpi-num">${report.compliantItems} / ${report.totalItems}</div><div class="kpi-label">Passing AA Compliance</div></div>
      <div class="kpi-card"><div class="kpi-num">${report.totalErrors}</div><div class="kpi-label">Critical WCAG Errors</div></div>
      <div class="kpi-card"><div class="kpi-num">${report.totalWarnings}</div><div class="kpi-label">Warnings to Review</div></div>
    </div>

    <div style="display:grid;gap:1rem;">
      ${report.items.map((item) => `
        <article class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
            <div>
              <strong>${escapeText(item.title)}</strong>
              <span class="badge badge-neutral">${escapeText(item.type)}</span>
              ${badge(item.status)}
            </div>
            <div style="display:flex;align-items:center;gap:0.5rem;">
              ${badge(item.compliant ? `${item.score}/100 Pass` : `${item.score}/100 Needs Fix`)}
              ${item.type === 'page' ? `<button type="button" class="btn btn-secondary btn-sm fix-wcag-page" data-id="${item.id}">Open in Editor</button>` : ''}
            </div>
          </div>
          ${item.issues.length ? `
            <ul class="wcag-issue-list">
              ${item.issues.map((iss) => `<li>${badge(iss.severity)} <strong>${escapeText(iss.wcag)}:</strong> ${escapeText(iss.message)}<br><small>Remediation: ${escapeText(iss.remediation)}</small></li>`).join('')}
            </ul>
          ` : '<p style="color:var(--status-success);font-weight:600;">No accessibility issues detected.</p>'}
        </article>
      `).join('')}
    </div>
  `;

  document.getElementById('btn-rerun-wcag').addEventListener('click', () => renderAccessibilityTab());
  for (const btn of contentEl.querySelectorAll('.fix-wcag-page')) {
    btn.addEventListener('click', async () => {
      const data = await api(`/api/v1/pages/${btn.dataset.id}`);
      openPageEditor(data.page, data.revisions);
    });
  }
}

// ==================== 4. MENUS & NAVIGATION (GovWeb Menus) ====================

async function renderMenusTab() {
  headingEl.textContent = 'Navigation & Mega-Menu Manager (GovWeb Menus)';
  document.title = 'Menus | CivicPulse Studio';
  const { items } = await api('/api/v1/menus');
  const roots = items.filter((i) => i.location === 'primary' && !i.parent_id);

  contentEl.innerHTML = `
    <div class="panel-grid">
      <section class="card">
        <h2>Add Navigation Link</h2>
        <form id="add-menu-form" novalidate>
          <div class="field"><label for="mn-lbl">Link Label <span class="req-mark">*</span></label><input id="mn-lbl" name="label" required></div>
          <div class="field"><label for="mn-url">Destination URL or Hash <span class="req-mark">*</span></label><input id="mn-url" name="url" required placeholder="#page/building-permits"></div>
          <div class="field"><label for="mn-loc">Menu Location</label><select id="mn-loc" name="location"><option value="primary">Primary Header Navbar</option><option value="footer">Footer Links</option></select></div>
          <div class="field"><label for="mn-par">Parent Dropdown (Optional)</label><select id="mn-par" name="parent_id"><option value="">Top-Level Link</option>${roots.map((r) => `<option value="${r.id}">${escapeText(r.label)}</option>`).join('')}</select></div>
          <div class="field"><label for="mn-ord">Sort Order</label><input id="mn-ord" name="sort_order" type="number" value="10"></div>
          <button type="submit" class="btn btn-primary">Add Menu Item</button>
        </form>
      </section>

      <section class="card">
        <h2>Active Menu Structure (${items.length})</h2>
        <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="menu-cap">
          <table class="civic-table">
            <caption id="menu-cap">Configured Header &amp; Footer Navigation Links</caption>
            <thead><tr><th scope="col">Label</th><th scope="col">Location</th><th scope="col">URL</th><th scope="col">Action</th></tr></thead>
            <tbody>
              ${items.map((m) => `
                <tr>
                  <th scope="row">${m.parent_id ? '↳ ' : ''}${escapeText(m.label)}</th>
                  <td data-label="Location">${escapeText(m.location)}</td>
                  <td data-label="URL"><code>${escapeText(m.url)}</code></td>
                  <td data-label="Action"><button type="button" class="btn btn-danger btn-sm del-menu-btn" data-id="${m.id}">Remove</button></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;

  document.getElementById('add-menu-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    await api('/api/v1/menus', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
    await renderMenusTab();
  });

  for (const btn of contentEl.querySelectorAll('.del-menu-btn')) {
    btn.addEventListener('click', async () => {
      await api(`/api/v1/menus/${btn.dataset.id}`, { method: 'DELETE' });
      await renderMenusTab();
    });
  }
}

// ==================== 5. PUBLIC MEETINGS, AGENDAS & VOTES (govMeetings) ====================

async function renderMeetingsTab() {
  headingEl.textContent = 'Public Meetings, Agendas, Minutes & Roll-Call Votes (govMeetings)';
  document.title = 'Meetings | CivicPulse Studio';
  const { meetings } = await api('/api/v1/meetings');

  contentEl.innerHTML = `
    <div class="admin-toolbar">
      <p style="margin:0;color:var(--text-secondary);">Manage City Council &amp; Commission meetings, agenda packets, legislative vote tallies, and approved HTML minutes.</p>
      <button type="button" class="btn btn-primary" id="btn-new-meeting">+ Schedule Public Meeting</button>
    </div>

    <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="adm-meet-cap">
      <table class="civic-table">
        <caption id="adm-meet-cap">Legislative &amp; Board Meetings</caption>
        <thead><tr><th scope="col">Date</th><th scope="col">Governing Body</th><th scope="col">Title</th><th scope="col">Status</th><th scope="col">Items / Comments</th><th scope="col">Manage</th></tr></thead>
        <tbody>
          ${meetings.map((m) => `
            <tr>
              <th scope="row">${escapeText(m.meeting_date)} ${escapeText(m.start_time)}</th>
              <td data-label="Body">${escapeText(m.body_name)}</td>
              <td data-label="Title"><strong>${escapeText(m.title)}</strong></td>
              <td data-label="Status">${badge(m.status)}</td>
              <td data-label="Counts">${m.agenda_count} items · ${m.comment_count} comments</td>
              <td data-label="Manage"><button type="button" class="btn btn-secondary btn-sm manage-meeting-btn" data-id="${m.id}">Agenda / Votes / Minutes</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;

  document.getElementById('btn-new-meeting').addEventListener('click', () => {
    openModal('Schedule Public Meeting', `
      <form id="new-meeting-form" novalidate>
        <div class="field"><label for="mt-body">Governing Body <span class="req-mark">*</span></label><input id="mt-body" name="body_name" required value="City Council" autofocus></div>
        <div class="field"><label for="mt-title">Meeting Title <span class="req-mark">*</span></label><input id="mt-title" name="title" required placeholder="City Council Regular Session — Jan 2027"></div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.75rem;">
          <div class="field"><label for="mt-date">Meeting Date <span class="req-mark">*</span></label><input id="mt-date" name="meeting_date" type="date" required value="2027-01-12"></div>
          <div class="field"><label for="mt-time">Start Time</label><input id="mt-time" name="start_time" value="18:00"></div>
        </div>
        <div class="field"><label for="mt-loc">Location</label><input id="mt-loc" name="location" value="City Hall Council Chambers, 100 Civic Plaza"></div>
        <div class="field"><label for="mt-sum">Agenda Packet Summary</label><textarea id="mt-sum" name="packet_summary"></textarea></div>
        <div class="check-row"><input type="checkbox" id="mt-notify" name="notify_subscribers" value="1" checked><label for="mt-notify">Auto-notify <strong>council-agendas</strong> Looped In / govDelivery subscribers</label></div>
        <div style="display:flex;justify-content:flex-end;gap:0.5rem;margin-top:1rem;">
          <button type="button" class="btn btn-ghost" id="mt-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Create Meeting</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#mt-cancel').addEventListener('click', () => modal.close('cancel'));
      body.querySelector('#new-meeting-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        const payload = Object.fromEntries(fd.entries());
        payload.notify_subscribers = fd.has('notify_subscribers');
        await api('/api/v1/meetings', { method: 'POST', body: JSON.stringify(payload) });
        modal.close('created');
        await renderMeetingsTab();
      });
    });
  });

  for (const btn of contentEl.querySelectorAll('.manage-meeting-btn')) {
    btn.addEventListener('click', () => openMeetingManager(Number(btn.dataset.id)));
  }
}

async function openMeetingManager(meetingId) {
  const { meeting, agendaItems, comments } = await api(`/api/v1/meetings/${meetingId}`);
  openModal(`Manage Meeting — ${meeting.title}`, `
    <section style="margin-bottom:1.25rem;">
      <h2 style="font-size:1.05rem;margin:0 0 0.5rem;">Agenda Items &amp; Roll-Call Votes (${agendaItems.length})</h2>
      ${agendaItems.map((it) => `
        <div style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);padding:0.75rem;margin-bottom:0.6rem;">
          <div style="display:flex;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">
            <strong>${escapeText(it.item_number)} — ${escapeText(it.title)}</strong>
            ${badge(it.outcome)}
          </div>
          <form class="vote-form" data-item-id="${it.id}" style="display:flex;gap:0.45rem;flex-wrap:wrap;align-items:center;margin-top:0.5rem;">
            <label>Aye <input name="vote_ayes" type="number" min="0" value="${it.vote_ayes}" style="width:3.8rem;padding:0.25rem;"></label>
            <label>Nay <input name="vote_nays" type="number" min="0" value="${it.vote_nays}" style="width:3.8rem;padding:0.25rem;"></label>
            <label>Abs <input name="vote_abstains" type="number" min="0" value="${it.vote_abstains}" style="width:3.8rem;padding:0.25rem;"></label>
            <select name="outcome" style="padding:0.3rem;">
              ${['Pending', 'Passed', 'Failed', 'Tabled', 'Informational'].map((o) => `<option value="${o}" ${it.outcome === o ? 'selected' : ''}>${o}</option>`).join('')}
            </select>
            <button type="submit" class="btn btn-secondary btn-sm">Record Vote</button>
          </form>
        </div>
      `).join('')}

      <details style="margin-top:0.75rem;border:1px solid var(--border-subtle);padding:0.75rem;border-radius:var(--radius-sm);">
        <summary style="font-weight:700;cursor:pointer;">+ Add New Agenda Item</summary>
        <form id="add-agenda-form" style="margin-top:0.75rem;">
          <div style="display:grid;grid-template-columns:6rem 1fr;gap:0.5rem;">
            <div class="field"><label for="ai-num">Item #</label><input id="ai-num" name="item_number" required placeholder="4.1"></div>
            <div class="field"><label for="ai-title">Title</label><input id="ai-title" name="title" required></div>
          </div>
          <div class="field"><label for="ai-pres">Presenter</label><input id="ai-pres" name="presenter"></div>
          <div class="field"><label for="ai-rec">Staff Recommendation</label><input id="ai-rec" name="recommendation"></div>
          <button type="submit" class="btn btn-primary btn-sm">Add Agenda Item</button>
        </form>
      </details>
    </section>

    <section style="border-top:1px solid var(--border-subtle);padding-top:1rem;">
      <h2 style="font-size:1.05rem;margin:0 0 0.5rem;">Meeting Status &amp; Official HTML Minutes</h2>
      <form id="update-minutes-form">
        <div class="field">
          <label for="mm-status">Status</label>
          <select id="mm-status" name="status">
            ${['scheduled', 'in_progress', 'completed', 'cancelled'].map((s) => `<option value="${s}" ${meeting.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="mm-min">Approved HTML Minutes</label>
          <textarea id="mm-min" name="minutes_html" style="font-family:var(--font-mono);">${escapeText(meeting.minutes_html || '')}</textarea>
        </div>
        <button type="submit" class="btn btn-primary btn-sm">Save Status &amp; Minutes</button>
      </form>
    </section>

    <section style="border-top:1px solid var(--border-subtle);padding-top:1rem;margin-top:1rem;">
      <h2 style="font-size:1.05rem;margin:0 0 0.5rem;">Citizen Public Comments (${comments.length})</h2>
      ${comments.map((c) => `<p style="font-size:0.88rem;margin:0.35rem 0;"><strong>${escapeText(c.citizen_name)}</strong> (${escapeText(c.position)}): ${escapeText(c.comment_text)}</p>`).join('') || '<p>No comments yet.</p>'}
    </section>
  `, (body) => {
    for (const vf of body.querySelectorAll('.vote-form')) {
      vf.addEventListener('submit', async (e) => {
        e.preventDefault();
        const payload = Object.fromEntries(new FormData(vf).entries());
        await api(`/api/v1/agenda-items/${vf.dataset.itemId}`, { method: 'PUT', body: JSON.stringify(payload) });
        announcePolite('Roll-call vote recorded.');
        await openMeetingManager(meetingId);
      });
    }
    body.querySelector('#add-agenda-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api(`/api/v1/meetings/${meetingId}/agenda-items`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget).entries())) });
      await openMeetingManager(meetingId);
    });
    body.querySelector('#update-minutes-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api(`/api/v1/meetings/${meetingId}`, { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget).entries())) });
      modal.close('saved');
      await renderMeetingsTab();
    });
  });
}

// ==================== 6. EMERGENCY & PUBLIC ALERTS (GovWeb Alerts) ====================

async function renderAlertsTab() {
  headingEl.textContent = 'Emergency & Public Alert Banners (GovWeb Alerts)';
  document.title = 'Emergency Alerts | CivicPulse Studio';
  const { alerts } = await api('/api/v1/alerts?all=1');

  contentEl.innerHTML = `
    <div class="panel-grid">
      <section class="card">
        <h2>Publish New Site-Wide Alert</h2>
        <form id="create-alert-form" novalidate>
          <div class="field"><label for="al-sev">Severity</label><select id="al-sev" name="severity"><option value="emergency">Emergency (Critical Red Banner)</option><option value="warning" selected>Warning (Amber Advisory)</option><option value="info">Information (Blue Notice)</option></select></div>
          <div class="field"><label for="al-title">Alert Headline <span class="req-mark">*</span></label><input id="al-title" name="title" required></div>
          <div class="field"><label for="al-msg">Message <span class="req-mark">*</span></label><textarea id="al-msg" name="message" required></textarea></div>
          <div class="field"><label for="al-url">Action Link URL (Optional)</label><input id="al-url" name="link_url" placeholder="#page/water-and-utilities"></div>
          <div class="check-row"><input type="checkbox" id="al-notify" name="notify_subscribers" value="1" checked><label for="al-notify">Immediately fan out SMS + Email via <strong>Looped In (govDelivery)</strong></label></div>
          <button type="submit" class="btn btn-danger">Publish Alert Now</button>
        </form>
      </section>

      <section class="card">
        <h2>Managed Alerts &amp; Standby Templates</h2>
        <div style="display:grid;gap:0.75rem;">
          ${alerts.map((a) => `
            <div style="border:1px solid var(--border-subtle);border-radius:var(--radius-sm);padding:0.85rem;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                <div>${badge(a.severity)} ${badge(a.active ? 'active' : 'inactive')} <strong>${escapeText(a.title)}</strong></div>
                <button type="button" class="btn btn-secondary btn-sm toggle-alert-btn" data-id="${a.id}" data-active="${a.active ? '0' : '1'}">${a.active ? 'Deactivate' : 'Activate Live'}</button>
              </div>
              <p style="margin:0.45rem 0 0;font-size:0.9rem;">${escapeText(a.message)}</p>
            </div>
          `).join('')}
        </div>
      </section>
    </div>
  `;

  document.getElementById('create-alert-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    payload.notify_subscribers = fd.has('notify_subscribers');
    await api('/api/v1/alerts', { method: 'POST', body: JSON.stringify(payload) });
    announcePolite('Alert published.');
    await renderAlertsTab();
  });

  for (const btn of contentEl.querySelectorAll('.toggle-alert-btn')) {
    btn.addEventListener('click', async () => {
      await api(`/api/v1/alerts/${btn.dataset.id}`, { method: 'PATCH', body: JSON.stringify({ active: btn.dataset.active === '1' }) });
      await renderAlertsTab();
    });
  }
}

// ==================== 7. COMMUNICATIONS & LOOPED IN (govDelivery) ====================

async function renderCommsTab() {
  headingEl.textContent = 'Looped In Citizen Broadcasts & Subscribers (govDelivery)';
  document.title = 'Communications | CivicPulse Studio';
  const [topicsRes, subsRes, bcastRes] = await Promise.all([
    api('/api/v1/subscriptions/topics'),
    api('/api/v1/subscribers').catch(() => ({ subscribers: [] })),
    api('/api/v1/broadcasts')
  ]);

  contentEl.innerHTML = `
    <div class="panel-grid">
      <section class="card">
        <h2>Compose &amp; Send Citizen Broadcast</h2>
        <p>Write once, publish everywhere — fans out to enrolled Email/SMS subscribers and records delivery telemetry.</p>
        <form id="bcast-form" novalidate>
          <div class="field">
            <label for="bc-topic">Subscriber Topic</label>
            <select id="bc-topic" name="topic_slug">
              ${topicsRes.topics.map((t) => `<option value="${escapeText(t.slug)}">${escapeText(t.name)}</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label for="bc-chan">Delivery Channel</label>
            <select id="bc-chan" name="channel"><option value="both">Email + SMS</option><option value="email">Email Only</option><option value="sms">SMS Text Only</option></select>
          </div>
          <div class="field"><label for="bc-subj">Subject <span class="req-mark">*</span></label><input id="bc-subj" name="subject" required></div>
          <div class="field"><label for="bc-body">Broadcast Message <span class="req-mark">*</span></label><textarea id="bc-body" name="body" required></textarea></div>
          <div id="bc-out" role="status" aria-live="polite"></div>
          <button type="submit" class="btn btn-primary">Send Broadcast</button>
        </form>
      </section>

      <section class="card">
        <h2>Enrolled Subscribers (${subsRes.subscribers.length})</h2>
        <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="subs-cap">
          <table class="civic-table">
            <caption id="subs-cap">Active Citizen Notification Subscribers</caption>
            <thead><tr><th scope="col">Contact</th><th scope="col">Channel</th><th scope="col">Topics</th></tr></thead>
            <tbody>
              ${subsRes.subscribers.map((s) => `
                <tr>
                  <th scope="row">${escapeText(s.email || s.phone || '—')}${s.email && s.phone ? `<br><small>${escapeText(s.phone)}</small>` : ''}</th>
                  <td data-label="Channel">${badge(s.channel)}</td>
                  <td data-label="Topics">${s.topics.map((t) => `<code>${escapeText(t)}</code>`).join(' ')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <section class="card">
      <h2>Delivery Outbox &amp; Broadcast Analytics</h2>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="outbox-cap">
        <table class="civic-table">
          <caption id="outbox-cap">Dispatched Email &amp; SMS Broadcasts</caption>
          <thead><tr><th scope="col">Sent At</th><th scope="col">Topic</th><th scope="col">Subject</th><th scope="col">Recipients</th><th scope="col">Adapter</th></tr></thead>
          <tbody>
            ${bcastRes.broadcasts.map((b) => `
              <tr>
                <th scope="row">${escapeText(b.created_at)}</th>
                <td data-label="Topic"><code>${escapeText(b.topic_slug)}</code></td>
                <td data-label="Subject"><strong>${escapeText(b.subject)}</strong><br><small>${escapeText(b.body)}</small></td>
                <td data-label="Recipients">${b.recipient_count} (${escapeText(b.channel)})</td>
                <td data-label="Adapter">${escapeText(b.delivery_provider)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.getElementById('bcast-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    const res = await api('/api/v1/broadcasts', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
    document.getElementById('bc-out').innerHTML = `<div class="notice-box success">Broadcast #${res.id} dispatched to <strong>${res.recipients}</strong> matched subscriber(s)!</div>`;
    form.reset();
    setTimeout(() => renderCommsTab(), 800);
  });
}

// ==================== 8. 311 SERVICE REQUESTS & FOIA QUEUE ====================

async function renderRequestsTab() {
  headingEl.textContent = '311 Citizen Service Requests & FOIA Records Queue (govService)';
  document.title = '311 & FOIA Cases | CivicPulse Studio';
  const [srRes, foiaRes] = await Promise.all([api('/api/v1/service-requests'), api('/api/v1/foia')]);

  contentEl.innerHTML = `
    <section class="card" style="margin-bottom:1.5rem;">
      <h2>311 Citizen Service Requests (${srRes.requests.length})</h2>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="adm-sr-cap">
        <table class="civic-table">
          <caption id="adm-sr-cap">Incoming 311 Neighborhood Service Tickets</caption>
          <thead><tr><th scope="col">Ticket</th><th scope="col">Issue &amp; Location</th><th scope="col">Reporter</th><th scope="col">Status &amp; Notes Update</th></tr></thead>
          <tbody>
            ${srRes.requests.map((r) => `
              <tr>
                <th scope="row"><code>${escapeText(r.ticket_code)}</code><br>${badge(r.priority)}</th>
                <td data-label="Issue"><strong>${escapeText(r.title)}</strong><br><small>${escapeText(r.category)} · ${escapeText(r.location_address)}</small></td>
                <td data-label="Reporter">${escapeText(r.reporter_name || '—')}<br><small>${escapeText(r.reporter_email || '')}</small></td>
                <td data-label="Update">
                  <form class="sr-upd-form" data-id="${r.id}" style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;">
                    <select name="status" style="padding:0.35rem;">
                      ${['submitted', 'assigned', 'in_progress', 'resolved', 'closed'].map((s) => `<option value="${s}" ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                    </select>
                    <input name="staff_notes" value="${escapeText(r.staff_notes || '')}" placeholder="Resolution note..." style="padding:0.35rem;flex:1;min-width:10rem;">
                    <button type="submit" class="btn btn-secondary btn-sm">Update</button>
                  </form>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="card">
      <h2>FOIA / Public Records Requests (${foiaRes.requests.length})</h2>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="adm-foia-cap">
        <table class="civic-table">
          <caption id="adm-foia-cap">Statutory FOIA Requests (5-Business-Day SLA)</caption>
          <thead><tr><th scope="col">Code &amp; Due</th><th scope="col">Subject &amp; Requester</th><th scope="col">Workflow &amp; Release</th></tr></thead>
          <tbody>
            ${foiaRes.requests.map((f) => `
              <tr>
                <th scope="row"><code>${escapeText(f.tracking_code)}</code><br><small>Due: ${escapeText(f.due_date)}</small></th>
                <td data-label="Subject"><strong>${escapeText(f.subject)}</strong><br><small>${escapeText(f.requester_name)} (${escapeText(f.department)})</small></td>
                <td data-label="Workflow">
                  <form class="foia-upd-form" data-id="${f.id}" style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;">
                    <select name="status" style="padding:0.35rem;">
                      ${['received', 'gathering', 'legal_review', 'fulfilled', 'denied'].map((s) => `<option value="${s}" ${f.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                    </select>
                    <input name="response_notes" value="${escapeText(f.response_notes || '')}" placeholder="Clerk response..." style="padding:0.35rem;flex:1;min-width:10rem;">
                    <label style="font-size:0.84rem;"><input type="checkbox" name="is_public_release" value="1" ${f.is_public_release ? 'checked' : ''}> Public Log</label>
                    <button type="submit" class="btn btn-secondary btn-sm">Save</button>
                  </form>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  for (const f of contentEl.querySelectorAll('.sr-upd-form')) {
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      await api(`/api/v1/service-requests/${f.dataset.id}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(f).entries())) });
      announcePolite('311 service request updated.');
      await renderRequestsTab();
    });
  }
  for (const f of contentEl.querySelectorAll('.foia-upd-form')) {
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(f);
      const payload = Object.fromEntries(fd.entries());
      payload.is_public_release = fd.has('is_public_release');
      await api(`/api/v1/foia/${f.dataset.id}`, { method: 'PATCH', body: JSON.stringify(payload) });
      announcePolite('FOIA record updated.');
      await renderRequestsTab();
    });
  }
}

// ==================== 9. DYNAMIC FORM BUILDER (OpenForms) ====================

async function renderFormsTab() {
  headingEl.textContent = 'Dynamic Form Builder & Submissions (GovWeb Forms / OpenForms)';
  document.title = 'Form Builder | CivicPulse Studio';
  const [formsRes, subsRes] = await Promise.all([api('/api/v1/forms'), api('/api/v1/form-submissions')]);

  contentEl.innerHTML = `
    <div class="panel-grid">
      <section class="card">
        <h2>Create New Civic Form</h2>
        <form id="create-dyn-form" novalidate>
          <div class="field"><label for="df-title">Form Title <span class="req-mark">*</span></label><input id="df-title" name="title" required placeholder="Sidewalk Cafe Permit Application"></div>
          <div class="field"><label for="df-dept">Department</label><input id="df-dept" name="department" value="${escapeText(auth.user.department)}"></div>
          <div class="field"><label for="df-desc">Description</label><input id="df-desc" name="description" placeholder="Online intake form for municipal permits."></div>
          <div class="field">
            <label for="df-fields">Field Definitions (JSON Array)</label>
            <textarea id="df-fields" name="fields_json" style="font-family:var(--font-mono);font-size:0.84rem;min-block-size:9rem;">[
  {"name":"business_name","label":"Business Name","type":"text","required":true},
  {"name":"location","label":"Street Address","type":"address","required":true},
  {"name":"start_date","label":"Requested Start Date","type":"date","required":true},
  {"name":"notes","label":"Additional Details","type":"textarea","required":false}
]</textarea>
          </div>
          <button type="submit" class="btn btn-primary">Publish Online Form</button>
        </form>
      </section>

      <section class="card">
        <h2>Active Online Forms (${formsRes.forms.length})</h2>
        <ul class="wcag-issue-list">
          ${formsRes.forms.map((f) => `
            <li>
              <strong>${escapeText(f.title)}</strong> (${escapeText(f.department)})<br>
              <small>Slug: <code>${escapeText(f.slug)}</code> · ${f.fields.length} fields · ${f.submission_count} submission(s)</small>
            </li>
          `).join('')}
        </ul>
      </section>
    </div>

    <section class="card">
      <h2>Received Form Submissions (${subsRes.submissions.length})</h2>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="fsub-cap">
        <table class="civic-table">
          <caption id="fsub-cap">Citizen Form Submissions</caption>
          <thead><tr><th scope="col">Reference</th><th scope="col">Form</th><th scope="col">Submitter</th><th scope="col">Submitted Data</th><th scope="col">Status</th></tr></thead>
          <tbody>
            ${subsRes.submissions.map((s) => `
              <tr>
                <th scope="row"><code>${escapeText(s.reference_code)}</code></th>
                <td data-label="Form">${escapeText(s.form_title)}</td>
                <td data-label="Submitter">${escapeText(s.submitter_name)}<br><small>${escapeText(s.submitter_email)}</small></td>
                <td data-label="Data"><code style="font-size:0.8rem;">${escapeText(JSON.stringify(s.data))}</code></td>
                <td data-label="Status">${badge(s.status)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.getElementById('create-dyn-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.reportValidity()) return;
    const fd = Object.fromEntries(new FormData(form).entries());
    const fields = JSON.parse(fd.fields_json);
    await api('/api/v1/forms', { method: 'POST', body: JSON.stringify({ title: fd.title, department: fd.department, description: fd.description, fields }) });
    announcePolite('Online form published.');
    await renderFormsTab();
  });
}

// ==================== 10. GOVWEB APPS HUB (News, Bids, Jobs, Calendar, Facilities, Staff, Resources) ====================

async function renderAppsTab() {
  headingEl.textContent = 'GovWeb Municipal Web Apps Manager';
  document.title = 'GovWeb Apps | CivicPulse Studio';
  const tabs = [
    ['news', 'News Releases'],
    ['bids', 'Bids & RFPs'],
    ['jobs', 'Jobs & Careers'],
    ['calendar', 'Calendar'],
    ['facilities', 'Facilities'],
    ['staff', 'Staff Directory'],
    ['resources', 'Resources']
  ];

  contentEl.innerHTML = `
    <div class="subtab-bar" role="group" aria-label="GovWeb App Modules">
      ${tabs.map(([id, lbl]) => `<button type="button" class="btn btn-ghost btn-sm subtab-btn" data-sub="${id}" aria-pressed="${currentAppsSubtab === id}">${lbl}</button>`).join('')}
    </div>
    <div id="apps-sub-body">Loading...</div>
  `;

  for (const b of contentEl.querySelectorAll('.subtab-btn')) {
    b.addEventListener('click', () => {
      currentAppsSubtab = b.dataset.sub;
      renderAppsTab();
    });
  }

  const slot = document.getElementById('apps-sub-body');

  if (currentAppsSubtab === 'news') {
    const { news } = await api('/api/v1/news');
    slot.innerHTML = `
      <div class="panel-grid">
        <section class="card">
          <h2>Publish News Release</h2>
          <form id="app-news-form" novalidate>
            <div class="field"><label for="nw-t">Headline <span class="req-mark">*</span></label><input id="nw-t" name="title" required></div>
            <div class="field"><label for="nw-c">Category</label><input id="nw-c" name="category" value="City News"></div>
            <div class="field"><label for="nw-s">Summary <span class="req-mark">*</span></label><input id="nw-s" name="summary" required></div>
            <div class="field"><label for="nw-b">Body HTML</label><textarea id="nw-b" name="body_html"><p></p></textarea></div>
            <div class="check-row"><input type="checkbox" id="nw-not" name="notify_subscribers" value="1" checked><label for="nw-not">Email <strong>city-news</strong> subscribers automatically</label></div>
            <button type="submit" class="btn btn-primary">Publish News Release</button>
          </form>
        </section>
        <section class="card">
          <h2>Published Releases (${news.length})</h2>
          <ul class="wcag-issue-list">${news.map((n) => `<li><strong>${escapeText(n.title)}</strong> <small>(${escapeText(n.published_at.slice(0, 10))})</small><br>${escapeText(n.summary)}</li>`).join('')}</ul>
        </section>
      </div>`;
    slot.querySelector('#app-news-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const p = Object.fromEntries(fd.entries());
      p.notify_subscribers = fd.has('notify_subscribers');
      await api('/api/v1/news', { method: 'POST', body: JSON.stringify(p) });
      renderAppsTab();
    });
  } else if (currentAppsSubtab === 'bids') {
    const [{ bids }, { submissions }] = await Promise.all([api('/api/v1/bids'), api('/api/v1/bid-submissions')]);
    slot.innerHTML = `
      <div class="panel-grid">
        <section class="card">
          <h2>Post New Bid / RFP</h2>
          <form id="app-bid-form" novalidate>
            <div class="field"><label for="bd-t">Solicitation Title <span class="req-mark">*</span></label><input id="bd-t" name="title" required></div>
            <div class="field"><label for="bd-d">Department <span class="req-mark">*</span></label><input id="bd-d" name="department" required value="Public Works"></div>
            <div class="field"><label for="bd-v">Estimated Value</label><input id="bd-v" name="estimated_value" placeholder="$250,000"></div>
            <div class="field"><label for="bd-c">Closing Date <span class="req-mark">*</span></label><input id="bd-c" name="close_date" type="date" required value="2027-01-30"></div>
            <div class="field"><label for="bd-desc">Scope</label><textarea id="bd-desc" name="description"></textarea></div>
            <div class="check-row"><input type="checkbox" id="bd-not" name="notify_subscribers" value="1" checked><label for="bd-not">Notify <strong>bids-rfps</strong> vendor subscribers</label></div>
            <button type="submit" class="btn btn-primary">Publish RFP</button>
          </form>
        </section>
        <section class="card">
          <h2>Active Solicitations (${bids.length}) &amp; Vendor Proposals (${submissions.length})</h2>
          <ul class="wcag-issue-list">${bids.map((b) => `<li><code>${escapeText(b.bid_number)}</code> <strong>${escapeText(b.title)}</strong> ${badge(b.status)} · ${b.proposal_count} proposal(s)</li>`).join('')}</ul>
          ${submissions.length ? `<h3 style="font-size:0.95rem;margin-top:1rem;">Vendor Proposals Received</h3><ul class="wcag-issue-list">${submissions.map((s) => `<li><strong>${escapeText(s.vendor_name)}</strong> (${escapeText(s.bid_number)}) — ${escapeText(s.proposed_amount)}</li>`).join('')}</ul>` : ''}
        </section>
      </div>`;
    slot.querySelector('#app-bid-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const p = Object.fromEntries(fd.entries());
      p.notify_subscribers = fd.has('notify_subscribers');
      await api('/api/v1/bids', { method: 'POST', body: JSON.stringify(p) });
      renderAppsTab();
    });
  } else if (currentAppsSubtab === 'jobs') {
    const [{ jobs }, { applications }] = await Promise.all([api('/api/v1/jobs'), api('/api/v1/job-applications')]);
    slot.innerHTML = `
      <div class="panel-grid">
        <section class="card">
          <h2>Post Municipal Job Opening</h2>
          <form id="app-job-form" novalidate>
            <div class="field"><label for="jb-t">Job Title <span class="req-mark">*</span></label><input id="jb-t" name="title" required></div>
            <div class="field"><label for="jb-d">Department <span class="req-mark">*</span></label><input id="jb-d" name="department" required value="Information Technology"></div>
            <div class="field"><label for="jb-s">Salary Range <span class="req-mark">*</span></label><input id="jb-s" name="salary_range" required placeholder="$75,000 – $95,000 / yr"></div>
            <div class="field"><label for="jb-c">Closing Date <span class="req-mark">*</span></label><input id="jb-c" name="close_date" type="date" required value="2027-01-31"></div>
            <div class="field"><label for="jb-desc">Description</label><textarea id="jb-desc" name="description"></textarea></div>
            <div class="check-row"><input type="checkbox" id="jb-not" name="notify_subscribers" value="1" checked><label for="jb-not">Notify <strong>job-openings</strong> subscribers</label></div>
            <button type="submit" class="btn btn-primary">Publish Job</button>
          </form>
        </section>
        <section class="card">
          <h2>Job Postings (${jobs.length}) &amp; Applications (${applications.length})</h2>
          <ul class="wcag-issue-list">${jobs.map((j) => `<li><code>${escapeText(j.job_code)}</code> <strong>${escapeText(j.title)}</strong> (${escapeText(j.salary_range)}) · ${j.applicant_count} applicant(s)</li>`).join('')}</ul>
        </section>
      </div>`;
    slot.querySelector('#app-job-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      const p = Object.fromEntries(fd.entries());
      p.notify_subscribers = fd.has('notify_subscribers');
      await api('/api/v1/jobs', { method: 'POST', body: JSON.stringify(p) });
      renderAppsTab();
    });
  } else if (currentAppsSubtab === 'calendar') {
    const { events } = await api('/api/v1/calendar');
    slot.innerHTML = `
      <div class="panel-grid">
        <section class="card">
          <h2>Add Civic Calendar Event</h2>
          <form id="app-cal-form" novalidate>
            <div class="field"><label for="ce-t">Event Title <span class="req-mark">*</span></label><input id="ce-t" name="title" required></div>
            <div class="field"><label for="ce-d">Date <span class="req-mark">*</span></label><input id="ce-d" name="event_date" type="date" required value="2027-01-15"></div>
            <div class="field"><label for="ce-l">Location <span class="req-mark">*</span></label><input id="ce-l" name="location" required value="City Hall"></div>
            <div class="field"><label for="ce-desc">Description</label><textarea id="ce-desc" name="description"></textarea></div>
            <button type="submit" class="btn btn-primary">Add Event</button>
          </form>
        </section>
        <section class="card">
          <h2>Scheduled Events (${events.length})</h2>
          <ul class="wcag-issue-list">${events.map((ev) => `<li><strong>${escapeText(ev.event_date)}</strong> — ${escapeText(ev.title)} (${escapeText(ev.location)})</li>`).join('')}</ul>
        </section>
      </div>`;
    slot.querySelector('#app-cal-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      await api('/api/v1/calendar', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget).entries())) });
      renderAppsTab();
    });
  } else if (currentAppsSubtab === 'facilities') {
    const { facilities } = await api('/api/v1/facilities');
    slot.innerHTML = `<section class="card"><h2>Public Facilities (${facilities.length})</h2><ul class="wcag-issue-list">${facilities.map((f) => `<li><strong>${escapeText(f.name)}</strong> (${escapeText(f.facility_type)}) — ${escapeText(f.address)} · ADA: ${escapeText(f.ada_features)}</li>`).join('')}</ul></section>`;
  } else if (currentAppsSubtab === 'staff') {
    const { staff } = await api('/api/v1/staff');
    slot.innerHTML = `<section class="card"><h2>Staff &amp; Elected Officials (${staff.length})</h2><ul class="wcag-issue-list">${staff.map((s) => `<li><strong>${escapeText(s.full_name)}</strong> — ${escapeText(s.title)} (${escapeText(s.department)}) · ${escapeText(s.email)}</li>`).join('')}</ul></section>`;
  } else if (currentAppsSubtab === 'resources') {
    const { resources } = await api('/api/v1/resources');
    slot.innerHTML = `<section class="card"><h2>Resource &amp; Document Center (${resources.length})</h2><ul class="wcag-issue-list">${resources.map((r) => `<li><strong>${escapeText(r.title)}</strong> [${escapeText(r.category)}] — ${escapeText(r.description)}</li>`).join('')}</ul></section>`;
  }
}

// ==================== 11. CLOUD PORTABILITY: GCP & SHAREPOINT HUB ====================

async function renderPortabilityTab() {
  headingEl.textContent = 'Zero-Lock-In Portability: GCP Cloud Run & Microsoft SharePoint Hub';
  document.title = 'Cloud Portability | CivicPulse Studio';
  const [gcp, sp, granicusArch] = await Promise.all([
    api('/api/v1/integrations/gcp-blueprint'),
    api('/api/v1/integrations/sharepoint-plan'),
    api('/api/v1/archive/granicus').catch(() => ({ available: false }))
  ]);

  contentEl.innerHTML = `
    <div class="panel-grid">
      <section class="card">
        <h2>One-Click Zero-Lock-In Data &amp; Static Exports</h2>
        <p>Unlike Granicus govAccess or GovWeb — which lock your templates and apps behind proprietary SaaS contracts — CivicPulse lets your agency leave or failover to static cloud hosting in seconds.</p>
        <div style="display:flex;gap:0.6rem;flex-wrap:wrap;margin-top:0.5rem;">
          <a class="btn btn-primary btn-sm" href="/api/v1/export/json">Download Complete Open-Data JSON</a>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-build-static">Build Static HTML Failover Site (GCS/CDN)</button>
          <a class="btn btn-ghost btn-sm" href="/api/v1/openapi.json" target="_blank">OpenAPI 3.1 Schema</a>
        </div>
        <div id="static-export-out" role="status" aria-live="polite" style="margin-top:0.75rem;"></div>
      </section>

      <section class="card">
        <h2>GCP Cloud Run Deployment Blueprint (~$${gcp.costComparison.civicPulseGcpAnnualUsd}/yr)</h2>
        <p>Includes <code>Dockerfile</code>, <code>cloudbuild.yaml</code>, and Terraform (<code>${escapeText(gcp.terraformDir)}</code>).</p>
        <div class="code-block"># Deploy to Google Cloud Run
${escapeText(gcp.deployCommand)}

# Sync static HTML failover to Cloud Storage bucket
${escapeText(gcp.staticFailoverCommand)}</div>
      </section>
    </div>

    ${granicusArch.available ? `
      <section class="card" style="margin-bottom:1.5rem;">
        <h2>Imported Historical Legislative Archive (${escapeText(granicusArch.summary.yearSpan)})</h2>
        <p>Standalone vendor-independent archive stored in <code>${escapeText(granicusArch.vaultPath)}</code>.</p>
        <div class="kpi-grid" style="margin-block:0.75rem 1rem;">
          <div class="kpi-card"><div class="kpi-num">${granicusArch.summary.totalMeetings.toLocaleString()}</div><div class="kpi-label">Meetings Preserved</div></div>
          <div class="kpi-card"><div class="kpi-num">${granicusArch.summary.totalAgendaItems.toLocaleString()}</div><div class="kpi-label">Agenda Items</div></div>
          <div class="kpi-card"><div class="kpi-num">${granicusArch.summary.totalLegislativeDossiers.toLocaleString()}</div><div class="kpi-label">Full Staff Reports</div></div>
          <div class="kpi-card"><div class="kpi-num">${granicusArch.summary.totalDocumentLinks.toLocaleString()}</div><div class="kpi-label">Document &amp; Video URLs</div></div>
          <div class="kpi-card savings"><div class="kpi-num">${granicusArch.summary.localPdfsDownloaded} (${granicusArch.summary.localPdfsSizeMb} MB)</div><div class="kpi-label">Offline Minutes PDFs</div></div>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.85rem;">
          ${granicusArch.downloads.map((d) => `<a class="btn btn-secondary btn-sm" href="${escapeText(d.url)}">${escapeText(d.label)}</a>`).join('')}
        </div>
      </section>
    ` : ''}

    <section class="card">
      <h2>Microsoft SharePoint Online / Microsoft Graph Sync Mapper</h2>
      <p>Target Site: <code>${escapeText(sp.target.siteUrl)}</code> · <strong>${sp.totalRecordsMapped}</strong> live records mapped directly to SharePoint Site Pages, Lists, and Document Libraries (CLI: <code>npm run sync:sharepoint</code>).</p>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="sp-cap">
        <table class="civic-table">
          <caption id="sp-cap">CivicPulse → Microsoft SharePoint Graph API Sync Schema</caption>
          <thead><tr><th scope="col">CivicPulse Module</th><th scope="col">SharePoint Target</th><th scope="col">Microsoft Graph Endpoint</th><th scope="col">Mapped Records</th></tr></thead>
          <tbody>
            ${sp.listsAndLibraries.map((m) => `
              <tr>
                <th scope="row">${escapeText(m.sourceModule)}</th>
                <td data-label="SharePoint">${escapeText(m.sharePointTarget)}</td>
                <td data-label="Graph API"><code>${escapeText(m.graphEndpoint)}</code></td>
                <td data-label="Records">${m.recordCount}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <details style="margin-top:1rem;">
        <summary style="font-weight:700;cursor:pointer;">Inspect Live Microsoft Graph Dry-Run JSON Payloads</summary>
        <pre class="code-block" style="margin-top:0.65rem;">${escapeText(JSON.stringify(sp, null, 2))}</pre>
      </details>
    </section>
  `;

  document.getElementById('btn-build-static').addEventListener('click', async () => {
    const out = document.getElementById('static-export-out');
    const res = await api('/api/v1/export/static', { method: 'POST', body: '{}' });
    out.innerHTML = `<div class="notice-box success"><strong>Static Failover Built!</strong> Generated <strong>${res.fileCount}</strong> accessible HTML/JSON files in <code>${escapeText(res.outDir)}</code>: ${res.files.map((f) => `<code>${escapeText(f)}</code>`).join(', ')}</div>`;
    announcePolite(`Static site built with ${res.fileCount} files.`);
  });
}

// ==================== 12. USERS, SETTINGS & AUDIT LOG ====================

async function renderSettingsTab() {
  headingEl.textContent = 'Municipality Settings, RBAC Users & Audit Log';
  document.title = 'Settings & RBAC | CivicPulse Studio';
  const [setRes, auditRes] = await Promise.all([api('/api/v1/settings'), api('/api/v1/audit-log')]);
  const s = setRes.settings;
  let usersHtml = '<p>Sign in as System Admin to manage RBAC user accounts.</p>';
  if (auth.user.role === 'admin') {
    const { users } = await api('/api/v1/users');
    usersHtml = `
      <ul class="wcag-issue-list">${users.map((u) => `<li><strong>${escapeText(u.full_name)}</strong> (<code>${escapeText(u.username)}</code>) — ${badge(u.role)} · ${escapeText(u.department)} · ${escapeText(u.email)}</li>`).join('')}</ul>
    `;
  }

  contentEl.innerHTML = `
    <div class="panel-grid">
      <section class="card">
        <h2>Site Branding, Universal Mode &amp; Cloud Config</h2>
        <form id="site-settings-form">
          <div class="field">
            <label for="st-preset">Default Organization Interface Mode</label>
            <select id="st-preset" name="org_preset">
              <option value="city" ${(s.org_preset || 'city') === 'city' ? 'selected' : ''}>Municipality / Local Government</option>
              <option value="hoa" ${s.org_preset === 'hoa' ? 'selected' : ''}>HOA / Condo Association</option>
              <option value="nonprofit" ${s.org_preset === 'nonprofit' ? 'selected' : ''}>Nonprofit / Membership Organization</option>
            </select>
          </div>
          <div class="field"><label for="st-name">Organization / Municipality Name</label><input id="st-name" name="site_name" value="${escapeText(s.site_name || '')}"></div>
          <div class="field"><label for="st-tag">Tagline</label><input id="st-tag" name="tagline" value="${escapeText(s.tagline || '')}"></div>
          <div class="field"><label for="st-gcp">GCP Project ID</label><input id="st-gcp" name="gcp_project" value="${escapeText(s.gcp_project || '')}"></div>
          <div class="field"><label for="st-sp">SharePoint Site URL</label><input id="st-sp" name="sharepoint_site_url" value="${escapeText(s.sharepoint_site_url || '')}"></div>
          <div id="st-out" role="status" aria-live="polite"></div>
          ${auth.user.role === 'admin' ? '<button type="submit" class="btn btn-primary">Save Settings</button>' : '<p style="font-size:0.86rem;color:var(--text-muted);">Admin role required to modify global settings.</p>'}
        </form>
      </section>

      <section class="card">
        <h2>Role-Based Access Control (RBAC)</h2>
        ${usersHtml}
      </section>
    </div>

    <section class="card">
      <h2>Complete Immutable Audit Log (${auditRes.entries.length})</h2>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="full-audit-cap">
        <table class="civic-table">
          <caption id="full-audit-cap">System-Wide Administrative Audit Trail</caption>
          <thead><tr><th scope="col">Timestamp</th><th scope="col">Actor</th><th scope="col">Action</th><th scope="col">Entity</th><th scope="col">Details</th></tr></thead>
          <tbody>
            ${auditRes.entries.map((e) => `
              <tr>
                <th scope="row">${escapeText(e.created_at)}</th>
                <td data-label="Actor">${escapeText(e.actor)} (${escapeText(e.role)})</td>
                <td data-label="Action"><code>${escapeText(e.action)}</code></td>
                <td data-label="Entity">${escapeText(e.entity_type)}:${escapeText(e.entity_id)}</td>
                <td data-label="Details">${escapeText(e.details)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;

  document.getElementById('site-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/api/v1/settings', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget).entries())) });
    document.getElementById('st-out').innerHTML = '<div class="notice-box success">Site settings saved!</div>';
  });
}

// ==================== BOOT ====================

async function bootAdmin() {
  const me = await api('/api/v1/auth/me');
  if (me.authenticated && me.user) {
    auth.user = me.user;
    auth.csrfToken = me.csrfToken;
    enterAdminStudio();
  }
}

bootAdmin();
