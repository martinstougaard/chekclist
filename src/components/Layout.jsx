import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useMyTasks } from '../lib/mytasks';

export default function Layout({ children }) {
  const { profile, isAdmin, isSupport, signOut } = useAuth();
  const { pathname } = useLocation();
  const { count } = useMyTasks(); // for support er der ingen provider, og standardværdien bruges
  const cls = (active) => (active ? 'active' : undefined);

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-inner">
          <Link to={isSupport ? '/henvendelser' : '/'} className="brand">
            <span className="brand-mark" aria-hidden="true">✓</span>
            <span>WMS Site-tjekliste</span>
          </Link>
          {isSupport ? (
            <nav className="nav">
              <Link to="/henvendelser" className={cls(pathname === '/henvendelser')}>Henvendelser</Link>
            </nav>
          ) : (
          <nav className="nav">
            <Link to="/" className={cls(pathname === '/' || (pathname.startsWith('/sites') && !/go-live$/.test(pathname)))}>
              Sites
            </Link>
            <Link to="/mine-opgaver" className={cls(pathname === '/mine-opgaver')}>
              Mine opgaver
              {count > 0 && <span className="nav-count" aria-label={`${count} åbne opgaver til dig`}>{count}</span>}
            </Link>
            <Link to="/henvendelser" className={cls(pathname === '/henvendelser')}>
              Henvendelser
            </Link>
            <Link to="/go-live" className={cls(/go-live$/.test(pathname))}>
              Go-live
            </Link>
            <Link to="/spoergsmaal" className={cls(pathname === '/spoergsmaal')}>
              Spørgsmål
            </Link>
            {isAdmin && (
              <Link to="/admin/opgaver" className={cls(pathname === '/admin/opgaver')}>
                Opgaver
              </Link>
            )}
            {isAdmin && (
              <Link to="/admin/brugere" className={cls(pathname === '/admin/brugere')}>
                Brugere
              </Link>
            )}
          </nav>
          )}
          <div className="topbar-user">
            <span className="topbar-name">{profile.name}</span>
            <Link to="/adgangskode" className="topbar-link">Adgangskode</Link>
            <button type="button" className="link-btn" onClick={signOut}>Log ud</button>
          </div>
        </div>
      </header>
      <main className="container">{children}</main>
    </div>
  );
}
