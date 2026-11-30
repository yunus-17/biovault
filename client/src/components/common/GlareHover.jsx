export function GlareHover({
  children,
  className = '',
  duration = 600,
}) {
  return (
    <div
      className={`bv-glare-hover relative overflow-hidden ${className}`}
      style={{ '--bv-glare-duration': `${duration}ms` }}
    >
      <div className="bv-glare-hover__beam" aria-hidden="true" />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
}

export default GlareHover;
