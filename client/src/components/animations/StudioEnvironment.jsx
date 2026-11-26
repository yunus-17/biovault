import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import {
  Color,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
} from 'three';

/**
 * Generates a lightweight procedural studio cubemap so physical glass and
 * anodized optical metals reflect crisp directional studio softboxes without
 * external HDRI downloads.
 */
export default function StudioEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmremGenerator = new PMREMGenerator(gl);
    pmremGenerator.compileEquirectangularShader();

    const studioScene = new Scene();
    studioScene.background = new Color('#08050D');

    const panelGeometry = new PlaneGeometry(1, 1);
    const panels = [
      {
        color: '#F5F2F8',
        scale: [9, 5, 1],
        position: [5.5, 5.5, 6],
        lookAt: [0, 0, 0],
      },
      {
        color: '#AE9ABB',
        scale: [10, 4, 1],
        position: [-7, 2.5, 3],
        lookAt: [0, 0, 0],
      },
      {
        color: '#5A3598',
        scale: [8, 6, 1],
        position: [0, 6, -6],
        lookAt: [0, 0, 0],
      },
      {
        color: '#768340',
        scale: [5, 2.6, 1],
        position: [6, -3.5, -2],
        lookAt: [0, 0, 0],
      },
    ];

    const materials = [];
    panels.forEach(({ color, scale, position, lookAt }) => {
      const material = new MeshBasicMaterial({ color });
      materials.push(material);
      const mesh = new Mesh(panelGeometry, material);
      mesh.position.set(...position);
      mesh.scale.set(...scale);
      mesh.lookAt(...lookAt);
      studioScene.add(mesh);
    });

    const renderTarget = pmremGenerator.fromScene(studioScene, 0.04);
    const previousEnvironment = scene.environment;
    scene.environment = renderTarget.texture;
    scene.environmentIntensity = 0.92;

    return () => {
      scene.environment = previousEnvironment;
      renderTarget.dispose();
      pmremGenerator.dispose();
      panelGeometry.dispose();
      materials.forEach((material) => material.dispose());
    };
  }, [gl, scene]);

  return null;
}
