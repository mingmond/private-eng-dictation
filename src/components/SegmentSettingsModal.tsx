import React, { useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { SILENCE_PRESETS, SilenceConfig } from '../types';

interface SegmentSettingsModalProps {
  config: SilenceConfig;
  segmentCount: number;
  isProcessing: boolean;
  onApply: (config: SilenceConfig) => Promise<void>;
  onClose: () => void;
}

export const SegmentSettingsModal: React.FC<SegmentSettingsModalProps> = ({
  config,
  segmentCount,
  isProcessing,
  onApply,
  onClose,
}) => {
  const [draft, setDraft] = useState<SilenceConfig>({
    ...config,
    maxSegmentMs: config.maxSegmentMs ?? 0,
  });

  const maxSegSliderMax = 21000; // 21000 represents unlimited (stored as 0)
  const maxSegSliderValue =
    draft.maxSegmentMs && draft.maxSegmentMs > 0
      ? Math.min(20000, Math.max(5000, draft.maxSegmentMs))
      : maxSegSliderMax;

  const handleSubmit = async () => {
    await onApply(draft);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 sm:items-center sm:p-4">
      <div className="w-full max-w-md rounded-t-3xl border border-slate-800 bg-slate-900 p-5 pb-safe shadow-2xl sm:rounded-3xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-indigo-400" />
            <h2 className="text-lg font-semibold text-white">斷句靈敏度調整</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="關閉"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-xs text-slate-400">
          目前切分結果：<span className="font-semibold text-indigo-300">{segmentCount} 句</span>
          。自然訪談建議選「Podcast」，切太碎可選「寬鬆」，切太長可選「細切」。
        </p>

        {/* Presets */}
        <div className="mb-5 grid grid-cols-2 gap-2">
          {(Object.keys(SILENCE_PRESETS) as Array<keyof typeof SILENCE_PRESETS>).map((key) => {
            const preset = SILENCE_PRESETS[key];
            const isSelected =
              draft.thresholdDb === preset.config.thresholdDb &&
              draft.minSilenceMs === preset.config.minSilenceMs &&
              draft.minSegmentMs === preset.config.minSegmentMs &&
              (draft.maxSegmentMs ?? 0) === (preset.config.maxSegmentMs ?? 0);
            return (
              <button
                key={key}
                type="button"
                onClick={() => setDraft({ ...preset.config })}
                className={`rounded-xl border px-3 py-2 text-left transition ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-500/20 text-indigo-200'
                    : 'border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700'
                }`}
              >
                <div className="text-xs font-medium">{preset.label}</div>
                <div className="mt-0.5 text-[10px] leading-snug text-slate-400">
                  {preset.description}
                </div>
              </button>
            );
          })}
        </div>

        {/* Sliders */}
        <div className="space-y-4">
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-slate-300">靜音門檻（越右越容易視為靜音）</span>
              <span className="font-mono text-indigo-300">{draft.thresholdDb} dB</span>
            </div>
            <input
              type="range"
              min={-40}
              max={-14}
              step={1}
              value={draft.thresholdDb}
              onChange={(e) => setDraft({ ...draft, thresholdDb: Number(e.target.value) })}
              className="w-full accent-indigo-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-slate-300">最短停頓時間（停頓多久才切句）</span>
              <span className="font-mono text-indigo-300">
                {(draft.minSilenceMs / 1000).toFixed(2)} 秒
              </span>
            </div>
            <input
              type="range"
              min={200}
              max={1500}
              step={50}
              value={draft.minSilenceMs}
              onChange={(e) => setDraft({ ...draft, minSilenceMs: Number(e.target.value) })}
              className="w-full accent-indigo-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-slate-300">最長句長上限（超長句自動找低音量處拆分）</span>
              <span className="font-mono text-indigo-300">
                {draft.maxSegmentMs && draft.maxSegmentMs > 0
                  ? `${Math.round(draft.maxSegmentMs / 1000)} 秒`
                  : '不限制'}
              </span>
            </div>
            <input
              type="range"
              min={5000}
              max={maxSegSliderMax}
              step={1000}
              value={maxSegSliderValue}
              onChange={(e) => {
                const val = Number(e.target.value);
                setDraft({ ...draft, maxSegmentMs: val >= maxSegSliderMax ? 0 : val });
              }}
              className="w-full accent-indigo-500"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-slate-300">句首／句尾保留緩衝</span>
              <span className="font-mono text-indigo-300">{draft.paddingMs} ms</span>
            </div>
            <input
              type="range"
              min={50}
              max={400}
              step={25}
              value={draft.paddingMs}
              onChange={(e) => setDraft({ ...draft, paddingMs: Number(e.target.value) })}
              className="w-full accent-indigo-500"
            />
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-2xl border border-slate-700 py-3 text-sm font-medium text-slate-300 hover:bg-slate-800"
          >
            取消
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={handleSubmit}
            className="flex-1 rounded-2xl bg-indigo-600 py-3 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {isProcessing ? '重新切句中...' : '套用並重新切句'}
          </button>
        </div>
      </div>
    </div>
  );
};
