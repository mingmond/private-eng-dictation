export interface Segment {
  id: string;
  index: number;
  start: number; // seconds
  end: number; // seconds
  /** Reserved for future AI transcription (Gemini / Whisper) */
  text?: string;
  /** Reserved for future difficult-sentence bookmarking */
  bookmarked?: boolean;
}

export interface SilenceConfig {
  /** Relative dB below the track's 95th-percentile speech RMS (e.g., -28 dB) */
  thresholdDb: number;
  /** Minimum contiguous silence duration to split sentences (ms) */
  minSilenceMs: number;
  /** Minimum segment duration; shorter fragments are merged with a neighbor (ms) */
  minSegmentMs: number;
  /** Maximum segment duration; longer segments are split at the quietest valley (ms). 0 or undefined = unlimited */
  maxSegmentMs?: number;
  /** Padding added before start and after end of each sentence (ms) */
  paddingMs: number;
}

export const DEFAULT_SILENCE_CONFIG: SilenceConfig = {
  thresholdDb: -26,
  minSilenceMs: 500,
  minSegmentMs: 700,
  maxSegmentMs: 12000,
  paddingMs: 150,
};

export const SILENCE_PRESETS: Record<
  'relaxed' | 'standard' | 'podcast' | 'strict',
  { label: string; description: string; config: SilenceConfig }
> = {
  relaxed: {
    label: '寬鬆（較長句）',
    description: '停頓較久才切句，適合換氣較多的朗讀',
    config: {
      thresholdDb: -30,
      minSilenceMs: 750,
      minSegmentMs: 1000,
      maxSegmentMs: 0,
      paddingMs: 180,
    },
  },
  standard: {
    label: '標準（朗讀）',
    description: '一般英文朗讀與教材預設設定',
    config: { ...DEFAULT_SILENCE_CONFIG },
  },
  podcast: {
    label: 'Podcast（自然語速）',
    description: '適合停頓短的訪談與自然口說，自動拆長句',
    config: {
      thresholdDb: -19,
      minSilenceMs: 350,
      minSegmentMs: 700,
      maxSegmentMs: 10000,
      paddingMs: 150,
    },
  },
  strict: {
    label: '細切（較短句）',
    description: '較短停頓即切句，適合初學逐字聽寫',
    config: {
      thresholdDb: -22,
      minSilenceMs: 350,
      minSegmentMs: 500,
      maxSegmentMs: 8000,
      paddingMs: 120,
    },
  },
};

export type PracticeMode = 'dictation' | 'shadowing' | 'full';

export interface DictationSettings {
  playbackRate: number;
  pauseSec: number;
}

export interface ShadowingSettings {
  playbackRate: number;
  /** Multiplier applied to actual spoken sentence duration (e.g. 1.2 = +20%) */
  pauseMultiplier: number;
}

export interface FullLoopSettings {
  playbackRate: number;
  /** Pause in seconds before replaying the entire track from the start */
  pauseSec: number;
}

export interface AppSettings {
  lastMode: PracticeMode;
  dictation: DictationSettings;
  shadowing: ShadowingSettings;
  full: FullLoopSettings;
  googleClientId: string;
}

export const DEFAULT_GOOGLE_CLIENT_ID =
  '512653054101-k6ng9upjlvvj9aocl8krigaipethlkp9.apps.googleusercontent.com';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  lastMode: 'dictation',
  dictation: {
    playbackRate: 1.0,
    pauseSec: 2.0,
  },
  shadowing: {
    playbackRate: 1.0,
    pauseMultiplier: 1.2, // +20% by default
  },
  full: {
    playbackRate: 1.0,
    pauseSec: 0,
  },
  googleClientId: DEFAULT_GOOGLE_CLIENT_ID,
};

export interface AudioTrackMeta {
  id: string;
  name: string;
  source: 'local' | 'gdrive';
  driveFileId?: string;
  mimeType?: string;
  duration: number;
  segments: Segment[];
  silenceConfig: SilenceConfig;
  /** Downsampled normalized peaks [0..1] for fast waveform rendering */
  waveformPeaks: number[];
  currentIndex: number;
  completed: boolean;
  updatedAt: number;
}

/**
 * Pluggable segmenter interface.
 * Currently implemented by SilenceSegmenter; future GeminiSegmenter / WhisperSegmenter
 * can implement this same contract seamlessly.
 */
export interface AudioSegmenter {
  readonly name: string;
  segment(audioBuffer: AudioBuffer, config: SilenceConfig): Promise<Segment[]>;
}
