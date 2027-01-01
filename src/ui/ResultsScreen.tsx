import React, { useMemo } from 'react';
import { Award, Clock, Flag, Home, Medal, RotateCcw, Trophy } from 'lucide-react';
import { TRACKS, VEHICLES } from '../types/game';
import { useGameStore } from '../store/gameStore';

function formatRaceTime(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--.-';
  const safe = Math.max(0, ms);
  const totalTenths = Math.floor(safe / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function ResultsScreen() {
  const racers = useGameStore((s) => s.racers);
  const hud = useGameStore((s) => s.hud);
  const selectedTrack = useGameStore((s) => s.selectedTrack);
  const selectedVehicle = useGameStore((s) => s.selectedVehicle);
  const startRace = useGameStore((s) => s.startRace);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  const standings = useMemo(() => {
    return Object.values(racers).sort((a, b) => a.position - b.position);
  }, [racers]);

  const playerRacer = standings.find((r) => r.isPlayer);
  const playerPos = playerRacer?.position ?? hud.position;
  const track = TRACKS[selectedTrack];
  const vehicle = VEHICLES[selectedVehicle];

  const bannerConfig =
    playerPos === 1
      ? {
          title: 'JUARA 1! RAJA JALANAN NUSANTARA',
          subtitle: 'Kemenangan telak di sirkuit kebanggaan Indonesia!',
          gradient: 'from-amber-300 via-yellow-400 to-amber-500',
          border: 'border-amber-400/50',
          Icon: Trophy,
        }
      : playerPos === 2
      ? {
          title: 'JUARA 2! PODIUM PERAK',
          subtitle: 'Hampir saja! Sedikit lagi jadi yang tercepat.',
          gradient: 'from-slate-200 via-slate-300 to-slate-400',
          border: 'border-slate-300/50',
          Icon: Medal,
        }
      : playerPos === 3
      ? {
          title: 'JUARA 3! PODIUM PERUNGGU',
          subtitle: 'Tembus 3 besar dengan aksi drift memukau!',
          gradient: 'from-orange-300 via-amber-500 to-orange-600',
          border: 'border-orange-400/50',
          Icon: Award,
        }
      : {
          title: `FINISH! POSISI KE-${playerPos}`,
          subtitle: 'Tetap semangat! Coba lagi dan manfaatkan Kotak Misteri.',
          gradient: 'from-red-400 via-rose-400 to-amber-400',
          border: 'border-rose-400/40',
          Icon: Flag,
        };

  const BannerIcon = bannerConfig.Icon;

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4 overflow-y-auto">
      <div
        className={`w-full max-w-2xl rounded-3xl bg-slate-900/95 border ${bannerConfig.border} shadow-2xl overflow-hidden`}
      >
        {/* Podium Celebration Header */}
        <div className="relative px-6 py-5 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 border-b border-white/10 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-white/10 border border-white/15 mb-2.5 shadow-lg">
            <BannerIcon className="w-8 h-8 text-amber-300" />
          </div>
          <h1
            className={`text-2xl sm:text-3xl font-black tracking-tight bg-gradient-to-r ${bannerConfig.gradient} bg-clip-text text-transparent`}
          >
            {bannerConfig.title}
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 mt-1">{bannerConfig.subtitle}</p>

          {/* Player Highlights */}
          <div className="mt-4 grid grid-cols-3 gap-2.5 max-w-lg mx-auto">
            <div className="rounded-xl bg-slate-950/80 border border-white/10 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center justify-center gap-1">
                <Clock className="w-3 h-3 text-amber-400" /> Total Waktu
              </div>
              <div className="text-base font-black text-white tabular-nums mt-0.5">
                {formatRaceTime(playerRacer?.finishTime ?? hud.raceTimeMs)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/80 border border-white/10 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Lap Terbaik
              </div>
              <div className="text-base font-black text-emerald-300 tabular-nums mt-0.5">
                {formatRaceTime(hud.bestLapMs)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-950/80 border border-white/10 px-3 py-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Sirkuit
              </div>
              <div className="text-xs font-extrabold text-amber-200 truncate mt-1">
                {track.name}
              </div>
            </div>
          </div>
        </div>

        {/* Full 6-Racer Standings Table */}
        <div className="px-6 py-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-extrabold uppercase tracking-widest text-slate-400">
              Klasemen Akhir • {vehicle.name}
            </span>
            <span className="text-[11px] font-semibold text-slate-400">6 Pembalap</span>
          </div>

          <div className="flex flex-col gap-1.5">
            {standings.map((r) => {
              const vSpec = VEHICLES[r.vehicleId];
              const medalBadge =
                r.position === 1
                  ? 'bg-amber-400 text-slate-950'
                  : r.position === 2
                  ? 'bg-slate-300 text-slate-950'
                  : r.position === 3
                  ? 'bg-orange-500 text-white'
                  : 'bg-slate-800 text-slate-300';

              return (
                <div
                  key={r.id}
                  className={`flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border transition ${
                    r.isPlayer
                      ? 'bg-amber-500/15 border-amber-400/60 shadow-md'
                      : 'bg-slate-950/60 border-white/5'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${medalBadge}`}
                    >
                      #{r.position}
                    </span>
                    <span
                      className="w-3 h-3 rounded-full border border-white/30 shrink-0"
                      style={{ backgroundColor: vSpec?.primaryColor ?? '#fff' }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-white truncate">
                          {r.name}
                        </span>
                        {r.isPlayer && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[9px] font-black uppercase">
                            KAMU
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {vSpec?.name ?? r.vehicleId}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="text-sm font-extrabold text-slate-100 tabular-nums">
                      {r.finished && r.finishTime !== null
                        ? formatRaceTime(r.finishTime)
                        : r.isPlayer
                        ? formatRaceTime(hud.raceTimeMs)
                        : 'Masih Melaju'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="px-6 py-4 bg-slate-950/60 border-t border-white/10 flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={startRace}
            className="flex-1 flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-gradient-to-r from-red-600 via-amber-500 to-red-600 text-white font-black text-sm shadow-lg shadow-red-600/25 hover:brightness-110 transition"
          >
            <RotateCcw className="w-4 h-4" />
            Balap Lagi
          </button>
          <button
            type="button"
            onClick={returnToMenu}
            className="flex-1 flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white font-extrabold text-sm transition"
          >
            <Home className="w-4 h-4 text-amber-300" />
            Menu Utama
          </button>
        </div>
      </div>
    </div>
  );
}
