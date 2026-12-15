import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { openSqlite, sqliteDriver } from './sqlite.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

export const DB_PATH = process.env.DATABASE_PATH || path.join(ROOT, 'data', 'kandrevo.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'client' CHECK (role IN ('client','vendeur','super_admin')),
  phone TEXT DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS shops (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  shop_id INTEGER NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  type TEXT NOT NULL DEFAULT 'produit' CHECK (type IN ('produit','service')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'Divers',
  stock INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_listings_shop ON listings(shop_id);
CREATE INDEX IF NOT EXISTS idx_listings_active ON listings(is_active, type, category);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  total INTEGER NOT NULL DEFAULT 0,
  currency TEXT NOT NULL DEFAULT 'FCFA',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  listing_id INTEGER REFERENCES listings(id) ON DELETE SET NULL,
  shop_id INTEGER REFERENCES shops(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'produit',
  unit_price INTEGER NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'en_attente'
    CHECK (status IN ('en_attente','confirmee','expediee','livree','annulee'))
);
CREATE INDEX IF NOT EXISTS idx_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_items_shop ON order_items(shop_id);
`;

export function openDb(file = DB_PATH) {
  if (file !== ':memory:') {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }
  const db = openSqlite(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(SCHEMA);
  db.driver = sqliteDriver;
  return db;
}

export function hashPassword(password) {
  return bcrypt.hashSync(String(password), 10);
}

export function verifyPassword(password, hash) {
  try {
    return bcrypt.compareSync(String(password), hash);
  } catch {
    return false;
  }
}

/**
 * Le compte proprietaire (SUPER ADMIN) est cree uniquement a partir des
 * variables d'environnement : jamais de mot de passe par defaut.
 */
function seedSuperAdmin(db) {
  const email = (process.env.SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD || '';
  if (!email) return null;

  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (existing) {
    if (password) {
      db.prepare("UPDATE users SET role = 'super_admin', is_active = 1, password_hash = ? WHERE id = ?").run(
        hashPassword(password),
        existing.id,
      );
    } else {
      db.prepare("UPDATE users SET role = 'super_admin', is_active = 1 WHERE id = ?").run(existing.id);
    }
    return existing.id;
  }
  if (!password) return null;
  const info = db
    .prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'super_admin')")
    .run('Propriétaire KANDREVO', email, hashPassword(password));
  return Number(info.lastInsertRowid);
}

const DEMO_SHOPS = [
  {
    owner: { name: 'Awa Diallo', email: 'vendeur@kandrevo.com' },
    shop: {
      name: 'Maison Awa',
      description: 'Prêt-à-porter et accessoires faits main, confectionnés en petite série.',
      city: 'Dakar',
      phone: '+221 77 000 0001',
    },
    listings: [
      ['produit', 'Robe wax brodée', 'Robe en wax ajustée avec broderie main sur le col et les manchettes.', 24500, 'Mode & Vêtements', 12],
      ['produit', 'Sac à main cuir & raphia', 'Sac tressé main, anses en cuir tanné, doublure coton.', 18900, 'Mode & Vêtements', 8],
      ['produit', 'Foulard en soie imprimée', 'Foulard 90x90 cm, impression exclusive KANDREVO.', 9500, 'Mode & Vêtements', 20],
    ],
  },
  {
    owner: { name: 'Koffi Mensah', email: 'koffi@kandrevo.com' },
    shop: {
      name: 'Koffi Tech',
      description: 'Électronique reconditionnée garantie 6 mois et accessoires neufs.',
      city: 'Abidjan',
      phone: '+225 07 000 0002',
    },
    listings: [
      ['produit', 'Smartphone reconditionné 128 Go', 'Batterie testée à 92 %, garantie 6 mois, chargeur inclus.', 129000, 'Électronique', 6],
      ['produit', 'Casque audio sans fil', 'Réduction de bruit active, 30 h d’autonomie.', 32500, 'Électronique', 15],
      ['produit', 'Station de charge 3 appareils', 'Charge rapide 65 W, socle bambou.', 14900, 'Électronique', 18],
    ],
  },
  {
    owner: { name: 'Nadia Bensalem', email: 'nadia@kandrevo.com' },
    shop: {
      name: 'Atelier Nadia',
      description: 'Soins naturels et décoration artisanale pour la maison.',
      city: 'Casablanca',
      phone: '+212 6 00 00 0003',
    },
    listings: [
      ['produit', 'Coffret soins visage argile', 'Masque argile + sérum + huile d’argan, fabriqué au Maroc.', 15900, 'Beauté & Soins', 14],
      ['produit', 'Lampe en rotin tressé', 'Lampe sur pied 55 cm, abat-jour rotin naturel.', 27500, 'Maison & Déco', 5],
      ['produit', 'Set de 4 coussins brodés', 'Housses 45x45 cm, coton lavé, broderie géométrique.', 13200, 'Maison & Déco', 10],
    ],
  },
  {
    owner: { name: 'Ibrahim Traoré', email: 'ibrahim@kandrevo.com' },
    shop: {
      name: 'Ibrahim Services Pro',
      description: 'Services du quotidien : livraison, dépannage, formation et création de contenu.',
      city: 'Ouagadougou',
      phone: '+226 70 00 0004',
    },
    listings: [
      ['service', 'Livraison express en ville', 'Livraison en moins de 3 h dans un rayon de 20 km, tarif fixe.', 3500, 'Transport & Livraison', 999],
      ['service', 'Réparation électroménager', 'Diagnostic à domicile + réparation, pièces non incluses.', 12000, 'Services pro', 999],
      ['service', 'Création de site vitrine', 'Site présentation 5 pages, nom de domaine et hébergement 1 an.', 175000, 'Services pro', 99],
      ['service', 'Cours de français individuel (10 h)', 'Cours en visio ou à domicile, supports PDF fournis.', 40000, 'Éducation', 99],
    ],
  },
  {
    owner: { name: 'Fatou Sarr', email: 'fatou@kandrevo.com' },
    shop: {
      name: 'Saveurs de Fatou',
      description: 'Traiteur et paniers gourmands préparés le jour de la livraison.',
      city: 'Dakar',
      phone: '+221 77 000 0005',
    },
    listings: [
      ['produit', 'Panier gourmand 100 % local', 'Bissap, thiakry, pâtisseries et graines grillées.', 21000, 'Alimentation', 25],
      ['service', 'Traiteur mariage (50 pers.)', 'Buffet salé et sucré, service en salle compris.', 350000, 'Restauration', 9],
      ['service', 'Atelier cuisine à domicile', '2 h d’atelier pour 4 personnes, ingrédients inclus.', 45000, 'Restauration', 12],
    ],
  },
];

function seedDemo(db) {
  const shopCount = db.prepare('SELECT COUNT(*) AS n FROM shops').get().n;
  if (shopCount > 0) return;

  // Les boutiques de demonstration sont des vitrines de contenu : leurs
  // comptes ne doivent permettre aucune connexion (mot de passe aleatoire).
  const insertUser = db.prepare(
    "INSERT INTO users (name, email, password_hash, role, phone) VALUES (?, ?, ?, 'vendeur', ?)",
  );
  const insertShop = db.prepare(
    'INSERT INTO shops (owner_id, name, description, city, phone) VALUES (?, ?, ?, ?, ?)',
  );
  const insertListing = db.prepare(
    'INSERT INTO listings (shop_id, type, title, description, price, category, stock) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );

  const tx = db.transaction(() => {
    for (const entry of DEMO_SHOPS) {
      const userId = Number(
        insertUser.run(
          entry.owner.name,
          `demo+${entry.owner.email}`,
          hashPassword(crypto.randomUUID() + crypto.randomUUID()),
          entry.shop.phone,
        ).lastInsertRowid,
      );
      const shopId = Number(
        insertShop.run(
          userId,
          entry.shop.name,
          entry.shop.description,
          entry.shop.city,
          entry.shop.phone,
        ).lastInsertRowid,
      );
      for (const l of entry.listings) {
        insertListing.run(shopId, l[0], l[1], l[2], l[3], l[4], l[5]);
      }
    }
  });
  tx();
}

export function initDb(file = DB_PATH) {
  const db = openDb(file);
  const superAdminId = seedSuperAdmin(db);
  if (process.env.SEED_DEMO !== 'false') seedDemo(db);
  return { db, superAdminId };
}

export function deriveOrderStatus(items) {
  if (!items.length) return 'en_attente';
  const statuses = items.map((i) => i.status);
  if (statuses.every((s) => s === 'annulee')) return 'annulee';
  if (statuses.every((s) => s === 'livree')) return 'livree';
  if (statuses.some((s) => s === 'en_attente')) return 'en_attente';
  if (statuses.some((s) => s === 'confirmee')) return 'confirmee';
  if (statuses.some((s) => s === 'expediee')) return 'expediee';
  return 'livree';
}
