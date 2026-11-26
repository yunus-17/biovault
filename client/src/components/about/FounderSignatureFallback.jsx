import { useEffect, useId, useRef } from 'react';

/**
 * Temporary local fallback for `@reactbits-starter/signature-tw`
 * (React Bits Pro Signature requires REACTBITS_LICENSE_KEY).
 * Renders custom handwritten SVG strokes per founder with fountain-pen styling,
 * supporting mode="play", pen="fountain", autoplay, speed, name, role, inkColor,
 * surfaceColor, and onComplete.
 */
const FOUNDER_STROKES = {
  ankitha: {
    viewBox: '0 0 340 120',
    paths: [
      // Stylized handwritten "Ankitha"
      'M 24 88 C 34 44, 46 22, 52 22 C 58 22, 58 64, 60 88 M 31 64 C 44 60, 56 58, 66 58',
      'M 72 84 C 75 66, 80 54, 86 54 C 92 54, 92 84, 98 84 C 104 84, 110 42, 114 26 C 115 48, 114 70, 115 84 M 115 68 C 122 58, 130 52, 134 54 C 126 62, 120 68, 118 70 C 124 74, 131 82, 138 82',
      'M 146 60 C 147 70, 147 78, 149 82 M 147 45 A 1.5 1.5 0 1 1 147.1 45',
      'M 162 30 C 161 52, 160 72, 163 82 M 153 54 C 163 52, 173 50, 180 50',
      'M 184 26 C 183 50, 182 70, 184 82 C 188 64, 196 54, 202 54 C 208 54, 207 82, 214 82 C 222 82, 228 60, 234 56 C 226 56, 220 68, 222 78 C 225 84, 234 76, 238 64 C 239 74, 241 82, 248 80',
      // Stylized "M" + underline flourish
      'M 262 84 C 266 54, 270 30, 274 30 C 278 30, 282 62, 285 68 C 290 58, 296 32, 302 32 C 306 32, 308 66, 312 82',
      'M 28 98 C 108 92, 212 90, 314 94',
    ],
  },
  janani: {
    viewBox: '0 0 320 120',
    paths: [
      // Stylized handwritten "Janani"
      'M 42 32 C 62 28, 86 24, 102 24 M 76 26 C 74 52, 72 82, 62 96 C 54 106, 40 100, 42 86',
      'M 94 64 C 86 64, 80 74, 82 82 C 84 88, 94 84, 100 72 C 101 80, 104 86, 110 82',
      'M 118 82 C 120 66, 124 56, 130 56 C 136 56, 137 82, 144 82',
      'M 164 62 C 156 62, 150 72, 152 80 C 154 86, 164 82, 170 70 C 171 78, 174 84, 180 80',
      'M 188 80 C 190 64, 195 54, 201 54 C 207 54, 208 80, 216 80 C 222 80, 228 66, 232 58 C 232 68, 233 78, 238 80',
      'M 232 42 A 1.5 1.5 0 1 1 232.1 42',
      // Underline flourish
      'M 46 96 C 118 90, 198 88, 266 93',
    ],
  },
};

export default function FounderSignatureFallback({
  founderKey = 'ankitha',
  mode = 'play',
  pen = 'fountain',
  autoplay = true,
  speed = 1,
  frame = true,
  line = true,
  name,
  role,
  inkColor = '#F5F2F8',
  surfaceColor = 'rgba(81, 55, 91, 0.22)',
  onComplete,
  className = '',
}) {
  const uid = useId();
  const completedRef = useRef(false);
  const strokeSpec = FOUNDER_STROKES[founderKey] || FOUNDER_STROKES.ankitha;
  const totalDurationMs = Math.round(1900 / Math.max(0.4, speed));

  useEffect(() => {
    completedRef.current = false;
    if (mode !== 'play' || !autoplay) return undefined;

    const timer = window.setTimeout(() => {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete?.();
      }
    }, totalDurationMs);

    return () => window.clearTimeout(timer);
  }, [autoplay, founderKey, mode, onComplete, totalDurationMs]);

  const strokeWidth = pen === 'fountain' ? 2.6 : 2;
  const perStrokeSec = (totalDurationMs / 1000 / strokeSpec.paths.length).toFixed(2);

  return (
    <div
      className={`founder-signature ${frame ? 'founder-signature--framed' : ''} ${className}`}
      style={{ backgroundColor: surfaceColor }}
      aria-label={name ? `${name} handwritten signature` : 'Founder signature'}
    >
      <svg
        viewBox={strokeSpec.viewBox}
        className="w-full h-28 md:h-32 overflow-visible"
        role="img"
        aria-hidden="true"
      >
        {strokeSpec.paths.map((d, index) => {
          const delaySec = (index * Number(perStrokeSec) * 0.72).toFixed(2);
          return (
            <path
              key={`${uid}-${index}`}
              d={d}
              fill="none"
              stroke={inkColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeLinejoin="round"
              pathLength="100"
              className={mode === 'play' && autoplay ? 'founder-signature__stroke' : ''}
              style={
                mode === 'play' && autoplay
                  ? {
                      strokeDasharray: 100,
                      strokeDashoffset: 100,
                      animation: `bvSignatureDraw ${perStrokeSec}s cubic-bezier(0.35, 0, 0.25, 1) ${delaySec}s forwards`,
                    }
                  : undefined
              }
            />
          );
        })}
      </svg>

      {line ? <div className="h-px w-full bg-[#AE9ABB]/30 mt-2 mb-3" aria-hidden="true" /> : null}

      {(name || role) && (
        <div className="flex items-baseline justify-between gap-2 text-xs text-[#AE9ABB]">
          {name ? <span className="font-medium tracking-wide">{name}</span> : null}
          {role ? <span className="uppercase tracking-[0.16em] text-[10px]">{role}</span> : null}
        </div>
      )}
    </div>
  );
}
