import { Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components.jsx';
import { useStore } from './store.jsx';
import Home from './pages/Home.jsx';
import Catalogue from './pages/Catalogue.jsx';
import Annonce from './pages/Annonce.jsx';
import Panier from './pages/Panier.jsx';
import { Connexion, Inscription } from './pages/Auth.jsx';
import Espace from './pages/Espace.jsx';
import Vendeur from './pages/Vendeur.jsx';
import Admin from './pages/Admin.jsx';

function Loading() {
  return (
    <div className="container page-title">
      <div className="empty">Chargement…</div>
    </div>
  );
}

function Guard({ children, role }) {
  const { user, ready } = useStore();
  if (!ready) return <Loading />;
  if (!user) return <Navigate to="/connexion" replace />;
  if (role && user.role !== role) {
    return (
      <div className="container page-title">
        <div className="panel">
          <h1>Accès refusé</h1>
          <p>Cet espace est réservé {role === 'super_admin' ? 'au propriétaire de KANDREVO' : 'aux comptes vendeurs'}.</p>
          <a href="/" className="btn btn-primary">
            Retour à l'accueil
          </a>
        </div>
      </div>
    );
  }
  return children;
}

function NotFound() {
  return (
    <div className="container page-title">
      <div className="panel center">
        <div className="eyebrow">404</div>
        <h1>Page introuvable</h1>
        <p>Cette adresse n'existe pas ou plus.</p>
        <a href="/" className="btn btn-primary">
          Retour à l'accueil
        </a>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/catalogue" element={<Catalogue />} />
        <Route path="/annonce/:id" element={<Annonce />} />
        <Route path="/panier" element={<Panier />} />
        <Route path="/connexion" element={<Connexion />} />
        <Route path="/inscription" element={<Inscription />} />
        <Route
          path="/espace"
          element={
            <Guard>
              <Espace />
            </Guard>
          }
        />
        <Route
          path="/vendeur"
          element={
            <Guard role="vendeur">
              <Vendeur />
            </Guard>
          }
        />
        <Route
          path="/admin"
          element={
            <Guard role="super_admin">
              <Admin />
            </Guard>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Layout>
  );
}
