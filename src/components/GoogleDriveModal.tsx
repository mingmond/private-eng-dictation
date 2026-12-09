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
  const [showGuide, setShowGuide] = useState(!clientId);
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
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Google OAuth Client ID（只存在你的瀏覽器本機）
                </label>
                <input
                  type="text"
                  value={clientIdInput}
                  onChange={(e) => setClientIdInput(e.target.value)}
                  placeholder="例如：123456789-xxxx.apps.googleusercontent.com"
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
                />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleSignIn}
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-600 py-3 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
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
                  onClick={() => setShowGuide((v) => !v)}
                  className="flex w-full items-center justify-between text-xs font-medium text-slate-300"
                >
                  <span className="flex items-center gap-1.5">
                    <HelpCircle className="h-4 w-4 text-sky-400" />
                    如何免費取得 Google Client ID？（約 5 分鐘）
                  </span>
                  <span className="text-slate-500">{showGuide ? '收起' : '展開'}</span>
                </button>
                {showGuide && (
                  <ol className="mt-3 list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-slate-400">
                    <li>前往 Google Cloud Console 建立一個免費專案。</li>
                    <li>在「API 和服務 → 程式庫」中啟用 <strong>Google Drive API</strong>。</li>
                    <li>在「OAuth 同意畫面」選擇「外部」，並把自己加入「測試使用者」。</li>
                    <li>
                      在「憑證 → 建立憑證 → OAuth 用戶端 ID」選「網頁應用程式」，於「已授權的
                      JavaScript 來源」填入目前網址：
                      <code className="ml-1 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] text-sky-300">
                        {window.location.origin}
                      </code>
                    </li>
                    <li>複製產生的 Client ID 貼到上方欄位即可使用。</li>
                  </ol>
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
