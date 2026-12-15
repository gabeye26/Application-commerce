import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import jwt from 'jsonwebtoken';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

export const SESSION_COOKIE = 'kandrevo_session';
const SESSION_TTL_SECONDS = 7 * 24 * 3600;

let cachedSecret = process.env.JWT_SECRET || '';

function sessionSecret() {
  if (cachedSecret) return cachedSecret;
  // Secret aleatoire persiste localement si JWT_SECRET n'est pas fourni.
  const dataDir = process.env.DATABASE_DIR || path.join(ROOT, 'data');
  const secretFile = path.join(dataDir, '.jwt-secret');
  try {
    if (fs.existsSync(secretFile)) {
      cachedSecret = fs.readFileSync(secretFile, 'utf8').trim();
    }
    if (!cachedSecret) {
      cachedSecret = crypto.randomBytes(48).toString('hex');
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(secretFile, cachedSecret, { mode: 0o600 });
    }
  } catch {
    cachedSecret = crypto.randomBytes(48).toString('hex');
  }
  return cachedSecret;
}

function baseCookieOptions(req) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: Boolean(secure),
    path: '/',
  };
}

export function createSession(req, res, user) {
  const token = jwt.sign({ sub: String(user.id), role: user.role }, sessionSecret(), {
    expiresIn: SESSION_TTL_SECONDS,
  });
  res.cookie(SESSION_COOKIE, token, { ...baseCookieOptions(req), maxAge: SESSION_TTL_SECONDS * 1000 });
  return token;
}

export function clearSession(req, res) {
  res.clearCookie(SESSION_COOKIE, { ...baseCookieOptions(req), maxAge: 0 });
}

export function readSessionUser(req, db) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, sessionSecret());
    const id = Number(payload.sub);
    if (!Number.isInteger(id) || id <= 0) return null;
    const user = db
      .prepare('SELECT id, name, email, role, phone, is_active, created_at FROM users WHERE id = ?')
      .get(id);
    if (!user || !user.is_active) return null;
    return user;
  } catch {
    return null;
  }
}

export function attachUser(db) {
  return (req, _res, next) => {
    req.user = readSessionUser(req, db);
    next();
  };
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'Accès refusé.' });
      return;
    }
    next();
  };
}

export function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    phone: user.phone || '',
    createdAt: user.created_at,
  };
}
