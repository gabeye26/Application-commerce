import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatPrice } from '../api.js';
import { useStore } from '../store.jsx';

export default function Panier() {
  const { cart, setQuantity, clearCart, cartTotal, user } = useStore();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    customerName: user?.name || '',
    customerPhone: user?.phone || '',
    address: '',
    city: '',
    note: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!user) {
      navigate('/connexion?next=/panier');
      return;
    }
    setError('');
    setBusy(true);
    try {
      const data = await api('/orders', {
        method: 'POST',
        body: { ...form, items: cart.map((l) => ({ listingId: l.listingId, quantity: l.quantity })) },
      });
      clearCart();
      navigate(`/espace?commande=${data.order.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (cart.length === 0) {
    return (
      <div className="container">
        <div className="page-title">
          <div className="eyebrow">Panier</div>
          <h1>Votre panier est vide</h1>
          <p>Ajoutez des produits ou des services depuis le catalogue pour passer commande.</p>
        </div>
        <Link to="/catalogue" className="btn btn-primary">
          Explorer le catalogue
        </Link>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="page-title">
        <div className="eyebrow">Panier</div>
        <h1>Votre commande</h1>
        <p>{cart.length} article(s) — total {formatPrice(cartTotal)}</p>
      </div>

      <div className="stack" style={{ paddingBottom: 20 }}>
        {cart.map((line) => (
          <div key={line.listingId} className="panel">
            <div className="row-between">
              <div>
                <Link to={`/annonce/${line.listingId}`}>
                  <strong>{line.title}</strong>
                </Link>
                <div className="muted" style={{ fontSize: '0.82rem' }}>
                  {line.shopName} · {formatPrice(line.price)} l'unité
                </div>
              </div>
              <div className="row">
                <div className="qty" role="group" aria-label={`Quantité pour ${line.title}`}>
                  <button onClick={() => setQuantity(line.listingId, line.quantity - 1)} aria-label="Diminuer">
                    −
                  </button>
                  <span>{line.quantity}</span>
                  <button
                    onClick={() => setQuantity(line.listingId, Math.min(line.stock || 99, line.quantity + 1))}
                    aria-label="Augmenter"
                  >
                    +
                  </button>
                </div>
                <strong style={{ color: 'var(--green)', minWidth: 92, textAlign: 'right' }}>
                  {formatPrice(line.price * line.quantity)}
                </strong>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setQuantity(line.listingId, 0)}
                  aria-label={`Retirer ${line.title}`}
                >
                  ✕
                </button>
              </div>
            </div>
          </div>
        ))}

        <div className="panel">
          <h3>Livraison</h3>
          {!user && (
            <div className="alert alert-info">
              Connectez-vous pour finaliser votre commande.{' '}
              <Link to="/connexion?next=/panier" className="link">
                Se connecter
              </Link>
            </div>
          )}
          {error && <div className="alert alert-error">{error}</div>}
          <form className="form-grid" onSubmit={submit}>
            <div className="form-row two">
              <div className="field">
                <label htmlFor="customerName">Nom complet</label>
                <input
                  id="customerName"
                  required
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                  autoComplete="name"
                />
              </div>
              <div className="field">
                <label htmlFor="customerPhone">Téléphone</label>
                <input
                  id="customerPhone"
                  required
                  inputMode="tel"
                  value={form.customerPhone}
                  onChange={(e) => setForm({ ...form, customerPhone: e.target.value })}
                  autoComplete="tel"
                  placeholder="+221 77 000 0000"
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="address">Adresse de livraison</label>
              <input
                id="address"
                required
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                autoComplete="street-address"
                placeholder="Quartier, rue, point de repère"
              />
            </div>
            <div className="form-row two">
              <div className="field">
                <label htmlFor="city">Ville</label>
                <input id="city" required value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor="note">Note (optionnel)</label>
                <input id="note" value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
              </div>
            </div>
            <div className="row-between">
              <strong style={{ fontSize: '1.1rem' }}>Total : {formatPrice(cartTotal)}</strong>
              <button className="btn btn-primary" disabled={busy || !user}>
                {busy ? 'Envoi…' : 'Valider la commande'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
