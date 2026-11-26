import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <section className="foundation-status" aria-labelledby="not-found-title">
      <p className="foundation-status__eyebrow">Page not found</p>
      <h1 id="not-found-title">This route does not exist.</h1>
      <Link to="/">Return to the application status page</Link>
    </section>
  );
}
