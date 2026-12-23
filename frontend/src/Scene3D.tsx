
import { Canvas, useFrame } from "@react-three/fiber";
import {
  Float,
  MeshDistortMaterial,
  Sparkles,
  Stars,
} from "@react-three/drei";
import { useRef } from "react";
import * as THREE from "three";

function Orb() {
  const group = useRef<THREE.Group>(null);

  useFrame((state, delta) => {
    if (!group.current) return;
    group.current.rotation.y += delta * 0.16;
    group.current.rotation.x = THREE.MathUtils.lerp(
      group.current.rotation.x,
      state.pointer.y * 0.12,
      0.04
    );
  });

  return (
    <group ref={group}>
      <Float speed={2} rotationIntensity={0.3} floatIntensity={0.5}>
        <mesh>
          <icosahedronGeometry args={[1.35, 64]} />
          <MeshDistortMaterial
            color="#8155ff"
            emissive="#4214a5"
            emissiveIntensity={1.4}
            roughness={0.16}
            metalness={0.65}
            distort={0.35}
            speed={2.2}
          />
        </mesh>
      </Float>

      <mesh rotation={[1.1, 0.3, 0.4]}>
        <torusGeometry args={[1.8, 0.012, 16, 180]} />
        <meshBasicMaterial color="#a88bff" />
      </mesh>

      <mesh rotation={[0.5, 1.1, 0.8]}>
        <torusGeometry args={[2.05, 0.009, 16, 180]} />
        <meshBasicMaterial color="#4e9dff" />
      </mesh>

      <mesh rotation={[1.5, 0.7, 0.2]}>
        <torusGeometry args={[2.3, 0.006, 16, 180]} />
        <meshBasicMaterial color="#8055ff" transparent opacity={0.6} />
      </mesh>
    </group>
  );
}

export default function Scene3D() {
  return (
    <div className="scene3d">
      <Canvas
        camera={{ position: [0, 0, 6.5], fov: 42 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true, alpha: true }}
      >
        <ambientLight intensity={1.2} />
        <pointLight position={[4, 4, 5]} intensity={35} color="#9365ff" />
        <pointLight position={[-4, -2, 3]} intensity={20} color="#348bff" />

        <Stars
          radius={70}
          depth={45}
          count={1400}
          factor={3}
          saturation={0.5}
          fade
          speed={0.5}
        />

        <Sparkles
          count={90}
          scale={7}
          size={3}
          speed={0.4}
          color="#b99aff"
        />

        <Orb />
      </Canvas>
    </div>
  );
}