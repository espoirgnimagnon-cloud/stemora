"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Drum,
  Guitar,
  Headphones,
  Loader2,
  Mic,
  Music,
  Pause,
  Piano,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Users,
  Volume2,
  VolumeX,
  Waves,
  ZoomIn,
} from "lucide-react";
import {
  apiFetch,
  downloadAuthenticatedBlob,
  formatBytes,
  formatTimecodePrecise,
  JobResultsPayload,
  JobStatus,
  resolveBackendUrl,
  StemResult,
} from "@/lib/api";
import { SynchronizedMultitrackEngine, TrackControlState } from "@/lib/multitrackEngine";
import { WaveformTrack } from "@/components/WaveformTrack";

const ICONS: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  mic: Mic,
  users: Users,
  music: Music,
  piano: Piano,
  guitar: Guitar,
  waves: Waves,
  drum: Drum,
  sparkles: Sparkles,
};

type ExportFmt = "wav" | "flac" | "mp3";

export default function StudioProjectPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id;

  const [job, setJob] = useState<JobStatus | null>(null);
  const [payload, setPayload] = useState<JobResultsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [loadProgress, setLoadProgress] = useState({ loaded: 0, total: 0 });
  const [ready, setReady] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [masterVolume, setMasterVolume] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [abOriginal, setAbOriginal] = useState(false);
  const [hasOriginal, setHasOriginal] = useState(false);
  const [exportFmt, setExportFmt] = useState<ExportFmt>("wav");
  const [trackStates, setTrackStates] = useState<Record<string, TrackControlState>>({});
  const [downloading, setDownloading] = useState<string | null>(null);

  const engineRef = useRef<SynchronizedMultitrackEngine | null>(null);
  const timeLabelRef = useRef<HTMLSpanElement | null>(null);
  const scrubRef = useRef<HTMLInputElement | null>(null);

  // 1. Poll job until completed, then fetch results
  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const tick = async () => {
      try {
        const status = await apiFetch<JobStatus>(`/api/jobs/${id}`);
        if (cancelled) return;
        setJob(status);
        if (status.status === "completed") {
          const res = await apiFetch<JobResultsPayload>(`/api/jobs/${id}/results`);
          if (cancelled) return;
          setPayload(res);
          setExportFmt(res.job.export_format);
          return;
        }
        if (status.status === "failed" || status.status === "cancelled") {
          setError(status.error_message || "Le traitement a échoué.");
          return;
        }
        timer = setTimeout(tick, 1200);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Projet introuvable.");
      }
    };
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [id]);

  // 2. Load stems into synchronized Web Audio engine
  useEffect(() => {
    if (!payload) return;
    const engine = new SynchronizedMultitrackEngine();
    engineRef.current = engine;
    setLoadingAudio(true);
    setReady(false);

    const stems = payload.results.stems.map((s) => ({ id: s.id, url: resolveBackendUrl(s.stream_url) }));
    const original = payload.results.original_stream_url
      ? resolveBackendUrl(payload.results.original_stream_url)
      : undefined;

    engine
      .loadStems(stems, original, (loaded, total) => setLoadProgress({ loaded, total }))
      .then((dur) => {
        setDuration(dur);
        setTrackStates(engine.getAllTrackStates());
        setHasOriginal(engine.hasOriginalReference());
        setReady(true);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Échec du chargement audio."))
      .finally(() => setLoadingAudio(false));

    engine.setOnEnded(() => setIsPlaying(false));
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [payload]);

  // 3. rAF transport clock (no React re-render per frame)
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const eng = engineRef.current;
      if (eng) {
        const t = eng.getCurrentTime();
        if (timeLabelRef.current) timeLabelRef.current.textContent = formatTimecodePrecise(t);
        if (scrubRef.current && document.activeElement !== scrubRef.current) {
          scrubRef.current.value = String(t);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const getCurrentTime = useCallback(() => engineRef.current?.getCurrentTime() ?? 0, []);

  const togglePlay = useCallback(async () => {
    const eng = engineRef.current;
    if (!eng || !ready) return;
    if (eng.getIsPlaying()) {
      eng.pause();
      setIsPlaying(false);
    } else {
      await eng.play();
      setIsPlaying(true);
    }
  }, [ready]);

  const stop = useCallback(() => {
    engineRef.current?.stop();
    setIsPlaying(false);
  }, []);

  const seek = useCallback((sec: number) => {
    engineRef.current?.seek(sec);
  }, []);

  const patchTrack = (stemId: string, patch: Partial<TrackControlState>) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.setTrackState(stemId, patch);
    setTrackStates(eng.getAllTrackStates());
  };

  const toggleSolo = (stemId: string) => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.soloSingleTrack(stemId);
    setTrackStates(eng.getAllTrackStates());
  };

  const resetMix = () => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.resetAllTracks();
    eng.setMasterVolume(1);
    setMasterVolume(1);
    setAbOriginal(false);
    setTrackStates(eng.getAllTrackStates());
  };

  const toggleAB = () => {
    const eng = engineRef.current;
    if (!eng) return;
    setAbOriginal(eng.setABOriginalMode(!abOriginal));
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        void togglePlay();
      } else if (e.key === "Home") {
        seek(0);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, seek]);

  const handleDownload = async (stem?: StemResult) => {
    if (!id) return;
    const key = stem ? stem.id : "zip";
    setDownloading(key);
    try {
      if (stem) {
        await downloadAuthenticatedBlob(
          `/api/jobs/${id}/download?stem=${stem.id}&format=${exportFmt}`,
          `${stem.id}.${exportFmt}`
        );
      } else {
        await downloadAuthenticatedBlob(`/api/jobs/${id}/download?format=${exportFmt}`, `STEMORA_EXPORT.zip`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Échec du téléchargement.");
    } finally {
      setDownloading(null);
    }
  };

  const anySolo = useMemo(() => Object.values(trackStates).some((s) => s.solo), [trackStates]);

  const rulerMarks = useMemo(() => {
    if (!duration) return [];
    const step = duration > 240 ? 30 : duration > 60 ? 10 : duration > 20 ? 5 : 1;
    const marks: number[] = [];
    for (let t = 0; t <= duration; t += step) marks.push(t);
    return marks;
  }, [duration]);

  // ---------- Render states ----------
  if (error && !payload) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-20 text-center">
        <AlertTriangle className="mx-auto h-10 w-10 text-[#EF4444]" />
        <h1 className="mt-4 text-xl font-semibold">Impossible d&apos;ouvrir ce projet</h1>
        <p className="mt-2 text-sm text-[#94A3B8]">{error}</p>
        <Link href="/studio" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#8B5CF6] px-4 py-2 text-sm font-semibold">
          <ArrowLeft className="h-4 w-4" /> Retour au studio
        </Link>
      </div>
    );
  }

  if (!payload) {
    const pct = job?.progress ?? 0;
    return (
      <div className="mx-auto max-w-2xl px-4 py-20">
        <div className="rounded-2xl border border-white/10 bg-[#171D2B] p-8">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-[#22D3EE]" />
            <h1 className="text-lg font-semibold">
              {job ? (job.status === "queued" ? "En file d'attente" : "Séparation en cours") : "Chargement du projet..."}
            </h1>
          </div>
          {job && (
            <>
              <p className="mt-2 text-sm text-[#94A3B8]">{job.stage_message}</p>
              <div className="mt-5 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all duration-500"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <p className="mt-2 font-mono text-xs text-[#94A3B8]">{pct.toFixed(1)} % — progression réelle du serveur</p>
            </>
          )}
        </div>
      </div>
    );
  }

  const res = payload.results;

  return (
    <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/dashboard" className="inline-flex items-center gap-1 text-xs text-[#94A3B8] hover:text-[#F8FAFC]">
            <ArrowLeft className="h-3.5 w-3.5" /> Mes projets
          </Link>
          <h1 className="mt-1 truncate text-2xl font-bold">{payload.job.title}</h1>
          <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
            <span className="rounded-md bg-[#8B5CF6]/15 px-2 py-0.5 font-medium text-[#A78BFA]">{res.model_used}</span>
            {res.vocal_cascade_used && (
              <span className="rounded-md bg-[#EC4899]/15 px-2 py-0.5 font-medium text-[#EC4899]">Cascade MDX-Net</span>
            )}
            <span className="rounded-md bg-white/5 px-2 py-0.5 font-mono text-[#94A3B8]">
              {res.output_sample_rate} Hz • {res.stems.length} pistes • {res.device.toUpperCase()}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={exportFmt}
            onChange={(e) => setExportFmt(e.target.value as ExportFmt)}
            className="rounded-lg border border-white/10 bg-[#111522] px-3 py-2 text-sm"
            aria-label="Format d'export"
          >
            <option value="wav">WAV</option>
            <option value="flac">FLAC</option>
            <option value="mp3">MP3 320k</option>
          </select>
          <button
            onClick={() => handleDownload()}
            disabled={downloading !== null}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-4 py-2 text-sm font-semibold disabled:opacity-60"
          >
            {downloading === "zip" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Télécharger tout (ZIP)
          </button>
        </div>
      </div>

      {res.limitations_notice && (
        <p className="mt-4 rounded-xl border border-[#22D3EE]/20 bg-[#22D3EE]/5 px-4 py-2.5 text-xs text-[#94A3B8]">
          <span className="font-semibold text-[#22D3EE]">Note technique : </span>
          {res.limitations_notice}
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-[#EF4444]/10 px-3 py-2 text-sm text-[#EF4444]">{error}</p>}

      {/* Transport */}
      <div className="sticky top-16 z-30 mt-5 rounded-2xl border border-white/10 bg-[#111522]/95 p-3 backdrop-blur sm:p-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            onClick={() => void togglePlay()}
            disabled={!ready}
            aria-label={isPlaying ? "Pause" : "Lecture"}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-[#8B5CF6] shadow-lg shadow-[#8B5CF6]/30 disabled:opacity-50"
          >
            {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="ml-0.5 h-5 w-5" />}
          </button>
          <button
            onClick={stop}
            disabled={!ready}
            aria-label="Stop"
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-[#171D2B] disabled:opacity-50"
          >
            <Square className="h-4 w-4" />
          </button>
          <div className="font-mono text-sm tabular-nums">
            <span ref={timeLabelRef} className="text-[#22D3EE]">00:00.0</span>
            <span className="text-[#94A3B8]"> / {formatTimecodePrecise(duration)}</span>
          </div>

          <input
            ref={scrubRef}
            type="range"
            min={0}
            max={duration || 1}
            step={0.01}
            defaultValue={0}
            onChange={(e) => seek(parseFloat(e.target.value))}
            disabled={!ready}
            className="studio-slider order-last w-full sm:order-none sm:flex-1"
            aria-label="Position de lecture"
          />

          <div className="flex items-center gap-2">
            <Volume2 className="h-4 w-4 text-[#94A3B8]" />
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={masterVolume}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setMasterVolume(v);
                engineRef.current?.setMasterVolume(v);
              }}
              className="studio-slider w-24"
              aria-label="Volume général"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#171D2B] p-1">
            <ZoomIn className="ml-1 h-3.5 w-3.5 text-[#94A3B8]" />
            {[1, 2, 4, 8].map((z) => (
              <button
                key={z}
                onClick={() => setZoom(z)}
                className={`rounded px-2 py-0.5 text-xs font-medium ${zoom === z ? "bg-[#8B5CF6] text-white" : "text-[#94A3B8]"}`}
              >
                {z}x
              </button>
            ))}
          </div>

          {hasOriginal && (
            <button
              onClick={toggleAB}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium ${
                abOriginal ? "border-[#F59E0B]/50 bg-[#F59E0B]/15 text-[#F59E0B]" : "border-white/10 bg-[#171D2B] text-[#94A3B8]"
              }`}
              title="Comparer avec le morceau original"
            >
              <Headphones className="h-3.5 w-3.5" />
              {abOriginal ? "A/B : Original" : "A/B : Stems"}
            </button>
          )}

          <button
            onClick={resetMix}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#171D2B] px-3 py-1.5 text-xs text-[#94A3B8] hover:text-[#F8FAFC]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Réinitialiser
          </button>
        </div>

        {loadingAudio && (
          <p className="mt-3 flex items-center gap-2 text-xs text-[#94A3B8]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Décodage des pistes dans le moteur Web Audio ({loadProgress.loaded}/{loadProgress.total})...
          </p>
        )}
      </div>

      {/* Timeline ruler */}
      <div className="mt-4 hidden pl-0 md:block md:pl-[300px]">
        <div className="relative h-5 overflow-hidden" style={{ width: "100%" }}>
          {zoom === 1 &&
            rulerMarks.map((t) => (
              <span
                key={t}
                className="absolute top-0 -translate-x-1/2 font-mono text-[10px] text-[#94A3B8]"
                style={{ left: `${(t / (duration || 1)) * 100}%` }}
              >
                {Math.floor(t / 60)}:{String(Math.floor(t % 60)).padStart(2, "0")}
              </span>
            ))}
        </div>
      </div>

      {/* Tracks */}
      <div className="mt-2 space-y-2">
        {res.stems.map((stem) => {
          const st = trackStates[stem.id] || { id: stem.id, volume: 1, muted: false, solo: false, pan: 0 };
          const silenced = abOriginal || st.muted || (anySolo && !st.solo);
          const Icon = ICONS[stem.icon] || Music;
          return (
            <div
              key={stem.id}
              className={`flex flex-col gap-3 rounded-2xl border bg-[#171D2B] p-3 transition md:flex-row md:items-center ${
                silenced ? "border-white/5 opacity-70" : "border-white/10"
              }`}
            >
              <div className="flex w-full shrink-0 flex-col gap-2 md:w-[285px]">
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-xl"
                    style={{ backgroundColor: `${stem.color}22`, border: `1px solid ${stem.color}55` }}
                  >
                    <Icon className="h-4.5 w-4.5" style={{ color: stem.color }} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{stem.name}</p>
                    <p className="font-mono text-[10px] text-[#94A3B8]">
                      pk {stem.peak_dbfs} dB • rms {stem.rms_dbfs} dB • {formatBytes(stem.size_bytes)}
                    </p>
                  </div>
                  <button
                    onClick={() => toggleSolo(stem.id)}
                    title="Solo"
                    className={`h-7 w-7 rounded-md text-xs font-bold ${
                      st.solo ? "bg-[#F59E0B] text-[#090B12]" : "border border-white/10 text-[#94A3B8]"
                    }`}
                  >
                    S
                  </button>
                  <button
                    onClick={() => patchTrack(stem.id, { muted: !st.muted })}
                    title="Mute"
                    className={`flex h-7 w-7 items-center justify-center rounded-md ${
                      st.muted ? "bg-[#EF4444] text-white" : "border border-white/10 text-[#94A3B8]"
                    }`}
                  >
                    {st.muted ? <VolumeX className="h-3.5 w-3.5" /> : <span className="text-xs font-bold">M</span>}
                  </button>
                  <button
                    onClick={() => handleDownload(stem)}
                    title={`Télécharger ${stem.name}`}
                    disabled={downloading !== null}
                    className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 text-[#94A3B8] hover:text-[#22D3EE]"
                  >
                    {downloading === stem.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex items-center gap-1.5 text-[10px] text-[#94A3B8]">
                    Vol
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.01}
                      value={st.volume}
                      onChange={(e) => patchTrack(stem.id, { volume: parseFloat(e.target.value) })}
                      className="studio-slider w-full"
                      aria-label={`Volume ${stem.name}`}
                    />
                    <span className="w-8 font-mono">{Math.round(st.volume * 100)}%</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-[10px] text-[#94A3B8]">
                    Pan
                    <input
                      type="range"
                      min={-1}
                      max={1}
                      step={0.01}
                      value={st.pan}
                      onChange={(e) => patchTrack(stem.id, { pan: parseFloat(e.target.value) })}
                      onDoubleClick={() => patchTrack(stem.id, { pan: 0 })}
                      className="studio-slider w-full"
                      aria-label={`Panoramique ${stem.name}`}
                    />
                    <span className="w-6 font-mono">
                      {Math.abs(st.pan) < 0.02 ? "C" : st.pan < 0 ? `L${Math.round(-st.pan * 100)}` : `R${Math.round(st.pan * 100)}`}
                    </span>
                  </label>
                </div>
              </div>
              <div className="min-w-0 flex-1">
                <WaveformTrack
                  peaks={stem.peaks}
                  color={stem.color}
                  duration={duration || stem.duration_seconds}
                  zoom={zoom}
                  mutedOrSilenced={silenced}
                  onSeek={seek}
                  getCurrentTime={getCurrentTime}
                  isPlaying={isPlaying}
                  height={64}
                  ariaLabel={`Forme d'onde ${stem.name}`}
                />
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-6 text-center text-xs text-[#94A3B8]">
        Raccourcis : <kbd className="rounded bg-white/10 px-1.5 font-mono">Espace</kbd> lecture/pause •{" "}
        <kbd className="rounded bg-white/10 px-1.5 font-mono">Origine</kbd> retour au début • Double-clic sur Pan = centre.
        Les fichiers expirent automatiquement le {new Date(payload.job.expires_at * 1000).toLocaleString("fr-FR")}.
      </p>
    </div>
  );
}
