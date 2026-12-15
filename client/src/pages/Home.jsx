import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, formatPrice } from '../api.js';
import { ListingCard } from '../components.jsx';
import { useStore } from '../store.jsx';

const STEPS = [
  { n: '01', title: 'Explorez le catalogue', text: 'Parcourez des produits et des services proposés par des vendeurs vérifiés.' },
  { n: '02', title: 'Commandez en quelques clics', text: 'Ajoutez au panier, indiquez votre adresse et validez votre commande.' },
  { n: '03', title: 'Suivez votre livraison', text: 'Le vendeur met à jour le statut et vous suivez tout depuis votre espace client.' },
];

export default function Home() {
  const [items, setItems] = useState([]);
  const [categories, setCategories] = useState([]);
  const [shops, setShops] = useState([]);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const { user } = useStore();

  useEffect(() => {
    api('/catalog').then((d) => setItems(d.items || [])).catch(() => {});
    api('/categories').then((d) => setCategories(d.categories || [])).catch(() => {});
    api('/shops').then((d) => setShops(d.shops || [])).catch(() => {});
  }, []);

  const products = items.filter((i) => i.type === 'produit');
  const services = items.filter((i) => i.type === 'service');
  const featured = items.slice(0, 8);

  const search = (e) => {
    e.preventDefault();
    navigate(query.trim() ? `/catalogue?q=${encodeURIComponent(query.trim())}` : '/catalogue');
  };

  return (
    <>
      <section className="hero">
        <div className="container">
          <span className="hero-eyebrow">Plateforme de commerce & de services</span>
          <h1>
            Vos achats et vos projets, <em>réunis</em> en un seul lieu.
          </h1>
          <p>
            KANDREVO met en relation clients et vendeurs : produits du quotidien, créations locales et services
            professionnels, commandés depuis votre téléphone en toute simplicité.
          </p>
          <div className="hero-cta">
            <Link to="/catalogue" className="btn btn-gold">
              Découvrir le catalogue
            </Link>
            <Link to={user ? '/' : '/inscription?role=vendeur'} className="btn btn-ghost">
              Ouvrir ma boutique
            </Link>
          </div>

          <form className="hero-search" onSubmit={search} role="search">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher un produit, un service, une boutique…"
              aria-label="Rechercher dans le catalogue"
            />
            <button type="submit" className="btn btn-primary btn-sm">
              Rechercher
            </button>
          </form>

          <div className="hero-stats">
            <div className="hero-stat">
              <strong>{items.length}</strong>
              <span>Annonces en ligne</span>
            </div>
            <div className="hero-stat">
              <strong>{shops.length}</strong>
              <span>Boutiques partenaires</span>
            </div>
            <div className="hero-stat">
              <strong>{categories.length}</strong>
              <span>Catégories</span>
            </div>
          </div>
        </div>
      </section>

      <div className="container">
        <section className="section">
          <div className="eyebrow">Explorer</div>
          <div className="section-head">
            <h2>Parcourir par catégorie</h2>
          </div>
          <div className="chip-row">
            <Link to="/catalogue" className="chip active">
              Tout
            </Link>
            <Link to="/catalogue?type=produit" className="chip">
              Produits <small>{products.length}</small>
            </Link>
            <Link to="/catalogue?type=service" className="chip">
              Services <small>{services.length}</small>
            </Link>
            {categories.slice(0, 10).map((c) => (
              <Link key={`${c.category}-${c.type}`} to={`/catalogue?category=${encodeURIComponent(c.category)}`} className="chip">
                {c.category} <small>{c.count}</small>
              </Link>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="eyebrow">Sélection</div>
          <div className="section-head">
            <h2>Nouveautés sur KANDREVO</h2>
            <Link to="/catalogue" className="link">
              Voir tout
            </Link>
          </div>
          {featured.length === 0 ? (
            <div className="empty">Le catalogue se remplit. Revenez très vite !</div>
          ) : (
            <div className="grid">
              {featured.map((item) => (
                <ListingCard key={item.id} item={item} />
              ))}
            </div>
          )}
        </section>

        <section className="section">
          <div className="eyebrow">Boutiques</div>
          <div className="section-head">
            <h2>Vendeurs présents</h2>
          </div>
          <div className="grid">
            {shops.slice(0, 4).map((s) => (
              <Link key={s.id} to={`/catalogue?shop=${s.id}`} className="card" style={{ padding: 16 }}>
                <h3>{s.name}</h3>
                <p style={{ margin: 0, fontSize: '0.85rem' }}>{s.city || 'En ligne'}</p>
                <p style={{ margin: '6px 0 0', fontSize: '0.8rem' }}>{s.listings} annonce(s)</p>
              </Link>
            ))}
          </div>
        </section>

        <section className="section">
          <div className="eyebrow">Comment ça marche</div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
            {STEPS.map((s) => (
              <div key={s.n} className="panel">
                <div className="eyebrow">{s.n}</div>
                <h3>{s.title}</h3>
                <p className="mb-0">{s.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="section" style={{ paddingBottom: 20 }}>
          <div className="panel" style={{ background: 'linear-gradient(135deg, #0f3d2e, #1d6b50)', color: '#fff' }}>
            <div className="row-between">
              <div style={{ maxWidth: 520 }}>
                <h2 style={{ color: '#fff' }}>Vous avez des produits ou des compétences à vendre ?</h2>
                <p style={{ color: 'rgba(255,255,255,0.82)' }}>
                  Créez votre espace vendeur en deux minutes et publiez vos premières annonces. Prix indicatif moyen{' '}
                  {items.length ? formatPrice(Math.round(items.reduce((s, i) => s + i.price, 0) / items.length)) : '—'}.
                </p>
              </div>
              <Link to="/inscription?role=vendeur" className="btn btn-gold">
                Devenir vendeur
              </Link>
            </div>
          </div>
        </section>
      </div>
    </>
  );
}
