import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { ListingCard } from '../components.jsx';

const TYPES = [
  { value: '', label: 'Tout' },
  { value: 'produit', label: 'Produits' },
  { value: 'service', label: 'Services' },
];

export default function Catalogue() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const q = params.get('q') || '';
  const type = params.get('type') || '';
  const category = params.get('category') || '';
  const shop = params.get('shop') || '';

  const queryString = useMemo(() => {
    const sp = new URLSearchParams();
    if (q) sp.set('q', q);
    if (type) sp.set('type', type);
    if (category) sp.set('category', category);
    if (shop) sp.set('shop', shop);
    return sp.toString();
  }, [q, type, category, shop]);

  useEffect(() => {
    api('/categories').then((d) => setCategories(d.categories || [])).catch(() => {});
  }, []);

  useEffect(() => {
    setLoading(true);
    setError('');
    api(`/catalog${queryString ? `?${queryString}` : ''}`)
      .then((d) => setItems(d.items || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [queryString]);

  const update = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const visibleCategories = categories.filter((c) => !type || c.type === type);

  return (
    <div className="container">
      <div className="page-title">
        <div className="eyebrow">Catalogue</div>
        <h1>Produits & services</h1>
        <p>Trouvez ce qu'il vous faut parmi {items.length} annonce(s) publiées sur KANDREVO.</p>
      </div>

      <form
        className="hero-search"
        style={{ background: '#fff', border: '1px solid var(--line)', boxShadow: 'var(--shadow-sm)', marginTop: 16 }}
        onSubmit={(e) => {
          e.preventDefault();
          update('q', new FormData(e.currentTarget).get('q')?.toString().trim() || '');
        }}
        role="search"
      >
        <input name="q" type="search" defaultValue={q} placeholder="Rechercher un produit ou un service…" aria-label="Rechercher" />
        <button className="btn btn-primary btn-sm" type="submit">
          Rechercher
        </button>
      </form>

      <div className="chip-row" style={{ marginTop: 16 }}>
        {TYPES.map((t) => (
          <button
            key={t.value}
            className={`chip ${type === t.value ? 'active' : ''}`}
            onClick={() => update('type', t.value)}
          >
            {t.label}
          </button>
        ))}
        {visibleCategories.map((c) => (
          <button
            key={`${c.category}-${c.type}`}
            className={`chip ${category === c.category ? 'active' : ''}`}
            onClick={() => update('category', category === c.category ? '' : c.category)}
          >
            {c.category} <small>{c.count}</small>
          </button>
        ))}
      </div>

      {(q || type || category || shop) && (
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="muted" style={{ fontSize: '0.85rem' }}>
            Filtres actifs : {[q && `« ${q} »`, type, category, shop && 'boutique sélectionnée'].filter(Boolean).join(' · ')}
          </span>
          <button className="btn btn-ghost btn-sm" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
            Réinitialiser
          </button>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      {loading ? (
        <div className="empty">Chargement du catalogue…</div>
      ) : items.length === 0 ? (
        <div className="empty">Aucun résultat. Essayez d'élargir votre recherche.</div>
      ) : (
        <div className="grid" style={{ paddingBottom: 16 }}>
          {items.map((item) => (
            <ListingCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
