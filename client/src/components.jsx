import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { useStore } from './store.jsx';

export function Logo({ compact = false }) {
  return (
    <Link to="/" className="logo" aria-label="KANDREVO, retour à l'accueil">
      <span className="logo-mark" aria-hidden="true">
        <svg viewBox="0 0 64 64" width="26" height="26">
          <path d="M18 14h9v15.5L40.5 14H51L36.8 30.6 51.6 50H41L30.2 34.4 27 37.8V50h-9V14Z" fill="#F4F1E8" />
          <circle cx="47" cy="18" r="4.5" fill="#E0A458" />
        </svg>
      </span>
      <span>
        <span className="logo-word">
          KAND<span>REVO</span>
        </span>
        {!compact && <span className="logo-tag">Commerce & services</span>}
      </span>
    </Link>
  );
}

const STATUS_LABELS = {
  en_attente: 'En attente',
  confirmee: 'Confirmée',
  expediee: 'Expédiée',
  livree: 'Livrée',
  annulee: 'Annulée',
};

export function StatusBadge({ status }) {
  return <span className={`badge badge-status status-${status}`}>{STATUS_LABELS[status] || status}</span>;
}

export function TypeBadge({ type }) {
  return <span className={`badge badge-${type}`}>{type === 'service' ? 'Service' : 'Produit'}</span>;
}

export function ListingCard({ item }) {
  const { addToCart } = useStore();
  const out = item.stock <= 0;
  return (
    <article className="card listing-card">
      <Link to={`/annonce/${item.id}`} aria-label={item.title}>
        <div className="listing-thumb" aria-hidden="true">
          <TypeBadge type={item.type} />
          {item.title.slice(0, 2).toUpperCase()}
        </div>
      </Link>
      <div className="listing-body">
        <Link to={`/annonce/${item.id}`}>
          <h3>{item.title}</h3>
        </Link>
        <span className="listing-shop">
          {item.shop_name} · {item.shop_city || item.category}
        </span>
        <div className="listing-price">
          <span>{formatPrice(item.price)}</span>
          <button
            className="btn btn-primary btn-sm"
            disabled={out}
            onClick={() => addToCart(item)}
            aria-label={`Ajouter ${item.title} au panier`}
          >
            {out ? 'Épuisé' : '+'}
          </button>
        </div>
      </div>
    </article>
  );
}

import { formatPrice } from './api.js';

export function Layout({ children }) {
  const { user, cartCount, logout } = useStore();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as const });
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const roleLink =
    user?.role === 'super_admin'
      ? { to: '/admin', label: 'Propriétaire' }
      : user?.role === 'vendeur'
        ? { to: '/vendeur', label: 'Espace vendeur' }
        : { to: '/espace', label: 'Mon espace' };

  return (
    <div className="app">
      <header className="site-header">
        <div className="container">
          <Logo />
          <nav className="nav-desktop" aria-label="Navigation principale">
            <NavLink to="/" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`} end>
              Accueil
            </NavLink>
            <NavLink to="/catalogue" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              Catalogue
            </NavLink>
            <NavLink to="/catalogue?type=service" className="nav-link">
              Services
            </NavLink>
            {user && (
              <NavLink to={roleLink.to} className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
                {roleLink.label}
              </NavLink>
            )}
          </nav>
          <div className="nav-actions">
            <Link to="/panier" className="btn btn-ghost btn-sm" aria-label="Panier">
              Panier
              {cartCount > 0 && <strong style={{ color: 'var(--gold)' }}>{cartCount}</strong>}
            </Link>
            {user ? (
              <button className="btn btn-ghost btn-sm hide-mobile" onClick={handleLogout}>
                Déconnexion
              </button>
            ) : (
              <Link to="/connexion" className="btn btn-primary btn-sm">
                Connexion
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="app-main">{children}</main>

      <footer className="site-footer">
        <div className="container">
          <div className="row-between">
            <Logo compact />
            <span>© {new Date().getFullYear()} KANDREVO. Tous droits réservés.</span>
          </div>
          <div className="row">
            <Link to="/catalogue">Catalogue</Link>
            <Link to="/catalogue?type=service">Services</Link>
            <Link to="/inscription?role=vendeur">Devenir vendeur</Link>
            <Link to="/connexion">Connexion</Link>
          </div>
        </div>
      </footer>

      <nav className="bottom-nav" aria-label="Navigation mobile">
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="M3 10.5 12 3l9 7.5V21H3z" />
          </svg>
          Accueil
        </NavLink>
        <NavLink to="/catalogue" className={({ isActive }) => (isActive ? 'active' : '')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="3" width="7" height="7" rx="1.5" />
            <rect x="14" y="3" width="7" height="7" rx="1.5" />
            <rect x="3" y="14" width="7" height="7" rx="1.5" />
            <rect x="14" y="14" width="7" height="7" rx="1.5" />
          </svg>
          Catalogue
        </NavLink>
        <NavLink to="/panier" className={({ isActive }) => (isActive ? 'active' : '')}>
          <span style={{ position: 'relative' }}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M6 7h12l-1 12H7L6 7Z" />
              <path d="M9 7a3 3 0 0 1 6 0" />
            </svg>
            {cartCount > 0 && <span className="dot">{cartCount}</span>}
          </span>
          Panier
        </NavLink>
        <NavLink to={user ? roleLink.to : '/connexion'} className={({ isActive }) => (isActive ? 'active' : '')}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="12" cy="8" r="3.5" />
            <path d="M4.5 20c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
          </svg>
          {user ? 'Mon espace' : 'Compte'}
        </NavLink>
      </nav>
    </div>
  );
}
