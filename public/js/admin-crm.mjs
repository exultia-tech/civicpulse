/**
 * Staff Admin CRM 360° Directory, Targeted Segment Broadcasts,
 * Classes/Programs Creation, Roster Check-In, and Facility Bookings Approval Queue.
 */

import { announcePolite, escapeText } from './web-platform.mjs';

function fmtDollars(cents = 0) {
  if (!cents) return 'Free';
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

export function createAdminCrmViews({ api, badge, openModal, closeModal, headingEl, contentEl }) {
  async function renderCrmTab(searchQuery = '') {
    headingEl.textContent = 'Unified Resident / Member CRM 360° & Targeted Segment Messaging';
    document.title = 'CRM 360° | CivicPulse Studio';

    const [{ members }, { programs }] = await Promise.all([
      api(`/api/v1/crm/members${searchQuery ? `?q=${encodeURIComponent(searchQuery)}` : ''}`),
      api('/api/v1/programs')
    ]);

    contentEl.innerHTML = `
      <div class="panel-grid">
        <section class="card">
          <h2>Targeted CRM Segment Broadcast</h2>
          <p>Message residents, homeowners, or class enrollees directly without exporting CSVs between siloed vendors.</p>
          <form id="crm-seg-form" novalidate>
            <div class="field">
              <label for="cs-seg">Target Audience Segment</label>
              <select id="cs-seg" name="segment">
                <option value="all_members">All CRM Accounts (${members.length})</option>
                <option value="verified_residents">Verified Residents / Homeowners Only</option>
                <option value="dues_due">HOA / Org Accounts with Dues Due</option>
                <option value="tag:youth-sports">CRM Tag: youth-sports</option>
                <option value="tag:arts">CRM Tag: arts</option>
                <option value="tag:volunteer">CRM Tag: volunteer</option>
                ${programs.map((p) => `<option value="program:${p.id}">Class Roster: ${escapeText(p.title)} (${p.confirmed_count} enrolled)</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label for="cs-ch">Channel</label>
              <select id="cs-ch" name="channel"><option value="both">Email + SMS</option><option value="email">Email Only</option><option value="sms">SMS Only</option></select>
            </div>
            <div class="field"><label for="cs-sub">Subject <span class="req-mark">*</span></label><input id="cs-sub" name="subject" required placeholder="e.g. Weather Update: Saturday Soccer Fields"></div>
            <div class="field"><label for="cs-body">Message <span class="req-mark">*</span></label><textarea id="cs-body" name="body" required placeholder="Enter targeted update for this segment..."></textarea></div>
            <div id="cs-out" role="status" aria-live="polite"></div>
            <button type="submit" class="btn btn-primary">Send Targeted Broadcast</button>
          </form>
        </section>

        <section class="card">
          <h2>Search Residents, Homeowners &amp; Households (${members.length})</h2>
          <search>
            <form id="crm-search-form" style="display:flex;gap:0.5rem;margin-bottom:0.85rem;">
              <label for="crm-q" class="visually-hidden">Search CRM</label>
              <input id="crm-q" type="search" value="${escapeText(searchQuery)}" placeholder="Name, email, street, or CRM tag..." style="flex:1;min-block-size:44px;padding:0.5rem;border:2px solid var(--border-strong);border-radius:var(--radius-sm);font:inherit;">
              <button type="submit" class="btn btn-secondary btn-sm">Search</button>
            </form>
          </search>
          <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="crm-dir-cap">
            <table class="civic-table">
              <caption id="crm-dir-cap">Unified Household &amp; Member Directory</caption>
              <thead><tr><th scope="col">Contact &amp; Address</th><th scope="col">Status &amp; Tags</th><th scope="col">Activity</th><th scope="col">360°</th></tr></thead>
              <tbody>
                ${members.map((m) => `
                  <tr>
                    <th scope="row">${escapeText(m.full_name)}<br><small>${escapeText(m.email)}</small><br><small>${escapeText(m.street_address)} ${escapeText(m.unit_or_lot)}</small></th>
                    <td data-label="Status">
                      ${badge(m.is_verified_resident ? 'Verified' : 'Guest')}
                      <small style="display:block;margin-top:0.2rem;">${escapeText(m.membership_tier)} · Dues: ${escapeText(m.dues_status)}</small>
                      ${m.tags ? `<small><code>${escapeText(m.tags)}</code></small>` : ''}
                    </td>
                    <td data-label="Activity">${m.household_count} family · ${m.registration_count} classes · ${m.booking_count} bookings</td>
                    <td data-label="360°"><button type="button" class="btn btn-secondary btn-sm open-crm-360" data-id="${m.id}">360° Profile</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    `;

    document.getElementById('crm-search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      renderCrmTab(document.getElementById('crm-q').value.trim());
    });

    document.getElementById('crm-seg-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const form = e.currentTarget;
      if (!form.reportValidity()) return;
      const res = await api('/api/v1/crm/segment-broadcast', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(form).entries())) });
      document.getElementById('cs-out').innerHTML = `<div class="notice-box success"><strong>Sent!</strong> Broadcast #${res.id} reached <strong>${res.recipient_count}</strong> household(s) in <code>${escapeText(res.segment)}</code>${res.sample_recipients.length ? `: ${escapeText(res.sample_recipients.join(', '))}` : ''}.</div>`;
      form.reset();
      announcePolite(`Segment broadcast sent to ${res.recipient_count} contacts.`);
    });

    for (const btn of contentEl.querySelectorAll('.open-crm-360')) {
      btn.addEventListener('click', () => openMember360Modal(Number(btn.dataset.id)));
    }
  }

  async function openMember360Modal(memberId) {
    const data = await api(`/api/v1/crm/members/${memberId}`);
    const m = data.member;
    openModal(`360° CRM Dossier — ${m.full_name}`, `
      <div class="notice-box" style="margin-top:0;">
        <strong>${escapeText(m.full_name)}</strong> (${escapeText(m.email)} · ${escapeText(m.phone || 'No phone')})<br>
        ${escapeText(m.street_address)}, ${escapeText(m.city)} ${escapeText(m.postal_code)} ${m.unit_or_lot ? `· ${escapeText(m.unit_or_lot)}` : ''}
      </div>

      <form id="crm-edit-member-form" style="margin-bottom:1.25rem;">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));gap:0.5rem;">
          <div class="field"><label for="cm-tier">Membership / Resident Tier</label><input id="cm-tier" name="membership_tier" value="${escapeText(m.membership_tier)}"></div>
          <div class="field"><label for="cm-dues">Dues / Standing</label><select id="cm-dues" name="dues_status">${['current', 'due', 'exempt'].map((d) => `<option value="${d}" ${m.dues_status === d ? 'selected' : ''}>${d}</option>`).join('')}</select></div>
        </div>
        <div class="field"><label for="cm-tags">CRM Segment Tags (comma-separated)</label><input id="cm-tags" name="tags" value="${escapeText(m.tags || '')}"></div>
        <div class="field"><label for="cm-notes">Internal Staff CRM Notes</label><textarea id="cm-notes" name="notes">${escapeText(m.notes || '')}</textarea></div>
        <div class="check-row"><input type="checkbox" id="cm-res" name="is_verified_resident" value="1" ${m.is_verified_resident ? 'checked' : ''}><label for="cm-res">Verified Resident / Homeowner (Unlocks Resident Pricing &amp; Member Portal)</label></div>
        <button type="submit" class="btn btn-primary btn-sm" style="margin-top:0.5rem;">Save CRM Profile</button>
      </form>

      <div style="display:grid;gap:0.85rem;border-top:1px solid var(--border-subtle);padding-top:1rem;">
        <div><strong>Household Dependents (${data.household.length}):</strong> ${data.household.map((h) => `${escapeText(h.full_name)} (${escapeText(h.relationship)})`).join(', ') || 'None'}</div>
        <div><strong>Class &amp; Event Enrollments (${data.registrations.length}):</strong>
          <ul class="wcag-issue-list">${data.registrations.map((r) => `<li><code>${escapeText(r.confirmation_code)}</code> ${badge(r.status)} <strong>${escapeText(r.program_title)}</strong> — ${escapeText(r.participant_name)} (${fmtDollars(r.fee_cents)})</li>`).join('') || '<li>None</li>'}</ul>
        </div>
        <div><strong>Facility Bookings (${data.bookings.length}):</strong>
          <ul class="wcag-issue-list">${data.bookings.map((b) => `<li><code>${escapeText(b.booking_code)}</code> ${badge(b.status)} <strong>${escapeText(b.facility_name)}</strong> on ${escapeText(b.booking_date)} (${escapeText(b.event_purpose)})</li>`).join('') || '<li>None</li>'}</ul>
        </div>
        <div><strong>311 Tickets (${data.serviceRequests.length}) · Forms (${data.formSubmissions.length}) · FOIA (${data.foiaRequests.length})</strong></div>
      </div>
    `, (body) => {
      body.querySelector('#crm-edit-member-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const payload = Object.fromEntries(fd.entries());
        payload.is_verified_resident = fd.has('is_verified_resident');
        await api(`/api/v1/crm/members/${memberId}`, { method: 'PATCH', body: JSON.stringify(payload) });
        closeModal('saved');
        announcePolite('CRM member profile updated.');
        renderCrmTab();
      });
    });
  }

  async function renderProgramsAdminTab() {
    headingEl.textContent = 'Classes, Programs, Rosters & Facility Bookings (CivicRec Replacement)';
    document.title = 'Programs & Bookings | CivicPulse Studio';

    const [{ programs }, { bookings }] = await Promise.all([
      api('/api/v1/programs'),
      api('/api/v1/bookings')
    ]);

    contentEl.innerHTML = `
      <div class="panel-grid">
        <section class="card">
          <h2>Create New Class, Camp, Tour or Event</h2>
          <form id="adm-prog-form" novalidate>
            <div class="field"><label for="np-title">Program / Event Title <span class="req-mark">*</span></label><input id="np-title" name="title" required placeholder="Youth Summer Nature Camp"></div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
              <div class="field"><label for="np-cat">Category</label><input id="np-cat" name="category" value="Recreation"></div>
              <div class="field"><label for="np-fac">Facility / Location</label><input id="np-fac" name="facility_name" value="Riverfront Park"></div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:0.5rem;">
              <div class="field"><label for="np-date">Start Date <span class="req-mark">*</span></label><input id="np-date" name="start_date" type="date" required value="2027-02-01"></div>
              <div class="field"><label for="np-cap">Capacity</label><input id="np-cap" name="capacity" type="number" min="1" value="20"></div>
              <div class="field"><label for="np-age">Age Group</label><input id="np-age" name="age_group" value="All Ages"></div>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:0.5rem;">
              <div class="field"><label for="np-rfee">Resident / Member Fee ($)</label><input id="np-rfee" name="resident_fee_dollars" type="number" step="0.01" min="0" value="45"></div>
              <div class="field"><label for="np-nfee">Non-Resident Fee ($)</label><input id="np-nfee" name="nonresident_fee_dollars" type="number" step="0.01" min="0" value="68"></div>
            </div>
            <div class="field"><label for="np-sch">Schedule Text</label><input id="np-sch" name="schedule_text" placeholder="Saturdays, 10:00 AM – 12:00 PM"></div>
            <div class="field"><label for="np-desc">Description</label><textarea id="np-desc" name="description"></textarea></div>
            <button type="submit" class="btn btn-primary">Publish Class / Event</button>
          </form>
        </section>

        <section class="card">
          <h2>Active Programs &amp; Class Rosters (${programs.length})</h2>
          <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="adm-prog-cap">
            <table class="civic-table">
              <caption id="adm-prog-cap">Open Classes, Camps &amp; Events</caption>
              <thead><tr><th scope="col">Code &amp; Title</th><th scope="col">Capacity</th><th scope="col">Rates</th><th scope="col">Roster</th></tr></thead>
              <tbody>
                ${programs.map((p) => `
                  <tr>
                    <th scope="row"><code>${escapeText(p.code)}</code><br>${escapeText(p.title)}<br><small>${escapeText(p.facility_name)}</small></th>
                    <td data-label="Capacity">${p.confirmed_count} / ${p.capacity} confirmed${p.waitlisted_count ? `<br>${badge(`${p.waitlisted_count} waitlisted`)}` : ''}</td>
                    <td data-label="Rates">Res: ${fmtDollars(p.resident_fee_cents)}<br>Non: ${fmtDollars(p.nonresident_fee_cents)}</td>
                    <td data-label="Roster"><button type="button" class="btn btn-secondary btn-sm open-roster-btn" data-id="${p.id}">Roster / Check-In</button></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <section class="card">
        <h2>Facility &amp; Amenity Booking Requests (${bookings.length})</h2>
        <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="adm-bkg-cap">
          <table class="civic-table">
            <caption id="adm-bkg-cap">Incoming Pavilion, Hall &amp; Clubhouse Reservations</caption>
            <thead><tr><th scope="col">Booking #</th><th scope="col">Facility &amp; Date</th><th scope="col">Member &amp; Event</th><th scope="col">Approval</th></tr></thead>
            <tbody>
              ${bookings.map((b) => `
                <tr>
                  <th scope="row"><code>${escapeText(b.booking_code)}</code><br>${badge(b.status)}</th>
                  <td data-label="Facility"><strong>${escapeText(b.facility_name)}</strong><br>${escapeText(b.booking_date)} · ${escapeText(b.time_slot)}</td>
                  <td data-label="Member">${escapeText(b.member_name)} (${escapeText(b.member_email)})<br><small>${escapeText(b.event_purpose)} · ${b.guest_count} guests</small></td>
                  <td data-label="Approval">
                    <form class="bkg-upd-form" data-id="${b.id}" style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                      <select name="status" style="padding:0.3rem;">
                        ${['pending', 'confirmed', 'cancelled'].map((s) => `<option value="${s}" ${b.status === s ? 'selected' : ''}>${s}</option>`).join('')}
                      </select>
                      <input name="staff_notes" value="${escapeText(b.staff_notes || '')}" placeholder="Staff notes..." style="padding:0.3rem;min-width:9rem;">
                      <button type="submit" class="btn btn-secondary btn-sm">Update</button>
                    </form>
                  </td>
                </tr>
              `).join('') || '<tr><td colspan="4">No bookings yet.</td></tr>'}
            </tbody>
          </table>
        </div>
      </section>
    `;

    document.getElementById('adm-prog-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!e.currentTarget.reportValidity()) return;
      await api('/api/v1/programs', { method: 'POST', body: JSON.stringify(Object.fromEntries(new FormData(e.currentTarget).entries())) });
      announcePolite('Program published.');
      renderProgramsAdminTab();
    });

    for (const btn of contentEl.querySelectorAll('.open-roster-btn')) {
      btn.addEventListener('click', () => openRosterModal(Number(btn.dataset.id)));
    }

    for (const f of contentEl.querySelectorAll('.bkg-upd-form')) {
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        await api(`/api/v1/bookings/${f.dataset.id}`, { method: 'PATCH', body: JSON.stringify(Object.fromEntries(new FormData(f).entries())) });
        announcePolite('Booking updated.');
        renderProgramsAdminTab();
      });
    }
  }

  async function openRosterModal(programId) {
    const { program, roster } = await api(`/api/v1/programs/${programId}/roster`);
    openModal(`Roster & Check-In — ${program.title}`, `
      <p style="margin-top:0;"><code>${escapeText(program.code)}</code> · ${escapeText(program.facility_name)} · Capacity: ${program.capacity}</p>
      <div class="table-wrapper" tabindex="0" role="region" aria-labelledby="ros-cap">
        <table class="civic-table">
          <caption id="ros-cap">Enrolled &amp; Waitlisted Participants (${roster.length})</caption>
          <thead><tr><th scope="col">Code</th><th scope="col">Participant</th><th scope="col">Account Holder</th><th scope="col">Status</th><th scope="col">Check-In</th></tr></thead>
          <tbody>
            ${roster.map((r) => `
              <tr>
                <th scope="row"><code>${escapeText(r.confirmation_code)}</code></th>
                <td data-label="Participant"><strong>${escapeText(r.participant_name)}</strong></td>
                <td data-label="Account">${escapeText(r.account_holder)}<br><small>${escapeText(r.email)}</small></td>
                <td data-label="Status">${badge(r.status)} (${fmtDollars(r.fee_cents)})</td>
                <td data-label="Check-In">
                  <button type="button" class="btn ${r.checked_in ? 'btn-primary' : 'btn-ghost'} btn-sm toggle-ci-btn" data-id="${r.id}" data-val="${r.checked_in ? '0' : '1'}">${r.checked_in ? 'Checked In ✓' : 'Check In'}</button>
                </td>
              </tr>
            `).join('') || '<tr><td colspan="5">No enrollees yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    `, (body) => {
      for (const b of body.querySelectorAll('.toggle-ci-btn')) {
        b.addEventListener('click', async () => {
          await api(`/api/v1/registrations/${b.dataset.id}/checkin`, { method: 'PATCH', body: JSON.stringify({ checked_in: b.dataset.val === '1' }) });
          openRosterModal(programId);
        });
      }
    });
  }

  return { renderCrmTab, renderProgramsAdminTab };
}
