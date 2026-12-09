import { Canvas } from '@react-three/fiber';
import { Component, Suspense, useEffect, useState } from 'react';
import { ACESFilmicToneMapping } from 'three';
import CameraController from './CameraController.jsx';
import CultureVessel from './CultureVessel.jsx';
import MicroscopeLens from './MicroscopeLens.jsx';
import SceneFallback from './SceneFallback.jsx';
import StudioEnvironment from './StudioEnvironment.jsx';

class SceneErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error) {
    console.warn(
      'BIOVAULT 3D optical scene is unavailable; rendering static fallback.',
      error,
    );
  }

  render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

export default function MicroscopicScene({
  heroRef,
  isMobile,
  prefersReducedMotion,
}) {
  const [isHeroInView, setIsHeroInView] = useState(true);

  useEffect(() => {
    const heroElement = heroRef?.current;
    if (!heroElement || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setIsHeroInView(entry.isIntersecting);
        }
      },
      { rootMargin: '120px 0px', threshold: 0 },
    );

    observer.observe(heroElement);
    return () => observer.disconnect();
  }, [heroRef]);

  if (prefersReducedMotion) {
    return <SceneFallback />;
  }

  return (
    <SceneErrorBoundary fallback={<SceneFallback />}>
      <Canvas
        aria-hidden="true"
        shadows={!isMobile}
        camera={{
          position: isMobile ? [0.35, 0.2, -7.8] : [0.15, 0.06, 5.8],
          fov: 40,
          near: 0.1,
          far: 45,
        }}
        dpr={isMobile ? 1 : [1, 1.5]}
        fallback={<SceneFallback />}
        frameloop={isMobile || !isHeroInView ? 'demand' : 'always'}
        gl={{
          alpha: true,
          antialias: !isMobile,
          powerPreference: 'high-performance',
          toneMapping: ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
        }}
        performance={{ min: 0.6 }}
      >
        <Suspense fallback={null}>
          <StudioEnvironment />
          <ambientLight intensity={0.35} />
          <directionalLight
            color="#F5F2F8"
            intensity={1.7}
            position={[4, 6, -6]}
            castShadow={!isMobile}
            shadow-mapSize={[1024, 1024]}
          />
          <pointLight color="#5A3598" intensity={1.6} position={[-5, 2, -10]} />
          <pointLight color="#768340" intensity={0.95} position={[4, -2, -14]} />
          <fog attach="fog" args={['#060409', 14, 34]} />
          <CameraController
            heroRef={heroRef}
            isMobile={isMobile}
            isHeroInView={isHeroInView}
            prefersReducedMotion={prefersReducedMotion}
          />
          <MicroscopeLens />
          <CultureVessel isMobile={isMobile} isHeroInView={isHeroInView} />
        </Suspense>
      </Canvas>
    </SceneErrorBoundary>
  );
}
