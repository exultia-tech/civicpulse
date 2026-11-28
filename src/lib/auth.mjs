import crypto from 'node:crypto';
import { getDb } from '../db/schema.mjs';

const SESSION_TTL_HOURS = 24;

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, original] = stored.split(':');
  const candidate = crypto.pbkdf2Sync(password, salt, 100000, 64, 'sha512').toString('hex');
  const a = Buffer.from(original, 'hex');
  const b = Buffer.from(candidate, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function parseCookies(cookieHeader = '') {
  const out = Object.create(null);
  for (const part of String(cookieHeader || '').split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const rawVal = part.slice(idx + 1).trim();
    let v = rawVal;
    try { v = decodeURIComponent(rawVal); } catch {}
    if (k && k !== '__proto__' && k !== 'constructor' && k !== 'prototype') out[k] = v;
  }
  return out;
}

export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, csrf_token, expires_at) VALUES (?, ?, ?, ?)')
    .run(token, userId, csrfToken, expiresAt);
  return { token, csrfToken, expiresAt };
}

export function getSessionFromRequest(req, db = getDb()) {
  const cookies = parseCookies(req.headers.cookie || '');
  const token = cookies.ogw_session;
  if (!token) return null;
  const row = db.prepare(`
    SELECT s.token, s.csrf_token, s.expires_at, u.id AS user_id, u.username, u.email, u.full_name, u.role, u.department, u.active
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token);
  if (!row || !row.active) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return {
    token: row.token,
    csrfToken: row.csrf_token,
    user: {
      id: row.user_id,
      username: row.username,
      email: row.email,
      full_name: row.full_name,
      role: row.role,
      department: row.department
    }
  };
}

export function destroySession(db, token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

const ROLE_WEIGHT = {
  viewer: 1,
  department_lead: 2,
  clerk: 3,
  editor: 4,
  admin: 5
};

export function hasRole(user, allowedRoles = []) {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return allowedRoles.includes(user.role);
}

export function hasMinRole(user, minRole) {
  if (!user) return false;
  return (ROLE_WEIGHT[user.role] || 0) >= (ROLE_WEIGHT[minRole] || 99);
}

export function logAudit(db, actor, role, action, entityType, entityId = '', details = '') {
  db.prepare(
    'INSERT INTO audit_log (actor, role, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(actor || 'anonymous', role || 'public', action, entityType, String(entityId), String(details));
}

export function verifyCsrf(req, session) {
  if (!session) return false;
  const headerToken = req.headers['x-csrf-token'];
  if (!headerToken || typeof headerToken !== 'string') return false;
  const a = Buffer.from(headerToken);
  const b = Buffer.from(session.csrfToken);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
