import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { TrackId, WeatherMode } from '../types/game';
import { liveRaceData, useGameStore } from '../store/gameStore';

// ============================================================================
// 1. ATMOSPHERIC SCATTERING SKY DOME (Real-Time Rayleigh + Mie GLSL)
// ============================================================================

interface AtmospherePreset {
  sunDir: [number, number, number];
  rayleighTint: [number, number, number];
  zenithTint: [number, number, number];
  mieColor: [number, number, number];
  horizonColor: [number, number, number];
  groundColor: [number, number, number];
  rayleighStrength: number;
  mieStrength: number;
  mieG: number;
  sunIntensity: number;
  cloudCoverage: number;
  cloudDarkness: number;
}

function getAtmospherePreset(trackId: TrackId, weather: WeatherMode): AtmospherePreset {
  // Base sun azimuth tuned per Indonesian circuit
  const baseSun: Record<TrackId, [number, number, number]> = {
    gapura_kota: [0.68, 0.24, -0.69],
    pantai_dewata: [0.64, 0.56, -0.52],
    puncak_teh: [0.66, 0.34, -0.67],
  };

  const [sx, sy, sz] = baseSun[trackId];

  if (weather === 'senja') {
    // Rich cinematic Indonesian golden-hour Rayleigh/Mie sunset (non-blown-out)
    const lowY = trackId === 'pantai_dewata' ? 0.14 : 0.12;
    return {
      sunDir: [sx, lowY, sz],
      rayleighTint: [0.62, 0.28, 0.18],
      zenithTint: [0.07, 0.1, 0.26],
      mieColor: [0.85, 0.44, 0.18],
      horizonColor: [0.76, 0.36, 0.18],
      groundColor: [0.16, 0.11, 0.1],
      rayleighStrength: 0.92,
      mieStrength: 0.65,
      mieG: 0.82,
      sunIntensity: 0.72,
      cloudCoverage: 0.46,
      cloudDarkness: 0.28,
    };
  }

  if (weather === 'hujan') {
    // Moody storm-blue scattering with soft overcast scatter
    return {
      sunDir: [sx, Math.max(0.28, sy * 0.72), sz],
      rayleighTint: [0.22, 0.32, 0.45],
      zenithTint: [0.08, 0.12, 0.19],
      mieColor: [0.38, 0.48, 0.6],
      horizonColor: [0.28, 0.36, 0.46],
      groundColor: [0.1, 0.13, 0.16],
      rayleighStrength: 0.62,
      mieStrength: 0.35,
      mieG: 0.62,
      sunIntensity: 0.15,
      cloudCoverage: 0.86,
      cloudDarkness: 0.62,
    };
  }

  // 'cerah' — deep tropical sapphire sky, subtle circuit flavor
  if (trackId === 'pantai_dewata') {
    return {
      sunDir: [sx, 0.58, sz],
      rayleighTint: [0.14, 0.42, 0.78],
      zenithTint: [0.04, 0.2, 0.56],
      mieColor: [0.85, 0.78, 0.62],
      horizonColor: [0.46, 0.68, 0.84],
      groundColor: [0.22, 0.34, 0.4],
      rayleighStrength: 0.85,
      mieStrength: 0.45,
      mieG: 0.78,
      sunIntensity: 0.7,
      cloudCoverage: 0.3,
      cloudDarkness: 0.12,
    };
  }

  if (trackId === 'puncak_teh') {
    return {
      sunDir: [sx, 0.44, sz],
      rayleighTint: [0.18, 0.46, 0.7],
      zenithTint: [0.07, 0.26, 0.5],
      mieColor: [0.76, 0.82, 0.74],
      horizonColor: [0.48, 0.66, 0.64],
      groundColor: [0.14, 0.24, 0.18],
      rayleighStrength: 0.8,
      mieStrength: 0.48,
      mieG: 0.76,
      sunIntensity: 0.62,
      cloudCoverage: 0.44,
      cloudDarkness: 0.18,
    };
  }

  // gapura_kota cerah
  return {
    sunDir: [sx, 0.48, sz],
    rayleighTint: [0.16, 0.42, 0.76],
    zenithTint: [0.05, 0.22, 0.54],
    mieColor: [0.84, 0.74, 0.58],
    horizonColor: [0.5, 0.66, 0.8],
    groundColor: [0.18, 0.24, 0.22],
    rayleighStrength: 0.84,
    mieStrength: 0.48,
    mieG: 0.78,
    sunIntensity: 0.68,
    cloudCoverage: 0.36,
    cloudDarkness: 0.14,
  };
}

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;

  void main() {
    vWorldDir = normalize(position);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  varying vec3 vWorldDir;

  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uRayleighTint;
  uniform vec3 uZenithTint;
  uniform vec3 uMieColor;
  uniform vec3 uHorizonColor;
  uniform vec3 uGroundColor;
  uniform float uRayleighStrength;
  uniform float uMieStrength;
  uniform float uMieG;
  uniform float uSunIntensity;
  uniform float uCloudCoverage;
  uniform float uCloudDarkness;

  const float PI = 3.14159265359;

  // Lightweight value noise for procedural cirrus/storm clouds
  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbmClouds(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += amp * noise2D(p);
      p = rot * p * 2.05 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);

    float y = dir.y;
    float clampedY = max(y, 0.0);
    float cosTheta = dot(dir, sunDir);

    // Optical depth approximation along atmospheric shell
    float opticalDepth = 1.0 / (clampedY + 0.14);
    float zenithFactor = pow(clampedY, 0.58);
    float horizonFactor = exp(-clampedY * 4.8);

    // Rayleigh phase function: 3 / (16 * PI) * (1 + cos^2(theta))
    float rayleighPhase = 0.0596831 * (1.0 + cosTheta * cosTheta);

    // Wavelength-inspired Rayleigh gradient from horizon to zenith
    vec3 rayleighBase = mix(uRayleighTint, uZenithTint, zenithFactor);
    vec3 rayleighScatter = rayleighBase * (0.68 + rayleighPhase * 2.8 * uRayleighStrength);

    // Henyey-Greenstein Mie phase function
    float g = clamp(uMieG, 0.0, 0.95);
    float g2 = g * g;
    float denom = max(0.001, 1.0 + g2 - 2.0 * g * cosTheta);
    float miePhase = (1.0 - g2) / (4.0 * PI * pow(denom, 1.5));

    // Forward-scattered Mie halo + horizon atmospheric haze
    float mieHalo = clamp(miePhase * 0.28, 0.0, 2.2) * uMieStrength;
    float sunHorizonGlow = pow(max(0.0, cosTheta * 0.5 + 0.5), 3.0) * horizonFactor * uMieStrength * 0.55;
    vec3 mieScatter = uMieColor * (mieHalo + sunHorizonGlow);

    // Combine Rayleigh + Mie + atmospheric horizon extinction
    vec3 skyColor = mix(rayleighScatter, uHorizonColor, horizonFactor * (0.72 + 0.12 * clamp(opticalDepth * 0.14, 0.0, 1.0)));
    skyColor += mieScatter * (1.0 - uCloudDarkness * 0.55);

    // Solar disc + soft atmospheric corona
    float sunDisc = smoothstep(0.9985, 0.9996, cosTheta);
    float sunCorona = pow(max(0.0, cosTheta), 64.0) * 0.55;
    float sunVisibility = smoothstep(-0.04, 0.08, y);
    skyColor += uMieColor * (sunDisc * 2.2 + sunCorona) * uSunIntensity * sunVisibility;

    // Procedural high-altitude clouds projected onto sky dome
    if (y > 0.01) {
      vec2 cloudUV = dir.xz / (clampedY + 0.22) * 1.45 + vec2(uTime * 0.012, -uTime * 0.007);
      float c = fbmClouds(cloudUV);
      float threshold = 1.0 - uCloudCoverage;
      float cloudMask = smoothstep(threshold, threshold + 0.34, c) * smoothstep(0.01, 0.22, y);
      float sunLit = pow(max(0.0, cosTheta), 4.0) * 0.6 + 0.4;
      vec3 cloudBright = mix(vec3(0.96, 0.97, 1.0), uMieColor, 0.55) * sunLit;
      vec3 cloudShadow = mix(uHorizonColor * 0.7, vec3(0.18, 0.22, 0.28), uCloudDarkness);
      vec3 cloudColor = mix(cloudShadow, cloudBright, smoothstep(0.25, 0.85, c) * (1.0 - uCloudDarkness * 0.65));
      skyColor = mix(skyColor, cloudColor, cloudMask * (0.55 + uCloudDarkness * 0.35));
    }

    // Smooth lower hemisphere blend below horizon
    float belowMask = smoothstep(0.02, -0.18, y);
    vec3 lowerColor = mix(uHorizonColor * 0.72, uGroundColor, smoothstep(0.0, -0.45, y));
    skyColor = mix(skyColor, lowerColor, belowMask);

    // Soft shoulder tone compression to preserve vivid sky without blowing out Bloom
    skyColor = skyColor / (1.0 + skyColor * 0.28);

    gl_FragColor = vec4(skyColor, 1.0);
  }
`;

const AtmosphericScatteringDome: React.FC<{ trackId: TrackId }> = ({ trackId }) => {
  const weather = useGameStore((s) => s.weather);
  const meshRef = useRef<THREE.Mesh>(null);

  const initialPreset = useMemo(() => getAtmospherePreset(trackId, weather), []);

  const material = useMemo(() => {
    const sunDir = new THREE.Vector3(...initialPreset.sunDir).normalize();
    return new THREE.ShaderMaterial({
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uSunDir: { value: sunDir },
        uRayleighTint: { value: new THREE.Color(...initialPreset.rayleighTint) },
        uZenithTint: { value: new THREE.Color(...initialPreset.zenithTint) },
        uMieColor: { value: new THREE.Color(...initialPreset.mieColor) },
        uHorizonColor: { value: new THREE.Color(...initialPreset.horizonColor) },
        uGroundColor: { value: new THREE.Color(...initialPreset.groundColor) },
        uRayleighStrength: { value: initialPreset.rayleighStrength },
        uMieStrength: { value: initialPreset.mieStrength },
        uMieG: { value: initialPreset.mieG },
        uSunIntensity: { value: initialPreset.sunIntensity },
        uCloudCoverage: { value: initialPreset.cloudCoverage },
        uCloudDarkness: { value: initialPreset.cloudDarkness },
      },
    });
  }, [initialPreset]);

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  // Scratch targets to avoid per-frame allocations
  const scratchSun = useRef(new THREE.Vector3());
  const scratchColor = useRef(new THREE.Color());
  const smoothedPos = useRef(new THREE.Vector3(0, 0, 0));

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const preset = getAtmospherePreset(trackId, weather);
    const lerpAlpha = 1 - Math.exp(-3.2 * dt);

    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;

    scratchSun.current.set(...preset.sunDir).normalize();
    (u.uSunDir.value as THREE.Vector3).lerp(scratchSun.current, lerpAlpha).normalize();

    scratchColor.current.setRGB(...preset.rayleighTint);
    (u.uRayleighTint.value as THREE.Color).lerp(scratchColor.current, lerpAlpha);

    scratchColor.current.setRGB(...preset.zenithTint);
    (u.uZenithTint.value as THREE.Color).lerp(scratchColor.current, lerpAlpha);

    scratchColor.current.setRGB(...preset.mieColor);
    (u.uMieColor.value as THREE.Color).lerp(scratchColor.current, lerpAlpha);

    scratchColor.current.setRGB(...preset.horizonColor);
    (u.uHorizonColor.value as THREE.Color).lerp(scratchColor.current, lerpAlpha);

    scratchColor.current.setRGB(...preset.groundColor);
    (u.uGroundColor.value as THREE.Color).lerp(scratchColor.current, lerpAlpha);

    u.uRayleighStrength.value = THREE.MathUtils.lerp(u.uRayleighStrength.value, preset.rayleighStrength, lerpAlpha);
    u.uMieStrength.value = THREE.MathUtils.lerp(u.uMieStrength.value, preset.mieStrength, lerpAlpha);
    u.uMieG.value = THREE.MathUtils.lerp(u.uMieG.value, preset.mieG, lerpAlpha);
    u.uSunIntensity.value = THREE.MathUtils.lerp(u.uSunIntensity.value, preset.sunIntensity, lerpAlpha);
    u.uCloudCoverage.value = THREE.MathUtils.lerp(u.uCloudCoverage.value, preset.cloudCoverage, lerpAlpha);
    u.uCloudDarkness.value = THREE.MathUtils.lerp(u.uCloudDarkness.value, preset.cloudDarkness, lerpAlpha);

    // Smoothly follow playerPos so the horizon never clips
    const mesh = meshRef.current;
    if (mesh) {
      const p = liveRaceData.playerPos;
      const posAlpha = 1 - Math.exp(-12.0 * dt);
      smoothedPos.current.x = THREE.MathUtils.lerp(smoothedPos.current.x, p.x, posAlpha);
      smoothedPos.current.y = THREE.MathUtils.lerp(smoothedPos.current.y, p.y, posAlpha);
      smoothedPos.current.z = THREE.MathUtils.lerp(smoothedPos.current.z, p.z, posAlpha);
      mesh.position.copy(smoothedPos.current);
    }
  });

  return (
    <mesh ref={meshRef} material={material} frustumCulled={false} renderOrder={-10}>
      <sphereGeometry args={[420, 40, 24]} />
    </mesh>
  );
};

// ============================================================================
// 2. GPU PARTICLES SYSTEM (100% GPU Vertex Shader — Ambient + Drift/Boost Sparks)
// ============================================================================

const AMBIENT_PARTICLE_VERT = /* glsl */ `
  attribute float aSeed;
  attribute vec3 aOffset;
  attribute float aScale;
  attribute float aSpeed;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec3 uPlayerPos;
  uniform vec3 uWeatherWeights; // x: cerah, y: senja, z: hujan

  varying float vAlpha;
  varying float vSeed;
  varying vec3 vColor;
  varying float vRainWeight;

  void main() {
    vSeed = aSeed;
    float wCerah = uWeatherWeights.x;
    float wSenja = uWeatherWeights.y;
    float wHujan = uWeatherWeights.z;
    vRainWeight = wHujan;

    // Volume dimensions around player
    vec3 boxSize = mix(vec3(68.0, 26.0, 68.0), vec3(52.0, 28.0, 52.0), wHujan);
    vec3 halfBox = boxSize * 0.5;

    // Per-weather GPU drift velocity (zero CPU loops)
    vec3 velCerah = vec3(
      sin(aSeed * 6.2831 + uTime * 0.35) * 1.4,
      0.35 + aSpeed * 0.45,
      cos(aSeed * 9.42 + uTime * 0.3) * 1.2
    );
    vec3 velSenja = vec3(
      sin(aSeed * 12.56 + uTime * 0.55) * 0.9,
      0.55 + aSpeed * 0.65,
      cos(aSeed * 7.13 + uTime * 0.45) * 0.9
    );
    vec3 velHujan = vec3(
      -4.2 - aSpeed * 1.6,
      -26.0 - aSpeed * 12.0,
      -2.4
    );

    vec3 flow = velCerah * wCerah + velSenja * wSenja + velHujan * wHujan;

    // Infinite seamless 3D toroidal wrap centered on uPlayerPos
    vec3 basePos = aOffset * boxSize + flow * uTime;
    vec3 rel = mod(basePos - uPlayerPos + halfBox, boxSize) - halfBox;

    // Gentle organic flutter for pollen / fireflies (suppressed in rain)
    float flutterAmt = (1.0 - wHujan) * 0.75;
    rel.x += sin(uTime * (1.2 + aSpeed) + aSeed * 31.41) * flutterAmt;
    rel.y += cos(uTime * (0.9 + aSpeed * 0.8) + aSeed * 19.73) * flutterAmt * 0.55;

    // Keep particles above ground relative to player
    rel.y += 6.5 * (1.0 - wHujan * 0.35);

    vec3 worldPos = uPlayerPos + rel;

    // Distance fade at volume bounds & near-camera comfort zone
    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
    float camDist = max(0.1, -mvPosition.z);
    float nearFade = smoothstep(2.0, 5.2, camDist);
    float edgeFade = 1.0 - smoothstep(0.62, 1.0, length(rel.xz) / halfBox.x);
    float heightFade = smoothstep(-2.5, 0.4, rel.y);

    // Firefly twinkle in senja, shimmering sparkle in cerah, crisp rain streaks in hujan
    float twinkle = 0.55 + 0.45 * sin(uTime * (2.6 + aSpeed * 3.2) + aSeed * 43.0);
    float cerahAlpha = 0.42 * twinkle;
    float senjaAlpha = (0.48 + 0.42 * pow(twinkle, 2.0));
    float hujanAlpha = 0.58;

    vAlpha = (cerahAlpha * wCerah + senjaAlpha * wSenja + hujanAlpha * wHujan) * nearFade * edgeFade * heightFade;

    // Weather-adaptive palette
    vec3 colCerah = mix(vec3(0.75, 0.96, 1.0), vec3(1.0, 0.97, 0.84), fract(aSeed * 7.3));
    vec3 colSenja = mix(vec3(1.0, 0.72, 0.24), vec3(1.25, 0.92, 0.38), pow(twinkle, 2.0));
    vec3 colHujan = mix(vec3(0.66, 0.82, 0.96), vec3(0.86, 0.94, 1.0), fract(aSeed * 3.7));
    vColor = colCerah * wCerah + colSenja * wSenja + colHujan * wHujan;

    float baseSize = aScale * mix(16.0, 26.0, wHujan);
    gl_PointSize = clamp((baseSize * uPixelRatio) / camDist, 1.5, 34.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const AMBIENT_PARTICLE_FRAG = /* glsl */ `
  precision mediump float;

  varying float vAlpha;
  varying float vSeed;
  varying vec3 vColor;
  varying float vRainWeight;

  void main() {
    if (vAlpha < 0.01) discard;

    vec2 uv = gl_PointCoord - 0.5;

    // Soft glowing orb for cerah pollen & senja fireflies
    float orbDist = length(uv);
    float orbShape = smoothstep(0.5, 0.06, orbDist);
    float orbCore = smoothstep(0.24, 0.0, orbDist) * 0.65;

    // Slanted driving rain streak for hujan
    vec2 slanted = vec2(uv.x + uv.y * 0.18, uv.y);
    float streakX = smoothstep(0.11, 0.01, abs(slanted.x));
    float streakY = smoothstep(0.5, 0.08, abs(slanted.y));
    float rainShape = streakX * streakY;

    float shape = mix(orbShape + orbCore, rainShape, vRainWeight);
    float alpha = shape * vAlpha;
    if (alpha < 0.01) discard;

    gl_FragColor = vec4(vColor, alpha);
  }
`;

const SPARK_PARTICLE_VERT = /* glsl */ `
  attribute float aSeed;
  attribute vec3 aOffset;
  attribute float aScale;
  attribute float aSpeed;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform vec3 uPlayerPos;
  uniform float uHeading;
  uniform float uSpeed;
  uniform float uBoost;
  uniform float uDriftLevel;

  varying float vAlpha;
  varying vec3 vColor;
  varying float vStretch;

  void main() {
    float boostActive = smoothstep(0.0, 0.15, uBoost);
    float driftActive = smoothstep(0.5, 1.0, uDriftLevel);
    float highSpeedActive = smoothstep(28.0, 42.0, uSpeed) * 0.32;
    float emitIntensity = clamp(max(max(boostActive, driftActive), highSpeedActive), 0.0, 1.0);

    if (emitIntensity < 0.01) {
      vAlpha = 0.0;
      vColor = vec3(0.0);
      vStretch = 0.0;
      gl_PointSize = 0.0;
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }

    // GPU-only cyclic particle life [0..1]
    float rate = mix(1.9, 3.6, boostActive) * (0.75 + aSpeed * 0.65);
    float life = fract(uTime * rate + aSeed);

    // Basis vectors matching CameraRig: forward = (sin(h), 0, cos(h)), right = (-cos(h), 0, sin(h))
    float sh = sin(uHeading);
    float ch = cos(uHeading);
    vec3 forward = vec3(sh, 0.0, ch);
    vec3 right = vec3(-ch, 0.0, sh);

    // Rear-left and rear-right wheel / exhaust emitters
    float side = aOffset.x >= 0.0 ? 1.0 : -1.0;
    float lateralSpan = mix(0.62, 0.38, boostActive);
    vec3 spawnPos = uPlayerPos
      - forward * (1.28 + aOffset.z * 0.35)
      + right * (side * lateralSpan + aOffset.x * 0.18)
      + vec3(0.0, 0.24 + abs(aOffset.y) * 0.28 + boostActive * 0.18, 0.0);

    // Ballistic ejection velocity behind the kart
    float ejectSpeed = (7.0 + uSpeed * 0.24 + boostActive * 11.0) * (0.65 + aSpeed * 0.75);
    float lateralSpread = (side * (1.4 + driftActive * 2.4) + aOffset.x * 2.6) * (1.0 - boostActive * 0.45);
    float upVel = mix(2.2, 3.8, driftActive) * (0.4 + fract(aSeed * 13.37) * 0.9) - boostActive * 0.8;

    vec3 disp = -forward * (ejectSpeed * life)
      + right * (lateralSpread * life)
      + vec3(0.0, upVel * life - 5.2 * life * life, 0.0);

    vec3 worldPos = spawnPos + disp;
    // Keep sparks bouncing slightly above track surface
    worldPos.y = max(worldPos.y, uPlayerPos.y + 0.06);

    // Color state machine: Boost nitro > Drift Tier 3 (Purple) > Tier 2 (Orange) > Tier 1 (Cyan) > High-speed embers
    vec3 colCyan = mix(vec3(0.25, 0.92, 1.35), vec3(0.85, 1.0, 1.35), 1.0 - life);
    vec3 colOrange = mix(vec3(1.35, 0.42, 0.08), vec3(1.45, 0.95, 0.32), 1.0 - life);
    vec3 colPurple = mix(vec3(0.95, 0.28, 1.4), vec3(1.35, 0.72, 1.45), 1.0 - life);
    vec3 colBoost = mix(vec3(1.35, 0.28, 0.04), vec3(1.5, 1.28, 0.72), pow(1.0 - life, 1.35));
    vec3 colSpeed = mix(vec3(1.0, 0.62, 0.22), vec3(1.1, 0.9, 0.65), 1.0 - life);

    vec3 driftCol = colCyan;
    if (uDriftLevel > 1.5 && uDriftLevel < 2.5) {
      driftCol = colOrange;
    } else if (uDriftLevel >= 2.5) {
      driftCol = colPurple;
    }

    vec3 activeCol = mix(colSpeed, driftCol, driftActive);
    vColor = mix(activeCol, colBoost, boostActive);

    float lifeFade = smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.42, 1.0, life));
    vAlpha = lifeFade * emitIntensity * (0.78 + boostActive * 0.22);
    vStretch = boostActive;

    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
    float camDist = max(0.5, -mvPosition.z);
    float size = aScale * mix(22.0, 34.0, boostActive) * (1.15 - life * 0.65);
    gl_PointSize = clamp((size * uPixelRatio) / camDist, 2.0, 44.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const SPARK_PARTICLE_FRAG = /* glsl */ `
  precision mediump float;

  varying float vAlpha;
  varying vec3 vColor;
  varying float vStretch;

  void main() {
    if (vAlpha < 0.01) discard;

    vec2 uv = gl_PointCoord - 0.5;
    // Slight fiery streak elongation during boost
    vec2 scaled = vec2(uv.x * (1.0 + vStretch * 0.6), uv.y * (1.0 - vStretch * 0.2));
    float d = length(scaled);
    float core = smoothstep(0.28, 0.0, d);
    float halo = smoothstep(0.5, 0.06, d) * 0.68;
    float alpha = (core + halo) * vAlpha;

    if (alpha < 0.01) discard;
    gl_FragColor = vec4(vColor * (1.0 + core * 0.45), alpha);
  }
`;

function createParticleGeometry(count: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const offsets = new Float32Array(count * 3);
  const scales = new Float32Array(count);
  const speeds = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // Deterministic-friendly fast distribution
    positions[i * 3] = 0;
    positions[i * 3 + 1] = 0;
    positions[i * 3 + 2] = 0;

    seeds[i] = Math.random();
    offsets[i * 3] = Math.random() * 2 - 1;
    offsets[i * 3 + 1] = Math.random() * 2 - 1;
    offsets[i * 3 + 2] = Math.random() * 2 - 1;
    scales[i] = 0.55 + Math.random() * 0.9;
    speeds[i] = 0.35 + Math.random() * 0.95;
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 3));
  geometry.setAttribute('aScale', new THREE.BufferAttribute(scales, 1));
  geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));

  return geometry;
}

const GPUParticles: React.FC = () => {
  const weather = useGameStore((s) => s.weather);
  const quality = useGameStore((s) => s.quality);
  const { gl } = useThree();

  const ambientCount = quality === 'medium' ? 700 : 1400;
  const sparkCount = quality === 'medium' ? 260 : 500;

  const ambientGeometry = useMemo(() => createParticleGeometry(ambientCount), [ambientCount]);
  const sparkGeometry = useMemo(() => createParticleGeometry(sparkCount), [sparkCount]);

  const ambientMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: AMBIENT_PARTICLE_VERT,
        fragmentShader: AMBIENT_PARTICLE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
          uPlayerPos: { value: new THREE.Vector3() },
          uWeatherWeights: { value: new THREE.Vector3(0, 1, 0) },
        },
      }),
    []
  );

  const sparkMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SPARK_PARTICLE_VERT,
        fragmentShader: SPARK_PARTICLE_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
          uPlayerPos: { value: new THREE.Vector3() },
          uHeading: { value: 0 },
          uSpeed: { value: 0 },
          uBoost: { value: 0 },
          uDriftLevel: { value: 0 },
        },
      }),
    []
  );

  useEffect(() => {
    return () => {
      ambientGeometry.dispose();
    };
  }, [ambientGeometry]);

  useEffect(() => {
    return () => {
      sparkGeometry.dispose();
    };
  }, [sparkGeometry]);

  useEffect(() => {
    return () => {
      ambientMaterial.dispose();
      sparkMaterial.dispose();
    };
  }, [ambientMaterial, sparkMaterial]);

  const targetWeather = useRef(new THREE.Vector3(0, 1, 0));

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const t = state.clock.elapsedTime;
    const dpr = Math.min(gl.getPixelRatio(), 2);

    const p = liveRaceData.playerPos;

    // Smoothly blend weather weights (x=cerah, y=senja, z=hujan)
    targetWeather.current.set(
      weather === 'cerah' ? 1 : 0,
      weather === 'senja' ? 1 : 0,
      weather === 'hujan' ? 1 : 0
    );
    const blend = 1 - Math.exp(-4.5 * dt);

    ambientMaterial.uniforms.uTime.value = t;
    ambientMaterial.uniforms.uPixelRatio.value = dpr;
    (ambientMaterial.uniforms.uPlayerPos.value as THREE.Vector3).set(p.x, p.y, p.z);
    (ambientMaterial.uniforms.uWeatherWeights.value as THREE.Vector3).lerp(targetWeather.current, blend);

    sparkMaterial.uniforms.uTime.value = t;
    sparkMaterial.uniforms.uPixelRatio.value = dpr;
    (sparkMaterial.uniforms.uPlayerPos.value as THREE.Vector3).set(p.x, p.y, p.z);
    sparkMaterial.uniforms.uHeading.value = liveRaceData.playerRotY;
    sparkMaterial.uniforms.uSpeed.value = Math.abs(liveRaceData.playerSpeed);
    sparkMaterial.uniforms.uBoost.value = liveRaceData.playerBoost;
    sparkMaterial.uniforms.uDriftLevel.value = liveRaceData.playerDriftLevel;
  });

  return (
    <group>
      <points geometry={ambientGeometry} material={ambientMaterial} frustumCulled={false} />
      <points geometry={sparkGeometry} material={sparkMaterial} frustumCulled={false} />
    </group>
  );
};

// ============================================================================
// 3. SPEED-REACTIVE MOTION BLUR / RADIAL VELOCITY OVERLAY
// ============================================================================

const SPEED_BLUR_VERT = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    // Clip-space full-screen quad: zero camera lag across TPP / FPP / Hood & dynamic FOV
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const SPEED_BLUR_FRAG = /* glsl */ `
  precision highp float;

  varying vec2 vUv;

  uniform float uTime;
  uniform float uSpeedIntensity; // 0..1 above ~28 u/s
  uniform float uBoostIntensity; // 0..1 during nitro boost
  uniform float uAspect;
  uniform float uIsRain;

  float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
  }

  float radialNoise(float angle, float freq, float timeShift) {
    float scaled = angle * freq;
    float i = floor(scaled);
    float f = fract(scaled);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash11(i + timeShift);
    float b = hash11(i + 1.0 + timeShift);
    return mix(a, b, f);
  }

  void main() {
    float totalIntensity = clamp(uSpeedIntensity * 0.65 + uBoostIntensity * 0.95, 0.0, 1.0);
    if (totalIntensity < 0.004) discard;

    // Centered aspect-aware coordinates
    vec2 centered = (vUv - 0.5) * 2.0;
    vec2 aspectPos = vec2(centered.x * uAspect * 0.68, centered.y);
    float r = length(aspectPos);

    // Keep the inner 80%+ of the screen 100% razor-sharp (zero hazy blur over road/vehicle!)
    float innerClear = mix(0.74, 0.64, uBoostIntensity);
    float peripheralMask = smoothstep(innerClear, 1.24, r);
    if (peripheralMask < 0.002) discard;

    float angle = atan(aspectPos.y, aspectPos.x) / 6.2831853 + 0.5;

    // Multi-layered radial velocity streaks scrolling outward
    float scrollA = floor(uTime * (22.0 + uBoostIntensity * 18.0)) * 0.17;
    float scrollB = uTime * (14.0 + uBoostIntensity * 16.0);

    float streakFine = radialNoise(angle, 48.0, scrollA);
    float streakBroad = radialNoise(angle + 0.37, 22.0, floor(uTime * 15.0) * 0.23);

    // Sharpen streaks into crisp cinematic radial motion lines
    float radialWave = 0.5 + 0.5 * sin(r * 18.0 - scrollB + streakFine * 6.2831);
    float streakLines = pow(streakFine, 3.0) * (0.55 + 0.45 * radialWave)
                      + pow(streakBroad, 2.4) * 0.45;

    // Subtle edge velocity smear glow
    float edgeSmear = pow(peripheralMask, 1.8) * (0.28 + 0.72 * streakLines);

    // Chromatic peripheral tint: crisp cyan-white wind at speed, fiery gold/cyan hyper-boost streaks
    vec3 windColor = mix(vec3(0.76, 0.9, 1.0), vec3(0.58, 0.82, 1.0), uIsRain);
    vec3 boostColor = mix(vec3(1.0, 0.64, 0.22), vec3(0.32, 0.92, 1.0), smoothstep(0.35, 0.85, streakBroad));
    vec3 finalColor = mix(windColor, boostColor, uBoostIntensity);

    float alpha = edgeSmear * totalIntensity * mix(0.10, 0.22, uBoostIntensity);
    alpha = clamp(alpha, 0.0, 0.22);

    if (alpha < 0.004) discard;
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

const SpeedMotionBlur: React.FC = () => {
  const weather = useGameStore((s) => s.weather);
  const phase = useGameStore((s) => s.phase);
  const { size } = useThree();
  const meshRef = useRef<THREE.Mesh>(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SPEED_BLUR_VERT,
        fragmentShader: SPEED_BLUR_FRAG,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uSpeedIntensity: { value: 0 },
          uBoostIntensity: { value: 0 },
          uAspect: { value: 1.777 },
          uIsRain: { value: 0 },
        },
      }),
    []
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  const smoothSpeedRef = useRef(0);
  const smoothBoostRef = useRef(0);

  useFrame((state, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const isActivePhase = phase === 'racing';

    const speed = isActivePhase ? Math.abs(liveRaceData.playerSpeed) : 0;
    const boost = isActivePhase ? liveRaceData.playerBoost : 0;

    // Activates subtly only at very high speed (> 37 u/s) or active nitro boost
    const targetSpeed = THREE.MathUtils.clamp((speed - 37) / 16, 0, 1);
    const targetBoost = boost > 0 ? THREE.MathUtils.clamp(0.55 + boost * 0.45, 0, 1) : 0;

    const lerpRate = 1 - Math.exp(-8.5 * dt);
    smoothSpeedRef.current = THREE.MathUtils.lerp(smoothSpeedRef.current, targetSpeed, lerpRate);
    smoothBoostRef.current = THREE.MathUtils.lerp(smoothBoostRef.current, targetBoost, lerpRate);

    const u = material.uniforms;
    u.uTime.value = state.clock.elapsedTime;
    u.uSpeedIntensity.value = smoothSpeedRef.current;
    u.uBoostIntensity.value = smoothBoostRef.current;
    u.uAspect.value = size.height > 0 ? size.width / size.height : 1.777;
    u.uIsRain.value = THREE.MathUtils.lerp(u.uIsRain.value, weather === 'hujan' ? 1 : 0, 1 - Math.exp(-4 * dt));

    if (meshRef.current) {
      meshRef.current.visible = smoothSpeedRef.current > 0.005 || smoothBoostRef.current > 0.005;
    }
  });

  return (
    <mesh
      ref={meshRef}
      material={material}
      renderOrder={999}
      frustumCulled={false}
    >
      <planeGeometry args={[2, 2]} />
    </mesh>
  );
};

// ============================================================================
// MAIN EXPORT: ShaderFX
// ============================================================================

export const ShaderFX: React.FC<{ trackId: TrackId }> = ({ trackId }) => {
  return (
    <>
      <AtmosphericScatteringDome trackId={trackId} />
      <GPUParticles />
      <SpeedMotionBlur />
    </>
  );
};

export default ShaderFX;
