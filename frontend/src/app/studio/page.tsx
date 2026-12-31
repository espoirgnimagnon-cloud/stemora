"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Drum,
  FileAudio,
  Guitar,
  Info,
  Layers,
  Loader2,
  Mic,
  Music,
  Pause,
  Piano,
  Play,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Users,
  Wand2,
  Waves,
  XCircle,
} from "lucide-react";
import {
  apiFetch,
  formatBytes,
  formatDuration,
  getStoredUser,
  JobStatus,
  PlatformConfig,
  uploadWithProgress,
} from "@/lib/api";

const ACCEPTED_EXTENSIONS = [".mp3", ".wav", ".flac", ".m4a", ".aac", ".ogg"] as const;

interface StemOption {
  id: string;
  label: string;
  subtitle: string;
  color: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const FAST_STEM_OPTIONS: StemOption[] = [
  { id: "vocals", label: "Voix", subtitle: "Ligne vocale complète", color: "#8B5CF6", Icon: Mic },
  { id: "instrumental", label: "Instrumental", subtitle: "Accompagnement sans voix", color: "#14B8A6", Icon: Music },
  { id: "drums", label: "Batterie", subtitle: "Percussions & kit complet", color: "#10B981", Icon: Drum },
  { id: "bass", label: "Basse", subtitle: "Basse électrique & sub", color: "#F59E0B", Icon: Waves },
  { id: "other", label: "Autres instruments", subtitle: "Claviers, guitares, synthés", color: "#6366F1", Icon: Sparkles },
];

const DETAILED_STEM_OPTIONS: StemOption[] = [
  { id: "vocals", label: "Voix", subtitle: "Voix complète ou Lead + Chœurs", color: "#8B5CF6", Icon: Mic },
  { id: "piano", label: "Piano", subtitle: "Piano acoustique & électrique", color: "#22D3EE", Icon: Piano },
  { id: "guitar", label: "Guitare", subtitle: "Guitares acoustiques & lead", color: "#F97316", Icon: Guitar },
  { id: "bass", label: "Basse", subtitle: "Ligne de basse isolée", color: "#F59E0B", Icon: Waves },
  { id: "drums", label: "Batterie", subtitle: "Batterie & transitoires", color: "#10B981", Icon: Drum },
  { id: "other", label: "Autres instruments", subtitle: "Nappes, cordes, effets", color: "#6366F1", Icon: Sparkles },
];

type WorkflowPhase = "idle" | "uploading" | "queued" | "processing" | "completed" | "failed" | "cancelled";

export default function StudioUploadPage() {
  const router = useRouter();

  // Platform configuration & user defaults
  const [platformCfg, setPlatformCfg] = useState<PlatformConfig | null>(null);
  const [recentJobs, setRecentJobs] = useState<JobStatus[]>([]);

  // File & local inspection state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [localDuration, setLocalDuration] = useState<number>(0);
  const [previewPlaying, setPreviewPlaying] = useState<boolean>(false);
  const [previewTime, setPreviewTime] = useState<number>(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);

  // Separation Mode & Stems state (Section 7.B)
  const [mode, setMode] = useState<"fast" | "detailed">("fast");
  const [fastStems, setFastStems] = useState<string[]>([
    "vocals",
    "instrumental",
    "drums",
    "bass",
    "other",
  ]);
  const [detailedStems, setDetailedStems] = useState<string[]>([
    "vocals",
    "piano",
    "guitar",
    "bass",
    "drums",
    "other",
  ]);
  const [enableVocalCascade, setEnableVocalCascade] = useState<boolean>(false);

  // Collapsible Advanced Options (Section 7.C)
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(false);
  const [modelName, setModelName] = useState<"htdemucs" | "htdemucs_6s" | "htdemucs_ft">("htdemucs");
  const [exportFormat, setExportFormat] = useState<"wav" | "flac" | "mp3">("wav");
  const [sampleRateChoice, setSampleRateChoice] = useState<"original" | "44100" | "48000">("original");
  const [bitDepth, setBitDepth] = useState<16 | 24>(16);
  const [preserveStereo, setPreserveStereo] = useState<boolean>(true);

  // Execution & Live Job Polling state
  const [phase, setPhase] = useState<WorkflowPhase>("idle");
  const [uploadPct, setUploadPct] = useState<number>(0);
  const [activeJob, setActiveJob] = useState<JobStatus | null>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState<boolean>(false);

  const pollTimerRef = useRef<number | null>(null);

  // Load user preferences, platform config, and recent completed jobs
  useEffect(() => {
    const user = getStoredUser();
    if (user) {
      if (user.default_export_format) {
        setExportFormat(user.default_export_format);
      }
      if (user.default_sample_rate === 44100) {
        setSampleRateChoice("44100");
      } else if (user.default_sample_rate === 48000) {
        setSampleRateChoice("48000");
      }
    }

    apiFetch<PlatformConfig>("/api/config")
      .then((cfg) => setPlatformCfg(cfg))
      .catch(() => {
        // Non-blocking if backend not reachable yet
      });

    apiFetch<{ jobs: JobStatus[] }>("/api/jobs")
      .then((res) => {
        if (Array.isArray(res.jobs)) {
          setRecentJobs(res.jobs.filter((j) => j.status === "completed").slice(0, 3));
        }
      })
      .catch(() => {
        // Ignore
      });
  }, []);

  // Cleanup preview blob URL & polling interval on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleModeSelect = (targetMode: "fast" | "detailed") => {
    setMode(targetMode);
    if (targetMode === "fast") {
      if (modelName === "htdemucs_6s") {
        setModelName("htdemucs");
      }
      setEnableVocalCascade(false);
    } else {
      setModelName("htdemucs_6s");
    }
  };

  const handleAdvancedModelChange = (nextModel: "htdemucs" | "htdemucs_6s" | "htdemucs_ft") => {
    setModelName(nextModel);
    if (nextModel === "htdemucs_6s") {
      setMode("detailed");
    } else {
      setMode("fast");
      setEnableVocalCascade(false);
    }
  };

  const validateAndAcceptFile = useCallback(
    (file: File) => {
      setFileError(null);
      setExecError(null);

      const lower = file.name.toLowerCase();
      const dotIdx = lower.lastIndexOf(".");
      const ext = dotIdx >= 0 ? lower.slice(dotIdx) : "";

      if (!ACCEPTED_EXTENSIONS.includes(ext as (typeof ACCEPTED_EXTENSIONS)[number])) {
        setFileError(
          `Format « ${ext || "inconnu"} » non pris en charge. Formats acceptés : MP3, WAV, FLAC, M4A, AAC, OGG.`
        );
        return;
      }

      if (file.size <= 0) {
        setFileError("Le fichier sélectionné est vide (0 octet).");
        return;
      }

      const maxMb = platformCfg?.tiers?.free?.max_file_size_mb ?? 180;
      const user = getStoredUser();
      const tierMaxMb =
        (user?.tier && platformCfg?.tiers?.[user.tier]?.max_file_size_mb) || maxMb;

      if (file.size > tierMaxMb * 1024 * 1024) {
        setFileError(
          `Ce fichier (${formatBytes(file.size)}) dépasse la limite autorisée de ${tierMaxMb} Mo pour votre session.`
        );
        return;
      }

      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }
      setPreviewPlaying(false);
      setPreviewTime(0);
      setLocalDuration(0);

      const nextUrl = URL.createObjectURL(file);
      setSelectedFile(file);
      setPreviewUrl(nextUrl);
      setPhase("idle");
      setActiveJob(null);
    },
    [platformCfg]
  );

  const handleRemoveFile = () => {
    if (audioPreviewRef.current) {
      audioPreviewRef.current.pause();
    }
    setPreviewPlaying(false);
    setPreviewTime(0);
    setLocalDuration(0);
    setSelectedFile(null);
    setPreviewUrl(null);
    setFileError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const toggleFastStem = (stemId: string) => {
    setFastStems((prev) => {
      if (prev.includes(stemId)) {
        if (prev.length <= 1) return prev;
        return prev.filter((s) => s !== stemId);
      }
      return [...prev, stemId];
    });
  };

  const toggleDetailedStem = (stemId: string) => {
    setDetailedStems((prev) => {
      if (prev.includes(stemId)) {
        if (prev.length <= 1) return prev;
        if (stemId === "vocals") {
          setEnableVocalCascade(false);
        }
        return prev.filter((s) => s !== stemId);
      }
      return [...prev, stemId];
    });
  };

  const handleToggleVocalCascade = (checked: boolean) => {
    setEnableVocalCascade(checked);
    if (checked && !detailedStems.includes("vocals")) {
      setDetailedStems((prev) => ["vocals", ...prev]);
    }
  };

  const fileExtensionBadge = useMemo(() => {
    if (!selectedFile) return "";
    const parts = selectedFile.name.split(".");
    return parts.length > 1 ? parts[parts.length - 1].toUpperCase() : "AUDIO";
  }, [selectedFile]);

  const effectiveRequestedStems = useMemo(() => {
    if (mode === "fast") {
      return fastStems;
    }
    if (!enableVocalCascade) {
      return detailedStems;
    }
    // Expand "vocals" into ["lead_vocals", "backing_vocals"] so backend filter emits both cascaded stems cleanly
    const expanded: string[] = [];
    for (const s of detailedStems) {
      if (s === "vocals") {
        expanded.push("lead_vocals", "backing_vocals");
      } else {
        expanded.push(s);
      }
    }
    return expanded;
  }, [mode, fastStems, detailedStems, enableVocalCascade]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const startJobPolling = useCallback(
    (jobId: string) => {
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        try {
          const latest = await apiFetch<JobStatus>(`/api/jobs/${jobId}`);
          setActiveJob(latest);

          if (latest.status === "queued") {
            setPhase("queued");
          } else if (latest.status === "processing") {
            setPhase("processing");
          } else if (latest.status === "completed") {
            stopPolling();
            setPhase("completed");
            router.push(`/studio/${latest.id}`);
          } else if (latest.status === "failed") {
            stopPolling();
            setPhase("failed");
            setExecError(
              latest.error_message || "Une erreur est survenue pendant la séparation neuronale."
            );
          } else if (latest.status === "cancelled") {
            stopPolling();
            setPhase("cancelled");
          }
        } catch (err) {
          // Keep polling across transient network hiccups unless job was deleted
          const msg = err instanceof Error ? err.message : "";
          if (msg.includes("404") || msg.includes("introuvable")) {
            stopPolling();
            setPhase("failed");
            setExecError("La session de traitement est introuvable ou a expiré.");
          }
        }
      }, 1200);
    },
    [router, stopPolling]
  );

  const handleLaunchSeparation = async () => {
    if (!selectedFile) {
      setFileError("Veuillez sélectionner un fichier audio avant de lancer la séparation.");
      return;
    }

    if (audioPreviewRef.current && !audioPreviewRef.current.paused) {
      audioPreviewRef.current.pause();
      setPreviewPlaying(false);
    }

    setExecError(null);
    setFileError(null);
    setUploadPct(0);
    setPhase("uploading");

    const formData = new FormData();
    formData.append("file", selectedFile);
    formData.append("mode", mode);
    formData.append("model_name", modelName);
    formData.append("requested_stems", JSON.stringify(effectiveRequestedStems));
    formData.append(
      "enable_vocal_cascade",
      mode === "detailed" && enableVocalCascade ? "true" : "false"
    );
    formData.append("export_format", exportFormat);
    if (sampleRateChoice !== "original") {
      formData.append("output_sample_rate", sampleRateChoice);
    }
    formData.append("bit_depth", String(bitDepth));
    formData.append("preserve_stereo", preserveStereo ? "true" : "false");

    try {
      const createdJob = await uploadWithProgress<JobStatus>(
        "/api/separate",
        formData,
        (pct) => setUploadPct(pct)
      );
      setActiveJob(createdJob);
      setPhase(createdJob.status === "processing" ? "processing" : "queued");
      startJobPolling(createdJob.id);
    } catch (err) {
      setPhase("failed");
      setExecError(
        err instanceof Error
          ? err.message
          : "Impossible de lancer la séparation. Vérifiez la connexion au serveur audio."
      );
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob || isCancelling) return;
    setIsCancelling(true);
    stopPolling();
    try {
      await apiFetch<{ deleted: boolean }>(`/api/jobs/${activeJob.id}`, {
        method: "DELETE",
      });
      setPhase("cancelled");
      setActiveJob(null);
    } catch (err) {
      setExecError(
        err instanceof Error ? err.message : "Échec de l'annulation du traitement."
      );
    } finally {
      setIsCancelling(false);
    }
  };

  const isBusy = phase === "uploading" || phase === "queued" || phase === "processing";

  return (
    <div className="min-h-screen bg-[#090B12] bg-studio-glow pb-20 pt-8 text-[#F8FAFC]">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        {/* Studio Header */}
        <div className="mb-8 flex flex-col justify-between gap-4 border-b border-white/[0.07] pb-6 sm:flex-row sm:items-end">
          <div>
            <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-[#8B5CF6]/30 bg-[#8B5CF6]/10 px-3 py-1 text-xs font-medium text-[#A78BFA]">
              <Wand2 className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span>Studio IA Multipiste • Zéro dérive temporelle</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-[#F8FAFC] sm:text-3xl">
              Studio de Séparation Musicale
            </h1>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Importez un titre complet pour isoler ses pistes instrumentales et vocales avec HTDemucs v4 et MDX-Net ONNX.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {platformCfg && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111522] px-3 py-1.5 font-mono text-xs text-[#94A3B8]">
                <Cpu className="h-3.5 w-3.5 text-[#22D3EE]" />
                Moteur : {platformCfg.device.toUpperCase()} ({platformCfg.worker_mode})
              </span>
            )}
            <Link
              href="/tools"
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#171D2B] px-3.5 py-1.5 text-xs font-medium text-[#F8FAFC] transition hover:border-[#8B5CF6]/50 hover:bg-[#1E2638]"
            >
              <Sliders className="h-3.5 w-3.5 text-[#A78BFA]" />
              9 Outils Audio DSP
            </Link>
          </div>
        </div>

        {/* STEP 1: Drag & Drop Upload or Inspected File Card */}
        <section className="mb-8">
          {!selectedFile ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragOver(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragOver(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDragOver(false);
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) validateAndAcceptFile(dropped);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-all sm:p-14 ${
                isDragOver
                  ? "border-[#22D3EE] bg-[#22D3EE]/[0.07] shadow-[0_0_40px_rgba(34,211,238,0.14)]"
                  : "border-white/15 bg-[#111522]/90 hover:border-[#8B5CF6]/70 hover:bg-[#171D2B]/80"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".mp3,.wav,.flac,.m4a,.aac,.ogg,audio/*"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) validateAndAcceptFile(picked);
                }}
              />

              <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#8B5CF6]/30 bg-gradient-to-br from-[#8B5CF6]/20 to-[#22D3EE]/10 shadow-inner transition-transform group-hover:scale-105">
                <Upload className="h-7 w-7 text-[#22D3EE]" />
              </div>

              <h2 className="text-lg font-semibold text-[#F8FAFC] sm:text-xl">
                Glissez-déposez votre fichier audio ici
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-[#94A3B8]">
                ou <span className="font-medium text-[#A78BFA] underline">parcourez votre ordinateur</span> pour inspecter instantanément votre piste avant traitement.
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
                {["WAV", "FLAC", "MP3", "M4A", "AAC", "OGG"].map((fmt) => (
                  <span
                    key={fmt}
                    className="rounded-md border border-white/[0.08] bg-[#171D2B] px-2.5 py-1 font-mono text-[11px] font-medium text-[#94A3B8]"
                  >
                    .{fmt.toLowerCase()}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/[0.1] bg-[#171D2B] p-5 shadow-xl sm:p-6">
              <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#8B5CF6]/30 bg-[#8B5CF6]/15 text-[#A78BFA]">
                    <FileAudio className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="truncate text-base font-semibold text-[#F8FAFC]">
                        {selectedFile.name}
                      </h3>
                      <span className="rounded bg-[#22D3EE]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#22D3EE]">
                        {fileExtensionBadge}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-[#94A3B8]">
                      <span>Taille : {formatBytes(selectedFile.size)}</span>
                      <span>
                        Durée : {localDuration > 0 ? formatDuration(localDuration) : "Analyse..."}
                      </span>
                      <span className="text-[#22C55E]">Prêt pour séparation</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={handleRemoveFile}
                  className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-3.5 py-2 text-xs font-medium text-[#EF4444] transition hover:bg-[#EF4444]/20 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Retirer le fichier
                </button>
              </div>

              {/* Client-side Quick Preview Player */}
              {previewUrl && (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-white/[0.07] bg-[#111522] px-4 py-3">
                  <audio
                    ref={audioPreviewRef}
                    src={previewUrl}
                    preload="metadata"
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) setLocalDuration(d);
                    }}
                    onTimeUpdate={(e) => setPreviewTime(e.currentTarget.currentTime)}
                    onEnded={() => setPreviewPlaying(false)}
                    onPause={() => setPreviewPlaying(false)}
                    onPlay={() => setPreviewPlaying(true)}
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      const el = audioPreviewRef.current;
                      if (!el) return;
                      if (el.paused) {
                        void el.play();
                      } else {
                        el.pause();
                      }
                    }}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6] text-white shadow transition hover:bg-[#7C3AED] disabled:opacity-40"
                    aria-label={previewPlaying ? "Mettre en pause l'aperçu" : "Écouter l'aperçu local"}
                  >
                    {previewPlaying ? (
                      <Pause className="h-4 w-4" />
                    ) : (
                      <Play className="h-4 w-4 translate-x-[1px]" />
                    )}
                  </button>

                  <div className="flex flex-1 flex-col gap-1">
                    <input
                      type="range"
                      min={0}
                      max={localDuration > 0 ? localDuration : 100}
                      step={0.1}
                      value={previewTime}
                      disabled={isBusy || localDuration <= 0}
                      onChange={(e) => {
                        const next = parseFloat(e.target.value);
                        setPreviewTime(next);
                        if (audioPreviewRef.current) {
                          audioPreviewRef.current.currentTime = next;
                        }
                      }}
                      className="studio-slider w-full"
                      aria-label="Position de lecture de l'aperçu"
                    />
                  </div>

                  <div className="shrink-0 font-mono text-xs text-[#94A3B8]">
                    <span className="text-[#F8FAFC]">{formatDuration(previewTime)}</span>
                    {" / "}
                    <span>{formatDuration(localDuration)}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {fileError && (
            <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-3.5 text-sm text-[#FCA5A5]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              <span>{fileError}</span>
            </div>
          )}
        </section>

        {/* STEP 2: Two Clear Separation Modes (Section 7.B) */}
        <section className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#94A3B8]">
              1. Mode d&apos;extraction & pistes cibles
            </h2>
            <span className="font-mono text-xs text-[#A78BFA]">
              {effectiveRequestedStems.length} piste{effectiveRequestedStems.length > 1 ? "s" : ""} sélectionnée{effectiveRequestedStems.length > 1 ? "s" : ""}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* MODE 1 — SÉPARATION RAPIDE */}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleModeSelect("fast")}
              className={`flex flex-col items-start rounded-2xl border p-5 text-left transition-all ${
                mode === "fast"
                  ? "border-[#8B5CF6] bg-[#171D2B] shadow-[0_0_28px_rgba(139,92,246,0.16)]"
                  : "border-white/[0.08] bg-[#111522] hover:border-white/20"
              }`}
            >
              <div className="mb-2 flex w-full items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-[#8B5CF6]/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#A78BFA]">
                  MODE 1 • RAPIDE
                </span>
                <span className="font-mono text-xs text-[#94A3B8]">
                  {modelName === "htdemucs_ft" ? "htdemucs_ft" : "htdemucs"}
                </span>
              </div>
              <h3 className="text-base font-bold text-[#F8FAFC]">
                Séparation Rapide (4 Stems + Instrumental)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Idéal pour le karaoké, les remixes DJ, l&apos;extraction vocale nette ou l&apos;isolation basse/batterie à haute fidélité (~9,0 dB SDR).
              </p>
            </button>

            {/* MODE 2 — SÉPARATION DÉTAILLÉE */}
            <button
              type="button"
              disabled={isBusy}
              onClick={() => handleModeSelect("detailed")}
              className={`flex flex-col items-start rounded-2xl border p-5 text-left transition-all ${
                mode === "detailed"
                  ? "border-[#22D3EE] bg-[#171D2B] shadow-[0_0_28px_rgba(34,211,238,0.14)]"
                  : "border-white/[0.08] bg-[#111522] hover:border-white/20"
              }`}
            >
              <div className="mb-2 flex w-full items-center justify-between">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-[#22D3EE]/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#22D3EE]">
                  MODE 2 • DÉTAILLÉ (6 STEMS + CHŒURS)
                </span>
                <span className="font-mono text-xs text-[#94A3B8]">htdemucs_6s</span>
              </div>
              <h3 className="text-base font-bold text-[#F8FAFC]">
                Séparation Détaillée (Piano, Guitare & Cascade Vocale)
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[#94A3B8]">
                Décompose réellement Voix, Piano, Guitare, Basse, Batterie et Autres instruments, avec option MDX-Net ONNX Voix principale / Chœurs.
              </p>
            </button>
          </div>

          {/* Stem Selection Panel for Active Mode */}
          <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#111522] p-5">
            {mode === "fast" ? (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#94A3B8]">
                    Préréglages rapides :
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setFastStems(["vocals", "instrumental", "drums", "bass", "other"])
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        fastStems.length === 5
                          ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-[#F8FAFC]"
                          : "border-white/10 bg-[#171D2B] text-[#94A3B8] hover:text-[#F8FAFC]"
                      }`}
                    >
                      Toutes les pistes (4 stems + Instrumental)
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setFastStems(["vocals", "instrumental"])}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        fastStems.length === 2 &&
                        fastStems.includes("vocals") &&
                        fastStems.includes("instrumental")
                          ? "border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]"
                          : "border-white/10 bg-[#171D2B] text-[#94A3B8] hover:text-[#F8FAFC]"
                      }`}
                    >
                      Voix + Instrumental (Karaoké)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                  {FAST_STEM_OPTIONS.map(({ id, label, subtitle, color, Icon }) => {
                    const checked = fastStems.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={isBusy}
                        onClick={() => toggleFastStem(id)}
                        className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
                          checked
                            ? "border-white/25 bg-[#171D2B]"
                            : "border-white/[0.05] bg-[#090B12]/60 opacity-55 hover:opacity-85"
                        }`}
                        style={
                          checked
                            ? { borderColor: `${color}88`, boxShadow: `inset 0 0 0 1px ${color}33` }
                            : undefined
                        }
                      >
                        <div className="mb-2 flex w-full items-center justify-between">
                          <span
                            className="flex h-8 w-8 items-center justify-center rounded-lg"
                            style={{ backgroundColor: `${color}22`, color }}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${
                              checked ? "bg-[#22C55E]" : "bg-white/15"
                            }`}
                          />
                        </div>
                        <span className="text-sm font-semibold text-[#F8FAFC]">{label}</span>
                        <span className="mt-0.5 text-[11px] text-[#94A3B8]">{subtitle}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-[#94A3B8]">
                    Pistes du modèle 6 sources (`htdemucs_6s`) :
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        setDetailedStems(["vocals", "piano", "guitar", "bass", "drums", "other"])
                      }
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        detailedStems.length === 6
                          ? "border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]"
                          : "border-white/10 bg-[#171D2B] text-[#94A3B8] hover:text-[#F8FAFC]"
                      }`}
                    >
                      Toutes les 6 pistes détaillées
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setEnableVocalCascade(false);
                        setDetailedStems(["piano", "guitar", "bass"]);
                      }}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                        detailedStems.length === 3 &&
                        detailedStems.includes("piano") &&
                        detailedStems.includes("guitar") &&
                        detailedStems.includes("bass")
                          ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-[#F8FAFC]"
                          : "border-white/10 bg-[#171D2B] text-[#94A3B8] hover:text-[#F8FAFC]"
                      }`}
                    >
                      Section Harmonique (Piano + Guitare + Basse)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {DETAILED_STEM_OPTIONS.map(({ id, label, subtitle, color, Icon }) => {
                    const checked = detailedStems.includes(id);
                    return (
                      <button
                        key={id}
                        type="button"
                        disabled={isBusy}
                        onClick={() => toggleDetailedStem(id)}
                        className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition ${
                          checked
                            ? "border-white/25 bg-[#171D2B]"
                            : "border-white/[0.05] bg-[#090B12]/60 opacity-55 hover:opacity-85"
                        }`}
                        style={
                          checked
                            ? { borderColor: `${color}88`, boxShadow: `inset 0 0 0 1px ${color}33` }
                            : undefined
                        }
                      >
                        <span
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                          style={{ backgroundColor: `${color}22`, color }}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-[#F8FAFC]">{label}</span>
                            <span
                              className={`h-2.5 w-2.5 rounded-full ${
                                checked ? "bg-[#22C55E]" : "bg-white/15"
                              }`}
                            />
                          </div>
                          <p className="truncate text-[11px] text-[#94A3B8]">{subtitle}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Cascade MDX-Net ONNX Toggle */}
                <div className="mt-4 rounded-xl border border-[#8B5CF6]/35 bg-[#171D2B]/90 p-4">
                  <label className="flex cursor-pointer items-start justify-between gap-4">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#EC4899]/15 text-[#EC4899]">
                        <Users className="h-4 w-4" />
                      </div>
                      <div>
                        <span className="text-sm font-semibold text-[#F8FAFC]">
                          Isoler Voix principale &amp; Chœurs (Cascade MDX-Net ONNX)
                        </span>
                        <p className="mt-0.5 text-xs text-[#94A3B8]">
                          Exécute une seconde passe neuronale (`UVR_MDXNET_KARA_2.onnx`) sur la piste vocale afin de séparer{" "}
                          <strong className="text-[#A78BFA]">Voix principale (lead_vocals)</strong> et{" "}
                          <strong className="text-[#F472B6]">Chœurs &amp; Harmonies (backing_vocals)</strong>.
                        </p>
                      </div>
                    </div>

                    <input
                      type="checkbox"
                      disabled={isBusy}
                      checked={enableVocalCascade}
                      onChange={(e) => handleToggleVocalCascade(e.target.checked)}
                      className="mt-1 h-5 w-5 shrink-0 cursor-pointer accent-[#8B5CF6]"
                    />
                  </label>
                </div>

                {/* Honest Technical Capabilities Banner */}
                <div className="mt-3.5 flex items-start gap-3 rounded-xl border border-[#22D3EE]/25 bg-[#22D3EE]/[0.06] p-3.5 text-xs leading-relaxed text-[#CBD5E1]">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]" />
                  <div>
                    <strong className="font-semibold text-[#F8FAFC]">
                      Transparence acoustique (HTDemucs 6-Stems + UVR MDX-Net KARA 2) :
                    </strong>{" "}
                    Ce mode effectue une véritable inférence neuronale à 6 sources (`htdemucs_6s`) suivie, si activée, du réseau ONNX `UVR_MDXNET_KARA_2.onnx`. Conformément aux caractéristiques réelles de ces architectures, une légère diaphonie harmonique peut subsister entre le piano, la guitare et certaines nappes de synthétiseurs denses, et les doublages vocaux à l&apos;unisson peuvent être partagés entre la voix principale et les chœurs.
                  </div>
                </div>
              </>
            )}
          </div>
        </section>

        {/* STEP 3: Collapsible Advanced Options (Section 7.C) */}
        <section className="mb-8 rounded-2xl border border-white/[0.08] bg-[#111522]">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setAdvancedOpen((o) => !o)}
            className="flex w-full items-center justify-between px-5 py-4 text-left transition hover:bg-white/[0.02]"
          >
            <div className="flex items-center gap-2.5">
              <Sliders className="h-4 w-4 text-[#A78BFA]" />
              <span className="text-sm font-semibold text-[#F8FAFC]">
                Options avancées du moteur audio
              </span>
              <span className="rounded bg-[#171D2B] px-2 py-0.5 font-mono text-[11px] text-[#94A3B8]">
                {modelName} • {exportFormat.toUpperCase()} •{" "}
                {sampleRateChoice === "original" ? "SR Original" : `${sampleRateChoice} Hz`} •{" "}
                {bitDepth}-bit
              </span>
            </div>
            {advancedOpen ? (
              <ChevronUp className="h-4 w-4 text-[#94A3B8]" />
            ) : (
              <ChevronDown className="h-4 w-4 text-[#94A3B8]" />
            )}
          </button>

          {advancedOpen && (
            <div className="border-t border-white/[0.07] p-5">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {/* Model Selector */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                    Architecture neuronale
                  </label>
                  <select
                    disabled={isBusy}
                    value={modelName}
                    onChange={(e) =>
                      handleAdvancedModelChange(
                        e.target.value as "htdemucs" | "htdemucs_6s" | "htdemucs_ft"
                      )
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#171D2B] px-3.5 py-2.5 text-sm text-[#F8FAFC] outline-none focus:border-[#8B5CF6]"
                  >
                    <option value="htdemucs">htdemucs — Standard Rapide (4 stems)</option>
                    <option value="htdemucs_6s">htdemucs_6s — Détaillé 6 stems (Piano/Guitare)</option>
                    <option value="htdemucs_ft">htdemucs_ft — Fine-Tuned Studio (4× plus lent CPU)</option>
                  </select>
                </div>

                {/* Export Format */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                    Format de sortie
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(["wav", "flac", "mp3"] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        disabled={isBusy}
                        onClick={() => setExportFormat(fmt)}
                        className={`rounded-xl border py-2 font-mono text-xs font-semibold uppercase transition ${
                          exportFormat === fmt
                            ? "border-[#8B5CF6] bg-[#8B5CF6]/20 text-[#F8FAFC]"
                            : "border-white/10 bg-[#171D2B] text-[#94A3B8] hover:text-[#F8FAFC]"
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Sample Rate */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                    Fréquence d&apos;échantillonnage
                  </label>
                  <select
                    disabled={isBusy}
                    value={sampleRateChoice}
                    onChange={(e) =>
                      setSampleRateChoice(e.target.value as "original" | "44100" | "48000")
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#171D2B] px-3.5 py-2.5 text-sm text-[#F8FAFC] outline-none focus:border-[#8B5CF6]"
                  >
                    <option value="original">Original (conserver la source)</option>
                    <option value="44100">44 100 Hz (Qualité CD)</option>
                    <option value="48000">48 000 Hz (Studio / Vidéo)</option>
                  </select>
                </div>

                {/* Bit Depth */}
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                    Résolution PCM (WAV / FLAC)
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {([16, 24] as const).map((bd) => (
                      <button
                        key={bd}
                        type="button"
                        disabled={isBusy || exportFormat === "mp3"}
                        onClick={() => setBitDepth(bd)}
                        className={`rounded-xl border py-2 font-mono text-xs font-semibold transition ${
                          bitDepth === bd && exportFormat !== "mp3"
                            ? "border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]"
                            : "border-white/10 bg-[#171D2B] text-[#94A3B8] disabled:opacity-40"
                        }`}
                      >
                        {bd}-bit
                      </button>
                    ))}
                  </div>
                </div>

                {/* Preserve Stereo */}
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-[#94A3B8]">
                    Image spatiale des pistes exportées
                  </label>
                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#171D2B] px-4 py-2.5">
                    <div>
                      <span className="text-sm font-medium text-[#F8FAFC]">
                        Conservation de la stéréo (`preserve_stereo`)
                      </span>
                      <p className="text-xs text-[#94A3B8]">
                        Maintient l&apos;image panoramique gauche/droite originale sur chaque stem séparé.
                      </p>
                    </div>
                    <input
                      type="checkbox"
                      disabled={isBusy}
                      checked={preserveStereo}
                      onChange={(e) => setPreserveStereo(e.target.checked)}
                      className="h-4 w-4 cursor-pointer accent-[#8B5CF6]"
                    />
                  </label>
                </div>
              </div>

              {/* Explicit CPU speed warning for htdemucs_ft */}
              {modelName === "htdemucs_ft" && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 p-3.5 text-xs text-[#FDE68A]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                  <span>
                    <strong>Avertissement performance CPU (`htdemucs_ft`) :</strong> Ce modèle combine un ensemble de 4 réseaux Transformer affinés (un par piste) pour gagner ~0,2 dB de SDR, ce qui multiplie par ~4 la durée de calcul sur processeur CPU par rapport à `htdemucs`.
                  </span>
                </div>
              )}
            </div>
          )}
        </section>

        {/* STEP 4: Primary CTA & Real Pipeline Progress Telemetry */}
        <section className="rounded-2xl border border-white/[0.1] bg-[#171D2B] p-6 shadow-2xl">
          {!isBusy && phase !== "completed" && (
            <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
              <div>
                <h3 className="text-base font-semibold text-[#F8FAFC]">
                  Prêt à extraire vos pistes multipistes ?
                </h3>
                <p className="text-xs text-[#94A3B8]">
                  Alignement temporel au sample près (`soxr HQ`) et ouverture automatique dans le DAW multipiste STEMORA.
                </p>
              </div>

              <button
                type="button"
                disabled={!selectedFile}
                onClick={handleLaunchSeparation}
                className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#6366F1] px-7 py-3.5 text-sm font-semibold text-white shadow-[0_0_25px_rgba(139,92,246,0.4)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto"
              >
                <Layers className="h-4 w-4" />
                Lancer la séparation
              </button>
            </div>
          )}

          {/* Live Telemetry Panel: Uploading -> Queued -> Processing -> Completed */}
          {(isBusy || phase === "completed") && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {phase === "completed" ? (
                    <CheckCircle2 className="h-5 w-5 text-[#22C55E]" />
                  ) : (
                    <Loader2 className="h-5 w-5 animate-spin text-[#22D3EE]" />
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#F8FAFC]">
                        {phase === "uploading" && "Téléversement du fichier source (Uploading)..."}
                        {phase === "queued" && "En file d'attente du moteur IA (Queued)..."}
                        {phase === "processing" && "Séparation neuronale en cours (Processing)..."}
                        {phase === "completed" && "Séparation terminée ! Ouverture du Studio..."}
                      </span>
                    </div>
                    <p className="font-mono text-xs text-[#94A3B8]">
                      {phase === "uploading"
                        ? `Transfert HTTP sécurisé vers FastAPI (${uploadPct}%)`
                        : activeJob?.stage_message || "Préparation des tenseurs audio..."}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono text-lg font-bold text-[#22D3EE]">
                    {phase === "uploading"
                      ? `${uploadPct}%`
                      : `${Math.round(activeJob?.progress ?? 0)}%`}
                  </span>

                  {activeJob && phase !== "completed" && (
                    <button
                      type="button"
                      disabled={isCancelling}
                      onClick={handleCancelJob}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 py-2 text-xs font-semibold text-[#EF4444] transition hover:bg-[#EF4444]/20 disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4" />
                      {isCancelling ? "Annulation..." : "Annuler le traitement"}
                    </button>
                  )}

                  {activeJob && phase === "completed" && (
                    <Link
                      href={`/studio/${activeJob.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-semibold text-[#090B12] transition hover:brightness-110"
                    >
                      Ouvrir le Studio
                    </Link>
                  )}
                </div>
              </div>

              {/* Real Progress Bar driven strictly by XHR upload % or server job.progress */}
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#090B12]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all duration-300"
                  style={{
                    width: `${
                      phase === "uploading"
                        ? Math.max(2, uploadPct)
                        : Math.max(2, Math.min(100, activeJob?.progress ?? 0))
                    }%`,
                  }}
                />
              </div>

              {/* Pipeline Status Step Badges */}
              <div className="grid grid-cols-2 gap-2 pt-1 font-mono text-[11px] sm:grid-cols-4">
                {[
                  { key: "uploading", label: "1. Uploading" },
                  { key: "queued", label: "2. Queued" },
                  { key: "processing", label: "3. Processing" },
                  { key: "completed", label: "4. Completed" },
                ].map((st, idx) => {
                  const order = ["uploading", "queued", "processing", "completed"];
                  const curIdx = order.indexOf(phase);
                  const done = curIdx > idx || phase === "completed";
                  const current = curIdx === idx && phase !== "completed";
                  return (
                    <div
                      key={st.key}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 ${
                        done
                          ? "border-[#22C55E]/40 bg-[#22C55E]/10 text-[#22C55E]"
                          : current
                          ? "border-[#22D3EE]/50 bg-[#22D3EE]/10 text-[#22D3EE]"
                          : "border-white/[0.06] bg-[#111522] text-[#94A3B8]"
                      }`}
                    >
                      <Activity className="h-3 w-3 shrink-0" />
                      <span>{st.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {phase === "cancelled" && (
            <div className="mt-4 flex items-center justify-between rounded-xl border border-white/10 bg-[#111522] px-4 py-3 text-xs text-[#94A3B8]">
              <span>Le traitement a été annulé et les fichiers temporaires ont été purgés.</span>
              <button
                type="button"
                onClick={() => setPhase("idle")}
                className="font-semibold text-[#A78BFA] hover:underline"
              >
                Réinitialiser
              </button>
            </div>
          )}

          {execError && (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/10 p-4 text-sm text-[#FCA5A5]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              <div className="flex-1">
                <p className="font-semibold text-[#EF4444]">Échec du traitement</p>
                <p className="mt-0.5 text-xs text-[#FCA5A5]">{execError}</p>
              </div>
            </div>
          )}
        </section>

        {/* Recent Completed Sessions Quick-Open */}
        {recentJobs.length > 0 && (
          <section className="mt-10">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                Sessions récentes prêtes dans le Studio Multipiste
              </h2>
              <Link href="/dashboard" className="text-xs text-[#A78BFA] hover:underline">
                Voir tout l&apos;historique →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {recentJobs.map((j) => (
                <Link
                  key={j.id}
                  href={`/studio/${j.id}`}
                  className="group flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#111522] p-4 transition hover:border-[#8B5CF6]/50 hover:bg-[#171D2B]"
                >
                  <div>
                    <p className="truncate text-sm font-semibold text-[#F8FAFC] group-hover:text-[#22D3EE]">
                      {j.title}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[#94A3B8]">
                      {j.model_name} • {j.stem_count} pistes •{" "}
                      {formatDuration(j.input_meta?.duration_seconds ?? 0)}
                    </p>
                  </div>
                  <span className="mt-3 text-xs font-medium text-[#A78BFA]">
                    Ouvrir dans le DAW →
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
