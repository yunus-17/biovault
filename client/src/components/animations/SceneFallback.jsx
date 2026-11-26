/**
 * Static optical fallback rendered exclusively when prefers-reduced-motion is
 * enabled or WebGL is unavailable.
 */
export default function SceneFallback() {
  return (
    <div className="scene-fallback" aria-hidden="true">
      <span className="scene-fallback__atmosphere" />
      <span className="scene-fallback__culture-set">
        <span className="scene-fallback__plate">
          <span className="scene-fallback__agar">
            <span className="scene-fallback__colony scene-fallback__colony--one" />
            <span className="scene-fallback__colony scene-fallback__colony--two" />
            <span className="scene-fallback__colony scene-fallback__colony--three" />
            <span className="scene-fallback__colony scene-fallback__colony--four" />
          </span>
        </span>
        <span className="scene-fallback__vial">
          <span className="scene-fallback__vial-cap" />
          <span className="scene-fallback__vial-body">
            <span className="scene-fallback__vial-liquid" />
            <span className="scene-fallback__vial-label" />
          </span>
        </span>
      </span>
    </div>
  );
}
