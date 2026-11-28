/**
 * Unified Resident / Homeowner / Member CRM, Household, Classes/Programs Registration,
 * Waitlist Auto-Promotion, Facility Booking, Presets, and Targeted CRM Segment Messaging APIs.
 */

import { getDb } from '../db/schema.mjs';
import { getSessionFromRequest, hasMinRole, logAudit, verifyCsrf } from '../lib/auth.mjs';
import {
  createMemberSession, getMemberSessionFromRequest, destroyMemberSession,
  verifyMemberCsrf, checkResidentZip, hashPassword, verifyPassword
} from '../lib/member-auth.mjs';
import { ORG_PRESETS, getPresetConfig } from '../lib/presets.mjs';

function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}

function nextCode(db, table, prefix) {
  const year = new Date().getFullYear();
  const count = db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get().c + 1;
  return `${prefix}-${year}-${String(count).padStart(4, '0')}`;
}

function requireStaff(req, res, db, minRole = 'department_lead', checkCsrf = true) {
  const session = getSessionFromRequest(req, db);
  if (!session) {
    sendJson(res, 401, { error: 'Staff authentication required.' });
    return null;
  }
  if (!hasMinRole(session.user, minRole)) {
    sendJson(res, 403, { error: `Requires role >= ${minRole}.` });
    return null;
  }
  if (checkCsrf && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !verifyCsrf(req, session)) {
    sendJson(res, 403, { error: 'Invalid or missing staff CSRF token.' });
    return null;
  }
  return session;
}

function requireMember(req, res, db, checkCsrf = true) {
  const session = getMemberSessionFromRequest(req, db);
  if (!session) {
    sendJson(res, 401, { error: 'Please sign in to your Resident / Member Account first.' });
    return null;
  }
  if (checkCsrf && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !verifyMemberCsrf(req, session)) {
    sendJson(res, 403, { error: 'Invalid or missing member CSRF token.' });
    return null;
  }
  return session;
}

function getMemberFullActivity(db, member) {
  const household = db.prepare('SELECT * FROM household_members WHERE member_id = ? ORDER BY id ASC').all(member.id);
  const registrations = db.prepare(`
    SELECT r.*, p.code AS program_code, p.title AS program_title, p.category, p.facility_name, p.schedule_text, p.start_date
    FROM registrations r
    JOIN programs p ON p.id = r.program_id
    WHERE r.member_id = ?
    ORDER BY r.created_at DESC
  `).all(member.id);

  const bookings = db.prepare(`
    SELECT b.*, f.name AS facility_name, f.address AS facility_address
    FROM facility_bookings b
    JOIN facilities f ON f.id = b.facility_id
    WHERE b.member_id = ?
    ORDER BY b.booking_date DESC, b.created_at DESC
  `).all(member.id);

  const emailLower = (member.email || '').toLowerCase();
  const serviceRequests = db.prepare('SELECT id, ticket_code, category, title, location_address, department, status, staff_notes, created_at FROM service_requests WHERE LOWER(reporter_email) = ? ORDER BY created_at DESC').all(emailLower);
  const formSubmissions = db.prepare('SELECT s.id, s.reference_code, f.title AS form_title, s.status, s.created_at FROM form_submissions s JOIN forms f ON f.id = s.form_id WHERE LOWER(s.submitter_email) = ? ORDER BY s.created_at DESC').all(emailLower);
  const foiaRequests = db.prepare('SELECT id, tracking_code, department, subject, due_date, status, response_notes, created_at FROM foia_requests WHERE LOWER(requester_email) = ? ORDER BY created_at DESC').all(emailLower);
  const subscription = db.prepare('SELECT id, channel, topics_json, created_at FROM subscribers WHERE LOWER(email) = ? ORDER BY id DESC LIMIT 1').get(emailLower);

  return {
    household,
    registrations,
    bookings,
    serviceRequests,
    formSubmissions,
    foiaRequests,
    subscribedTopics: subscription ? JSON.parse(subscription.topics_json || '[]') : []
  };
}

export async function handleCrmApi(req, res, urlObj, readJsonBody) {
  const db = getDb();
  const pathname = urlObj.pathname;
  const method = req.method;

  // ==================== UNIVERSAL ORG PRESETS ====================
  if (method === 'GET' && pathname === '/api/v1/presets') {
    const activeId = db.prepare("SELECT value FROM site_settings WHERE key = 'org_preset'").get()?.value || 'city';
    const customModRaw = db.prepare("SELECT value FROM site_settings WHERE key = 'enabled_modules_json'").get()?.value;
    let customModules = null;
    try { if (customModRaw) customModules = JSON.parse(customModRaw); } catch {}
    return sendJson(res, 200, {
      activePresetId: activeId,
      activePreset: getPresetConfig(activeId, customModules),
      presets: ORG_PRESETS
    });
  }

  // ==================== RESIDENT / MEMBER AUTH & PROFILE ====================
  if (method === 'POST' && pathname === '/api/v1/member/register') {
    const b = await readJsonBody(req);
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const fullName = String(b.full_name || '').trim();
    if (!email || !email.includes('@') || password.length < 8 || !fullName) {
      return sendJson(res, 400, { error: 'Valid email, full name, and password (at least 8 characters) are required.' });
    }
    const street = String(b.street_address || '').trim();
    const city = String(b.city || 'Civic Falls').trim();
    const postal = String(b.postal_code || '').trim();
    const unit = String(b.unit_or_lot || '').trim();
    const isRes = checkResidentZip(postal, city);
    const tier = isRes ? (unit ? 'Verified Homeowner / Resident' : 'Verified Resident') : 'Non-Resident Guest';

    const r = db.prepare(`
      INSERT INTO members (email, password_hash, full_name, phone, street_address, city, postal_code, unit_or_lot, is_verified_resident, membership_tier, dues_status, tags)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'self-registered')
    `).run(email, hashPassword(password), fullName, String(b.phone || '').trim(), street, city, postal, unit, isRes, tier, isRes ? 'current' : 'exempt');

    const memberId = Number(r.lastInsertRowid);
    const sess = createMemberSession(db, memberId);
    const member = db.prepare('SELECT id, email, full_name, phone, street_address, city, postal_code, unit_or_lot, is_verified_resident, membership_tier, dues_status, tags FROM members WHERE id = ?').get(memberId);
    member.is_verified_resident = Boolean(member.is_verified_resident);

    const secureAttr = String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https') ? '; Secure' : '';
    return sendJson(res, 201, { member, csrfToken: sess.csrfToken }, {
      'Set-Cookie': `ogw_member_session=${encodeURIComponent(sess.token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=259200${secureAttr}`
    });
  }

  if (method === 'POST' && pathname === '/api/v1/member/login') {
    const b = await readJsonBody(req);
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const member = db.prepare('SELECT * FROM members WHERE LOWER(email) = ?').get(email);
    if (!member || !verifyPassword(password, member.password_hash)) {
      return sendJson(res, 401, { error: 'Invalid email or password.' });
    }
    const sess = createMemberSession(db, member.id);
    const secureAttr = String(req.headers['x-forwarded-proto'] || '').toLowerCase().includes('https') ? '; Secure' : '';
    return sendJson(res, 200, {
      member: {
        id: member.id, email: member.email, full_name: member.full_name, phone: member.phone,
        street_address: member.street_address, city: member.city, postal_code: member.postal_code,
        unit_or_lot: member.unit_or_lot, is_verified_resident: Boolean(member.is_verified_resident),
        membership_tier: member.membership_tier, dues_status: member.dues_status, tags: member.tags
      },
      csrfToken: sess.csrfToken
    }, {
      'Set-Cookie': `ogw_member_session=${encodeURIComponent(sess.token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=259200${secureAttr}`
    });
  }

  if (method === 'POST' && pathname === '/api/v1/member/logout') {
    const sess = getMemberSessionFromRequest(req, db);
    if (sess) destroyMemberSession(db, sess.token);
    return sendJson(res, 200, { ok: true }, {
      'Set-Cookie': 'ogw_member_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'
    });
  }

  if (method === 'GET' && pathname === '/api/v1/member/me') {
    const sess = getMemberSessionFromRequest(req, db);
    if (!sess) return sendJson(res, 200, { authenticated: false, member: null });
    const household = db.prepare('SELECT * FROM household_members WHERE member_id = ? ORDER BY id ASC').all(sess.member.id);
    return sendJson(res, 200, { authenticated: true, member: sess.member, household, csrfToken: sess.csrfToken });
  }

  if (method === 'PUT' && pathname === '/api/v1/member/profile') {
    const sess = requireMember(req, res, db);
    if (!sess) return;
    const b = await readJsonBody(req);
    const fullName = String(b.full_name ?? sess.member.full_name).trim();
    const phone = String(b.phone ?? sess.member.phone).trim();
    const street = String(b.street_address ?? sess.member.street_address).trim();
    const city = String(b.city ?? sess.member.city).trim();
    const postal = String(b.postal_code ?? sess.member.postal_code).trim();
    const unit = String(b.unit_or_lot ?? sess.member.unit_or_lot).trim();
    const isRes = checkResidentZip(postal, city);
    const tier = isRes ? (unit ? 'Verified Homeowner / Resident' : 'Verified Resident') : 'Non-Resident Guest';
    db.prepare(`
      UPDATE members SET full_name = ?, phone = ?, street_address = ?, city = ?, postal_code = ?, unit_or_lot = ?, is_verified_resident = ?, membership_tier = ?
      WHERE id = ?
    `).run(fullName, phone, street, city, postal, unit, isRes, tier, sess.member.id);
    const updated = db.prepare('SELECT id, email, full_name, phone, street_address, city, postal_code, unit_or_lot, is_verified_resident, membership_tier, dues_status, tags FROM members WHERE id = ?').get(sess.member.id);
    updated.is_verified_resident = Boolean(updated.is_verified_resident);
    return sendJson(res, 200, { member: updated });
  }

  if (method === 'POST' && pathname === '/api/v1/member/household') {
    const sess = requireMember(req, res, db);
    if (!sess) return;
    const b = await readJsonBody(req);
    if (!b.full_name) return sendJson(res, 400, { error: 'Household member name is required.' });
    const r = db.prepare('INSERT INTO household_members (member_id, full_name, relationship, birth_year, notes) VALUES (?, ?, ?, ?, ?)')
      .run(sess.member.id, String(b.full_name).trim(), String(b.relationship || 'Child/Dependent'), b.birth_year ? Number(b.birth_year) : null, String(b.notes || '').trim());
    return sendJson(res, 201, { id: Number(r.lastInsertRowid) });
  }

  const hhDelMatch = pathname.match(/^\/api\/v1\/member\/household\/(\d+)$/);
  if (method === 'DELETE' && hhDelMatch) {
    const sess = requireMember(req, res, db);
    if (!sess) return;
    db.prepare('DELETE FROM household_members WHERE id = ? AND member_id = ?').run(Number(hhDelMatch[1]), sess.member.id);
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'GET' && pathname === '/api/v1/member/activity') {
    const sess = requireMember(req, res, db, false);
    if (!sess) return;
    const activity = getMemberFullActivity(db, sess.member);
    return sendJson(res, 200, { member: sess.member, ...activity });
  }

  // ==================== PROGRAMS, CLASSES & EVENTS CATALOG ====================
  if (method === 'GET' && pathname === '/api/v1/programs') {
    const cat = (urlObj.searchParams.get('category') || '').trim();
    const q = (urlObj.searchParams.get('q') || '').trim();
    const where = [];
    const params = [];
    if (cat) { where.push('p.category = ?'); params.push(cat); }
    if (q) {
      const like = `%${q}%`;
      where.push('(p.title LIKE ? OR p.description LIKE ? OR p.facility_name LIKE ? OR p.category LIKE ?)');
      params.push(like, like, like, like);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const programs = db.prepare(`
      SELECT p.*,
        (SELECT COUNT(*) FROM registrations r WHERE r.program_id = p.id AND r.status = 'confirmed') AS confirmed_count,
        (SELECT COUNT(*) FROM registrations r WHERE r.program_id = p.id AND r.status = 'waitlisted') AS waitlisted_count
      FROM programs p
      ${whereSql}
      ORDER BY p.start_date ASC, p.title ASC
    `).all(...params).map((p) => ({
      ...p,
      seats_remaining: Math.max(0, p.capacity - p.confirmed_count),
      is_full: p.confirmed_count >= p.capacity
    }));
    const categories = db.prepare('SELECT DISTINCT category FROM programs ORDER BY category ASC').all().map((r) => r.category);
    return sendJson(res, 200, { programs, categories });
  }

  if (method === 'POST' && pathname === '/api/v1/programs') {
    const session = requireStaff(req, res, db, 'department_lead');
    if (!session) return;
    const b = await readJsonBody(req);
    if (!b.title || !b.start_date) return sendJson(res, 400, { error: 'Program title and start date are required.' });
    const code = String(b.code || nextCode(db, 'programs', 'PRG')).trim();
    const r = db.prepare(`
      INSERT INTO programs (code, title, category, department, facility_name, instructor, schedule_text, start_date, end_date, age_group, capacity, resident_fee_cents, nonresident_fee_cents, description, members_only, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open')
    `).run(
      code, String(b.title).trim(), String(b.category || 'Community Events'),
      String(b.department || session.user.department), String(b.facility_name || ''),
      String(b.instructor || ''), String(b.schedule_text || b.start_date), String(b.start_date),
      String(b.end_date || b.start_date), String(b.age_group || 'All Ages'),
      Math.max(1, Number(b.capacity || 20)),
      Math.max(0, Math.round(Number(b.resident_fee_dollars || 0) * 100)),
      Math.max(0, Math.round(Number(b.nonresident_fee_dollars || b.resident_fee_dollars || 0) * 100)),
      String(b.description || ''), b.members_only ? 1 : 0
    );
    logAudit(db, session.user.full_name, session.user.role, 'CREATE_PROGRAM', 'program', code, b.title);
    return sendJson(res, 201, { id: Number(r.lastInsertRowid), code });
  }

  // Register a Member (or Household Dependent) for a Class / Program / Event
  const progRegMatch = pathname.match(/^\/api\/v1\/programs\/(\d+)\/register$/);
  if (method === 'POST' && progRegMatch) {
    const sess = requireMember(req, res, db);
    if (!sess) return;
    const progId = Number(progRegMatch[1]);
    const prog = db.prepare("SELECT * FROM programs WHERE id = ? AND status = 'open'").get(progId);
    if (!prog) return sendJson(res, 404, { error: 'Open program or event not found.' });
    const b = await readJsonBody(req);
    if (!b.waiver_accepted) return sendJson(res, 400, { error: 'You must accept the participation waiver to register.' });

    let participantName = sess.member.full_name;
    let householdId = null;
    if (b.household_member_id) {
      const hh = db.prepare('SELECT * FROM household_members WHERE id = ? AND member_id = ?').get(Number(b.household_member_id), sess.member.id);
      if (!hh) return sendJson(res, 400, { error: 'Invalid household member selected.' });
      participantName = hh.full_name;
      householdId = hh.id;
    }

    // Prevent duplicate active enrollment for same participant
    const dup = db.prepare("SELECT id FROM registrations WHERE program_id = ? AND member_id = ? AND participant_name = ? AND status != 'cancelled'").get(progId, sess.member.id, participantName);
    if (dup) return sendJson(res, 409, { error: `${participantName} is already registered or waitlisted for this program.` });

    const confirmedCount = db.prepare("SELECT COUNT(*) AS c FROM registrations WHERE program_id = ? AND status = 'confirmed'").get(progId).c;
    const regStatus = confirmedCount >= prog.capacity ? 'waitlisted' : 'confirmed';

    const isRes = sess.member.is_verified_resident;
    const feeCents = isRes ? prog.resident_fee_cents : prog.nonresident_fee_cents;
    const pricingTier = feeCents === 0 ? 'free' : (isRes ? 'resident' : 'nonresident');
    const payStatus = feeCents === 0 ? 'free' : (regStatus === 'waitlisted' ? 'pending' : 'paid');
    const confCode = nextCode(db, 'registrations', 'REG');

    const r = db.prepare(`
      INSERT INTO registrations (confirmation_code, program_id, member_id, household_member_id, participant_name, fee_cents, pricing_tier, payment_status, status, waiver_accepted, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(confCode, progId, sess.member.id, householdId, participantName, feeCents, pricingTier, payStatus, regStatus, String(b.notes || '').trim());

    return sendJson(res, 201, {
      id: Number(r.lastInsertRowid),
      confirmation_code: confCode,
      status: regStatus,
      participant_name: participantName,
      fee_cents: feeCents,
      pricing_tier: pricingTier,
      payment_status: payStatus
    });
  }

  // Cancel Registration & Auto-Promote Next Waitlisted Participant
  const regCancelMatch = pathname.match(/^\/api\/v1\/registrations\/(\d+)\/cancel$/);
  if (method === 'POST' && regCancelMatch) {
    const regId = Number(regCancelMatch[1]);
    const memberSess = getMemberSessionFromRequest(req, db);
    const staffSess = getSessionFromRequest(req, db);
    if (memberSess && !verifyMemberCsrf(req, memberSess) && (!staffSess || !verifyCsrf(req, staffSess))) {
      return sendJson(res, 403, { error: 'Invalid CSRF token.' });
    }
    if (!memberSess && !staffSess) return sendJson(res, 401, { error: 'Authentication required.' });

    const reg = db.prepare('SELECT * FROM registrations WHERE id = ?').get(regId);
    if (!reg) return sendJson(res, 404, { error: 'Registration not found.' });
    if (!staffSess && reg.member_id !== memberSess.member.id) {
      return sendJson(res, 403, { error: 'You may only cancel your own registrations.' });
    }

    const wasConfirmed = reg.status === 'confirmed';
    db.prepare("UPDATE registrations SET status = 'cancelled', payment_status = CASE WHEN payment_status = 'paid' THEN 'refunded' ELSE payment_status END WHERE id = ?").run(regId);

    let promoted = null;
    if (wasConfirmed) {
      const nextWait = db.prepare("SELECT * FROM registrations WHERE program_id = ? AND status = 'waitlisted' ORDER BY id ASC LIMIT 1").get(reg.program_id);
      if (nextWait) {
        db.prepare("UPDATE registrations SET status = 'confirmed', payment_status = CASE WHEN fee_cents = 0 THEN 'free' ELSE 'paid' END WHERE id = ?").run(nextWait.id);
        promoted = { id: nextWait.id, confirmation_code: nextWait.confirmation_code, participant_name: nextWait.participant_name };
      }
    }
    return sendJson(res, 200, { ok: true, promoted });
  }

  // Staff Program Roster & Check-in
  const rosterMatch = pathname.match(/^\/api\/v1\/programs\/(\d+)\/roster$/);
  if (method === 'GET' && rosterMatch) {
    const session = requireStaff(req, res, db, 'department_lead', false);
    if (!session) return;
    const progId = Number(rosterMatch[1]);
    const program = db.prepare('SELECT * FROM programs WHERE id = ?').get(progId);
    if (!program) return sendJson(res, 404, { error: 'Program not found.' });
    const roster = db.prepare(`
      SELECT r.*, m.full_name AS account_holder, m.email, m.phone, m.is_verified_resident
      FROM registrations r
      JOIN members m ON m.id = r.member_id
      WHERE r.program_id = ? AND r.status != 'cancelled'
      ORDER BY CASE r.status WHEN 'confirmed' THEN 1 ELSE 2 END, r.id ASC
    `).all(progId);
    return sendJson(res, 200, { program, roster });
  }

  const checkinMatch = pathname.match(/^\/api\/v1\/registrations\/(\d+)\/checkin$/);
  if (method === 'PATCH' && checkinMatch) {
    const session = requireStaff(req, res, db, 'department_lead');
    if (!session) return;
    const b = await readJsonBody(req);
    const checked = b.checked_in ? 1 : 0;
    db.prepare('UPDATE registrations SET checked_in = ? WHERE id = ?').run(checked, Number(checkinMatch[1]));
    return sendJson(res, 200, { ok: true, checked_in: Boolean(checked) });
  }

  // ==================== FACILITY & AMENITY BOOKINGS ====================
  const facBookMatch = pathname.match(/^\/api\/v1\/facilities\/(\d+)\/book$/);
  if (method === 'POST' && facBookMatch) {
    const sess = requireMember(req, res, db);
    if (!sess) return;
    const facId = Number(facBookMatch[1]);
    const fac = db.prepare('SELECT * FROM facilities WHERE id = ?').get(facId);
    if (!fac) return sendJson(res, 404, { error: 'Facility not found.' });
    const b = await readJsonBody(req);
    if (!b.booking_date || !b.event_purpose) return sendJson(res, 400, { error: 'Booking date and event purpose are required.' });
    const slot = String(b.time_slot || 'Afternoon (1:00 PM – 5:00 PM)');

    // Prevent double-booking exact same facility + date + slot
    const clash = db.prepare("SELECT booking_code FROM facility_bookings WHERE facility_id = ? AND booking_date = ? AND time_slot = ? AND status != 'cancelled'").get(facId, String(b.booking_date), slot);
    if (clash) return sendJson(res, 409, { error: `That facility and time slot is already reserved (${clash.booking_code}). Please choose another date or slot.` });

    const feeCents = sess.member.is_verified_resident ? 7500 : 15000;
    const code = nextCode(db, 'facility_bookings', 'BKG');
    const r = db.prepare(`
      INSERT INTO facility_bookings (booking_code, facility_id, member_id, booking_date, time_slot, event_purpose, guest_count, fee_cents, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(code, facId, sess.member.id, String(b.booking_date), slot, String(b.event_purpose).trim(), Math.max(1, Number(b.guest_count || 20)), feeCents);

    return sendJson(res, 201, { id: Number(r.lastInsertRowid), booking_code: code, fee_cents: feeCents, status: 'pending' });
  }

  if (method === 'GET' && pathname === '/api/v1/bookings') {
    const staffSess = getSessionFromRequest(req, db);
    if (!staffSess) return sendJson(res, 401, { error: 'Staff authentication required.' });
    const bookings = db.prepare(`
      SELECT b.*, f.name AS facility_name, m.full_name AS member_name, m.email AS member_email, m.is_verified_resident
      FROM facility_bookings b
      JOIN facilities f ON f.id = b.facility_id
      JOIN members m ON m.id = b.member_id
      ORDER BY b.booking_date DESC, b.created_at DESC
    `).all();
    return sendJson(res, 200, { bookings });
  }

  const bkgPatchMatch = pathname.match(/^\/api\/v1\/bookings\/(\d+)$/);
  if (method === 'PATCH' && bkgPatchMatch) {
    const session = requireStaff(req, res, db, 'department_lead');
    if (!session) return;
    const b = await readJsonBody(req);
    const status = ['pending', 'confirmed', 'cancelled'].includes(b.status) ? b.status : 'confirmed';
    db.prepare('UPDATE facility_bookings SET status = ?, staff_notes = ? WHERE id = ?')
      .run(status, String(b.staff_notes || ''), Number(bkgPatchMatch[1]));
    logAudit(db, session.user.full_name, session.user.role, 'UPDATE_BOOKING', 'facility_booking', bkgPatchMatch[1], `status=${status}`);
    return sendJson(res, 200, { ok: true, status });
  }

  // ==================== STAFF CRM 360° DIRECTORY & TARGETED SEGMENT BROADCASTS ====================
  if (method === 'GET' && pathname === '/api/v1/crm/members') {
    const session = requireStaff(req, res, db, 'department_lead', false);
    if (!session) return;
    const q = (urlObj.searchParams.get('q') || '').trim();
    const like = `%${q}%`;
    const members = q
      ? db.prepare(`
          SELECT m.id, m.email, m.full_name, m.phone, m.street_address, m.city, m.postal_code, m.unit_or_lot,
                 m.is_verified_resident, m.membership_tier, m.dues_status, m.tags, m.created_at,
                 (SELECT COUNT(*) FROM household_members h WHERE h.member_id = m.id) AS household_count,
                 (SELECT COUNT(*) FROM registrations r WHERE r.member_id = m.id AND r.status != 'cancelled') AS registration_count,
                 (SELECT COUNT(*) FROM facility_bookings b WHERE b.member_id = m.id AND b.status != 'cancelled') AS booking_count
          FROM members m
          WHERE m.full_name LIKE ? OR m.email LIKE ? OR m.street_address LIKE ? OR m.tags LIKE ?
          ORDER BY m.created_at DESC
        `).all(like, like, like, like)
      : db.prepare(`
          SELECT m.id, m.email, m.full_name, m.phone, m.street_address, m.city, m.postal_code, m.unit_or_lot,
                 m.is_verified_resident, m.membership_tier, m.dues_status, m.tags, m.created_at,
                 (SELECT COUNT(*) FROM household_members h WHERE h.member_id = m.id) AS household_count,
                 (SELECT COUNT(*) FROM registrations r WHERE r.member_id = m.id AND r.status != 'cancelled') AS registration_count,
                 (SELECT COUNT(*) FROM facility_bookings b WHERE b.member_id = m.id AND b.status != 'cancelled') AS booking_count
          FROM members m
          ORDER BY m.created_at DESC
        `).all();
    return sendJson(res, 200, { members });
  }

  const crmMemberMatch = pathname.match(/^\/api\/v1\/crm\/members\/(\d+)$/);
  if (method === 'GET' && crmMemberMatch) {
    const session = requireStaff(req, res, db, 'department_lead', false);
    if (!session) return;
    const member = db.prepare('SELECT id, email, full_name, phone, street_address, city, postal_code, unit_or_lot, is_verified_resident, membership_tier, dues_status, tags, notes, created_at FROM members WHERE id = ?').get(Number(crmMemberMatch[1]));
    if (!member) return sendJson(res, 404, { error: 'CRM contact not found.' });
    member.is_verified_resident = Boolean(member.is_verified_resident);
    const activity = getMemberFullActivity(db, member);
    return sendJson(res, 200, { member, ...activity });
  }

  if (method === 'PATCH' && crmMemberMatch) {
    const session = requireStaff(req, res, db, 'department_lead');
    if (!session) return;
    const id = Number(crmMemberMatch[1]);
    const existing = db.prepare('SELECT * FROM members WHERE id = ?').get(id);
    if (!existing) return sendJson(res, 404, { error: 'CRM contact not found.' });
    const b = await readJsonBody(req);
    const dues = ['current', 'due', 'exempt'].includes(b.dues_status) ? b.dues_status : existing.dues_status;
    db.prepare('UPDATE members SET is_verified_resident = ?, membership_tier = ?, dues_status = ?, tags = ?, notes = ? WHERE id = ?')
      .run(
        b.is_verified_resident !== undefined ? (b.is_verified_resident ? 1 : 0) : existing.is_verified_resident,
        b.membership_tier ?? existing.membership_tier,
        dues,
        b.tags ?? existing.tags,
        b.notes ?? existing.notes,
        id
      );
    logAudit(db, session.user.full_name, session.user.role, 'UPDATE_CRM_MEMBER', 'member', id, `tier=${b.membership_tier ?? existing.membership_tier}`);
    return sendJson(res, 200, { ok: true });
  }

  if (method === 'POST' && pathname === '/api/v1/crm/segment-broadcast') {
    const session = requireStaff(req, res, db, 'editor');
    if (!session) return;
    const b = await readJsonBody(req);
    const segment = String(b.segment || 'all_members');
    if (!b.subject || !b.body) return sendJson(res, 400, { error: 'Subject and message body are required.' });

    let recipients = [];
    let segmentLabel = segment;
    if (segment === 'all_members') {
      recipients = db.prepare('SELECT id, full_name, email, phone FROM members').all();
      segmentLabel = 'crm:all-members';
    } else if (segment === 'verified_residents') {
      recipients = db.prepare('SELECT id, full_name, email, phone FROM members WHERE is_verified_resident = 1').all();
      segmentLabel = 'crm:verified-residents';
    } else if (segment === 'dues_due') {
      recipients = db.prepare("SELECT id, full_name, email, phone FROM members WHERE dues_status = 'due'").all();
      segmentLabel = 'crm:dues-reminder';
    } else if (segment.startsWith('program:')) {
      const pid = Number(segment.slice(8));
      const prog = db.prepare('SELECT code, title FROM programs WHERE id = ?').get(pid);
      recipients = db.prepare(`
        SELECT DISTINCT m.id, m.full_name, m.email, m.phone
        FROM registrations r JOIN members m ON m.id = r.member_id
        WHERE r.program_id = ? AND r.status != 'cancelled'
      `).all(pid);
      segmentLabel = `crm:program:${prog ? prog.code : pid}`;
    } else if (segment.startsWith('tag:')) {
      const tag = segment.slice(4).trim();
      recipients = db.prepare('SELECT id, full_name, email, phone FROM members WHERE tags LIKE ?').all(`%${tag}%`);
      segmentLabel = `crm:tag:${tag}`;
    }

    const channel = ['email', 'sms', 'both'].includes(b.channel) ? b.channel : 'both';
    const r = db.prepare(`
      INSERT INTO broadcasts (topic_slug, subject, body, channel, recipient_count, delivery_provider, status, sent_by)
      VALUES (?, ?, ?, ?, ?, 'crm-segment-dispatcher (SMTP/Twilio/PubSub ready)', 'sent', ?)
    `).run(segmentLabel, String(b.subject).trim(), String(b.body).trim(), channel, recipients.length, session.user.full_name);

    logAudit(db, session.user.full_name, session.user.role, 'CRM_SEGMENT_BROADCAST', 'broadcast', r.lastInsertRowid, `${segmentLabel} -> ${recipients.length} households`);
    return sendJson(res, 201, {
      id: Number(r.lastInsertRowid),
      segment: segmentLabel,
      recipient_count: recipients.length,
      sample_recipients: recipients.slice(0, 5).map((x) => `${x.full_name} <${x.email}>`)
    });
  }

  return false;
}
