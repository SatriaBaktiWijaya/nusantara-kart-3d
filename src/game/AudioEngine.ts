import { VehicleId, WeatherMode } from '../types/game';

interface EngineVoiceProfile {
  baseFreq: number;
  maxFreq: number;
  oscType: OscillatorType;
  subType: OscillatorType;
  subRatio: number;
  filterBase: number;
  filterMax: number;
  gainScale: number;
  drive: number;
}

const ENGINE_PROFILES: Record<VehicleId, EngineVoiceProfile> = {
  rxking: {
    baseFreq: 112,
    maxFreq: 355,
    oscType: 'sawtooth',
    subType: 'square',
    subRatio: 2.0,
    filterBase: 520,
    filterMax: 2150,
    gainScale: 0.078,
    drive: 1.55,
  },
  vespa: {
    baseFreq: 94,
    maxFreq: 295,
    oscType: 'sawtooth',
    subType: 'triangle',
    subRatio: 1.5,
    filterBase: 450,
    filterMax: 1750,
    gainScale: 0.072,
    drive: 1.2,
  },
  bajaj: {
    baseFreq: 74,
    maxFreq: 228,
    oscType: 'sawtooth',
    subType: 'square',
    subRatio: 0.5,
    filterBase: 360,
    filterMax: 1380,
    gainScale: 0.084,
    drive: 1.28,
  },
  kijang: {
    baseFreq: 62,
    maxFreq: 194,
    oscType: 'sawtooth',
    subType: 'triangle',
    subRatio: 0.5,
    filterBase: 310,
    filterMax: 1180,
    gainScale: 0.078,
    drive: 0.98,
  },
  angkot: {
    baseFreq: 52,
    maxFreq: 164,
    oscType: 'sawtooth',
    subType: 'sine',
    subRatio: 0.5,
    filterBase: 270,
    filterMax: 1020,
    gainScale: 0.084,
    drive: 1.05,
  },
  truk_oleng: {
    baseFreq: 42,
    maxFreq: 130,
    oscType: 'sawtooth',
    subType: 'sine',
    subRatio: 0.5,
    filterBase: 220,
    filterMax: 840,
    gainScale: 0.096,
    drive: 1.45,
  },
};

// Indonesian Pelog-inspired upbeat pentatonic 64-step A/B progression
// Section A (0..31): Catchy Nusantara main motif
// Section B (32..63): Lifted energetic chorus / bridge resolving back to A
const GAMELAN_MELODY: Array<number | null> = [
  // Section A (32 steps)
  523.25, null, 659.25, 587.33, 783.99, null, 659.25, null,
  880.0, null, 783.99, 659.25, 587.33, 659.25, 523.25, null,
  587.33, null, 659.25, 783.99, 1046.5, null, 880.0, 783.99,
  659.25, 783.99, 880.0, null, 783.99, 659.25, 587.33, null,
  // Section B (32 steps)
  698.46, null, 880.0, 783.99, 1046.5, null, 880.0, 698.46,
  783.99, null, 1046.5, 1174.66, 1046.5, 880.0, 783.99, null,
  880.0, null, 1046.5, 880.0, 1174.66, null, 1318.51, 1174.66,
  1046.5, 880.0, 783.99, 659.25, 783.99, null, 587.33, null,
];

const GAMELAN_BASS: Array<number | null> = [
  // Section A (32 steps)
  130.81, null, null, 130.81, 196.0, null, 164.81, null,
  174.61, null, null, 174.61, 196.0, null, 130.81, null,
  146.83, null, null, 146.83, 196.0, null, 164.81, null,
  130.81, null, 196.0, null, 164.81, null, 196.0, null,
  // Section B (32 steps)
  174.61, null, null, 174.61, 130.81, null, 174.61, null,
  196.0, null, null, 196.0, 220.0, null, 196.0, null,
  174.61, null, 220.0, null, 196.0, null, 164.81, null,
  146.83, null, 196.0, null, 196.0, null, 146.83, null,
];

// Soft marimba / bonang resonant counter-harmony layer (64 steps)
const GAMELAN_MARIMBA: Array<number | null> = [
  // Section A
  329.63, null, null, null, 392.0, null, 329.63, null,
  349.23, null, null, null, 392.0, null, 261.63, null,
  293.66, null, null, 392.0, 523.25, null, null, 392.0,
  329.63, null, 440.0, null, 392.0, null, 293.66, null,
  // Section B
  349.23, null, 440.0, null, 523.25, null, 440.0, null,
  392.0, null, 523.25, null, 440.0, null, 392.0, null,
  440.0, null, 523.25, null, 587.33, null, 659.25, null,
  523.25, null, 392.0, null, 392.0, null, 293.66, null,
];

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;

  // Continuous engine & tire/boost nodes
  private engineMainOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineDriveGain: GainNode | null = null;
  private engineShaper: WaveShaperNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineWarmFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;

  private driftNoiseGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;

  private boostNoiseGain: GainNode | null = null;
  private boostFilter: BiquadFilterNode | null = null;

  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private currentVehicle: VehicleId | null = null;
  private currentWeather: WeatherMode = 'senja';
  private muted = false;
  private masterVolume = 0.38;
  private bgmVolume = 0.14;
  private engineStarted = false;

  // BGM sequencer state
  private bgmTimer: number | null = null;
  private bgmStep = 0;
  private bgmFinalLap = false;
  private readonly baseBgmStepMs = 115;

  public init(): void {
    if (typeof window === 'undefined') return;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;

        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.85;
        this.sfxGain.connect(this.masterGain);

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.bgmVolume;
        this.bgmGain.connect(this.masterGain);

        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
        this.setupContinuousNodes();
      }

      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // Ignore browser autoplay restrictions until next user gesture
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private createSoftClipCurve(amount = 2.4): Float32Array<ArrayBuffer> {
    const samples = 1024;
    const curve = new Float32Array(new ArrayBuffer(samples * 4));
    const norm = Math.tanh(amount);
    for (let i = 0; i < samples; i++) {
      const x = (i * 2) / (samples - 1) - 1;
      curve[i] = Math.tanh(x * amount) / norm;
    }
    return curve;
  }

  private setupContinuousNodes(): void {
    if (!this.ctx || !this.sfxGain || !this.noiseBuffer || this.engineStarted) {
      return;
    }

    const now = this.ctx.currentTime;

    // Engine main + sub oscillators -> soft-clip overdrive -> dynamic filter -> warm lowpass -> gain
    const mainOsc = this.ctx.createOscillator();
    const subOsc = this.ctx.createOscillator();
    const driveGain = this.ctx.createGain();
    const shaper = this.ctx.createWaveShaper();
    const filter = this.ctx.createBiquadFilter();
    const warmFilter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    mainOsc.type = 'sawtooth';
    subOsc.type = 'triangle';
    mainOsc.frequency.setValueAtTime(75, now);
    subOsc.frequency.setValueAtTime(37.5, now);

    driveGain.gain.setValueAtTime(1.0, now);
    shaper.curve = this.createSoftClipCurve(2.0);
    shaper.oversample = '2x';

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.Q.setValueAtTime(1.5, now);

    warmFilter.type = 'lowpass';
    warmFilter.frequency.setValueAtTime(1650, now);
    warmFilter.Q.setValueAtTime(0.7, now);

    gain.gain.setValueAtTime(0.0001, now);

    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.48;

    mainOsc.connect(driveGain);
    subOsc.connect(subGain);
    subGain.connect(driveGain);
    driveGain.connect(shaper);
    shaper.connect(filter);
    filter.connect(warmFilter);
    warmFilter.connect(gain);
    gain.connect(this.sfxGain);

    mainOsc.start(now);
    subOsc.start(now);

    this.engineMainOsc = mainOsc;
    this.engineSubOsc = subOsc;
    this.engineDriveGain = driveGain;
    this.engineShaper = shaper;
    this.engineFilter = filter;
    this.engineWarmFilter = warmFilter;
    this.engineGain = gain;

    // Drift tire screech noise
    const driftSource = this.ctx.createBufferSource();
    driftSource.buffer = this.noiseBuffer;
    driftSource.loop = true;

    const driftFilter = this.ctx.createBiquadFilter();
    driftFilter.type = 'bandpass';
    driftFilter.frequency.setValueAtTime(1850, now);
    driftFilter.Q.setValueAtTime(6.5, now);

    const driftGain = this.ctx.createGain();
    driftGain.gain.setValueAtTime(0.0001, now);

    driftSource.connect(driftFilter);
    driftFilter.connect(driftGain);
    driftGain.connect(this.sfxGain);
    driftSource.start(now);

    this.driftFilter = driftFilter;
    this.driftNoiseGain = driftGain;

    // Boost whoosh noise
    const boostSource = this.ctx.createBufferSource();
    boostSource.buffer = this.noiseBuffer;
    boostSource.loop = true;

    const boostFilter = this.ctx.createBiquadFilter();
    boostFilter.type = 'bandpass';
    boostFilter.frequency.setValueAtTime(700, now);
    boostFilter.Q.setValueAtTime(1.4, now);

    const boostGain = this.ctx.createGain();
    boostGain.gain.setValueAtTime(0.0001, now);

    boostSource.connect(boostFilter);
    boostFilter.connect(boostGain);
    boostGain.connect(this.sfxGain);
    boostSource.start(now);

    this.boostFilter = boostFilter;
    this.boostNoiseGain = boostGain;

    // Ambient rain patter & wet tire spray noise
    const rainSource = this.ctx.createBufferSource();
    rainSource.buffer = this.noiseBuffer;
    rainSource.loop = true;

    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.setValueAtTime(1150, now);
    rainFilter.Q.setValueAtTime(0.65, now);

    const rainGain = this.ctx.createGain();
    rainGain.gain.setValueAtTime(this.currentWeather === 'hujan' ? 0.08 : 0.0001, now);

    rainSource.connect(rainFilter);
    rainFilter.connect(rainGain);
    rainGain.connect(this.sfxGain);
    rainSource.start(now);

    this.rainFilter = rainFilter;
    this.rainGain = rainGain;

    this.engineStarted = true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, now, 0.03);
    }
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.ctx && this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.03);
    }
  }

  public setBgmVolume(vol: number): void {
    this.bgmVolume = Math.max(0, Math.min(0.6, vol));
    if (this.ctx && this.bgmGain) {
      this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.04);
    }
  }

  public getVolumes(): { master: number; bgm: number } {
    return { master: this.masterVolume, bgm: this.bgmVolume };
  }

  public setWeather(weather: WeatherMode): void {
    this.currentWeather = weather;
    if (this.ctx && this.rainGain) {
      const now = this.ctx.currentTime;
      this.rainGain.gain.setTargetAtTime(
        weather === 'hujan' ? 0.085 : 0.0001,
        now,
        0.25
      );
    }
  }

  public playUiClick(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.045);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public updateEngine(
    speedRatio: number,
    isDrifting: boolean,
    boostActive: boolean,
    vehicleId: VehicleId,
    rpmRatio?: number,
    throttleLoad?: number,
    gear?: number
  ): void {
    if (!this.ctx || !this.engineStarted || this.ctx.state !== 'running') {
      return;
    }

    const profile = ENGINE_PROFILES[vehicleId] ?? ENGINE_PROFILES.bajaj;
    const now = this.ctx.currentTime;
    const clampedSpeed = Math.max(0, Math.min(1.35, speedRatio));

    if (this.currentVehicle !== vehicleId) {
      this.currentVehicle = vehicleId;
      if (this.engineMainOsc) this.engineMainOsc.type = profile.oscType;
      if (this.engineSubOsc) this.engineSubOsc.type = profile.subType;
    }

    // Subtle 2-tak flutter on rxking/vespa + fallback 4-gear cadence when rpmRatio is not supplied
    const isTwoStroke = vehicleId === 'rxking' || vehicleId === 'vespa';
    const isGearedCar =
      vehicleId === 'kijang' || vehicleId === 'angkot' || vehicleId === 'truk_oleng';

    let effectiveRpm: number;
    if (rpmRatio !== undefined) {
      effectiveRpm = Math.max(0.05, Math.min(1.28, rpmRatio));
    } else {
      effectiveRpm = Math.min(clampedSpeed, 1.25);
      if (isGearedCar && clampedSpeed > 0.12) {
        const simGear = Math.min(4, Math.floor(clampedSpeed * 3.8) + 1);
        const gearProgress = (clampedSpeed * 3.8) % 1;
        effectiveRpm = 0.25 + (simGear - 1) * 0.18 + gearProgress * 0.42;
      }
    }

    // Throttle load (0 = coasting / off-throttle overrun, 1 = full gas bite)
    const load =
      throttleLoad !== undefined
        ? Math.max(0, Math.min(1, throttleLoad))
        : clampedSpeed < 0.01
          ? 0.08
          : Math.min(1, 0.35 + clampedSpeed * 0.65);

    const gearWeight = gear !== undefined ? Math.max(0, Math.min(5, gear - 1)) * 0.025 : 0;

    // On-throttle 2-tak ring-ding / cylinder bite vs off-throttle exhaust burble
    const isCoasting = load < 0.22 && clampedSpeed > 0.15;
    const flutter = isCoasting
      ? Math.sin(now * 26) * 2.4
      : isTwoStroke
        ? Math.sin(now * (54 + effectiveRpm * 16)) * (3.2 + effectiveRpm * 3.6) * (0.5 + load * 0.5)
        : Math.sin(now * (18 + effectiveRpm * 8)) * (1.2 + load * 1.1);

    const targetFreq =
      profile.baseFreq +
      (profile.maxFreq - profile.baseFreq) * effectiveRpm +
      (boostActive ? 42 : 0) +
      flutter;

    // Filter cutoff tracks RPM and opens/closes expressively with throttle load
    const rpmCutoff =
      profile.filterBase +
      (profile.filterMax - profile.filterBase) * Math.min(effectiveRpm, 1.22);
    const loadBrightness = 0.56 + load * 0.54 + gearWeight;
    const targetCutoff = Math.max(
      170,
      rpmCutoff * loadBrightness + (boostActive ? 520 : 0)
    );

    // Secondary warm lowpass keeps harsh sawtooth/square buzz smooth in the mix
    const warmCutoff = 1350 + load * 780 + Math.min(effectiveRpm, 1.1) * 320 + (boostActive ? 420 : 0);

    const isIdle = clampedSpeed < 0.008 && load < 0.08 && !isDrifting && !boostActive;
    const targetGain = isIdle
      ? 0.011
      : profile.gainScale *
        (0.38 + Math.min(effectiveRpm, 1.18) * 0.48) *
        (0.6 + load * 0.5) *
        (boostActive ? 1.12 : 1.0);

    const targetDrive =
      profile.drive * (0.55 + load * 0.52 + Math.min(effectiveRpm, 1.1) * 0.16) +
      (boostActive ? 0.35 : 0);

    // Snappier frequency tracking (0.032s) so gear-shift pitch drops and rev climbs read cleanly
    this.engineMainOsc?.frequency.setTargetAtTime(targetFreq, now, 0.032);
    this.engineSubOsc?.frequency.setTargetAtTime(
      targetFreq * profile.subRatio,
      now,
      0.032
    );
    this.engineDriveGain?.gain.setTargetAtTime(targetDrive, now, 0.045);
    this.engineFilter?.frequency.setTargetAtTime(targetCutoff, now, 0.045);
    this.engineWarmFilter?.frequency.setTargetAtTime(warmCutoff, now, 0.055);
    this.engineGain?.gain.setTargetAtTime(targetGain, now, 0.045);

    // Tire screech while drifting
    const screechTarget = isDrifting && clampedSpeed > 0.22 ? 0.062 : 0.0001;
    this.driftNoiseGain?.gain.setTargetAtTime(screechTarget, now, 0.04);
    this.driftFilter?.frequency.setTargetAtTime(
      1650 + clampedSpeed * 550,
      now,
      0.06
    );

    // Boost whoosh
    const boostTarget = boostActive ? 0.085 : 0.0001;
    this.boostNoiseGain?.gain.setTargetAtTime(boostTarget, now, 0.05);
    this.boostFilter?.frequency.setTargetAtTime(
      boostActive ? 950 + clampedSpeed * 500 : 500,
      now,
      0.08
    );

    // Rain ambience + wet tire spray intensification at speed
    if (this.rainGain && this.rainFilter) {
      const rainBase = this.currentWeather === 'hujan' ? 0.065 + clampedSpeed * 0.055 : 0.0001;
      this.rainGain.gain.setTargetAtTime(rainBase, now, 0.12);
      this.rainFilter.frequency.setTargetAtTime(980 + clampedSpeed * 900, now, 0.12);
    }
  }

  public playGearShift(upshift: boolean): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    if (upshift) {
      // Crisp mechanical shift pop / exhaust bark
      const popOsc = this.ctx.createOscillator();
      const popGain = this.ctx.createGain();
      popOsc.type = 'triangle';
      popOsc.frequency.setValueAtTime(175, now);
      popOsc.frequency.exponentialRampToValueAtTime(64, now + 0.048);

      popGain.gain.setValueAtTime(0.001, now);
      popGain.gain.linearRampToValueAtTime(0.16, now + 0.005);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

      popOsc.connect(popGain);
      popGain.connect(this.sfxGain);
      popOsc.start(now);
      popOsc.stop(now + 0.06);

      // Turbo-flutter chirp / wastegate transient
      if (this.noiseBuffer) {
        [0, 0.036, 0.07].forEach((offset, idx) => {
          if (!this.ctx || !this.sfxGain || !this.noiseBuffer) return;
          const t = now + offset;
          const src = this.ctx.createBufferSource();
          src.buffer = this.noiseBuffer;

          const filter = this.ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1650 - idx * 240, t);
          filter.frequency.exponentialRampToValueAtTime(920 - idx * 120, t + 0.034);
          filter.Q.setValueAtTime(4.2, t);

          const gain = this.ctx.createGain();
          const amp = idx === 0 ? 0.13 : idx === 1 ? 0.085 : 0.05;
          gain.gain.setValueAtTime(0.001, t);
          gain.gain.linearRampToValueAtTime(amp, t + 0.005);
          gain.gain.exponentialRampToValueAtTime(0.001, t + 0.038);

          src.connect(filter);
          filter.connect(gain);
          gain.connect(this.sfxGain);
          src.start(t);
          src.stop(t + 0.042);
        });
      }
    } else {
      // Brief downshift rev-match exhaust blip
      const blipOsc = this.ctx.createOscillator();
      const blipFilter = this.ctx.createBiquadFilter();
      const blipGain = this.ctx.createGain();

      blipOsc.type = 'sawtooth';
      blipOsc.frequency.setValueAtTime(115, now);
      blipOsc.frequency.exponentialRampToValueAtTime(235, now + 0.042);
      blipOsc.frequency.exponentialRampToValueAtTime(140, now + 0.115);

      blipFilter.type = 'lowpass';
      blipFilter.frequency.setValueAtTime(520, now);
      blipFilter.frequency.exponentialRampToValueAtTime(1250, now + 0.042);
      blipFilter.frequency.exponentialRampToValueAtTime(480, now + 0.115);

      blipGain.gain.setValueAtTime(0.001, now);
      blipGain.gain.linearRampToValueAtTime(0.11, now + 0.015);
      blipGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      blipOsc.connect(blipFilter);
      blipFilter.connect(blipGain);
      blipGain.connect(this.sfxGain);
      blipOsc.start(now);
      blipOsc.stop(now + 0.13);
    }
  }

  public playCollision(intensity: number): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const power = Math.max(0.2, Math.min(1, Number.isFinite(intensity) ? intensity : 0.5));

    // Punchy low-end body thud
    const thudOsc = this.ctx.createOscillator();
    const thudGain = this.ctx.createGain();
    thudOsc.type = 'sine';
    thudOsc.frequency.setValueAtTime(105 + power * 55, now);
    thudOsc.frequency.exponentialRampToValueAtTime(34, now + 0.13 + power * 0.09);

    thudGain.gain.setValueAtTime(0.001, now);
    thudGain.gain.linearRampToValueAtTime(0.12 + power * 0.22, now + 0.006);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16 + power * 0.1);

    thudOsc.connect(thudGain);
    thudGain.connect(this.sfxGain);
    thudOsc.start(now);
    thudOsc.stop(now + 0.28);

    // Metallic scrape / crunch noise burst
    if (this.noiseBuffer) {
      const scrape = this.ctx.createBufferSource();
      scrape.buffer = this.noiseBuffer;

      const scrapeFilter = this.ctx.createBiquadFilter();
      scrapeFilter.type = 'bandpass';
      scrapeFilter.frequency.setValueAtTime(980 + power * 950, now);
      scrapeFilter.frequency.exponentialRampToValueAtTime(420, now + 0.14 + power * 0.12);
      scrapeFilter.Q.setValueAtTime(2.0, now);

      const scrapeGain = this.ctx.createGain();
      scrapeGain.gain.setValueAtTime(0.001, now);
      scrapeGain.gain.linearRampToValueAtTime(0.09 + power * 0.17, now + 0.008);
      scrapeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15 + power * 0.13);

      scrape.connect(scrapeFilter);
      scrapeFilter.connect(scrapeGain);
      scrapeGain.connect(this.sfxGain);
      scrape.start(now);
      scrape.stop(now + 0.3);
    }

    // Subtle metallic chassis clank overtone
    [610, 895].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const clank = this.ctx.createOscillator();
      const clankFilter = this.ctx.createBiquadFilter();
      const clankGain = this.ctx.createGain();

      clank.type = idx === 0 ? 'triangle' : 'square';
      clank.frequency.setValueAtTime(freq * (0.94 + power * 0.12), now);
      clank.frequency.exponentialRampToValueAtTime(freq * 0.68, now + 0.075);

      clankFilter.type = 'bandpass';
      clankFilter.frequency.setValueAtTime(freq * 1.4, now);
      clankFilter.Q.setValueAtTime(3.0, now);

      clankGain.gain.setValueAtTime(0.001, now);
      clankGain.gain.linearRampToValueAtTime((idx === 0 ? 0.07 : 0.04) * power, now + 0.004);
      clankGain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

      clank.connect(clankFilter);
      clankFilter.connect(clankGain);
      clankGain.connect(this.sfxGain);
      clank.start(now);
      clank.stop(now + 0.095);
    });
  }

  public playCountdown(n: number): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    if (n > 0) {
      const freq = n === 1 ? 523.25 : 440;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.28, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(now);
      osc.stop(now + 0.28);
    } else {
      // High "GAS!" major chord
      const chord = [523.25, 659.25, 783.99, 1046.5];
      chord.forEach((freq, idx) => {
        if (!this.ctx || !this.sfxGain) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(0.14, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
        osc.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        osc.stop(now + 0.58);
      });
    }
  }

  public playBoost(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Exhaust backfire pop transient (punchy double-pop ignition crack)
    [0, 0.048].forEach((offset, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + offset;
      const popOsc = this.ctx.createOscillator();
      const popGain = this.ctx.createGain();
      popOsc.type = 'triangle';
      popOsc.frequency.setValueAtTime(idx === 0 ? 195 : 155, t);
      popOsc.frequency.exponentialRampToValueAtTime(38, t + 0.065);

      popGain.gain.setValueAtTime(idx === 0 ? 0.3 : 0.18, t);
      popGain.gain.exponentialRampToValueAtTime(0.001, t + 0.072);

      popOsc.connect(popGain);
      popGain.connect(this.sfxGain);
      popOsc.start(t);
      popOsc.stop(t + 0.08);

      if (this.noiseBuffer) {
        const crack = this.ctx.createBufferSource();
        crack.buffer = this.noiseBuffer;
        const crackFilter = this.ctx.createBiquadFilter();
        crackFilter.type = 'bandpass';
        crackFilter.frequency.setValueAtTime(idx === 0 ? 950 : 1250, t);
        crackFilter.Q.setValueAtTime(1.6, t);
        const crackGain = this.ctx.createGain();
        crackGain.gain.setValueAtTime(idx === 0 ? 0.28 : 0.16, t);
        crackGain.gain.exponentialRampToValueAtTime(0.001, t + 0.058);

        crack.connect(crackFilter);
        crackFilter.connect(crackGain);
        crackGain.connect(this.sfxGain);
        crack.start(t);
        crack.stop(t + 0.065);
      }
    });

    // Rising turbo synth sweep
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.28);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.45);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(3200, now + 0.22);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.48);

    // Filtered noise burst
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const nFilter = this.ctx.createBiquadFilter();
      nFilter.type = 'bandpass';
      nFilter.frequency.setValueAtTime(600, now);
      nFilter.frequency.exponentialRampToValueAtTime(2400, now + 0.3);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      noise.connect(nFilter);
      nFilter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.4);
    }
  }

  public playTelolet(): void {
    // Iconic Indonesian Klakson Telolet Basuri multi-tone air-horn melody!
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Classic rhythmic "Te-lo-let! Te-lo-le-lo-let!"
    const pattern: Array<{ t: number; dur: number; freq: number }> = [
      { t: 0.0, dur: 0.12, freq: 523.25 },  // C5
      { t: 0.13, dur: 0.12, freq: 659.25 }, // E5
      { t: 0.26, dur: 0.18, freq: 783.99 }, // G5
      { t: 0.48, dur: 0.1, freq: 659.25 },  // E5
      { t: 0.59, dur: 0.1, freq: 783.99 },  // G5
      { t: 0.7, dur: 0.1, freq: 880.0 },    // A5
      { t: 0.81, dur: 0.1, freq: 783.99 },  // G5
      { t: 0.92, dur: 0.26, freq: 1046.5 }, // C6!
    ];

    pattern.forEach(({ t, dur, freq }) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + t;
      const end = start + dur;

      // Dual detuned sawtooths through brassy horn bandpass
      [-6, 6].forEach((detune) => {
        if (!this.ctx || !this.sfxGain) return;
        const osc = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, start);
        osc.detune.setValueAtTime(detune, start);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(freq * 1.9, start);
        filter.Q.setValueAtTime(1.8, start);

        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(0.22, start + 0.015);
        gain.gain.setValueAtTime(0.2, end - 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, end + 0.03);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.sfxGain);

        osc.start(start);
        osc.stop(end + 0.04);
      });
    });
  }

  public playItemPickup(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 783.99, 987.77, 1174.66];

    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }

  public playExplosion(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Low punchy boom
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(150, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.35);

    oscGain.gain.setValueAtTime(0.35, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    osc.connect(oscGain);
    oscGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.4);

    // Firecracker crack noise
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2600, now);
      filter.frequency.exponentialRampToValueAtTime(260, now + 0.32);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.32, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.36);
    }
  }

  public playLap(finalLap: boolean): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    // Speed up BGM tempo by ~12% on Final Lap!
    if (finalLap && !this.bgmFinalLap) {
      this.bgmFinalLap = true;
      if (this.bgmTimer !== null) {
        this.scheduleBGMInterval(Math.round(this.baseBgmStepMs / 1.12));
      }
    }

    const notes = finalLap
      ? [523.25, 659.25, 783.99, 1046.5, 880.0, 1046.5, 1318.5]
      : [523.25, 659.25, 783.99, 1046.5];
    const step = finalLap ? 0.075 : 0.095;

    notes.forEach((freq, i) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + i * step;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.24, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playFinish(): void {
    this.init();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const fanfare = [
      { t: 0.0, freq: 523.25, dur: 0.14 },
      { t: 0.12, freq: 659.25, dur: 0.14 },
      { t: 0.24, freq: 783.99, dur: 0.14 },
      { t: 0.36, freq: 1046.5, dur: 0.55 },
      { t: 0.36, freq: 783.99, dur: 0.55 },
      { t: 0.36, freq: 659.25, dur: 0.55 },
    ];

    fanfare.forEach(({ t, freq, dur }) => {
      if (!this.ctx || !this.sfxGain) return;
      const start = now + t;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    });
  }

  private scheduleBGMInterval(stepMs: number): void {
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
    }
    this.bgmTimer = window.setInterval(() => this.tickBGM(), stepMs);
  }

  private tickBGM(): void {
    if (!this.ctx || !this.bgmGain || this.ctx.state !== 'running' || this.muted) {
      return;
    }

    const now = this.ctx.currentTime;
    const step = this.bgmStep % GAMELAN_MELODY.length;
    const isSectionB = step >= 32;
    const leadFreq = GAMELAN_MELODY[step];
    const bassFreq = GAMELAN_BASS[step];
    const marimbaFreq = GAMELAN_MARIMBA[step];

    // Warm musical velocity accents (stronger downbeats & syncopated peaks, softer passing notes)
    const accent =
      step % 8 === 0
        ? 1.0
        : step % 8 === 3 || step % 8 === 6
          ? 0.86
          : 0.72;
    const sectionLift = isSectionB ? 1.08 : 1.0;

    // Gamelan saron/bonang warm melodic lead
    if (leadFreq !== null) {
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const warmFilter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      const overGain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(leadFreq, now);

      // Subtle gamelan bronze shimmer harmonic
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(leadFreq * (isSectionB ? 2.0 : 2.01), now);

      warmFilter.type = 'lowpass';
      warmFilter.frequency.setValueAtTime(isSectionB ? 2900 : 2400, now);
      warmFilter.Q.setValueAtTime(0.8, now);

      const peak = 0.21 * accent * sectionLift;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.001, now + (step % 4 === 0 ? 0.26 : 0.2));

      overGain.gain.setValueAtTime(0.065 * accent, now);
      overGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(warmFilter);
      overtone.connect(overGain);
      overGain.connect(warmFilter);
      warmFilter.connect(gain);
      gain.connect(this.bgmGain);

      osc.start(now);
      overtone.start(now);
      osc.stop(now + 0.28);
      overtone.stop(now + 0.14);
    }

    // Soft marimba / gamelan wooden resonance harmony layer
    if (marimbaFreq !== null) {
      const mOsc = this.ctx.createOscillator();
      const mHarm = this.ctx.createOscillator();
      const mHarmGain = this.ctx.createGain();
      const mGain = this.ctx.createGain();

      mOsc.type = 'sine';
      mOsc.frequency.setValueAtTime(marimbaFreq, now);

      // Classic marimba 4x / 3x warm wooden overtone transient
      mHarm.type = 'triangle';
      mHarm.frequency.setValueAtTime(marimbaFreq * 3.0, now);
      mHarmGain.gain.setValueAtTime(0.028 * accent, now);
      mHarmGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      mGain.gain.setValueAtTime(0.001, now);
      mGain.gain.linearRampToValueAtTime(0.11 * accent * sectionLift, now + 0.01);
      mGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

      mOsc.connect(mGain);
      mHarm.connect(mHarmGain);
      mHarmGain.connect(mGain);
      mGain.connect(this.bgmGain);

      mOsc.start(now);
      mHarm.start(now);
      mOsc.stop(now + 0.36);
      mHarm.stop(now + 0.075);
    }

    // Bouncy warm arcade bass
    if (bassFreq !== null) {
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'triangle';
      bOsc.frequency.setValueAtTime(bassFreq, now);

      const bFilter = this.ctx.createBiquadFilter();
      bFilter.type = 'lowpass';
      bFilter.frequency.setValueAtTime(isSectionB ? 520 : 440, now);

      bGain.gain.setValueAtTime(0.001, now);
      bGain.gain.linearRampToValueAtTime(0.2 * accent, now + 0.01);
      bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      bOsc.connect(bFilter);
      bFilter.connect(bGain);
      bGain.connect(this.bgmGain);

      bOsc.start(now);
      bOsc.stop(now + 0.22);
    }

    // Kendang-style percussion pulse with Section B syncopation
    const isKendangThump = step % 4 === 0 || (isSectionB && step % 16 === 14);
    if (isKendangThump) {
      const kOsc = this.ctx.createOscillator();
      const kGain = this.ctx.createGain();
      kOsc.type = 'sine';
      kOsc.frequency.setValueAtTime(step % 8 === 0 ? 118 : 104, now);
      kOsc.frequency.exponentialRampToValueAtTime(46, now + 0.085);
      kGain.gain.setValueAtTime(step % 4 === 0 ? 0.22 * accent : 0.14, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
      kOsc.connect(kGain);
      kGain.connect(this.bgmGain);
      kOsc.start(now);
      kOsc.stop(now + 0.105);
    } else if (step % 4 === 2 && this.noiseBuffer) {
      // Crisp hi-hat / tak accent
      const hSrc = this.ctx.createBufferSource();
      hSrc.buffer = this.noiseBuffer;
      const hFilter = this.ctx.createBiquadFilter();
      hFilter.type = 'highpass';
      hFilter.frequency.setValueAtTime(5600, now);
      const hGain = this.ctx.createGain();
      hGain.gain.setValueAtTime((isSectionB ? 0.085 : 0.07) * accent, now);
      hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      hSrc.connect(hFilter);
      hFilter.connect(hGain);
      hGain.connect(this.bgmGain);
      hSrc.start(now);
      hSrc.stop(now + 0.055);
    }

    this.bgmStep = (this.bgmStep + 1) % GAMELAN_MELODY.length;
  }

  public startBGM(): void {
    this.init();
    this.bgmFinalLap = false;
    if (this.bgmTimer !== null) {
      this.scheduleBGMInterval(this.baseBgmStepMs);
      return;
    }

    this.bgmStep = 0;
    this.scheduleBGMInterval(this.baseBgmStepMs);
  }

  public stopBGM(): void {
    this.bgmFinalLap = false;
    if (this.bgmTimer !== null) {
      window.clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
  }
}

export const audioEngine = new AudioEngine();
