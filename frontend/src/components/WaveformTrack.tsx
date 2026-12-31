"use client";

import React, { useCallback, useEffect, useRef } from "react";
import { formatTimecodePrecise } from "@/lib/api";

export interface WaveformTrackProps {
  peaks: number[];
  color: string;
  duration: number;
  zoom: number;
  mutedOrSilenced: boolean;
  onSeek: (seconds: number) => void;
  getCurrentTime: () => number;
  isPlaying: boolean;
  height?: number;
  scrollLeft?: number;
  onScrollChange?: (scrollLeft: number) => void;
  ariaLabel?: string;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(139, 92, 246, ${alpha})`;
}

function samplePeakAt(peaks: number[], normStart: number, normEnd: number): number {
  const len = peaks.length;
  if (len === 0) return 0;
  if (len === 1) return Math.max(0, Math.min(1, peaks[0] ?? 0));

  const exactIdx = normStart * (len - 1);
  const endIdx = normEnd * (len - 1);

  if (endIdx - exactIdx >= 1) {
    const i0 = Math.max(0, Math.floor(exactIdx));
    const i1 = Math.min(len - 1, Math.ceil(endIdx));
    let maxVal = 0;
    for (let i = i0; i <= i1; i++) {
      const v = peaks[i] ?? 0;
      if (v > maxVal) maxVal = v;
    }
    return Math.max(0, Math.min(1, maxVal));
  }

  // Smooth linear interpolation when zoomed in beyond native peak bin density
  const low = Math.max(0, Math.min(len - 1, Math.floor(exactIdx)));
  const high = Math.max(0, Math.min(len - 1, low + 1));
  const frac = exactIdx - low;
  const v0 = peaks[low] ?? 0;
  const v1 = peaks[high] ?? 0;
  return Math.max(0, Math.min(1, v0 + (v1 - v0) * frac));
}

export function WaveformTrack({
  peaks,
  color,
  duration,
  zoom,
  mutedOrSilenced,
  onSeek,
  getCurrentTime,
  isPlaying,
  height = 74,
  scrollLeft,
  onScrollChange,
  ariaLabel = "Forme d'onde audio interactive",
}: WaveformTrackProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);
  const playedFillRef = useRef<HTMLDivElement | null>(null);
  const hoverLineRef = useRef<HTMLDivElement | null>(null);
  const hoverLabelRef = useRef<HTMLSpanElement | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const ignoreNextScrollRef = useRef<boolean>(false);

  const clampedZoom = Math.max(1, Math.min(8, zoom || 1));

  const syncPlayheadDom = useCallback(() => {
    const stage = stageRef.current;
    const head = playheadRef.current;
    const fill = playedFillRef.current;
    if (!stage || !head || !fill) return;

    const currentSec = getCurrentTime();
    const ratio = duration > 0 ? Math.max(0, Math.min(1, currentSec / duration)) : 0;
    const stageWidth = stage.clientWidth;
    const x = ratio * stageWidth;

    head.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
    fill.style.width = `${x.toFixed(2)}px`;
  }, [duration, getCurrentTime]);

  const drawWaveform = useCallback(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const cssWidth = Math.max(1, stage.clientWidth);
    const cssHeight = Math.max(28, height);
    const rawDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    // Prevent exceeding browser maximum canvas backing store width (16384px) at 8x zoom
    const safeDpr = Math.min(rawDpr, 16000 / cssWidth);

    const pixelWidth = Math.max(1, Math.round(cssWidth * safeDpr));
    const pixelHeight = Math.max(1, Math.round(cssHeight * safeDpr));

    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pixelWidth, pixelHeight);
    ctx.scale(safeDpr, safeDpr);

    const midY = cssHeight / 2;
    const maxHalfAmp = Math.max(6, midY - 6);

    // Subtle studio zero-crossing center line
    ctx.fillStyle = mutedOrSilenced
      ? "rgba(148, 163, 184, 0.10)"
      : hexToRgba(color, 0.2);
    ctx.fillRect(0, midY - 0.5, cssWidth, 1);

    const barWidth = 2.2;
    const barGap = 1.5;
    const step = barWidth + barGap;
    const totalBars = Math.max(24, Math.floor(cssWidth / step));

    if (mutedOrSilenced) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.26)";
    } else {
      const grad = ctx.createLinearGradient(0, 4, 0, cssHeight - 4);
      grad.addColorStop(0, hexToRgba(color, 0.72));
      grad.addColorStop(0.5, color);
      grad.addColorStop(1, hexToRgba(color, 0.72));
      ctx.fillStyle = grad;
    }

    for (let i = 0; i < totalBars; i++) {
      const norm0 = i / totalBars;
      const norm1 = (i + 1) / totalBars;
      const amp = samplePeakAt(peaks, norm0, norm1);
      // Slight perceptual gamma curve so quiet details remain visible without distorting peaks
      const shaped = amp > 0 ? Math.pow(amp, 0.86) : 0;
      const halfBar = Math.max(1.1, shaped * maxHalfAmp);
      const x = i * step;
      const y = midY - halfBar;
      const h = halfBar * 2;

      ctx.beginPath();
      if (typeof ctx.roundRect === "function") {
        ctx.roundRect(x, y, barWidth, h, 1.1);
      } else {
        ctx.rect(x, y, barWidth, h);
      }
      ctx.fill();
    }

    syncPlayheadDom();
  }, [peaks, color, height, mutedOrSilenced, syncPlayheadDom]);

  // Redraw canvas on resize or prop updates
  useEffect(() => {
    drawWaveform();
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(() => {
      drawWaveform();
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [drawWaveform, clampedZoom]);

  // 60fps playhead loop via requestAnimationFrame (zero React re-renders!)
  useEffect(() => {
    syncPlayheadDom();
    if (!isPlaying) return;

    let rafId = 0;
    const tick = () => {
      syncPlayheadDom();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isPlaying, syncPlayheadDom]);

  // Instant playhead sync across all sibling tracks when seeking while paused
  useEffect(() => {
    const handleSync = () => syncPlayheadDom();
    window.addEventListener("stemora-time-sync", handleSync);
    return () => window.removeEventListener("stemora-time-sync", handleSync);
  }, [syncPlayheadDom]);

  // External horizontal scroll synchronization across multitrack lanes
  useEffect(() => {
    if (typeof scrollLeft !== "number" || !viewportRef.current) return;
    if (Math.abs(viewportRef.current.scrollLeft - scrollLeft) > 1) {
      ignoreNextScrollRef.current = true;
      viewportRef.current.scrollLeft = scrollLeft;
    }
  }, [scrollLeft]);

  const seekFromClientX = useCallback(
    (clientX: number) => {
      const stage = stageRef.current;
      if (!stage || duration <= 0) return;
      const rect = stage.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const targetSeconds = ratio * duration;
      onSeek(targetSeconds);
      window.dispatchEvent(new CustomEvent("stemora-time-sync"));
      syncPlayheadDom();
    },
    [duration, onSeek, syncPlayheadDom]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (duration <= 0) return;
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    seekFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (stage && hoverLineRef.current && hoverLabelRef.current && duration > 0) {
      const rect = stage.getBoundingClientRect();
      if (rect.width > 0) {
        const relX = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
        const hoverSec = (relX / rect.width) * duration;
        hoverLineRef.current.style.opacity = "1";
        hoverLineRef.current.style.transform = `translate3d(${relX.toFixed(1)}px, 0, 0)`;
        hoverLabelRef.current.textContent = formatTimecodePrecise(hoverSec);
      }
    }
    if (isDraggingRef.current) {
      seekFromClientX(e.clientX);
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if already released
      }
    }
  };

  const handlePointerLeave = () => {
    if (hoverLineRef.current) {
      hoverLineRef.current.style.opacity = "0";
    }
  };

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    if (ignoreNextScrollRef.current) {
      ignoreNextScrollRef.current = false;
      return;
    }
    onScrollChange?.(e.currentTarget.scrollLeft);
  };

  return (
    <div
      ref={viewportRef}
      onScroll={handleScroll}
      className="relative w-full overflow-x-auto overflow-y-hidden rounded-lg border border-white/[0.06] bg-[#0B0E17] transition-colors hover:border-white/[0.12]"
    >
      <div
        ref={stageRef}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={handlePointerLeave}
        onKeyDown={(e) => {
          if (duration <= 0) return;
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            onSeek(Math.max(0, getCurrentTime() - 2));
            window.dispatchEvent(new CustomEvent("stemora-time-sync"));
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            onSeek(Math.min(duration, getCurrentTime() + 2));
            window.dispatchEvent(new CustomEvent("stemora-time-sync"));
          }
        }}
        style={{
          width: `${clampedZoom * 100}%`,
          height: `${height}px`,
        }}
        className="relative cursor-pointer select-none touch-none"
      >
        {/* Subtle played-progress highlight tint updated via DOM ref */}
        <div
          ref={playedFillRef}
          style={{
            width: "0px",
            background: mutedOrSilenced
              ? "rgba(148, 163, 184, 0.05)"
              : `linear-gradient(90deg, ${hexToRgba(color, 0.06)} 0%, ${hexToRgba(color, 0.16)} 100%)`,
          }}
          className="pointer-events-none absolute inset-y-0 left-0 will-change-[width]"
        />

        {/* Crisp HiDPI Mirrored Bar Canvas */}
        <canvas
          ref={canvasRef}
          className={`block h-full w-full transition-opacity duration-150 ${
            mutedOrSilenced ? "opacity-60" : "opacity-100"
          }`}
        />

        {/* Hover scrub guide + floating timestamp */}
        <div
          ref={hoverLineRef}
          style={{ opacity: 0 }}
          className="pointer-events-none absolute inset-y-0 left-0 z-10 w-px bg-white/30 transition-opacity duration-75 will-change-transform"
        >
          <span
            ref={hoverLabelRef}
            className="absolute left-1.5 top-1 rounded bg-[#111522]/95 px-1.5 py-0.5 font-mono text-[10px] text-[#F8FAFC] shadow ring-1 ring-white/10"
          >
            00:00.0
          </span>
        </div>

        {/* 60fps Hardware-Accelerated Playhead Cursor */}
        <div
          ref={playheadRef}
          style={{
            transform: "translate3d(0px, 0, 0)",
            boxShadow: "0 0 10px rgba(34, 211, 238, 0.85)",
          }}
          className="pointer-events-none absolute inset-y-0 left-0 z-20 w-[2px] bg-[#F8FAFC] will-change-transform"
        >
          <div className="absolute -left-[4px] top-0 h-2.5 w-2.5 rotate-45 rounded-[1px] bg-[#22D3EE]" />
        </div>
      </div>
    </div>
  );
}
