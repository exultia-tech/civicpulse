import crypto from 'node:crypto';
import { getDb } from '../db/schema.mjs';
import { parseCookies, verifyPassword, hashPassword } from './auth.mjs';

const MEMBER_SESSION_TTL_HOURS = 72;

export function createMemberSession(db, memberId) {
  const token = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + MEMBER_SESSION_TTL_HOURS * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO member_sessions (token, member_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, memberId, csrfToken, expiresAt);
  return { token, csrfToken, expiresAt };
}

export function getMemberSessionFromRequest(req, db = getDb()) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies.ogw_member_session;
  if (!token) return null;
  const row = db.prepare(`
    SELECT s.token, s.csrf_token, s.expires_at,
           m.id AS member_id, m.email, m.full_name, m.phone, m.street_address, m.city,
           m.postal_code, m.unit_or_lot, m.is_verified_resident, m.membership_tier, m.dues_status, m.tags
    FROM member_sessions s
    JOIN members m ON m.id = s.member_id
    WHERE s.token = ?
  `).get(token);
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM member_sessions WHERE token = ?').run(token);
    return null;
  }
  return {
    token: row.token,
    csrfToken: row.csrf_token,
    member: {
      id: row.member_id,
      email: row.email,
      full_name: row.full_name,
      phone: row.phone,
      street_address: row.street_address,
      city: row.city,
      postal_code: row.postal_code,
      unit_or_lot: row.unit_or_lot,
      is_verified_resident: Boolean(row.is_verified_resident),
      membership_tier: row.membership_tier,
      dues_status: row.dues_status,
      tags: row.tags
    }
  };
}

export function destroyMemberSession(db, token) {
  if (token) db.prepare('DELETE FROM member_sessions WHERE token = ?').run(token);
}

export function verifyMemberCsrf(req, session) {
  if (!session) return false;
  const headerToken = req.headers['x-csrf-token'];
  if (!headerToken || typeof headerToken !== 'string') return false;
  const a = Buffer.from(headerToken);
  const b = Buffer.from(session.csrfToken);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function checkResidentZip(postalCode = '', city = '') {
  const z = String(postalCode || '').trim().slice(0, 5);
  const c = String(city || '').trim().toLowerCase();
  const configuredZips = String(process.env.RESIDENT_ZIPS || '54321,54322').split(',').map((s) => s.trim()).filter(Boolean);
  const configuredCity = String(process.env.RESIDENT_CITY || 'civic falls').trim().toLowerCase();
  if (configuredZips.includes(z) || (configuredCity && c === configuredCity)) return 1;
  return 0;
}

export { verifyPassword, hashPassword };
