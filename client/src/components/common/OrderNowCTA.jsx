import FutureRouteLink from './FutureRouteLink.jsx';

/**
 * Persistent floating Order Now CTA rendered across the site shell.
 * Uses restrained static contrast without flashing or bouncing animations.
 */
export default function OrderNowCTA() {
  return (
    <div className="persistent-order-cta">
      <FutureRouteLink
        routeKey="order"
        className="persistent-order-cta__button"
        aria-label="Order Now — open order enquiry information"
      >
        <span className="persistent-order-cta__dot" aria-hidden="true" />
        <span>Order Now</span>
        <span aria-hidden="true">↗</span>
      </FutureRouteLink>
    </div>
  );
}
