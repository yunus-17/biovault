import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Vector3 } from 'three';

gsap.registerPlugin(ScrollTrigger);

const cameraStops = [
  {
    position: [0.35, 0.14, -4.6],
    target: [0.55, 0.02, -13.2],
    duration: 0.34,
  },
  {
    position: [-0.2, 0.28, -8.9],
    target: [0.55, 0, -13.2],
    duration: 0.34,
  },
  {
    position: [0.55, 0.16, -9.8],
    target: [1.05, 0.02, -13.0],
    duration: 0.32,
  },
];

export default function CameraController({
  heroRef,
  isMobile,
  isHeroInView = true,
  prefersReducedMotion,
}) {
  const { camera, invalidate, pointer } = useThree();
  const basePosition = useMemo(() => new Vector3(0.15, 0.06, 5.8), []);
  const target = useMemo(() => new Vector3(0.45, 0.04, -0.8), []);
  const parallaxOffset = useRef({ x: 0, y: 0 });

  useFrame((_, delta) => {
    if (prefersReducedMotion || isMobile || !isHeroInView) {
      return;
    }

    const damping = Math.min(1, delta * 3.5);
    const desiredX = pointer.x * 0.24;
    const desiredY = pointer.y * 0.14;

    parallaxOffset.current.x += (desiredX - parallaxOffset.current.x) * damping;
    parallaxOffset.current.y += (desiredY - parallaxOffset.current.y) * damping;

    camera.position.set(
      basePosition.x + parallaxOffset.current.x,
      basePosition.y + parallaxOffset.current.y,
      basePosition.z,
    );
    camera.lookAt(target);
  });

  useEffect(() => {
    const heroElement = heroRef.current;

    if (!heroElement || prefersReducedMotion) {
      return undefined;
    }

    const context = gsap.context(() => {
      const chapters = Array.from(
        heroElement.querySelectorAll('[data-scene-chapter]'),
      );
      const laboratoryLight = heroElement.querySelector('[data-lab-light]');

      if (chapters.length > 1) {
        gsap.set(chapters.slice(1), { autoAlpha: 0, y: 6 });
      }
      if (laboratoryLight) {
        gsap.set(laboratoryLight, { autoAlpha: 0.12 });
      }

      if (isMobile) {
        // Mobile keeps live 3D optical scene without scroll pinning
        basePosition.set(0.35, 0.2, -7.8);
        target.set(0.75, 0, -13.2);
        camera.position.copy(basePosition);
        camera.lookAt(target);
        invalidate();
        return;
      }

      basePosition.set(0.15, 0.06, 5.8);
      target.set(0.45, 0.04, -0.8);
      camera.position.copy(basePosition);
      camera.lookAt(target);

      const timeline = gsap.timeline({
        defaults: { ease: 'power1.inOut' },
        scrollTrigger: {
          trigger: heroElement,
          start: () => {
            const header = heroElement.previousElementSibling;
            const offset = header ? Math.round(header.getBoundingClientRect().height) : 0;
            return `top ${offset}px`;
          },
          end: '+=155%',
          pin: heroElement,
          pinSpacing: true,
          scrub: 0.35,
          anticipatePin: 1,
          invalidateOnRefresh: true,
        },
        onUpdate: () => {
          invalidate();
        },
      });

      let cursor = 0.08;
      cameraStops.forEach((stop, index) => {
        timeline.to(
          basePosition,
          {
            x: stop.position[0],
            y: stop.position[1],
            z: stop.position[2],
            duration: stop.duration,
          },
          cursor,
        );
        timeline.to(
          target,
          {
            x: stop.target[0],
            y: stop.target[1],
            z: stop.target[2],
            duration: stop.duration,
          },
          cursor,
        );

        const nextChapter = index + 1;
        if (chapters[index] && chapters[nextChapter]) {
          const switchAt = cursor + stop.duration * 0.5;
          timeline.to(
            chapters[index],
            { autoAlpha: 0, y: -5, duration: 0.08 },
            switchAt,
          );
          timeline.to(
            chapters[nextChapter],
            { autoAlpha: 1, y: 0, duration: 0.1 },
            switchAt + 0.04,
          );
        }

        cursor += stop.duration + 0.08;
      });

      if (laboratoryLight) {
        timeline.to(
          laboratoryLight,
          { autoAlpha: 0.32, duration: 0.25 },
          cursor - 0.35,
        );
      }

      ScrollTrigger.refresh();
    }, heroElement);

    return () => context.revert();
  }, [basePosition, camera, heroRef, invalidate, isMobile, prefersReducedMotion, target]);

  return null;
}
