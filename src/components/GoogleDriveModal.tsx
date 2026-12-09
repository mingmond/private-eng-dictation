import React, { useState } from 'react';
import {
  ChevronRight,
  Cloud,
  Download,
  Folder,
  HelpCircle,
  Loader2,
  Music,
  X,
} from 'lucide-react';
import {
  DriveItem,
  downloadDriveFile,
  listDriveFolder,
  requestDriveAccessToken,
} from '../services/googleDrive';

interface GoogleDriveModalProps {
  clientId: string;
  onSaveClientId: (clientId: string) => void;
  onImportAudio: (blob: Blob, name: string, driveFileId: string) => Promise<void>;
  onClose: () => void;
}

interface Breadcrumb {
  id?: string;
  name: string;
  sharedRoot?: boolean;
}

export const GoogleDriveModal: React.FC<GoogleDriveModalProps> = ({
  clientId,
  onSaveClientId,
  onImportAudio,
  onClose,
}) => {
  const [clientIdInput, setClientIdInput] = useState(clientId);
  const [showAdvanced, setShowAdvanced] = useState(!clientId);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [tab, setTab] = useState<'my-drive' | 'shared'>('my-drive');
  const [breadcrumbs, setBreadcrumbs] = useState<Breadcrumb[]>([
    { name: '我的雲端硬碟' },
  ]);
  const [items, setItems] = useState<DriveItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFolder = async (
    token: string,
    opts: { folderId?: string; sharedRoot?: boolean }
  ) => {
    setLoading(true);
    setError(null);
    try {
      const list = await listDriveFolder(token, opts);
      setItems(list);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '讀取資料夾失敗';
      if (msg === 'AUTH_EXPIRED') {
        setAccessToken(null);
        setError('Google 登入已過期，請重新登入。');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSignIn = async () => {
    const trimmed = clientIdInput.trim();
    if (!trimmed) {
      setError('請先填入 Google OAuth Client ID');
      return;
    }
    onSaveClientId(trimmed);
    setLoading(true);
    setError(null);
    try {
      const token = await requestDriveAccessToken(trimmed);
      setAccessToken(token);
      setTab('my-drive');
      setBreadcrumbs([{ name: '我的雲端硬碟' }]);
      await loadFolder(token, {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google 登入失敗');
      setLoading(false);
    }
  };

  const handleSwitchTab = async (nextTab: 'my-drive' | 'shared') => {
    if (!accessToken) return;
    setTab(nextTab);
    if (nextTab === 'my-drive') {
      setBreadcrumbs([{ name: '我的雲端硬碟' }]);
      await loadFolder(accessToken, {});
    } else {
      setBreadcrumbs([{ name: '與我共用', sharedRoot: true }]);
      await loadFolder(accessToken, { sharedRoot: true });
    }
  };

  const handleOpenFolder = async (item: DriveItem) => {
    if (!accessToken) return;
    const nextCrumbs = [...breadcrumbs, { id: item.id, name: item.name }];
    setBreadcrumbs(nextCrumbs);
    await loadFolder(accessToken, { folderId: item.id });
  };

  const handleBreadcrumbClick = async (idx: number) => {
    if (!accessToken) return;
    const target = breadcrumbs[idx];
    setBreadcrumbs(breadcrumbs.slice(0, idx + 1));
    await loadFolder(accessToken, {
      folderId: target.id,
      sharedRoot: target.sharedRoot,
    });
  };

  const handlePickFile = async (item: DriveItem) => {
    if (!accessToken || importingId) return;
    setImportingId(item.id);
    setError(null);
    try {
      const blob = await downloadDriveFile(accessToken, item.id);
      await onImportAudio(blob, item.name, item.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '匯入音檔失敗');
    } finally {
      setImportingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 sm:items-center sm:p-4">
      <div className="flex max-h-[88dvh] w-full max-w-lg flex-col rounded-t-3xl border border-slate-800 bg-slate-900 shadow-2xl sm:rounded-3xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-sky-400" />
            <h2 className="text-lg font-semibold text-white">從 Google Drive 匯入</h2>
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

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          {!accessToken ? (
            <div className="space-y-4">
              <p className="text-xs leading-relaxed text-slate-400">
                點擊下方按鈕登入你的 Google 帳號（僅要求唯讀權限，不會更動雲端原檔），即可直接挑選「我的雲端硬碟」或「與我共用」裡的音檔。
              </p>

              <button
                type="button"
                disabled={loading}
                onClick={handleSignIn}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 py-3.5 text-sm font-semibold text-white shadow-lg shadow-sky-950/50 hover:bg-sky-500 active:scale-[0.99] disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    連線中...
                  </>
                ) : (
                  '登入 Google 並瀏覽音檔'
                )}
              </button>

              <div className="rounded-2xl border border-slate-800 bg-slate-950/60 p-3.5">
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-200"
                >
                  <span className="flex items-center gap-1.5">
                    <HelpCircle className="h-4 w-4 text-sky-400" />
                    進階設定（檢視或更換 OAuth Client ID）
                  </span>
                  <span className="text-slate-500">{showAdvanced ? '收起' : '展開'}</span>
                </button>
                {showAdvanced && (
                  <div className="mt-3 space-y-2.5">
                    <label className="block text-[11px] text-slate-400">
                      Google OAuth Client ID（已內建預設值，一般使用不需修改）
                    </label>
                    <input
                      type="text"
                      value={clientIdInput}
                      onChange={(e) => setClientIdInput(e.target.value)}
                      placeholder="例如：123456789-xxxx.apps.googleusercontent.com"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Source Tabs */}
              <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-950 p-1">
                <button
                  type="button"
                  onClick={() => handleSwitchTab('my-drive')}
                  className={`rounded-lg py-2 text-xs font-medium transition ${
                    tab === 'my-drive'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  我的雲端硬碟
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchTab('shared')}
                  className={`rounded-lg py-2 text-xs font-medium transition ${
                    tab === 'shared'
                      ? 'bg-slate-800 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  與我共用
                </button>
              </div>

              {/* Breadcrumbs */}
              <div className="flex flex-wrap items-center gap-1 text-xs text-slate-400">
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={`${crumb.id || 'root'}-${idx}`}>
                    {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-600" />}
                    <button
                      type="button"
                      onClick={() => handleBreadcrumbClick(idx)}
                      className={`rounded px-1.5 py-0.5 hover:bg-slate-800 ${
                        idx === breadcrumbs.length - 1 ? 'font-medium text-white' : ''
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>

              {/* File list */}
              {loading ? (
                <div className="flex items-center justify-center py-12 text-slate-400">
                  <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                  讀取中...
                </div>
              ) : items.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  此資料夾沒有子資料夾或支援的音檔（.m4a / .mp3 / .wav）
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80 rounded-2xl border border-slate-800 bg-slate-950/50">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={Boolean(importingId)}
                      onClick={() =>
                        item.isFolder ? handleOpenFolder(item) : handlePickFile(item)
                      }
                      className="flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-800/60 disabled:opacity-50"
                    >
                      {item.isFolder ? (
                        <Folder className="h-5 w-5 shrink-0 text-amber-400" />
                      ) : (
                        <Music className="h-5 w-5 shrink-0 text-indigo-400" />
                      )}
                      <span className="flex-1 truncate text-sm text-slate-200">
                        {item.name}
                      </span>
                      {importingId === item.id ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-sky-400" />
                      ) : item.isFolder ? (
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                      ) : (
                        <Download className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
