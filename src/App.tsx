import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGameStore } from './store/gameStore';
import { MainMenu } from './ui/MainMenu';
import { LoadingScreen } from './ui/LoadingScreen';
import { RaceHUD } from './ui/RaceHUD';
import { ResultsScreen } from './ui/ResultsScreen';
import { LightingRig } from './game/LightingRig';
import { ShaderFX } from './game/ShaderFX';
import { TrackScene } from './game/TrackScene';
import { TrackObstacles } from './game/TrackObstacles';
import { Skidmarks } from './game/Skidmarks';
import { IndonesianProps } from './game/IndonesianProps';
import { PlayerKart } from './game/PlayerKart';
import { AIRacers } from './game/AIRacers';
import { ItemsSystem } from './game/ItemsSystem';
import { CameraRig } from './game/CameraRig';
import { audioEngine } from './game/AudioEngine';

const LOADING_STAGES = [
  { progress: 25, label: 'Memuat Sirkuit & Tekstur PBR...' },
  { progress: 60, label: 'Menyiapkan 6 Kendaraan Ikonik...' },
  { progress: 90, label: 'Kalibrasi Shader & Fisika...' },
  { progress: 100, label: 'Siap di Garis Start!' },
] as const;

interface SceneWarmupProps {
  onProgress: (progress: number, stageLabel: string) => void;
  onReady: () => void;
}

/**
 * Runs inside <Canvas> during phase === 'loading' to ensure textures, geometry,
 * and shaders finish compiling across ~10 rendered frames + smooth showcase
 * duration before releasing the 3-2-1-GAS countdown.
 */
function SceneWarmup({ onProgress, onReady }: SceneWarmupProps) {
  const framesRef = useRef(0);
  const startTimeRef = useRef<number>(performance.now());
  const stageIdxRef = useRef(0);
  const finishedRef = useRef(false);
  const readyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    framesRef.current = 0;
    startTimeRef.current = performance.now();
    stageIdxRef.current = 0;
    finishedRef.current = false;
    onProgress(LOADING_STAGES[0].progress, LOADING_STAGES[0].label);

    return () => {
      if (readyTimerRef.current !== null) {
        window.clearTimeout(readyTimerRef.current);
      }
    };
  }, [onProgress]);

  useFrame(() => {
    if (finishedRef.current) return;

    framesRef.current += 1;
    const frames = framesRef.current;
    const elapsed = performance.now() - startTimeRef.current;

    if (stageIdxRef.current < 1 && frames >= 3 && elapsed >= 280) {
      stageIdxRef.current = 1;
      onProgress(LOADING_STAGES[1].progress, LOADING_STAGES[1].label);
    } else if (stageIdxRef.current < 2 && frames >= 7 && elapsed >= 600) {
      stageIdxRef.current = 2;
      onProgress(LOADING_STAGES[2].progress, LOADING_STAGES[2].label);
    } else if (frames >= 10 && elapsed >= 920) {
      stageIdxRef.current = 3;
      finishedRef.current = true;
      onProgress(LOADING_STAGES[3].progress, LOADING_STAGES[3].label);
      readyTimerRef.current = window.setTimeout(() => {
        onReady();
      }, 180);
    }
  });

  return null;
}

export default function App() {
  const phase = useGameStore((s) => s.phase);
  const selectedTrack = useGameStore((s) => s.selectedTrack);
  const quality = useGameStore((s) => s.quality);
  const weather = useGameStore((s) => s.weather);
  const muted = useGameStore((s) => s.muted);
  const raceId = useGameStore((s) => s.raceId);

  const [loadProgress, setLoadProgress] = useState<number>(LOADING_STAGES[0].progress);
  const [loadStageLabel, setLoadStageLabel] = useState<string>(LOADING_STAGES[0].label);

  useEffect(() => {
    if (phase === 'loading') {
      setLoadProgress(LOADING_STAGES[0].progress);
      setLoadStageLabel(LOADING_STAGES[0].label);
    }
  }, [phase, raceId]);

  const handleLoadProgress = useCallback((progress: number, stageLabel: string) => {
    setLoadProgress(progress);
    setLoadStageLabel(stageLabel);
  }, []);

  const handleSceneReady = useCallback(() => {
    const state = useGameStore.getState();
    if (state.phase === 'loading') {
      state.setPhase('countdown');
    }
  }, []);

  // Keep AudioEngine mute & weather ambience synced with store
  useEffect(() => {
    audioEngine.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    audioEngine.setWeather(weather);
  }, [weather]);

  // Stop BGM cleanly on menu or race finish
  useEffect(() => {
    if (phase === 'menu' || phase === 'finished') {
      audioEngine.stopBGM();
    }
  }, [phase]);

  // Manage 3 - 2 - 1 - GAS! countdown sequence
  useEffect(() => {
    if (phase !== 'countdown') return;

    const { setCountdownValue, setPhase } = useGameStore.getState();
    setCountdownValue(3);
    audioEngine.init();
    audioEngine.playCountdown(3);

    const t1 = window.setTimeout(() => {
      if (useGameStore.getState().phase !== 'countdown') return;
      setCountdownValue(2);
      audioEngine.playCountdown(2);
    }, 1000);

    const t2 = window.setTimeout(() => {
      if (useGameStore.getState().phase !== 'countdown') return;
      setCountdownValue(1);
      audioEngine.playCountdown(1);
    }, 2000);

    const t3 = window.setTimeout(() => {
      if (useGameStore.getState().phase !== 'countdown') return;
      setCountdownValue(0);
      audioEngine.playCountdown(0);
      setPhase('racing');
      audioEngine.startBGM();
    }, 3000);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [phase, raceId]);

  // Global keyboard shortcuts: C -> Camera, Escape/P -> Pause, M -> Mute
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }

      const state = useGameStore.getState();

      if (e.code === 'KeyM') {
        audioEngine.init();
        state.toggleMute();
        return;
      }

      if (
        e.code === 'KeyC' &&
        state.phase !== 'menu' &&
        state.phase !== 'loading' &&
        state.phase !== 'finished'
      ) {
        state.cycleCameraMode();
        return;
      }

      if (e.code === 'KeyG' && state.phase !== 'finished') {
        state.cycleWeather();
        return;
      }

      if (
        (e.code === 'Escape' || e.code === 'KeyP') &&
        (state.phase === 'racing' || state.phase === 'paused')
      ) {
        e.preventDefault();
        state.togglePause();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (phase === 'menu') {
    return <MainMenu />;
  }

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-slate-950">
      <Canvas
        shadows
        dpr={quality === 'high' ? [1, 1.5] : [1, 1]}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <Suspense fallback={null}>
          <LightingRig trackId={selectedTrack} quality={quality} />
          <ShaderFX trackId={selectedTrack} />
          <TrackScene trackId={selectedTrack} />
          <TrackObstacles key={`obs-${selectedTrack}-${raceId}`} trackId={selectedTrack} />
          <Skidmarks key={`skid-${selectedTrack}-${raceId}`} />
          <IndonesianProps trackId={selectedTrack} />
          <PlayerKart key={`player-${selectedTrack}-${raceId}`} trackId={selectedTrack} />
          <AIRacers key={`ai-${selectedTrack}-${raceId}`} trackId={selectedTrack} />
          <ItemsSystem key={`items-${selectedTrack}-${raceId}`} trackId={selectedTrack} />
          <CameraRig key={`cam-${selectedTrack}-${raceId}`} />
          {phase === 'loading' && (
            <SceneWarmup
              key={`warmup-${selectedTrack}-${raceId}`}
              onProgress={handleLoadProgress}
              onReady={handleSceneReady}
            />
          )}
        </Suspense>
      </Canvas>

      {phase === 'loading' && (
        <LoadingScreen progress={loadProgress} stageLabel={loadStageLabel} />
      )}
      {(phase === 'countdown' || phase === 'racing' || phase === 'paused') && <RaceHUD />}
      {phase === 'finished' && <ResultsScreen />}
    </div>
  );
}
