import React, { useEffect, useRef } from 'react';
import { PracticeMode, Segment } from '../types';

interface WaveformViewProps {
  peaks: number[];
  duration: number;
  segments: Segment[];
  currentIndex: number;
  currentTime: number;
  mode: PracticeMode;
  onSelectSegment: (index: number) => void;
}

export const WaveformView: React.FC<WaveformViewProps> = ({
  peaks,
  duration,
  segments,
  currentIndex,
  currentTime,
  mode,
  onSelectSegment,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || duration <= 0) return;

    const dpr = window.devicePixelRatio || 1;
    const width = container.clientWidth;
    const height = 68;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);

    const activeSeg = segments[currentIndex];
    const accentBg =
      mode === 'shadowing'
        ? 'rgba(16, 185, 129, 0.22)'
        : mode === 'full'
          ? 'rgba(14, 165, 233, 0.22)'
          : 'rgba(99, 102, 241, 0.25)';
    const accentBar =
      mode === 'shadowing' ? '#34d399' : mode === 'full' ? '#38bdf8' : '#818cf8';
    const accentCursor =
      mode === 'shadowing' ? '#10b981' : mode === 'full' ? '#0ea5e9' : '#a5b4fc';

    // Highlight active segment region
    if (activeSeg) {
      const x1 = (activeSeg.start / duration) * width;
      const x2 = (activeSeg.end / duration) * width;
      ctx.fillStyle = accentBg;
      ctx.fillRect(x1, 0, Math.max(2, x2 - x1), height);
    }

    // Draw segment boundary lines
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    for (let i = 1; i < segments.length; i++) {
      const x = (segments[i].start / duration) * width;
      ctx.beginPath();
      ctx.moveTo(x, 6);
      ctx.lineTo(x, height - 6);
      ctx.stroke();
    }

    // Draw waveform bars
    const count = peaks.length || 1;
    const step = width / count;
    const barW = Math.max(1.5, step * 0.65);
    const midY = height / 2;

    for (let i = 0; i < count; i++) {
      const t = ((i + 0.5) / count) * duration;
      const isInActive =
        activeSeg != null && t >= activeSeg.start && t <= activeSeg.end;
      const amp = Math.max(0.06, peaks[i] || 0);
      const barH = amp * (height - 14);
      ctx.fillStyle = isInActive ? accentBar : 'rgba(148, 163, 184, 0.42)';
      const x = i * step;
      ctx.fillRect(x, midY - barH / 2, barW, barH);
    }

    // Draw playhead cursor
    const playX = Math.max(0, Math.min(width, (currentTime / duration) * width));
    ctx.fillStyle = accentCursor;
    ctx.fillRect(playX - 1, 0, 2, height);
  }, [peaks, duration, segments, currentIndex, currentTime, mode]);

  const handleTap = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || duration <= 0 || segments.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const tapTime = ratio * duration;

    // Find segment containing tapTime, or nearest segment
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (tapTime >= seg.start && tapTime <= seg.end) {
        bestIdx = i;
        break;
      }
      const dist = Math.min(Math.abs(tapTime - seg.start), Math.abs(tapTime - seg.end));
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    onSelectSegment(bestIdx);
  };

  return (
    <div
      ref={containerRef}
      className="w-full overflow-hidden rounded-xl border border-slate-800 bg-slate-900/80 px-1 py-1"
    >
      <canvas
        ref={canvasRef}
        onClick={handleTap}
        className="block w-full cursor-pointer touch-manipulation"
        title="點擊波形圖跳至指定句子"
      />
    </div>
  );
};
