import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import './StrokeText.css';

gsap.registerPlugin(ScrollTrigger);

/**
 * StrokeText — SVG stroke-draw + wipe-fill animated heading component.
 * Uses identical SVG text/tspan structure and coordinates for both stroke and
 * fill layers so there is zero kerning drift or ghosting.
 */
export default function StrokeText({
  text = 'Services We Provide',
  strokeColor = '#513758',
  fillColor = '#201827',
  strokeWidth = 1.4,
  drawDuration = 1.6,
  fillDelay = 0.2,
  stagger = 0.05,
  ease = 'power2.out',
  trigger = 'mount',
  fillMode = 'wipe',
  wipeFrom = 'left',
  fontSize = 88,
  fontWeight = 700,
  letterSpacing = -2,
  hoverRedraw = true,
  shadow = false,
  fontFamily = 'Cormorant Garamond',
  className = '',
  id,
}) {
  const uid = useId().replace(/:/g, '');
  const clipId = `bv-stroke-clip-${uid}`;
  const containerRef = useRef(null);
  const strokeMeasureRef = useRef(null);
  const clipRectRef = useRef(null);
  const animCtxRef = useRef(null);
  const isAnimatingRef = useRef(false);

  const [reducedMotion, setReducedMotion] = useState(false);
  const [responsiveFontSize, setResponsiveFontSize] = useState(fontSize);
  const [box, setBox] = useState({ x: -420, y: -72, width: 840, height: 100 });

  const words = String(text || '').trim().split(/\s+/);

  // Track prefers-reduced-motion
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  // Compute responsive font size & measure exact SVG getBBox()
  const measureLayout = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    let targetSize = fontSize;
    if (width < 400) {
      targetSize = Math.min(fontSize, 38);
    } else if (width < 480) {
      targetSize = Math.min(fontSize, 42);
    } else if (width < 768) {
      targetSize = Math.min(fontSize, 52);
    } else if (width < 1024) {
      targetSize = Math.min(fontSize, 64);
    }
    setResponsiveFontSize(targetSize);

    requestAnimationFrame(() => {
      const textEl = strokeMeasureRef.current;
      if (!textEl) return;
      try {
        const bbox = textEl.getBBox();
        if (bbox.width > 0 && bbox.height > 0) {
          const padX = Math.ceil(strokeWidth * 3 + 6);
          const padY = Math.ceil(strokeWidth * 3 + 6);
          setBox({
            x: bbox.x - padX,
            y: bbox.y - padY,
            width: Math.ceil(bbox.width + padX * 2),
            height: Math.ceil(bbox.height + padY * 2),
          });
        }
      } catch {
        // Ignore getBBox errors if element is not rendered
      }
    });
  }, [fontSize, strokeWidth]);

  useEffect(() => {
    measureLayout();
    let active = true;
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (active) measureLayout();
      });
    }

    const observer =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => measureLayout())
        : null;
    if (observer && containerRef.current) {
      observer.observe(containerRef.current);
    }

    return () => {
      active = false;
      observer?.disconnect();
    };
  }, [measureLayout, text]);

  const runAnimation = useCallback(() => {
    const container = containerRef.current;
    const clipRect = clipRectRef.current;
    if (!container) return;

    const strokeWords = container.querySelectorAll('[data-stroke-word]');

    if (reducedMotion) {
      strokeWords.forEach((el) => {
        el.style.strokeDasharray = 'none';
        el.style.strokeDashoffset = '0';
      });
      if (clipRect) {
        clipRect.setAttribute('x', String(box.x));
        clipRect.setAttribute('y', String(box.y));
        clipRect.setAttribute('width', String(box.width));
        clipRect.setAttribute('height', String(box.height));
      }
      return;
    }

    animCtxRef.current?.revert();
    isAnimatingRef.current = true;

    animCtxRef.current = gsap.context(() => {
      strokeWords.forEach((el) => {
        let len = 600;
        try {
          if (typeof el.getComputedTextLength === 'function') {
            len = Math.max(280, el.getComputedTextLength() * 3.5);
          }
        } catch {
          len = 600;
        }
        el.style.strokeDasharray = `${len}`;
        el.style.strokeDashoffset = `${len}`;
      });

      const tlConfig =
        trigger === 'scroll'
          ? {
              scrollTrigger: {
                trigger: container,
                start: 'top 85%',
                once: true,
              },
            }
          : {};

      const tl = gsap.timeline({
        ...tlConfig,
        onComplete: () => {
          isAnimatingRef.current = false;
        },
      });

      tl.to(strokeWords, {
        strokeDashoffset: 0,
        duration: drawDuration,
        stagger: Math.max(stagger, 0.08),
        ease,
      });

      if (clipRect && fillMode === 'wipe') {
        const fromVars =
          wipeFrom === 'right'
            ? { attr: { x: box.x + box.width, width: 0, y: box.y, height: box.height } }
            : wipeFrom === 'top'
              ? { attr: { x: box.x, width: box.width, y: box.y, height: 0 } }
              : { attr: { x: box.x, width: 0, y: box.y, height: box.height } };

        gsap.set(clipRect, fromVars);
        tl.to(
          clipRect,
          {
            attr: { x: box.x, y: box.y, width: box.width, height: box.height },
            duration: Math.max(0.5, drawDuration * 0.55),
            ease: 'power2.out',
          },
          `>-${Math.max(0, drawDuration * 0.35 - fillDelay)}`,
        );
      }
    }, containerRef);
  }, [
    box.height,
    box.width,
    box.x,
    box.y,
    drawDuration,
    ease,
    fillDelay,
    fillMode,
    reducedMotion,
    stagger,
    trigger,
    wipeFrom,
  ]);

  useEffect(() => {
    runAnimation();
    return () => {
      animCtxRef.current?.revert();
    };
  }, [runAnimation]);

  const handleMouseEnter = () => {
    if (!hoverRedraw || reducedMotion || isAnimatingRef.current) return;
    runAnimation();
  };

  // Shared typography style — identical on both layers so stroke and fill align 1:1
  const sharedTextStyle = {
    fontFamily: `"${fontFamily}", Georgia, serif`,
    fontSize: `${responsiveFontSize}px`,
    fontWeight,
    letterSpacing: `${letterSpacing}px`,
    dominantBaseline: 'alphabetic',
    textRendering: 'geometricPrecision',
  };

  const renderWords = (isStroke) =>
    words.map((word, wIdx) => (
      <tspan
        key={wIdx}
        {...(isStroke ? { 'data-stroke-word': '' } : {})}
      >
        {word}
        {wIdx < words.length - 1 ? ' ' : ''}
      </tspan>
    ));

  return (
    <div
      ref={containerRef}
      className={`bv-stroketext ${shadow ? 'bv-stroketext--shadow' : ''} ${className}`}
      onMouseEnter={handleMouseEnter}
    >
      <h1 id={id} className="sr-only">
        {text}
      </h1>

      <svg
        className="bv-stroketext__svg"
        viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
        preserveAspectRatio="xMidYMid meet"
        style={{ maxWidth: `${box.width}px` }}
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <rect
              ref={clipRectRef}
              x={box.x}
              y={box.y}
              width={box.width}
              height={box.height}
            />
          </clipPath>
        </defs>

        {/* Fill layer — identical coordinates, font props, and tspan structure */}
        <text
          x="0"
          y="0"
          textAnchor="middle"
          clipPath={`url(#${clipId})`}
          style={{
            ...sharedTextStyle,
            fill: fillColor,
            stroke: 'none',
          }}
        >
          {renderWords(false)}
        </text>

        {/* Stroke layer — exact same coordinates and tspan structure */}
        <text
          ref={strokeMeasureRef}
          x="0"
          y="0"
          textAnchor="middle"
          style={{
            ...sharedTextStyle,
            fill: 'none',
            stroke: strokeColor,
            strokeWidth,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          }}
        >
          {renderWords(true)}
        </text>
      </svg>
    </div>
  );
}
