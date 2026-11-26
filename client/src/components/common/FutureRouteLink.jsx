import { Link } from 'react-router-dom';
import { siteConfig } from '../../siteConfig.js';
import { useFutureRoute } from './FutureRouteContext.jsx';

/**
 * Reusable link for configurable future routes (/about, /services, /gallery, /order).
 * Renders a real React Router <Link> once `implemented: true` in siteConfig,
 * and shows an accessible coming-soon notice otherwise to avoid 404 errors.
 */
export default function FutureRouteLink({
  routeKey,
  className = '',
  children,
  onClick,
  ...rest
}) {
  const { openNotice } = useFutureRoute();
  const route = siteConfig.routes[routeKey];

  if (!route) {
    return null;
  }

  if (route.implemented) {
    return (
      <Link className={className} to={route.path} onClick={onClick} {...rest}>
        {children}
      </Link>
    );
  }

  return (
    <a
      className={className}
      href={route.path}
      data-future-route={route.path}
      onClick={(event) => {
        event.preventDefault();
        if (onClick) {
          onClick(event);
        }
        openNotice(routeKey);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
