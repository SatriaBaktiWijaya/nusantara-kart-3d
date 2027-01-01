import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { VEHICLES, VehicleId } from '../types/game';
import { useGameStore } from '../store/gameStore';

export interface VehicleModelProps {
  vehicleId: VehicleId;
  steerAngle?: number;
  wheelSpin?: number;
  isDrifting?: boolean;
  driftLevel?: 0 | 1 | 2 | 3;
  boostActive?: boolean;
  invincible?: boolean;
  stunSpin?: number;
  isFppHidden?: boolean;
  slipIntensity?: number;
}

export interface FPPCockpitProps {
  vehicleId: VehicleId;
  steerAngle: number;
  speedKmh: number;
  rpmRatio: number;
  boostActive: boolean;
  driftLevel: 0 | 1 | 2 | 3;
}

const DRIFT_COLORS: Record<1 | 2 | 3, string> = {
  1: '#38bdf8',
  2: '#f97316',
  3: '#c084fc',
};

/* ======================== GEOMETRY BUILDERS ======================== */

/**
 * Extrudes a 2D side-profile drawn in (z, y) coordinates (where +z is forward, +y is up)
 * symmetrically along the vehicle's X axis with smooth beveled edges.
 */
function buildSideExtrude(
  pts: Array<[number, number]>,
  width: number,
  bevelSize = 0.04,
  bevelThickness = 0.04,
  bevelSegments = 3
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const innerWidth = Math.max(0.02, width - bevelThickness * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: innerWidth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments,
    curveSegments: 10,
  });
  geo.translate(0, 0, -innerWidth / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildLathe(
  pts: Array<[number, number]>,
  segments = 16
): THREE.LatheGeometry {
  const vecs = pts.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(vecs, segments);
  geo.computeVertexNormals();
  return geo;
}

/* ======================== SHARED DETAILED PARTS ======================== */

interface WheelProps {
  position: [number, number, number];
  radius?: number;
  width?: number;
  steerAngle?: number;
  wheelSpin?: number;
  rimColor?: string;
}

const SPOKE_ANGLES = [0, (Math.PI * 2) / 5, (Math.PI * 4) / 5, (Math.PI * 6) / 5, (Math.PI * 8) / 5];
const TREAD_ANGLES = [0, Math.PI / 4, Math.PI / 2, (3 * Math.PI) / 4, Math.PI, (5 * Math.PI) / 4, (3 * Math.PI) / 2, (7 * Math.PI) / 4];

const Wheel: React.FC<WheelProps> = ({
  position,
  radius = 0.3,
  width = 0.22,
  steerAngle = 0,
  wheelSpin = 0,
  rimColor = '#cbd5e1',
}) => {
  const tireGeo = useMemo(() => {
    const hw = width * 0.5;
    const rOut = radius;
    const rMid = radius * 0.94;
    const rIn = radius * 0.58;
    const g = buildLathe(
      [
        [rIn, -hw * 0.85],
        [rMid, -hw],
        [rOut, -hw * 0.72],
        [rOut, hw * 0.72],
        [rMid, hw],
        [rIn, hw * 0.85],
      ],
      20
    );
    g.rotateZ(Math.PI / 2);
    return g;
  }, [radius, width]);

  return (
    <group position={position} rotation={[0, steerAngle, 0]}>
      <group rotation={[wheelSpin, 0, 0]}>
        {/* Sculpted rounded tire profile */}
        <mesh geometry={tireGeo} castShadow receiveShadow>
          <meshStandardMaterial color="#18181b" roughness={0.88} metalness={0.08} />
        </mesh>
        {/* Subtle tire tread lugs */}
        {TREAD_ANGLES.map((a, i) => (
          <mesh
            key={i}
            position={[0, Math.cos(a) * (radius - 0.005), Math.sin(a) * (radius - 0.005)]}
            rotation={[a, 0, 0]}
          >
            <boxGeometry args={[width * 0.74, 0.022, 0.045]} />
            <meshStandardMaterial color="#27272a" roughness={0.92} />
          </mesh>
        ))}
        {/* Metallic rim barrel */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.58, radius * 0.58, width * 0.82, 16]} />
          <meshStandardMaterial color={rimColor} roughness={0.3} metalness={0.78} />
        </mesh>
        {/* 5-Spoke Alloy Star */}
        {SPOKE_ANGLES.map((a, i) => (
          <mesh key={i} rotation={[a, 0, 0]}>
            <boxGeometry args={[width * 0.9, radius * 0.98, radius * 0.13]} />
            <meshStandardMaterial color={rimColor} roughness={0.28} metalness={0.82} />
          </mesh>
        ))}
        {/* Center Hub Cap */}
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.2, radius * 0.2, width * 0.98, 12]} />
          <meshStandardMaterial color="#334155" roughness={0.35} metalness={0.7} />
        </mesh>
      </group>
    </group>
  );
};

const LicensePlate: React.FC<{
  position: [number, number, number];
  rotation?: [number, number, number];
  scale?: number;
}> = ({ position, rotation = [0, 0, 0], scale = 1 }) => (
  <group position={position} rotation={rotation} scale={scale}>
    <mesh>
      <boxGeometry args={[0.36, 0.12, 0.02]} />
      <meshStandardMaterial color="#090d16" roughness={0.4} metalness={0.3} />
    </mesh>
    <mesh position={[0, 0, 0.011]}>
      <boxGeometry args={[0.32, 0.085, 0.004]} />
      <meshStandardMaterial color="#1e293b" roughness={0.5} />
    </mesh>
    {/* Crisp Indonesian plate number bars */}
    {[-0.11, -0.04, 0.02, 0.08, 0.12].map((x, i) => (
      <mesh key={i} position={[x, 0.008, 0.014]}>
        <boxGeometry args={[0.028, 0.045, 0.004]} />
        <meshStandardMaterial color="#f8fafc" roughness={0.3} />
      </mesh>
    ))}
  </group>
);

const GrilleSlats: React.FC<{
  position: [number, number, number];
  width: number;
  height: number;
  slats?: number;
  chrome?: boolean;
}> = ({ position, width, height, slats = 4, chrome = true }) => (
  <group position={position}>
    {/* Recessed dark backing */}
    <mesh>
      <boxGeometry args={[width, height, 0.04]} />
      <meshStandardMaterial color="#0f172a" roughness={0.8} />
    </mesh>
    {/* Horizontal slats */}
    {Array.from({ length: slats }).map((_, i) => {
      const y = -height * 0.36 + (i / Math.max(1, slats - 1)) * height * 0.72;
      return (
        <mesh key={i} position={[0, y, 0.022]}>
          <boxGeometry args={[width * 0.94, height * 0.11, 0.02]} />
          <meshStandardMaterial
            color={chrome ? '#e2e8f0' : '#475569'}
            metalness={chrome ? 0.9 : 0.5}
            roughness={chrome ? 0.18 : 0.45}
          />
        </mesh>
      );
    })}
  </group>
);

const SideMirror: React.FC<{
  position: [number, number, number];
  side: -1 | 1;
  color?: string;
}> = ({ position, side, color = '#1e293b' }) => (
  <group position={position}>
    {/* Stalk */}
    <mesh position={[side * 0.06, 0, 0]} rotation={[0, 0, side * 0.25]}>
      <cylinderGeometry args={[0.014, 0.014, 0.14, 8]} />
      <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
    </mesh>
    {/* Housing */}
    <mesh position={[side * 0.12, 0.02, -0.02]} castShadow>
      <boxGeometry args={[0.08, 0.12, 0.06]} />
      <meshStandardMaterial color={color} roughness={0.35} metalness={0.3} />
    </mesh>
    {/* Mirror glass */}
    <mesh position={[side * 0.12, 0.02, -0.052]}>
      <planeGeometry args={[0.065, 0.1]} />
      <meshStandardMaterial color="#7dd3fc" metalness={0.95} roughness={0.08} />
    </mesh>
  </group>
);

const ExhaustMuffler: React.FC<{
  position: [number, number, number];
  length?: number;
  radius?: number;
}> = ({ position, length = 0.42, radius = 0.058 }) => (
  <group position={position}>
    {/* Pipe */}
    <mesh rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[radius * 0.72, radius * 0.72, length, 10]} />
      <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.28} />
    </mesh>
    {/* Muffler silencer canister */}
    <mesh position={[0, 0, -length * 0.2]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[radius, radius, length * 0.55, 12]} />
      <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
    </mesh>
    {/* Dark exhaust bore */}
    <mesh position={[0, 0, -length * 0.51]} rotation={[Math.PI / 2, 0, 0]}>
      <cylinderGeometry args={[radius * 0.52, radius * 0.52, 0.03, 10]} />
      <meshStandardMaterial color="#090d16" roughness={0.9} />
    </mesh>
  </group>
);

interface DriverProps {
  position: [number, number, number];
  helmetColor: string;
  shirtColor: string;
  leanForward?: number;
  scale?: number;
}

const Driver: React.FC<DriverProps> = ({
  position,
  helmetColor,
  shirtColor,
  leanForward = 0,
  scale = 1,
}) => (
  <group position={position} rotation={[leanForward, 0, 0]} scale={scale}>
    {/* Torso */}
    <mesh position={[0, 0.26, 0]} castShadow>
      <capsuleGeometry args={[0.17, 0.24, 6, 12]} />
      <meshStandardMaterial color={shirtColor} roughness={0.65} />
    </mesh>
    {/* Shoulders / Arms reaching forward */}
    {[-0.2, 0.2].map((x, i) => (
      <mesh key={i} position={[x, 0.32, 0.16]} rotation={[Math.PI / 2.6, 0, 0]} castShadow>
        <capsuleGeometry args={[0.055, 0.22, 4, 8]} />
        <meshStandardMaterial color={shirtColor} roughness={0.65} />
      </mesh>
    ))}
    {/* Helmet */}
    <mesh position={[0, 0.62, 0.02]} castShadow>
      <sphereGeometry args={[0.2, 16, 14]} />
      <meshStandardMaterial color={helmetColor} roughness={0.2} metalness={0.38} />
    </mesh>
    {/* Helmet racing stripe */}
    <mesh position={[0, 0.65, 0.02]}>
      <boxGeometry args={[0.055, 0.36, 0.36]} />
      <meshStandardMaterial color="#f8fafc" roughness={0.28} />
    </mesh>
    {/* Tinted visor */}
    <mesh position={[0, 0.61, 0.15]}>
      <boxGeometry args={[0.28, 0.11, 0.14]} />
      <meshStandardMaterial
        color="#0f172a"
        roughness={0.08}
        metalness={0.88}
        emissive="#1e293b"
        emissiveIntensity={0.25}
      />
    </mesh>
  </group>
);

const DriftSparks: React.FC<{
  active: boolean;
  level: 0 | 1 | 2 | 3;
  rearZ: number;
  halfWidth: number;
}> = ({ active, level, rearZ, halfWidth }) => {
  const groupRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!groupRef.current || !active || level === 0) return;
    const t = state.clock.elapsedTime * 28;
    const children = groupRef.current.children;
    for (let i = 0; i < children.length; i++) {
      const mesh = children[i];
      const phase = t + i * 1.7;
      const pulse = 0.55 + Math.abs(Math.sin(phase)) * (0.45 + level * 0.25);
      mesh.scale.setScalar(pulse);
      mesh.rotation.z = phase * 0.6;
    }
  });

  if (!active || level === 0) return null;
  const color = DRIFT_COLORS[level];
  const sparkSize = 0.11 + level * 0.045;

  return (
    <group ref={groupRef}>
      {[-1, 1].map((side) =>
        [0, 1, 2].map((idx) => (
          <mesh
            key={`${side}_${idx}`}
            position={[
              side * (halfWidth + 0.08 + idx * 0.06),
              0.12 + idx * 0.1,
              rearZ - 0.18 - idx * 0.16,
            ]}
          >
            <octahedronGeometry args={[sparkSize * (1 - idx * 0.2), 0]} />
            <meshBasicMaterial color={color} transparent opacity={0.92} />
          </mesh>
        ))
      )}
    </group>
  );
};

const BoostFlame: React.FC<{
  active: boolean;
  positions: Array<[number, number, number]>;
  scale?: number;
}> = ({ active, positions, scale = 1 }) => {
  const ref = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!ref.current || !active) return;
    const t = state.clock.elapsedTime * 35;
    const stretch = 0.85 + Math.sin(t) * 0.3;
    ref.current.children.forEach((child, idx) => {
      const s = stretch + (idx % 2) * 0.12;
      child.scale.set(scale, scale, scale * s);
    });
  });

  if (!active) return null;

  return (
    <group ref={ref}>
      {positions.map((pos, i) => (
        <group key={i} position={pos}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -0.42]}>
            <coneGeometry args={[0.17, 0.9, 10]} />
            <meshBasicMaterial color="#fb923c" transparent opacity={0.85} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -0.28]}>
            <coneGeometry args={[0.095, 0.56, 8]} />
            <meshBasicMaterial color="#fef08a" transparent opacity={0.95} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

const TwoStrokeSmoke: React.FC<{ position: [number, number, number] }> = ({ position }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!ref.current) return;
    const t = state.clock.elapsedTime * 5;
    ref.current.children.forEach((c, i) => {
      const p = (t + i * 0.33) % 1;
      c.position.set(0, p * 0.28, -p * 0.75);
      c.scale.setScalar(0.4 + p * 1.1);
    });
  });
  return (
    <group ref={ref} position={position}>
      {[0, 1, 2].map((i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.075, 8, 8]} />
          <meshBasicMaterial color="#e2e8f0" transparent opacity={0.32} />
        </mesh>
      ))}
    </group>
  );
};

const InvincibleAura: React.FC<{ active: boolean }> = ({ active }) => {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    if (!ref.current || !active) return;
    const t = state.clock.elapsedTime;
    ref.current.rotation.y = t * 2.5;
    const mat = ref.current.material as THREE.MeshBasicMaterial;
    mat.color.setHSL((t * 0.8) % 1, 0.95, 0.62);
    const s = 1 + Math.sin(t * 10) * 0.04;
    ref.current.scale.set(s, s, s);
  });

  if (!active) return null;
  return (
    <mesh ref={ref} position={[0, 0.95, 0]}>
      <sphereGeometry args={[1.65, 18, 14]} />
      <meshBasicMaterial color="#facc15" transparent opacity={0.22} wireframe />
    </mesh>
  );
};

const TireSlipSmoke: React.FC<{
  intensity: number;
  rearZ: number;
  halfWidth: number;
  isWet: boolean;
}> = ({ intensity, rearZ, halfWidth, isWet }) => {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (!ref.current || intensity <= 0.05) return;
    const t = state.clock.elapsedTime * 7.5;
    ref.current.children.forEach((child, idx) => {
      const side = idx < 3 ? -1 : 1;
      const localIdx = idx % 3;
      const p = (t + localIdx * 0.33 + (side > 0 ? 0.17 : 0)) % 1;
      child.position.set(
        side * (halfWidth * 0.92 + p * 0.25),
        0.14 + p * (isWet ? 0.55 : 0.42),
        rearZ - 0.18 - p * 1.1
      );
      const s = (0.35 + p * 0.95) * (0.55 + intensity * 0.75);
      child.scale.setScalar(s);
    });
  });

  if (intensity <= 0.05) return null;
  const puffColor = isWet ? '#bae6fd' : '#e2e8f0';
  const puffOpacity = Math.min(0.45, 0.18 + intensity * 0.26);

  return (
    <group ref={ref}>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i}>
          <dodecahedronGeometry args={[0.14, 0]} />
          <meshBasicMaterial color={puffColor} transparent opacity={puffOpacity} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
};

const HeadlightBeams: React.FC<{
  active: boolean;
  positions: Array<[number, number, number]>;
}> = ({ active, positions }) => {
  if (!active) return null;
  return (
    <group>
      {positions.map((pos, i) => (
        <mesh
          key={i}
          position={[pos[0], pos[1] - 0.16, pos[2] + 2.35]}
          rotation={[Math.PI / 2 + 0.08, 0, 0]}
        >
          <coneGeometry args={[0.85, 4.6, 14, 1, true]} />
          <meshBasicMaterial
            color="#fef3c7"
            transparent
            opacity={0.11}
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
    </group>
  );
};

/* ======================== 6 SCULPTED INDONESIAN VEHICLES ======================== */

const BajajMesh: React.FC<{ steerAngle: number; wheelSpin: number }> = ({
  steerAngle,
  wheelSpin,
}) => {
  const geos = useMemo(() => {
    // Curved front cowl silhouette
    const frontCowl = buildSideExtrude(
      [
        [0.52, 0.34],
        [1.18, 0.38],
        [1.34, 0.56],
        [1.3, 0.86],
        [1.06, 1.02],
        [0.64, 1.0],
        [0.52, 0.72],
      ],
      1.04,
      0.06,
      0.06,
      4
    );
    // Rear sculpted cabin tub
    const rearCabin = buildSideExtrude(
      [
        [-1.16, 0.36],
        [-0.25, 0.36],
        [-0.2, 0.92],
        [-0.45, 1.05],
        [-1.08, 1.05],
        [-1.18, 0.78],
      ],
      1.24,
      0.05,
      0.05,
      3
    );
    // Soft arched black canvas tarpaulin roof
    const canvasRoof = buildSideExtrude(
      [
        [-1.1, 1.46],
        [0.86, 1.46],
        [0.92, 1.56],
        [0.45, 1.66],
        [-0.45, 1.68],
        [-1.04, 1.58],
      ],
      1.22,
      0.05,
      0.05,
      3
    );
    // Sculpted round headlight bucket (Lathe)
    const headlightCup = buildLathe(
      [
        [0.01, -0.1],
        [0.11, -0.08],
        [0.16, 0.02],
        [0.165, 0.08],
        [0.145, 0.09],
      ],
      18
    );
    headlightCup.rotateX(Math.PI / 2);

    return { frontCowl, rearCabin, canvasRoof, headlightCup };
  }, []);

  return (
    <group>
      {/* 1 Front + 2 Rear Detailed Wheels */}
      <Wheel position={[0, 0.28, 1.04]} radius={0.28} width={0.2} steerAngle={steerAngle} wheelSpin={wheelSpin} />
      <Wheel position={[0.64, 0.28, -0.76]} radius={0.28} width={0.22} wheelSpin={wheelSpin} />
      <Wheel position={[-0.64, 0.28, -0.76]} radius={0.28} width={0.22} wheelSpin={wheelSpin} />

      {/* Chassis floor */}
      <mesh position={[0, 0.34, 0.04]} castShadow receiveShadow>
        <boxGeometry args={[1.18, 0.12, 2.02]} />
        <meshStandardMaterial color="#1e293b" roughness={0.75} />
      </mesh>

      {/* Sculpted Curved Orange Front Cowl (Clear Coat) */}
      <mesh geometry={geos.frontCowl} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#f97316"
          clearcoat={1.0}
          clearcoatRoughness={0.08}
          metalness={0.35}
          roughness={0.28}
        />
      </mesh>
      {/* Curved front mudguard */}
      <mesh position={[0, 0.44, 1.06]} rotation={[0.15, 0, 0]} castShadow>
        <cylinderGeometry args={[0.33, 0.33, 0.28, 14, 1, false, -0.7, 1.4]} />
        <meshPhysicalMaterial color="#ea580c" clearcoat={1.0} clearcoatRoughness={0.1} metalness={0.3} roughness={0.3} />
      </mesh>
      {/* Yellow racing accent trim */}
      <mesh position={[0, 0.56, 0.96]}>
        <boxGeometry args={[1.08, 0.08, 0.62]} />
        <meshStandardMaterial color="#fbbf24" roughness={0.38} />
      </mesh>

      {/* Sculpted Rear Cabin (Clear Coat) */}
      <mesh geometry={geos.rearCabin} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#f97316"
          clearcoat={1.0}
          clearcoatRoughness={0.08}
          metalness={0.35}
          roughness={0.28}
        />
      </mesh>
      {/* Low side sills */}
      {[-0.58, 0.58].map((x, i) => (
        <mesh key={i} position={[x, 0.54, 0.16]} castShadow>
          <boxGeometry args={[0.08, 0.34, 0.86]} />
          <meshStandardMaterial color="#f97316" roughness={0.36} />
        </mesh>
      ))}

      {/* Curved Windshield & Tubular Frame Pillars */}
      <mesh position={[0, 1.24, 0.88]} rotation={[-0.2, 0, 0]}>
        <boxGeometry args={[1.02, 0.46, 0.05]} />
        <meshStandardMaterial color="#bae6fd" transparent opacity={0.52} roughness={0.08} metalness={0.35} />
      </mesh>
      {[
        [0.52, 1.26, 0.84],
        [-0.52, 1.26, 0.84],
        [0.57, 1.28, -0.94],
        [-0.57, 1.28, -0.94],
      ].map(([x, y, z], i) => (
        <mesh key={i} position={[x, y, z]} castShadow>
          <cylinderGeometry args={[0.028, 0.028, 0.58, 8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.45} metalness={0.55} />
        </mesh>
      ))}

      {/* Arched Canvas Roof */}
      <mesh geometry={geos.canvasRoof} castShadow receiveShadow>
        <meshStandardMaterial color="#1e293b" roughness={0.92} metalness={0.04} />
      </mesh>

      {/* Sculpted Chrome Headlight */}
      <mesh geometry={geos.headlightCup} position={[0, 0.74, 1.32]} castShadow>
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.16} />
      </mesh>
      <mesh position={[0, 0.74, 1.39]}>
        <sphereGeometry args={[0.13, 14, 12]} />
        <meshStandardMaterial color="#fef9c3" emissive="#fde047" emissiveIntensity={1.6} />
      </mesh>

      {/* Side Mirrors & Turn Signals */}
      <SideMirror position={[0.52, 1.18, 0.82]} side={1} color="#1e293b" />
      <SideMirror position={[-0.52, 1.18, 0.82]} side={-1} color="#1e293b" />
      {[-0.4, 0.4].map((x, i) => (
        <mesh key={i} position={[x, 0.82, 1.26]}>
          <sphereGeometry args={[0.055, 10, 8]} />
          <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={0.9} />
        </mesh>
      ))}

      {/* Rear Engine Louver Grille + License Plate + Taillights + Muffler */}
      <GrilleSlats position={[0, 0.68, -1.21]} width={0.62} height={0.28} slats={4} chrome={false} />
      <LicensePlate position={[0, 0.44, -1.22]} rotation={[0, Math.PI, 0]} scale={0.85} />
      <LicensePlate position={[0, 0.46, 1.34]} scale={0.8} />
      {[-0.45, 0.45].map((x, i) => (
        <mesh key={i} position={[x, 0.66, -1.2]}>
          <boxGeometry args={[0.18, 0.11, 0.05]} />
          <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.4} />
        </mesh>
      ))}
      <ExhaustMuffler position={[-0.36, 0.3, -1.12]} length={0.36} radius={0.052} />

      <Driver position={[0, 0.54, 0.12]} helmetColor="#facc15" shirtColor="#0f172a" leanForward={0.08} scale={0.92} />
    </group>
  );
};

const RxKingMesh: React.FC<{ steerAngle: number; wheelSpin: number }> = ({
  steerAngle,
  wheelSpin,
}) => {
  const geos = useMemo(() => {
    // Iconic RX-King sculpted fuel tank
    const tank = buildSideExtrude(
      [
        [-0.08, 0.76],
        [0.58, 0.78],
        [0.64, 0.92],
        [0.44, 1.02],
        [0.06, 0.98],
        [-0.1, 0.86],
      ],
      0.4,
      0.045,
      0.045,
      4
    );
    // Contoured classic seat
    const seat = buildSideExtrude(
      [
        [-0.92, 0.76],
        [-0.06, 0.74],
        [-0.08, 0.85],
        [-0.48, 0.86],
        [-0.88, 0.9],
        [-0.96, 0.84],
      ],
      0.32,
      0.03,
      0.03,
      3
    );
    // Sculpted 2-stroke expansion chamber exhaust (Lathe)
    const exhaust = buildLathe(
      [
        [0.032, 0],
        [0.038, 0.35],
        [0.072, 0.75],
        [0.078, 1.05],
        [0.052, 1.38],
        [0.044, 1.52],
      ],
      14
    );
    exhaust.rotateX(-Math.PI / 2);

    return { tank, seat, exhaust };
  }, []);

  return (
    <group>
      {/* Front & Rear Spoked Motorcycle Wheels */}
      <Wheel position={[0, 0.34, 1.02]} radius={0.34} width={0.14} steerAngle={steerAngle} wheelSpin={wheelSpin} rimColor="#e2e8f0" />
      <Wheel position={[0, 0.34, -0.92]} radius={0.34} width={0.16} wheelSpin={wheelSpin} rimColor="#e2e8f0" />

      {/* Front Steering Fork Assembly */}
      <group position={[0, 0.68, 0.88]} rotation={[0, steerAngle, 0]}>
        {[-0.12, 0.12].map((x, i) => (
          <mesh key={i} position={[x, -0.1, 0.08]} rotation={[-0.32, 0, 0]} castShadow>
            <cylinderGeometry args={[0.03, 0.028, 0.82, 10]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.18} />
          </mesh>
        ))}
        {/* Curved front fender */}
        <mesh position={[0, -0.06, 0.16]} rotation={[0.25, 0, 0]} castShadow>
          <cylinderGeometry args={[0.38, 0.38, 0.17, 14, 1, false, -0.55, 1.1]} />
          <meshStandardMaterial color="#dc2626" roughness={0.26} metalness={0.3} />
        </mesh>
        {/* Handlebars + Grips */}
        <mesh position={[0, 0.32, -0.04]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.78, 10]} />
          <meshStandardMaterial color="#f1f5f9" metalness={0.92} roughness={0.16} />
        </mesh>
        {[-0.36, 0.36].map((x, i) => (
          <mesh key={i} position={[x, 0.32, -0.04]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.031, 0.031, 0.16, 10]} />
            <meshStandardMaterial color="#111827" roughness={0.9} />
          </mesh>
        ))}
        {/* Twin Chrome Gauges */}
        {[-0.085, 0.085].map((x, i) => (
          <mesh key={i} position={[x, 0.35, 0.08]} rotation={[0.45, 0, 0]}>
            <cylinderGeometry args={[0.064, 0.058, 0.06, 14]} />
            <meshStandardMaterial color="#1f2937" metalness={0.7} roughness={0.25} />
          </mesh>
        ))}
        {/* Classic Round Headlight */}
        <mesh position={[0, 0.18, 0.18]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.135, 0.105, 0.15, 16]} />
          <meshStandardMaterial color="#111827" roughness={0.25} metalness={0.65} />
        </mesh>
        <mesh position={[0, 0.18, 0.25]}>
          <sphereGeometry args={[0.118, 14, 12]} />
          <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.7} />
        </mesh>
        {/* Mirrors */}
        <SideMirror position={[0.24, 0.36, -0.02]} side={1} color="#e2e8f0" />
        <SideMirror position={[-0.24, 0.36, -0.02]} side={-1} color="#e2e8f0" />
      </group>

      {/* Tubular Steel Frame & Exposed 2-Stroke Engine with 6 Cooling Fins */}
      <mesh position={[0, 0.5, 0.08]} castShadow>
        <boxGeometry args={[0.28, 0.36, 0.56]} />
        <meshStandardMaterial color="#334155" metalness={0.78} roughness={0.32} />
      </mesh>
      {[0.42, 0.46, 0.5, 0.54, 0.58, 0.62].map((y, i) => (
        <mesh key={i} position={[0, y, 0.24]}>
          <boxGeometry args={[0.38, 0.02, 0.32]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} roughness={0.2} />
        </mesh>
      ))}
      {/* Cylinder head cap */}
      <mesh position={[0, 0.66, 0.24]}>
        <cylinderGeometry args={[0.06, 0.09, 0.07, 10]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.25} />
      </mesh>

      {/* Sculpted Crimson Fuel Tank (Clear Coat) + Racing Stripe */}
      <mesh geometry={geos.tank} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#dc2626"
          clearcoat={1.0}
          clearcoatRoughness={0.06}
          metalness={0.38}
          roughness={0.24}
        />
      </mesh>
      <mesh position={[0, 0.89, 0.26]}>
        <boxGeometry args={[0.42, 0.055, 0.56]} />
        <meshStandardMaterial color="#111827" roughness={0.3} />
      </mesh>

      {/* Sculpted Seat */}
      <mesh geometry={geos.seat} castShadow>
        <meshStandardMaterial color="#111827" roughness={0.85} />
      </mesh>

      {/* Swingarm & Twin Coiled Rear Shocks */}
      <mesh position={[0, 0.38, -0.52]}>
        <boxGeometry args={[0.26, 0.07, 0.84]} />
        <meshStandardMaterial color="#1f2937" metalness={0.65} roughness={0.38} />
      </mesh>
      {[-0.15, 0.15].map((x, sideIdx) => (
        <group key={sideIdx} position={[x, 0.57, -0.78]} rotation={[0.28, 0, 0]}>
          <mesh>
            <cylinderGeometry args={[0.02, 0.02, 0.44, 8]} />
            <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.16} />
          </mesh>
          {/* Coil spring rings */}
          {[-0.14, -0.07, 0, 0.07, 0.14].map((sy, ci) => (
            <mesh key={ci} position={[0, sy, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.036, 0.01, 6, 12]} />
              <meshStandardMaterial color="#ef4444" metalness={0.6} roughness={0.3} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Tail Cowl, Taillight & Plate */}
      <mesh position={[0, 0.82, -0.98]} castShadow>
        <boxGeometry args={[0.26, 0.13, 0.24]} />
        <meshStandardMaterial color="#dc2626" roughness={0.25} />
      </mesh>
      <mesh position={[0, 0.8, -1.11]}>
        <boxGeometry args={[0.16, 0.09, 0.05]} />
        <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={1.6} />
      </mesh>
      <LicensePlate position={[0, 0.62, -1.1]} rotation={[0.2, Math.PI, 0]} scale={0.65} />

      {/* Sculpted Chrome 2-Stroke Exhaust Pipe */}
      <mesh geometry={geos.exhaust} position={[-0.24, 0.34, 0.35]} rotation={[0.08, 0, 0]} castShadow>
        <meshStandardMaterial color="#f1f5f9" metalness={0.95} roughness={0.1} />
      </mesh>
      <TwoStrokeSmoke position={[-0.24, 0.44, -1.14]} />

      <Driver position={[0, 0.78, -0.26]} helmetColor="#dc2626" shirtColor="#111827" leanForward={0.42} scale={0.96} />
    </group>
  );
};

const AngkotMesh: React.FC<{ steerAngle: number; wheelSpin: number }> = ({
  steerAngle,
  wheelSpin,
}) => {
  const geos = useMemo(() => {
    // Beveled Mikrolet cab-over minibus silhouette
    const body = buildSideExtrude(
      [
        [-1.36, 0.42],
        [1.36, 0.42],
        [1.4, 0.96],
        [1.22, 1.62],
        [0.95, 1.7],
        [-1.24, 1.7],
        [-1.38, 1.56],
      ],
      1.48,
      0.06,
      0.06,
      3
    );
    const roofCap = buildSideExtrude(
      [
        [-1.26, 1.68],
        [0.98, 1.68],
        [0.92, 1.75],
        [-1.2, 1.75],
      ],
      1.42,
      0.03,
      0.03,
      2
    );
    return { body, roofCap };
  }, []);

  return (
    <group>
      {/* 4 Detailed Wheels */}
      <Wheel position={[0.73, 0.3, 0.92]} radius={0.3} width={0.22} steerAngle={steerAngle} wheelSpin={wheelSpin} />
      <Wheel position={[-0.73, 0.3, 0.92]} radius={0.3} width={0.22} steerAngle={steerAngle} wheelSpin={wheelSpin} />
      <Wheel position={[0.73, 0.3, -0.92]} radius={0.3} width={0.22} wheelSpin={wheelSpin} />
      <Wheel position={[-0.73, 0.3, -0.92]} radius={0.3} width={0.22} wheelSpin={wheelSpin} />

      {/* Sculpted Sky-Blue Minibus Body (Clear Coat) */}
      <mesh geometry={geos.body} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#0284c7"
          clearcoat={1.0}
          clearcoatRoughness={0.08}
          metalness={0.35}
          roughness={0.28}
        />
      </mesh>
      {/* White Roof Cap */}
      <mesh geometry={geos.roofCap} castShadow>
        <meshStandardMaterial color="#f8fafc" roughness={0.38} />
      </mesh>
      {/* Bold Yellow Side Stripe */}
      <mesh position={[0, 0.72, 0.01]}>
        <boxGeometry args={[1.53, 0.17, 2.74]} />
        <meshStandardMaterial color="#facc15" roughness={0.36} />
      </mesh>

      {/* Tubular Roof Rack + Strapped Cargo */}
      <group position={[0, 1.81, -0.22]}>
        <mesh castShadow>
          <boxGeometry args={[1.18, 0.06, 1.56]} />
          <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.3} />
        </mesh>
        <mesh position={[0.16, 0.12, -0.28]} castShadow>
          <boxGeometry args={[0.56, 0.18, 0.52]} />
          <meshStandardMaterial color="#d97706" roughness={0.85} />
        </mesh>
        <mesh position={[-0.22, 0.1, 0.24]} castShadow>
          <boxGeometry args={[0.42, 0.14, 0.44]} />
          <meshStandardMaterial color="#16a34a" roughness={0.8} />
        </mesh>
      </group>

      {/* Windshield + Glowing Trayek Route Sign */}
      <mesh position={[0, 1.32, 1.34]} rotation={[-0.26, 0, 0]}>
        <boxGeometry args={[1.28, 0.48, 0.05]} />
        <meshStandardMaterial color="#0f172a" transparent opacity={0.68} roughness={0.08} metalness={0.68} />
      </mesh>
      <mesh position={[0, 1.58, 1.28]} rotation={[-0.2, 0, 0]}>
        <boxGeometry args={[1.08, 0.12, 0.05]} />
        <meshStandardMaterial color="#fef08a" emissive="#facc15" emissiveIntensity={0.5} />
      </mesh>

      {/* Side Windows (segmented with pillars) */}
      {[-0.75, 0.75].map((x, sideIdx) =>
        [0.52, -0.28, -0.95].map((z, wi) => (
          <mesh key={`${sideIdx}_${wi}`} position={[x, 1.34, z]}>
            <boxGeometry args={[0.03, 0.42, wi === 1 ? 0.68 : 0.52]} />
            <meshStandardMaterial color="#0f172a" roughness={0.1} metalness={0.78} />
          </mesh>
        ))
      )}

      {/* Side Mirrors */}
      <SideMirror position={[0.74, 1.22, 1.12]} side={1} color="#0284c7" />
      <SideMirror position={[-0.74, 1.22, 1.12]} side={-1} color="#0284c7" />

      {/* Slatted Radiator Grille, Headlights, Bumpers & License Plates */}
      <GrilleSlats position={[0, 0.76, 1.42]} width={0.88} height={0.22} slats={4} chrome={false} />
      {[-0.55, 0.55].map((x, i) => (
        <mesh key={i} position={[x, 0.78, 1.43]}>
          <boxGeometry args={[0.24, 0.15, 0.05]} />
          <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.55} />
        </mesh>
      ))}
      <mesh position={[0, 0.44, 1.46]} castShadow>
        <boxGeometry args={[1.54, 0.16, 0.14]} />
        <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.45} />
      </mesh>
      <mesh position={[0, 0.44, -1.44]} castShadow>
        <boxGeometry args={[1.54, 0.16, 0.14]} />
        <meshStandardMaterial color="#1e293b" roughness={0.48} metalness={0.45} />
      </mesh>
      <LicensePlate position={[0, 0.45, 1.54]} />
      <LicensePlate position={[0, 0.45, -1.52]} rotation={[0, Math.PI, 0]} />

      {/* Taillights & Exhaust */}
      {[-0.56, 0.56].map((x, i) => (
        <mesh key={i} position={[x, 0.72, -1.41]}>
          <boxGeometry args={[0.22, 0.18, 0.05]} />
          <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.45} />
        </mesh>
      ))}
      <ExhaustMuffler position={[-0.45, 0.3, -1.36]} length={0.38} radius={0.055} />

      <Driver position={[-0.28, 0.92, 0.72]} helmetColor="#38bdf8" shirtColor="#1e293b" scale={0.78} />
    </group>
  );
};

const KijangMesh: React.FC<{ steerAngle: number; wheelSpin: number }> = ({
  steerAngle,
  wheelSpin,
}) => {
  const geos = useMemo(() => {
    // Classic 90s two-box Toyota Kijang Super silhouette
    const upperBody = buildSideExtrude(
      [
        [-1.5, 0.64],
        [1.48, 0.64],
        [1.48, 1.04],
        [0.72, 1.12],
        [0.48, 1.66],
        [-1.34, 1.66],
        [-1.52, 1.1],
      ],
      1.52,
      0.055,
      0.055,
      3
    );
    const lowerClad = buildSideExtrude(
      [
        [-1.52, 0.38],
        [1.52, 0.38],
        [1.52, 0.68],
        [-1.52, 0.68],
      ],
      1.56,
      0.035,
      0.035,
      2
    );
    return { upperBody, lowerClad };
  }, []);

  return (
    <group>
      {/* 4 Detailed Wheels */}
      <Wheel position={[0.76, 0.32, 1.02]} radius={0.32} width={0.24} steerAngle={steerAngle} wheelSpin={wheelSpin} />
      <Wheel position={[-0.76, 0.32, 1.02]} radius={0.32} width={0.24} steerAngle={steerAngle} wheelSpin={wheelSpin} />
      <Wheel position={[0.76, 0.32, -1.0]} radius={0.32} width={0.24} wheelSpin={wheelSpin} />
      <Wheel position={[-0.76, 0.32, -1.0]} radius={0.32} width={0.24} wheelSpin={wheelSpin} />

      {/* Lower Silver Cladding + Upper Maroon Sculpted Body */}
      <mesh geometry={geos.lowerClad} castShadow receiveShadow>
        <meshStandardMaterial color="#cbd5e1" roughness={0.34} metalness={0.48} />
      </mesh>
      <mesh geometry={geos.upperBody} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#991b1b"
          clearcoat={1.0}
          clearcoatRoughness={0.08}
          metalness={0.38}
          roughness={0.26}
        />
      </mesh>

      {/* Windshield, Segmented Side Windows & Rear Window */}
      <mesh position={[0, 1.38, 0.62]} rotation={[-0.4, 0, 0]}>
        <boxGeometry args={[1.32, 0.54, 0.05]} />
        <meshStandardMaterial color="#0f172a" transparent opacity={0.64} roughness={0.08} metalness={0.7} />
      </mesh>
      {[-0.77, 0.77].map((x, sideIdx) =>
        [0.14, -0.5, -1.06].map((z, wi) => (
          <mesh key={`${sideIdx}_${wi}`} position={[x, 1.38, z]}>
            <boxGeometry args={[0.03, 0.42, wi === 2 ? 0.44 : 0.52]} />
            <meshStandardMaterial color="#0f172a" roughness={0.1} metalness={0.78} />
          </mesh>
        ))
      )}
      <mesh position={[0, 1.38, -1.44]} rotation={[0.28, 0, 0]}>
        <boxGeometry args={[1.24, 0.4, 0.04]} />
        <meshStandardMaterial color="#0f172a" roughness={0.1} metalness={0.78} />
      </mesh>

      {/* Roof Rails & Side Mirrors */}
      {[-0.56, 0.56].map((x, i) => (
        <mesh key={i} position={[x, 1.72, -0.42]}>
          <boxGeometry args={[0.05, 0.05, 1.55]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
        </mesh>
      ))}
      <SideMirror position={[0.74, 1.18, 0.58]} side={1} color="#cbd5e1" />
      <SideMirror position={[-0.74, 1.18, 0.58]} side={-1} color="#cbd5e1" />

      {/* Slatted Chrome Grille, Headlights, Chrome Bumpers & Plates */}
      <GrilleSlats position={[0, 0.86, 1.51]} width={0.94} height={0.24} slats={4} chrome={true} />
      {[-0.58, 0.58].map((x, i) => (
        <mesh key={i} position={[x, 0.88, 1.52]}>
          <boxGeometry args={[0.26, 0.16, 0.05]} />
          <meshStandardMaterial color="#fef9c3" emissive="#fde047" emissiveIntensity={1.55} />
        </mesh>
      ))}
      <mesh position={[0, 0.46, 1.6]} castShadow>
        <boxGeometry args={[1.6, 0.15, 0.14]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.16} />
      </mesh>
      <mesh position={[0, 0.46, -1.6]} castShadow>
        <boxGeometry args={[1.6, 0.15, 0.14]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.9} roughness={0.16} />
      </mesh>
      <LicensePlate position={[0, 0.46, 1.68]} />
      <LicensePlate position={[0, 0.46, -1.68]} rotation={[0, Math.PI, 0]} />

      {/* Classic Vertical Taillights & Exhaust */}
      {[-0.63, 0.63].map((x, i) => (
        <mesh key={i} position={[x, 0.88, -1.55]}>
          <boxGeometry args={[0.18, 0.34, 0.05]} />
          <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.45} />
        </mesh>
      ))}
      <ExhaustMuffler position={[-0.48, 0.32, -1.48]} length={0.38} radius={0.055} />

      <Driver position={[-0.28, 0.92, 0.18]} helmetColor="#f8fafc" shirtColor="#991b1b" scale={0.78} />
    </group>
  );
};

const VespaMesh: React.FC<{ steerAngle: number; wheelSpin: number }> = ({
  steerAngle,
  wheelSpin,
}) => {
  const geos = useMemo(() => {
    // Iconic curved Vespa PX legshield + footboard + rear frame
    const chassis = buildSideExtrude(
      [
        [-1.08, 0.46],
        [-0.36, 0.3],
        [0.44, 0.3],
        [0.68, 0.46],
        [0.54, 0.98],
        [0.42, 0.98],
        [0.5, 0.44],
        [-0.14, 0.42],
        [-0.28, 0.78],
        [-0.98, 0.78],
        [-1.12, 0.62],
      ],
      0.54,
      0.04,
      0.04,
      3
    );
    // Rounded retro side cowls ("tepong")
    const sideCowl = buildSideExtrude(
      [
        [-1.06, 0.44],
        [-0.34, 0.42],
        [-0.24, 0.68],
        [-0.55, 0.78],
        [-0.98, 0.74],
      ],
      0.68,
      0.055,
      0.055,
      4
    );
    // Contoured cream classic saddle seat
    const seat = buildSideExtrude(
      [
        [-0.92, 0.78],
        [-0.18, 0.78],
        [-0.16, 0.92],
        [-0.56, 0.94],
        [-0.9, 0.92],
      ],
      0.42,
      0.035,
      0.035,
      3
    );
    return { chassis, sideCowl, seat };
  }, []);

  return (
    <group>
      {/* Scooter Wheels */}
      <Wheel position={[0, 0.27, 0.86]} radius={0.27} width={0.14} steerAngle={steerAngle} wheelSpin={wheelSpin} rimColor="#f8fafc" />
      <Wheel position={[0, 0.27, -0.78]} radius={0.27} width={0.15} wheelSpin={wheelSpin} rimColor="#f8fafc" />

      {/* Sculpted Mint-Green Legshield & Rounded Rear Cowls (Clear Coat) */}
      <mesh geometry={geos.chassis} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#10b981"
          clearcoat={1.0}
          clearcoatRoughness={0.07}
          metalness={0.35}
          roughness={0.25}
        />
      </mesh>
      <mesh geometry={geos.sideCowl} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#10b981"
          clearcoat={1.0}
          clearcoatRoughness={0.07}
          metalness={0.35}
          roughness={0.25}
        />
      </mesh>
      {/* Chrome horn nose trim ("hidung dasi") */}
      <mesh position={[0, 0.7, 0.62]} rotation={[-0.22, 0, 0]}>
        <boxGeometry args={[0.14, 0.34, 0.06]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.2} />
      </mesh>
      {/* Curved front mudguard */}
      <mesh position={[0, 0.44, 0.86]} castShadow>
        <sphereGeometry args={[0.24, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56]} />
        <meshStandardMaterial color="#10b981" roughness={0.24} metalness={0.24} />
      </mesh>

      {/* Steering Column + Classic Vespa Headset + Retro Mirrors */}
      <group position={[0, 0.98, 0.52]} rotation={[0, steerAngle, 0]}>
        <mesh position={[0, 0.04, 0]} castShadow>
          <boxGeometry args={[0.64, 0.12, 0.16]} />
          <meshStandardMaterial color="#10b981" roughness={0.24} metalness={0.26} />
        </mesh>
        {/* Chrome Headlight Ring & Lamp */}
        <mesh position={[0, 0.05, 0.09]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.115, 0.115, 0.05, 16]} />
          <meshStandardMaterial color="#f1f5f9" metalness={0.92} roughness={0.14} />
        </mesh>
        <mesh position={[0, 0.05, 0.12]}>
          <sphereGeometry args={[0.1, 14, 12]} />
          <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.65} />
        </mesh>
        {/* Leather Grips */}
        {[-0.36, 0.36].map((x, i) => (
          <mesh key={i} position={[x, 0.04, -0.02]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.03, 0.03, 0.14, 10]} />
            <meshStandardMaterial color="#78350f" roughness={0.85} />
          </mesh>
        ))}
        <SideMirror position={[0.24, 0.1, 0]} side={1} color="#e2e8f0" />
        <SideMirror position={[-0.24, 0.1, 0]} side={-1} color="#e2e8f0" />
      </group>

      {/* Contoured Cream Seat */}
      <mesh geometry={geos.seat} castShadow>
        <meshStandardMaterial color="#fef3c7" roughness={0.78} />
      </mesh>
      {/* Chrome Rear Luggage Rack */}
      <mesh position={[0, 0.84, -1.04]}>
        <boxGeometry args={[0.38, 0.04, 0.28]} />
        <meshStandardMaterial color="#e2e8f0" metalness={0.92} roughness={0.16} />
      </mesh>
      {/* Mounted Side Spare Wheel */}
      <group position={[0.38, 0.56, -0.64]} rotation={[0, 0, Math.PI / 2]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.24, 0.24, 0.12, 16]} />
          <meshStandardMaterial color="#18181b" roughness={0.85} />
        </mesh>
        <mesh>
          <cylinderGeometry args={[0.14, 0.14, 0.13, 12]} />
          <meshStandardMaterial color="#fef3c7" roughness={0.38} />
        </mesh>
      </group>

      {/* Taillight, License Plate & Muffler */}
      <mesh position={[0, 0.68, -1.12]}>
        <boxGeometry args={[0.14, 0.11, 0.05]} />
        <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.5} />
      </mesh>
      <LicensePlate position={[0, 0.5, -1.12]} rotation={[0, Math.PI, 0]} scale={0.62} />
      <ExhaustMuffler position={[-0.22, 0.24, -0.94]} length={0.34} radius={0.04} />

      <Driver position={[0, 0.78, -0.22]} helmetColor="#fef3c7" shirtColor="#d97706" leanForward={0.12} scale={0.94} />
    </group>
  );
};

const TrukOlengMesh: React.FC<{ steerAngle: number; wheelSpin: number }> = ({
  steerAngle,
  wheelSpin,
}) => {
  const geos = useMemo(() => {
    // Beveled Mitsubishi Canter cab-over silhouette
    const cab = buildSideExtrude(
      [
        [0.48, 0.62],
        [1.68, 0.62],
        [1.72, 1.24],
        [1.58, 1.88],
        [1.36, 1.98],
        [0.54, 1.98],
        [0.46, 1.86],
      ],
      1.76,
      0.06,
      0.06,
      3
    );
    // Flared Chrome Telolet Basuri Air Horn (Lathe)
    const horn = buildLathe(
      [
        [0.024, 0],
        [0.032, 0.28],
        [0.046, 0.44],
        [0.092, 0.58],
        [0.082, 0.58],
      ],
      14
    );
    horn.rotateX(Math.PI / 2);

    return { cab, horn };
  }, []);

  return (
    <group>
      {/* Heavy Truck Wheels */}
      <Wheel position={[0.88, 0.38, 1.12]} radius={0.38} width={0.28} steerAngle={steerAngle} wheelSpin={wheelSpin} rimColor="#eab308" />
      <Wheel position={[-0.88, 0.38, 1.12]} radius={0.38} width={0.28} steerAngle={steerAngle} wheelSpin={wheelSpin} rimColor="#eab308" />
      <Wheel position={[0.88, 0.38, -1.08]} radius={0.38} width={0.36} wheelSpin={wheelSpin} rimColor="#eab308" />
      <Wheel position={[-0.88, 0.38, -1.08]} radius={0.38} width={0.36} wheelSpin={wheelSpin} rimColor="#eab308" />

      {/* Steel Chassis Frame Rails */}
      <mesh position={[0, 0.56, -0.05]} castShadow>
        <boxGeometry args={[1.38, 0.22, 3.25]} />
        <meshStandardMaterial color="#1e293b" roughness={0.72} />
      </mesh>

      {/* Sculpted Yellow Pantura Canter Cab (Clear Coat) */}
      <mesh geometry={geos.cab} castShadow receiveShadow>
        <meshPhysicalMaterial
          color="#eab308"
          clearcoat={1.0}
          clearcoatRoughness={0.08}
          metalness={0.35}
          roughness={0.28}
        />
      </mesh>
      {/* Wide Cab Windshield */}
      <mesh position={[0, 1.54, 1.69]} rotation={[-0.18, 0, 0]}>
        <boxGeometry args={[1.56, 0.52, 0.05]} />
        <meshStandardMaterial color="#0f172a" transparent opacity={0.66} roughness={0.08} metalness={0.68} />
      </mesh>
      {/* Custom Red Aerodynamic Sun Visor */}
      <mesh position={[0, 1.84, 1.7]} rotation={[0.25, 0, 0]}>
        <boxGeometry args={[1.64, 0.14, 0.14]} />
        <meshStandardMaterial color="#ef4444" roughness={0.32} />
      </mesh>

      {/* Cab Roof Marker Lights */}
      {[-0.44, 0, 0.44].map((x, i) => (
        <mesh key={i} position={[x, 2.02, 1.4]}>
          <boxGeometry args={[0.14, 0.08, 0.1]} />
          <meshStandardMaterial color="#fbbf24" emissive="#f59e0b" emissiveIntensity={1.55} />
        </mesh>
      ))}

      {/* Twin Flared Chrome Telolet Basuri Air Horns! */}
      {[-0.64, 0.64].map((x, i) => (
        <mesh key={i} geometry={geos.horn} position={[x, 2.04, 0.94]} castShadow>
          <meshStandardMaterial color="#f8fafc" metalness={0.96} roughness={0.1} />
        </mesh>
      ))}

      {/* Tall Truck Side Mirrors */}
      <SideMirror position={[0.88, 1.48, 1.5]} side={1} color="#ef4444" />
      <SideMirror position={[-0.88, 1.48, 1.5]} side={-1} color="#ef4444" />

      {/* Slatted Grille, Low Custom Pantura Chrome Bumper, Headlights & Fog Lights */}
      <GrilleSlats position={[0, 1.02, 1.74]} width={1.08} height={0.28} slats={4} chrome={true} />
      <mesh position={[0, 0.48, 1.78]} castShadow>
        <boxGeometry args={[1.88, 0.34, 0.22]} />
        <meshStandardMaterial color="#ef4444" roughness={0.28} metalness={0.32} />
      </mesh>
      <mesh position={[0, 0.48, 1.9]}>
        <boxGeometry args={[1.64, 0.09, 0.04]} />
        <meshStandardMaterial color="#f8fafc" metalness={0.94} roughness={0.12} />
      </mesh>
      {[-0.68, 0.68].map((x, i) => (
        <mesh key={i} position={[x, 0.92, 1.74]}>
          <boxGeometry args={[0.28, 0.18, 0.05]} />
          <meshStandardMaterial color="#fef9c3" emissive="#fef08a" emissiveIntensity={1.6} />
        </mesh>
      ))}
      {[-0.62, 0.62].map((x, i) => (
        <mesh key={i} position={[x, 0.42, 1.91]}>
          <cylinderGeometry args={[0.075, 0.075, 0.04, 12]} />
          <meshStandardMaterial color="#fde047" emissive="#facc15" emissiveIntensity={1.4} />
        </mesh>
      ))}
      <LicensePlate position={[0, 0.48, 1.93]} />

      {/* Detailed Wooden Cargo Bed ("Bak Kayu") with Individual Horizontal Slats & Ribs */}
      <group position={[0, 1.32, -0.78]}>
        {/* Inner bed core */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.76, 1.18, 2.22]} />
          <meshStandardMaterial color="#15803d" roughness={0.62} />
        </mesh>
        {/* Horizontal wooden planks along left & right sides */}
        {[-0.42, -0.14, 0.14, 0.42].map((y, idx) => (
          <mesh key={idx} position={[0, y, 0]}>
            <boxGeometry args={[1.86, 0.2, 2.26]} />
            <meshStandardMaterial
              color={idx === 1 ? '#eab308' : idx === 3 ? '#ef4444' : '#16a34a'}
              roughness={0.5}
            />
          </mesh>
        ))}
        {/* Vertical wooden/steel structural stakes */}
        {[-0.95, -0.32, 0.32, 0.95].map((z, i) => (
          <mesh key={i} position={[0, 0, z]} castShadow>
            <boxGeometry args={[1.9, 1.24, 0.09]} />
            <meshStandardMaterial color="#1e293b" roughness={0.6} metalness={0.35} />
          </mesh>
        ))}
        {/* Side underrun safety bars */}
        {[-0.92, 0.92].map((x, i) => (
          <mesh key={i} position={[x, -0.74, 0.15]}>
            <boxGeometry args={[0.06, 0.1, 1.2]} />
            <meshStandardMaterial color="#facc15" roughness={0.4} />
          </mesh>
        ))}
      </group>

      {/* Rear Taillights, Plate & Twin Exhaust Mufflers */}
      {[-0.66, 0.66].map((x, i) => (
        <mesh key={i} position={[x, 0.72, -1.93]}>
          <boxGeometry args={[0.3, 0.14, 0.05]} />
          <meshStandardMaterial color="#ef4444" emissive="#dc2626" emissiveIntensity={1.5} />
        </mesh>
      ))}
      <LicensePlate position={[0, 0.64, -1.94]} rotation={[0, Math.PI, 0]} />
      <ExhaustMuffler position={[-0.55, 0.44, -1.84]} length={0.44} radius={0.068} />
      <ExhaustMuffler position={[0.55, 0.44, -1.84]} length={0.44} radius={0.068} />

      <Driver position={[-0.36, 1.12, 1.15]} helmetColor="#ef4444" shirtColor="#facc15" scale={0.8} />
    </group>
  );
};

export const VehicleModel: React.FC<VehicleModelProps> = ({
  vehicleId,
  steerAngle = 0,
  wheelSpin = 0,
  isDrifting = false,
  driftLevel = 0,
  boostActive = false,
  invincible = false,
  stunSpin = 0,
  isFppHidden = false,
  slipIntensity = 0,
}) => {
  const weather = useGameStore((s) => s.weather);
  const showBeams = weather === 'hujan' || weather === 'senja';
  const isWet = weather === 'hujan';

  const vfxConfig = useMemo(() => {
    switch (vehicleId) {
      case 'bajaj':
        return {
          rearZ: -0.78,
          halfW: 0.66,
          exhausts: [[-0.36, 0.3, -1.32] as [number, number, number]],
          headlights: [[0, 0.74, 1.4] as [number, number, number]],
          flameScale: 0.95,
        };
      case 'rxking':
        return {
          rearZ: -0.92,
          halfW: 0.24,
          exhausts: [[-0.24, 0.44, -1.14] as [number, number, number]],
          headlights: [[0, 0.86, 1.12] as [number, number, number]],
          flameScale: 1.05,
        };
      case 'angkot':
        return {
          rearZ: -0.92,
          halfW: 0.74,
          exhausts: [[-0.45, 0.3, -1.56] as [number, number, number]],
          headlights: [
            [-0.55, 0.78, 1.44] as [number, number, number],
            [0.55, 0.78, 1.44] as [number, number, number],
          ],
          flameScale: 1.0,
        };
      case 'kijang':
        return {
          rearZ: -1.0,
          halfW: 0.78,
          exhausts: [[-0.48, 0.32, -1.68] as [number, number, number]],
          headlights: [
            [-0.58, 0.88, 1.54] as [number, number, number],
            [0.58, 0.88, 1.54] as [number, number, number],
          ],
          flameScale: 1.0,
        };
      case 'vespa':
        return {
          rearZ: -0.78,
          halfW: 0.28,
          exhausts: [[-0.22, 0.24, -1.12] as [number, number, number]],
          headlights: [[0, 1.03, 0.68] as [number, number, number]],
          flameScale: 0.85,
        };
      case 'truk_oleng':
        return {
          rearZ: -1.08,
          halfW: 0.92,
          exhausts: [
            [-0.55, 0.44, -2.06] as [number, number, number],
            [0.55, 0.44, -2.06] as [number, number, number],
          ],
          headlights: [
            [-0.68, 0.92, 1.76] as [number, number, number],
            [0.68, 0.92, 1.76] as [number, number, number],
          ],
          flameScale: 1.25,
        };
    }
  }, [vehicleId]);

  if (isFppHidden) return null;

  return (
    <group rotation={[0, stunSpin, 0]}>
      {vehicleId === 'bajaj' && <BajajMesh steerAngle={steerAngle} wheelSpin={wheelSpin} />}
      {vehicleId === 'rxking' && <RxKingMesh steerAngle={steerAngle} wheelSpin={wheelSpin} />}
      {vehicleId === 'angkot' && <AngkotMesh steerAngle={steerAngle} wheelSpin={wheelSpin} />}
      {vehicleId === 'kijang' && <KijangMesh steerAngle={steerAngle} wheelSpin={wheelSpin} />}
      {vehicleId === 'vespa' && <VespaMesh steerAngle={steerAngle} wheelSpin={wheelSpin} />}
      {vehicleId === 'truk_oleng' && <TrukOlengMesh steerAngle={steerAngle} wheelSpin={wheelSpin} />}

      <HeadlightBeams active={showBeams} positions={vfxConfig.headlights} />
      <TireSlipSmoke
        intensity={slipIntensity}
        rearZ={vfxConfig.rearZ}
        halfWidth={vfxConfig.halfW}
        isWet={isWet}
      />
      <DriftSparks
        active={isDrifting}
        level={driftLevel}
        rearZ={vfxConfig.rearZ}
        halfWidth={vfxConfig.halfW}
      />
      <BoostFlame
        active={boostActive}
        positions={vfxConfig.exhausts}
        scale={vfxConfig.flameScale}
      />
      <InvincibleAura active={invincible} />
    </group>
  );
};

/* ======================== IMMERSIVE FPP COCKPIT ======================== */

export const FPPCockpit: React.FC<FPPCockpitProps> = ({
  vehicleId,
  steerAngle,
  speedKmh,
  rpmRatio,
  boostActive,
  driftLevel,
}) => {
  const spec = VEHICLES[vehicleId];
  const isBike = vehicleId === 'rxking' || vehicleId === 'vespa';
  const isBajaj = vehicleId === 'bajaj';
  const isTruck = vehicleId === 'truk_oleng';

  const speedRatio = Math.min(1, Math.max(0, speedKmh / 180));
  const needleAngle = 2.1 - speedRatio * 4.2;
  const accentGlow =
    boostActive
      ? '#38bdf8'
      : driftLevel === 1 || driftLevel === 2 || driftLevel === 3
      ? DRIFT_COLORS[driftLevel]
      : '#22c55e';

  return (
    <group position={[0, spec.physics.cockpitHeight, spec.physics.cockpitForward]}>
      {isBike || isBajaj ? (
        <group>
          {isBajaj && (
            <group>
              <mesh position={[0.52, 0.08, 0.52]}>
                <cylinderGeometry args={[0.024, 0.024, 0.68, 8]} />
                <meshStandardMaterial color="#1e293b" roughness={0.5} />
              </mesh>
              <mesh position={[-0.52, 0.08, 0.52]}>
                <cylinderGeometry args={[0.024, 0.024, 0.68, 8]} />
                <meshStandardMaterial color="#1e293b" roughness={0.5} />
              </mesh>
              <mesh position={[0, 0.4, 0.48]}>
                <boxGeometry args={[1.12, 0.09, 0.2]} />
                <meshStandardMaterial color="#0f172a" roughness={0.9} />
              </mesh>
              <mesh position={[0, -0.34, 0.72]}>
                <boxGeometry args={[0.96, 0.26, 0.46]} />
                <meshStandardMaterial color="#f97316" roughness={0.35} />
              </mesh>
            </group>
          )}

          <group position={[0, -0.25, 0.48]} rotation={[0, steerAngle * 0.72, -steerAngle * 0.12]}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.022, 0.022, 0.76, 12]} />
              <meshStandardMaterial
                color={vehicleId === 'vespa' ? '#10b981' : '#e2e8f0'}
                metalness={vehicleId === 'vespa' ? 0.3 : 0.9}
                roughness={0.22}
              />
            </mesh>
            {[-0.34, 0.34].map((x, i) => (
              <group key={i} position={[x, 0, -0.02]}>
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.032, 0.032, 0.16, 10]} />
                  <meshStandardMaterial color="#111827" roughness={0.9} />
                </mesh>
                <mesh position={[0, 0.015, -0.03]}>
                  <boxGeometry args={[0.11, 0.08, 0.12]} />
                  <meshStandardMaterial color="#334155" roughness={0.75} />
                </mesh>
              </group>
            ))}

            {isBike &&
              [-0.32, 0.32].map((x, i) => (
                <group key={i} position={[x, 0.15, 0.04]}>
                  <mesh position={[0, -0.07, 0]}>
                    <cylinderGeometry args={[0.01, 0.01, 0.16, 6]} />
                    <meshStandardMaterial color="#cbd5e1" metalness={0.85} roughness={0.2} />
                  </mesh>
                  <mesh>
                    <cylinderGeometry args={[0.06, 0.06, 0.02, 12]} />
                    <meshStandardMaterial color="#38bdf8" metalness={0.95} roughness={0.08} />
                  </mesh>
                </group>
              ))}

            <group position={[0, 0.06, 0.08]} rotation={[-0.45, 0, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.095, 0.095, 0.04, 18]} />
                <meshStandardMaterial color="#0f172a" metalness={0.6} roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, -0.022]} rotation={[0, Math.PI, 0]}>
                <circleGeometry args={[0.082, 18]} />
                <meshStandardMaterial
                  color="#1e293b"
                  emissive={accentGlow}
                  emissiveIntensity={boostActive ? 0.9 : 0.3}
                />
              </mesh>
              <group position={[0, 0, -0.028]} rotation={[0, 0, needleAngle]}>
                <mesh position={[0, 0.032, 0]}>
                  <boxGeometry args={[0.01, 0.065, 0.006]} />
                  <meshBasicMaterial color="#ef4444" />
                </mesh>
              </group>
            </group>

            <mesh position={[0, -0.03, 0.05]}>
              <boxGeometry args={[0.2 * Math.max(0.08, rpmRatio), 0.018, 0.02]} />
              <meshBasicMaterial color={accentGlow} />
            </mesh>
          </group>
        </group>
      ) : (
        <group>
          <mesh position={[0, -0.34, 0.56]}>
            <boxGeometry args={[1.38, 0.28, 0.44]} />
            <meshStandardMaterial color="#1e293b" roughness={0.75} />
          </mesh>
          <mesh position={[0, -0.32, 1.05]}>
            <boxGeometry args={[1.32, 0.14, 0.65]} />
            <meshStandardMaterial color={spec.primaryColor} roughness={0.35} metalness={0.2} />
          </mesh>

          {[-0.64, 0.64].map((x, i) => (
            <mesh key={i} position={[x, 0.08, 0.58]} rotation={[0.15, 0, i === 0 ? -0.08 : 0.08]}>
              <boxGeometry args={[0.07, 0.78, 0.07]} />
              <meshStandardMaterial color={spec.primaryColor} roughness={0.4} />
            </mesh>
          ))}
          <mesh position={[0, 0.44, 0.52]}>
            <boxGeometry args={[1.36, 0.11, 0.16]} />
            <meshStandardMaterial color={isTruck ? '#ef4444' : '#0f172a'} roughness={0.6} />
          </mesh>
          <mesh position={[0, 0.34, 0.48]}>
            <boxGeometry args={[0.24, 0.065, 0.03]} />
            <meshStandardMaterial color="#38bdf8" metalness={0.9} roughness={0.1} />
          </mesh>

          <group position={[0, -0.19, 0.5]} rotation={[-0.25, 0, 0]}>
            <mesh>
              <boxGeometry args={[0.42, 0.16, 0.05]} />
              <meshStandardMaterial color="#090d16" roughness={0.4} />
            </mesh>
            <mesh position={[0.09, 0, -0.028]} rotation={[0, Math.PI, 0]}>
              <circleGeometry args={[0.062, 16]} />
              <meshStandardMaterial
                color="#0f172a"
                emissive={accentGlow}
                emissiveIntensity={boostActive ? 1.0 : 0.35}
              />
            </mesh>
            <group position={[0.09, 0, -0.032]} rotation={[0, 0, needleAngle]}>
              <mesh position={[0, 0.024, 0]}>
                <boxGeometry args={[0.008, 0.048, 0.005]} />
                <meshBasicMaterial color="#ef4444" />
              </mesh>
            </group>
            <mesh position={[-0.09, 0, -0.029]}>
              <boxGeometry args={[0.16 * Math.max(0.08, rpmRatio), 0.028, 0.008]} />
              <meshBasicMaterial color={accentGlow} />
            </mesh>
          </group>

          <group position={[0, -0.25, 0.38]} rotation={[0.38, 0, steerAngle * 1.9]}>
            <mesh>
              <torusGeometry args={[0.175, 0.022, 10, 24]} />
              <meshStandardMaterial color="#111827" roughness={0.7} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.05, 0.05, 0.03, 12]} />
              <meshStandardMaterial color="#334155" metalness={0.5} roughness={0.4} />
            </mesh>
            <mesh>
              <boxGeometry args={[0.32, 0.026, 0.02]} />
              <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.3} />
            </mesh>
            <mesh position={[0, -0.08, 0]}>
              <boxGeometry args={[0.026, 0.16, 0.02]} />
              <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.3} />
            </mesh>
            {[-0.175, 0.175].map((x, i) => (
              <mesh key={i} position={[x, 0.02, -0.015]}>
                <boxGeometry args={[0.075, 0.09, 0.08]} />
                <meshStandardMaterial color="#334155" roughness={0.75} />
              </mesh>
            ))}
          </group>
        </group>
      )}

      {(boostActive || driftLevel > 0) && (
        <pointLight
          position={[0, -0.1, 0.35]}
          color={accentGlow}
          intensity={boostActive ? 1.8 : 0.8 + driftLevel * 0.25}
          distance={2.2}
        />
      )}
    </group>
  );
};
