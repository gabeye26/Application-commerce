import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import { initDb, deriveOrderStatus, hashPassword, verifyPassword } from './db.js';
import {
  attachUser,
  clearSession,
  createSession,
  publicUser,
  requireAuth,
  requireRole,
} from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const ORDER_STATUSES = ['en_attente', 'confirmee', 'expediee', 'livree', 'annulee'];
const LISTING_TYPES = ['produit', 'service'];
const MAX_PRICE = 100_000_000;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
const bad = (message) => new HttpError(400, message);

function str(value, { field, min = 0, max = 500, required = true }) {
  const out = typeof value === 'string' ? value.trim() : '';
  if (!out && required) throw bad(`Le champ « ${field} » est requis.`);
  if (out.length < min) throw bad(`Le champ « ${field} » doit contenir au moins ${min} caractères.`);
  if (out.length > max) throw bad(`Le champ « ${field} » est trop long (${max} caractères max).`);
  return out;
}

function int(value, { field, min = 0, max = 1_000_000_000, fallback } = {}) {
  if ((value === undefined || value === null || value === '') && fallback !== undefined) return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw bad(`Le champ « ${field} » doit être un nombre entier entre ${min} et ${max}.`);
  }
  return n;
}

function normalizeEmail(value) {
  const email = str(value, { field: 'E-mail', max: 200 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw bad('Adresse e-mail invalide.');
  return email;
}

function validatePassword(value) {
  const password = typeof value === 'string' ? value : '';
  if (password.length < 8) throw bad('Le mot de passe doit contenir au moins 8 caractères.');
  if (password.length > 200) throw bad('Mot de passe trop long.');
  return password;
}

/* Petite limitation de debit en memoire pour les routes sensibles. */
function createLimiter({ windowMs = 10 * 60 * 1000, max = 30 } = {}) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    const entry = hits.get(key);
    if (!entry || entry.resetAt < now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    entry.count += 1;
    if (entry.count > max) throw new HttpError(429, 'Trop de tentatives. Réessayez dans quelques minutes.');
  };
}

export function createApp({ db } = {}) {
  const database = db || initDb().db;
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '200kb' }));
  app.use(cookieParser());
  app.use(attachUser(database));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  const authLimiter = createLimiter({ max: 25 });
  const api = express.Router();

  /* ------------------------------- Sante ------------------------------- */
  api.get('/health', (_req, res) => {
    res.json({ status: 'ok', app: 'KANDREVO', database: database.driver || 'sqlite' });
  });

  /* ------------------------------ Comptes ------------------------------ */
  api.post('/auth/register', (req, res) => {
    authLimiter(`register:${req.ip}`);
    const name = str(req.body?.name, { field: 'Nom complet', min: 2, max: 80 });
    const email = normalizeEmail(req.body?.email);
    const password = validatePassword(req.body?.password);
    const phone = str(req.body?.phone, { field: 'Téléphone', max: 40, required: false });
    const role = req.body?.role === 'vendeur' ? 'vendeur' : 'client';

    if (database.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) {
      throw new HttpError(409, 'Un compte existe déjà avec cette adresse e-mail.');
    }
    const shopName =
      role === 'vendeur'
        ? str(req.body?.shopName, { field: 'Nom de la boutique', min: 2, max: 80 })
        : '';

    const createAccount = database.transaction(() => {
      const info = database
        .prepare('INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, ?, ?)')
        .run(name, email, hashPassword(password), role, phone);
      const userId = Number(info.lastInsertRowid);
      if (role === 'vendeur') {
        database
          .prepare('INSERT INTO shops (owner_id, name, description, city, phone) VALUES (?, ?, ?, ?, ?)')
          .run(userId, shopName, '', '', phone);
      }
      return userId;
    });

    const userId = createAccount();
    const user = database.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    createSession(req, res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  api.post('/auth/login', (req, res) => {
    authLimiter(`login:${req.ip}`);
    const email = normalizeEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const user = database.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw new HttpError(401, 'E-mail ou mot de passe incorrect.');
    }
    if (!user.is_active) throw new HttpError(403, 'Ce compte a été désactivé.');
    createSession(req, res, user);
    res.json({ user: publicUser(user) });
  });

  api.post('/auth/logout', (req, res) => {
    clearSession(req, res);
    res.json({ ok: true });
  });

  api.get('/auth/me', (req, res) => {
    if (!req.user) {
      res.json({ user: null });
      return;
    }
    let shop = null;
    if (req.user.role === 'vendeur') {
      shop = database.prepare('SELECT id, name, description, city, phone FROM shops WHERE owner_id = ?').get(req.user.id) || null;
    }
    res.json({ user: publicUser(req.user), shop });
  });

  api.patch('/me', requireAuth, (req, res) => {
    const name = str(req.body?.name ?? req.user.name, { field: 'Nom complet', min: 2, max: 80 });
    const phone = str(req.body?.phone ?? req.user.phone ?? '', { field: 'Téléphone', max: 40, required: false });
    database.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(name, phone, req.user.id);
    if (typeof req.body?.password === 'string' && req.body.password.length > 0) {
      const current = typeof req.body.currentPassword === 'string' ? req.body.currentPassword : '';
      const full = database.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
      if (!verifyPassword(current, full.password_hash)) {
        throw bad('Mot de passe actuel incorrect.');
      }
      const next = validatePassword(req.body.password);
      database.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(next), req.user.id);
    }
    const fresh = database.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
    res.json({ user: publicUser(fresh) });
  });

  /* ------------------------------ Catalogue ---------------------------- */
  const listingColumns = `
    l.id, l.type, l.title, l.description, l.price, l.category, l.stock, l.is_active, l.created_at,
    s.id AS shop_id, s.name AS shop_name, s.city AS shop_city
  `;

  api.get('/catalog', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const type = LISTING_TYPES.includes(req.query.type) ? req.query.type : null;
    const category = typeof req.query.category === 'string' ? req.query.category.trim().slice(0, 60) : '';
    const shopId = Number(req.query.shop) || 0;

    const where = ['l.is_active = 1', 's.is_active = 1'];
    const params = [];
    if (q) {
      where.push('(l.title LIKE ? OR l.description LIKE ? OR l.category LIKE ? OR s.name LIKE ?)');
      const like = `%${q.replace(/[%_]/g, (m) => `\\${m}`)}%`;
      params.push(like, like, like, like);
    }
    if (type) {
      where.push('l.type = ?');
      params.push(type);
    }
    if (category) {
      where.push('l.category = ?');
      params.push(category);
    }
    if (shopId) {
      where.push('s.id = ?');
      params.push(shopId);
    }

    const rows = database
      .prepare(
        `SELECT ${listingColumns} FROM listings l JOIN shops s ON s.id = l.shop_id
         WHERE ${where.join(' AND ')} ORDER BY l.created_at DESC, l.id DESC LIMIT 200`,
      )
      .all(...params);
    res.json({ items: rows, count: rows.length });
  });

  api.get('/catalog/:id', (req, res) => {
    const id = int(req.params.id, { field: 'Identifiant', min: 1 });
    const row = database
      .prepare(
        `SELECT ${listingColumns} FROM listings l JOIN shops s ON s.id = l.shop_id
         WHERE l.id = ? AND l.is_active = 1 AND s.is_active = 1`,
      )
      .get(id);
    if (!row) throw new HttpError(404, 'Annonce introuvable.');
    res.json({ item: row });
  });

  api.get('/categories', (_req, res) => {
    const rows = database
      .prepare(
        `SELECT l.category, l.type, COUNT(*) AS count
         FROM listings l JOIN shops s ON s.id = l.shop_id
         WHERE l.is_active = 1 AND s.is_active = 1
         GROUP BY l.category, l.type ORDER BY count DESC`,
      )
      .all();
    res.json({ categories: rows });
  });

  api.get('/shops', (_req, res) => {
    const rows = database
      .prepare(
        `SELECT s.id, s.name, s.description, s.city, COUNT(l.id) AS listings
         FROM shops s LEFT JOIN listings l ON l.shop_id = s.id AND l.is_active = 1
         WHERE s.is_active = 1 GROUP BY s.id ORDER BY s.id`,
      )
      .all();
    res.json({ shops: rows });
  });

  /* --------------------------- Commandes client ------------------------ */
  api.post('/orders', requireAuth, (req, res) => {
    const rawItems = Array.isArray(req.body?.items) ? req.body.items : [];
    if (rawItems.length === 0) throw bad('Votre panier est vide.');
    if (rawItems.length > 40) throw bad('Trop d’articles dans la commande.');

    const wanted = new Map();
    for (const line of rawItems) {
      const listingId = int(line?.listingId, { field: 'Article', min: 1 });
      const quantity = int(line?.quantity, { field: 'Quantité', min: 1, max: 99 });
      wanted.set(listingId, (wanted.get(listingId) || 0) + quantity);
    }

    const customerName = str(req.body?.customerName ?? req.user.name, { field: 'Nom', min: 2, max: 80 });
    const customerPhone = str(req.body?.customerPhone, { field: 'Téléphone', min: 5, max: 40 });
    const address = str(req.body?.address, { field: 'Adresse de livraison', min: 4, max: 200 });
    const city = str(req.body?.city, { field: 'Ville', max: 80 });
    const note = str(req.body?.note, { field: 'Note', max: 300, required: false });

    const placeOrder = database.transaction(() => {
      const lines = [];
      for (const [listingId, quantity] of wanted) {
        const listing = database
          .prepare(
            `SELECT l.id, l.title, l.type, l.price, l.stock, l.shop_id, l.is_active, s.is_active AS shop_active
             FROM listings l JOIN shops s ON s.id = l.shop_id WHERE l.id = ?`,
          )
          .get(listingId);
        if (!listing || !listing.is_active || !listing.shop_active) {
          throw bad('Un article de votre panier n’est plus disponible.');
        }
        if (listing.stock < quantity) {
          throw new HttpError(409, `Stock insuffisant pour « ${listing.title} » (${listing.stock} disponible).`);
        }
        lines.push({ ...listing, quantity });
      }

      const total = lines.reduce((sum, l) => sum + l.price * l.quantity, 0);
      const orderInfo = database
        .prepare(
          `INSERT INTO orders (user_id, customer_name, customer_phone, address, city, note, total)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(req.user.id, customerName, customerPhone, address, city, note, total);
      const orderId = Number(orderInfo.lastInsertRowid);

      const insertItem = database.prepare(
        `INSERT INTO order_items (order_id, listing_id, shop_id, title, type, unit_price, quantity, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'en_attente')`,
      );
      const decStock = database.prepare('UPDATE listings SET stock = stock - ? WHERE id = ?');
      for (const line of lines) {
        insertItem.run(orderId, line.id, line.shop_id, line.title, line.type, line.price, line.quantity);
        decStock.run(line.quantity, line.id);
      }
      return orderId;
    });

    const orderId = placeOrder();
    res.status(201).json({ order: loadOrder(database, orderId) });
  });

  api.get('/orders', requireAuth, (req, res) => {
    const orders = database
      .prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 100')
      .all(req.user.id);
    res.json({ orders: orders.map((o) => withItems(database, o)) });
  });

  api.get('/orders/:id', requireAuth, (req, res) => {
    const id = int(req.params.id, { field: 'Identifiant', min: 1 });
    const order = database.prepare('SELECT * FROM orders WHERE id = ?').get(id);
    if (!order) throw new HttpError(404, 'Commande introuvable.');
    const shop = req.user.role === 'vendeur'
      ? database.prepare('SELECT id FROM shops WHERE owner_id = ?').get(req.user.id)
      : null;
    const ownsAsSeller =
      shop && database.prepare('SELECT 1 FROM order_items WHERE order_id = ? AND shop_id = ?').get(id, shop.id);
    if (order.user_id !== req.user.id && req.user.role !== 'super_admin' && !ownsAsSeller) {
      throw new HttpError(403, 'Accès refusé.');
    }
    res.json({ order: withItems(database, order, ownsAsSeller && order.user_id !== req.user.id ? shop.id : null) });
  });

  /* ------------------------------ Vendeur ------------------------------ */
  const sellerOnly = [requireAuth, requireRole('vendeur')];

  function sellerShop(userId) {
    const shop = database.prepare('SELECT * FROM shops WHERE owner_id = ?').get(userId);
    if (!shop) throw new HttpError(404, 'Aucune boutique associée à ce compte vendeur.');
    return shop;
  }

  api.get('/seller/overview', ...sellerOnly, (req, res) => {
    const shop = sellerShop(req.user.id);
    const stats = database
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM listings WHERE shop_id = ?) AS listings,
           (SELECT COUNT(*) FROM listings WHERE shop_id = ? AND is_active = 1) AS active_listings,
           (SELECT COUNT(*) FROM order_items WHERE shop_id = ?) AS items_sold,
           (SELECT COALESCE(SUM(unit_price * quantity), 0) FROM order_items
              WHERE shop_id = ? AND status != 'annulee') AS revenue,
           (SELECT COUNT(*) FROM order_items WHERE shop_id = ? AND status = 'en_attente') AS pending`,
      )
      .get(shop.id, shop.id, shop.id, shop.id, shop.id);

    const recentItems = database
      .prepare(
        `SELECT oi.id, oi.order_id, oi.title, oi.quantity, oi.unit_price, oi.status, oi.type,
                o.created_at, o.customer_name, o.city
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
         WHERE oi.shop_id = ? ORDER BY oi.id DESC LIMIT 40`,
      )
      .all(shop.id);

    res.json({ shop, stats, items: recentItems });
  });

  api.put('/seller/shop', ...sellerOnly, (req, res) => {
    const shop = sellerShop(req.user.id);
    const name = str(req.body?.name ?? shop.name, { field: 'Nom de la boutique', min: 2, max: 80 });
    const description = str(req.body?.description ?? shop.description, { field: 'Description', max: 600, required: false });
    const city = str(req.body?.city ?? shop.city, { field: 'Ville', max: 80, required: false });
    const phone = str(req.body?.phone ?? shop.phone, { field: 'Téléphone', max: 40, required: false });
    database.prepare('UPDATE shops SET name = ?, description = ?, city = ?, phone = ? WHERE id = ?')
      .run(name, description, city, phone, shop.id);
    res.json({ shop: database.prepare('SELECT * FROM shops WHERE id = ?').get(shop.id) });
  });

  api.get('/seller/listings', ...sellerOnly, (req, res) => {
    const shop = sellerShop(req.user.id);
    const listings = database
      .prepare('SELECT * FROM listings WHERE shop_id = ? ORDER BY id DESC LIMIT 200')
      .all(shop.id);
    res.json({ listings });
  });

  api.post('/seller/listings', ...sellerOnly, (req, res) => {
    const shop = sellerShop(req.user.id);
    const payload = readListingPayload(req.body);
    const info = database
      .prepare(
        `INSERT INTO listings (shop_id, type, title, description, price, category, stock, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      )
      .run(shop.id, payload.type, payload.title, payload.description, payload.price, payload.category, payload.stock);
    const created = database.prepare('SELECT * FROM listings WHERE id = ?').get(Number(info.lastInsertRowid));
    res.status(201).json({ listing: created });
  });

  api.put('/seller/listings/:id', ...sellerOnly, (req, res) => {
    const shop = sellerShop(req.user.id);
    const id = int(req.params.id, { field: 'Identifiant', min: 1 });
    const existing = database.prepare('SELECT * FROM listings WHERE id = ? AND shop_id = ?').get(id, shop.id);
    if (!existing) throw new HttpError(404, 'Annonce introuvable dans votre boutique.');
    const payload = readListingPayload({ ...existing, ...req.body });
    const isActive = req.body?.is_active === undefined ? existing.is_active : req.body.is_active ? 1 : 0;
    database
      .prepare(
        `UPDATE listings SET type = ?, title = ?, description = ?, price = ?, category = ?, stock = ?, is_active = ?
         WHERE id = ? AND shop_id = ?`,
      )
      .run(payload.type, payload.title, payload.description, payload.price, payload.category, payload.stock, isActive, id, shop.id);
    res.json({ listing: database.prepare('SELECT * FROM listings WHERE id = ?').get(id) });
  });

  api.delete('/seller/listings/:id', ...sellerOnly, (req, res) => {
    const shop = sellerShop(req.user.id);
    const id = int(req.params.id, { field: 'Identifiant', min: 1 });
    const existing = database.prepare('SELECT id FROM listings WHERE id = ? AND shop_id = ?').get(id, shop.id);
    if (!existing) throw new HttpError(404, 'Annonce introuvable dans votre boutique.');
    database.prepare('UPDATE listings SET is_active = 0 WHERE id = ?').run(id);
    res.json({ ok: true });
  });

  api.patch('/seller/order-items/:id', ...sellerOnly, (req, res) => {
    const shop = sellerShop(req.user.id);
    const id = int(req.params.id, { field: 'Identifiant', min: 1 });
    const status = req.body?.status;
    if (!ORDER_STATUSES.includes(status)) throw bad('Statut de commande invalide.');
    const item = database.prepare('SELECT * FROM order_items WHERE id = ? AND shop_id = ?').get(id, shop.id);
    if (!item) throw new HttpError(404, 'Ligne de commande introuvable.');
    if (item.status === 'annulee' && status !== 'annulee') {
      throw bad('Une ligne annulée ne peut pas être réactivée.');
    }
    database.prepare('UPDATE order_items SET status = ? WHERE id = ?').run(status, id);
    res.json({ item: database.prepare('SELECT * FROM order_items WHERE id = ?').get(id) });
  });

  /* ---------------------------- Super admin ---------------------------- */
  const adminOnly = [requireAuth, requireRole('super_admin')];

  api.get('/admin/stats', ...adminOnly, (_req, res) => {
    const counts = database
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM users) AS users,
          (SELECT COUNT(*) FROM users WHERE role = 'client') AS clients,
          (SELECT COUNT(*) FROM users WHERE role = 'vendeur') AS vendeurs,
          (SELECT COUNT(*) FROM users WHERE is_active = 0) AS inactive_users,
          (SELECT COUNT(*) FROM shops) AS shops,
          (SELECT COUNT(*) FROM listings) AS listings,
          (SELECT COUNT(*) FROM listings WHERE is_active = 1) AS active_listings,
          (SELECT COUNT(*) FROM orders) AS orders,
          (SELECT COALESCE(SUM(total), 0) FROM orders) AS volume,
          (SELECT COUNT(*) FROM order_items WHERE status = 'en_attente') AS pending_items`,
      )
      .get();

    const byStatus = database
      .prepare("SELECT status, COUNT(*) AS count, COALESCE(SUM(unit_price * quantity), 0) AS volume FROM order_items GROUP BY status")
      .all();

    const topShops = database
      .prepare(
        `SELECT s.id, s.name, s.city, COUNT(oi.id) AS sold,
                COALESCE(SUM(CASE WHEN oi.status != 'annulee' THEN oi.unit_price * oi.quantity ELSE 0 END), 0) AS revenue
         FROM shops s LEFT JOIN order_items oi ON oi.shop_id = s.id
         GROUP BY s.id ORDER BY revenue DESC LIMIT 6`,
      )
      .all();

    const recentOrders = database
      .prepare(
        `SELECT o.id, o.customer_name, o.total, o.city, o.created_at,
                (SELECT GROUP_CONCAT(DISTINCT oi.status) FROM order_items oi WHERE oi.order_id = o.id) AS statuses
         FROM orders o ORDER BY o.id DESC LIMIT 8`,
      )
      .all()
      .map((o) => ({
        ...o,
        status: deriveOrderStatus((o.statuses || '').split(',').filter(Boolean).map((s) => ({ status: s }))),
      }));

    res.json({ counts, byStatus, topShops, recentOrders });
  });

  api.get('/admin/users', ...adminOnly, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const where = q ? 'WHERE u.email LIKE ? OR u.name LIKE ?' : '';
    const params = q ? [`%${q}%`, `%${q}%`] : [];
    const users = database
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.phone, u.is_active, u.created_at,
                s.name AS shop_name, s.id AS shop_id
         FROM users u LEFT JOIN shops s ON s.owner_id = u.id ${where}
         ORDER BY u.id DESC LIMIT 200`,
      )
      .all(...params);
    res.json({ users });
  });

  api.patch('/admin/users/:id', ...adminOnly, (req, res) => {
    const id = int(req.params.id, { field: 'Identifiant', min: 1 });
    const target = database.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!target) throw new HttpError(404, 'Utilisateur introuvable.');
    if (target.role === 'super_admin') throw new HttpError(403, 'Le compte propriétaire ne peut pas être modifié ici.');

    const nextRole = req.body?.role === undefined ? target.role : req.body.role;
    if (!['client', 'vendeur'].includes(nextRole)) throw bad('Rôle invalide.');
    const nextActive = req.body?.is_active === undefined ? target.is_active : req.body.is_active ? 1 : 0;

    if (nextRole === 'vendeur' && target.role !== 'vendeur') {
      const shopName = str(req.body?.shopName || `${target.name} - Boutique`, { field: 'Nom de la boutique', min: 2, max: 80 });
      database.transaction(() => {
        database.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(nextRole, nextActive, id);
        if (!database.prepare('SELECT 1 FROM shops WHERE owner_id = ?').get(id)) {
          database.prepare('INSERT INTO shops (owner_id, name) VALUES (?, ?)').run(id, shopName);
        }
      })();
    } else {
      database.prepare('UPDATE users SET role = ?, is_active = ? WHERE id = ?').run(nextRole, nextActive, id);
    }
    res.json({ user: publicUser(database.prepare('SELECT * FROM users WHERE id = ?').get(id)) });
  });

  api.get('/admin/orders', ...adminOnly, (_req, res) => {
    const orders = database
      .prepare(
        `SELECT o.*, u.email AS user_email FROM orders o JOIN users u ON u.id = o.user_id
         ORDER BY o.id DESC LIMIT 100`,
      )
      .all();
    res.json({ orders: orders.map((o) => withItems(database, o)) });
  });

  api.get('/admin/listings', ...adminOnly, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const where = q ? 'WHERE l.title LIKE ? OR s.name LIKE ?' : '';
    const params = q ? [`%${q}%`, `%${q}%`] : [];
    const listings = database
      .prepare(
        `SELECT ${listingColumns} FROM listings l JOIN shops s ON s.id = l.shop_id ${where}
         ORDER BY l.id DESC LIMIT 200`,
      )
      .all(...params);
    res.json({ listings });
  });

  api.patch('/admin/listings/:id', ...adminOnly, (req, res) => {
    const id = int(req.params.id, { field: 'Identifiant', min: 1 });
    const listing = database.prepare('SELECT * FROM listings WHERE id = ?').get(id);
    if (!listing) throw new HttpError(404, 'Annonce introuvable.');
    const isActive = req.body?.is_active ? 1 : 0;
    database.prepare('UPDATE listings SET is_active = ? WHERE id = ?').run(isActive, id);
    res.json({ listing: database.prepare('SELECT * FROM listings WHERE id = ?').get(id) });
  });

  api.get('/admin/shops', ...adminOnly, (_req, res) => {
    const shops = database
      .prepare(
        `SELECT s.id, s.name, s.city, s.is_active, s.created_at, u.email AS owner_email,
                (SELECT COUNT(*) FROM listings l WHERE l.shop_id = s.id) AS listings,
                (SELECT COALESCE(SUM(oi.unit_price * oi.quantity), 0) FROM order_items oi WHERE oi.shop_id = s.id AND oi.status != 'annulee') AS revenue
         FROM shops s JOIN users u ON u.id = s.owner_id ORDER BY s.id DESC LIMIT 200`,
      )
      .all();
    res.json({ shops });
  });

  api.patch('/admin/shops/:id', ...adminOnly, (req, res) => {
    const id = int(req.params.id, { field: 'Identifiant', min: 1 });
    const shop = database.prepare('SELECT * FROM shops WHERE id = ?').get(id);
    if (!shop) throw new HttpError(404, 'Boutique introuvable.');
    const isActive = req.body?.is_active ? 1 : 0;
    database.prepare('UPDATE shops SET is_active = ? WHERE id = ?').run(isActive, id);
    res.json({ shop: database.prepare('SELECT * FROM shops WHERE id = ?').get(id) });
  });

  api.use((_req, _res) => {
    throw new HttpError(404, 'Route inconnue.');
  });

  app.use('/api', api);

  /* --------------------------- Client statique ------------------------- */
  if (fs.existsSync(DIST)) {
    app.use(express.static(DIST, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(DIST, 'index.html'), (err) => (err ? next(err) : undefined));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Corps de requête JSON invalide.' });
      return;
    }
    console.error('[kandrevo] erreur serveur:', err);
    res.status(500).json({ error: 'Erreur interne du serveur.' });
  });

  return app;
}

function readListingPayload(body) {
  const type = LISTING_TYPES.includes(body?.type) ? body.type : 'produit';
  return {
    type,
    title: str(body?.title, { field: 'Titre', min: 3, max: 120 }),
    description: str(body?.description, { field: 'Description', max: 1200, required: false }),
    price: int(body?.price, { field: 'Prix', min: 0, max: MAX_PRICE, fallback: 0 }),
    category: str(body?.category, { field: 'Catégorie', max: 60, fallback: undefined, required: false }) || 'Divers',
    stock: int(body?.stock, { field: 'Stock', min: 0, max: 100000, fallback: 0 }),
  };
}

function withItems(database, order, shopFilter = null) {
  const items = shopFilter
    ? database.prepare('SELECT * FROM order_items WHERE order_id = ? AND shop_id = ? ORDER BY id').all(order.id, shopFilter)
    : database.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(order.id);
  return { ...order, items, status: deriveOrderStatus(items) };
}

function loadOrder(database, orderId) {
  const order = database.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  return withItems(database, order);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const { db } = initDb();
  const app = createApp({ db });
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`KANDREVO en écoute sur http://0.0.0.0:${port} (SQLite: ${db.driver || 'sqlite'})`);
  });
}
