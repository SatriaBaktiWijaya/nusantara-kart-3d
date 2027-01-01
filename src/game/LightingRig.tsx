import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer, Sky } from '@react-three/drei';
import {
  Bloom,
  BrightnessContrast,
  EffectComposer,
  HueSaturation,
  ToneMapping,
  Vignette,
} from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import { QualityPreset, TrackId, WeatherMode } from '../types/game';
import { liveRaceData, useGameStore } from '../store/gameStore';

interface AtmosphereConfig {
  sunPosition: [number, number, number];
  sunOffset: [number, number, number];
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  fogColor: string;
  fogDensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  dirColor: string;
  dirIntensity: number;
  envTopColor: string;
  envHorizonColor: string;
  envGroundColor: string;
  shaftColor: string;
  shaftOpacity: number;
  mistOpacity: number;
  gradeBrightness: number;
  gradeContrast: number;
  gradeSaturation: number;
  gradeHue: number;
  vignetteDarkness: number;
}

function getAtmosphereConfig(weather: WeatherMode, trackId: TrackId): AtmosphereConfig {
  if (weather === 'hujan') {
    return {
      sunPosition: [60, 22, -70],
      sunOffset: [36, 48, -32],
      turbidity: 14,
      rayleigh: 0.45,
      mieCoefficient: 0.035,
      mieDirectionalG: 0.72,
      fogColor: trackId === 'puncak_teh' ? '#7b9496' : '#6f8296',
      fogDensity: trackId === 'puncak_teh' ? 0.0052 : 0.0042,
      hemiSky: '#94a3b8',
      hemiGround: '#1e293b',
      hemiIntensity: 0.95,
      dirColor: '#cbd5e1',
      dirIntensity: 1.35,
      envTopColor: '#94a3b8',
      envHorizonColor: '#cbd5e1',
      envGroundColor: '#1e293b',
      shaftColor: '#93c5fd',
      shaftOpacity: 0.035,
      mistOpacity: trackId === 'puncak_teh' ? 0.22 : 0.16,
      gradeBrightness: -0.04,
      gradeContrast: 0.12,
      gradeSaturation: -0.14,
      gradeHue: 0.04,
      vignetteDarkness: 0.48,
    };
  }

  if (weather === 'senja') {
    return {
      sunPosition: [115, 22, -88],
      sunOffset: [58, 38, -46],
      turbidity: 9.0,
      rayleigh: 2.6,
      mieCoefficient: 0.009,
      mieDirectionalG: 0.86,
      fogColor: '#e8b98a',
      fogDensity: trackId === 'puncak_teh' ? 0.0034 : 0.0024,
      hemiSky: '#fde68a',
      hemiGround: '#4d7c41',
      hemiIntensity: 0.88,
      dirColor: '#ffd9ad',
      dirIntensity: 2.4,
      envTopColor: '#f59e0b',
      envHorizonColor: '#fed7aa',
      envGroundColor: '#3f6212',
      shaftColor: '#fde68a',
      shaftOpacity: 0.11,
      mistOpacity: trackId === 'puncak_teh' ? 0.14 : 0.06,
      gradeBrightness: 0.01,
      gradeContrast: 0.1,
      gradeSaturation: 0.12,
      gradeHue: -0.02,
      vignetteDarkness: 0.36,
    };
  }

  // 'cerah' (bright vibrant tropical daylight)
  return {
    sunPosition: [85, 74, -60],
    sunOffset: [48, 65, -36],
    turbidity: 3.2,
    rayleigh: 0.95,
    mieCoefficient: 0.004,
    mieDirectionalG: 0.78,
    fogColor: trackId === 'puncak_teh' ? '#c8e4d8' : '#bae6fd',
    fogDensity: trackId === 'puncak_teh' ? 0.0032 : 0.0019,
    hemiSky: '#7dd3fc',
    hemiGround: trackId === 'pantai_dewata' ? '#e2c588' : '#3f6212',
    hemiIntensity: 0.98,
    dirColor: '#fff9eb',
    dirIntensity: 2.55,
    envTopColor: '#38bdf8',
    envHorizonColor: '#e0f2fe',
    envGroundColor: '#d4b475',
    shaftColor: '#fef9c3',
    shaftOpacity: 0.075,
    mistOpacity: trackId === 'puncak_teh' ? 0.14 : 0.04,
    gradeBrightness: 0.02,
    gradeContrast: 0.06,
    gradeSaturation: 0.14,
    gradeHue: 0,
    vignetteDarkness: 0.28,
  };
}

/**
 * InstancedMesh 3D Rain System surrounding the player smoothly in useFrame.
 */
const RainParticles: React.FC<{ count: number }> = ({ count }) => {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  const drops = useMemo(() => {
    const arr: Array<{ ox: number; oy: number; oz: number; speed: number }> = [];
    for (let i = 0; i < count; i++) {
      arr.push({
        ox: (Math.random() - 0.5) * 90,
        oy: Math.random() * 44,
        oz: (Math.random() - 0.5) * 90,
        speed: 36 + Math.random() * 18,
      });
    }
    return arr;
  }, [count]);

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const p = liveRaceData.playerPos;
    const dt = Math.min(delta, 0.05);

    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      d.oy -= d.speed * dt;
      d.ox -= 4.5 * dt; // subtle wind slant
      if (d.oy < -2) {
        d.oy = 42;
        d.ox = (Math.random() - 0.5) * 90;
        d.oz = (Math.random() - 0.5) * 90;
      }

      dummy.position.set(p.x + d.ox, p.y + d.oy, p.z + d.oz);
      dummy.rotation.set(0, 0, -0.11);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, count]} frustumCulled={false}>
      <cylinderGeometry args={[0.015, 0.015, 1.85, 3]} />
      <meshBasicMaterial
        color="#dbeafe"
        transparent
        opacity={0.45}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </instancedMesh>
  );
};

/**
 * Volumetric Light (God Rays / Sun Shafts) & Drifting Volumetric Mist Layers following player horizon.
 */
const VolumetricAtmosphere: React.FC<{
  shaftColor: string;
  shaftOpacity: number;
  mistColor: string;
  mistOpacity: number;
}> = ({ shaftColor, shaftOpacity, mistColor, mistOpacity }) => {
  const groupRef = useRef<THREE.Group>(null);
  const mistRefs = useRef<Array<THREE.Mesh | null>>([]);

  useFrame(({ clock }) => {
    const p = liveRaceData.playerPos;
    if (groupRef.current) {
      groupRef.current.position.set(p.x, p.y, p.z);
    }
    const t = clock.getElapsedTime();
    mistRefs.current.forEach((m, idx) => {
      if (!m) return;
      m.position.x = Math.sin(t * 0.14 + idx * 2.1) * 18;
      m.position.z = Math.cos(t * 0.11 + idx * 1.7) * 18;
    });
  });

  return (
    <group ref={groupRef}>
      {/* Volumetric Sun Shafts (angled additive cones cutting from sky) */}
      {shaftOpacity > 0.04 &&
        [
          [28, 34, -32, 1.0],
          [56, 38, -54, 1.35],
          [-22, 32, -48, 0.9],
          [12, 36, 34, 1.1],
        ].map(([x, y, z, sc], i) => (
          <mesh
            key={i}
            position={[x, y, z]}
            rotation={[0.38, 0.25, -0.52]}
            scale={[sc, 1, sc]}
          >
            <coneGeometry args={[12, 78, 12, 1, true]} />
            <meshBasicMaterial
              color={shaftColor}
              transparent
              opacity={shaftOpacity}
              depthWrite={false}
              side={THREE.DoubleSide}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        ))}

      {/* Drifting Layered Volumetric Mist Planes */}
      {mistOpacity > 0.05 &&
        [3.5, 9.5, 17.0].map((height, idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              mistRefs.current[idx] = el;
            }}
            position={[0, height, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[280, 280]} />
            <meshBasicMaterial
              color={mistColor}
              transparent
              opacity={mistOpacity * (1 - idx * 0.22)}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
        ))}
    </group>
  );
};

export const LightingRig: React.FC<{
  trackId: TrackId;
  quality: QualityPreset;
}> = ({ trackId, quality }) => {
  const weather = useGameStore((s) => s.weather);
  const theme = useMemo(() => getAtmosphereConfig(weather, trackId), [weather, trackId]);

  const dirLightRef = useRef<THREE.DirectionalLight>(null);
  const targetObj = useMemo(() => new THREE.Object3D(), []);
  const smoothedTarget = useRef(new THREE.Vector3(0, 0, 0));

  useFrame((_, delta) => {
    const light = dirLightRef.current;
    if (!light) return;

    const p = liveRaceData.playerPos;
    const lerpAlpha = Math.min(1, delta * 8);
    smoothedTarget.current.x = THREE.MathUtils.lerp(smoothedTarget.current.x, p.x, lerpAlpha);
    smoothedTarget.current.y = THREE.MathUtils.lerp(smoothedTarget.current.y, p.y, lerpAlpha);
    smoothedTarget.current.z = THREE.MathUtils.lerp(smoothedTarget.current.z, p.z, lerpAlpha);

    targetObj.position.copy(smoothedTarget.current);
    targetObj.updateMatrixWorld();

    light.position.set(
      smoothedTarget.current.x + theme.sunOffset[0],
      smoothedTarget.current.y + theme.sunOffset[1],
      smoothedTarget.current.z + theme.sunOffset[2]
    );
  });

  const shadowMapSize = quality === 'high' ? 2048 : 1024;
  const rainCount = quality === 'high' ? 800 : 450;

  return (
    <>
      {/* Exponential Volumetric-Feel Distance Fog */}
      <fogExp2 attach="fog" args={[theme.fogColor, theme.fogDensity]} />

      {/* Procedural Physical Sky */}
      <Sky
        distance={450000}
        sunPosition={theme.sunPosition}
        turbidity={theme.turbidity}
        rayleigh={theme.rayleigh}
        mieCoefficient={theme.mieCoefficient}
        mieDirectionalG={theme.mieDirectionalG}
      />

      {/* Offline-safe Procedural IBL Environment (no remote HDRI fetches) */}
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="ring"
          intensity={weather === 'hujan' ? 1.15 : 1.65}
          color={theme.envTopColor}
          scale={18}
          position={[0, 12, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        />
        <Lightformer
          form="rect"
          intensity={1.25}
          color={theme.envHorizonColor}
          scale={[30, 8, 1]}
          position={[0, 4, -15]}
        />
        <Lightformer
          form="rect"
          intensity={0.95}
          color={theme.envHorizonColor}
          scale={[30, 8, 1]}
          position={[0, 4, 15]}
          rotation={[0, Math.PI, 0]}
        />
        <Lightformer
          form="rect"
          intensity={0.7}
          color={theme.envGroundColor}
          scale={[35, 35, 1]}
          position={[0, -8, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        />
      </Environment>

      {/* Ambient Sky-Ground Bounce */}
      <hemisphereLight args={[theme.hemiSky, theme.hemiGround, theme.hemiIntensity]} />

      {/* Player-Following Shadow-Casting Sun */}
      <primitive object={targetObj} />
      <directionalLight
        ref={dirLightRef}
        target={targetObj}
        position={theme.sunOffset}
        color={theme.dirColor}
        intensity={theme.dirIntensity}
        castShadow
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-camera-left={-58}
        shadow-camera-right={58}
        shadow-camera-top={58}
        shadow-camera-bottom={-58}
        shadow-camera-near={1}
        shadow-camera-far={200}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />

      {/* Volumetric Sun Shafts + Drifting Mist Layers */}
      <VolumetricAtmosphere
        shaftColor={theme.shaftColor}
        shaftOpacity={theme.shaftOpacity}
        mistColor={theme.fogColor}
        mistOpacity={theme.mistOpacity}
      />

      {/* Instanced 3D Rain Streaks when weather === 'hujan' */}
      {weather === 'hujan' && <RainParticles count={rainCount} />}

      {/* High-Quality Emissive Bloom + Weather Color Grading + ACES Filmic ToneMapping */}
      {quality === 'high' && (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur luminanceThreshold={0.9} intensity={0.55} />
          <BrightnessContrast
            brightness={theme.gradeBrightness}
            contrast={theme.gradeContrast}
          />
          <HueSaturation hue={theme.gradeHue} saturation={theme.gradeSaturation} />
          <Vignette darkness={theme.vignetteDarkness} offset={0.35} />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      )}
    </>
  );
};

export default LightingRig;
