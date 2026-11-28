import { Link } from 'react-router-dom';
import { siteConfig } from '../../siteConfig.js';
import { useFutureRoute } from './FutureRouteContext.jsx';

/**
 * Reusable link for configurable routes (/about, /services, /gallery, /order).
 * Renders a real React Router <Link> once `implemented: true` in siteConfig,
 * and shows an accessible coming-soon notice otherwise to avoid 404 errors.
 */
export default function FutureRouteLink({
  routeKey,
  query,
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

  const search =
    query && typeof query === 'object'
      ? new URLSearchParams(
          Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== ''),
        ).toString()
      : '';
  const targetTo = search ? `${route.path}?${search}` : route.path;

  if (route.implemented) {
    return (
      <Link className={className} to={targetTo} onClick={onClick} {...rest}>
        {children}
      </Link>
    );
  }

  return (
    <a
      className={className}
      href={targetTo}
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
