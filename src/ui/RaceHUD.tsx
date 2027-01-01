import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CloudRain,
  Flag,
  Home,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { POWER_UPS, PowerUpType, VEHICLES, WeatherMode } from '../types/game';
import { liveRaceData, useGameStore } from '../store/gameStore';
import { getTrackData } from '../tracks/trackMath';
import { audioEngine } from '../game/AudioEngine';

const POWER_UP_KEYS = Object.keys(POWER_UPS) as PowerUpType[];

function formatRaceTime(ms: number): string {
  const safe = Math.max(0, ms);
  const totalTenths = Math.floor(safe / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function getOrdinalSuffix(pos: number): string {
  if (pos === 1) return 'st';
  if (pos === 2) return 'nd';
  if (pos === 3) return 'rd';
  return 'th';
}

const POSITION_COLORS: Record<number, string> = {
  1: 'from-amber-300 via-yellow-400 to-amber-500 text-slate-950 border-amber-200',
  2: 'from-slate-200 via-slate-300 to-slate-400 text-slate-950 border-white',
  3: 'from-amber-600 via-orange-500 to-amber-700 text-white border-amber-400',
};

const CAMERA_BADGE_LABELS = {
  tpp: 'TPP',
  fpp: 'FPP',
  hood: 'HOOD',
} as const;

const WEATHER_BADGE_INFO: Record<
  WeatherMode,
  { label: string; colorClass: string; Icon: typeof Sun }
> = {
  cerah: { label: 'Cerah', colorClass: 'text-sky-300', Icon: Sun },
  senja: { label: 'Senja', colorClass: 'text-amber-300', Icon: Sunset },
  hujan: { label: 'Hujan', colorClass: 'text-cyan-300', Icon: CloudRain },
};

export function RaceHUD() {
  const phase = useGameStore((s) => s.phase);
  const hud = useGameStore((s) => s.hud);
  const racers = useGameStore((s) => s.racers);
  const selectedTrack = useGameStore((s) => s.selectedTrack);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const weather = useGameStore((s) => s.weather);
  const muted = useGameStore((s) => s.muted);
  const countdownValue = useGameStore((s) => s.countdownValue);
  const notification = useGameStore((s) => s.notification);

  const cycleCameraMode = useGameStore((s) => s.cycleCameraMode);
  const cycleWeather = useGameStore((s) => s.cycleWeather);
  const toggleMute = useGameStore((s) => s.toggleMute);
  const togglePause = useGameStore((s) => s.togglePause);
  const startRace = useGameStore((s) => s.startRace);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  const [masterVol, setMasterVol] = useState(() => Math.round(audioEngine.getVolumes().master * 100));
  const [bgmVol, setBgmVol] = useState(() => Math.round((audioEngine.getVolumes().bgm / 0.6) * 100));

  // Roulette animation index
  const [rouletteIdx, setRouletteIdx] = useState(0);
  useEffect(() => {
    if (!hud.itemRouletteActive) return;
    const id = window.setInterval(() => {
      setRouletteIdx((prev) => (prev + 1) % POWER_UP_KEYS.length);
    }, 85);
    return () => window.clearInterval(id);
  }, [hud.itemRouletteActive]);

  // Brief "GAS!" banner when transitioning out of countdown into racing
  const [showGoBanner, setShowGoBanner] = useState(false);
  useEffect(() => {
    if (phase === 'racing' && countdownValue === 0) {
      setShowGoBanner(true);
      const t = window.setTimeout(() => setShowGoBanner(false), 850);
      return () => window.clearTimeout(t);
    }
    setShowGoBanner(false);
  }, [phase, countdownValue]);

  // Auto-hide toast notification after 2.4s
  const [visibleNotifId, setVisibleNotifId] = useState<number | null>(null);
  useEffect(() => {
    if (!notification) return;
    setVisibleNotifId(notification.id);
    const t = window.setTimeout(() => {
      setVisibleNotifId((cur) => (cur === notification.id ? null : cur));
    }, 2400);
    return () => window.clearTimeout(t);
  }, [notification]);

  // Precompute Minimap geometry
  const minimapData = useMemo(() => {
    const track = getTrackData(selectedTrack);
    const { minX, maxX, minZ, maxZ } = track.bounds;
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const size = 132;
    const pad = 14;
    const drawSize = size - pad * 2;
    const offsetX = (drawSize - ((maxX - minX) / span) * drawSize) * 0.5;
    const offsetZ = (drawSize - ((maxZ - minZ) / span) * drawSize) * 0.5;

    const project = (x: number, z: number) => ({
      sx: pad + offsetX + ((x - minX) / span) * drawSize,
      sy: pad + offsetZ + ((z - minZ) / span) * drawSize,
    });

    const pathD =
      track.minimapPoints
        .map((p, idx) => {
          const { sx, sy } = project(p.x, p.z);
          return `${idx === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`;
        })
        .join(' ') + ' Z';

    const startPt = project(track.minimapPoints[0].x, track.minimapPoints[0].z);

    return { size, pathD, startPt, project };
  }, [selectedTrack]);

  // Speedometer arc math (240-degree sweep)
  const speedRatio = Math.min(1, Math.max(0, hud.speedKmh / Math.max(hud.maxSpeedKmh, 120)));
  const arcRadius = 46;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const arcMaxLen = arcCircumference * (240 / 360);
  const arcDashOffset = arcMaxLen * (1 - speedRatio);

  const displayedItemKey: PowerUpType | null = hud.itemRouletteActive
    ? POWER_UP_KEYS[rouletteIdx]
    : hud.heldItem;
  const displayedItem = displayedItemKey ? POWER_UPS[displayedItemKey] : null;

  const posStyle =
    POSITION_COLORS[hud.position] ??
    'from-slate-800 to-slate-900 text-white border-white/20';

  const driftColor =
    hud.driftLevel === 3
      ? '#c084fc'
      : hud.driftLevel === 2
      ? '#f97316'
      : hud.driftLevel === 1
      ? '#38bdf8'
      : '#64748b';

  const driftLabel =
    hud.driftLevel === 3
      ? 'TURBO UNGU!'
      : hud.driftLevel === 2
      ? 'TURBO ORANYE'
      : hud.driftLevel === 1
      ? 'TURBO BIRU'
      : hud.isDrifting
      ? 'CHARGING...'
      : 'DRIFT SIAP';

  const racerList = Object.values(racers);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 select-none">
      {/* TOP BAR */}
      <div className="flex items-start justify-between gap-3">
        {/* TOP-LEFT: Position, Lap, Timer */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2.5">
            {/* Position Badge */}
            <div
              className={`font-racing flex items-baseline gap-0.5 px-4 py-2 rounded-2xl bg-gradient-to-br border ring-1 ring-inset ring-white/25 shadow-2xl ${posStyle}`}
            >
              <span className="text-3xl sm:text-4xl font-black leading-none font-mono-num tracking-tight">
                {hud.position}
              </span>
              <span className="text-xs font-black uppercase">
                {getOrdinalSuffix(hud.position)}
              </span>
              <span className="text-xs font-bold opacity-70 ml-1">/ {hud.totalRacers}</span>
            </div>

            {/* Lap & Timer Stack */}
            <div className="flex flex-col gap-1 px-3.5 py-2 rounded-2xl bg-slate-950/70 border border-white/15 ring-1 ring-inset ring-white/10 backdrop-blur-xl shadow-2xl">
              <div className="flex items-center gap-2">
                <Flag
                  className={`w-3.5 h-3.5 ${
                    hud.lap >= hud.totalLaps ? 'text-amber-400 animate-pulse' : 'text-red-400'
                  }`}
                />
                <span className="font-racing text-xs font-black tracking-wider uppercase text-white tabular-nums">
                  LAP {Math.min(hud.lap, hud.totalLaps)}/{hud.totalLaps}
                </span>
                {hud.lap >= hud.totalLaps && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[9px] font-black uppercase">
                    Final
                  </span>
                )}
              </div>
              <div className="font-mono-num text-base font-bold text-amber-300 leading-none">
                {formatRaceTime(hud.raceTimeMs)}
              </div>
            </div>
          </div>

          {/* Active Status Pills (Invincible / Stun / Off-road) */}
          <div className="flex flex-wrap gap-1.5">
            {hud.invincibleTimer > 0 && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-600/85 border border-purple-300/60 text-white text-xs font-extrabold shadow-lg animate-pulse">
                <Shield className="w-3.5 h-3.5" />
                JAMU KEBAL {hud.invincibleTimer.toFixed(1)}s
              </div>
            )}
            {hud.stunTimer > 0 && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-600/90 border border-rose-300/60 text-white text-xs font-extrabold shadow-lg">
                TERKENA SERANGAN!
              </div>
            )}
          </div>
        </div>

        {/* TOP-CENTER: Kotak Misteri Item Slot & Toast Notification */}
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (hud.heldItem && phase === 'racing') {
                liveRaceData.useItemRequested = true;
              }
            }}
            className={`pointer-events-auto relative flex items-center gap-3 px-4 py-2 rounded-2xl border-2 backdrop-blur-md transition-all shadow-2xl ${
              displayedItem
                ? 'bg-slate-950/85 scale-100'
                : 'bg-slate-950/60 border-white/15 border-dashed'
            } ${hud.itemRouletteActive ? 'animate-pulse border-amber-400' : ''}`}
            style={{
              borderColor:
                displayedItem && !hud.itemRouletteActive ? displayedItem.color : undefined,
              boxShadow:
                displayedItem && !hud.itemRouletteActive
                  ? `0 0 24px ${displayedItem.color}55`
                  : undefined,
            }}
          >
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center text-2xl bg-slate-900 border border-white/10 shrink-0"
              style={{
                backgroundColor: displayedItem ? `${displayedItem.color}28` : undefined,
              }}
            >
              {displayedItem ? displayedItem.icon : '❓'}
            </div>
            <div className="text-left min-w-[110px]">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                {hud.itemRouletteActive
                  ? 'Mengacak Item...'
                  : displayedItem
                  ? 'Kotak Misteri'
                  : 'Slot Item Kosong'}
              </div>
              <div className="text-sm font-black text-white leading-tight">
                {displayedItem ? displayedItem.name : 'Ambil Kotak ?'}
              </div>
              {hud.heldItem && !hud.itemRouletteActive && (
                <div className="text-[10px] font-bold text-emerald-300 mt-0.5">
                  [E] Pakai Sekarang
                </div>
              )}
            </div>
          </button>

          {/* Floating Toast Notification */}
          {notification && visibleNotifId === notification.id && (
            <div
              key={notification.id}
              className="px-4 py-1.5 rounded-full bg-slate-950/90 border text-xs sm:text-sm font-extrabold tracking-wide shadow-xl backdrop-blur-md transition-all"
              style={{
                borderColor: `${notification.color}99`,
                color: notification.color,
              }}
            >
              {notification.text}
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Controls + Live SVG Minimap */}
        <div className="flex flex-col items-end gap-2">
          {/* Action Buttons */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            {(() => {
              const wInfo = WEATHER_BADGE_INFO[weather];
              const WIcon = wInfo.Icon;
              return (
                <button
                  type="button"
                  onClick={cycleWeather}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-extrabold backdrop-blur-md transition ${
                    weather === 'hujan'
                      ? 'bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-100'
                      : 'bg-slate-950/80 hover:bg-slate-900 border-white/15 text-slate-100'
                  }`}
                  title="Ganti Cuaca / Sesi [G]"
                >
                  <WIcon className={`w-3.5 h-3.5 ${wInfo.colorClass}`} />
                  <span>{wInfo.label}</span>
                  <span className="text-[10px] text-slate-400">[G]</span>
                </button>
              );
            })()}

            <button
              type="button"
              onClick={cycleCameraMode}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-white/15 text-xs font-extrabold text-slate-100 backdrop-blur-md transition"
              title="Ganti Kamera [C]"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              <span>{CAMERA_BADGE_LABELS[cameraMode]}</span>
              <span className="text-[10px] text-slate-400">[C]</span>
            </button>

            <button
              type="button"
              onClick={toggleMute}
              className={`p-2 rounded-xl border backdrop-blur-md transition ${
                muted
                  ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                  : 'bg-slate-950/80 hover:bg-slate-900 border-white/15 text-slate-100'
              }`}
              title="Suara [M]"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={togglePause}
              className="p-2 rounded-xl bg-slate-950/80 hover:bg-slate-900 border border-white/15 text-slate-100 backdrop-blur-md transition"
              title="Jeda [P]"
            >
              <Pause className="w-4 h-4" />
            </button>
          </div>

          {/* Live SVG Minimap */}
          <div className="relative rounded-2xl bg-slate-950/75 border border-white/15 backdrop-blur-md p-1.5 shadow-2xl">
            <svg
              width={minimapData.size}
              height={minimapData.size}
              viewBox={`0 0 ${minimapData.size} ${minimapData.size}`}
              className="block"
            >
              {/* Track Outline */}
              <path
                d={minimapData.pathD}
                fill="none"
                stroke="rgba(15, 23, 42, 0.95)"
                strokeWidth="10"
                strokeLinejoin="round"
              />
              <path
                d={minimapData.pathD}
                fill="none"
                stroke="rgba(226, 232, 240, 0.45)"
                strokeWidth="5"
                strokeLinejoin="round"
              />
              {/* Start/Finish Marker */}
              <circle
                cx={minimapData.startPt.sx}
                cy={minimapData.startPt.sy}
                r="4"
                fill="#ef4444"
                stroke="#ffffff"
                strokeWidth="1.5"
              />

              {/* AI Racers Dots */}
              {racerList
                .filter((r) => !r.isPlayer)
                .map((r) => {
                  const pt = minimapData.project(r.x, r.z);
                  const col = VEHICLES[r.vehicleId]?.primaryColor ?? '#94a3b8';
                  return (
                    <circle
                      key={r.id}
                      cx={pt.sx}
                      cy={pt.sy}
                      r="3.8"
                      fill={col}
                      stroke="#0f172a"
                      strokeWidth="1.2"
                    />
                  );
                })}

              {/* Player Dot (highlighted on top) */}
              {racerList
                .filter((r) => r.isPlayer)
                .map((r) => {
                  const pt = minimapData.project(r.x, r.z);
                  return (
                    <g key={r.id}>
                      <circle
                        cx={pt.sx}
                        cy={pt.sy}
                        r="8"
                        fill="rgba(250, 204, 21, 0.32)"
                      />
                      <circle
                        cx={pt.sx}
                        cy={pt.sy}
                        r="4.8"
                        fill="#facc15"
                        stroke="#ffffff"
                        strokeWidth="1.8"
                      />
                    </g>
                  );
                })}
            </svg>
          </div>
        </div>
      </div>

      {/* CENTER OVERLAYS: Countdown / GAS! / Wrong Way */}
      <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center z-30">
        {phase === 'countdown' && countdownValue > 0 && (
          <div
            key={countdownValue}
            className="flex flex-col items-center animate-bounce"
          >
            <div className="text-8xl sm:text-9xl font-black italic tracking-tighter bg-gradient-to-b from-amber-200 via-amber-400 to-red-600 bg-clip-text text-transparent drop-shadow-[0_8px_24px_rgba(239,68,68,0.65)]">
              {countdownValue}
            </div>
            <div className="mt-1 px-4 py-1 rounded-full bg-slate-950/80 border border-amber-400/40 text-xs font-extrabold uppercase tracking-widest text-amber-200">
              Siap-Siap...
            </div>
          </div>
        )}

        {showGoBanner && (
          <div className="text-7xl sm:text-8xl font-black italic tracking-tight bg-gradient-to-b from-emerald-200 via-emerald-400 to-teal-500 bg-clip-text text-transparent drop-shadow-[0_8px_30px_rgba(16,185,129,0.8)] scale-110 transition-transform">
            GAS!
          </div>
        )}

        {phase === 'racing' && hud.wrongWay && (
          <div className="mt-20 flex items-center gap-2.5 px-5 py-2.5 rounded-2xl bg-red-600/90 border-2 border-white text-white shadow-2xl animate-pulse">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <span className="text-xl font-black tracking-wider uppercase">
              ARAH SALAH!
            </span>
          </div>
        )}
      </div>

      {/* BOTTOM BAR */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left Subtle Controls Reminder */}
        <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/60 border border-white/10 backdrop-blur-sm text-[11px] font-semibold text-slate-300">
          <span className="text-amber-300 font-extrabold">SPACE</span> Drift
          <span className="opacity-30">•</span>
          <span className="text-emerald-300 font-extrabold">E</span> Item
          <span className="opacity-30">•</span>
          <span className="text-sky-300 font-extrabold">R</span> Reset
          <span className="opacity-30">•</span>
          <span className="text-slate-100 font-extrabold">B</span> Spion
        </div>

        {/* BOTTOM-RIGHT: Drift Mini-Turbo + Speedometer + RPM */}
        <div className="ml-auto flex items-end gap-3">
          {/* 3-Tier Drift Mini-Turbo Meter */}
          <div className="flex flex-col gap-1.5 w-40 px-3.5 py-2.5 rounded-2xl bg-slate-950/75 border border-white/15 ring-1 ring-inset ring-white/10 backdrop-blur-xl shadow-2xl">
            <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
              <span className="font-racing" style={{ color: hud.boostTimer > 0 ? '#fbbf24' : driftColor }}>
                {hud.boostTimer > 0 ? 'NITRO AKTIF!' : driftLabel}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[8px] font-extrabold ${
                  weather === 'hujan'
                    ? 'bg-cyan-500/20 text-cyan-300'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                {weather === 'hujan' ? 'BASAH' : 'KERING'}
              </span>
            </div>

            {/* 3 Tier Pills */}
            <div className="grid grid-cols-3 gap-1">
              <div
                className={`h-1.5 rounded-full transition-all ${
                  hud.driftLevel >= 1
                    ? 'bg-sky-400 shadow-[0_0_8px_#38bdf8]'
                    : 'bg-slate-800'
                }`}
              />
              <div
                className={`h-1.5 rounded-full transition-all ${
                  hud.driftLevel >= 2
                    ? 'bg-orange-400 shadow-[0_0_8px_#f97316]'
                    : 'bg-slate-800'
                }`}
              />
              <div
                className={`h-1.5 rounded-full transition-all ${
                  hud.driftLevel >= 3
                    ? 'bg-purple-400 shadow-[0_0_10px_#c084fc]'
                    : 'bg-slate-800'
                }`}
              />
            </div>

            {/* Continuous Charge Bar */}
            <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-75"
                style={{
                  width: `${Math.min(100, Math.round((hud.boostTimer > 0 ? 1 : hud.driftCharge) * 100))}%`,
                  backgroundColor: hud.boostTimer > 0 ? '#fbbf24' : driftColor,
                }}
              />
            </div>
          </div>

          {/* Digital + Arc Speedometer */}
          <div className="relative w-32 h-32 rounded-full bg-slate-950/80 border border-white/15 ring-1 ring-inset ring-white/10 backdrop-blur-xl shadow-2xl flex flex-col items-center justify-center">
            <svg
              viewBox="0 0 112 112"
              className="absolute inset-0 w-full h-full rotate-[150deg]"
            >
              {/* Background Arc */}
              <circle
                cx="56"
                cy="56"
                r={arcRadius}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${arcMaxLen} ${arcCircumference}`}
              />
              {/* Active Speed Arc */}
              <circle
                cx="56"
                cy="56"
                r={arcRadius}
                fill="none"
                stroke={
                  hud.boostTimer > 0
                    ? '#fbbf24'
                    : speedRatio > 0.85
                    ? '#ef4444'
                    : '#38bdf8'
                }
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={`${arcMaxLen} ${arcCircumference}`}
                strokeDashoffset={arcDashOffset}
                className="transition-all duration-75"
              />
            </svg>

            <div className="relative z-10 flex flex-col items-center mt-1">
              <span className="font-mono-num text-3xl font-extrabold text-white leading-none">
                {Math.round(hud.speedKmh)}
              </span>
              <span className="font-racing text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mt-0.5">
                KM/H
              </span>

              {/* RPM Mini Bar */}
              <div className="mt-2 w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-amber-400 to-red-500 transition-all duration-75"
                  style={{ width: `${Math.min(100, Math.round(hud.rpmRatio * 100))}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PAUSE MODAL */}
      {phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 backdrop-blur-md p-4">
          <div className="w-full max-w-sm rounded-3xl bg-slate-900/95 border border-amber-400/30 p-6 shadow-2xl">
            <div className="text-center mb-4">
              <span className="inline-block px-3 py-0.5 rounded-full bg-amber-400/15 text-amber-300 text-[11px] font-extrabold uppercase tracking-widest mb-2">
                Balapan Dijeda
              </span>
              <h2 className="font-racing text-2xl font-black text-white tracking-tight">
                ISTIRAHAT SEJENAK
              </h2>
            </div>

            {/* Live Audio Mixer Controls */}
            <div className="mb-4 rounded-2xl bg-slate-950/70 border border-white/10 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300">
                <span>Volume Master & Mesin</span>
                <span className="font-mono-num text-amber-300">{masterVol}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={masterVol}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setMasterVol(v);
                  audioEngine.setMasterVolume(v / 100);
                }}
                className="w-full accent-amber-400 cursor-pointer h-1.5"
              />
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-300 mt-1">
                <span>Musik Gamelan BGM</span>
                <span className="font-mono-num text-sky-300">{bgmVol}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={bgmVol}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setBgmVol(v);
                  audioEngine.setBgmVolume((v / 100) * 0.6);
                }}
                className="w-full accent-sky-400 cursor-pointer h-1.5"
              />
            </div>

            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={togglePause}
                className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-black text-sm shadow-lg hover:brightness-110 transition"
              >
                <Play className="w-4 h-4 fill-slate-950" />
                Lanjutkan Balapan
              </button>

              <button
                type="button"
                onClick={startRace}
                className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-bold text-sm transition"
              >
                <RotateCcw className="w-4 h-4 text-amber-400" />
                Ulangi Balapan
              </button>

              <button
                type="button"
                onClick={cycleCameraMode}
                className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-bold text-sm transition"
              >
                <Camera className="w-4 h-4 text-sky-400" />
                Ganti Kamera ({CAMERA_BADGE_LABELS[cameraMode]})
              </button>

              <button
                type="button"
                onClick={returnToMenu}
                className="flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-bold text-sm transition"
              >
                <Home className="w-4 h-4" />
                Menu Utama
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
