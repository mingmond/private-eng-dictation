import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DictationSettings,
  FullLoopSettings,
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
  fullSettings: FullLoopSettings;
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
  replayFromStart: () => void;
  jumpToSentence: (index: number) => void;
}

function findSegmentIndexAtTime(segments: Segment[], time: number): number {
  if (segments.length === 0) return 0;
  for (let i = 0; i < segments.length; i++) {
    if (time <= segments[i].end) {
      return i;
    }
  }
  return segments.length - 1;
}

export function useDictationPlayer({
  audioUrl,
  trackName,
  segments,
  currentIndex,
  mode,
  dictationSettings,
  shadowingSettings,
  fullSettings,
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

  const fullRef = useRef<FullLoopSettings>(fullSettings);
  fullRef.current = fullSettings;

  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;

  const getActivePlaybackRate = useCallback(() => {
    if (modeRef.current === 'dictation') return dictationRef.current.playbackRate;
    if (modeRef.current === 'shadowing') return shadowingRef.current.playbackRate;
    return fullRef.current.playbackRate;
  }, []);

  const playbackRate =
    mode === 'dictation'
      ? dictationSettings.playbackRate
      : mode === 'shadowing'
        ? shadowingSettings.playbackRate
        : fullSettings.playbackRate;

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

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
    (audio as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true;
    audio.playbackRate = playbackRate;
    audio.loop = modeRef.current === 'full' && fullRef.current.pauseSec <= 0.05;
    audioRef.current = audio;

    const seg = segmentsRef.current[currentIndexRef.current];
    if (seg) {
      audio.currentTime = modeRef.current === 'full' ? 0 : seg.start;
      setCurrentTime(audio.currentTime);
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

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Enable native HTMLAudioElement loop for seamless (0s) full-track replay
  // so playback continues uninterrupted even when the mobile screen is locked.
  const isNativeFullLoop = mode === 'full' && fullSettings.pauseSec <= 0.05;
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.loop = isNativeFullLoop;
    }
  }, [isNativeFullLoop]);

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

  const computeWaitSec = useCallback((seg: Segment | undefined): number => {
    const curMode = modeRef.current;
    if (curMode === 'full') {
      return Math.max(0, fullRef.current.pauseSec);
    }
    if (curMode === 'dictation') {
      return Math.max(0, dictationRef.current.pauseSec);
    }
    const rate = Math.max(0.25, shadowingRef.current.playbackRate);
    const spokenDuration = seg ? Math.max(0.3, (seg.end - seg.start) / rate) : 1.0;
    return Number((spokenDuration * shadowingRef.current.pauseMultiplier).toFixed(2));
  }, []);

  const startLoop = useCallback(() => {
    stopRaf();

    const tick = (now: number) => {
      const audio = audioRef.current;
      if (!audio) return;

      const curMode = modeRef.current;
      const list = segmentsRef.current;
      const seg = list[currentIndexRef.current];

      if (statusRef.current === 'playing') {
        const t = audio.currentTime;
        setCurrentTime(t);

        if (curMode === 'full') {
          // Follow along with current sentence highlight without stopping
          if (list.length > 0) {
            const activeIdx = findSegmentIndexAtTime(list, t);
            if (activeIdx !== currentIndexRef.current) {
              currentIndexRef.current = activeIdx;
              onIndexChangeRef.current(activeIdx, false);
            }
          }

          // When native audio.loop is active (full mode with 0s pause), let the
          // OS/browser media engine loop seamlessly without JS intervention.
          if (!audio.loop) {
            const hasEnded =
              audio.ended ||
              (Number.isFinite(audio.duration) && audio.duration > 0 && t >= audio.duration - 0.04);

            if (hasEnded) {
              audio.pause();
              const waitSec = computeWaitSec(seg);
              if (waitSec <= 0.05) {
                audio.currentTime = 0;
                setCurrentTime(0);
                if (currentIndexRef.current !== 0) {
                  currentIndexRef.current = 0;
                  onIndexChangeRef.current(0, false);
                }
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
          }
        } else if (seg) {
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
        }

        rafRef.current = requestAnimationFrame(tick);
      } else if (statusRef.current === 'waiting') {
        const elapsed = now - waitStartRef.current;
        const remainingMs = waitDurationMsRef.current - elapsed;

        if (remainingMs <= 0) {
          setWaitRemainingSec(0);
          if (curMode === 'full') {
            audio.currentTime = 0;
            setCurrentTime(0);
            if (currentIndexRef.current !== 0) {
              currentIndexRef.current = 0;
              onIndexChangeRef.current(0, false);
            }
          } else if (seg) {
            audio.currentTime = seg.start;
          }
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

  const playFromTime = useCallback(
    (timeSec: number) => {
      const audio = audioRef.current;
      if (!audio) return;

      stopRaf();
      setWaitRemainingSec(0);
      setWaitTotalSec(0);

      audio.playbackRate = getActivePlaybackRate();
      audio.loop = modeRef.current === 'full' && fullRef.current.pauseSec <= 0.05;
      audio.currentTime = Math.max(0, timeSec);
      setCurrentTime(audio.currentTime);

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
    [getActivePlaybackRate, startLoop, stopRaf]
  );

  const playSegmentAt = useCallback(
    (index: number) => {
      const list = segmentsRef.current;
      if (list.length === 0) {
        playFromTime(0);
        return;
      }
      const clamped = Math.max(0, Math.min(index, list.length - 1));
      playFromTime(list[clamped].start);
    },
    [playFromTime]
  );

  const pause = useCallback(() => {
    stopRaf();
    audioRef.current?.pause();
    statusRef.current = 'paused';
    setStatus('paused');
    setWaitRemainingSec(0);
  }, [stopRaf]);

  const playCurrent = useCallback(() => {
    if (modeRef.current === 'full') {
      const audio = audioRef.current;
      if (audio && statusRef.current === 'paused' && !audio.ended) {
        playFromTime(audio.currentTime);
      } else {
        currentIndexRef.current = 0;
        onIndexChangeRef.current(0, false);
        playFromTime(0);
      }
      return;
    }
    playSegmentAt(currentIndexRef.current);
  }, [playFromTime, playSegmentAt]);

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
      onIndexChangeRef.current(
        clamped,
        modeRef.current !== 'full' && clamped === list.length - 1
      );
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
      if (modeRef.current === 'full') {
        currentIndexRef.current = 0;
        onIndexChangeRef.current(0, false);
        playFromTime(0);
        return;
      }
      onIndexChangeRef.current(list.length - 1, true);
      pause();
      return;
    }
    jumpToSentence(nextIdx);
  }, [jumpToSentence, pause, playFromTime]);

  const prevSentence = useCallback(() => {
    const prevIdx = Math.max(0, currentIndexRef.current - 1);
    jumpToSentence(prevIdx);
  }, [jumpToSentence]);

  const replaySentence = useCallback(() => {
    playSegmentAt(currentIndexRef.current);
  }, [playSegmentAt]);

  const replayFromStart = useCallback(() => {
    currentIndexRef.current = 0;
    onIndexChangeRef.current(0, false);
    playFromTime(0);
  }, [playFromTime]);

  // Media Session API for Bluetooth earbuds & lock-screen control
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const total = segments.length;
    const modeLabel =
      mode === 'dictation' ? '聽寫模式' : mode === 'shadowing' ? '跟讀模式' : '完整循環';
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
      // ignore
    }
  }, [trackName, segments.length, currentIndex, mode, status, playCurrent, pause, nextSentence, prevSentence]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPause();
      } else if (e.code === 'ArrowRight' || e.code === 'Enter') {
        e.preventDefault();
        if (modeRef.current === 'full' && e.code === 'Enter') {
          togglePlayPause();
        } else {
          nextSentence();
        }
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        prevSentence();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        if (modeRef.current === 'full') {
          replayFromStart();
        } else {
          replaySentence();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlayPause, nextSentence, prevSentence, replaySentence, replayFromStart]);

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
    replayFromStart,
    jumpToSentence,
  };
}
