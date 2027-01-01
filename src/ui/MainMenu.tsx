import React, { Suspense, useMemo, useRef } from 'react';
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
  Zap,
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

function ShowcaseStage({ vehicleId }: { vehicleId: VehicleId }) {
  const groupRef = useRef<THREE.Group>(null);
  const wheelSpinRef = useRef(0);
  const vehicle = VEHICLES[vehicleId];

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    wheelSpinRef.current += dt * 4.5;
    if (groupRef.current) {
      groupRef.current.rotation.y += dt * 0.55;
      groupRef.current.position.y = 0.24 + Math.sin(state.clock.elapsedTime * 2.2) * 0.025;
    }
  });

  return (
    <>
      <ambientLight intensity={0.65} />
      <hemisphereLight args={['#fde68a', '#1e293b', 0.9]} />
      <directionalLight
        position={[5, 8, 5]}
        intensity={1.9}
        castShadow
        shadow-mapSize={[1024, 1024]}
        color="#fff7ed"
      />
      <pointLight position={[-4, 3, -3]} intensity={1.4} color={vehicle.primaryColor} distance={14} />
      <pointLight position={[4, 2, -4]} intensity={1.1} color="#fbbf24" distance={14} />

      {/* Turntable Pedestal */}
      <group position={[0, -0.05, 0]}>
        <mesh receiveShadow position={[0, 0, 0]}>
          <cylinderGeometry args={[2.55, 2.85, 0.32, 48]} />
          <meshStandardMaterial color="#1e293b" metalness={0.65} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.165, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.22, 2.48, 48]} />
          <meshStandardMaterial
            color={vehicle.primaryColor}
            emissive={vehicle.primaryColor}
            emissiveIntensity={1.6}
            toneMapped={false}
          />
        </mesh>
        <mesh position={[0, 0.17, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.6, 1.66, 48]} />
          <meshStandardMaterial
            color="#fbbf24"
            emissive="#fbbf24"
            emissiveIntensity={1.2}
            toneMapped={false}
          />
        </mesh>
      </group>

      {/* Subtle Ground Reflection Plane */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.22, 0]} receiveShadow>
        <circleGeometry args={[12, 48]} />
        <meshStandardMaterial color="#090d16" roughness={0.85} metalness={0.2} />
      </mesh>

      {/* Rotating Vehicle */}
      <group ref={groupRef} position={[0, 0.24, 0]}>
        <VehicleModel vehicleId={vehicleId} wheelSpin={wheelSpinRef.current} />
      </group>

      <OrbitControls
        enableZoom={false}
        enablePan={false}
        minPolarAngle={Math.PI / 5}
        maxPolarAngle={Math.PI / 2.25}
        target={[0, 0.75, 0]}
      />
    </>
  );
}

function TrackMiniOutline({ trackId, color }: { trackId: TrackId; color: string }) {
  const pathD = useMemo(() => {
    const data = getTrackData(trackId);
    const { minX, maxX, minZ, maxZ } = data.bounds;
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const pad = 6;
    const size = 56 - pad * 2;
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
    <svg viewBox="0 0 56 56" className="w-12 h-12 shrink-0">
      <path d={pathD} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="5.5" strokeLinejoin="round" />
      <path d={pathD} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
    </svg>
  );
}

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'tpp', label: 'TPP' },
  { id: 'fpp', label: 'FPP' },
  { id: 'hood', label: 'Kap Mesin' },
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
    activeClass: 'bg-sky-500 text-slate-950 shadow',
    Icon: Sun,
  },
  {
    id: 'senja',
    label: 'Senja',
    activeClass: 'bg-amber-500 text-slate-950 shadow',
    Icon: Sunset,
  },
  {
    id: 'hujan',
    label: 'Hujan Basah',
    activeClass: 'bg-cyan-400 text-slate-950 shadow',
    Icon: CloudRain,
  },
];

const DIFFICULTY_STYLES: Record<string, string> = {
  Mudah: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
  Menengah: 'bg-amber-500/15 text-amber-300 border-amber-400/30',
  Menantang: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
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
    audioEngine.init();
    audioEngine.setMuted(muted);
    startRace();
  };

  return (
    <div className="relative h-screen w-screen overflow-y-auto lg:overflow-hidden bg-[#0a0e17] text-slate-100 flex flex-col">
      {/* Ambient Nusantara Background Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-28 -left-24 w-96 h-96 rounded-full bg-red-600/15 blur-3xl" />
        <div className="absolute top-1/3 right-0 w-[28rem] h-[28rem] rounded-full bg-amber-500/10 blur-3xl" />
        <div className="absolute -bottom-24 left-1/3 w-96 h-96 rounded-full bg-emerald-500/10 blur-3xl" />
        {/* Subtle Nusantara geometric diamond pattern */}
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 2px 2px, rgba(251, 191, 36, 0.85) 1px, transparent 0)',
            backgroundSize: '26px 26px',
          }}
        />
      </div>

      {/* Top Header */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-white/10 bg-slate-950/75 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-3">
          <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-red-600 via-red-500 to-amber-500 flex items-center justify-center shadow-lg shadow-red-600/30 border border-amber-300/30">
            <Flag className="w-5 h-5 text-white" />
            <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-slate-950" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight bg-gradient-to-r from-white via-amber-100 to-amber-400 bg-clip-text text-transparent">
                NUSANTARA KART 3D
              </h1>
              <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-red-600/20 text-red-300 border border-red-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                Edisi Merah Putih
              </span>
            </div>
            <p className="text-[11px] text-slate-400 font-medium">
              Balapan Arcade 3D Kendaraan Ikonik Indonesia
            </p>
          </div>
        </div>

        {/* Quick Settings: Camera, Quality, Mute */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Camera Mode */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-900/90 border border-white/10 p-1">
            <span className="hidden md:flex items-center gap-1 pl-2 pr-1 text-[11px] font-semibold text-slate-400">
              <Camera className="w-3.5 h-3.5 text-amber-400" />
              Kamera
            </span>
            {CAMERA_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCameraMode(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  cameraMode === opt.id
                    ? 'bg-gradient-to-r from-red-600 to-amber-500 text-white shadow'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Weather / Session Mode */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-900/90 border border-white/10 p-1">
            <span className="hidden xl:flex items-center gap-1 pl-2 pr-1 text-[11px] font-semibold text-slate-400">
              <CloudRain className="w-3.5 h-3.5 text-cyan-400" />
              Cuaca
            </span>
            {WEATHER_OPTIONS.map((opt) => {
              const Icon = opt.Icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWeather(opt.id)}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                    weather === opt.id
                      ? opt.activeClass
                      : 'text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Graphics Quality */}
          <div className="flex items-center gap-1 rounded-xl bg-slate-900/90 border border-white/10 p-1">
            <span className="hidden md:flex items-center gap-1 pl-2 pr-1 text-[11px] font-semibold text-slate-400">
              <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
              Grafis
            </span>
            {QUALITY_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setQuality(opt.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                  quality === opt.id
                    ? 'bg-emerald-500 text-slate-950 shadow'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Audio Mute */}
          <button
            type="button"
            onClick={() => {
              audioEngine.init();
              toggleMute();
            }}
            title={muted ? 'Aktifkan Suara' : 'Bisukan Suara'}
            className={`p-2 rounded-xl border transition ${
              muted
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                : 'bg-slate-900/90 border-white/10 text-slate-200 hover:border-amber-400/40'
            }`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Main Content Grid */}
      <main className="relative z-10 flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 sm:px-5 sm:py-4">
        {/* LEFT / CENTER: 3D Vehicle Showcase + 6-Vehicle Grid */}
        <section className="lg:col-span-7 flex flex-col gap-3 min-h-0">
          {/* 3D Interactive Turntable Stage */}
          <div className="relative flex-1 min-h-[280px] rounded-2xl border border-amber-400/20 bg-gradient-to-b from-slate-900/95 via-[#0d1322] to-slate-950 overflow-hidden shadow-2xl">
            <Canvas
              shadows
              dpr={quality === 'high' ? [1, 1.75] : [1, 1.25]}
              camera={{ position: [4.3, 2.35, 5.1], fov: 36 }}
              gl={{ antialias: true, powerPreference: 'high-performance' }}
            >
              <Suspense fallback={null}>
                <ShowcaseStage vehicleId={selectedVehicle} />
              </Suspense>
            </Canvas>

            {/* Top-Left Vehicle Identity Overlay */}
            <div className="pointer-events-none absolute top-3.5 left-4 right-4 flex items-start justify-between gap-2">
              <div className="max-w-md">
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider text-slate-950 shadow"
                    style={{ backgroundColor: activeVehicle.accentColor === '#ffffff' || activeVehicle.accentColor === '#f8fafc' ? activeVehicle.primaryColor : activeVehicle.accentColor }}
                  >
                    {activeVehicle.category}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/10 text-slate-200 border border-white/10">
                    Top {Math.round(activeVehicle.physics.maxSpeed * 3.6)} km/h
                  </span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white drop-shadow">
                  {activeVehicle.name}
                </h2>
                <p className="text-xs sm:text-sm text-slate-300 font-medium mt-0.5 drop-shadow">
                  {activeVehicle.tagline}
                </p>
              </div>

              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/70 border border-white/10 text-[11px] font-semibold text-slate-300 backdrop-blur-sm">
                <Gauge className="w-3.5 h-3.5 text-amber-400" />
                Seret 360°
              </div>
            </div>

            {/* Bottom Stat Bars Overlay */}
            <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 rounded-xl bg-slate-950/80 border border-white/10 backdrop-blur-md px-3.5 py-2.5">
              <div className="grid grid-cols-5 gap-2.5">
                {statItems.map((st) => (
                  <div key={st.label} className="flex flex-col gap-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-slate-300 truncate">{st.label}</span>
                      <span className="font-extrabold text-amber-300 tabular-nums">
                        {st.value}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full bg-gradient-to-r ${st.color} transition-all duration-300`}
                        style={{ width: `${st.value * 10}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 6 Iconic Indonesian Vehicles Selector */}
          <div className="shrink-0">
            <div className="flex items-center justify-between mb-1.5 px-0.5">
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-amber-400">
                Pilih Kendaraan Ikonik (6)
              </span>
              <span className="text-[11px] text-slate-400 font-medium">
                Klik untuk pratinjau 3D
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {VEHICLE_LIST.map((v) => {
                const isSelected = v.id === selectedVehicle;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedVehicle(v.id)}
                    className={`group relative rounded-xl p-2.5 text-left border transition-all ${
                      isSelected
                        ? 'bg-gradient-to-b from-amber-500/20 to-red-600/20 border-amber-400 shadow-lg shadow-amber-500/15 -translate-y-0.5'
                        : 'bg-slate-900/80 border-white/10 hover:border-white/25 hover:bg-slate-800/80'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span
                        className="w-4 h-4 rounded-full border border-white/30 shadow-inner shrink-0"
                        style={{ backgroundColor: v.primaryColor }}
                      />
                      <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white/10 text-slate-300">
                        {v.category}
                      </span>
                    </div>
                    <div className="text-xs font-extrabold text-white leading-tight line-clamp-2 min-h-[2rem]">
                      {v.name}
                    </div>
                    {isSelected && (
                      <div className="absolute inset-x-3 -bottom-px h-0.5 bg-gradient-to-r from-red-500 via-amber-400 to-emerald-400 rounded-full" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* RIGHT COLUMN: Track Selector + Controls + GAS BALAP CTA */}
        <aside className="lg:col-span-5 flex flex-col gap-3 min-h-0">
          {/* Track Selector */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex items-center justify-between mb-1.5 px-0.5">
              <span className="text-[11px] font-extrabold uppercase tracking-widest text-emerald-400">
                Pilih Sirkuit Nusantara (3)
              </span>
              <span className="text-[11px] text-slate-400 font-medium">3 Lap • 6 Pembalap</span>
            </div>

            <div className="flex-1 flex flex-col gap-2 min-h-0">
              {TRACK_LIST.map((track) => {
                const active = track.id === selectedTrack;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => setSelectedTrack(track.id)}
                    className={`flex-1 flex items-center gap-3 rounded-2xl p-3 text-left border transition-all ${
                      active
                        ? 'bg-gradient-to-r from-slate-900 via-slate-900/95 to-slate-800/90 border-amber-400 shadow-lg shadow-amber-500/10'
                        : 'bg-slate-900/70 border-white/10 hover:border-white/25 hover:bg-slate-900'
                    }`}
                  >
                    <div
                      className="rounded-xl p-1.5 border border-white/10 bg-slate-950/80 shrink-0"
                      style={{
                        boxShadow: active ? `0 0 18px ${track.accentColor}40` : undefined,
                      }}
                    >
                      <TrackMiniOutline trackId={track.id} color={track.accentColor} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-300">
                          <MapPin className="w-3 h-3" style={{ color: track.accentColor }} />
                          {track.region}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold border ${
                            DIFFICULTY_STYLES[track.difficulty]
                          }`}
                        >
                          {track.difficulty}
                        </span>
                      </div>
                      <div className="text-sm sm:text-base font-extrabold text-white truncate">
                        {track.name}
                      </div>
                      <p className="text-[11px] text-slate-400 leading-snug line-clamp-2 mt-0.5">
                        {track.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compact Controls Legend */}
          <div className="shrink-0 rounded-2xl bg-slate-900/80 border border-white/10 px-3.5 py-2.5">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
                Kontrol Balapan
              </span>
              <span className="text-[10px] font-semibold text-amber-300/90 flex items-center gap-1">
                <Zap className="w-3 h-3" /> Drift lama = Mini-Turbo!
              </span>
            </div>
            <div className="grid grid-cols-3 gap-x-2 gap-y-1.5 text-[11px]">
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 font-extrabold text-[10px] text-amber-300">
                  WASD
                </kbd>
                <span className="text-slate-300 truncate">Gas / Belok</span>
              </div>
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 font-extrabold text-[10px] text-sky-300">
                  SPACE
                </kbd>
                <span className="text-slate-300 truncate">Hop & Drift</span>
              </div>
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 font-extrabold text-[10px] text-emerald-300">
                  E
                </kbd>
                <span className="text-slate-300 truncate">Pakai Item</span>
              </div>
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 font-extrabold text-[10px] text-slate-200">
                  C / G
                </kbd>
                <span className="text-slate-300 truncate">Kamera / Cuaca</span>
              </div>
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 font-extrabold text-[10px] text-slate-200">
                  R / B
                </kbd>
                <span className="text-slate-300 truncate">Reset / Spion</span>
              </div>
              <div className="flex items-center gap-1.5">
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-white/15 font-extrabold text-[10px] text-slate-200">
                  P / M
                </kbd>
                <span className="text-slate-300 truncate">Jeda / Mute</span>
              </div>
            </div>
          </div>

          {/* Primary Launch CTA */}
          <button
            type="button"
            onClick={handleStartRace}
            className="shrink-0 group relative overflow-hidden rounded-2xl py-3.5 px-6 bg-gradient-to-r from-red-600 via-amber-500 to-red-600 bg-[length:200%_100%] hover:bg-right transition-all duration-300 shadow-xl shadow-red-600/30 border border-amber-300/40 active:scale-[0.98]"
          >
            <div className="relative z-10 flex items-center justify-center gap-2.5 text-white">
              <Flame className="w-6 h-6 fill-amber-200 text-amber-100 group-hover:scale-110 transition-transform" />
              <span className="text-xl font-black tracking-wide drop-shadow">GAS BALAP!</span>
            </div>
          </button>
        </aside>
      </main>
    </div>
  );
}
