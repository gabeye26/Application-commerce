import { useCallback, useEffect, useState } from 'react';
import { api, formatDate, formatPrice } from '../api.js';
import { StatusBadge, TypeBadge } from '../components.jsx';
import { useStore } from '../store.jsx';

const TABS = [
  ['overview', "Vue d'ensemble"],
  ['users', 'Utilisateurs'],
  ['orders', 'Commandes'],
  ['listings', 'Catalogue'],
  ['shops', 'Boutiques'],
];

const STATUS_LABELS = {
  en_attente: 'En attente',
  confirmee: 'Confirmée',
  expediee: 'Expédiée',
  livree: 'Livrée',
  annulee: 'Annulée',
  partielle: 'Partielle',
};

export default function Admin() {
  const { user } = useStore();
  const [tab, setTab] = useState('overview');
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [orders, setOrders] = useState([]);
  const [listings, setListings] = useState([]);
  const [shops, setShops] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const loadTab = useCallback(
    async (which, q = '') => {
      setError('');
      try {
        if (which === 'overview') setStats(await api('/admin/stats'));
        if (which === 'users') setUsers((await api(`/admin/users${q ? `?q=${encodeURIComponent(q)}` : ''}`)).users || []);
        if (which === 'orders') setOrders((await api('/admin/orders')).orders || []);
        if (which === 'listings')
          setListings((await api(`/admin/listings${q ? `?q=${encodeURIComponent(q)}` : ''}`)).listings || []);
        if (which === 'shops') setShops((await api('/admin/shops')).shops || []);
      } catch (e) {
        setError(e.message);
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    setLoading(true);
    loadTab(tab, '');
  }, [tab, loadTab]);

  const flash = (text) => {
    setMessage(text);
    window.setTimeout(() => setMessage(''), 3200);
  };

  const patchUser = async (target, patch, label) => {
    try {
      await api(`/admin/users/${target.id}`, { method: 'PATCH', body: patch });
      await loadTab('users');
      flash(label);
    } catch (e) {
      setError(e.message);
    }
  };

  const toggleListing = async (l) => {
    try {
      await api(`/admin/listings/${l.id}`, { method: 'PATCH', body: { is_active: !l.is_active } });
      await loadTab('listings');
      flash(l.is_active ? 'Annonce suspendue du catalogue.' : 'Annonce réactivée.');
    } catch (e) {
      setError(e.message);
    }
  };

  const toggleShop = async (s) => {
    try {
      await api(`/admin/shops/${s.id}`, { method: 'PATCH', body: { is_active: !s.is_active } });
      await loadTab('shops');
      flash(s.is_active ? 'Boutique suspendue.' : 'Boutique réactivée.');
    } catch (e) {
      setError(e.message);
    }
  };

  const submitSearch = (e) => {
    e.preventDefault();
    loadTab(tab, search);
  };

  const c = stats?.counts || {};
  const canSearch = tab === 'users' || tab === 'listings';

  return (
    <div className="container">
      <div className="page-title">
        <div className="eyebrow">Administration propriétaire</div>
        <h1>Tableau de bord SUPER ADMIN</h1>
        <p>
          Espace privé réservé au propriétaire de KANDREVO — connecté en tant que <strong>{user?.email}</strong>.
        </p>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-ok">{message}</div>}

      <div className="tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={`tab ${tab === key ? 'active' : ''}`}
            onClick={() => {
              setSearch('');
              setTab(key);
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {canSearch && (
        <form className="search-form" onSubmit={submitSearch} style={{ marginBottom: 16 }}>
          <input
            aria-label="Rechercher"
            placeholder={tab === 'users' ? 'Rechercher un utilisateur (nom, e-mail)…' : 'Rechercher une annonce…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button className="btn btn-primary">Rechercher</button>
        </form>
      )}

      {loading && <div className="empty">Chargement…</div>}

      {!loading && tab === 'overview' && (
        <>
          <div className="stat-grid" style={{ marginBottom: 18 }}>
            <div className="stat">
              <span>Utilisateurs</span>
              <strong>{c.users ?? 0}</strong>
              <small>{c.clients ?? 0} clients · {c.vendeurs ?? 0} vendeurs</small>
            </div>
            <div className="stat">
              <span>Boutiques</span>
              <strong>{c.shops ?? 0}</strong>
              <small>{c.active_listings ?? 0} annonces en ligne / {c.listings ?? 0}</small>
            </div>
            <div className="stat">
              <span>Commandes</span>
              <strong>{c.orders ?? 0}</strong>
              <small>{c.pending_items ?? 0} ligne(s) à traiter</small>
            </div>
            <div className="stat">
              <span>Volume total</span>
              <strong>{formatPrice(c.volume ?? 0)}</strong>
              <small>{c.inactive_users ?? 0} compte(s) désactivé(s)</small>
            </div>
          </div>

          <div className="grid-2">
            <section className="panel">
              <h2>Commandes par statut</h2>
              {(stats?.byStatus || []).length === 0 ? (
                <div className="empty">Aucune commande enregistrée.</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Statut</th>
                      <th>Lignes</th>
                      <th>Montant</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.byStatus.map((row) => (
                      <tr key={row.status}>
                        <td>
                          <StatusBadge status={row.status} />
                        </td>
                        <td>{row.count}</td>
                        <td>{formatPrice(row.volume)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="panel">
              <h2>Meilleures boutiques</h2>
              {(stats?.topShops || []).length === 0 ? (
                <div className="empty">Aucune boutique.</div>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Boutique</th>
                      <th>Ventes</th>
                      <th>Revenu</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.topShops.map((s) => (
                      <tr key={s.id}>
                        <td>
                          <strong>{s.name}</strong>
                          <div className="muted" style={{ fontSize: '0.76rem' }}>
                            {s.city}
                          </div>
                        </td>
                        <td>{s.sold}</td>
                        <td>{formatPrice(s.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
          </div>

          <section className="panel" style={{ marginTop: 18 }}>
            <h2>Dernières commandes</h2>
            {(stats?.recentOrders || []).length === 0 ? (
              <div className="empty">Aucune commande.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>N°</th>
                      <th>Client</th>
                      <th>Ville</th>
                      <th>Total</th>
                      <th>Statut</th>
                      <th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stats.recentOrders.map((o) => (
                      <tr key={o.id}>
                        <td>#{o.id}</td>
                        <td>{o.customer_name}</td>
                        <td>{o.city}</td>
                        <td>{formatPrice(o.total)}</td>
                        <td>
                          <StatusBadge status={o.status} />
                        </td>
                        <td>{formatDate(o.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      {!loading && tab === 'users' && (
        <section className="panel">
          <h2>Utilisateurs ({users.length})</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Compte</th>
                  <th>Rôle</th>
                  <th>Boutique</th>
                  <th>Inscrit le</th>
                  <th>État</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <strong>{u.name}</strong>
                      <div className="muted" style={{ fontSize: '0.76rem' }}>
                        {u.email}
                        {u.phone ? ` · ${u.phone}` : ''}
                      </div>
                    </td>
                    <td>
                      <span className="badge">{u.role === 'super_admin' ? 'Propriétaire' : u.role === 'vendeur' ? 'Vendeur' : 'Client'}</span>
                    </td>
                    <td>{u.shop_name || '—'}</td>
                    <td>{formatDate(u.created_at)}</td>
                    <td>
                      <span className={`badge badge-status ${u.is_active ? 'status-livree' : 'status-annulee'}`}>
                        {u.is_active ? 'Actif' : 'Désactivé'}
                      </span>
                    </td>
                    <td>
                      {u.role === 'super_admin' ? (
                        <span className="muted" style={{ fontSize: '0.8rem' }}>
                          Protégé
                        </span>
                      ) : (
                        <div className="row" style={{ gap: 6 }}>
                          {u.role === 'client' ? (
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => patchUser(u, { role: 'vendeur', is_active: true }, `${u.name} est désormais vendeur.`)}
                            >
                              Passer vendeur
                            </button>
                          ) : (
                            <button
                              className="btn btn-ghost btn-sm"
                              onClick={() => patchUser(u, { role: 'client', is_active: true }, `${u.name} est redevenu client.`)}
                            >
                              Passer client
                            </button>
                          )}
                          <button
                            className={`btn btn-sm ${u.is_active ? 'btn-danger' : 'btn-primary'}`}
                            onClick={() =>
                              patchUser(
                                u,
                                { is_active: !u.is_active },
                                u.is_active ? `${u.name} désactivé.` : `${u.name} réactivé.`,
                              )
                            }
                          >
                            {u.is_active ? 'Désactiver' : 'Réactiver'}
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!loading && tab === 'orders' && (
        <section className="panel">
          <h2>Commandes ({orders.length})</h2>
          {orders.length === 0 ? (
            <div className="empty">Aucune commande.</div>
          ) : (
            <div className="stack">
              {orders.map((o) => (
                <div key={o.id} className="panel" style={{ boxShadow: 'none', padding: 16 }}>
                  <div className="row" style={{ justifyContent: 'space-between' }}>
                    <div>
                      <strong>Commande #{o.id}</strong> — {o.customer_name} ({o.user_email})
                      <div className="muted" style={{ fontSize: '0.8rem' }}>
                        {formatDate(o.created_at)} · {o.city} · {o.phone}
                      </div>
                    </div>
                    <StatusBadge status={o.status} />
                  </div>
                  <div className="table-wrap" style={{ marginTop: 10 }}>
                    <table>
                      <thead>
                        <tr>
                          <th>Article</th>
                          <th>Boutique</th>
                          <th>Qté</th>
                          <th>Pu</th>
                          <th>Sous-total</th>
                          <th>Statut</th>
                        </tr>
                      </thead>
                      <tbody>
                        {o.items.map((it) => (
                          <tr key={it.id}>
                            <td>
                              {it.title} <TypeBadge type={it.type} />
                            </td>
                            <td>{it.shop_name}</td>
                            <td>{it.quantity}</td>
                            <td>{formatPrice(it.unit_price)}</td>
                            <td>{formatPrice(it.unit_price * it.quantity)}</td>
                            <td>
                              <StatusBadge status={it.status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div style={{ textAlign: 'right', marginTop: 8 }}>
                    <strong>Total : {formatPrice(o.total)}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {!loading && tab === 'listings' && (
        <section className="panel">
          <h2>Annonces ({listings.length})</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Annonce</th>
                  <th>Boutique</th>
                  <th>Type</th>
                  <th>Prix</th>
                  <th>Stock</th>
                  <th>Visible</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {listings.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <strong>{l.title}</strong>
                      <div className="muted" style={{ fontSize: '0.76rem' }}>
                        {l.category}
                      </div>
                    </td>
                    <td>{l.shop_name}</td>
                    <td>
                      <TypeBadge type={l.type} />
                    </td>
                    <td>{formatPrice(l.price)}</td>
                    <td>{l.stock}</td>
                    <td>
                      <span className={`badge badge-status ${l.is_active ? 'status-livree' : 'status-annulee'}`}>
                        {l.is_active ? 'En ligne' : 'Suspendue'}
                      </span>
                    </td>
                    <td>
                      <button className={`btn btn-sm ${l.is_active ? 'btn-danger' : 'btn-primary'}`} onClick={() => toggleListing(l)}>
                        {l.is_active ? 'Suspendre' : 'Réactiver'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {!loading && tab === 'shops' && (
        <section className="panel">
          <h2>Boutiques ({shops.length})</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Boutique</th>
                  <th>Propriétaire</th>
                  <th>Annonces</th>
                  <th>Revenu</th>
                  <th>État</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shops.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <strong>{s.name}</strong>
                      <div className="muted" style={{ fontSize: '0.76rem' }}>
                        {s.city || '—'}
                      </div>
                    </td>
                    <td>{s.owner_email}</td>
                    <td>{s.listings}</td>
                    <td>{formatPrice(s.revenue)}</td>
                    <td>
                      <span className={`badge badge-status ${s.is_active ? 'status-livree' : 'status-annulee'}`}>
                        {s.is_active ? 'Active' : 'Suspendue'}
                      </span>
                    </td>
                    <td>
                      <button className={`btn btn-sm ${s.is_active ? 'btn-danger' : 'btn-primary'}`} onClick={() => toggleShop(s)}>
                        {s.is_active ? 'Suspendre' : 'Réactiver'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
