import React, { Suspense, useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  Camera,
  CloudRain,
  Flag,
  Flame,
  Gauge,
  MapPin,
  Sparkles,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CameraMode,
  QualityPreset,
  TRACK_LIST,
  TrackId,
  VEHICLE_LIST,
  VEHICLES,
  VehicleId,
  WeatherMode,
} from '../types/game';
import { useGameStore } from '../store/gameStore';
import { getTrackData } from '../tracks/trackMath';
import { VehicleModel } from '../game/VehicleModel';
import { audioEngine } from '../game/AudioEngine';

function createTurntableHaloTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const half = size / 2;
    const grad = ctx.createRadialGradient(half, half, half * 0.36, half, half, half);
    grad.addColorStop(0.0, 'rgba(254, 243, 199, 0.0)');
    grad.addColorStop(0.44, 'rgba(251, 191, 36, 0.08)');
    grad.addColorStop(0.56, 'rgba(251, 191, 36, 0.42)');
    grad.addColorStop(0.66, 'rgba(245, 158, 11, 0.24)');
    grad.addColorStop(0.82, 'rgba(217, 119, 6, 0.07)');
    grad.addColorStop(1.0, 'rgba(217, 119, 6, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function ShowcaseStage({ vehicleId }: { vehicleId: VehicleId }) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const wheelSpinRef = useRef(0);
  const vehicle = VEHICLES[vehicleId];
  const haloTexture = useMemo(() => createTurntableHaloTexture(), []);

  useEffect(() => {
    return () => {
      haloTexture.dispose();
    };
  }, [haloTexture]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    wheelSpinRef.current += dt * 4.2;
    if (groupRef.current) {
      groupRef.current.rotation.y += dt * 0.48;
      groupRef.current.position.y = 0.24 + Math.sin(state.clock.elapsedTime * 2.0) * 0.02;
    }
    if (ringRef.current) {
      ringRef.current.rotation.z -= dt * 0.35;
    }
    if (beamRef.current) {
      const mat = beamRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.048 + Math.sin(state.clock.elapsedTime * 1.4) * 0.01;
    }
    if (haloRef.current) {
      const mat = haloRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = 0.85 + Math.sin(state.clock.elapsedTime * 1.6) * 0.1;
    }
  });

  return (
    <>
      <color attach="background" args={['#070a12']} />
      <fog attach="fog" args={['#070a12', 11, 28]} />

      {/* Dramatic Warm Garage Spotlighting (Centered Overhead) */}
      <ambientLight intensity={0.34} color="#cbd5e1" />
      <hemisphereLight args={['#fde68a', '#0f172a', 0.55]} />
      <spotLight
        position={[0, 8.8, 0]}
        angle={0.56}
        penumbra={0.82}
        intensity={95}
        distance={22}
        decay={1.6}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        color="#fff1d6"
      />
      <directionalLight
        position={[5.0, 7.2, 5.0]}
        intensity={1.15}
        color="#ffedd5"
      />
      {/* Vehicle-colored rim light + balanced warm Nusantara gold kicker */}
      <pointLight
        position={[-4.4, 3.0, -3.4]}
        intensity={4.0}
        color={vehicle.primaryColor}
        distance={14}
        decay={1.6}
      />
      <pointLight
        position={[4.4, 3.0, -3.4]}
        intensity={2.4}
        color="#f59e0b"
        distance={13}
        decay={1.7}
      />

      {/* Overhead Garage Light Rig + Subtle Volumetric Light Beam */}
      <group position={[0, 7.2, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[2.1, 0.06, 12, 48]} />
          <meshStandardMaterial
            color="#fef3c7"
            emissive="#fbbf24"
            emissiveIntensity={2.2}
            toneMapped={false}
          />
        </mesh>
        <mesh ref={beamRef} position={[0, -3.65, 0]}>
          <coneGeometry args={[3.8, 7.4, 36, 1, true]} />
          <meshBasicMaterial
            color="#fde68a"
            transparent
            opacity={0.052}
            depthWrite={false}
            side={THREE.DoubleSide}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      </group>

      {/* Nusantara Turntable Pedestal */}
      <group position={[0, -0.06, 0]}>
        {/* Main dark brushed metal cylinder */}
        <mesh receiveShadow position={[0, 0, 0]}>
          <cylinderGeometry args={[2.65, 3.05, 0.34, 64]} />
          <meshStandardMaterial color="#111827" metalness={0.78} roughness={0.26} />
        </mesh>
        {/* Top inner dark glossy deck */}
        <mesh receiveShadow position={[0, 0.172, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[2.32, 64]} />
          <meshStandardMaterial color="#0b1120" metalness={0.85} roughness={0.18} />
        </mesh>
        {/* Outer vehicle-accent neon ring */}
        <mesh position={[0, 0.176, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.35, 2.58, 64]} />
          <meshStandardMaterial
            color={vehicle.primaryColor}
            emissive={vehicle.primaryColor}
            emissiveIntensity={2.0}
            toneMapped={false}
          />
        </mesh>
        {/* Inner warm gold Nusantara ring */}
        <mesh ref={ringRef} position={[0, 0.178, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.65, 1.72, 24]} />
          <meshStandardMaterial
            color="#fbbf24"
            emissive="#fbbf24"
            emissiveIntensity={1.5}
            toneMapped={false}
          />
        </mesh>
        {/* Pedestal under-glow ring */}
        <mesh position={[0, -0.155, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[3.02, 3.22, 64]} />
          <meshBasicMaterial
            color={vehicle.primaryColor}
            transparent
            opacity={0.42}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Dark Reflective Garage Tarmac Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.23, 0]} receiveShadow>
        <circleGeometry args={[26, 64]} />
        <meshStandardMaterial color="#080c15" roughness={0.42} metalness={0.55} />
      </mesh>
      {/* Symmetrical Centered Warm Floor Glow Halo directly under the Turntable */}
      <mesh ref={haloRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.222, 0]}>
        <circleGeometry args={[5.4, 64]} />
        <meshBasicMaterial
          map={haloTexture}
          transparent
          opacity={0.88}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>
      {/* Subtle Garage Bay Floor Marking Rings */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.225, 0]}>
        <ringGeometry args={[4.4, 4.46, 64]} />
        <meshBasicMaterial color="#334155" transparent opacity={0.35} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.225, 0]}>
        <ringGeometry args={[6.8, 6.85, 64]} />
        <meshBasicMaterial color="#1e293b" transparent opacity={0.3} />
      </mesh>

      {/* Subtle Dark Architectural Garage Columns in Distance */}
      {[-7.5, -3.5, 3.5, 7.5].map((x) => (
        <mesh key={x} position={[x, 3.2, -9.5]}>
          <boxGeometry args={[0.55, 7.5, 0.55]} />
          <meshStandardMaterial color="#0f172a" metalness={0.5} roughness={0.6} />
        </mesh>
      ))}

      {/* Rotating Hero Vehicle */}
      <group ref={groupRef} position={[0, 0.24, 0]}>
        <VehicleModel vehicleId={vehicleId} wheelSpin={wheelSpinRef.current} />
      </group>

      <OrbitControls
        enableZoom={false}
        enablePan={false}
        minPolarAngle={Math.PI / 5.2}
        maxPolarAngle={Math.PI / 2.22}
        target={[0, 0.55, 0]}
      />
    </>
  );
}

function TrackMiniOutline({
  trackId,
  color,
  className = 'w-7 h-7 shrink-0',
}: {
  trackId: TrackId;
  color: string;
  className?: string;
}) {
  const pathD = useMemo(() => {
    const data = getTrackData(trackId);
    const { minX, maxX, minZ, maxZ } = data.bounds;
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const pad = 5;
    const size = 44 - pad * 2;
    const offsetX = (size - ((maxX - minX) / span) * size) * 0.5;
    const offsetZ = (size - ((maxZ - minZ) / span) * size) * 0.5;

    return (
      data.minimapPoints
        .map((p, idx) => {
          const sx = pad + offsetX + ((p.x - minX) / span) * size;
          const sy = pad + offsetZ + ((p.z - minZ) / span) * size;
          return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ') + ' Z'
    );
  }, [trackId]);

  return (
    <svg viewBox="0 0 44 44" className={className}>
      <path d={pathD} fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="4.5" strokeLinejoin="round" />
      <path d={pathD} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
    </svg>
  );
}

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'tpp', label: 'TPP' },
  { id: 'fpp', label: 'FPP' },
  { id: 'hood', label: 'HOOD' },
];

const QUALITY_OPTIONS: Array<{ id: QualityPreset; label: string }> = [
  { id: 'high', label: 'Tinggi' },
  { id: 'medium', label: 'Sedang' },
];

const WEATHER_OPTIONS: Array<{
  id: WeatherMode;
  label: string;
  activeClass: string;
  Icon: typeof Sun;
}> = [
  {
    id: 'cerah',
    label: 'Cerah',
    activeClass: 'bg-sky-400 text-slate-950 shadow',
    Icon: Sun,
  },
  {
    id: 'senja',
    label: 'Senja',
    activeClass: 'bg-amber-400 text-slate-950 shadow',
    Icon: Sunset,
  },
  {
    id: 'hujan',
    label: 'Hujan',
    activeClass: 'bg-cyan-400 text-slate-950 shadow',
    Icon: CloudRain,
  },
];

const DIFFICULTY_STYLES: Record<string, string> = {
  Mudah: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30',
  Menengah: 'text-amber-300 bg-amber-500/15 border-amber-400/30',
  Menantang: 'text-rose-300 bg-rose-500/15 border-rose-400/30',
};

export function MainMenu() {
  const selectedVehicle = useGameStore((s) => s.selectedVehicle);
  const selectedTrack = useGameStore((s) => s.selectedTrack);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const weather = useGameStore((s) => s.weather);
  const quality = useGameStore((s) => s.quality);
  const muted = useGameStore((s) => s.muted);

  const setSelectedVehicle = useGameStore((s) => s.setSelectedVehicle);
  const setSelectedTrack = useGameStore((s) => s.setSelectedTrack);
  const setCameraMode = useGameStore((s) => s.setCameraMode);
  const setWeather = useGameStore((s) => s.setWeather);
  const setQuality = useGameStore((s) => s.setQuality);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const startRace = useGameStore((s) => s.startRace);

  const activeVehicle = VEHICLES[selectedVehicle];

  const statItems = [
    { label: 'Kecepatan', value: activeVehicle.stats.speed, color: 'from-rose-500 to-amber-400' },
    { label: 'Akselerasi', value: activeVehicle.stats.acceleration, color: 'from-amber-500 to-yellow-300' },
    { label: 'Handling', value: activeVehicle.stats.handling, color: 'from-emerald-500 to-teal-300' },
    { label: 'Drift', value: activeVehicle.stats.drift, color: 'from-sky-500 to-cyan-300' },
    { label: 'Bobot', value: activeVehicle.stats.weight, color: 'from-purple-500 to-fuchsia-400' },
  ];

  const handleStartRace = () => {
    audioEngine.playUiClick();
    audioEngine.init();
    audioEngine.setMuted(muted);
    startRace();
  };

  return (
    <div className="relative h-dvh w-screen overflow-hidden bg-[#070a12] text-slate-100 select-none">
      {/* FULL-BLEED 3D GARAGE SHOWROOM CANVAS */}
      <div className="absolute inset-0 z-0">
        <Canvas
          shadows
          dpr={quality === 'high' ? [1, 1.75] : [1, 1.25]}
          camera={{ position: [4.45, 2.15, 5.45], fov: 35 }}
          gl={{ antialias: true, powerPreference: 'high-performance' }}
        >
          <Suspense fallback={null}>
            <ShowcaseStage vehicleId={selectedVehicle} />
          </Suspense>
        </Canvas>
      </div>

      {/* Subtle Vignette & Bottom Readability Scrim (non-blocking) */}
      <div
        className="pointer-events-none absolute inset-0 z-[1]"
        style={{
          background:
            'radial-gradient(ellipse at 50% 48%, transparent 38%, rgba(4, 7, 15, 0.72) 100%)',
        }}
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-24 z-[1] bg-gradient-to-b from-slate-950/80 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 z-[1] bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent" />

      {/* FLOATING MOTORSPORT UI OVERLAY */}
      <div className="pointer-events-none relative z-10 h-full w-full flex flex-col justify-between px-4 py-3 sm:px-5 sm:py-3.5">
        {/* TOP ROW: Kinetic Emblem + Compact Quick-Settings */}
        <header className="flex items-start justify-between gap-3 shrink-0">
          {/* Top-Left: NUSANTARA KART 3D Kinetic Motorsport Emblem */}
          <div className="pointer-events-auto flex items-center gap-3">
            <div className="relative -skew-x-6 w-11 h-11 rounded-lg bg-gradient-to-br from-red-600 via-red-500 to-amber-500 flex items-center justify-center shadow-lg shadow-red-600/35 border border-amber-300/40 shrink-0">
              <Flag className="w-5 h-5 text-white skew-x-6" />
              <span className="absolute -bottom-1 -right-1 w-3 h-3 rounded-full bg-emerald-400 border-2 border-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-racing italic text-xl sm:text-2xl font-black tracking-tight bg-gradient-to-r from-white via-amber-100 to-amber-400 bg-clip-text text-transparent drop-shadow">
                  NUSANTARA KART 3D
                </h1>
                <span className="hidden md:inline-flex items-center gap-1 -skew-x-6 px-2 py-0.5 rounded bg-red-600/25 text-red-200 border border-red-500/40 text-[9px] font-black uppercase tracking-wider">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 skew-x-6" />
                  <span className="skew-x-6">Merah Putih</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-300/90 font-medium tracking-wide">
                Garasi Balapan Arcade 3D Kendaraan Ikonik Indonesia
              </p>
            </div>
          </div>

          {/* Top-Right: Compact Quick-Settings Bar */}
          <div className="pointer-events-auto flex flex-wrap items-center justify-end gap-1.5">
            {/* Kamera */}
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-950/75 border border-white/15 backdrop-blur-md p-1">
              <span className="hidden xl:flex items-center gap-1 pl-1.5 pr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <Camera className="w-3 h-3 text-amber-400" />
                Kamera
              </span>
              {CAMERA_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    setCameraMode(opt.id);
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-extrabold transition ${
                    cameraMode === opt.id
                      ? 'bg-gradient-to-r from-red-600 to-amber-500 text-white shadow'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Cuaca */}
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-950/75 border border-white/15 backdrop-blur-md p-1">
              {WEATHER_OPTIONS.map((opt) => {
                const Icon = opt.Icon;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      setWeather(opt.id);
                    }}
                    className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-extrabold transition ${
                      weather === opt.id
                        ? opt.activeClass
                        : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Grafis */}
            <div className="flex items-center gap-0.5 rounded-lg bg-slate-950/75 border border-white/15 backdrop-blur-md p-1">
              <span className="hidden xl:flex items-center gap-1 pl-1.5 pr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <Sparkles className="w-3 h-3 text-emerald-400" />
                Grafis
              </span>
              {QUALITY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    setQuality(opt.id);
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-extrabold transition ${
                    quality === opt.id
                      ? 'bg-emerald-400 text-slate-950 shadow'
                      : 'text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {/* Mute */}
            <button
              type="button"
              onClick={() => {
                audioEngine.init();
                toggleMute();
              }}
              title={muted ? 'Aktifkan Suara' : 'Bisukan Suara'}
              className={`p-2 rounded-lg border backdrop-blur-md transition ${
                muted
                  ? 'bg-rose-500/20 border-rose-500/45 text-rose-300'
                  : 'bg-slate-950/75 border-white/15 text-slate-200 hover:border-amber-400/50'
              }`}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* MIDDLE ROW: Compact Translucent Glass Vehicle Specs Panel (Left) + Orbit Hint (Right) */}
        <div className="flex-1 min-h-0 flex items-center justify-between gap-4 py-2">
          {/* Left Floating Glass Spec Panel */}
          <aside className="pointer-events-auto w-[264px] sm:w-[276px] rounded-2xl bg-slate-950/65 border border-white/15 ring-1 ring-inset ring-white/10 backdrop-blur-xl p-3.5 shadow-2xl">
            {/* Category Pill + Top Speed */}
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span
                className="-skew-x-6 px-2.5 py-0.5 rounded text-[10px] font-black uppercase tracking-wider text-slate-950 shadow"
                style={{
                  backgroundColor:
                    activeVehicle.accentColor === '#ffffff' || activeVehicle.accentColor === '#f8fafc'
                      ? activeVehicle.primaryColor
                      : activeVehicle.accentColor,
                }}
              >
                <span className="inline-block skew-x-6">{activeVehicle.category}</span>
              </span>
              <span className="font-mono-num px-2 py-0.5 rounded bg-white/10 border border-white/10 text-[10px] font-bold text-amber-300">
                TOP {Math.round(activeVehicle.physics.maxSpeed * 3.6)} KM/H
              </span>
            </div>

            {/* Vehicle Name & Tagline */}
            <h2 className="font-racing italic text-2xl font-black tracking-tight text-white leading-tight">
              {activeVehicle.name}
            </h2>
            <p className="text-[11px] text-slate-300/90 font-medium leading-snug mt-0.5 mb-3">
              {activeVehicle.tagline}
            </p>

            {/* Crisp Animated Stat Bars */}
            <div className="flex flex-col gap-2">
              {statItems.map((st) => (
                <div key={st.label} className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-slate-300">{st.label}</span>
                    <span className="font-mono-num font-extrabold text-amber-300">
                      {st.value}/10
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${st.color} transition-all duration-300 ease-out`}
                      style={{ width: `${st.value * 10}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {/* Compact Controls Footer inside Left Panel */}
            <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400 font-semibold">
              <span>
                <strong className="text-amber-300">WASD</strong> Gas
              </span>
              <span>
                <strong className="text-sky-300">SPACE</strong> Drift
              </span>
              <span>
                <strong className="text-emerald-300">E</strong> Item
              </span>
              <span>
                <strong className="text-slate-200">C/G</strong> Cam
              </span>
            </div>
          </aside>

          {/* Subtle Right-Side 360° Orbit Badge */}
          <div className="hidden md:flex self-end mb-1 items-center gap-1.5 px-3 py-1 rounded-full bg-slate-950/60 border border-white/10 backdrop-blur-md text-[11px] font-bold text-slate-300">
            <Gauge className="w-3.5 h-3.5 text-amber-400" />
            Seret 360° untuk putar kamera
          </div>
        </div>

        {/* BOTTOM DOCK: 6-Vehicle Selector + 3-Track Strip + GAS BALAP! Launch CTA */}
        <footer className="pointer-events-auto shrink-0 grid grid-cols-12 lg:grid-cols-[minmax(0,5.1fr)_minmax(0,5.05fr)_minmax(172px,1.85fr)] gap-2 items-stretch">
          {/* Horizontal 6-Vehicle Garage Selector */}
          <div className="col-span-12 lg:col-span-1 rounded-2xl bg-slate-950/75 border border-white/15 backdrop-blur-xl p-2 shadow-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="font-racing text-[10px] font-black uppercase tracking-widest text-amber-400">
                Garasi Nusantara (6)
              </span>
              <span className="text-[10px] text-slate-400 font-semibold">
                {activeVehicle.name}
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1.5">
              {VEHICLE_LIST.map((v) => {
                const isSelected = v.id === selectedVehicle;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      setSelectedVehicle(v.id);
                    }}
                    className={`group relative rounded-xl px-1.5 py-1.5 text-left border transition-all ${
                      isSelected
                        ? 'bg-gradient-to-b from-amber-500/25 to-red-600/20 border-amber-400 shadow-lg shadow-amber-500/20 -translate-y-0.5'
                        : 'bg-slate-900/75 border-white/10 hover:border-white/30 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                        style={{ backgroundColor: v.primaryColor }}
                      />
                      <span className="text-[8px] font-black uppercase tracking-wider text-slate-400 truncate ml-1">
                        {v.category}
                      </span>
                    </div>
                    <div className="text-[11px] font-extrabold text-white leading-tight line-clamp-2 min-h-[1.75rem]">
                      {v.name}
                    </div>
                    {isSelected && (
                      <div className="absolute inset-x-2 -bottom-px h-0.5 bg-gradient-to-r from-red-500 via-amber-400 to-emerald-400 rounded-full" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3-Track Strip */}
          <div className="col-span-12 sm:col-span-8 lg:col-span-1 rounded-2xl bg-slate-950/75 border border-white/15 backdrop-blur-xl p-2 shadow-2xl flex flex-col justify-between">
            <div className="flex items-center justify-between px-1 mb-1">
              <span className="font-racing text-[10px] font-black uppercase tracking-widest text-emerald-400">
                Sirkuit (3 Lap)
              </span>
              <span className="text-[10px] text-slate-400 font-semibold">6 Pembalap</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 flex-1">
              {TRACK_LIST.map((track) => {
                const active = track.id === selectedTrack;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => {
                      audioEngine.playUiClick();
                      setSelectedTrack(track.id);
                    }}
                    className={`flex flex-col justify-between gap-1 rounded-xl px-2 py-1.5 text-left border transition-all ${
                      active
                        ? 'bg-slate-800/95 border-amber-400 shadow-lg shadow-amber-500/15 -translate-y-0.5'
                        : 'bg-slate-900/70 border-white/10 hover:border-white/30 hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 w-full">
                      <div className="rounded-md bg-slate-950/85 border border-white/10 p-0.5 shrink-0">
                        <TrackMiniOutline trackId={track.id} color={track.accentColor} className="w-6 h-6 shrink-0" />
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wide border whitespace-nowrap ${
                          DIFFICULTY_STYLES[track.difficulty]
                        }`}
                      >
                        {track.difficulty}
                      </span>
                    </div>
                    <div className="w-full">
                      <div className="text-[10.5px] xl:text-[11px] font-extrabold text-white leading-[1.18] tracking-tight">
                        {track.name}
                      </div>
                      <div className="flex items-center gap-1 mt-0.5">
                        <MapPin className="w-2.5 h-2.5 shrink-0" style={{ color: track.accentColor }} />
                        <span className="text-[9.5px] text-slate-300/90 leading-tight whitespace-nowrap">
                          {track.region}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bold Skewed GAS BALAP! Launch CTA */}
          <div className="col-span-12 sm:col-span-4 lg:col-span-1 flex items-stretch">
            <button
              type="button"
              onClick={handleStartRace}
              className="group relative w-full -skew-x-6 overflow-hidden rounded-xl bg-gradient-to-r from-red-600 via-amber-500 to-red-600 bg-[length:200%_100%] hover:bg-right transition-all duration-300 shadow-xl shadow-red-600/35 border-2 border-amber-300/60 active:scale-[0.98] px-3 py-2.5 flex items-center justify-center"
            >
              <div className="skew-x-6 flex flex-col items-center justify-center text-white">
                <div className="flex items-center gap-1.5">
                  <Flame className="w-5 h-5 fill-amber-100 text-amber-100 group-hover:scale-110 transition-transform" />
                  <span className="font-racing italic text-xl font-black tracking-wide drop-shadow">
                    GAS BALAP!
                  </span>
                </div>
                <span className="text-[9px] font-extrabold uppercase tracking-widest text-amber-100/90 mt-0.5">
                  Mulai Balapan
                </span>
              </div>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
