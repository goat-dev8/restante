import '@fontsource-variable/sofia-sans/index.css';
import '@fontsource-variable/sofia-sans-extra-condensed/index.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import './style.css';

import { MotionConfig } from 'framer-motion';
import { Component, StrictMode, lazy, Suspense, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router-dom';

import { Write } from './pages/Write';
import { Ink } from './paper/Ink';
import { base, practice } from './lib/world';
import { PurseShelf } from './purse';
import { Waiting } from './Waiting';

const Collect = lazy(() => import('./pages/Collect'));
const Sent = lazy(() => import('./pages/Sent'));
const One = lazy(() => import('./pages/One'));
const Many = lazy(() => import('./pages/Many'));
const RoundPage = lazy(() => import('./pages/Round'));
const Invoice = lazy(() => import('./pages/Invoice'));
const CardPage = lazy(() => import('./pages/CardPage'));

/** A horn, the old sign of the post, bent into an R. */
export function Horn() {
  return (
    <svg
      viewBox="0 0 48 40"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 36V14a10 10 0 0 1 10-10h7a9.5 9.5 0 0 1 0 19H8" />
      <path d="M23 23l17 13" />
      <path d="M36.5 38.5l7-8.5" strokeWidth="4.2" />
    </svg>
  );
}

function Head() {
  return (
    <header className="head">
      <Link to="/" className="brand" aria-label="Restante">
        <Horn /> <span>Restante</span>
      </Link>
      <nav className="ways" aria-label="Main">
        <NavLink to="/" end>
          Write
        </NavLink>
        <NavLink to="/invoice">Invoice</NavLink>
        <NavLink to="/card">Card</NavLink>
        <NavLink to="/collect">Collect</NavLink>
        <NavLink to="/sent">Sent</NavLink>
      </nav>
    </header>
  );
}

function Practice() {
  return (
    <aside className="practice" aria-label="Practice office">
      <b>Practice office.</b> Anybody can be the owner of anything here. <a href="/">Leave</a>
    </aside>
  );
}

/** A page is fetched when it is opened. Without a connection, or after we changed the site, that can fail. */
class Net extends Component<{ children: ReactNode }, { torn: boolean }> {
  override state = { torn: false };
  static getDerivedStateFromError = () => ({ torn: true });
  override render() {
    if (!this.state.torn) return this.props.children;
    return (
      <main className="lost">
        <span className="rubber">Torn on the way</span>
        <h1>This page did not arrive.</h1>
        <p>Your letters are safe. Check your connection and open it again.</p>
        <button type="button" className="label is-red" onClick={() => location.reload()}>
          Open it again
        </button>
      </main>
    );
  }
}

function Lost() {
  return (
    <main className="lost">
      <span className="rubber">Address unknown</span>
      <h1>There is no page here.</h1>
      <Link className="label is-red" to="/">
        Write an envelope
      </Link>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter basename={base || undefined}>
        <PurseShelf>
          <Ink />
          <div className="edge" aria-hidden />
          <Head />
          {practice && <Practice />}
          <Waiting />
          <Net>
            <Suspense fallback={<main className="lost" />}>
              <Routes>
                <Route path="/" element={<Write />} />
                <Route path="/collect" element={<Collect />} />
                <Route path="/sent" element={<Sent />} />
                <Route path="/letter/:name/:number" element={<One />} />
                <Route path="/many" element={<Many />} />
                <Route path="/round" element={<RoundPage />} />
                <Route path="/invoice" element={<Invoice />} />
                <Route path="/card" element={<CardPage />} />
                <Route path="*" element={<Lost />} />
              </Routes>
            </Suspense>
          </Net>
        </PurseShelf>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
