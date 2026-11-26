import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { siteConfig } from '../../siteConfig.js';

const FutureRouteContext = createContext(null);

export function FutureRouteProvider({ children }) {
  const [activeNotice, setActiveNotice] = useState(null);

  const openNotice = useCallback((routeKey) => {
    const route = siteConfig.routes[routeKey];
    if (route) {
      setActiveNotice(route);
    }
  }, []);

  const closeNotice = useCallback(() => {
    setActiveNotice(null);
  }, []);

  useEffect(() => {
    if (!activeNotice) {
      return undefined;
    }

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        closeNotice();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeNotice, closeNotice]);

  return (
    <FutureRouteContext.Provider value={{ openNotice, closeNotice }}>
      {children}
      {activeNotice ? (
        <div
          className="route-notice-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeNotice();
            }
          }}
        >
          <div
            className="route-notice-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="route-notice-title"
          >
            <div className="route-notice-dialog__header">
              <span className="route-notice-dialog__badge">
                Prepared route: {activeNotice.path}
              </span>
              <button
                type="button"
                className="route-notice-dialog__close"
                onClick={closeNotice}
                aria-label="Close notice"
              >
                ×
              </button>
            </div>
            <h2 id="route-notice-title">{activeNotice.comingSoonTitle}</h2>
            <p>{activeNotice.comingSoonMessage}</p>
            <p className="route-notice-dialog__contact-note">
              Placeholder enquiry channel:{' '}
              <span>{siteConfig.contact.email}</span>
            </p>
            <div className="route-notice-dialog__actions">
              <button
                type="button"
                className="route-notice-dialog__confirm"
                onClick={closeNotice}
              >
                Return to Homepage
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </FutureRouteContext.Provider>
  );
}

export function useFutureRoute() {
  const context = useContext(FutureRouteContext);
  if (!context) {
    throw new Error('useFutureRoute must be used inside FutureRouteProvider.');
  }
  return context;
}
