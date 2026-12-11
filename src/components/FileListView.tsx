import React, { useRef } from 'react';
import {
  CheckCircle2,
  Cloud,
  FileAudio,
  FolderOpen,
  Headphones,
  Loader2,
  Trash2,
} from 'lucide-react';
import { AudioTrackMeta } from '../types';

interface FileListViewProps {
  tracks: AudioTrackMeta[];
  importingLabel: string | null;
  errorMessage: string | null;
  onImportLocalFiles: (files: FileList) => Promise<void>;
  onOpenDriveModal: () => void;
  onSelectTrack: (track: AudioTrackMeta) => void;
  onDeleteTrack: (id: string) => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export const FileListView: React.FC<FileListViewProps> = ({
  tracks,
  importingLabel,
  errorMessage,
  onImportLocalFiles,
  onOpenDriveModal,
  onSelectTrack,
  onDeleteTrack,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await onImportLocalFiles(files);
    }
    e.target.value = '';
  };

  return (
    <div className="mx-auto flex min-h-[100dvh] w-full max-w-2xl flex-col bg-slate-950 px-4 pt-safe pb-safe">
      {/* Header */}
      <header className="py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-emerald-500 text-white shadow-lg shadow-indigo-950/60">
            <Headphones className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-white">
                英文聽寫與跟讀
              </h1>
              <span className="rounded-full border border-slate-700/80 bg-slate-800/80 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                v{__APP_VERSION__}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              自動靜音斷句 · 單句循環 · 盲按切下一句
            </p>
          </div>
        </div>
      </header>

      {/* Import Actions */}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={Boolean(importingLabel)}
          onClick={() => fileInputRef.current?.click()}
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-indigo-500/40 bg-indigo-600/20 px-4 py-4 text-sm font-semibold text-indigo-200 transition hover:bg-indigo-600/30 active:scale-[0.98] disabled:opacity-50"
        >
          <FolderOpen className="h-6 w-6 text-indigo-400" />
          開啟本機音檔
          <span className="text-[11px] font-normal text-indigo-300/75">
            支援 .m4a / .mp3 / .wav
          </span>
        </button>

        <button
          type="button"
          disabled={Boolean(importingLabel)}
          onClick={onOpenDriveModal}
          className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-sky-500/40 bg-sky-600/15 px-4 py-4 text-sm font-semibold text-sky-200 transition hover:bg-sky-600/25 active:scale-[0.98] disabled:opacity-50"
        >
          <Cloud className="h-6 w-6 text-sky-400" />
          Google Drive 匯入
          <span className="text-[11px] font-normal text-sky-300/75">
            我的雲端 / 與我共用
          </span>
        </button>

        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.m4a,.mp3,.wav,.ogg,.aac"
          multiple
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {/* Loading / Error Banner */}
      {importingLabel && (
        <div className="mt-4 flex items-center gap-2.5 rounded-2xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-sm text-indigo-200">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-indigo-400" />
          <span className="truncate">{importingLabel}</span>
        </div>
      )}

      {errorMessage && (
        <div className="mt-4 rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
          {errorMessage}
        </div>
      )}

      {/* Track List */}
      <section className="mt-6 flex-1">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-300">
            我的練習清單（{tracks.length}）
          </h2>
          <span className="text-[11px] text-slate-500">資料存於本機瀏覽器</span>
        </div>

        {tracks.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-800 bg-slate-900/40 px-6 py-12 text-center">
            <FileAudio className="mx-auto mb-3 h-10 w-10 text-slate-600" />
            <p className="text-sm font-medium text-slate-300">尚未匯入任何音檔</p>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
              點上方「開啟本機音檔」或「Google Drive 匯入」，系統會在裝置端自動偵測句間停頓並切分句子，完全免費。
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {tracks.map((track) => {
              const total = Math.max(1, track.segments.length);
              const pct = track.completed
                ? 100
                : Math.round(((track.currentIndex + 1) / total) * 100);

              return (
                <div
                  key={track.id}
                  onClick={() => onSelectTrack(track)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectTrack(track);
                  }}
                  className="group flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 transition hover:border-slate-700 hover:bg-slate-900 active:scale-[0.99]"
                >
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                      track.completed
                        ? 'bg-emerald-500/15 text-emerald-400'
                        : 'bg-indigo-500/15 text-indigo-400'
                    }`}
                  >
                    {track.completed ? (
                      <CheckCircle2 className="h-5 w-5" />
                    ) : (
                      <FileAudio className="h-5 w-5" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-white">
                        {track.name}
                      </p>
                      <span className="shrink-0 rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
                        {track.source === 'gdrive' ? 'Drive' : '本機'}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
                      <span>{formatDuration(track.duration)}</span>
                      <span>·</span>
                      <span>
                        {track.completed
                          ? `已完成（${total} 句）`
                          : `第 ${track.currentIndex + 1} / ${total} 句`}
                      </span>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all ${
                          track.completed ? 'bg-emerald-500' : 'bg-indigo-500'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (window.confirm(`確定要移除「${track.name}」嗎？`)) {
                        onDeleteTrack(track.id);
                      }
                    }}
                    className="rounded-xl p-2 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                    aria-label="刪除音檔"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
