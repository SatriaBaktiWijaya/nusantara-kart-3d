export type VehicleId =
  | 'bajaj'
  | 'rxking'
  | 'angkot'
  | 'kijang'
  | 'vespa'
  | 'truk_oleng';

export type TrackId = 'gapura_kota' | 'pantai_dewata' | 'puncak_teh';

export type CameraMode = 'tpp' | 'fpp' | 'hood';

export type WeatherMode = 'cerah' | 'senja' | 'hujan';

export type QualityPreset = 'high' | 'medium';

export type GamePhase = 'menu' | 'loading' | 'countdown' | 'racing' | 'paused' | 'finished';

export type PowerUpType =
  | 'kopi_tubruk'      // Instant speed turbo boost
  | 'pisang_goreng'    // Drop banana peel / oil hazard behind
  | 'klakson_telolet'  // Radial shockwave blasting nearby racers
  | 'petasan_banting'  // Forward/homing firecracker projectile
  | 'jamu_super';      // Temporary invincibility + speed aura

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  tagline: string;
  category: 'Mobil' | 'Motor' | 'Roda 3' | 'Truk';
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  /** Visual 1-10 stats for UI */
  stats: {
    speed: number;
    acceleration: number;
    handling: number;
    drift: number;
    weight: number;
  };
  /** Physics tuning multipliers */
  physics: {
    maxSpeed: number;        // units/sec (~38-46)
    acceleration: number;    // units/sec^2
    handling: number;        // rad/sec turn rate
    driftGrip: number;       // drift tightness
    weight: number;          // bump resistance
    cockpitHeight: number;   // FPP eye height
    cockpitForward: number;  // FPP z offset
  };
}

export interface TrackSpec {
  id: TrackId;
  name: string;
  region: string;
  description: string;
  difficulty: 'Mudah' | 'Menengah' | 'Menantang';
  laps: number;
  roadWidth: number;
  accentColor: string;
  skyPreset: 'golden_city' | 'tropical_bali' | 'misty_puncak';
}

export interface PowerUpInfo {
  id: PowerUpType;
  name: string;
  shortDesc: string;
  color: string;
  icon: string;
}

export interface RacerTelemetry {
  id: string;
  name: string;
  vehicleId: VehicleId;
  isPlayer: boolean;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  speed: number;
  lap: number;
  trackProgress: number; // 0..1 along spline
  totalProgress: number; // lap + trackProgress
  position: number;      // 1..6
  finished: boolean;
  finishTime: number | null;
  stunTimer: number;
  invincibleTimer: number;
}

export interface DroppedHazard {
  id: string;
  type: 'pisang_goreng';
  x: number;
  y: number;
  z: number;
  ownerId: string;
  createdAt: number;
}

export interface ActiveProjectile {
  id: string;
  type: 'petasan_banting';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  ownerId: string;
  life: number;
}

export interface ShockwaveEffect {
  id: string;
  x: number;
  y: number;
  z: number;
  createdAt: number;
}

export const VEHICLES: Record<VehicleId, VehicleSpec> = {
  bajaj: {
    id: 'bajaj',
    name: 'Bajaj Oranye',
    tagline: 'Raja Gang Jakarta — lincah & belok super tajam',
    category: 'Roda 3',
    primaryColor: '#f97316',
    secondaryColor: '#1e293b',
    accentColor: '#fbbf24',
    stats: { speed: 7, acceleration: 9, handling: 10, drift: 9, weight: 5 },
    physics: {
      maxSpeed: 41,
      acceleration: 30,
      handling: 2.55,
      driftGrip: 1.15,
      weight: 0.85,
      cockpitHeight: 1.38,
      cockpitForward: 0.35,
    },
  },
  rxking: {
    id: 'rxking',
    name: 'RX-King Raja Jalanan',
    tagline: '2-Tak legendaris — akselerasi buas & top speed tinggi',
    category: 'Motor',
    primaryColor: '#dc2626',
    secondaryColor: '#111827',
    accentColor: '#e2e8f0',
    stats: { speed: 10, acceleration: 10, handling: 8, drift: 8, weight: 4 },
    physics: {
      maxSpeed: 45,
      acceleration: 34,
      handling: 2.35,
      driftGrip: 1.05,
      weight: 0.72,
      cockpitHeight: 1.25,
      cockpitForward: 0.25,
    },
  },
  angkot: {
    id: 'angkot',
    name: 'Angkot Ngebut',
    tagline: 'Mikrolet biru legendaris — stabil di tikungan & ngetem kilat',
    category: 'Mobil',
    primaryColor: '#0284c7',
    secondaryColor: '#facc15',
    accentColor: '#ffffff',
    stats: { speed: 8, acceleration: 7, handling: 7, drift: 7, weight: 8 },
    physics: {
      maxSpeed: 42.5,
      acceleration: 26,
      handling: 2.15,
      driftGrip: 1.0,
      weight: 1.15,
      cockpitHeight: 1.55,
      cockpitForward: 0.65,
    },
  },
  kijang: {
    id: 'kijang',
    name: 'Kijang Kotak 90an',
    tagline: 'Mobil keluarga sejuta umat — seimbang di segala medan',
    category: 'Mobil',
    primaryColor: '#991b1b',
    secondaryColor: '#cbd5e1',
    accentColor: '#f8fafc',
    stats: { speed: 8, acceleration: 8, handling: 8, drift: 8, weight: 8 },
    physics: {
      maxSpeed: 43,
      acceleration: 28,
      handling: 2.25,
      driftGrip: 1.08,
      weight: 1.1,
      cockpitHeight: 1.48,
      cockpitForward: 0.45,
    },
  },
  vespa: {
    id: 'vespa',
    name: 'Vespa Klasik PX',
    tagline: 'Skuter retro anak senja — rajanya drift & mini-turbo',
    category: 'Motor',
    primaryColor: '#10b981',
    secondaryColor: '#fef3c7',
    accentColor: '#d97706',
    stats: { speed: 7, acceleration: 9, handling: 9, drift: 10, weight: 4 },
    physics: {
      maxSpeed: 40.5,
      acceleration: 31,
      handling: 2.5,
      driftGrip: 1.25,
      weight: 0.75,
      cockpitHeight: 1.22,
      cockpitForward: 0.2,
    },
  },
  truk_oleng: {
    id: 'truk_oleng',
    name: 'Truk Oleng Canter',
    tagline: 'Penguasa Pantura — bobot raksasa & telolet menggelegar',
    category: 'Truk',
    primaryColor: '#eab308',
    secondaryColor: '#16a34a',
    accentColor: '#ef4444',
    stats: { speed: 9, acceleration: 6, handling: 6, drift: 7, weight: 10 },
    physics: {
      maxSpeed: 44,
      acceleration: 24,
      handling: 1.95,
      driftGrip: 0.95,
      weight: 1.45,
      cockpitHeight: 1.95,
      cockpitForward: 0.85,
    },
  },
};

export const VEHICLE_LIST: VehicleSpec[] = Object.values(VEHICLES);

export const TRACKS: Record<TrackId, TrackSpec> = {
  gapura_kota: {
    id: 'gapura_kota',
    name: 'Sirkuit Gapura Nusantara',
    region: 'Kota & Kampung',
    description: 'Jalanan kota meriah dengan gapura 17 Agustus, warung pecel lele, dan jembatan layang.',
    difficulty: 'Mudah',
    laps: 3,
    roadWidth: 16,
    accentColor: '#ef4444',
    skyPreset: 'golden_city',
  },
  pantai_dewata: {
    id: 'pantai_dewata',
    name: 'Pantai Dewata Bali',
    region: 'Pesisir Tropis',
    description: 'Sirkuit pinggir laut biru, candi bentar megah, deretan kelapa, dan tikungan pasir cepat.',
    difficulty: 'Menengah',
    laps: 3,
    roadWidth: 15.5,
    accentColor: '#0ea5e9',
    skyPreset: 'tropical_bali',
  },
  puncak_teh: {
    id: 'puncak_teh',
    name: 'Puncak Kebun Teh',
    region: 'Pegunungan Sejuk',
    description: 'Lintasan berkelok menanjak di tengah hamparan kebun teh hijau berkabut tipis.',
    difficulty: 'Menantang',
    laps: 3,
    roadWidth: 14.5,
    accentColor: '#22c55e',
    skyPreset: 'misty_puncak',
  },
};

export const TRACK_LIST: TrackSpec[] = Object.values(TRACKS);

export const POWER_UPS: Record<PowerUpType, PowerUpInfo> = {
  kopi_tubruk: {
    id: 'kopi_tubruk',
    name: 'Kopi Tubruk Turbo',
    shortDesc: 'Semburan nitro instan!',
    color: '#92400e',
    icon: '☕',
  },
  pisang_goreng: {
    id: 'pisang_goreng',
    name: 'Kulit Pisang Goreng',
    shortDesc: 'Jebakan licin di belakangmu',
    color: '#eab308',
    icon: '🍌',
  },
  klakson_telolet: {
    id: 'klakson_telolet',
    name: 'Klakson Telolet Basuri',
    shortDesc: 'Gelombang kejut dorong lawan!',
    color: '#06b6d4',
    icon: '📯',
  },
  petasan_banting: {
    id: 'petasan_banting',
    name: 'Petasan Banting',
    shortDesc: 'Tembak lawan di depan!',
    color: '#ef4444',
    icon: '🧨',
  },
  jamu_super: {
    id: 'jamu_super',
    name: 'Jamu Kuat Super',
    shortDesc: 'Kebal & ngebut 6 detik!',
    color: '#a855f7',
    icon: '🧪',
  },
};
