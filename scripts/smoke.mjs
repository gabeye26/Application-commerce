/**
 * Test de fumée KANDREVO : parcours complet de bout en bout contre l'API réelle.
 * Lance un serveur sur un port libre avec une base SQLite temporaire, puis vérifie :
 * santé, catalogue, inscription client, inscription vendeur, publication d'annonce,
 * panier -> commande, suivi client, traitement vendeur, cloisonnement des rôles
 * et accès propriétaire (SUPER ADMIN).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kandrevo-smoke-'));
process.env.DATABASE_PATH = path.join(tmpDir, 'smoke.db');
process.env.JWT_SECRET = 'smoke-test-secret-not-used-in-production-0123456789';
process.env.SUPER_ADMIN_EMAIL = 'owner@kandrevo.test';
process.env.SUPER_ADMIN_PASSWORD = 'OwnerSmoke!2026';

const { initDb } = await import('../server/db.js');
const { createApp } = await import('../server/index.js');

const { db } = initDb();
const app = createApp({ db });
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve) => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

let failures = 0;
const results = [];

function check(name, condition, detail = '') {
  const ok = Boolean(condition);
  results.push({ name, ok, detail });
  if (!ok) failures += 1;
  console.log(`${ok ? 'ok ' : 'NOT OK'} - ${name}${!ok && detail ? ` :: ${detail}` : ''}`);
}

async function call(method, url, { body, cookie } = {}) {
  const res = await fetch(`${base}${url}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const setCookie = res.headers.get('set-cookie');
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data, cookie: setCookie ? setCookie.split(';')[0] : cookie };
}

try {
  /* --- Santé & catalogue public --- */
  const health = await call('GET', '/api/health');
  check('GET /api/health répond ok', health.status === 200 && health.data?.status === 'ok', JSON.stringify(health.data));

  const catalog = await call('GET', '/api/catalog');
  const demoCount = catalog.data?.count || 0;
  check('Le catalogue public est garni (seed démo)', catalog.status === 200 && demoCount > 0, `count=${demoCount}`);

  const serviceOnly = await call('GET', '/api/catalog?type=service');
  check(
    'Le filtre type=service ne renvoie que des services',
    serviceOnly.status === 200 &&
      serviceOnly.data.items.length > 0 &&
      serviceOnly.data.items.every((i) => i.type === 'service'),
    JSON.stringify(serviceOnly.data?.items?.slice(0, 1)),
  );

  const categories = await call('GET', '/api/categories');
  check('GET /api/categories liste des catégories', categories.status === 200 && categories.data.categories.length > 0);

  /* --- Accès non authentifié --- */
  const anonOrders = await call('GET', '/api/orders');
  check('GET /api/orders exige une session (401)', anonOrders.status === 401, `status=${anonOrders.status}`);

  const anonAdmin = await call('GET', '/api/admin/stats');
  check('GET /api/admin/stats refuse les anonymes (401)', anonAdmin.status === 401, `status=${anonAdmin.status}`);

  /* --- Inscription client --- */
  const clientReg = await call('POST', '/api/auth/register', {
    body: { name: 'Awa Client', email: 'awa@kandrevo.test', password: 'ClientPass!2026', phone: '+221770000001' },
  });
  check('Inscription client', clientReg.status === 201 && clientReg.data.user.role === 'client', JSON.stringify(clientReg.data));
  const clientCookie = clientReg.cookie;

  const dupe = await call('POST', '/api/auth/register', {
    body: { name: 'Awa Client', email: 'awa@kandrevo.test', password: 'ClientPass!2026' },
  });
  check('E-mail déjà utilisé refusé (409)', dupe.status === 409, `status=${dupe.status}`);

  const badLogin = await call('POST', '/api/auth/login', {
    body: { email: 'awa@kandrevo.test', password: 'MauvaisMotDePasse' },
  });
  check('Mauvais mot de passe refusé (401)', badLogin.status === 401, `status=${badLogin.status}`);

  /* --- Inscription vendeur --- */
  const sellerReg = await call('POST', '/api/auth/register', {
    body: {
      name: 'Koffi Vendeur',
      email: 'koffi@kandrevo.test',
      password: 'SellerPass!2026',
      role: 'vendeur',
      shopName: 'Atelier Koffi',
      phone: '+221770000002',
    },
  });
  check(
    'Inscription vendeur avec boutique',
    sellerReg.status === 201 && sellerReg.data.user.role === 'vendeur',
    JSON.stringify(sellerReg.data),
  );
  const sellerCookie = sellerReg.cookie;

  const sellerMe = await call('GET', '/api/auth/me', { cookie: sellerCookie });
  check(
    'La session vendeur expose sa boutique',
    sellerMe.status === 200 && sellerMe.data.shop?.name === 'Atelier Koffi',
    JSON.stringify(sellerMe.data?.shop),
  );

  const clientTriesSeller = await call('GET', '/api/seller/overview', { cookie: clientCookie });
  check('Un client ne peut pas ouvrir l’espace vendeur (403)', clientTriesSeller.status === 403, `status=${clientTriesSeller.status}`);

  /* --- Publication d'annonce --- */
  const created = await call('POST', '/api/seller/listings', {
    cookie: sellerCookie,
    body: { type: 'service', title: 'Couture sur mesure', description: 'Robes et costumes', price: 25000, category: 'Artisanat', stock: 5 },
  });
  const listingId = created.data?.listing?.id;
  check('Le vendeur publie un service', created.status === 201 && Boolean(listingId), JSON.stringify(created.data));

  const detail = await call('GET', `/api/catalog/${listingId}`);
  check(
    'L’annonce est visible dans le catalogue public',
    detail.status === 200 && detail.data.item.shop_name === 'Atelier Koffi',
    JSON.stringify(detail.data),
  );

  /* --- Panier -> commande --- */
  const tooMuch = await call('POST', '/api/orders', {
    cookie: clientCookie,
    body: {
      items: [{ listingId, quantity: 99 }],
      customerPhone: '+221770000001',
      address: '10 rue de la Paix',
      city: 'Dakar',
    },
  });
  check('Stock insuffisant refusé (409)', tooMuch.status === 409, `status=${tooMuch.status}`);

  const order = await call('POST', '/api/orders', {
    cookie: clientCookie,
    body: {
      items: [{ listingId, quantity: 2 }],
      customerPhone: '+221770000001',
      address: '10 rue de la Paix',
      city: 'Dakar',
    },
  });
  const orderId = order.data?.order?.id;
  check(
    'Commande créée avec le bon total (2 x 25000)',
    order.status === 201 && order.data.order.total === 50000 && order.data.order.status === 'en_attente',
    JSON.stringify(order.data),
  );

  const stockAfter = await call('GET', `/api/catalog/${listingId}`);
  check('Le stock est décrémenté (5 -> 3)', stockAfter.data?.item?.stock === 3, `stock=${stockAfter.data?.item?.stock}`);

  const myOrders = await call('GET', '/api/orders', { cookie: clientCookie });
  check('Le client retrouve sa commande dans son espace', myOrders.status === 200 && myOrders.data.orders.length === 1);

  /* --- Cloisonnement : le client ne voit pas l'admin, ni les commandes d'autrui --- */
  const clientAdmin = await call('GET', '/api/admin/stats', { cookie: clientCookie });
  check('Un client reçoit 403 sur /api/admin/stats', clientAdmin.status === 403, `status=${clientAdmin.status}`);

  const sellerAdmin = await call('GET', '/api/admin/stats', { cookie: sellerCookie });
  check('Un vendeur reçoit 403 sur /api/admin/stats', sellerAdmin.status === 403, `status=${sellerAdmin.status}`);

  const otherClient = await call('POST', '/api/auth/register', {
    body: { name: 'Autre Client', email: 'autre@kandrevo.test', password: 'ClientPass!2026' },
  });
  const peek = await call('GET', `/api/orders/${orderId}`, { cookie: otherClient.cookie });
  check('Un autre client ne peut pas lire la commande (403)', peek.status === 403, `status=${peek.status}`);

  /* --- Traitement vendeur --- */
  const overview = await call('GET', '/api/seller/overview', { cookie: sellerCookie });
  const item = overview.data?.items?.[0];
  check('Le vendeur voit la ligne de commande', overview.status === 200 && item?.order_id === orderId, JSON.stringify(item));

  const patched = await call('PATCH', `/api/seller/order-items/${item.id}`, {
    cookie: sellerCookie,
    body: { status: 'confirmee' },
  });
  check('Le vendeur confirme la ligne', patched.status === 200 && patched.data.item.status === 'confirmee');

  const sellerOrder = await call('GET', `/api/orders/${orderId}`, { cookie: sellerCookie });
  check(
    'Le vendeur ne voit que sa propre ligne dans la commande',
    sellerOrder.status === 200 && sellerOrder.data.order.items.length === 1,
    JSON.stringify(sellerOrder.data?.order?.items?.length),
  );

  const sellerTriesOther = await call('PUT', `/api/seller/shop`, {
    cookie: clientCookie,
    body: { name: 'Pirate' },
  });
  check('Un client ne peut pas modifier une boutique (403)', sellerTriesOther.status === 403, `status=${sellerTriesOther.status}`);

  /* --- SUPER ADMIN propriétaire --- */
  const ownerLogin = await call('POST', '/api/auth/login', {
    body: { email: 'owner@kandrevo.test', password: 'OwnerSmoke!2026' },
  });
  check(
    'Connexion du propriétaire avec le rôle super_admin',
    ownerLogin.status === 200 && ownerLogin.data.user.role === 'super_admin',
    JSON.stringify(ownerLogin.data),
  );
  const ownerCookie = ownerLogin.cookie;

  const stats = await call('GET', '/api/admin/stats', { cookie: ownerCookie });
  check(
    'Le tableau de bord propriétaire agrège les données',
    stats.status === 200 &&
      stats.data.counts.users >= 4 &&
      stats.data.counts.orders === 1 &&
      stats.data.counts.volume === 50000,
    JSON.stringify(stats.data?.counts),
  );

  const usersList = await call('GET', '/api/admin/users', { cookie: ownerCookie });
  check('Le propriétaire liste les utilisateurs', usersList.status === 200 && usersList.data.users.length >= 4);
  check(
    'Aucun hash de mot de passe n’est exposé par l’API admin',
    JSON.stringify(usersList.data).includes('password_hash') === false,
  );

  const promote = await call('PATCH', `/api/admin/users/${dupe.data?.user?.id ?? ''}`, { cookie: ownerCookie, body: { role: 'vendeur' } });
  const targetUser = usersList.data.users.find((u) => u.email === 'autre@kandrevo.test');
  const promoteReal = await call('PATCH', `/api/admin/users/${targetUser.id}`, {
    cookie: ownerCookie,
    body: { role: 'vendeur', shopName: 'Boutique Autre' },
  });
  check(
    'Le propriétaire promeut un client en vendeur (boutique créée)',
    promoteReal.status === 200 && promoteReal.data.user.role === 'vendeur',
    JSON.stringify(promoteReal.data) + JSON.stringify(promote.status),
  );

  const demoteOwner = await call('PATCH', `/api/admin/users/${ownerLogin.data.user.id}`, {
    cookie: ownerCookie,
    body: { role: 'client' },
  });
  check('Le compte propriétaire est protégé (403)', demoteOwner.status === 403, `status=${demoteOwner.status}`);

  const suspendListing = await call('PATCH', `/api/admin/listings/${listingId}`, {
    cookie: ownerCookie,
    body: { is_active: false },
  });
  check('Le propriétaire suspend une annonce', suspendListing.status === 200 && suspendListing.data.listing.is_active === 0);

  const afterSuspend = await call('GET', `/api/catalog/${listingId}`);
  check('Une annonce suspendue disparaît du catalogue', afterSuspend.status === 404, `status=${afterSuspend.status}`);

  const ordersAdmin = await call('GET', '/api/admin/orders', { cookie: ownerCookie });
  check('Le propriétaire consulte toutes les commandes', ordersAdmin.status === 200 && ordersAdmin.data.orders.length === 1);

  /* --- Sécurité de session --- */
  const logout = await call('POST', '/api/auth/logout', { cookie: ownerCookie });
  check('Déconnexion', logout.status === 200);

  const afterLogout = await call('GET', '/api/admin/stats', { cookie: logout.cookie });
  check('La session est bien invalidée après déconnexion (401)', afterLogout.status === 401, `status=${afterLogout.status}`);
} catch (err) {
  failures += 1;
  console.error('Erreur pendant le test de fumée:', err);
} finally {
  server.close();
  try {
    db.close();
  } catch {
    /* ignore */
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\n${results.length - failures}/${results.length} vérifications réussies.`);
process.exit(failures === 0 ? 0 : 1);
