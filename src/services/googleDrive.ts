const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';

export interface DriveItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  isFolder: boolean;
}

interface GoogleTokenResponse {
  access_token?: string;
  error?: string;
  error_description?: string;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (err: { type: string; message?: string }) => void;
  }) => {
    requestAccessToken: (opts?: { prompt?: string }) => void;
  };
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;

function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (!gisLoadPromise) {
    gisLoadPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GIS_SCRIPT_URL;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisLoadPromise = null;
        reject(new Error('無法載入 Google 登入元件，請檢查網路連線'));
      };
      document.head.appendChild(script);
    });
  }
  return gisLoadPromise;
}

export async function requestDriveAccessToken(clientId: string): Promise<string> {
  if (!clientId.trim()) {
    throw new Error('請先輸入 Google OAuth Client ID');
  }
  await loadGisScript();

  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(new Error('Google OAuth 初始化失敗'));
      return;
    }

    const tokenClient = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: DRIVE_SCOPE,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google 授權未完成'));
          return;
        }
        resolve(resp.access_token);
      },
      error_callback: (err) => {
        reject(new Error(err.message || '登入視窗已關閉或被瀏覽器阻擋'));
      },
    });

    tokenClient.requestAccessToken({ prompt: '' });
  });
}

const AUDIO_EXTENSIONS = ['.m4a', '.mp3', '.wav', '.ogg', '.aac', '.flac', '.webm', '.mp4'];

function isSupportedAudio(name: string, mimeType: string): boolean {
  if (mimeType.startsWith('audio/')) return true;
  const lower = name.toLowerCase();
  return AUDIO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export async function listDriveFolder(
  accessToken: string,
  options: { folderId?: string; sharedRoot?: boolean }
): Promise<DriveItem[]> {
  const { folderId, sharedRoot } = options;

  let q = 'trashed = false';
  if (sharedRoot && !folderId) {
    q += ' and sharedWithMe = true';
  } else {
    const parent = folderId || 'root';
    q += ` and '${parent}' in parents`;
  }

  const params = new URLSearchParams({
    q,
    fields: 'files(id, name, mimeType, size)',
    orderBy: 'folder,name',
    pageSize: '200',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  const resp = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (resp.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (!resp.ok) {
    const text = await resp.text();
    throw new Error(`無法讀取 Google Drive (${resp.status}): ${text}`);
  }

  const data = (await resp.json()) as {
    files?: Array<{ id: string; name: string; mimeType: string; size?: string }>;
  };

  const files = data.files || [];
  return files
    .map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      size: f.size,
      isFolder: f.mimeType === 'application/vnd.google-apps.folder',
    }))
    .filter((f) => f.isFolder || isSupportedAudio(f.name, f.mimeType));
}

export async function downloadDriveFile(accessToken: string, fileId: string): Promise<Blob> {
  const resp = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (resp.status === 401) {
    throw new Error('AUTH_EXPIRED');
  }
  if (!resp.ok) {
    throw new Error(`下載音檔失敗 (${resp.status})`);
  }
  return await resp.blob();
}
