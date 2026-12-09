import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DictationSettings,
  PracticeMode,
  Segment,
  ShadowingSettings,
} from '../types';

export type PlayerStatus = 'idle' | 'playing' | 'waiting' | 'paused';

interface UseDictationPlayerOptions {
  audioUrl: string | null;
  trackName: string;
  segments: Segment[];
  currentIndex: number;
  mode: PracticeMode;
  dictationSettings: DictationSettings;
  shadowingSettings: ShadowingSettings;
  onIndexChange: (index: number, completed?: boolean) => void;
}

export interface DictationPlayerState {
  status: PlayerStatus;
  currentTime: number;
  waitRemainingSec: number;
  waitTotalSec: number;
  wakeLockActive: boolean;
  togglePlayPause: () => void;
  playCurrent: () => void;
  pause: () => void;
  nextSentence: () => void;
  prevSentence: () => void;
  replaySentence: () => void;
  jumpToSentence: (index: number) => void;
}

export function useDictationPlayer({
  audioUrl,
  trackName,
  segments,
  currentIndex,
  mode,
  dictationSettings,
  shadowingSettings,
  onIndexChange,
}: UseDictationPlayerOptions): DictationPlayerState {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const waitStartRef = useRef<number>(0);
  const waitDurationMsRef = useRef<number>(0);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);

  const [status, setStatus] = useState<PlayerStatus>('idle');
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [waitRemainingSec, setWaitRemainingSec] = useState<number>(0);
  const [waitTotalSec, setWaitTotalSec] = useState<number>(0);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);

  // Keep latest values in refs for RAF & MediaSession callbacks
  const statusRef = useRef<PlayerStatus>(status);
  statusRef.current = status;

  const segmentsRef = useRef<Segment[]>(segments);
  segmentsRef.current = segments;

  const currentIndexRef = useRef<number>(currentIndex);
  currentIndexRef.current = currentIndex;

  const modeRef = useRef<PracticeMode>(mode);
  modeRef.current = mode;

  const dictationRef = useRef<DictationSettings>(dictationSettings);
  dictationRef.current = dictationSettings;

  const shadowingRef = useRef<ShadowingSettings>(shadowingSettings);
  shadowingRef.current = shadowingSettings;

  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;

  const playbackRate =
    mode === 'dictation' ? dictationSettings.playbackRate : shadowingSettings.playbackRate;

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  // Create/update HTMLAudioElement when audioUrl changes
  useEffect(() => {
    stopRaf();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.src = '';
    }

    if (!audioUrl) {
      audioRef.current = null;
      setStatus('idle');
      setCurrentTime(0);
      return;
    }

    const audio = new Audio(audioUrl);
    audio.preload = 'auto';
    // Preserve natural pitch when slowing down or speeding up
    (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    audio.playbackRate = playbackRate;
    audioRef.current = audio;

    const seg = segmentsRef.current[currentIndexRef.current];
    if (seg) {
      audio.currentTime = seg.start;
      setCurrentTime(seg.start);
    }
    setStatus('idle');
    setWaitRemainingSec(0);
    setWaitTotalSec(0);

    return () => {
      stopRaf();
      audio.pause();
      audio.src = '';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioUrl, stopRaf]);

  // Sync playbackRate live without interrupting playback
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Screen Wake Lock while playing or waiting
  const requestWakeLock = useCallback(async () => {
    if (!('wakeLock' in navigator)) return;
    try {
      if (wakeLockRef.current) return;
      wakeLockRef.current = await navigator.wakeLock.request('screen');
      setWakeLockActive(true);
      wakeLockRef.current.addEventListener('release', () => {
        wakeLockRef.current = null;
        setWakeLockActive(false);
      });
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    if (wakeLockRef.current) {
      try {
        await wakeLockRef.current.release();
      } catch {
        // ignore
      }
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  useEffect(() => {
    if (status === 'playing' || status === 'waiting') {
      void requestWakeLock();
    } else {
      void releaseWakeLock();
    }
  }, [status, requestWakeLock, releaseWakeLock]);

  useEffect(() => {
    const handleVisibility = () => {
      if (
        document.visibilityState === 'visible' &&
        (statusRef.current === 'playing' || statusRef.current === 'waiting')
      ) {
        void requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      void releaseWakeLock();
    };
  }, [requestWakeLock, releaseWakeLock]);

  const computeWaitSec = useCallback((seg: Segment): number => {
    const curMode = modeRef.current;
    if (curMode === 'dictation') {
      return Math.max(0, dictationRef.current.pauseSec);
    }
    const rate = Math.max(0.25, shadowingRef.current.playbackRate);
    const spokenDuration = Math.max(0.3, (seg.end - seg.start) / rate);
    return Number((spokenDuration * shadowingRef.current.pauseMultiplier).toFixed(2));
  }, []);

  // Core RAF loop handling both 'playing' end-of-segment detection and 'waiting' countdown
  const startLoop = useCallback(() => {
    stopRaf();

    const tick = (now: number) => {
      const audio = audioRef.current;
      const seg = segmentsRef.current[currentIndexRef.current];
      if (!audio || !seg) return;

      if (statusRef.current === 'playing') {
        const t = audio.currentTime;
        setCurrentTime(t);

        if (t >= seg.end - 0.02 || audio.ended) {
          audio.pause();
          const waitSec = computeWaitSec(seg);

          if (waitSec <= 0.05) {
            audio.currentTime = seg.start;
            void audio.play().catch(() => {});
          } else {
            waitStartRef.current = now;
            waitDurationMsRef.current = waitSec * 1000;
            setWaitTotalSec(waitSec);
            setWaitRemainingSec(waitSec);
            statusRef.current = 'waiting';
            setStatus('waiting');
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      } else if (statusRef.current === 'waiting') {
        const elapsed = now - waitStartRef.current;
        const remainingMs = waitDurationMsRef.current - elapsed;

        if (remainingMs <= 0) {
          setWaitRemainingSec(0);
          audio.currentTime = seg.start;
          statusRef.current = 'playing';
          setStatus('playing');
          void audio.play().catch(() => {
            statusRef.current = 'paused';
            setStatus('paused');
          });
        } else {
          setWaitRemainingSec(remainingMs / 1000);
        }
        rafRef.current = requestAnimationFrame(tick);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [computeWaitSec, stopRaf]);

  const playSegmentAt = useCallback(
    (index: number) => {
      const audio = audioRef.current;
      const list = segmentsRef.current;
      if (!audio || list.length === 0) return;

      const clamped = Math.max(0, Math.min(index, list.length - 1));
      const seg = list[clamped];

      stopRaf();
      setWaitRemainingSec(0);
      setWaitTotalSec(0);

      audio.playbackRate =
        modeRef.current === 'dictation'
          ? dictationRef.current.playbackRate
          : shadowingRef.current.playbackRate;
      audio.currentTime = seg.start;
      setCurrentTime(seg.start);

      statusRef.current = 'playing';
      setStatus('playing');
      void audio
        .play()
        .then(() => {
          startLoop();
        })
        .catch(() => {
          statusRef.current = 'paused';
          setStatus('paused');
        });
    },
    [startLoop, stopRaf]
  );

  const pause = useCallback(() => {
    stopRaf();
    audioRef.current?.pause();
    statusRef.current = 'paused';
    setStatus('paused');
    setWaitRemainingSec(0);
  }, [stopRaf]);

  const playCurrent = useCallback(() => {
    playSegmentAt(currentIndexRef.current);
  }, [playSegmentAt]);

  const togglePlayPause = useCallback(() => {
    if (statusRef.current === 'playing' || statusRef.current === 'waiting') {
      pause();
    } else {
      playCurrent();
    }
  }, [pause, playCurrent]);

  const jumpToSentence = useCallback(
    (index: number) => {
      const list = segmentsRef.current;
      if (list.length === 0) return;
      const clamped = Math.max(0, Math.min(index, list.length - 1));
      currentIndexRef.current = clamped;
      onIndexChangeRef.current(clamped, clamped === list.length - 1);
      playSegmentAt(clamped);
    },
    [playSegmentAt]
  );

  const nextSentence = useCallback(() => {
    const list = segmentsRef.current;
    if (list.length === 0) return;
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(20);
      } catch {
        // ignore
      }
    }
    const nextIdx = currentIndexRef.current + 1;
    if (nextIdx >= list.length) {
      // Completed the last sentence: mark completed and pause gently
      onIndexChangeRef.current(list.length - 1, true);
      pause();
      return;
    }
    jumpToSentence(nextIdx);
  }, [jumpToSentence, pause]);

  const prevSentence = useCallback(() => {
    const prevIdx = Math.max(0, currentIndexRef.current - 1);
    jumpToSentence(prevIdx);
  }, [jumpToSentence]);

  const replaySentence = useCallback(() => {
    playSegmentAt(currentIndexRef.current);
  }, [playSegmentAt]);

  // Media Session API for Bluetooth earbuds & lock-screen control
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const total = segments.length;
    const modeLabel = mode === 'dictation' ? '聽寫模式' : '跟讀模式';
    navigator.mediaSession.metadata = new MediaMetadata({
      title: trackName || '英文聽寫練習',
      artist: total > 0 ? `第 ${currentIndex + 1} / ${total} 句 · ${modeLabel}` : modeLabel,
    });

    navigator.mediaSession.playbackState =
      status === 'playing' || status === 'waiting' ? 'playing' : 'paused';

    try {
      navigator.mediaSession.setActionHandler('play', () => playCurrent());
      navigator.mediaSession.setActionHandler('pause', () => pause());
      navigator.mediaSession.setActionHandler('nexttrack', () => nextSentence());
      navigator.mediaSession.setActionHandler('previoustrack', () => prevSentence());
    } catch {
      // Some browsers don't support all handlers
    }
  }, [trackName, segments.length, currentIndex, mode, status, playCurrent, pause, nextSentence, prevSentence]);

  // Keyboard shortcuts for tablet keyboard / desktop testing
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.code === 'ArrowRight' || e.code === 'Enter') {
        e.preventDefault();
        nextSentence();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        prevSentence();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        replaySentence();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlayPause, nextSentence, prevSentence, replaySentence]);

  return {
    status,
    currentTime,
    waitRemainingSec,
    waitTotalSec,
    wakeLockActive,
    togglePlayPause,
    playCurrent,
    pause,
    nextSentence,
    prevSentence,
    replaySentence,
    jumpToSentence,
  };
}
