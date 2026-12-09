import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide, LatheGeometry, Vector2 } from 'three';

const colonyClusters = [
  { position: [-0.62, 0.068, -0.34], radius: 0.095, color: '#768340' },
  { position: [-0.28, 0.072, 0.52], radius: 0.115, color: '#9BA668' },
  { position: [0.34, 0.066, -0.54], radius: 0.082, color: '#C8B9D4' },
  { position: [0.64, 0.07, 0.24], radius: 0.105, color: '#768340' },
  { position: [0.06, 0.064, 0.08], radius: 0.075, color: '#AE9ABB' },
  { position: [-0.58, 0.062, 0.44], radius: 0.068, color: '#D6D0DC' },
  { position: [0.58, 0.063, -0.26], radius: 0.06, color: '#8E9958' },
];

/**
 * Borosilicate glass petri dish and cryogenic preservation vial ensemble.
 * Uses turned LatheGeometry profiles and physical glass materials for realistic
 * laboratory refraction and specular highlights.
 */
export default function CultureVessel({ isMobile, isHeroInView = true }) {
  const plateRef = useRef(null);
  const vialRef = useRef(null);
  const elapsedRef = useRef(0);

  const dishBaseGeometry = useMemo(() => {
    const profile = [
      new Vector2(0, 0),
      new Vector2(1.44, 0),
      new Vector2(1.49, 0.03),
      new Vector2(1.5, 0.24),
      new Vector2(1.45, 0.24),
      new Vector2(1.43, 0.045),
      new Vector2(0, 0.045),
    ];
    return new LatheGeometry(profile, 72);
  }, []);

  const dishLidGeometry = useMemo(() => {
    const profile = [
      new Vector2(0, 0.3),
      new Vector2(1.55, 0.3),
      new Vector2(1.58, 0.27),
      new Vector2(1.58, 0.11),
      new Vector2(1.54, 0.11),
      new Vector2(1.53, 0.255),
      new Vector2(0, 0.255),
    ];
    return new LatheGeometry(profile, 72);
  }, []);

  const vialBodyGeometry = useMemo(() => {
    const profile = [
      new Vector2(0, -0.62),
      new Vector2(0.14, -0.6),
      new Vector2(0.22, -0.42),
      new Vector2(0.22, 0.38),
      new Vector2(0.19, 0.45),
      new Vector2(0.19, 0.55),
      new Vector2(0.16, 0.55),
      new Vector2(0.16, 0.44),
      new Vector2(0.19, 0.37),
      new Vector2(0.19, -0.4),
      new Vector2(0.12, -0.56),
      new Vector2(0, -0.58),
    ];
    return new LatheGeometry(profile, 48);
  }, []);

  useEffect(
    () => () => {
      dishBaseGeometry.dispose();
      dishLidGeometry.dispose();
      vialBodyGeometry.dispose();
    },
    [dishBaseGeometry, dishLidGeometry, vialBodyGeometry],
  );

  useFrame((_, delta) => {
    if (isMobile || !isHeroInView) {
      return;
    }

    elapsedRef.current += delta;
    const t = elapsedRef.current;

    if (plateRef.current) {
      plateRef.current.rotation.y = Math.sin(t * 0.22) * 0.12;
    }
    if (vialRef.current) {
      vialRef.current.rotation.z = -0.06 + Math.sin(t * 0.28) * 0.025;
      vialRef.current.position.y = 0.06 + Math.cos(t * 0.34) * 0.025;
    }
  });

  return (
    <group position={[0.9, -0.1, -13.2]}>
      {/* Soft grounded shadow plane under culture vessels */}
      <mesh
        position={[0.3, -0.95, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[8, 6]} />
        <shadowMaterial transparent opacity={0.35} />
      </mesh>

      {/* Borosilicate Glass Culture Plate */}
      <group
        ref={plateRef}
        position={[-0.38, 0.04, 0]}
        rotation={[0.92, -0.18, 0.12]}
        scale={0.86}
      >
        {/* Dish Base */}
        <mesh geometry={dishBaseGeometry} castShadow receiveShadow>
          <meshPhysicalMaterial
            color="#E8E4EE"
            transmission={0.86}
            ior={1.47}
            thickness={0.18}
            roughness={0.08}
            clearcoat={1}
            clearcoatRoughness={0.06}
            transparent
            opacity={0.78}
            depthWrite={false}
            side={DoubleSide}
          />
        </mesh>

        {/* Nutrient Agar Bed */}
        <mesh position={[0, 0.06, 0]} receiveShadow>
          <cylinderGeometry args={[1.38, 1.38, 0.032, 64]} />
          <meshPhysicalMaterial
            color="#626D38"
            roughness={0.38}
            metalness={0}
            clearcoat={0.55}
            clearcoatRoughness={0.22}
            transparent
            opacity={0.86}
          />
        </mesh>

        {/* Illustrative Culture Colony Reliefs */}
        {colonyClusters.map(({ position, radius, color }, index) => (
          <mesh
            key={index}
            position={position}
            scale={[1, 0.24, 0.88]}
            castShadow
          >
            <sphereGeometry args={[radius, 24, 16]} />
            <meshPhysicalMaterial
              color={color}
              roughness={0.35}
              clearcoat={0.48}
              clearcoatRoughness={0.2}
            />
          </mesh>
        ))}

        {/* Bevelled Borosilicate Dish Lid */}
        <mesh geometry={dishLidGeometry} castShadow>
          <meshPhysicalMaterial
            color="#F5F2F8"
            transmission={0.9}
            ior={1.47}
            thickness={0.15}
            roughness={0.05}
            clearcoat={1}
            clearcoatRoughness={0.04}
            transparent
            opacity={0.62}
            depthWrite={false}
            side={DoubleSide}
          />
        </mesh>
      </group>

      {/* Borosilicate Cryogenic Preservation Vial */}
      <group
        ref={vialRef}
        position={[1.38, 0.06, 0.42]}
        rotation={[0.08, -0.32, -0.06]}
        scale={1.08}
      >
        {/* Vial Glass Body */}
        <mesh geometry={vialBodyGeometry} castShadow>
          <meshPhysicalMaterial
            color="#EFEBF4"
            transmission={0.9}
            ior={1.47}
            thickness={0.22}
            roughness={0.06}
            clearcoat={1}
            clearcoatRoughness={0.05}
            transparent
            opacity={0.82}
            depthWrite={false}
            side={DoubleSide}
          />
        </mesh>

        {/* Glycerol Preservation Medium */}
        <mesh position={[0, -0.25, 0]}>
          <cylinderGeometry args={[0.175, 0.165, 0.34, 32]} />
          <meshPhysicalMaterial
            color="#768340"
            roughness={0.24}
            clearcoat={0.6}
            transparent
            opacity={0.68}
          />
        </mesh>

        {/* English Violet Screw Cap */}
        <mesh position={[0, 0.62, 0]} castShadow>
          <cylinderGeometry args={[0.23, 0.23, 0.22, 36]} />
          <meshPhysicalMaterial
            color="#51375B"
            roughness={0.38}
            metalness={0.08}
            clearcoat={0.35}
          />
        </mesh>

        {/* Pastel Purple Tamper Ring */}
        <mesh position={[0, 0.49, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.205, 0.014, 10, 36]} />
          <meshStandardMaterial color="#AE9ABB" roughness={0.35} />
        </mesh>

        {/* Laboratory Specimen Label Band */}
        <mesh position={[0, 0.06, 0]} rotation={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.223, 0.223, 0.28, 36, 1, true, -0.9, 1.8]} />
          <meshStandardMaterial
            color="#F5F2F8"
            roughness={0.68}
            side={DoubleSide}
          />
        </mesh>
        <mesh position={[0, 0.12, 0]} rotation={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.225, 0.225, 0.025, 36, 1, true, -0.82, 1.64]} />
          <meshBasicMaterial color="#768340" side={DoubleSide} />
        </mesh>
        <mesh position={[0, 0.04, 0]} rotation={[0, 0.2, 0]}>
          <cylinderGeometry args={[0.225, 0.225, 0.015, 36, 1, true, -0.82, 1.1]} />
          <meshBasicMaterial color="#51375B" side={DoubleSide} />
        </mesh>
      </group>
    </group>
  );
}
