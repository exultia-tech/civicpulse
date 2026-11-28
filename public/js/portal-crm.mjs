/**
 * Citizen / Homeowner / Member CRM Client Module
 * Powers: Unified "My Account" Auth & Household Management, Classes/Programs/Events Catalog
 * with automatic Resident vs Non-Resident Pricing & Waitlist Overflow, and Interactive Facility Bookings.
 */

import { announcePolite, escapeText } from './web-platform.mjs';

export function formatDollars(cents = 0) {
  if (!cents) return 'Free';
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

export function createCrmController({ state, api, openModal, closeModal, statusBadge, viewRoot, heroEl, setPageTitle, formValidator, onMemberChanged }) {
  async function memberApi(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (opts.method && opts.method !== 'GET' && state.memberCsrf) {
      headers['X-CSRF-Token'] = state.memberCsrf;
    }
    return api(path, { credentials: 'same-origin', ...opts, headers });
  }

  async function refreshMemberSession() {
    const me = await api('/api/v1/member/me', { credentials: 'same-origin' });
    if (me.authenticated && me.member) {
      state.member = me.member;
      state.household = me.household || [];
      state.memberCsrf = me.csrfToken || '';
    } else {
      state.member = null;
      state.household = [];
      state.memberCsrf = '';
    }
    onMemberChanged();
  }

  function openMemberAuthModal(onSuccess = null) {
    const preset = state.activePreset;
    openModal(`${preset.accountLabel} — Sign In or Create Profile`, `
      <p style="margin-top:0;color:var(--text-secondary);">One unified account for classes, community events, facility bookings, 311/maintenance tickets, forms, and alerts.</p>
      <div style="display:flex;gap:0.5rem;margin-bottom:1rem;">
        <button type="button" class="btn btn-primary btn-sm" id="ma-tab-login" aria-pressed="true">Sign In</button>
        <button type="button" class="btn btn-ghost btn-sm" id="ma-tab-reg" aria-pressed="false">Create New Account</button>
      </div>

      <form id="ma-login-form" novalidate>
        <div class="field"><label for="mal-email">Email Address <span class="req-mark">*</span></label><input id="mal-email" name="email" type="email" required autocomplete="email" autofocus></div>
        <div class="field"><label for="mal-pass">Password <span class="req-mark">*</span></label><input id="mal-pass" name="password" type="password" required autocomplete="current-password"></div>
        <div id="mal-err" role="alert"></div>
        <button type="submit" class="btn btn-primary" style="inline-size:100%;">Sign In</button>

        <div style="margin-top:1.15rem;padding-top:0.9rem;border-top:1px solid var(--border-subtle);">
          <strong style="font-size:0.86rem;display:block;margin-bottom:0.5rem;">Demo Household / Member Accounts (One-Click Fill)</strong>
          <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
            <button type="button" class="btn btn-ghost btn-sm ma-demo-fill" data-e="resident@civicfalls.demo" data-p="CivicResident2026!">Resident Family (Resident Rate)</button>
            <button type="button" class="btn btn-ghost btn-sm ma-demo-fill" data-e="visitor@oakvalley.demo" data-p="Neighbor2026!">Neighbor Guest (Non-Resident)</button>
            <button type="button" class="btn btn-ghost btn-sm ma-demo-fill" data-e="homeowner@oakridge-hoa.demo" data-p="Homeowner2026!">HOA Homeowner (Unit 4B)</button>
          </div>
        </div>
      </form>

      <form id="ma-reg-form" novalidate hidden>
        <div class="field"><label for="mar-name">Full Name <span class="req-mark">*</span></label><input id="mar-name" name="full_name" required autocomplete="name"></div>
        <div class="field"><label for="mar-email">Email Address <span class="req-mark">*</span></label><input id="mar-email" name="email" type="email" required autocomplete="email"></div>
        <div class="field"><label for="mar-pass">Password (min 8 chars) <span class="req-mark">*</span></label><input id="mar-pass" name="password" type="password" required minlength="8" autocomplete="new-password"></div>
        <div class="field"><label for="mar-phone">Phone (optional SMS alerts)</label><input id="mar-phone" name="phone" type="tel" autocomplete="tel"></div>
        <div class="field"><label for="mar-addr">Street Address</label><input id="mar-addr" name="street_address" autocomplete="street-address" placeholder="100 Main Street"></div>
        <div style="display:grid;grid-template-columns:1fr 7rem 7rem;gap:0.5rem;">
          <div class="field"><label for="mar-city">City</label><input id="mar-city" name="city" value="Civic Falls"></div>
          <div class="field"><label for="mar-zip">ZIP Code</label><span class="hint">54321 = Resident</span><input id="mar-zip" name="postal_code" inputmode="numeric" placeholder="54321"></div>
          <div class="field"><label for="mar-unit">Unit / Lot</label><input id="mar-unit" name="unit_or_lot" placeholder="Optional"></div>
        </div>
        <div id="mar-err" role="alert"></div>
        <button type="submit" class="btn btn-primary" style="inline-size:100%;">Create Unified Account</button>
      </form>
    `, (body) => {
      const loginForm = body.querySelector('#ma-login-form');
      const regForm = body.querySelector('#ma-reg-form');
      const tLogin = body.querySelector('#ma-tab-login');
      const tReg = body.querySelector('#ma-tab-reg');

      tLogin.addEventListener('click', () => {
        loginForm.hidden = false; regForm.hidden = true;
        tLogin.className = 'btn btn-primary btn-sm'; tReg.className = 'btn btn-ghost btn-sm';
      });
      tReg.addEventListener('click', () => {
        loginForm.hidden = true; regForm.hidden = false;
        tReg.className = 'btn btn-primary btn-sm'; tLogin.className = 'btn btn-ghost btn-sm';
      });

      for (const b of body.querySelectorAll('.ma-demo-fill')) {
        b.addEventListener('click', () => {
          body.querySelector('#mal-email').value = b.dataset.e;
          body.querySelector('#mal-pass').value = b.dataset.p;
        });
      }

      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!loginForm.reportValidity()) return;
        try {
          const res = await api('/api/v1/member/login', { method: 'POST', credentials: 'same-origin', body: JSON.stringify(Object.fromEntries(new FormData(loginForm).entries())) });
          state.member = res.member;
          state.memberCsrf = res.csrfToken;
          await refreshMemberSession();
          closeModal('signed-in');
          announcePolite(`Signed in as ${res.member.full_name}`);
          if (onSuccess) onSuccess();
        } catch (err) {
          body.querySelector('#mal-err').innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
        }
      });

      regForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!regForm.reportValidity()) return;
        try {
          const res = await api('/api/v1/member/register', { method: 'POST', credentials: 'same-origin', body: JSON.stringify(Object.fromEntries(new FormData(regForm).entries())) });
          state.member = res.member;
          state.memberCsrf = res.csrfToken;
          await refreshMemberSession();
          closeModal('registered');
          announcePolite(`Welcome ${res.member.full_name}! Account created.`);
          if (onSuccess) onSuccess();
        } catch (err) {
          body.querySelector('#mar-err').innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
        }
      });
    });
  }

  // ==================== PROGRAMS, CLASSES & COMMUNITY EVENTS CATALOG ====================
  async function renderProgramsView() {
    heroEl.hidden = true;
    const preset = state.activePreset;
    setPageTitle(preset.labels.programs);
    const filter = state.programFilter || { category: '', q: '' };
    const qs = new URLSearchParams();
    if (filter.category) qs.set('category', filter.category);
    if (filter.q) qs.set('q', filter.q);

    const { programs, categories } = await api(`/api/v1/programs?${qs.toString()}`);
    const isRes = state.member?.is_verified_resident;

    viewRoot.innerHTML = `
      <div class="section-header">
        <div>
          <h1 id="main-heading" tabindex="-1">${escapeText(preset.labels.programs)}</h1>
          <p>Unified open-source registration replacing CivicRec, ActiveNet &amp; Eventbrite. Automatic ${escapeText(preset.residentBadge)} vs. ${escapeText(preset.nonResidentBadge)} pricing, household dependent enrollment, waivers, and auto-waitlist.</p>
        </div>
        <div>
          ${state.member
            ? `<a class="btn btn-secondary btn-sm" href="#account">${escapeText(state.member.full_name)} (${state.member.is_verified_resident ? escapeText(preset.residentBadge) : escapeText(preset.nonResidentBadge)})</a>`
            : `<button type="button" class="btn btn-primary btn-sm" id="prog-signin-btn">Sign In for ${escapeText(preset.residentBadge)} Rates</button>`}
        </div>
      </div>

      <search>
        <form id="prog-filter-form" class="card" style="margin-bottom:1.25rem;flex-direction:row;flex-wrap:wrap;align-items:flex-end;gap:0.75rem;">
          <div class="field" style="margin:0;min-width:13rem;">
            <label for="pf-cat">Category</label>
            <select id="pf-cat" name="category">
              <option value="">All Categories (${categories.length})</option>
              ${categories.map((c) => `<option value="${escapeText(c)}" ${filter.category === c ? 'selected' : ''}>${escapeText(c)}</option>`).join('')}
            </select>
          </div>
          <div class="field" style="margin:0;flex:1 1 16rem;">
            <label for="pf-q">Search Classes, Camps, Tours &amp; Facilities</label>
            <input id="pf-q" name="q" type="search" value="${escapeText(filter.q)}" placeholder="e.g. pottery, soccer, swim, heritage, pickleball...">
          </div>
          <button type="submit" class="btn btn-primary">Filter</button>
          <button type="button" id="pf-reset" class="btn btn-ghost">Reset</button>
        </form>
      </search>

      <div class="card-grid">
        ${programs.map((p) => {
          const yourFee = state.member ? (isRes ? p.resident_fee_cents : p.nonresident_fee_cents) : p.resident_fee_cents;
          return `
            <article class="card">
              <div class="card-meta">
                <code>${escapeText(p.code)}</code>
                <span class="badge badge-info">${escapeText(p.category)}</span>
                ${p.is_full
                  ? `<span class="badge badge-warning">Waitlist Open (${p.waitlisted_count} waiting)</span>`
                  : `<span class="badge badge-success">${p.seats_remaining} of ${p.capacity} seats left</span>`}
              </div>
              <h2>${escapeText(p.title)}</h2>
              <p><strong>${escapeText(p.facility_name)}</strong> · ${escapeText(p.age_group)}<br><small>${escapeText(p.schedule_text)}</small></p>
              <p>${escapeText(p.description)}</p>
              <div style="background:var(--surface-subtle);padding:0.6rem 0.8rem;border-radius:var(--radius-sm);font-size:0.88rem;">
                ${p.resident_fee_cents === 0 && p.nonresident_fee_cents === 0
                  ? '<strong>Free Community Program / RSVP</strong>'
                  : `<strong>${escapeText(preset.residentBadge)}:</strong> ${formatDollars(p.resident_fee_cents)} · <strong>${escapeText(preset.nonResidentBadge)}:</strong> ${formatDollars(p.nonresident_fee_cents)}${state.member ? `<br><span style="color:var(--status-success);font-weight:700;">Your Rate: ${formatDollars(yourFee)}</span>` : ''}`}
              </div>
              <div class="card-actions">
                <button type="button" class="btn ${p.is_full ? 'btn-secondary' : 'btn-primary'} btn-sm reg-prog-btn" data-id="${p.id}">
                  ${p.is_full ? 'Join Waitlist' : 'Register / RSVP'}
                </button>
              </div>
            </article>
          `;
        }).join('')}
      </div>
    `;

    document.getElementById('prog-signin-btn')?.addEventListener('click', () => openMemberAuthModal(() => renderProgramsView()));
    document.getElementById('prog-filter-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const fd = new FormData(e.currentTarget);
      state.programFilter = { category: String(fd.get('category') || ''), q: String(fd.get('q') || '').trim() };
      renderProgramsView();
    });
    document.getElementById('pf-reset').addEventListener('click', () => {
      state.programFilter = { category: '', q: '' };
      renderProgramsView();
    });

    for (const btn of viewRoot.querySelectorAll('.reg-prog-btn')) {
      btn.addEventListener('click', () => {
        const prog = programs.find((x) => x.id === Number(btn.dataset.id));
        if (!prog) return;
        if (!state.member) {
          openMemberAuthModal(() => openProgramRegModal(prog));
        } else {
          openProgramRegModal(prog);
        }
      });
    }
  }

  function openProgramRegModal(prog) {
    const preset = state.activePreset;
    const isRes = state.member.is_verified_resident;
    const fee = isRes ? prog.resident_fee_cents : prog.nonresident_fee_cents;
    const hhOptions = (state.household || []).map((h) => `<option value="${h.id}">${escapeText(h.full_name)} (${escapeText(h.relationship)}${h.birth_year ? `, b. ${h.birth_year}` : ''})</option>`).join('');

    openModal(`${prog.is_full ? 'Waitlist' : 'Register'} — ${prog.title}`, `
      <div class="notice-box" style="margin-top:0;">
        <strong>${escapeText(prog.facility_name)}</strong> · ${escapeText(prog.schedule_text)}<br>
        <strong>Fee (${isRes ? escapeText(preset.residentBadge) : escapeText(preset.nonResidentBadge)}):</strong> ${formatDollars(fee)}
        ${prog.is_full ? '<br><strong>Note:</strong> Class is currently full — you will be automatically promoted if a seat opens!' : ''}
      </div>
      <form id="prog-reg-form" novalidate>
        <div class="field">
          <label for="pr-who">Who is participating? <span class="req-mark">*</span></label>
          <select id="pr-who" name="household_member_id">
            <option value="">${escapeText(state.member.full_name)} (Account Holder)</option>
            ${hhOptions}
          </select>
          <span class="hint">Need to add a child or spouse? Manage dependents under <a href="#account">My Account</a>.</span>
        </div>
        <div class="field">
          <label for="pr-notes">Medical / Accessibility / Coach Notes (Optional)</label>
          <textarea id="pr-notes" name="notes" placeholder="Allergies, ADA accommodations, emergency notes..."></textarea>
        </div>
        <fieldset class="civic-fieldset">
          <legend>Liability &amp; Participation Waiver</legend>
          <p style="font-size:0.86rem;margin:0 0 0.6rem;">${escapeText(prog.waiver_text)}</p>
          <div class="check-row">
            <input type="checkbox" id="pr-waiver" name="waiver_accepted" value="1" required>
            <label for="pr-waiver">I agree to the waiver and facility safety guidelines.</label>
          </div>
        </fieldset>
        <div id="pr-out" role="status" aria-live="polite"></div>
        <div style="display:flex;justify-content:flex-end;gap:0.6rem;">
          <button type="button" class="btn btn-ghost" id="pr-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">${prog.is_full ? 'Join Waitlist' : (fee ? `Confirm Registration (${formatDollars(fee)})` : 'Confirm Free RSVP')}</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#pr-cancel').addEventListener('click', () => closeModal('cancel'));
      body.querySelector('#prog-reg-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        try {
          const res = await memberApi(`/api/v1/programs/${prog.id}/register`, {
            method: 'POST',
            body: JSON.stringify({
              household_member_id: fd.get('household_member_id') ? Number(fd.get('household_member_id')) : null,
              notes: fd.get('notes') || '',
              waiver_accepted: fd.has('waiver_accepted')
            })
          });
          body.querySelector('#pr-out').innerHTML = `<div class="notice-box success"><strong>${res.status === 'waitlisted' ? 'Added to Waitlist!' : 'Registration Confirmed!'}</strong> Confirmation Code: <code>${escapeText(res.confirmation_code)}</code> for <strong>${escapeText(res.participant_name)}</strong> (${formatDollars(res.fee_cents)}).</div>`;
          form.querySelector('button[type="submit"]').disabled = true;
          announcePolite(`Registration ${res.confirmation_code} ${res.status}`);
          setTimeout(() => renderProgramsView(), 900);
        } catch (err) {
          body.querySelector('#pr-out').innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
        }
      });
    });
  }

  // ==================== INTERACTIVE FACILITY BOOKING MODAL ====================
  function openFacilityBookingModal(fac) {
    if (!state.member) {
      openMemberAuthModal(() => openFacilityBookingModal(fac));
      return;
    }
    const fee = state.member.is_verified_resident ? 7500 : 15000;
    openModal(`Book Facility — ${fac.name}`, `
      <p style="margin-top:0;"><strong>${escapeText(fac.address)}</strong><br>Estimated Rental Fee (${state.member.is_verified_resident ? 'Resident/Member' : 'Non-Resident'}): <strong>${formatDollars(fee)}</strong></p>
      <form id="fac-book-form" novalidate>
        <div class="field"><label for="fb-date">Reservation Date <span class="req-mark">*</span></label><input id="fb-date" name="booking_date" type="date" required value="2027-02-14" autofocus></div>
        <div class="field">
          <label for="fb-slot">Time Slot</label>
          <select id="fb-slot" name="time_slot">
            <option>Morning (8:00 AM – 12:00 PM)</option>
            <option selected>Afternoon (1:00 PM – 5:00 PM)</option>
            <option>Evening (6:00 PM – 10:00 PM)</option>
            <option>Full Day (8:00 AM – 10:00 PM)</option>
          </select>
        </div>
        <div class="field"><label for="fb-guests">Estimated Guests</label><input id="fb-guests" name="guest_count" type="number" min="1" max="500" value="35"></div>
        <div class="field"><label for="fb-purp">Event Purpose <span class="req-mark">*</span></label><input id="fb-purp" name="event_purpose" required placeholder="e.g. Neighborhood Reunion, Youth Team Banquet"></div>
        <div id="fb-out" role="status" aria-live="polite"></div>
        <div style="display:flex;justify-content:flex-end;gap:0.6rem;">
          <button type="button" class="btn btn-ghost" id="fb-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Submit Booking Request</button>
        </div>
      </form>
    `, (body) => {
      body.querySelector('#fb-cancel').addEventListener('click', () => closeModal('cancel'));
      body.querySelector('#fac-book-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        if (!form.reportValidity()) return;
        try {
          const res = await memberApi(`/api/v1/facilities/${fac.id}/book`, { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
          body.querySelector('#fb-out').innerHTML = `<div class="notice-box success"><strong>Booking Requested!</strong> Reference: <code>${escapeText(res.booking_code)}</code>. Track approval in <a href="#account">My Account</a>.</div>`;
          form.querySelector('button[type="submit"]').disabled = true;
          announcePolite(`Facility booking ${res.booking_code} submitted.`);
        } catch (err) {
          body.querySelector('#fb-out').innerHTML = `<div class="notice-box error">${escapeText(err.message)}</div>`;
        }
      });
    });
  }

  // ==================== UNIFIED "MY ACCOUNT & ACTIVITY" VIEW ====================
  async function renderAccountView() {
    heroEl.hidden = true;
    const preset = state.activePreset;
    setPageTitle(preset.accountLabel);

    if (!state.member) {
      viewRoot.innerHTML = `
        <div class="section-header">
          <div>
            <h1 id="main-heading" tabindex="-1">${escapeText(preset.accountLabel)}</h1>
            <p>Sign in once to manage household dependents, register for classes &amp; events, book facilities, and track all 311/maintenance tickets, forms, and public records in one timeline.</p>
          </div>
        </div>
        <section class="card" style="max-inline-size:36rem;">
          <h2>Access Your Unified Household &amp; Civic Timeline</h2>
          <p>Replace 6 separate city or HOA SaaS portals with one open-source profile.</p>
          <div class="card-actions">
            <button type="button" class="btn btn-primary" id="acct-open-signin">Sign In or Create Account</button>
            <a class="btn btn-secondary" href="#programs">Browse ${escapeText(preset.labels.programs)}</a>
          </div>
        </section>
      `;
      document.getElementById('acct-open-signin').addEventListener('click', () => openMemberAuthModal(() => renderAccountView()));
      return;
    }

    const data = await memberApi('/api/v1/member/activity');
    const m = data.member;

    viewRoot.innerHTML = `
      <div class="section-header">
        <div>
          <div class="card-meta" style="margin-bottom:0.35rem;">
            <span class="badge ${m.is_verified_resident ? 'badge-success' : 'badge-neutral'}">${m.is_verified_resident ? escapeText(preset.residentBadge) : escapeText(preset.nonResidentBadge)}</span>
            <span class="badge badge-info">${escapeText(m.membership_tier)}</span>
            ${m.unit_or_lot ? `<span class="badge badge-neutral">${escapeText(m.unit_or_lot)}</span>` : ''}
            ${preset.id === 'hoa' ? statusBadge(`Dues: ${m.dues_status}`) : ''}
          </div>
          <h1 id="main-heading" tabindex="-1">${escapeText(m.full_name)} — ${escapeText(preset.accountLabel)}</h1>
          <p>${escapeText(m.street_address)}, ${escapeText(m.city)} ${escapeText(m.postal_code)} · ${escapeText(m.email)}</p>
        </div>
        <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
          <a class="btn btn-primary btn-sm" href="#programs">+ Browse ${escapeText(preset.labels.programs)}</a>
          <button type="button" class="btn btn-ghost btn-sm" id="btn-member-logout">Sign Out</button>
        </div>
      </div>

      <div class="card-grid-2" style="margin-bottom:1.75rem;">
        <section class="card">
          <h2>Profile &amp; Residency Verification</h2>
          <form id="acct-profile-form" novalidate>
            <div class="field"><label for="ap-name">Full Name</label><input id="ap-name" name="full_name" value="${escapeText(m.full_name)}" required></div>
            <div class="field"><label for="ap-phone">Phone</label><input id="ap-phone" name="phone" value="${escapeText(m.phone || '')}"></div>
            <div class="field"><label for="ap-addr">Street Address</label><input id="ap-addr" name="street_address" value="${escapeText(m.street_address || '')}"></div>
            <div style="display:grid;grid-template-columns:1fr 7rem 7rem;gap:0.5rem;">
              <div class="field"><label for="ap-city">City</label><input id="ap-city" name="city" value="${escapeText(m.city || '')}"></div>
              <div class="field"><label for="ap-zip">ZIP</label><input id="ap-zip" name="postal_code" value="${escapeText(m.postal_code || '')}"></div>
              <div class="field"><label for="ap-unit">Unit/Lot</label><input id="ap-unit" name="unit_or_lot" value="${escapeText(m.unit_or_lot || '')}"></div>
            </div>
            <div id="ap-out" role="status" aria-live="polite"></div>
            <button type="submit" class="btn btn-secondary btn-sm">Save Profile &amp; Re-Verify Residency</button>
          </form>
        </section>

        <section class="card">
          <h2>Household &amp; Family Dependents (${data.household.length})</h2>
          <p style="font-size:0.88rem;">Add family members so you can enroll kids or partners in classes, camps, and pool passes in one click.</p>
          <ul style="list-style:none;padding:0;margin:0.5rem 0;display:grid;gap:0.45rem;">
            ${data.household.map((h) => `
              <li style="display:flex;justify-content:space-between;align-items:center;padding:0.55rem 0.75rem;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);">
                <span><strong>${escapeText(h.full_name)}</strong> (${escapeText(h.relationship)}${h.birth_year ? `, b. ${h.birth_year}` : ''})<br><small style="color:var(--text-muted);">${escapeText(h.notes || '')}</small></span>
                <button type="button" class="btn btn-ghost btn-sm del-hh-btn" data-id="${h.id}">Remove</button>
              </li>
            `).join('') || '<li style="color:var(--text-muted);">No household dependents added yet.</li>'}
          </ul>
          <form id="acct-hh-form" style="margin-top:0.75rem;padding-top:0.75rem;border-top:1px solid var(--border-subtle);" novalidate>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
              <div class="field" style="margin-bottom:0.5rem;"><label for="hh-name">Dependent Name</label><input id="hh-name" name="full_name" required></div>
              <div class="field" style="margin-bottom:0.5rem;"><label for="hh-rel">Relationship</label><select id="hh-rel" name="relationship"><option>Child/Dependent</option><option>Spouse/Partner</option><option>Parent/Caregiver</option></select></div>
            </div>
            <div style="display:grid;grid-template-columns:7rem 1fr;gap:0.5rem;">
              <div class="field" style="margin-bottom:0.5rem;"><label for="hh-yr">Birth Year</label><input id="hh-yr" name="birth_year" type="number" min="1920" max="2027" placeholder="2018"></div>
              <div class="field" style="margin-bottom:0.5rem;"><label for="hh-notes">Allergies / Notes</label><input id="hh-notes" name="notes" placeholder="Optional"></div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">+ Add Household Member</button>
          </form>
        </section>
      </div>

      <section class="card" style="margin-bottom:1.5rem;">
        <h2>My Enrolled Classes &amp; Event RSVPs (${data.registrations.length})</h2>
        <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="my-reg-cap">
          <table class="civic-table">
            <caption id="my-reg-cap">Program &amp; Event Registrations</caption>
            <thead><tr><th scope="col">Confirmation</th><th scope="col">Class / Event</th><th scope="col">Participant</th><th scope="col">Fee &amp; Status</th><th scope="col">Action</th></tr></thead>
            <tbody>
              ${data.registrations.map((r) => `
                <tr>
                  <th scope="row"><code>${escapeText(r.confirmation_code)}</code></th>
                  <td data-label="Program"><strong>${escapeText(r.program_title)}</strong><br><small>${escapeText(r.facility_name)} · ${escapeText(r.schedule_text)}</small></td>
                  <td data-label="Participant">${escapeText(r.participant_name)}</td>
                  <td data-label="Status">${statusBadge(r.status)} ${formatDollars(r.fee_cents)} <small>(${escapeText(r.pricing_tier)})</small></td>
                  <td data-label="Action">${r.status !== 'cancelled' ? `<button type="button" class="btn btn-danger btn-sm cancel-reg-btn" data-id="${r.id}">Cancel</button>` : '—'}</td>
                </tr>
              `).join('') || '<tr><td colspan="5">No registrations yet. Browse <a href="#programs">Classes &amp; Events</a>.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>

      <div class="card-grid-2">
        <section class="card">
          <h2>My Facility Bookings (${data.bookings.length})</h2>
          ${data.bookings.map((b) => `
            <div style="padding:0.7rem;border:1px solid var(--border-subtle);border-radius:var(--radius-sm);">
              <div class="card-meta"><code>${escapeText(b.booking_code)}</code> ${statusBadge(b.status)} <strong>${escapeText(b.booking_date)}</strong></div>
              <strong>${escapeText(b.facility_name)}</strong> — ${escapeText(b.event_purpose)} (${b.guest_count} guests · ${escapeText(b.time_slot)})
            </div>
          `).join('') || '<p>No bookings yet. Reserve a venue under <a href="#facilities">Facilities</a>.</p>'}
        </section>

        <section class="card">
          <h2>My Civic Requests &amp; Alert Topics</h2>
          <p><strong>${escapeText(preset.labels.services)}:</strong> ${data.serviceRequests.length} · <strong>Forms:</strong> ${data.formSubmissions.length} · <strong>Records Requests:</strong> ${data.foiaRequests.length}</p>
          ${data.serviceRequests.map((s) => `<p style="font-size:0.88rem;"><code>${escapeText(s.ticket_code)}</code> ${statusBadge(s.status)} — ${escapeText(s.title)}</p>`).join('')}
          ${data.formSubmissions.map((f) => `<p style="font-size:0.88rem;"><code>${escapeText(f.reference_code)}</code> ${statusBadge(f.status)} — ${escapeText(f.form_title)}</p>`).join('')}
          <p style="margin-top:0.5rem;"><strong>Active Alert Topics:</strong> ${data.subscribedTopics.length ? data.subscribedTopics.map((t) => `<code>${escapeText(t)}</code>`).join(' ') : 'None — <a href="#subscribe">Enroll now</a>'}</p>
        </section>
      </div>
    `;

    formValidator.primeFields(viewRoot);

    document.getElementById('btn-member-logout').addEventListener('click', async () => {
      await memberApi('/api/v1/member/logout', { method: 'POST', body: '{}' });
      await refreshMemberSession();
      renderAccountView();
    });

    document.getElementById('acct-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await memberApi('/api/v1/member/profile', { method: 'PUT', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget).entries())) });
      state.member = res.member;
      onMemberChanged();
      document.getElementById('ap-out').innerHTML = `<div class="notice-box success">Saved! Status: <strong>${res.member.is_verified_resident ? 'Verified Resident/Member' : 'Non-Resident Guest'}</strong>.</div>`;
    });

    document.getElementById('acct-hh-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!e.currentTarget.reportValidity()) return;
      await memberApi('/api/v1/member/household', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget).entries())) });
      await refreshMemberSession();
      renderAccountView();
    });

    for (const btn of viewRoot.querySelectorAll('.del-hh-btn')) {
      btn.addEventListener('click', async () => {
        await memberApi(`/api/v1/member/household/${btn.dataset.id}`, { method: 'DELETE' });
        await refreshMemberSession();
        renderAccountView();
      });
    }

    for (const btn of viewRoot.querySelectorAll('.cancel-reg-btn')) {
      btn.addEventListener('click', async () => {
        const res = await memberApi(`/api/v1/registrations/${btn.dataset.id}/cancel`, { method: 'POST', body: '{}' });
        announcePolite(res.promoted ? `Cancelled. Waitlisted participant ${res.promoted.participant_name} automatically promoted!` : 'Registration cancelled.');
        renderAccountView();
      });
    }
  }

  return {
    refreshMemberSession,
    openMemberAuthModal,
    renderProgramsView,
    renderAccountView,
    openFacilityBookingModal
  };
}
