import { create } from 'zustand';
import {
  ActiveProjectile,
  CameraMode,
  DroppedHazard,
  GamePhase,
  PowerUpType,
  QualityPreset,
  RacerTelemetry,
  ShockwaveEffect,
  TRACKS,
  TrackId,
  VEHICLE_LIST,
  VehicleId,
  WeatherMode,
} from '../types/game';

export interface PlayerHudState {
  speedKmh: number;
  maxSpeedKmh: number;
  rpmRatio: number;         // 0..1
  gear: number;             // 1..6 live transmission gear
  steerInput: number;       // -1..1
  isDrifting: boolean;
  driftLevel: 0 | 1 | 2 | 3; // 0 none, 1 blue, 2 orange, 3 purple
  driftCharge: number;      // 0..1
  boostTimer: number;
  wrongWay: boolean;
  offRoad: boolean;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  raceTimeMs: number;
  bestLapMs: number | null;
  currentLapStartMs: number;
  heldItem: PowerUpType | null;
  itemRouletteActive: boolean;
  stunTimer: number;
  invincibleTimer: number;
  fppRoll: number;
  fppPitch: number;
}

interface GameState {
  phase: GamePhase;
  selectedVehicle: VehicleId;
  selectedTrack: TrackId;
  cameraMode: CameraMode;
  weather: WeatherMode;
  quality: QualityPreset;
  muted: boolean;
  countdownValue: number; // 3, 2, 1, 0 ("GAS!")
  raceId: number;

  // Live player HUD data (updated at ~20-30Hz or on change to avoid React overhead)
  hud: PlayerHudState;

  // Racers telemetry for minimap, positions, & AI/Player interactions
  racers: Record<string, RacerTelemetry>;

  // World interactive items
  hazards: DroppedHazard[];
  projectiles: ActiveProjectile[];
  shockwaves: ShockwaveEffect[];
  notification: { text: string; color: string; id: number } | null;

  // Actions
  setSelectedVehicle: (v: VehicleId) => void;
  setSelectedTrack: (t: TrackId) => void;
  setCameraMode: (c: CameraMode) => void;
  cycleCameraMode: () => void;
  setWeather: (w: WeatherMode) => void;
  cycleWeather: () => void;
  setQuality: (q: QualityPreset) => void;
  toggleMute: () => void;

  startRace: () => void;
  setPhase: (p: GamePhase) => void;
  setCountdownValue: (n: number) => void;
  returnToMenu: () => void;
  togglePause: () => void;

  updateHud: (partial: Partial<PlayerHudState>) => void;
  upsertRacer: (racer: RacerTelemetry) => void;
  recomputePositions: () => void;

  setHeldItem: (item: PowerUpType | null) => void;
  setItemRoulette: (active: boolean) => void;
  addHazard: (h: DroppedHazard) => void;
  removeHazard: (id: string) => void;
  addProjectile: (p: ActiveProjectile) => void;
  updateProjectiles: (list: ActiveProjectile[]) => void;
  addShockwave: (s: ShockwaveEffect) => void;
  cleanupShockwaves: (now: number) => void;
  showNotification: (text: string, color?: string) => void;
}

const initialHud = (trackId: TrackId): PlayerHudState => ({
  speedKmh: 0,
  maxSpeedKmh: 160,
  rpmRatio: 0,
  gear: 1,
  steerInput: 0,
  isDrifting: false,
  driftLevel: 0,
  driftCharge: 0,
  boostTimer: 0,
  wrongWay: false,
  offRoad: false,
  lap: 1,
  totalLaps: TRACKS[trackId].laps,
  position: 1,
  totalRacers: 6,
  raceTimeMs: 0,
  bestLapMs: null,
  currentLapStartMs: 0,
  heldItem: null,
  itemRouletteActive: false,
  stunTimer: 0,
  invincibleTimer: 0,
  fppRoll: 0,
  fppPitch: 0,
});

const AI_NAMES = [
  'Bang Jago',
  'Mbak Sari',
  'Kang Asep',
  'Mas Budi',
  'Bli Made',
  'Cak Anton',
];

function buildInitialRacers(playerVehicle: VehicleId): Record<string, RacerTelemetry> {
  const others = VEHICLE_LIST.filter((v) => v.id !== playerVehicle);
  const racers: Record<string, RacerTelemetry> = {};

  racers['player'] = {
    id: 'player',
    name: 'Kamu',
    vehicleId: playerVehicle,
    isPlayer: true,
    x: 0,
    y: 0,
    z: 0,
    rotationY: 0,
    speed: 0,
    lap: 1,
    trackProgress: 0,
    totalProgress: 0,
    position: 6,
    finished: false,
    finishTime: null,
    stunTimer: 0,
    invincibleTimer: 0,
  };

  others.forEach((v, idx) => {
    const id = `ai_${idx + 1}`;
    racers[id] = {
      id,
      name: AI_NAMES[idx % AI_NAMES.length],
      vehicleId: v.id,
      isPlayer: false,
      x: 0,
      y: 0,
      z: 0,
      rotationY: 0,
      speed: 0,
      lap: 1,
      trackProgress: 0,
      totalProgress: 0,
      position: idx + 1,
      finished: false,
      finishTime: null,
      stunTimer: 0,
      invincibleTimer: 0,
    };
  });

  return racers;
}

/**
 * Shared mutable ref-like map for 60fps physics reads without triggering React re-renders.
 * PlayerKart, AIRacers, CameraRig, and ItemsSystem can read/write here at 60fps.
 */
export const liveRaceData = {
  racers: {} as Record<string, RacerTelemetry>,
  playerPos: { x: 0, y: 0, z: 0 },
  playerRotY: 0,
  playerSpeed: 0,
  playerSteer: 0,
  playerDriftLevel: 0 as 0 | 1 | 2 | 3,
  playerBoost: 0,
  playerRoll: 0,
  playerPitch: 0,
  playerHopY: 0,
  playerBankAngle: 0,
  playerSlipIntensity: 0,
  playerAirborne: false,
  playerBraking: false,
  lookBack: false,
  resetRequested: false,
  useItemRequested: false,
  pendingBoost: 0,
  pendingStun: 0,
  pendingInvincible: 0,
  pendingJump: 0,
  pendingBump: 0,
  inMud: false,
  collisionShake: 0,
  lastCollisionPos: null as { x: number; y: number; z: number; time: number } | null,
  syncCamera: null as ((camera: unknown, elapsedTime: number, dt: number) => void) | null,
  cameraSyncedFrame: -1,
  aiStuns: {} as Record<string, number>,
  aiImpulses: {} as Record<string, { lat: number; speedDelta: number }>,
};

export const useGameStore = create<GameState>((set, get) => ({
  phase: 'menu',
  selectedVehicle: 'bajaj',
  selectedTrack: 'gapura_kota',
  cameraMode: 'tpp',
  weather: 'senja',
  quality: 'high',
  muted: false,
  countdownValue: 3,
  raceId: 0,

  hud: initialHud('gapura_kota'),
  racers: buildInitialRacers('bajaj'),
  hazards: [],
  projectiles: [],
  shockwaves: [],
  notification: null,

  setSelectedVehicle: (selectedVehicle) => set({ selectedVehicle }),
  setSelectedTrack: (selectedTrack) => {
    const defaultWeather: Record<TrackId, WeatherMode> = {
      gapura_kota: 'senja',
      pantai_dewata: 'cerah',
      puncak_teh: 'hujan',
    };
    set({ selectedTrack, weather: defaultWeather[selectedTrack] });
  },
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setWeather: (weather) => set({ weather }),
  cycleWeather: () => {
    const order: WeatherMode[] = ['cerah', 'senja', 'hujan'];
    const cur = get().weather;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    set({ weather: next });
    const labels: Record<WeatherMode, string> = {
      cerah: 'Cuaca: Cerah Tropis (Jalan Kering)',
      senja: 'Cuaca: Senja Emas (Golden Hour)',
      hujan: 'Cuaca: Hujan Deras (Jalan Basah & Refleksi)',
    };
    get().showNotification(labels[next], next === 'hujan' ? '#38bdf8' : '#fbbf24');
  },
  cycleCameraMode: () => {
    const order: CameraMode[] = ['tpp', 'fpp', 'hood'];
    const cur = get().cameraMode;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    set({ cameraMode: next });
    const labels: Record<CameraMode, string> = {
      tpp: 'Kamera TPP (Chase)',
      fpp: 'Kamera FPP (Kokpit)',
      hood: 'Kamera Kap Mesin',
    };
    get().showNotification(labels[next], '#38bdf8');
  },
  setQuality: (quality) => set({ quality }),
  toggleMute: () => set((s) => ({ muted: !s.muted })),

  startRace: () => {
    const { selectedVehicle, selectedTrack, raceId } = get();
    const racers = buildInitialRacers(selectedVehicle);
    liveRaceData.racers = structuredClone(racers);
    liveRaceData.pendingBoost = 0;
    liveRaceData.pendingStun = 0;
    liveRaceData.pendingInvincible = 0;
    liveRaceData.collisionShake = 0;
    liveRaceData.lastCollisionPos = null;
    liveRaceData.aiStuns = {};
    liveRaceData.aiImpulses = {};
    liveRaceData.resetRequested = false;
    liveRaceData.useItemRequested = false;

    set({
      phase: 'loading',
      countdownValue: 3,
      raceId: raceId + 1,
      hud: initialHud(selectedTrack),
      racers,
      hazards: [],
      projectiles: [],
      shockwaves: [],
      notification: null,
    });
  },

  setPhase: (phase) => set({ phase }),
  setCountdownValue: (countdownValue) => set({ countdownValue }),

  returnToMenu: () =>
    set({
      phase: 'menu',
      hazards: [],
      projectiles: [],
      shockwaves: [],
      notification: null,
    }),

  togglePause: () => {
    const { phase } = get();
    if (phase === 'racing') set({ phase: 'paused' });
    else if (phase === 'paused') set({ phase: 'racing' });
  },

  updateHud: (partial) =>
    set((s) => ({
      hud: { ...s.hud, ...partial },
    })),

  upsertRacer: (racer) => {
    liveRaceData.racers[racer.id] = racer;
    set((s) => ({
      racers: { ...s.racers, [racer.id]: racer },
    }));
  },

  recomputePositions: () => {
    const all = Object.values(liveRaceData.racers);
    if (all.length === 0) return;

    all.sort((a, b) => {
      if (a.finished && b.finished) {
        return (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity);
      }
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.totalProgress - a.totalProgress;
    });

    const updated: Record<string, RacerTelemetry> = {};
    let playerPos = 1;
    all.forEach((r, idx) => {
      const copy = { ...r, position: idx + 1 };
      liveRaceData.racers[r.id] = copy;
      updated[r.id] = copy;
      if (r.isPlayer) playerPos = idx + 1;
    });

    set((s) => ({
      racers: updated,
      hud: s.hud.position === playerPos ? s.hud : { ...s.hud, position: playerPos },
    }));
  },

  setHeldItem: (heldItem) =>
    set((s) => ({
      hud: { ...s.hud, heldItem, itemRouletteActive: false },
    })),

  setItemRoulette: (itemRouletteActive) =>
    set((s) => ({
      hud: { ...s.hud, itemRouletteActive },
    })),

  addHazard: (h) => set((s) => ({ hazards: [...s.hazards.slice(-14), h] })),
  removeHazard: (id) =>
    set((s) => ({ hazards: s.hazards.filter((h) => h.id !== id) })),

  addProjectile: (p) =>
    set((s) => ({ projectiles: [...s.projectiles.slice(-8), p] })),
  updateProjectiles: (projectiles) => set({ projectiles }),

  addShockwave: (sw) =>
    set((s) => ({ shockwaves: [...s.shockwaves.slice(-4), sw] })),
  cleanupShockwaves: (now) =>
    set((s) => ({
      shockwaves: s.shockwaves.filter((sw) => now - sw.createdAt < 900),
    })),

  showNotification: (text, color = '#fbbf24') =>
    set({ notification: { text, color, id: Date.now() + Math.random() } }),
}));
