import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Link2,
  Mic,
  Pause,
  PenTool,
  Play,
  RotateCcw,
  Settings2,
  SkipBack,
  SkipForward,
  Sun,
} from 'lucide-react';
import { useDictationPlayer } from '../hooks/useDictationPlayer';
import {
  AudioTrackMeta,
  DictationSettings,
  PracticeMode,
  ShadowingSettings,
  SilenceConfig,
} from '../types';
import { SegmentSettingsModal } from './SegmentSettingsModal';
import { WaveformView } from './WaveformView';

interface PlayerViewProps {
  track: AudioTrackMeta;
  audioUrl: string;
  mode: PracticeMode;
  dictationSettings: DictationSettings;
  shadowingSettings: ShadowingSettings;
  isReSegmenting: boolean;
  onBack: () => void;
  onModeChange: (mode: PracticeMode) => void;
  onDictationSettingsChange: (next: DictationSettings) => void;
  onShadowingSettingsChange: (next: ShadowingSettings) => void;
  onIndexChange: (index: number, completed?: boolean) => void;
  onMergeWithNext: (index: number) => void;
  onReSegment: (config: SilenceConfig) => Promise<void>;
}

const SPEED_OPTIONS = [0.75, 0.85, 1.0, 1.15];
const DICTATION_PAUSE_OPTIONS = [0, 1.5, 2.0, 3.0, 5.0];
const SHADOWING_MULTIPLIER_OPTIONS = [
  { value: 1.0, label: '1.0x' },
  { value: 1.2, label: '1.2x (+20%)' },
  { value: 1.3, label: '1.3x (+30%)' },
  { value: 1.5, label: '1.5x (+50%)' },
];

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}

export const PlayerView: React.FC<PlayerViewProps> = ({
  track,
  audioUrl,
  mode,
  dictationSettings,
  shadowingSettings,
  isReSegmenting,
  onBack,
  onModeChange,
  onDictationSettingsChange,
  onShadowingSettingsChange,
  onIndexChange,
  onMergeWithNext,
  onReSegment,
}) => {
  const [showSettings, setShowSettings] = useState(false);

  const player = useDictationPlayer({
    audioUrl,
    trackName: track.name,
    segments: track.segments,
    currentIndex: track.currentIndex,
    mode,
    dictationSettings,
    shadowingSettings,
    onIndexChange,
  });

  const currentSeg = track.segments[track.currentIndex];
  const isLastSentence = track.currentIndex >= track.segments.length - 1;
  const activeRate =
    mode === 'dictation' ? dictationSettings.playbackRate : shadowingSettings.playbackRate;

  const segDurationSec = useMemo(() => {
    if (!currentSeg) return 0;
    return Math.max(0.1, currentSeg.end - currentSeg.start);
  }, [currentSeg]);

  const estimatedShadowWaitSec = useMemo(() => {
    return (segDurationSec / activeRate) * shadowingSettings.pauseMultiplier;
  }, [segDurationSec, activeRate, shadowingSettings.pauseMultiplier]);

  const waitProgressPct =
    player.waitTotalSec > 0
      ? Math.max(0, Math.min(100, (1 - player.waitRemainingSec / player.waitTotalSec) * 100))
      : 0;

  const isShadowing = mode === 'shadowing';

  const handleSpeedChange = (rate: number) => {
    if (mode === 'dictation') {
      onDictationSettingsChange({ ...dictationSettings, playbackRate: rate });
    } else {
      onShadowingSettingsChange({ ...shadowingSettings, playbackRate: rate });
    }
  };

  return (
    <div className="mx-auto flex h-[100dvh] w-full max-w-2xl flex-col bg-slate-950 px-4 pt-safe pb-safe">
      {/* Top bar */}
      <header className="flex items-center gap-2 py-2">
        <button
          type="button"
          onClick={() => {
            player.pause();
            onBack();
          }}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-300 active:scale-95"
          aria-label="返回清單"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>

        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold text-white">{track.name}</h1>
          <div className="flex items-center gap-2 text-[11px] text-slate-400">
            <span>共 {track.segments.length} 句</span>
            {player.wakeLockActive && (
              <span className="inline-flex items-center gap-1 text-amber-300/90">
                <Sun className="h-3 w-3" />
                螢幕常亮
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowSettings(true)}
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs font-medium text-slate-300 active:scale-95"
        >
          <Settings2 className="h-4 w-4 text-indigo-400" />
          斷句調整
        </button>
      </header>

      {/* Mode Switcher */}
      <div className="mt-1 grid grid-cols-2 gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/90 p-1">
        <button
          type="button"
          onClick={() => onModeChange('dictation')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
            !isShadowing
              ? 'bg-indigo-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <PenTool className="h-3.5 w-3.5" />
          聽寫模式
        </button>
        <button
          type="button"
          onClick={() => onModeChange('shadowing')}
          className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
            isShadowing
              ? 'bg-emerald-600 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Mic className="h-3.5 w-3.5" />
          跟讀模式
        </button>
      </div>

      {/* Sentence Progress & Live Status Banner */}
      <section className="mt-3 rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5">
        <div className="flex items-baseline justify-between">
          <div>
            <span className="text-2xl font-bold tracking-tight text-white">
              第 {track.currentIndex + 1}
            </span>
            <span className="ml-1.5 text-sm font-medium text-slate-400">
              / {track.segments.length} 句
            </span>
          </div>
          {currentSeg && (
            <div className="font-mono text-xs text-slate-400">
              {formatTime(currentSeg.start)} – {formatTime(currentSeg.end)}（
              {segDurationSec.toFixed(1)}s）
            </div>
          )}
        </div>

        {/* Status / Countdown bar */}
        <div className="mt-2.5">
          {player.status === 'waiting' ? (
            <button
              type="button"
              onClick={player.replaySentence}
              className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left transition ${
                isShadowing
                  ? 'border-emerald-500/50 bg-emerald-500/10'
                  : 'border-indigo-500/50 bg-indigo-500/10'
              }`}
            >
              <div
                className={`absolute inset-y-0 left-0 transition-[width] duration-75 ${
                  isShadowing ? 'bg-emerald-500/25' : 'bg-indigo-500/25'
                }`}
                style={{ width: `${waitProgressPct}%` }}
              />
              <div className="relative flex items-center justify-between text-xs font-semibold">
                <span className={isShadowing ? 'text-emerald-300' : 'text-indigo-200'}>
                  {isShadowing ? '🎤 輪到你跟讀...' : '✍️ 抄寫緩衝中...'}
                </span>
                <span className="font-mono text-white">
                  {player.waitRemainingSec.toFixed(1)}s（點此立即重播）
                </span>
              </div>
            </button>
          ) : player.status === 'playing' ? (
            <div
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-medium ${
                isShadowing
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200'
                  : 'border-indigo-500/30 bg-indigo-500/10 text-indigo-200'
              }`}
            >
              <span>
                {isShadowing
                  ? `🔊 示範朗讀中 · 播完留 ${estimatedShadowWaitSec.toFixed(1)}s 跟讀`
                  : `🔊 單句循環中 · 句間停頓 ${dictationSettings.pauseSec}s`}
              </span>
              <span className="h-2 w-2 animate-pulse rounded-full bg-current" />
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-400">
              {track.completed && isLastSentence
                ? '🎉 已完成最後一句！可按重播或返回清單'
                : '⏸ 已暫停 — 點擊下方「播放」開始單句循環'}
            </div>
          )}
        </div>
      </section>

      {/* Waveform */}
      <div className="mt-2.5">
        <WaveformView
          peaks={track.waveformPeaks}
          duration={track.duration}
          segments={track.segments}
          currentIndex={track.currentIndex}
          currentTime={player.currentTime}
          mode={mode}
          onSelectSegment={player.jumpToSentence}
        />
      </div>

      {/* Quick Controls: Speed, Pause/Multiplier, Merge */}
      <section className="mt-2.5 space-y-2 rounded-2xl border border-slate-800/80 bg-slate-900/50 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="shrink-0 text-[11px] font-medium text-slate-400">語速</span>
          <div className="flex flex-1 justify-end gap-1">
            {SPEED_OPTIONS.map((rate) => (
              <button
                key={rate}
                type="button"
                onClick={() => handleSpeedChange(rate)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  activeRate === rate
                    ? isShadowing
                      ? 'bg-emerald-600 text-white'
                      : 'bg-indigo-600 text-white'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {rate}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="shrink-0 text-[11px] font-medium text-slate-400">
            {isShadowing ? '跟讀倍率' : '句間停頓'}
          </span>
          <div className="flex flex-1 flex-wrap justify-end gap-1">
            {isShadowing
              ? SHADOWING_MULTIPLIER_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      onShadowingSettingsChange({
                        ...shadowingSettings,
                        pauseMultiplier: opt.value,
                      })
                    }
                    className={`rounded-lg px-2 py-1 text-[11px] font-medium transition ${
                      shadowingSettings.pauseMultiplier === opt.value
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))
              : DICTATION_PAUSE_OPTIONS.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() =>
                      onDictationSettingsChange({ ...dictationSettings, pauseSec: sec })
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                      dictationSettings.pauseSec === sec
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {sec === 0 ? '無' : `${sec}s`}
                  </button>
                ))}
          </div>
        </div>

        {/* Merge button for quick sentence fix */}
        {!isLastSentence && (
          <div className="flex justify-end pt-0.5">
            <button
              type="button"
              onClick={() => onMergeWithNext(track.currentIndex)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-800/60 px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 active:scale-95"
            >
              <Link2 className="h-3 w-3 text-slate-400" />
              這句被切斷了？與下一句合併
            </button>
          </div>
        )}
      </section>

      {/* Secondary Transport Controls */}
      <div className="mt-3 grid grid-cols-3 gap-2.5">
        <button
          type="button"
          disabled={track.currentIndex === 0}
          onClick={player.prevSentence}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-slate-800 bg-slate-900 py-3 text-xs font-medium text-slate-200 active:scale-95 disabled:opacity-35"
        >
          <SkipBack className="h-5 w-5" />
          上一句
        </button>

        <button
          type="button"
          onClick={player.replaySentence}
          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-slate-800 bg-slate-900 py-3 text-xs font-medium text-slate-200 active:scale-95"
        >
          <RotateCcw className="h-5 w-5" />
          重播本句
        </button>

        <button
          type="button"
          onClick={player.togglePlayPause}
          className={`flex flex-col items-center justify-center gap-1 rounded-2xl border py-3 text-xs font-semibold active:scale-95 ${
            player.status === 'playing' || player.status === 'waiting'
              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
              : 'border-slate-700 bg-slate-800 text-white'
          }`}
        >
          {player.status === 'playing' || player.status === 'waiting' ? (
            <>
              <Pause className="h-5 w-5" />
              暫停
            </>
          ) : (
            <>
              <Play className="h-5 w-5" />
              開始播放
            </>
          )}
        </button>
      </div>

      {/* GIANT Blind-Tap Next Sentence Button */}
      <div className="mt-3 flex min-h-[120px] flex-1">
        <button
          type="button"
          onClick={
            player.status === 'idle' && track.currentIndex === 0
              ? player.playCurrent
              : player.nextSentence
          }
          className={`flex w-full flex-col items-center justify-center gap-2 rounded-3xl text-white shadow-xl transition active:scale-[0.98] ${
            isLastSentence && player.status !== 'idle'
              ? 'bg-gradient-to-br from-emerald-600 to-teal-600 shadow-emerald-950/50'
              : isShadowing
                ? 'bg-gradient-to-br from-emerald-600 to-emerald-500 shadow-emerald-950/50'
                : 'bg-gradient-to-br from-indigo-600 to-violet-600 shadow-indigo-950/50'
          }`}
        >
          {player.status === 'idle' && track.currentIndex === 0 ? (
            <>
              <Play className="h-10 w-10 fill-current" />
              <span className="text-2xl font-bold tracking-wide">
                開始第 1 句
              </span>
              <span className="text-xs text-white/80">
                {isShadowing ? '自動播放並留出跟讀時間' : '單句循環播放，抄完拍此區換下一句'}
              </span>
            </>
          ) : isLastSentence ? (
            <>
              <CheckCircle2 className="h-10 w-10" />
              <span className="text-2xl font-bold tracking-wide">完成本篇練習</span>
              <span className="text-xs text-white/80">這已經是最後一句囉</span>
            </>
          ) : (
            <>
              <SkipForward className="h-10 w-10 fill-current" />
              <span className="text-2xl font-bold tracking-wide">下一句</span>
              <span className="text-xs text-white/80">
                前往第 {track.currentIndex + 2} / {track.segments.length} 句（盲按區）
              </span>
            </>
          )}
        </button>
      </div>

      {showSettings && (
        <SegmentSettingsModal
          config={track.silenceConfig}
          segmentCount={track.segments.length}
          isProcessing={isReSegmenting}
          onApply={onReSegment}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};
