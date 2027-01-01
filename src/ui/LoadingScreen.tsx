import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  CloudRain,
  Compass,
  Flag,
  Gauge,
  Loader2,
  Sparkles,
  Sun,
  Sunset,
  Zap,
} from 'lucide-react';
import { TRACKS, VEHICLES, WeatherMode } from '../types/game';
import { useGameStore } from '../store/gameStore';
import { getTrackData } from '../tracks/trackMath';

interface LoadingScreenProps {
  progress: number;
  stageLabel: string;
}

const RACING_TIPS = [
  'TIP: Tahan SPACE saat menikung untuk Drift Mini-Turbo 3 tingkat!',
  'TIP: Tekan C untuk kokpit FPP dan G untuk ganti cuaca!',
  'TIP: Kumpulkan Kotak Item lalu tekan E untuk Kopi Tubruk, Telolet, atau Petasan!',
  'TIP: Waspada polisi tidur dan genangan lumpur — pilih racing line yang bersih!',
  'TIP: Lintasan Hujan Basah lebih licin — mulai drift lebih awal sebelum tikungan tajam!',
  'TIP: Tekan B untuk spion belakang dan R untuk reset cepat ke tengah lintasan!',
];

const WEATHER_INFO: Record<
  WeatherMode,
  { label: string; sub: string; badgeClass: string; Icon: typeof Sun }
> = {
  cerah: {
    label: 'Cerah',
    sub: 'Aspal Kering • Grip Maksimal',
    badgeClass: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
    Icon: Sun,
  },
  senja: {
    label: 'Senja',
    sub: 'Golden Hour • Visibilitas Hangat',
    badgeClass: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
    Icon: Sunset,
  },
  hujan: {
    label: 'Hujan Basah',
    sub: 'Refleksi Basah • Drift Licin',
    badgeClass: 'bg-cyan-500/15 border-cyan-400/45 text-cyan-200',
    Icon: CloudRain,
  },
};

const DIFFICULTY_STYLES: Record<string, string> = {
  Mudah: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300',
  Menengah: 'bg-amber-500/15 border-amber-400/40 text-amber-300',
  Menantang: 'bg-rose-500/15 border-rose-400/40 text-rose-300',
};

const STAGE_STEPS = [
  { threshold: 20, label: 'Sirkuit & PBR' },
  { threshold: 55, label: '6 Kendaraan' },
  { threshold: 85, label: 'Shader & Fisika' },
  { threshold: 100, label: 'Garis Start' },
];

export function LoadingScreen({ progress, stageLabel }: LoadingScreenProps) {
  const selectedTrack = useGameStore((s) => s.selectedTrack);
  const selectedVehicle = useGameStore((s) => s.selectedVehicle);
  const weather = useGameStore((s) => s.weather);
  const quality = useGameStore((s) => s.quality);

  const track = TRACKS[selectedTrack];
  const vehicle = VEHICLES[selectedVehicle];
  const weatherMeta = WEATHER_INFO[weather];
  const WeatherIcon = weatherMeta.Icon;

  const clampedProgress = Math.min(100, Math.max(0, progress));

  // Rotate Indonesian racing tips smoothly
  const [tipIndex, setTipIndex] = useState(() =>
    Math.floor(Math.random() * RACING_TIPS.length)
  );
  useEffect(() => {
    const id = window.setInterval(() => {
      setTipIndex((prev) => (prev + 1) % RACING_TIPS.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  // Build glowing SVG minimap outline from real track spline points
  const minimap = useMemo(() => {
    const data = getTrackData(selectedTrack);
    const { minX, maxX, minZ, maxZ } = data.bounds;
    const w = 280;
    const h = 186;
    const pad = 22;
    const drawW = w - pad * 2;
    const drawH = h - pad * 2;
    const spanX = Math.max(maxX - minX, 1);
    const spanZ = Math.max(maxZ - minZ, 1);
    const scale = Math.min(drawW / spanX, drawH / spanZ);
    const offsetX = pad + (drawW - spanX * scale) * 0.5;
    const offsetZ = pad + (drawH - spanZ * scale) * 0.5;

    const project = (x: number, z: number) => ({
      sx: offsetX + (x - minX) * scale,
      sy: offsetZ + (z - minZ) * scale,
    });

    const pathD =
      data.minimapPoints
        .map((p, idx) => {
          const { sx, sy } = project(p.x, p.z);
          return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ') + ' Z';

    const startPt = project(data.minimapPoints[0].x, data.minimapPoints[0].z);
    const lengthMeters = Math.round(data.length * 4.2);

    return { w, h, pathD, startPt, lengthMeters };
  }, [selectedTrack]);

  const statRows = [
    { label: 'Kecepatan', value: vehicle.stats.speed },
    { label: 'Akselerasi', value: vehicle.stats.acceleration },
    { label: 'Handling', value: vehicle.stats.handling },
    { label: 'Drift', value: vehicle.stats.drift },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-white flex flex-col justify-between overflow-hidden select-none">
      {/* Ambient Motorsport Glow Backdrop */}
      <div
        className="pointer-events-none absolute -top-32 -left-32 w-[34rem] h-[34rem] rounded-full blur-3xl opacity-25"
        style={{ backgroundColor: track.accentColor }}
      />
      <div
        className="pointer-events-none absolute -bottom-36 -right-24 w-[32rem] h-[32rem] rounded-full blur-3xl opacity-20"
        style={{ backgroundColor: vehicle.primaryColor }}
      />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.5) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.5) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
        }}
      />

      {/* TOP BAR */}
      <header className="relative z-10 flex items-center justify-between px-6 sm:px-10 pt-6">
        <div className="flex items-center gap-3">
          <div className="-skew-x-6 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-red-600 via-red-500 to-amber-500 border border-amber-200/40 shadow-lg">
            <span className="skew-x-6 block font-racing italic text-sm sm:text-base font-black tracking-wider uppercase text-white">
              NUSANTARA KART 3D
            </span>
          </div>
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] font-bold uppercase tracking-widest text-slate-300">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            Memuat Lintasan
          </div>
        </div>

        {/* Weather & Quality Badges */}
        <div className="flex items-center gap-2">
          <div
            className={`-skew-x-6 flex items-center gap-2 px-3.5 py-1.5 rounded-lg border backdrop-blur-md ${weatherMeta.badgeClass}`}
          >
            <WeatherIcon className="w-4 h-4 skew-x-6 shrink-0" />
            <div className="skew-x-6 flex flex-col leading-tight">
              <span className="font-racing italic text-xs font-black uppercase tracking-wider">
                {weatherMeta.label}
              </span>
              <span className="hidden md:block text-[10px] opacity-80">
                {weatherMeta.sub}
              </span>
            </div>
          </div>

          <div className="hidden sm:flex -skew-x-6 items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-white/15 text-[11px] font-extrabold uppercase tracking-wider text-slate-300">
            <Gauge className="w-3.5 h-3.5 skew-x-6 text-amber-400" />
            <span className="skew-x-6">
              {quality === 'high' ? 'Grafis Tinggi' : 'Grafis Sedang'}
            </span>
          </div>
        </div>
      </header>

      {/* CENTER SHOWCASE */}
      <main className="relative z-10 w-full max-w-5xl mx-auto px-6 sm:px-10 my-auto py-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* CIRCUIT CARD + GLOWING SVG TRACK OUTLINE */}
          <section className="lg:col-span-7 relative rounded-2xl bg-slate-900/80 border border-white/15 backdrop-blur-xl p-5 sm:p-6 shadow-2xl flex flex-col justify-between overflow-hidden">
            <div
              className="absolute top-0 inset-x-0 h-1"
              style={{
                background: `linear-gradient(90deg, ${track.accentColor}, #fbbf24, transparent)`,
              }}
            />

            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-bold uppercase tracking-wider text-slate-200">
                  <Compass className="w-3.5 h-3.5 text-amber-400" />
                  {track.region}
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-black uppercase tracking-wider ${
                    DIFFICULTY_STYLES[track.difficulty] ??
                    'bg-slate-800 border-white/15 text-slate-200'
                  }`}
                >
                  {track.difficulty}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-slate-950/70 border border-white/10 text-[11px] font-mono-num font-bold text-slate-300">
                  <Flag className="w-3 h-3 text-red-400" />
                  {track.laps} LAP • ~{minimap.lengthMeters}m
                </span>
              </div>

              <h1 className="font-racing italic text-2xl sm:text-3xl font-black tracking-tight text-white">
                {track.name}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 leading-relaxed">
                {track.description}
              </p>
            </div>

            {/* Glowing Animated SVG Track Minimap Outline */}
            <div className="relative mt-4 rounded-xl bg-slate-950/80 border border-white/10 p-3 flex items-center justify-center overflow-hidden">
              <div className="absolute top-2.5 left-3 flex items-center gap-1.5 text-[10px] font-mono-num font-bold uppercase tracking-widest text-slate-400">
                <span
                  className="w-2 h-2 rounded-full animate-ping"
                  style={{ backgroundColor: track.accentColor }}
                />
                Layout Lintasan
              </div>

              <svg
                viewBox={`0 0 ${minimap.w} ${minimap.h}`}
                className="w-full max-w-[340px] h-40 sm:h-44 overflow-visible"
                aria-label={`Peta lintasan ${track.name}`}
              >
                <defs>
                  <filter id="loadingTrackGlow" x="-30%" y="-30%" width="160%" height="160%">
                    <feGaussianBlur stdDeviation="4" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Outer dark asphalt border */}
                <path
                  d={minimap.pathD}
                  fill="none"
                  stroke="rgba(15, 23, 42, 0.95)"
                  strokeWidth="15"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {/* Soft track base outline */}
                <path
                  d={minimap.pathD}
                  fill="none"
                  stroke="rgba(148, 163, 184, 0.3)"
                  strokeWidth="7"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {/* Glowing track accent outline */}
                <path
                  d={minimap.pathD}
                  fill="none"
                  stroke={track.accentColor}
                  strokeOpacity="0.55"
                  strokeWidth="3.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  filter="url(#loadingTrackGlow)"
                />
                {/* Animated racing line pulse */}
                <path
                  d={minimap.pathD}
                  fill="none"
                  stroke="#fde047"
                  strokeWidth="4"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  pathLength={100}
                  strokeDasharray="22 78"
                  filter="url(#loadingTrackGlow)"
                >
                  <animate
                    attributeName="stroke-dashoffset"
                    from="100"
                    to="0"
                    dur="2.2s"
                    repeatCount="indefinite"
                  />
                </path>

                {/* Start / Finish Gate Marker */}
                <circle
                  cx={minimap.startPt.sx}
                  cy={minimap.startPt.sy}
                  r="10"
                  fill={track.accentColor}
                  opacity="0.28"
                >
                  <animate
                    attributeName="r"
                    values="7;13;7"
                    dur="1.6s"
                    repeatCount="indefinite"
                  />
                  <animate
                    attributeName="opacity"
                    values="0.45;0.1;0.45"
                    dur="1.6s"
                    repeatCount="indefinite"
                  />
                </circle>
                <circle
                  cx={minimap.startPt.sx}
                  cy={minimap.startPt.sy}
                  r="5"
                  fill="#ffffff"
                  stroke={track.accentColor}
                  strokeWidth="2.5"
                />
              </svg>
            </div>
          </section>

          {/* SELECTED VEHICLE CARD */}
          <section className="lg:col-span-5 relative rounded-2xl bg-slate-900/80 border border-white/15 backdrop-blur-xl p-5 sm:p-6 shadow-2xl flex flex-col justify-between overflow-hidden">
            {/* Vehicle Color Accent Edge */}
            <div
              className="absolute top-0 inset-x-0 h-1.5"
              style={{
                background: `linear-gradient(90deg, ${vehicle.primaryColor}, ${vehicle.accentColor})`,
              }}
            />
            <div
              className="pointer-events-none absolute -top-12 -right-12 w-40 h-40 rounded-full blur-3xl opacity-30"
              style={{ backgroundColor: vehicle.primaryColor }}
            />

            <div>
              <div className="flex items-center justify-between gap-2 mb-3">
                <span
                  className="-skew-x-6 inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-[11px] font-black uppercase tracking-wider text-white shadow"
                  style={{
                    backgroundColor: `${vehicle.primaryColor}30`,
                    borderColor: `${vehicle.primaryColor}99`,
                  }}
                >
                  <Zap className="w-3.5 h-3.5 skew-x-6" style={{ color: vehicle.accentColor }} />
                  <span className="skew-x-6">{vehicle.category}</span>
                </span>

                {/* Color Accent Swatches */}
                <div className="flex items-center gap-1.5">
                  <span
                    className="w-4 h-4 rounded-full border border-white/40 shadow"
                    style={{ backgroundColor: vehicle.primaryColor }}
                    title="Warna Utama"
                  />
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/30"
                    style={{ backgroundColor: vehicle.secondaryColor }}
                    title="Warna Sekunder"
                  />
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/30"
                    style={{ backgroundColor: vehicle.accentColor }}
                    title="Warna Aksen"
                  />
                </div>
              </div>

              <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                Kendaraan Pilihanmu
              </div>
              <h2 className="font-racing italic text-2xl sm:text-3xl font-black tracking-tight text-white mt-0.5">
                {vehicle.name}
              </h2>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {vehicle.tagline}
              </p>
            </div>

            {/* Compact Telemetry Stats */}
            <div className="mt-5 space-y-2.5 rounded-xl bg-slate-950/75 border border-white/10 p-4">
              {statRows.map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-slate-300 uppercase tracking-wider">
                      {row.label}
                    </span>
                    <span className="font-mono-num text-amber-300">{row.value}/10</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${row.value * 10}%`,
                        background: `linear-gradient(90deg, ${vehicle.primaryColor}, ${vehicle.accentColor})`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </main>

      {/* BOTTOM PROGRESS BAR & ROTATING INDONESIAN TIP */}
      <footer className="relative z-10 w-full max-w-5xl mx-auto px-6 sm:px-10 pb-6 pt-2 flex flex-col gap-3">
        {/* Stage Label & Percentage */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {clampedProgress >= 100 ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
            )}
            <span className="font-racing italic text-sm sm:text-base font-extrabold tracking-wide text-slate-100 truncate">
              {stageLabel}
            </span>
          </div>
          <span className="font-mono-num text-lg sm:text-xl font-black text-amber-300 shrink-0">
            {Math.round(clampedProgress)}%
          </span>
        </div>

        {/* Motorsport Skewed Progress Bar */}
        <div className="-skew-x-6 h-3.5 w-full rounded-md bg-slate-900 border border-white/15 p-0.5 overflow-hidden shadow-inner">
          <div
            className="relative h-full rounded-sm transition-[width] duration-300 ease-out"
            style={{
              width: `${clampedProgress}%`,
              background:
                clampedProgress >= 100
                  ? 'linear-gradient(90deg, #10b981, #34d399, #fde047)'
                  : `linear-gradient(90deg, #ef4444, ${track.accentColor}, #fbbf24)`,
              boxShadow: '0 0 18px rgba(251, 191, 36, 0.55)',
            }}
          />
        </div>

        {/* Stage Milestones */}
        <div className="grid grid-cols-4 gap-2 text-[10px] font-bold uppercase tracking-wider">
          {STAGE_STEPS.map((step) => {
            const done = clampedProgress >= step.threshold;
            return (
              <div
                key={step.label}
                className={`flex items-center gap-1.5 transition-colors ${
                  done ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    done ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' : 'bg-slate-700'
                  }`}
                />
                <span className="truncate">{step.label}</span>
              </div>
            );
          })}
        </div>

        {/* Rotating Indonesian Racing Tip */}
        <div className="mt-1 flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-slate-900/85 border border-white/10 backdrop-blur-md">
          <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
          <p
            key={tipIndex}
            className="text-xs sm:text-sm font-semibold text-slate-200 tracking-wide"
          >
            {RACING_TIPS[tipIndex]}
          </p>
        </div>
      </footer>
    </div>
  );
}
