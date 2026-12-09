import { Outlet } from 'react-router-dom';
import RouteSeoSync from '../common/RouteSeoSync.jsx';
import { FutureRouteProvider } from '../common/FutureRouteContext.jsx';
import OrderNowCTA from '../common/OrderNowCTA.jsx';

export default function AppLayout() {
  return (
    <FutureRouteProvider>
      <RouteSeoSync />
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <main id="main-content" className="app-shell font-sans">
        <Outlet />
      </main>
      <OrderNowCTA />
    </FutureRouteProvider>
  );
}
