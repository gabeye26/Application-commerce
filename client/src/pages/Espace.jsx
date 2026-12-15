import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, formatDate, formatPrice } from '../api.js';
import { StatusBadge } from '../components.jsx';
import { useStore } from '../store.jsx';

export default function Espace() {
  const { user, refreshSession, cartCount } = useStore();
  const [params] = useSearchParams();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ name: user?.name || '', phone: user?.phone || '' });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    api('/orders')
      .then((d) => setOrders(d.orders || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  useEffect(() => {
    if (user) setForm({ name: user.name || '', phone: user.phone || '' });
  }, [user]);

  const saveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api('/me', { method: 'PATCH', body: form });
      await refreshSession();
      setMessage('Profil mis à jour.');
    } catch (err) {
      setError(err.message);
    }
  };

  const justOrdered = Number(params.get('commande')) || 0;

  return (
    <div className="container">
      <div className="page-title">
        <div className="eyebrow">Espace client</div>
        <h1>Bonjour, {user?.name?.split(' ')[0] || 'vous'} 👋</h1>
        <p>
          Retrouvez ici vos commandes, votre suivi de livraison et vos informations personnelles.
          {cartCount > 0 && (
            <>
              {' '}
              <Link to="/panier" className="link">
                Panier : {cartCount} article(s)
              </Link>
            </>
          )}
        </p>
      </div>

      {justOrdered > 0 && (
        <div className="alert alert-ok">
          Merci ! Votre commande n° {justOrdered} a bien été enregistrée. Le vendeur va la confirmer.
        </div>
      )}
      {error && <div className="alert alert-error">{error}</div>}

      <div className="stat-grid" style={{ marginBottom: 18 }}>
        <div className="stat">
          <span>Commandes</span>
          <strong>{orders.length}</strong>
          <small>depuis la création du compte</small>
        </div>
        <div className="stat">
          <span>En cours</span>
          <strong>{orders.filter((o) => !['livree', 'annulee'].includes(o.status)).length}</strong>
          <small>à suivre</small>
        </div>
        <div className="stat">
          <span>Total dépensé</span>
          <strong>{formatPrice(orders.filter((o) => o.status !== 'annulee').reduce((s, o) => s + o.total, 0))}</strong>
          <small>hors commandes annulées</small>
        </div>
        <div className="stat">
          <span>Livrées</span>
          <strong>{orders.filter((o) => o.status === 'livree').length}</strong>
          <small>commandes reçues</small>
        </div>
      </div>

      <section className="stack">
        <h2>Mes commandes</h2>
        {loading ? (
          <div className="empty">Chargement de vos commandes…</div>
        ) : orders.length === 0 ? (
          <div className="empty">
            Aucune commande pour le moment.{' '}
            <Link to="/catalogue" className="link">
              Découvrir le catalogue
            </Link>
          </div>
        ) : (
          orders.map((order) => (
            <article key={order.id} className="panel">
              <div className="row-between">
                <div>
                  <strong>Commande n° {order.id}</strong>
                  <div className="muted" style={{ fontSize: '0.82rem' }}>
                    {formatDate(order.created_at)} · {order.city}
                  </div>
                </div>
                <div className="row">
                  <StatusBadge status={order.status} />
                  <strong style={{ color: 'var(--green)' }}>{formatPrice(order.total)}</strong>
                </div>
              </div>
              <div className="table-wrap" style={{ marginTop: 10 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Article</th>
                      <th>Qté</th>
                      <th>Prix</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Link to={`/annonce/${item.listing_id}`}>{item.title}</Link>
                        </td>
                        <td>{item.quantity}</td>
                        <td>{formatPrice(item.unit_price * item.quantity)}</td>
                        <td>
                          <StatusBadge status={item.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="muted" style={{ fontSize: '0.82rem', marginTop: 8 }}>
                Livraison : {order.address}, {order.city} · {order.customer_phone}
                {order.note ? ` · Note : ${order.note}` : ''}
              </div>
            </article>
          ))
        )}
      </section>

      <section className="stack" style={{ marginTop: 22 }}>
        <h2>Mes informations</h2>
        <div className="panel">
          {message && <div className="alert alert-ok">{message}</div>}
          <form className="form-grid" onSubmit={saveProfile}>
            <div className="form-row two">
              <div className="field">
                <label htmlFor="name">Nom complet</label>
                <input id="name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="phone">Téléphone</label>
                <input id="phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} inputMode="tel" />
              </div>
            </div>
            <div className="field">
              <label>Adresse e-mail</label>
              <input value={user?.email || ''} disabled />
              <span className="field-hint">L'e-mail sert d'identifiant de connexion.</span>
            </div>
            <div>
              <button className="btn btn-primary">Enregistrer</button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
}
