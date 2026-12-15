import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../store.jsx';

function homeFor(user) {
  if (!user) return '/';
  if (user.role === 'super_admin') return '/admin';
  if (user.role === 'vendeur') return '/vendeur';
  return '/espace';
}

export function Connexion() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { login } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await login(email, password);
      navigate(params.get('next') || homeFor(user));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: 520 }}>
      <div className="page-title">
        <div className="eyebrow">Bon retour</div>
        <h1>Connexion</h1>
        <p>Accédez à votre espace client, vendeur ou propriétaire.</p>
      </div>
      <div className="panel">
        {error && <div className="alert alert-error">{error}</div>}
        <form className="form-grid" onSubmit={submit}>
          <div className="field">
            <label htmlFor="email">Adresse e-mail</label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="vous@exemple.com"
            />
          </div>
          <div className="field">
            <label htmlFor="password">Mot de passe</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>
        <p className="center" style={{ marginTop: 14, marginBottom: 0, fontSize: '0.9rem' }}>
          Pas encore de compte ?{' '}
          <Link to="/inscription" className="link">
            Créer un compte
          </Link>
        </p>
      </div>
    </div>
  );
}

export function Inscription() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { register } = useStore();
  const [role, setRole] = useState(params.get('role') === 'vendeur' ? 'vendeur' : 'client');
  const [form, setForm] = useState({ name: '', email: '', password: '', phone: '', shopName: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const user = await register({ ...form, role });
      navigate(params.get('next') || homeFor(user));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: 560 }}>
      <div className="page-title">
        <div className="eyebrow">Rejoindre KANDREVO</div>
        <h1>Créer un compte</h1>
        <p>Choisissez votre profil : client pour commander, vendeur pour vendre.</p>
      </div>

      <div className="chip-row">
        <button type="button" className={`chip ${role === 'client' ? 'active' : ''}`} onClick={() => setRole('client')}>
          Je commande (client)
        </button>
        <button type="button" className={`chip ${role === 'vendeur' ? 'active' : ''}`} onClick={() => setRole('vendeur')}>
          Je vends (vendeur)
        </button>
      </div>

      <div className="panel">
        {error && <div className="alert alert-error">{error}</div>}
        <form className="form-grid" onSubmit={submit}>
          <div className="field">
            <label htmlFor="name">Nom complet</label>
            <input id="name" autoComplete="name" required value={form.name} onChange={set('name')} />
          </div>
          <div className="form-row two">
            <div className="field">
              <label htmlFor="email">Adresse e-mail</label>
              <input id="email" type="email" autoComplete="email" required value={form.email} onChange={set('email')} />
            </div>
            <div className="field">
              <label htmlFor="phone">Téléphone (optionnel)</label>
              <input id="phone" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} />
            </div>
          </div>
          <div className="field">
            <label htmlFor="password">Mot de passe</label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={form.password}
              onChange={set('password')}
              placeholder="8 caractères minimum"
            />
            <span className="field-hint">Utilisez au moins 8 caractères.</span>
          </div>
          {role === 'vendeur' && (
            <div className="field">
              <label htmlFor="shopName">Nom de la boutique</label>
              <input id="shopName" required value={form.shopName} onChange={set('shopName')} placeholder="ex. Atelier KANDREVO" />
            </div>
          )}
          <button className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Création du compte…' : role === 'vendeur' ? 'Créer ma boutique' : 'Créer mon compte'}
          </button>
        </form>
        <p className="center" style={{ marginTop: 14, marginBottom: 0, fontSize: '0.9rem' }}>
          Déjà inscrit ?{' '}
          <Link to="/connexion" className="link">
            Se connecter
          </Link>
        </p>
      </div>
    </div>
  );
}
