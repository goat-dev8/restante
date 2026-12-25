import '@fontsource-variable/sofia-sans/index.css';
import '@fontsource-variable/sofia-sans-extra-condensed/index.css';
import '@fontsource/courier-prime/400.css';
import '@fontsource/courier-prime/700.css';
import './style.css';

import { MotionConfig } from 'framer-motion';
import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes } from 'react-router-dom';

import { Write } from './pages/Write';
import { Ink } from './paper/Ink';
import { PurseShelf } from './purse';

const Collect = lazy(() => import('./pages/Collect'));
const Sent = lazy(() => import('./pages/Sent'));

/** A horn, the old sign of the post, bent into an R. */
export function Horn() {
  return (
    <svg viewBox="0 0 48 40" aria-hidden fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M7 36V14a10 10 0 0 1 10-10h7a9.5 9.5 0 0 1 0 19H8" />
      <path d="M23 23l17 13" />
      <path d="M36.5 38.5l7-8.5" strokeWidth="4.2" />
    </svg>
  );
}

function Head() {
  return (
    <header className="head">
      <Link to="/" className="brand">
        <Horn /> Restante
      </Link>
      <nav className="ways" aria-label="Main">
        <NavLink to="/" end>
          Write
        </NavLink>
        <NavLink to="/collect">Collect</NavLink>
        <NavLink to="/sent">Sent</NavLink>
      </nav>
    </header>
  );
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
      <BrowserRouter>
        <PurseShelf>
          <Ink />
          <div className="edge" aria-hidden />
          <Head />
          <Suspense fallback={<main className="lost" />}>
            <Routes>
              <Route path="/" element={<Write />} />
              <Route path="/collect" element={<Collect />} />
              <Route path="/sent" element={<Sent />} />
              <Route path="*" element={<Lost />} />
            </Routes>
          </Suspense>
        </PurseShelf>
      </BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
