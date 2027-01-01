import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { Environment, Lightformer } from '@react-three/drei';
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
      hemiSky: '#c7a47c',
      hemiGround: '#3d5a34',
      hemiIntensity: 0.65,
      dirColor: '#ffbe82',
      dirIntensity: 1.65,
      envTopColor: '#b45309',
      envHorizonColor: '#d97706',
      envGroundColor: '#2d4410',
      shaftColor: '#fbbf24',
      shaftOpacity: 0.045,
      mistOpacity: trackId === 'puncak_teh' ? 0.12 : 0.04,
      gradeBrightness: -0.05,
      gradeContrast: 0.14,
      gradeSaturation: 0.14,
      gradeHue: -0.02,
      vignetteDarkness: 0.42,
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
    fogColor: trackId === 'puncak_teh' ? '#9cbeb4' : '#7cb9e8',
    fogDensity: trackId === 'puncak_teh' ? 0.0028 : 0.0016,
    hemiSky: '#5ca9e6',
    hemiGround: trackId === 'pantai_dewata' ? '#c2a66e' : '#355414',
    hemiIntensity: 0.72,
    dirColor: '#fff1d6',
    dirIntensity: 1.85,
    envTopColor: '#0284c7',
    envHorizonColor: '#7dd3fc',
    envGroundColor: '#b59457',
    shaftColor: '#fde68a',
    shaftOpacity: 0.035,
    mistOpacity: trackId === 'puncak_teh' ? 0.11 : 0.025,
    gradeBrightness: -0.04,
    gradeContrast: 0.1,
    gradeSaturation: 0.12,
    gradeHue: 0,
    vignetteDarkness: 0.34,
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
 * Procedural 2D feathered gradient texture for volumetric sun shafts.
 * Smoothly fades to alpha = 0 on ALL 4 edges (left, right, top, bottom)
 * so god ray planes dissolve seamlessly with zero visible polygon borders.
 */
function createSunShaftTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const smoothstep = (edge0: number, edge1: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
  };

  for (let y = 0; y < size; y++) {
    const v = y / (size - 1); // 0 = top, 1 = bottom
    // Soft vertical fade to 0 at both top and bottom edges
    const vFade = smoothstep(0.0, 0.28, v) * (1 - smoothstep(0.38, 1.0, v));

    for (let x = 0; x < size; x++) {
      const u = x / (size - 1); // 0 = left, 1 = right
      // Smooth bell-curve horizontal fade to 0 at both left and right edges
      const hBell = Math.pow(Math.sin(u * Math.PI), 2.4);
      // Subtle soft internal beam modulation
      const streak = 0.85 + 0.15 * Math.sin(u * Math.PI * 5.0);

      let alpha = hBell * vFade * streak;
      if (x === 0 || x === size - 1 || y === 0 || y === size - 1) {
        alpha = 0;
      }

      const val = Math.max(0, Math.min(255, Math.round(alpha * 255)));
      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = val;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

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
  const shaftTexture = useMemo(() => createSunShaftTexture(), []);

  useEffect(() => () => shaftTexture.dispose(), [shaftTexture]);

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
      {/* Soft Feathered Volumetric Sun Shaft Planes (zero visible polygon cutoffs) */}
      {shaftOpacity > 0.04 &&
        [
          [28, 36, -34, 1.05],
          [56, 40, -56, 1.35],
          [-22, 34, -50, 0.95],
          [12, 38, 34, 1.1],
        ].map(([x, y, z, sc], i) => (
          <group
            key={i}
            position={[x, y, z]}
            rotation={[0.38, 0.25, -0.52]}
            scale={[sc, 1, sc]}
          >
            <mesh>
              <planeGeometry args={[28, 86]} />
              <meshBasicMaterial
                color={shaftColor}
                map={shaftTexture}
                alphaMap={shaftTexture}
                transparent
                opacity={shaftOpacity * 1.5}
                depthWrite={false}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <mesh rotation={[0, Math.PI * 0.5, 0]}>
              <planeGeometry args={[28, 86]} />
              <meshBasicMaterial
                color={shaftColor}
                map={shaftTexture}
                alphaMap={shaftTexture}
                transparent
                opacity={shaftOpacity * 1.25}
                depthWrite={false}
                side={THREE.DoubleSide}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>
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
      {/* Exponential Volumetric-Feel Distance Fog (Sky is rendered by ShaderFX AtmosphericScatteringDome) */}
      <fogExp2 attach="fog" args={[theme.fogColor, theme.fogDensity]} />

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
          <Bloom mipmapBlur luminanceThreshold={1.15} intensity={0.45} />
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
