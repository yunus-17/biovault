import { useEffect, useMemo } from 'react';
import { DoubleSide, LatheGeometry, Vector2 } from 'three';

/**
 * Multi-element optical microscope objective assembly with anodized violet-black
 * housing, calibration moss band, and refractive glass element.
 */
export default function MicroscopeLens() {
  const barrelGeometry = useMemo(() => {
    const points = [
      new Vector2(2.78, -0.52),
      new Vector2(3.18, -0.52),
      new Vector2(3.28, -0.34),
      new Vector2(3.28, 0.24),
      new Vector2(3.12, 0.44),
      new Vector2(2.82, 0.44),
      new Vector2(2.74, 0.12),
      new Vector2(2.74, -0.38),
      new Vector2(2.78, -0.52),
    ];
    return new LatheGeometry(points, 72);
  }, []);

  useEffect(() => () => barrelGeometry.dispose(), [barrelGeometry]);

  return (
    <group position={[0.45, 0.05, -0.8]} rotation={[0.14, -0.18, 0]}>
      {/* Anodized dark obsidian-violet objective barrel */}
      <mesh geometry={barrelGeometry} rotation={[Math.PI / 2, 0, 0]}>
        <meshPhysicalMaterial
          color="#1D1426"
          metalness={0.78}
          roughness={0.28}
          clearcoat={0.45}
          clearcoatRoughness={0.22}
        />
      </mesh>

      {/* Precision chamfer ring in Pastel Purple */}
      <mesh position={[0, 0, 0.43]}>
        <torusGeometry args={[2.97, 0.032, 16, 84]} />
        <meshStandardMaterial
          color="#AE9ABB"
          metalness={0.85}
          roughness={0.2}
        />
      </mesh>

      {/* Botanical Moss calibration band */}
      <mesh position={[0, 0, 0.14]}>
        <torusGeometry args={[3.29, 0.024, 12, 84]} />
        <meshStandardMaterial
          color="#768340"
          metalness={0.35}
          roughness={0.38}
        />
      </mesh>

      {/* Primary optical glass lens */}
      <mesh position={[0, 0, 0.02]}>
        <cylinderGeometry args={[2.76, 2.76, 0.14, 72]} />
        <meshPhysicalMaterial
          color="#EAE4F2"
          transmission={0.92}
          ior={1.52}
          thickness={0.55}
          roughness={0.04}
          metalness={0}
          clearcoat={1}
          clearcoatRoughness={0.04}
          attenuationColor="#AE9ABB"
          attenuationDistance={5}
          transparent
          opacity={0.96}
          depthWrite={false}
          side={DoubleSide}
        />
      </mesh>

      {/* Subtle optical reticle hairline */}
      <mesh position={[0, 0, 0.1]}>
        <ringGeometry args={[2.18, 2.2, 84]} />
        <meshBasicMaterial
          color="#AE9ABB"
          transparent
          opacity={0.28}
          side={DoubleSide}
        />
      </mesh>
    </group>
  );
}
