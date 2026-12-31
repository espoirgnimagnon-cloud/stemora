"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  AudioWaveform,
  CheckCircle2,
  Clock,
  Disc3,
  Download,
  FolderOpen,
  HardDrive,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  UserPlus,
  XCircle,
} from "lucide-react";
import {
  apiFetch,
  downloadAuthenticatedBlob,
  formatBytes,
  formatDuration,
  getStoredJwt,
  getStoredUser,
  JobStatus,
  setAuthSession,
  UserProfile,
} from "@/lib/api";

function formatRemainingTtl(expiresAtSeconds: number, nowSeconds: number): {
  label: string;
  urgent: boolean;
  expired: boolean;
} {
  const diff = Math.floor(expiresAtSeconds - nowSeconds);
  if (diff <= 0) {
    return { label: "Expiré", urgent: true, expired: true };
  }
  const hours = Math.floor(diff / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  if (hours > 0) {
    return {
      label: `${hours}h ${String(mins).padStart(2, "0")}m restantes`,
      urgent: hours < 1,
      expired: false,
    };
  }
  return {
    label: `${mins}m ${String(secs).padStart(2, "0")}s restantes`,
    urgent: mins < 30,
    expired: false,
  };
}

function modelBadgeLabel(modelName: string): string {
  switch (modelName) {
    case "htdemucs_6s":
      return "HTDemucs 6-Stems";
    case "htdemucs_ft":
      return "HTDemucs Fine-Tuned";
    case "htdemucs":
    default:
      return "HTDemucs v4 (4-Stems)";
  }
}

export default function DashboardPage() {
  const [jobs, setJobs] = useState<JobStatus[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isGuest, setIsGuest] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [nowSec, setNowSec] = useState<number>(() => Date.now() / 1000);

  // Live clock for remaining expiration countdown
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowSec(Date.now() / 1000);
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const loadDashboard = useCallback(async (silent = false) => {
    if (!silent) {
      setRefreshing(true);
    }
    setError(null);

    const jwt = getStoredJwt();
    const cachedUser = getStoredUser();
    setIsGuest(!jwt);
    if (cachedUser) {
      setProfile(cachedUser);
    }

    try {
      const jobsPromise = apiFetch<{ jobs: JobStatus[] }>("/api/jobs");
      const mePromise = jwt
        ? apiFetch<UserProfile>("/api/auth/me").catch(() => null)
        : Promise.resolve(null);

      const [jobsRes, meRes] = await Promise.all([jobsPromise, mePromise]);
      setJobs(jobsRes.jobs || []);

      if (meRes && jwt) {
        setProfile(meRes);
        setAuthSession(jwt, meRes);
        setIsGuest(false);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger vos projets depuis le serveur STEMORA."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
    const onAuthChange = () => {
      loadDashboard();
    };
    window.addEventListener("stemora-auth-changed", onAuthChange);
    return () => window.removeEventListener("stemora-auth-changed", onAuthChange);
  }, [loadDashboard]);

  // Poll automatically while any job is active (queued or processing)
  const hasActiveJobs = useMemo(
    () => jobs.some((j) => j.status === "queued" || j.status === "processing"),
    [jobs]
  );

  useEffect(() => {
    if (!hasActiveJobs) return;
    const poll = window.setInterval(() => {
      loadDashboard(true);
    }, 3500);
    return () => window.clearInterval(poll);
  }, [hasActiveJobs, loadDashboard]);

  const handleDownloadZip = async (job: JobStatus) => {
    setError(null);
    setDownloadingId(job.id);
    try {
      const safeTitle = (job.title || "STEMORA").replace(/[^a-zA-Z0-9_-]+/g, "_");
      await downloadAuthenticatedBlob(
        `/api/jobs/${job.id}/download?format=${job.export_format}`,
        `STEMORA_EXPORT_${safeTitle}_${job.export_format.toUpperCase()}.zip`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'exportation ZIP.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDeleteJob = async (job: JobStatus) => {
    setError(null);
    setDeletingId(job.id);
    try {
      await apiFetch<{ deleted: boolean; id: string }>(`/api/jobs/${job.id}`, {
        method: "DELETE",
      });
      setJobs((prev) => prev.filter((item) => item.id !== job.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de supprimer ce projet.");
    } finally {
      setDeletingId(null);
    }
  };

  const quotaPct = useMemo(() => {
    if (!profile?.quota || !profile.quota.daily_limit) return 0;
    return Math.min(100, Math.round((profile.quota.used_today / profile.quota.daily_limit) * 100));
  }, [profile]);

  return (
    <div className="min-h-screen bg-[#090B12] py-10 text-[#F8FAFC] sm:py-14">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Top Page Header */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">
              <Disc3 className="h-4 w-4" />
              <span>Espace Projets &amp; Sessions Multipistes</span>
            </div>
            <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-[#F8FAFC] sm:text-3xl">
              {profile && !isGuest ? `Bonjour, ${profile.name}` : "Vos projets audio (Session Invité)"}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => loadDashboard()}
              disabled={refreshing}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#111522] px-3.5 py-2.5 text-xs font-semibold text-[#94A3B8] transition hover:border-white/20 hover:text-[#F8FAFC] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin text-[#22D3EE]" : ""}`} />
              <span>Actualiser</span>
            </button>

            <Link
              href="/tools"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#111522] px-3.5 py-2.5 text-xs font-semibold text-[#F8FAFC] transition hover:border-[#22D3EE]/40"
            >
              <Sliders className="h-3.5 w-3.5 text-[#22D3EE]" />
              <span>Outils DSP</span>
            </Link>

            <Link
              href="/studio"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] shadow-lg shadow-[#8B5CF6]/25 transition hover:brightness-110 sm:text-sm"
            >
              <Plus className="h-4 w-4 text-[#22D3EE]" />
              <span>Nouvelle séparation</span>
            </Link>
          </div>
        </div>

        {/* QUOTA CARD (Logged In) OR GUEST RETENTION BANNER (Guest Mode) */}
        <div className="mt-7">
          {!isGuest && profile ? (
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-white/[0.08] bg-[#111522] p-5 sm:grid-cols-3 sm:p-6">
              <div className="flex flex-col justify-between">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#94A3B8]">Quota journalier (24h)</span>
                  <span className="rounded-md bg-[#8B5CF6]/20 px-2 py-0.5 font-mono text-[11px] font-bold uppercase text-[#A78BFA]">
                    Palier {profile.tier}
                  </span>
                </div>
                <div className="mt-2">
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-2xl font-extrabold text-[#F8FAFC]">
                      {profile.quota?.used_today ?? 0}{" "}
                      <span className="text-sm font-normal text-[#94A3B8]">
                        / {profile.quota?.daily_limit ?? "—"} séparations
                      </span>
                    </span>
                    <span className="font-mono text-xs text-[#22D3EE]">{quotaPct}%</span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#171D2B]">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all duration-300"
                      style={{ width: `${quotaPct}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3.5 rounded-xl border border-white/[0.06] bg-[#171D2B] p-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#22D3EE]/15 text-[#22D3EE]">
                  <HardDrive className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-xs text-[#94A3B8]">Taille maximale par fichier</p>
                  <p className="mt-0.5 font-mono text-base font-bold text-[#F8FAFC]">
                    {profile.quota?.max_file_size_mb ?? 60} Mo{" "}
                    <span className="text-xs font-normal text-[#94A3B8]">
                      • Export {profile.default_export_format.toUpperCase()}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3.5 rounded-xl border border-white/[0.06] bg-[#171D2B] p-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#22C55E]/15 text-[#22C55E]">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-xs text-[#94A3B8]">Conservation privée</p>
                    <p className="mt-0.5 font-mono text-base font-bold text-[#F8FAFC]">
                      {profile.quota?.retention_hours ?? 72} heures
                    </p>
                  </div>
                </div>
                <Link
                  href="/settings"
                  className="rounded-lg border border-white/10 bg-[#111522] px-3 py-1.5 text-xs font-semibold text-[#A78BFA] transition hover:border-[#8B5CF6]/40 hover:text-[#F8FAFC]"
                >
                  Paramètres
                </Link>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#8B5CF6]/35 bg-gradient-to-r from-[#171D2B] via-[#111522] to-[#171D2B] p-5 sm:flex-row sm:items-center sm:p-6">
              <div className="flex items-start gap-3.5">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#8B5CF6]/20 text-[#22D3EE]">
                  <Clock className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-[#F8FAFC] sm:text-base">
                      Mode Invité actif — Conservation temporaire de 6 heures
                    </h2>
                    <span className="rounded-full border border-[#22C55E]/30 bg-[#22C55E]/10 px-2 py-0.5 text-[10px] font-semibold text-[#22C55E]">
                      Jeton privé isolé
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#94A3B8] sm:text-sm">
                    Vos séparations actuelles sont stockées uniquement pour votre navigateur. Créez
                    un compte gratuit pour les migrer automatiquement et prolonger leur conservation
                    à 72 heures.
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2.5">
                <Link
                  href="/login"
                  className="rounded-xl border border-white/10 bg-[#090B12] px-3.5 py-2.5 text-xs font-semibold text-[#F8FAFC] transition hover:border-white/25"
                >
                  Connexion
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#8B5CF6] px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] shadow-lg shadow-[#8B5CF6]/20 transition hover:brightness-110"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Créer un compte</span>
                </Link>
              </div>
            </div>
          )}
        </div>

        {/* Error Alert */}
        {error && (
          <div
            role="alert"
            className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/15 p-4 text-xs text-[#F8FAFC] sm:text-sm"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
            <span>{error}</span>
          </div>
        )}

        {/* PROJECTS LIST */}
        <div className="mt-8">
          {loading ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-white/[0.07] bg-[#111522] py-20 text-center">
              <Loader2 className="h-8 w-8 animate-spin text-[#8B5CF6]" />
              <p className="mt-3 text-sm font-medium text-[#94A3B8]">
                Chargement de vos sessions multipistes...
              </p>
            </div>
          ) : jobs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-[#111522]/70 px-6 py-20 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#171D2B] text-[#A78BFA] ring-1 ring-white/10">
                <FolderOpen className="h-7 w-7" />
              </div>
              <h2 className="mt-4 text-lg font-bold text-[#F8FAFC]">
                Aucun projet audio pour le moment
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-[#94A3B8]">
                Importez un fichier MP3, WAV, FLAC, M4A, AAC ou OGG dans le studio pour isoler les
                voix, chœurs, piano, guitare, basse et batterie.
              </p>
              <Link
                href="/studio"
                className="mt-6 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-5 py-3 text-sm font-semibold text-[#F8FAFC] shadow-lg shadow-[#8B5CF6]/25 transition hover:brightness-110"
              >
                <Sparkles className="h-4 w-4 text-[#22D3EE]" />
                <span>Séparer mon premier morceau</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {jobs.map((job) => {
                const ttl = formatRemainingTtl(job.expires_at, nowSec);
                const isCompleted = job.status === "completed";
                const isProcessing = job.status === "processing" || job.status === "queued";
                const isFailed = job.status === "failed" || job.status === "cancelled";

                return (
                  <div
                    key={job.id}
                    className="rounded-2xl border border-white/[0.08] bg-[#171D2B] p-5 transition hover:border-white/15 sm:p-6"
                  >
                    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                      {/* Left: Metadata & Badges */}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Status Badge */}
                          {isCompleted && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#22C55E]/30 bg-[#22C55E]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#22C55E]">
                              <CheckCircle2 className="h-3 w-3" />
                              Terminé
                            </span>
                          )}
                          {job.status === "processing" && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#22D3EE]/35 bg-[#22D3EE]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#22D3EE]">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              Traitement IA ({Math.round(job.progress)}%)
                            </span>
                          )}
                          {job.status === "queued" && (
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/35 bg-[#8B5CF6]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#A78BFA]">
                              <Clock className="h-3 w-3" />
                              En file d&apos;attente
                            </span>
                          )}
                          {isFailed && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#EF4444]/35 bg-[#EF4444]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#EF4444]">
                              <XCircle className="h-3 w-3" />
                              {job.status === "cancelled" ? "Annulé" : "Échec"}
                            </span>
                          )}

                          {/* Model Badge */}
                          <span className="rounded-md border border-[#8B5CF6]/30 bg-[#111522] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#A78BFA]">
                            {modelBadgeLabel(job.model_name)}
                          </span>

                          {job.enable_vocal_cascade && (
                            <span className="rounded-md border border-[#EC4899]/30 bg-[#EC4899]/10 px-2 py-0.5 text-[11px] font-medium text-[#EC4899]">
                              + Cascade Chœurs
                            </span>
                          )}

                          {job.stem_count > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#111522] px-2 py-0.5 font-mono text-[11px] text-[#F8FAFC]">
                              <Layers className="h-3 w-3 text-[#22D3EE]" />
                              {job.stem_count} stems
                            </span>
                          )}
                        </div>

                        <h3 className="mt-2.5 truncate text-lg font-bold text-[#F8FAFC]">
                          {job.title}
                        </h3>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#94A3B8]">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <AudioWaveform className="h-3.5 w-3.5 text-[#22D3EE]" />
                            {formatDuration(job.input_meta?.duration_seconds || 0)}
                          </span>
                          <span className="font-mono">
                            {job.input_meta?.sample_rate
                              ? `${(job.input_meta.sample_rate / 1000).toFixed(1)} kHz`
                              : "44.1 kHz"}{" "}
                            • {job.export_format.toUpperCase()} {job.bit_depth}-bit
                          </span>
                          <span className="font-mono">
                            {formatBytes(job.input_meta?.size_bytes || 0)}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 font-mono ${
                              ttl.urgent ? "text-[#F59E0B]" : "text-[#94A3B8]"
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            {ttl.label}
                          </span>
                        </div>

                        {/* Live progress bar when processing */}
                        {isProcessing && (
                          <div className="mt-3 max-w-xl">
                            <div className="flex items-center justify-between text-[11px] text-[#94A3B8]">
                              <span>{job.stage_message || "Traitement neuronal en cours..."}</span>
                              <span className="font-mono text-[#22D3EE]">
                                {Math.round(job.progress)}%
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#090B12]">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all duration-300"
                                style={{ width: `${Math.max(4, Math.min(100, job.progress))}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {/* Error reason when failed */}
                        {isFailed && job.error_message && (
                          <p className="mt-2 text-xs text-[#EF4444]">{job.error_message}</p>
                        )}
                      </div>

                      {/* Right: Actions */}
                      <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
                        <Link
                          href={`/studio/${job.id}`}
                          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-4 py-2.5 text-xs font-semibold text-[#F8FAFC] shadow-md shadow-[#8B5CF6]/20 transition hover:brightness-110"
                        >
                          <Sliders className="h-3.5 w-3.5 text-[#22D3EE]" />
                          <span>Ouvrir dans le Studio</span>
                        </Link>

                        {isCompleted && !ttl.expired && (
                          <button
                            type="button"
                            onClick={() => handleDownloadZip(job)}
                            disabled={downloadingId === job.id}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#22D3EE]/35 bg-[#111522] px-3.5 py-2.5 text-xs font-semibold text-[#22D3EE] transition hover:bg-[#22D3EE]/10 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {downloadingId === job.id ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                <span>Archive ZIP...</span>
                              </>
                            ) : (
                              <>
                                <Download className="h-3.5 w-3.5" />
                                <span>Exporter ZIP</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleDeleteJob(job)}
                          disabled={deletingId === job.id}
                          title={isProcessing ? "Annuler et supprimer" : "Supprimer ce projet"}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#111522] px-3.5 py-2.5 text-xs font-semibold text-[#94A3B8] transition hover:border-[#EF4444]/40 hover:bg-[#EF4444]/10 hover:text-[#EF4444] disabled:opacity-50"
                        >
                          {deletingId === job.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                          <span>Supprimer</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
