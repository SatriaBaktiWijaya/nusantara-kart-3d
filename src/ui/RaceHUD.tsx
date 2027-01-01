import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  TrendingUp,
  Volume2,
  VolumeX,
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
  if (pos === 1) return 'ST';
  if (pos === 2) return 'ND';
  if (pos === 3) return 'RD';
  return 'TH';
}

const POSITION_COLORS: Record<number, string> = {
  1: 'from-amber-300 via-yellow-400 to-amber-500 text-slate-950 border-amber-200',
  2: 'from-slate-100 via-slate-300 to-slate-400 text-slate-950 border-white',
  3: 'from-amber-600 via-orange-500 to-amber-700 text-white border-amber-300',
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
    }, 80);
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

  // Animated OVERTAKE! flash when position improves during racing
  const prevPosRef = useRef<number>(hud.position);
  const [showOvertake, setShowOvertake] = useState(false);
  useEffect(() => {
    if (phase !== 'racing') {
      prevPosRef.current = hud.position;
      setShowOvertake(false);
      return;
    }
    if (hud.raceTimeMs > 1800 && hud.position < prevPosRef.current) {
      setShowOvertake(true);
      const t = window.setTimeout(() => setShowOvertake(false), 1400);
      prevPosRef.current = hud.position;
      return () => window.clearTimeout(t);
    }
    prevPosRef.current = hud.position;
  }, [hud.position, hud.raceTimeMs, phase]);

  // Animated FINAL LAP! banner when entering last lap
  const prevLapRef = useRef<number>(hud.lap);
  const [showFinalLap, setShowFinalLap] = useState(false);
  useEffect(() => {
    if (phase !== 'racing') {
      prevLapRef.current = hud.lap;
      setShowFinalLap(false);
      return;
    }
    if (hud.lap === hud.totalLaps && prevLapRef.current < hud.totalLaps) {
      setShowFinalLap(true);
      const t = window.setTimeout(() => setShowFinalLap(false), 2600);
      prevLapRef.current = hud.lap;
      return () => window.clearTimeout(t);
    }
    prevLapRef.current = hud.lap;
  }, [hud.lap, hud.totalLaps, phase]);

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
    const size = 128;
    const pad = 13;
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

  // Tachometer / Speedometer arc math (240-degree sweep, last 22% = redline zone)
  const rpmRatio = Math.min(1, Math.max(0, hud.rpmRatio));
  const arcRadius = 50;
  const arcCircumference = 2 * Math.PI * arcRadius;
  const arcMaxLen = arcCircumference * (240 / 360);
  const redlineLen = arcMaxLen * 0.22;
  const activeSweepRatio = rpmRatio;
  const arcDashOffset = arcMaxLen * (1 - activeSweepRatio);

  // Live transmission gear (G1-G6) synced with PlayerKart.tsx
  const liveGear = Math.min(6, Math.max(1, Math.round(hud.gear || 1)));
  const gearLabel = `G${liveGear}`;

  // Crisp 220ms amber/white flash scale pulse whenever gear shifts
  const prevGearRef = useRef<number>(liveGear);
  const [gearFlash, setGearFlash] = useState(false);
  useEffect(() => {
    if (phase !== 'racing') {
      prevGearRef.current = liveGear;
      setGearFlash(false);
      return;
    }
    if (liveGear !== prevGearRef.current) {
      prevGearRef.current = liveGear;
      setGearFlash(true);
      const t = window.setTimeout(() => setGearFlash(false), 220);
      return () => window.clearTimeout(t);
    }
  }, [liveGear, phase]);

  const displayedItemKey: PowerUpType | null = hud.itemRouletteActive
    ? POWER_UP_KEYS[rouletteIdx]
    : hud.heldItem;
  const displayedItem = displayedItemKey ? POWER_UPS[displayedItemKey] : null;

  const posStyle =
    POSITION_COLORS[hud.position] ??
    'from-slate-800 to-slate-950 text-white border-white/25';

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
        {/* TOP-LEFT: Skewed Position Emblem + Lap/Timer Strip + OVERTAKE! Flash */}
        <div className="flex flex-col gap-2">
          <div className="flex items-stretch gap-2">
            {/* Skewed Position Emblem */}
            <div
              className={`-skew-x-6 flex items-baseline gap-0.5 px-4 py-1.5 rounded-lg bg-gradient-to-br border-2 shadow-2xl ${posStyle}`}
            >
              <span className="skew-x-6 font-racing italic text-3xl sm:text-4xl font-black leading-none tracking-tight">
                {hud.position}
              </span>
              <span className="skew-x-6 font-racing italic text-xs font-black tracking-wider">
                {getOrdinalSuffix(hud.position)}
              </span>
              <span className="skew-x-6 text-[11px] font-extrabold opacity-70 ml-1">
                /{hud.totalRacers}
              </span>
            </div>

            {/* Skewed Lap & Timer Strip */}
            <div className="-skew-x-6 flex flex-col justify-center gap-0.5 px-3.5 py-1.5 rounded-lg bg-slate-950/80 border border-white/20 border-l-4 border-l-red-500 backdrop-blur-xl shadow-2xl">
              <div className="skew-x-6 flex items-center gap-2">
                <Flag
                  className={`w-3.5 h-3.5 ${
                    hud.lap >= hud.totalLaps ? 'text-amber-400 animate-pulse' : 'text-red-400'
                  }`}
                />
                <span className="font-racing italic text-xs font-black tracking-wider uppercase text-white tabular-nums">
                  LAP {Math.min(hud.lap, hud.totalLaps)}/{hud.totalLaps}
                </span>
                {hud.lap >= hud.totalLaps && (
                  <span className="px-1.5 py-px rounded bg-red-600 text-white text-[9px] font-black uppercase tracking-wider animate-pulse">
                    FINAL
                  </span>
                )}
              </div>
              <div className="skew-x-6 font-mono-num text-base font-extrabold text-amber-300 leading-none">
                {formatRaceTime(hud.raceTimeMs)}
              </div>
            </div>
          </div>

          {/* Animated OVERTAKE! Flash */}
          {showOvertake && (
            <div className="-skew-x-6 inline-flex items-center gap-1.5 self-start px-3.5 py-1 rounded bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-300 text-slate-950 border border-white/70 shadow-[0_0_24px_rgba(16,185,129,0.75)] animate-bounce">
              <TrendingUp className="w-4 h-4 skew-x-6 stroke-[3]" />
              <span className="skew-x-6 font-racing italic text-sm font-black tracking-wider uppercase">
                OVERTAKE!
              </span>
            </div>
          )}

          {/* Active Status Pills (Invincible / Stun) */}
          <div className="flex flex-wrap gap-1.5">
            {hud.invincibleTimer > 0 && (
              <div className="-skew-x-6 inline-flex items-center gap-1.5 px-3 py-1 rounded bg-purple-600/90 border border-purple-300/70 text-white text-xs font-black shadow-lg animate-pulse">
                <Shield className="w-3.5 h-3.5 skew-x-6" />
                <span className="skew-x-6">JAMU KEBAL {hud.invincibleTimer.toFixed(1)}s</span>
              </div>
            )}
            {hud.stunTimer > 0 && (
              <div className="-skew-x-6 inline-flex items-center gap-1.5 px-3 py-1 rounded bg-rose-600/90 border border-rose-300/70 text-white text-xs font-black shadow-lg">
                <span className="skew-x-6">TERKENA SERANGAN!</span>
              </div>
            )}
          </div>
        </div>

        {/* TOP-CENTER: Circular Mario Kart 8-Style Item Roulette Ring */}
        <div className="flex flex-col items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (hud.heldItem && phase === 'racing') {
                liveRaceData.useItemRequested = true;
              }
            }}
            className="pointer-events-auto group relative flex flex-col items-center focus:outline-none"
            title={hud.heldItem ? 'Pakai Item [E]' : 'Slot Item'}
          >
            {/* Circular Ring Frame */}
            <div className="relative w-20 h-20 rounded-full flex items-center justify-center">
              {/* Spinning Neon Conic Border during Roulette */}
              {hud.itemRouletteActive && (
                <div
                  className="absolute -inset-1 rounded-full animate-spin"
                  style={{
                    background:
                      'conic-gradient(from 0deg, #facc15, #ef4444, #38bdf8, #a855f7, #facc15)',
                    filter: 'blur(1px)',
                  }}
                />
              )}

              {/* Outer Glowing Ring */}
              <div
                className={`relative w-20 h-20 rounded-full flex items-center justify-center border-[3px] backdrop-blur-xl transition-all duration-200 shadow-2xl ${
                  displayedItem
                    ? 'bg-slate-950/90 scale-100'
                    : 'bg-slate-950/60 border-white/20 border-dashed scale-95'
                }`}
                style={{
                  borderColor:
                    displayedItem && !hud.itemRouletteActive
                      ? displayedItem.color
                      : hud.itemRouletteActive
                      ? '#fde047'
                      : undefined,
                  boxShadow:
                    displayedItem && !hud.itemRouletteActive
                      ? `0 0 28px ${displayedItem.color}70, inset 0 0 18px ${displayedItem.color}30`
                      : undefined,
                }}
              >
                {/* Inner subtle ring */}
                <div className="w-16 h-16 rounded-full bg-slate-900/85 border border-white/10 flex items-center justify-center text-3xl">
                  {displayedItem ? displayedItem.icon : <span className="text-xl opacity-45">❓</span>}
                </div>
              </div>

              {/* Skewed [E] Keycap Badge */}
              <div
                className={`absolute -bottom-1 -right-1 -skew-x-6 px-2 py-0.5 rounded border text-[10px] font-black tracking-wider shadow-lg transition ${
                  hud.heldItem && !hud.itemRouletteActive
                    ? 'bg-amber-400 border-white text-slate-950 animate-pulse'
                    : 'bg-slate-900/90 border-white/25 text-slate-300'
                }`}
              >
                <span className="inline-block skew-x-6">E</span>
              </div>
            </div>

            {/* Compact Item Name Strip underneath */}
            <div className="-skew-x-6 mt-1 px-2.5 py-0.5 rounded bg-slate-950/80 border border-white/15 backdrop-blur-md">
              <span className="skew-x-6 block font-racing text-[10px] font-black uppercase tracking-wider text-white">
                {hud.itemRouletteActive
                  ? 'ROULETTE...'
                  : displayedItem
                  ? displayedItem.name
                  : 'ITEM KOSONG'}
              </span>
            </div>
          </button>

          {/* Floating Toast Notification */}
          {notification && visibleNotifId === notification.id && (
            <div
              key={notification.id}
              className="-skew-x-6 px-4 py-1 rounded bg-slate-950/90 border text-xs sm:text-sm font-black tracking-wide shadow-xl backdrop-blur-md transition-all"
              style={{
                borderColor: `${notification.color}aa`,
                color: notification.color,
              }}
            >
              <span className="inline-block skew-x-6">{notification.text}</span>
            </div>
          )}
        </div>

        {/* TOP-RIGHT: Skewed Action Controls + Live SVG Minimap */}
        <div className="flex flex-col items-end gap-2">
          {/* Action Buttons */}
          <div className="pointer-events-auto flex items-center gap-1.5">
            {(() => {
              const wInfo = WEATHER_BADGE_INFO[weather];
              const WIcon = wInfo.Icon;
              return (
                <button
                  type="button"
                  onClick={() => {
                    audioEngine.playUiClick();
                    cycleWeather();
                  }}
                  className={`-skew-x-6 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-extrabold backdrop-blur-md transition ${
                    weather === 'hujan'
                      ? 'bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-100'
                      : 'bg-slate-950/80 hover:bg-slate-900 border-white/15 text-slate-100'
                  }`}
                  title="Ganti Cuaca / Sesi [G]"
                >
                  <WIcon className={`w-3.5 h-3.5 skew-x-6 ${wInfo.colorClass}`} />
                  <span className="skew-x-6">{wInfo.label}</span>
                  <span className="skew-x-6 text-[10px] text-slate-400">[G]</span>
                </button>
              );
            })()}

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                cycleCameraMode();
              }}
              className="-skew-x-6 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-white/15 text-xs font-extrabold text-slate-100 backdrop-blur-md transition"
              title="Ganti Kamera [C]"
            >
              <Camera className="w-3.5 h-3.5 skew-x-6 text-sky-400" />
              <span className="skew-x-6">{CAMERA_BADGE_LABELS[cameraMode]}</span>
              <span className="skew-x-6 text-[10px] text-slate-400">[C]</span>
            </button>

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                toggleMute();
              }}
              className={`-skew-x-6 p-2 rounded-lg border backdrop-blur-md transition ${
                muted
                  ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                  : 'bg-slate-950/80 hover:bg-slate-900 border-white/15 text-slate-100'
              }`}
              title="Suara [M]"
            >
              <span className="block skew-x-6">
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                audioEngine.playUiClick();
                togglePause();
              }}
              className="-skew-x-6 p-2 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-white/15 text-slate-100 backdrop-blur-md transition"
              title="Jeda [P]"
            >
              <span className="block skew-x-6">
                <Pause className="w-4 h-4" />
              </span>
            </button>
          </div>

          {/* Live SVG Minimap */}
          <div className="relative rounded-xl bg-slate-950/75 border border-white/20 backdrop-blur-md p-1.5 shadow-2xl">
            <svg
              width={minimapData.size}
              height={minimapData.size}
              viewBox={`0 0 ${minimapData.size} ${minimapData.size}`}
              className="block"
            >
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
              <circle
                cx={minimapData.startPt.sx}
                cy={minimapData.startPt.sy}
                r="4"
                fill="#ef4444"
                stroke="#ffffff"
                strokeWidth="1.5"
              />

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
                        fill="rgba(250, 204, 21, 0.35)"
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

      {/* CENTER OVERLAYS: Countdown / GAS! / FINAL LAP! / Wrong Way */}
      <div className="pointer-events-none fixed inset-0 flex flex-col items-center justify-center z-30">
        {phase === 'countdown' && countdownValue > 0 && (
          <div key={countdownValue} className="flex flex-col items-center animate-bounce">
            <div className="font-racing text-8xl sm:text-9xl font-black italic tracking-tighter bg-gradient-to-b from-amber-200 via-amber-400 to-red-600 bg-clip-text text-transparent drop-shadow-[0_8px_24px_rgba(239,68,68,0.65)]">
              {countdownValue}
            </div>
            <div className="-skew-x-6 mt-1 px-4 py-1 rounded bg-slate-950/85 border border-amber-400/50 text-xs font-black uppercase tracking-widest text-amber-200">
              <span className="inline-block skew-x-6">Siap-Siap...</span>
            </div>
          </div>
        )}

        {showGoBanner && (
          <div className="font-racing text-7xl sm:text-8xl font-black italic tracking-tight bg-gradient-to-b from-emerald-200 via-emerald-400 to-teal-500 bg-clip-text text-transparent drop-shadow-[0_8px_30px_rgba(16,185,129,0.8)] scale-110 transition-transform">
            GAS!
          </div>
        )}

        {showFinalLap && (
          <div className="-skew-x-6 px-8 py-2.5 rounded-xl bg-gradient-to-r from-red-700 via-red-600 to-amber-500 border-2 border-amber-200 shadow-[0_0_40px_rgba(239,68,68,0.85)] animate-pulse">
            <div className="skew-x-6 flex items-center gap-3 text-white">
              <Flag className="w-7 h-7 fill-amber-200 text-amber-200" />
              <span className="font-racing italic text-3xl sm:text-4xl font-black tracking-wider uppercase drop-shadow">
                FINAL LAP!
              </span>
            </div>
          </div>
        )}

        {phase === 'racing' && hud.wrongWay && (
          <div className="-skew-x-6 mt-20 flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-red-600/95 border-2 border-white text-white shadow-2xl animate-pulse">
            <AlertTriangle className="w-6 h-6 shrink-0 skew-x-6" />
            <span className="skew-x-6 font-racing italic text-xl font-black tracking-wider uppercase">
              ARAH SALAH!
            </span>
          </div>
        )}
      </div>

      {/* BOTTOM BAR */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left Subtle Controls Reminder */}
        <div className="hidden md:flex -skew-x-6 items-center gap-2 px-3.5 py-1.5 rounded-lg bg-slate-950/70 border border-white/15 backdrop-blur-md text-[11px] font-bold text-slate-300">
          <span className="skew-x-6 flex items-center gap-2">
            <span><strong className="text-amber-300">SPACE</strong> Drift</span>
            <span className="opacity-30">•</span>
            <span><strong className="text-emerald-300">E</strong> Item</span>
            <span className="opacity-30">•</span>
            <span><strong className="text-sky-300">R</strong> Reset</span>
            <span className="opacity-30">•</span>
            <span><strong className="text-white">B</strong> Spion</span>
          </span>
        </div>

        {/* BOTTOM-RIGHT: Skewed 3-Tier Drift Nitro Bar + Redline SVG Tachometer & Gear */}
        <div className="ml-auto flex items-end gap-3">
          {/* 3-Tier Drift Nitro Bar + Surface Indicator */}
          <div className="-skew-x-6 flex flex-col gap-1.5 w-44 px-3.5 py-2.5 rounded-xl bg-slate-950/80 border border-white/20 border-r-4 border-r-amber-400 backdrop-blur-xl shadow-2xl">
            <div className="skew-x-6 flex items-center justify-between text-[10px] font-black uppercase tracking-wider">
              <span
                className="font-racing italic"
                style={{ color: hud.boostTimer > 0 ? '#fbbf24' : driftColor }}
              >
                {hud.boostTimer > 0 ? 'NITRO AKTIF!' : driftLabel}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[8px] font-black tracking-wider ${
                  weather === 'hujan'
                    ? 'bg-cyan-500/25 text-cyan-300 border border-cyan-400/40'
                    : 'bg-white/10 text-slate-300 border border-white/15'
                }`}
              >
                {weather === 'hujan' ? 'BASAH' : 'KERING'}
              </span>
            </div>

            {/* 3 Tier Cells */}
            <div className="grid grid-cols-3 gap-1">
              <div
                className={`h-2 rounded-sm transition-all ${
                  hud.driftLevel >= 1
                    ? 'bg-sky-400 shadow-[0_0_10px_#38bdf8]'
                    : 'bg-slate-800/90'
                }`}
              />
              <div
                className={`h-2 rounded-sm transition-all ${
                  hud.driftLevel >= 2
                    ? 'bg-orange-400 shadow-[0_0_10px_#f97316]'
                    : 'bg-slate-800/90'
                }`}
              />
              <div
                className={`h-2 rounded-sm transition-all ${
                  hud.driftLevel >= 3
                    ? 'bg-purple-400 shadow-[0_0_12px_#c084fc]'
                    : 'bg-slate-800/90'
                }`}
              />
            </div>

            {/* Continuous Charge Bar */}
            <div className="h-1.5 w-full rounded-sm bg-slate-800 overflow-hidden">
              <div
                className="h-full transition-all duration-75"
                style={{
                  width: `${Math.min(100, Math.round((hud.boostTimer > 0 ? 1 : hud.driftCharge) * 100))}%`,
                  backgroundColor: hud.boostTimer > 0 ? '#fbbf24' : driftColor,
                }}
              />
            </div>
          </div>

          {/* Sleek SVG Redline Tachometer + Digital Speedometer + Live Gear */}
          <div className="relative w-36 h-36 rounded-full bg-slate-950/85 border-2 border-white/20 ring-1 ring-inset ring-white/10 backdrop-blur-xl shadow-2xl flex flex-col items-center justify-center">
            <svg
              viewBox="0 0 124 124"
              className="absolute inset-0 w-full h-full rotate-[150deg]"
            >
              {/* Base Track Arc */}
              <circle
                cx="62"
                cy="62"
                r={arcRadius}
                fill="none"
                stroke="rgba(255,255,255,0.12)"
                strokeWidth="9"
                strokeLinecap="butt"
                strokeDasharray={`${arcMaxLen} ${arcCircumference}`}
              />
              {/* Redline Danger Zone (last ~22% of the 240° sweep) */}
              <circle
                cx="62"
                cy="62"
                r={arcRadius}
                fill="none"
                stroke="rgba(239, 68, 68, 0.45)"
                strokeWidth="9"
                strokeLinecap="butt"
                strokeDasharray={`${redlineLen} ${arcCircumference}`}
                strokeDashoffset={-(arcMaxLen - redlineLen)}
              />
              {/* Active Tachometer Sweep */}
              <circle
                cx="62"
                cy="62"
                r={arcRadius}
                fill="none"
                stroke={
                  hud.boostTimer > 0
                    ? '#fbbf24'
                    : activeSweepRatio > 0.8
                    ? '#ef4444'
                    : activeSweepRatio > 0.58
                    ? '#f97316'
                    : '#38bdf8'
                }
                strokeWidth="9"
                strokeLinecap="butt"
                strokeDasharray={`${arcMaxLen} ${arcCircumference}`}
                strokeDashoffset={arcDashOffset}
                className="transition-all duration-75"
              />
              {/* Subtle Segment Tick Mask */}
              <circle
                cx="62"
                cy="62"
                r={arcRadius}
                fill="none"
                stroke="#020617"
                strokeWidth="10"
                strokeDasharray="2 11.5"
                opacity="0.7"
              />
            </svg>

            <div className="relative z-10 flex flex-col items-center mt-2">
              <span className="font-mono-num text-3xl font-black text-white leading-none tracking-tight">
                {Math.round(hud.speedKmh)}
              </span>
              <span className="font-racing italic text-[9px] font-black uppercase tracking-widest text-slate-400 mt-0.5">
                KM/H
              </span>

              {/* Live Gear Indicator (G1-G6) */}
              <div
                className={`-skew-x-6 mt-1.5 px-2.5 py-0.5 rounded border text-[11px] font-black tracking-wider transition-all duration-150 ${
                  gearFlash
                    ? 'scale-125 bg-gradient-to-r from-amber-300 via-white to-amber-300 border-white text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.95)]'
                    : hud.boostTimer > 0
                    ? 'scale-100 bg-amber-400 border-white text-slate-950'
                    : activeSweepRatio > 0.82
                    ? 'scale-100 bg-red-600 border-red-300 text-white'
                    : 'scale-100 bg-slate-900 border-white/20 text-amber-300'
                }`}
              >
                <span className="inline-block skew-x-6 font-mono-num">{gearLabel}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* PAUSE MODAL */}
      {phase === 'paused' && (
        <div className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900/95 border border-amber-400/35 p-6 shadow-2xl">
            <div className="text-center mb-4">
              <span className="-skew-x-6 inline-block px-3 py-0.5 rounded bg-amber-400/15 border border-amber-400/30 text-amber-300 text-[11px] font-black uppercase tracking-widest mb-2">
                <span className="inline-block skew-x-6">Balapan Dijeda</span>
              </span>
              <h2 className="font-racing italic text-2xl font-black text-white tracking-tight">
                ISTIRAHAT SEJENAK
              </h2>
            </div>

            {/* Live Audio Mixer Controls */}
            <div className="mb-4 rounded-xl bg-slate-950/75 border border-white/10 p-3.5 flex flex-col gap-2.5">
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
                onClick={() => {
                  audioEngine.playUiClick();
                  togglePause();
                }}
                className="-skew-x-6 flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 font-black text-sm shadow-lg hover:brightness-110 transition"
              >
                <Play className="w-4 h-4 fill-slate-950 skew-x-6" />
                <span className="skew-x-6">Lanjutkan Balapan</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  startRace();
                }}
                className="-skew-x-6 flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-bold text-sm transition"
              >
                <RotateCcw className="w-4 h-4 text-amber-400 skew-x-6" />
                <span className="skew-x-6">Ulangi Balapan</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  cycleCameraMode();
                }}
                className="-skew-x-6 flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-bold text-sm transition"
              >
                <Camera className="w-4 h-4 text-sky-400 skew-x-6" />
                <span className="skew-x-6">Ganti Kamera ({CAMERA_BADGE_LABELS[cameraMode]})</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  audioEngine.playUiClick();
                  returnToMenu();
                }}
                className="-skew-x-6 flex items-center justify-center gap-2 w-full py-3 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 font-bold text-sm transition"
              >
                <Home className="w-4 h-4 skew-x-6" />
                <span className="skew-x-6">Menu Utama</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
