import { AudioSegmenter, Segment, SilenceConfig } from '../types';

/**
 * Decode an audio Blob (.m4a, .mp3, .wav, .ogg, etc.) into an AudioBuffer
 * using the browser's native Web Audio API.
 */
export async function decodeAudioBlob(blob: Blob): Promise<AudioBuffer> {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } finally {
    await ctx.close().catch(() => {});
  }
}

/**
 * Mix multi-channel AudioBuffer down to mono Float32Array for energy analysis.
 */
function getMonoData(buffer: AudioBuffer): Float32Array {
  const { numberOfChannels, length } = buffer;
  if (numberOfChannels === 1) {
    return buffer.getChannelData(0);
  }
  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const channelData = buffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += channelData[i] / numberOfChannels;
    }
  }
  return mono;
}

/**
 * Compute downsampled normalized waveform peaks [0..1] for UI visualization.
 */
export function computeWaveformPeaks(buffer: AudioBuffer, barCount = 240): number[] {
  const mono = getMonoData(buffer);
  const blockSize = Math.max(1, Math.floor(mono.length / barCount));
  const peaks: number[] = new Array(barCount);
  let maxPeak = 0.0001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(mono.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j++) {
      const abs = Math.abs(mono[j]);
      if (abs > peak) peak = abs;
    }
    peaks[i] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }

  return peaks.map((p) => Number((p / maxPeak).toFixed(3)));
}

/**
 * Pure frontend silence-based sentence segmenter (zero cost, works offline).
 * Uses RMS energy relative to the track's 95th-percentile speech level so
 * quiet and loud recordings behave consistently.
 */
export class SilenceSegmenter implements AudioSegmenter {
  readonly name = 'silence-vad';

  async segment(audioBuffer: AudioBuffer, config: SilenceConfig): Promise<Segment[]> {
    const mono = getMonoData(audioBuffer);
    const sampleRate = audioBuffer.sampleRate;
    const duration = audioBuffer.duration;

    const frameMs = 20;
    const frameSize = Math.max(1, Math.floor((sampleRate * frameMs) / 1000));
    const frameCount = Math.ceil(mono.length / frameSize);
    const rmsValues = new Float32Array(frameCount);

    for (let f = 0; f < frameCount; f++) {
      const start = f * frameSize;
      const end = Math.min(mono.length, start + frameSize);
      let sumSq = 0;
      for (let i = start; i < end; i++) {
        const s = mono[i];
        sumSq += s * s;
      }
      rmsValues[f] = Math.sqrt(sumSq / Math.max(1, end - start));
    }

    // Estimate speech reference RMS using 95th percentile of frames
    const sorted = Array.from(rmsValues).sort((a, b) => a - b);
    const refRms = Math.max(sorted[Math.floor(sorted.length * 0.95)] || 0.01, 0.005);
    const thresholdRms = refRms * Math.pow(10, config.thresholdDb / 20);

    // Find speech/silence intervals
    const minSilenceFrames = Math.max(1, Math.round(config.minSilenceMs / frameMs));
    const rawSegments: Array<{ start: number; end: number }> = [];

    let inSpeech = false;
    let segStartFrame = 0;
    let silenceRun = 0;

    for (let f = 0; f < frameCount; f++) {
      const isSilent = rmsValues[f] < thresholdRms;
      if (!inSpeech) {
        if (!isSilent) {
          inSpeech = true;
          segStartFrame = f;
          silenceRun = 0;
        }
      } else {
        if (isSilent) {
          silenceRun++;
          if (silenceRun >= minSilenceFrames) {
            const segEndFrame = f - silenceRun + 1;
            rawSegments.push({
              start: (segStartFrame * frameMs) / 1000,
              end: Math.min(duration, (segEndFrame * frameMs) / 1000),
            });
            inSpeech = false;
            silenceRun = 0;
          }
        } else {
          silenceRun = 0;
        }
      }
    }

    if (inSpeech) {
      const segEndFrame = frameCount - silenceRun;
      rawSegments.push({
        start: (segStartFrame * frameMs) / 1000,
        end: Math.min(duration, (segEndFrame * frameMs) / 1000),
      });
    }

    // Fallback if entire file is detected as one block or silent
    if (rawSegments.length === 0) {
      return [
        {
          id: 'seg-0',
          index: 0,
          start: 0,
          end: Number(duration.toFixed(3)),
        },
      ];
    }

    // Merge tiny fragments shorter than minSegmentMs into nearest neighbor
    const minSegSec = config.minSegmentMs / 1000;
    const merged: Array<{ start: number; end: number }> = [];

    for (const seg of rawSegments) {
      if (merged.length === 0) {
        merged.push({ ...seg });
        continue;
      }
      const prev = merged[merged.length - 1];
      const prevLen = prev.end - prev.start;
      const curLen = seg.end - seg.start;

      if (prevLen < minSegSec || curLen < minSegSec) {
        // Merge into previous segment if gap is reasonable (< 2.5s), else keep separate
        if (seg.start - prev.end < 2.5) {
          prev.end = seg.end;
        } else {
          merged.push({ ...seg });
        }
      } else {
        merged.push({ ...seg });
      }
    }

    // Split overly long segments at their lowest smoothed-energy valley
    const maxSegSec = config.maxSegmentMs && config.maxSegmentMs > 0 ? config.maxSegmentMs / 1000 : 0;
    let balanced = merged;

    if (maxSegSec > 0 && merged.some((seg) => seg.end - seg.start > maxSegSec)) {
      const minPiece = Math.max(minSegSec, Math.min(2.0, maxSegSec * 0.3));
      // 5-frame (100ms) moving average RMS so we pick a genuine brief pause rather than a 20ms consonant dip
      const smoothRms = new Float32Array(frameCount);
      const radius = 2;
      for (let i = 0; i < frameCount; i++) {
        const lo = Math.max(0, i - radius);
        const hi = Math.min(frameCount, i + radius + 1);
        let sum = 0;
        for (let j = lo; j < hi; j++) sum += rmsValues[j];
        smoothRms[i] = sum / (hi - lo);
      }

      balanced = [];
      for (const seg of merged) {
        let curStart = seg.start;
        const segEnd = seg.end;

        while (segEnd - curStart > maxSegSec) {
          const remaining = segEnd - curStart;
          if (remaining < minPiece * 2) break;

          let winStart = curStart + Math.max(minPiece, Math.min(maxSegSec * 0.35, remaining * 0.35));
          let winEnd = Math.min(curStart + maxSegSec, segEnd - minPiece);
          if (winEnd <= winStart) {
            winStart = curStart + minPiece;
            winEnd = segEnd - minPiece;
          }

          const f0 = Math.max(0, Math.round((winStart * 1000) / frameMs));
          const f1 = Math.min(frameCount - 1, Math.round((winEnd * 1000) / frameMs));
          if (f1 <= f0) break;

          let bestFrame = f0;
          let bestVal = smoothRms[f0];
          for (let f = f0 + 1; f <= f1; f++) {
            if (smoothRms[f] < bestVal) {
              bestVal = smoothRms[f];
              bestFrame = f;
            }
          }

          const splitTime = (bestFrame * frameMs) / 1000;
          if (splitTime <= curStart + 0.05 || splitTime >= segEnd - 0.05) break;

          balanced.push({ start: curStart, end: splitTime });
          curStart = splitTime;
        }

        balanced.push({ start: curStart, end: segEnd });
      }
    }

    // Apply padding safely without overlapping adjacent segments
    const padSec = config.paddingMs / 1000;
    const padded: Segment[] = balanced.map((seg, i) => {
      const prevEnd = i > 0 ? balanced[i - 1].end : 0;
      const nextStart = i < balanced.length - 1 ? balanced[i + 1].start : duration;

      const maxLeft = i > 0 ? (prevEnd + seg.start) / 2 : 0;
      const maxRight = i < balanced.length - 1 ? (seg.end + nextStart) / 2 : duration;

      const start = Math.max(maxLeft, seg.start - padSec);
      const end = Math.min(maxRight, seg.end + padSec);

      return {
        id: `seg-${i}-${Math.round(start * 1000)}`,
        index: i,
        start: Number(start.toFixed(3)),
        end: Number(Math.max(start + 0.1, end).toFixed(3)),
      };
    });

    return padded;
  }
}

export const defaultSegmenter = new SilenceSegmenter();

/**
 * Merge segment at `index` with segment at `index + 1` (manual fine-tuning).
 */
export function mergeWithNextSegment(segments: Segment[], index: number): Segment[] {
  if (index < 0 || index >= segments.length - 1) return segments;
  const current = segments[index];
  const next = segments[index + 1];
  const combined: Segment = {
    ...current,
    end: next.end,
    text:
      current.text && next.text
        ? `${current.text} ${next.text}`
        : current.text || next.text,
  };

  const result = [
    ...segments.slice(0, index),
    combined,
    ...segments.slice(index + 2),
  ];

  return result.map((seg, idx) => ({ ...seg, index: idx }));
}
