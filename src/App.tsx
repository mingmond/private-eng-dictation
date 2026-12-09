import React, { useCallback, useEffect, useState } from 'react';
import { FileListView } from './components/FileListView';
import { GoogleDriveModal } from './components/GoogleDriveModal';
import { PlayerView } from './components/PlayerView';
import {
  computeWaveformPeaks,
  decodeAudioBlob,
  defaultSegmenter,
  mergeWithNextSegment,
} from './services/silenceSegmenter';
import {
  deleteTrack,
  getTrackBlob,
  listTracks,
  loadAppSettings,
  saveAppSettings,
  saveTrack,
} from './services/storage';
import {
  AppSettings,
  AudioTrackMeta,
  DEFAULT_SILENCE_CONFIG,
  DictationSettings,
  FullLoopSettings,
  PracticeMode,
  ShadowingSettings,
  SilenceConfig,
} from './types';

export const App: React.FC = () => {
  const [tracks, setTracks] = useState<AudioTrackMeta[]>([]);
  const [activeTrack, setActiveTrack] = useState<AudioTrackMeta | null>(null);
  const [activeAudioUrl, setActiveAudioUrl] = useState<string | null>(null);
  const [settings, setSettings] = useState<AppSettings>(() => loadAppSettings());
  const [showDriveModal, setShowDriveModal] = useState(false);
  const [importingLabel, setImportingLabel] = useState<string | null>(null);
  const [isReSegmenting, setIsReSegmenting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const refreshTracks = useCallback(async () => {
    const list = await listTracks();
    setTracks(list);
  }, []);

  useEffect(() => {
    void refreshTracks();
  }, [refreshTracks]);

  // Clean up object URL when changing active track
  useEffect(() => {
    return () => {
      if (activeAudioUrl) {
        URL.revokeObjectURL(activeAudioUrl);
      }
    };
  }, [activeAudioUrl]);

  const updateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveAppSettings(next);
  }, []);

  const openTrack = useCallback(async (track: AudioTrackMeta) => {
    setErrorMessage(null);
    const blob = await getTrackBlob(track.id);
    if (!blob) {
      setErrorMessage('找不到此音檔的本機快取，請重新匯入。');
      return;
    }
    const url = URL.createObjectURL(blob);
    setActiveAudioUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setActiveTrack(track);
  }, []);

  const ingestAudioBlob = useCallback(
    async (
      blob: Blob,
      name: string,
      source: 'local' | 'gdrive',
      driveFileId?: string
    ): Promise<AudioTrackMeta> => {
      setImportingLabel(`正在解析並自動斷句：${name}...`);
      const audioBuffer = await decodeAudioBlob(blob);
      const silenceConfig = { ...DEFAULT_SILENCE_CONFIG };
      const segments = await defaultSegmenter.segment(audioBuffer, silenceConfig);
      const waveformPeaks = computeWaveformPeaks(audioBuffer, 240);

      const id =
        source === 'gdrive' && driveFileId
          ? `gdrive-${driveFileId}`
          : `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      const meta: AudioTrackMeta = {
        id,
        name,
        source,
        driveFileId,
        mimeType: blob.type || 'audio/mp4',
        duration: audioBuffer.duration,
        segments,
        silenceConfig,
        waveformPeaks,
        currentIndex: 0,
        completed: false,
        updatedAt: Date.now(),
      };

      await saveTrack(meta, blob);
      await refreshTracks();
      return meta;
    },
    [refreshTracks]
  );

  const handleImportLocalFiles = useCallback(
    async (files: FileList) => {
      setErrorMessage(null);
      let lastImported: AudioTrackMeta | null = null;
      try {
        for (const file of Array.from(files)) {
          lastImported = await ingestAudioBlob(file, file.name, 'local');
        }
        if (lastImported && files.length === 1) {
          await openTrack(lastImported);
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? `音檔解析失敗：${err.message}`
            : '無法解析此音檔格式，請確認檔案未損毀。'
        );
      } finally {
        setImportingLabel(null);
      }
    },
    [ingestAudioBlob, openTrack]
  );

  const handleImportFromDrive = useCallback(
    async (blob: Blob, name: string, driveFileId: string) => {
      setErrorMessage(null);
      try {
        const meta = await ingestAudioBlob(blob, name, 'gdrive', driveFileId);
        await openTrack(meta);
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? `匯入失敗：${err.message}` : '從 Google Drive 匯入失敗'
        );
      } finally {
        setImportingLabel(null);
      }
    },
    [ingestAudioBlob, openTrack]
  );

  const handleDeleteTrack = useCallback(
    async (id: string) => {
      await deleteTrack(id);
      await refreshTracks();
    },
    [refreshTracks]
  );

  const handleIndexChange = useCallback(
    (index: number, completed?: boolean) => {
      setActiveTrack((prev) => {
        if (!prev) return prev;
        const updated: AudioTrackMeta = {
          ...prev,
          currentIndex: index,
          completed: Boolean(completed || prev.completed),
          updatedAt: Date.now(),
        };
        void saveTrack(updated).then(refreshTracks);
        return updated;
      });
    },
    [refreshTracks]
  );

  const handleMergeWithNext = useCallback(
    (index: number) => {
      setActiveTrack((prev) => {
        if (!prev) return prev;
        const nextSegments = mergeWithNextSegment(prev.segments, index);
        const updated: AudioTrackMeta = {
          ...prev,
          segments: nextSegments,
          currentIndex: Math.min(index, nextSegments.length - 1),
          updatedAt: Date.now(),
        };
        void saveTrack(updated).then(refreshTracks);
        return updated;
      });
    },
    [refreshTracks]
  );

  const handleReSegment = useCallback(
    async (config: SilenceConfig) => {
      if (!activeTrack) return;
      setIsReSegmenting(true);
      try {
        const blob = await getTrackBlob(activeTrack.id);
        if (!blob) return;
        const audioBuffer = await decodeAudioBlob(blob);
        const segments = await defaultSegmenter.segment(audioBuffer, config);
        const updated: AudioTrackMeta = {
          ...activeTrack,
          segments,
          silenceConfig: config,
          currentIndex: 0,
          completed: false,
          updatedAt: Date.now(),
        };
        await saveTrack(updated);
        setActiveTrack(updated);
        await refreshTracks();
      } finally {
        setIsReSegmenting(false);
      }
    },
    [activeTrack, refreshTracks]
  );

  const handleModeChange = (lastMode: PracticeMode) => {
    updateSettings({ ...settings, lastMode });
  };

  const handleDictationSettingsChange = (dictation: DictationSettings) => {
    updateSettings({ ...settings, dictation });
  };

  const handleShadowingSettingsChange = (shadowing: ShadowingSettings) => {
    updateSettings({ ...settings, shadowing });
  };

  const handleFullSettingsChange = (full: FullLoopSettings) => {
    updateSettings({ ...settings, full });
  };

  if (activeTrack && activeAudioUrl) {
    return (
      <PlayerView
        track={activeTrack}
        audioUrl={activeAudioUrl}
        mode={settings.lastMode}
        dictationSettings={settings.dictation}
        shadowingSettings={settings.shadowing}
        fullSettings={settings.full}
        isReSegmenting={isReSegmenting}
        onBack={() => {
          setActiveTrack(null);
          setActiveAudioUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
          });
        }}
        onModeChange={handleModeChange}
        onDictationSettingsChange={handleDictationSettingsChange}
        onShadowingSettingsChange={handleShadowingSettingsChange}
        onFullSettingsChange={handleFullSettingsChange}
        onIndexChange={handleIndexChange}
        onMergeWithNext={handleMergeWithNext}
        onReSegment={handleReSegment}
      />
    );
  }

  return (
    <>
      <FileListView
        tracks={tracks}
        importingLabel={importingLabel}
        errorMessage={errorMessage}
        onImportLocalFiles={handleImportLocalFiles}
        onOpenDriveModal={() => setShowDriveModal(true)}
        onSelectTrack={openTrack}
        onDeleteTrack={handleDeleteTrack}
      />
      {showDriveModal && (
        <GoogleDriveModal
          clientId={settings.googleClientId}
          onSaveClientId={(googleClientId) =>
            updateSettings({ ...settings, googleClientId })
          }
          onImportAudio={handleImportFromDrive}
          onClose={() => setShowDriveModal(false)}
        />
      )}
    </>
  );
};

export default App;
