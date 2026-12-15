import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, formatDate, formatPrice } from '../api.js';
import { StatusBadge, TypeBadge } from '../components.jsx';
import { useStore } from '../store.jsx';

const STATUSES = [
  { value: 'en_attente', label: 'En attente' },
  { value: 'confirmee', label: 'Confirmée' },
  { value: 'expediee', label: 'Expédiée' },
  { value: 'livree', label: 'Livrée' },
  { value: 'annulee', label: 'Annulée' },
];

const EMPTY = {
  id: null,
  type: 'produit',
  title: '',
  description: '',
  price: 0,
  category: '',
  stock: 1,
  is_active: 1,
};

export default function Vendeur() {
  const { refreshSession } = useStore();
  const [tab, setTab] = useState('apercu');
  const [overview, setOverview] = useState(null);
  const [listings, setListings] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [draft, setDraft] = useState(EMPTY);
  const [shopForm, setShopForm] = useState({ name: '', description: '', city: '', phone: '' });
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [ov, li] = await Promise.all([api('/seller/overview'), api('/seller/listings')]);
      setOverview(ov);
      setListings(li.listings || []);
      setShopForm({
        name: ov.shop.name || '',
        description: ov.shop.description || '',
        city: ov.shop.city || '',
        phone: ov.shop.phone || '',
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const flash = (text) => {
    setMessage(text);
    setError('');
    window.setTimeout(() => setMessage(''), 3200);
  };

  const saveListing = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const body = {
        type: draft.type,
        title: draft.title,
        description: draft.description,
        price: Number(draft.price) || 0,
        category: draft.category || 'Divers',
        stock: Number(draft.stock) || 0,
        is_active: Boolean(draft.is_active),
      };
      if (draft.id) await api(`/seller/listings/${draft.id}`, { method: 'PUT', body });
      else await api('/seller/listings', { method: 'POST', body });
      setDraft(EMPTY);
      await loadAll();
      flash(draft.id ? 'Annonce mise à jour.' : 'Annonce publiée.');
    } catch (err) {
      setError(err.message);
    }
  };

  const toggleListing = async (listing) => {
    try {
      await api(`/seller/listings/${listing.id}`, {
        method: 'PUT',
        body: { is_active: !listing.is_active },
      });
      await loadAll();
      flash(listing.is_active ? 'Annonce mise hors ligne.' : 'Annonce remise en ligne.');
    } catch (err) {
      setError(err.message);
    }
  };

  const removeListing = async (listing) => {
    if (!window.confirm(`Retirer définitivement « ${listing.title} » du catalogue ?`)) return;
    try {
      await api(`/seller/listings/${listing.id}`, { method: 'DELETE' });
      await loadAll();
      flash('Annonce retirée.');
    } catch (err) {
      setError(err.message);
    }
  };

  const updateItemStatus = async (item, status) => {
    try {
      await api(`/seller/order-items/${item.id}`, { method: 'PATCH', body: { status } });
      await loadAll();
      flash('Statut mis à jour.');
    } catch (err) {
      setError(err.message);
    }
  };

  const saveShop = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/seller/shop', { method: 'PUT', body: shopForm });
      await refreshSession();
      await loadAll();
      flash('Boutique mise à jour.');
    } catch (err) {
      setError(err.message);
    }
  };

  if (loading && !overview) {
    return (
      <div className="container page-title">
        <div className="empty">Chargement de votre espace vendeur…</div>
      </div>
    );
  }

  const stats = overview?.stats || {};
  const items = overview?.items || [];

  return (
    <div className="container">
      <div className="page-title">
        <div className="eyebrow">Espace vendeur</div>
        <h1>{overview?.shop?.name || 'Ma boutique'}</h1>
        <p>
          Gérez votre vitrine, vos annonces et le suivi de vos commandes.{' '}
          <Link to={`/catalogue?shop=${overview?.shop?.id || ''}`} className="link">
            Voir ma vitrine publique
          </Link>
        </p>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {message && <div className="alert alert-ok">{message}</div>}

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <div className="stat">
          <span>Annonces en ligne</span>
          <strong>{stats.active_listings ?? 0}</strong>
          <small>sur {stats.listings ?? 0} publiée(s)</small>
        </div>
        <div className="stat">
          <span>Articles vendus</span>
          <strong>{stats.items_sold ?? 0}</strong>
          <small>toutes commandes</small>
        </div>
        <div className="stat">
          <span>Chiffre d'affaires</span>
          <strong>{formatPrice(stats.revenue ?? 0)}</strong>
          <small>hors lignes annulées</small>
        </div>
        <div className="stat">
          <span>À traiter</span>
          <strong>{stats.pending ?? 0}</strong>
          <small>lignes en attente</small>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {[
          ['apercu', 'Commandes'],
          ['annonces', 'Mes annonces'],
          ['boutique', 'Ma boutique'],
        ].map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={`tab ${tab === key ? 'active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'apercu' && (
        <section className="panel">
          <h2>Commandes reçues</h2>
          {items.length === 0 ? (
            <div className="empty">Aucune commande pour l'instant. Partagez votre vitrine !</div>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Commande</th>
                    <th>Client</th>
                    <th>Article</th>
                    <th>Qté</th>
                    <th>Montant</th>
                    <th>Statut</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        n° {item.order_id}
                        <div className="muted" style={{ fontSize: '0.76rem' }}>
                          {formatDate(item.created_at)}
                        </div>
                      </td>
                      <td>
                        {item.customer_name}
                        <div className="muted" style={{ fontSize: '0.76rem' }}>
                          {item.city}
                        </div>
                      </td>
                      <td>
                        {item.title}
                        <div style={{ marginTop: 4 }}>
                          <TypeBadge type={item.type} />
                        </div>
                      </td>
                      <td>{item.quantity}</td>
                      <td>{formatPrice(item.unit_price * item.quantity)}</td>
                      <td>
                        {item.status === 'annulee' ? (
                          <StatusBadge status={item.status} />
                        ) : (
                          <select
                            aria-label={`Statut de la ligne ${item.id}`}
                            value={item.status}
                            onChange={(e) => updateItemStatus(item, e.target.value)}
                            style={{ borderRadius: 999, padding: '8px 10px', border: '1px solid var(--line)', background: '#fff' }}
                          >
                            {STATUSES.map((s) => (
                              <option key={s.value} value={s.value}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'annonces' && (
        <div className="stack">
          <section className="panel">
            <h2>{draft.id ? 'Modifier l’annonce' : 'Publier une annonce'}</h2>
            <form className="form-grid" onSubmit={saveListing}>
              <div className="form-row two">
                <div className="field">
                  <label htmlFor="type">Type</label>
                  <select id="type" value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
                    <option value="produit">Produit</option>
                    <option value="service">Service</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="category">Catégorie</label>
                  <input
                    id="category"
                    value={draft.category}
                    onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                    placeholder="ex. Alimentation, Beauté, BTP…"
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="title">Titre</label>
                <input id="title" required minLength={3} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="description">Description</label>
                <textarea
                  id="description"
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                />
              </div>
              <div className="form-row two">
                <div className="field">
                  <label htmlFor="price">Prix (FCFA)</label>
                  <input
                    id="price"
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={draft.price}
                    onChange={(e) => setDraft({ ...draft, price: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label htmlFor="stock">Stock / disponibilité</label>
                  <input
                    id="stock"
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={draft.stock}
                    onChange={(e) => setDraft({ ...draft, stock: e.target.value })}
                  />
                </div>
              </div>
              <label className="row" style={{ gap: 8 }}>
                <input
                  type="checkbox"
                  checked={Boolean(draft.is_active)}
                  onChange={(e) => setDraft({ ...draft, is_active: e.target.checked ? 1 : 0 })}
                  style={{ width: 18, height: 18 }}
                />
                <span style={{ fontSize: '0.9rem' }}>Visible dans le catalogue</span>
              </label>
              <div className="row">
                <button className="btn btn-primary">{draft.id ? 'Enregistrer' : "Publier l'annonce"}</button>
                {draft.id && (
                  <button type="button" className="btn btn-ghost" onClick={() => setDraft(EMPTY)}>
                    Annuler
                  </button>
                )}
              </div>
            </form>
          </section>

          <section className="panel">
            <h2>Mes annonces ({listings.length})</h2>
            {listings.length === 0 ? (
              <div className="empty">Vous n'avez encore publié aucune annonce.</div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Annonce</th>
                      <th>Type</th>
                      <th>Prix</th>
                      <th>Stock</th>
                      <th>Visibilité</th>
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
                        <td>
                          <TypeBadge type={l.type} />
                        </td>
                        <td>{formatPrice(l.price)}</td>
                        <td>{l.stock}</td>
                        <td>
                          <span className={`badge badge-status ${l.is_active ? 'status-livree' : 'status-annulee'}`}>
                            {l.is_active ? 'En ligne' : 'Hors ligne'}
                          </span>
                        </td>
                        <td>
                          <div className="row" style={{ gap: 6 }}>
                            <button className="btn btn-ghost btn-sm" onClick={() => setDraft({ ...l, is_active: l.is_active ? 1 : 0 })}>
                              Modifier
                            </button>
                            <button className="btn btn-ghost btn-sm" onClick={() => toggleListing(l)}>
                              {l.is_active ? 'Masquer' : 'Afficher'}
                            </button>
                            <button className="btn btn-danger btn-sm" onClick={() => removeListing(l)}>
                              Retirer
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === 'boutique' && (
        <section className="panel">
          <h2>Informations de la boutique</h2>
          <form className="form-grid" onSubmit={saveShop}>
            <div className="form-row two">
              <div className="field">
                <label htmlFor="shopName">Nom</label>
                <input id="shopName" required value={shopForm.name} onChange={(e) => setShopForm({ ...shopForm, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="shopCity">Ville</label>
                <input id="shopCity" value={shopForm.city} onChange={(e) => setShopForm({ ...shopForm, city: e.target.value })} />
              </div>
            </div>
            <div className="field">
              <label htmlFor="shopPhone">Téléphone</label>
              <input id="shopPhone" inputMode="tel" value={shopForm.phone} onChange={(e) => setShopForm({ ...shopForm, phone: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor="shopDesc">Description</label>
              <textarea
                id="shopDesc"
                value={shopForm.description}
                onChange={(e) => setShopForm({ ...shopForm, description: e.target.value })}
              />
            </div>
            <div>
              <button className="btn btn-primary">Enregistrer la boutique</button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
