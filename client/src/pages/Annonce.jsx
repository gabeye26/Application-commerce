import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, formatPrice } from '../api.js';
import { TypeBadge } from '../components.jsx';
import { useStore } from '../store.jsx';

export default function Annonce() {
  const { id } = useParams();
  const [item, setItem] = useState(null);
  const [error, setError] = useState('');
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const { addToCart } = useStore();
  const navigate = useNavigate();

  useEffect(() => {
    setItem(null);
    setError('');
    setQty(1);
    api(`/catalog/${id}`)
      .then((d) => setItem(d.item))
      .catch((e) => setError(e.message));
  }, [id]);

  if (error) {
    return (
      <div className="container page-title">
        <div className="alert alert-error">{error}</div>
        <Link to="/catalogue" className="btn btn-ghost">
          Retour au catalogue
        </Link>
      </div>
    );
  }

  if (!item) {
    return (
      <div className="container page-title">
        <div className="empty">Chargement de l'annonce…</div>
      </div>
    );
  }

  const out = item.stock <= 0;

  return (
    <div className="container">
      <div className="page-title">
        <Link to="/catalogue" className="link">
          ← Catalogue
        </Link>
      </div>

      <div className="stack" style={{ paddingBottom: 16 }}>
        <div className="detail-thumb" aria-hidden="true">
          {item.title.slice(0, 2).toUpperCase()}
        </div>

        <div className="row">
          <TypeBadge type={item.type} />
          <span className="badge badge-status">{item.category}</span>
          {out && <span className="badge status-annulee">Épuisé</span>}
        </div>

        <h1 style={{ marginBottom: 0 }}>{item.title}</h1>
        <p style={{ margin: 0 }}>
          Vendu par <strong style={{ color: 'var(--ink)' }}>{item.shop_name}</strong>
          {item.shop_city ? ` · ${item.shop_city}` : ''}
        </p>

        <div className="price-xl">{formatPrice(item.price)}</div>

        <div className="panel">
          <h3>Description</h3>
          <p className="mb-0" style={{ whiteSpace: 'pre-line' }}>
            {item.description || 'Le vendeur n’a pas encore rédigé de description détaillée. Contactez-le via la commande pour préciser vos besoins.'}
          </p>
        </div>

        <div className="panel">
          <div className="row-between">
            <div>
              <strong style={{ display: 'block' }}>Quantité</strong>
              <span className="muted" style={{ fontSize: '0.82rem' }}>
                {out ? 'Stock épuisé' : `${item.stock} disponible(s)`}
              </span>
            </div>
            <div className="qty" role="group" aria-label="Quantité">
              <button onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="Diminuer">
                −
              </button>
              <span>{qty}</span>
              <button
                onClick={() => setQty((q) => Math.min(item.stock || 1, q + 1))}
                aria-label="Augmenter"
                disabled={out || qty >= item.stock}
              >
                +
              </button>
            </div>
          </div>
          <div className="row" style={{ marginTop: 14 }}>
            <button
              className="btn btn-primary"
              disabled={out}
              onClick={() => {
                addToCart(item, qty);
                setAdded(true);
              }}
            >
              {out ? 'Indisponible' : 'Ajouter au panier'}
            </button>
            <button
              className="btn btn-ghost"
              disabled={out}
              onClick={() => {
                addToCart(item, qty);
                navigate('/panier');
              }}
            >
              Commander maintenant
            </button>
          </div>
          {added && (
            <div className="alert alert-ok" style={{ marginTop: 12, marginBottom: 0 }}>
              Article ajouté au panier.{' '}
              <Link to="/panier" className="link">
                Voir le panier
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
