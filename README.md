# KANDREVO

Plateforme de commerce et de services : produits + prestations, panier, commandes,
espaces client et vendeur, tableau de bord privé du propriétaire (SUPER ADMIN).
Interface mobile-first (pensée pour les téléphones Android et le web).

## Stack technique

| Couche | Choix | Pourquoi |
| --- | --- | --- |
| Serveur | Node.js (ESM) + Express 5 | Un seul processus sert l'API et le client compilé (port `PORT`, écoute `0.0.0.0`). |
| Base | SQLite (`node:sqlite` natif sur Node ≥ 24, sinon `better-sqlite3` en option) | Zéro service externe, transactions, installation sans compilation native en production. |
| Front | React 19 + Vite 8 + React Router 7 | Bundle unique, composants simples, build rapide. |
| Session | JWT signé dans un cookie `httpOnly` `SameSite=Lax` | Pas de jeton exposé au JavaScript, déconnexion côté serveur par effacement du cookie. |
| Mots de passe | `bcryptjs` (coût par défaut) | Jamais stockés en clair. |

## Structure

```
server/
  index.js     API REST complète + service du build client (dist/)
  db.js        Schéma SQLite, catalogue de démonstration, compte propriétaire
  sqlite.js    Adaptateur SQLite portable (node:sqlite / better-sqlite3)
  auth.js      Cookie de session, gardes requireAuth / requireRole
client/
  src/store.jsx      Session + panier (localStorage)
  src/components.jsx Logo, mise en page, navigation mobile, cartes d'annonces
  src/pages/         Home, Catalogue, Annonce, Panier, Auth, Espace, Vendeur, Admin
scripts/smoke.mjs    Test de fumée de bout en bout (npm test)
```

## Rôles

- **client** : catalogue, panier, commande, suivi dans `/espace`, mise à jour du profil.
- **vendeur** : boutique, annonces (création/édition/suspension), lignes de commande et statuts, dans `/vendeur`.
- **super_admin** : `/admin` réservé au propriétaire. Vue d'ensemble (utilisateurs, chiffre d'affaires, commandes),
  gestion des utilisateurs (rôle, suspension, promotion en vendeur), des boutiques et du catalogue, et toutes les commandes.

Le rôle est vérifié côté serveur (`requireRole`) **et** côté client (routes protégées dans `App.jsx`).

## Compte propriétaire (SUPER ADMIN)

Aucun mot de passe par défaut n'est codé dans le dépôt. Le compte propriétaire est créé/relu au démarrage
à partir de deux variables d'environnement à définir dans **Settings → Environment variables** :

| Variable | Rôle |
| --- | --- |
| `SUPER_ADMIN_EMAIL` | E-mail du propriétaire (identifiant de connexion). |
| `SUPER_ADMIN_PASSWORD` | Mot de passe du propriétaire. Obligatoire pour **créer** le compte au premier démarrage ; à laisser pour garder le mot de passe synchronisé. |

Sans `SUPER_ADMIN_EMAIL`, aucun compte SUPER ADMIN n'existe : la page `/admin` reste inaccessible à tout le monde.
Variables optionnelles : `JWT_SECRET` (secret de signature, généré et persisté sinon), `DATABASE_PATH`,
`SEED_DEMO=false` (pour désactiver le catalogue de démonstration), `PORT`.

## API (résumé)

Public : `GET /api/health`, `GET /api/catalog`, `GET /api/catalog/:id`, `GET /api/categories`, `GET /api/shops`.

Authentification : `POST /api/auth/register` (rôle `client` ou `vendeur` + `shopName`), `POST /api/auth/login`,
`POST /api/auth/logout`, `GET /api/auth/me`, `PATCH /api/auth/profile`.

Client : `POST /api/orders`, `GET /api/orders`, `GET /api/orders/:id`.

Vendeur : `GET /api/seller/overview`, `PUT /api/seller/shop`, `GET|POST /api/seller/listings`,
`PUT /api/seller/listings/:id`, `DELETE /api/seller/listings/:id`, `PATCH /api/seller/order-items/:id`.

Propriétaire : `GET /api/admin/stats`, `GET /api/admin/users`, `PATCH /api/admin/users/:id`,
`GET /api/admin/orders`, `PATCH /api/admin/orders/:id`, `GET /api/admin/listings`, `PATCH|DELETE /api/admin/listings/:id`,
`GET /api/admin/shops`, `PATCH /api/admin/shops/:id`.

## Commandes

```bash
npm install          # dépendances
npm run build        # compile le client dans dist/
npm start            # serveur sur http://0.0.0.0:$PORT (défaut 3000)
npm test             # test de fumée de bout en bout (base temporaire isolée)
npm run dev          # front en mode développement (proxy /api vers :3000)
```

## Limites connues de cette première version

- Paiement non intégré : la commande est enregistrée (`en_attente`) et réglée selon l'accord vendeur/client.
- Les notifications (e-mail/SMS) et le suivi de livraison ne sont pas branchés.
- Sur l'offre gratuite, la base SQLite est stockée dans le conteneur (écriture éphémère) : elle repart du seed
  à chaque reconstruction. Une offre avec disque persistant est nécessaire pour conserver les données de production.
- Les visuels des annonces sont illustrés par des dégradés de la charte (pas d'upload d'image).
