"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRightLeft,
  BarChart3,
  CheckCircle2,
  Download,
  Drum,
  Gauge,
  Info,
  Loader2,
  Mic,
  Music,
  Scissors,
  SlidersHorizontal,
  Upload,
  Waves,
} from "lucide-react";
import {
  apiFetch,
  downloadAuthenticatedBlob,
  formatBytes,
  formatDuration,
  JobStatus,
  resolveBackendUrl,
  uploadWithProgress,
} from "@/lib/api";

type ToolId = "convert" | "vocals" | "instrumental" | "drums" | "bass" | "trim" | "normalize" | "mix" | "info";

const TOOLS: Array<{ id: ToolId; name: string; desc: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: "convert", name: "Audio Converter", desc: "WAV, FLAC, MP3, M4A, OGG", icon: ArrowRightLeft },
  { id: "vocals", name: "Vocal Isolator", desc: "Voix isolées par HTDemucs", icon: Mic },
  { id: "instrumental", name: "Instrumental Extractor", desc: "Accompagnement sans voix", icon: Music },
  { id: "drums", name: "Drum Isolator", desc: "Batterie isolée par IA", icon: Drum },
  { id: "bass", name: "Bass Isolator", desc: "Basse isolée par IA", icon: Waves },
  { id: "trim", name: "Audio Trimmer", desc: "Découpe précise + fondus", icon: Scissors },
  { id: "normalize", name: "Audio Normalizer", desc: "ITU-R BS.1770-4 LUFS / Peak", icon: Gauge },
  { id: "mix", name: "Stem Mixer", desc: "Mixez vos pistes séparées", icon: SlidersHorizontal },
  { id: "info", name: "Audio Information", desc: "Analyse technique complète", icon: Info },
];

const ACCEPT = ".mp3,.wav,.flac,.m4a,.aac,.ogg,audio/*";

function FilePicker({
  file,
  onChange,
  label = "Choisir un fichier audio",
}: {
  file: File | null;
  onChange: (f: File | null) => void;
  label?: string;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files?.[0];
        if (f) onChange(f);
      }}
      onClick={() => inputRef.current?.click()}
      className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-[#111522] px-4 py-6 text-center transition hover:border-[#8B5CF6]/50"
    >
      <Upload className="h-5 w-5 text-[#A78BFA]" />
      {file ? (
        <p className="mt-2 text-sm font-medium">
          {file.name} <span className="text-[#94A3B8]">({formatBytes(file.size)})</span>
        </p>
      ) : (
        <p className="mt-2 text-sm text-[#94A3B8]">{label} — glisser-déposer ou cliquer</p>
      )}
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />
    </div>
  );
}

function ResultCard({ result }: { result: Record<string, unknown> & { download_url?: string; filename?: string } }) {
  const url = result.download_url ? resolveBackendUrl(result.download_url) : null;
  const skip = new Set(["download_url", "filename", "tool", "waveform_peaks"]);
  return (
    <div className="mt-5 rounded-xl border border-[#22C55E]/25 bg-[#22C55E]/5 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-[#22C55E]">
        <CheckCircle2 className="h-4 w-4" /> Traitement terminé
      </p>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-3">
        {Object.entries(result)
          .filter(([k, v]) => !skip.has(k) && v !== null && typeof v !== "object")
          .map(([k, v]) => (
            <div key={k}>
              <dt className="text-[#94A3B8]">{k.replace(/_/g, " ")}</dt>
              <dd className="font-mono">{k === "size_bytes" ? formatBytes(Number(v)) : String(v)}</dd>
            </div>
          ))}
      </dl>
      {url && (
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
          <audio controls src={url} className="h-9 w-full sm:flex-1" preload="none" />
          <a
            href={url}
            download={result.filename}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-semibold"
          >
            <Download className="h-4 w-4" /> Télécharger
          </a>
        </div>
      )}
    </div>
  );
}

function useToolRunner() {
  const [busy, setBusy] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Record<string, unknown> | null>(null);

  const run = async (path: string, fd: FormData) => {
    setBusy(true);
    setError(null);
    setResult(null);
    setUploadPct(0);
    try {
      const r = await uploadWithProgress<Record<string, unknown>>(path, fd, setUploadPct);
      setResult(r);
      return r;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erreur inconnue.");
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { busy, uploadPct, error, result, run, setResult };
}

function RunButton({ busy, uploadPct, disabled, onClick, label }: { busy: boolean; uploadPct: number; disabled?: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      disabled={busy || disabled}
      className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#7C3AED] px-5 py-2.5 text-sm font-semibold disabled:opacity-50 sm:w-auto"
    >
      {busy ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          {uploadPct < 100 ? `Envoi ${uploadPct}%` : "Traitement en cours..."}
        </>
      ) : (
        label
      )}
    </button>
  );
}

function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p className="mt-4 flex items-start gap-2 rounded-lg bg-[#EF4444]/10 px-3 py-2 text-sm text-[#EF4444]">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
    </p>
  );
}

const fieldCls = "w-full rounded-lg border border-white/10 bg-[#111522] px-3 py-2 text-sm";

/* ---------------- Tool 1: Converter ---------------- */
function ConverterTool() {
  const [file, setFile] = useState<File | null>(null);
  const [fmt, setFmt] = useState("mp3");
  const [sr, setSr] = useState("");
  const [ch, setCh] = useState("keep");
  const t = useToolRunner();
  return (
    <div>
      <FilePicker file={file} onChange={setFile} />
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <label className="text-xs text-[#94A3B8]">
          Format cible
          <select value={fmt} onChange={(e) => setFmt(e.target.value)} className={fieldCls}>
            <option value="wav">WAV</option>
            <option value="flac">FLAC</option>
            <option value="mp3">MP3 (320 kbps)</option>
            <option value="m4a">M4A (AAC 256 kbps)</option>
            <option value="ogg">OGG Vorbis</option>
          </select>
        </label>
        <label className="text-xs text-[#94A3B8]">
          Sample rate
          <select value={sr} onChange={(e) => setSr(e.target.value)} className={fieldCls}>
            <option value="">Original</option>
            <option value="22050">22 050 Hz</option>
            <option value="44100">44 100 Hz</option>
            <option value="48000">48 000 Hz</option>
          </select>
        </label>
        <label className="text-xs text-[#94A3B8]">
          Canaux
          <select value={ch} onChange={(e) => setCh(e.target.value)} className={fieldCls}>
            <option value="keep">Conserver</option>
            <option value="stereo">Stéréo</option>
            <option value="mono">Mono</option>
          </select>
        </label>
      </div>
      <RunButton
        {...t}
        disabled={!file}
        label="Convertir"
        onClick={() => {
          if (!file) return;
          const fd = new FormData();
          fd.append("file", file);
          fd.append("target_format", fmt);
          if (sr) fd.append("sample_rate", sr);
          fd.append("channels", ch);
          void t.run("/api/tools/convert", fd);
        }}
      />
      <ErrorBox error={t.error} />
      {t.result && <ResultCard result={t.result} />}
    </div>
  );
}

/* ---------------- Tools 2-5: AI Isolators ---------------- */
function IsolatorTool({ target, label }: { target: "vocals" | "instrumental" | "drums" | "bass"; label: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [fmt, setFmt] = useState("wav");
  const [job, setJob] = useState<JobStatus | null>(null);
  const t = useToolRunner();

  useEffect(() => {
    setJob(null);
    setFile(null);
    t.setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  useEffect(() => {
    if (!job || job.status === "completed" || job.status === "failed" || job.status === "cancelled") return;
    const timer = setTimeout(async () => {
      try {
        setJob(await apiFetch<JobStatus>(`/api/jobs/${job.id}`));
      } catch {
        // retry next tick
      }
    }, 1200);
    return () => clearTimeout(timer);
  }, [job]);

  return (
    <div>
      <p className="mb-4 rounded-lg border border-[#22D3EE]/20 bg-[#22D3EE]/5 px-3 py-2 text-xs text-[#94A3B8]">
        Inférence réelle du modèle Meta <span className="text-[#22D3EE]">HTDemucs v4</span>. Sur CPU, comptez environ
        15 à 40 secondes de calcul par minute audio (bien plus rapide sur worker GPU).
      </p>
      <FilePicker file={file} onChange={setFile} />
      <label className="mt-4 block max-w-xs text-xs text-[#94A3B8]">
        Format de sortie
        <select value={fmt} onChange={(e) => setFmt(e.target.value)} className={fieldCls}>
          <option value="wav">WAV</option>
          <option value="flac">FLAC</option>
          <option value="mp3">MP3</option>
        </select>
      </label>
      <RunButton
        {...t}
        disabled={!file || (job !== null && (job.status === "queued" || job.status === "processing"))}
        label={label}
        onClick={async () => {
          if (!file) return;
          const fd = new FormData();
          fd.append("file", file);
          fd.append("target", target);
          fd.append("export_format", fmt);
          const r = await t.run("/api/tools/isolate", fd);
          if (r) setJob(r as unknown as JobStatus);
        }}
      />
      <ErrorBox error={t.error} />
      {job && (
        <div className="mt-5 rounded-xl border border-white/10 bg-[#111522] p-4">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium">
              {job.status === "completed" ? "Isolation terminée" : job.status === "failed" ? "Échec" : job.stage_message}
            </span>
            <span className="font-mono text-xs text-[#94A3B8]">{job.progress.toFixed(1)} %</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full bg-gradient-to-r from-[#8B5CF6] to-[#22D3EE] transition-all" style={{ width: `${job.progress}%` }} />
          </div>
          {job.status === "failed" && <ErrorBox error={job.error_message} />}
          {job.status === "completed" && (
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                onClick={() => downloadAuthenticatedBlob(`/api/jobs/${job.id}/download?stem=${target}&format=${fmt}`, `${target}.${fmt}`)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#8B5CF6] px-4 py-2 text-sm font-semibold"
              >
                <Download className="h-4 w-4" /> Télécharger « {target} »
              </button>
              <Link
                href={`/studio/${job.id}`}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-[#171D2B] px-4 py-2 text-sm"
              >
                Ouvrir dans le studio multipiste
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- Tool 6: Trimmer ---------------- */
function TrimmerTool() {
  const [file, setFile] = useState<File | null>(null);
  const [dur, setDur] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [fi, setFi] = useState(0.02);
  const [fo, setFo] = useState(0.5);
  const [fmt, setFmt] = useState("wav");
  const t = useToolRunner();

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const a = new Audio();
    a.preload = "metadata";
    a.onloadedmetadata = () => {
      const d = Number.isFinite(a.duration) ? a.duration : 0;
      setDur(d);
      setStart(0);
      setEnd(d);
      URL.revokeObjectURL(url);
    };
    a.src = url;
  }, [file]);

  return (
    <div>
      <FilePicker file={file} onChange={setFile} />
      {dur > 0 && <p className="mt-2 text-xs text-[#94A3B8]">Durée détectée : {formatDuration(dur)} ({dur.toFixed(2)} s)</p>}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <label className="text-xs text-[#94A3B8]">
          Début (s)
          <input type="number" step="0.01" min={0} value={start} onChange={(e) => setStart(parseFloat(e.target.value) || 0)} className={fieldCls} />
        </label>
        <label className="text-xs text-[#94A3B8]">
          Fin (s)
          <input type="number" step="0.01" min={0} value={end} onChange={(e) => setEnd(parseFloat(e.target.value) || 0)} className={fieldCls} />
        </label>
        <label className="text-xs text-[#94A3B8]">
          Fondu entrée (s)
          <input type="number" step="0.01" min={0} max={10} value={fi} onChange={(e) => setFi(parseFloat(e.target.value) || 0)} className={fieldCls} />
        </label>
        <label className="text-xs text-[#94A3B8]">
          Fondu sortie (s)
          <input type="number" step="0.01" min={0} max={10} value={fo} onChange={(e) => setFo(parseFloat(e.target.value) || 0)} className={fieldCls} />
        </label>
        <label className="text-xs text-[#94A3B8]">
          Format
          <select value={fmt} onChange={(e) => setFmt(e.target.value)} className={fieldCls}>
            <option value="wav">WAV</option>
            <option value="flac">FLAC</option>
            <option value="mp3">MP3</option>
          </select>
        </label>
      </div>
      <RunButton
        {...t}
        disabled={!file || end <= start}
        label="Découper"
        onClick={() => {
          if (!file) return;
          const fd = new FormData();
          fd.append("file", file);
          fd.append("start_sec", String(start));
          fd.append("end_sec", String(end));
          fd.append("fade_in_sec", String(fi));
          fd.append("fade_out_sec", String(fo));
          fd.append("export_format", fmt);
          void t.run("/api/tools/trim", fd);
        }}
      />
      <ErrorBox error={t.error} />
      {t.result && <ResultCard result={t.result} />}
    </div>
  );
}

/* ---------------- Tool 7: Normalizer ---------------- */
function NormalizerTool() {
  const [file, setFile] = useState<File | null>(null);
  const [method, setMethod] = useState<"lufs" | "peak">("lufs");
  const [lufs, setLufs] = useState(-14);
  const [peak, setPeak] = useState(-1);
  const [fmt, setFmt] = useState("wav");
  const t = useToolRunner();
  return (
    <div>
      <p className="mb-4 rounded-lg border border-white/10 bg-[#111522] px-3 py-2 text-xs text-[#94A3B8]">
        <b className="text-[#F8FAFC]">LUFS</b> : mesure de sonie intégrée ITU-R BS.1770-4 (filtre K, double gating −70 LUFS / −10 LU),
        avec plafond de crête protégé par limiteur doux. <b className="text-[#F8FAFC]">Peak</b> : gain appliqué pour amener la crête
        au niveau cible en dBFS.
      </p>
      <FilePicker file={file} onChange={setFile} />
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <label className="text-xs text-[#94A3B8]">
          Méthode
          <select value={method} onChange={(e) => setMethod(e.target.value as "lufs" | "peak")} className={fieldCls}>
            <option value="lufs">LUFS (BS.1770-4)</option>
            <option value="peak">Peak dBFS</option>
          </select>
        </label>
        <label className="text-xs text-[#94A3B8]">
          Cible LUFS
          <select value={lufs} onChange={(e) => setLufs(parseFloat(e.target.value))} className={fieldCls} disabled={method !== "lufs"}>
            <option value={-14}>−14 (Spotify / YouTube)</option>
            <option value={-16}>−16 (Apple Music / Podcast)</option>
            <option value={-23}>−23 (EBU R128 broadcast)</option>
            <option value={-9}>−9 (Club / master fort)</option>
          </select>
        </label>
        <label className="text-xs text-[#94A3B8]">
          Plafond crête (dBFS)
          <input type="number" step="0.1" max={-0.1} min={-12} value={peak} onChange={(e) => setPeak(parseFloat(e.target.value) || -1)} className={fieldCls} />
        </label>
        <label className="text-xs text-[#94A3B8]">
          Format
          <select value={fmt} onChange={(e) => setFmt(e.target.value)} className={fieldCls}>
            <option value="wav">WAV</option>
            <option value="flac">FLAC</option>
            <option value="mp3">MP3</option>
          </select>
        </label>
      </div>
      <RunButton
        {...t}
        disabled={!file}
        label="Normaliser"
        onClick={() => {
          if (!file) return;
          const fd = new FormData();
          fd.append("file", file);
          fd.append("method", method);
          fd.append("target_lufs", String(lufs));
          fd.append("target_peak_dbfs", String(peak));
          fd.append("export_format", fmt);
          void t.run("/api/tools/normalize", fd);
        }}
      />
      <ErrorBox error={t.error} />
      {t.result && <ResultCard result={t.result} />}
    </div>
  );
}

/* ---------------- Tool 8: Stem Mixer ---------------- */
interface MixRow {
  key: string;
  label: string;
  volume: number;
  pan: number;
  muted: boolean;
  solo: boolean;
}

function MixerTool() {
  const [source, setSource] = useState<"files" | "project">("project");
  const [files, setFiles] = useState<File[]>([]);
  const [jobs, setJobs] = useState<JobStatus[]>([]);
  const [jobId, setJobId] = useState("");
  const [rows, setRows] = useState<MixRow[]>([]);
  const [master, setMaster] = useState(1);
  const [fmt, setFmt] = useState("wav");
  const t = useToolRunner();

  useEffect(() => {
    apiFetch<{ jobs: JobStatus[] }>("/api/jobs")
      .then((d) => setJobs(d.jobs.filter((j) => j.status === "completed")))
      .catch(() => setJobs([]));
  }, []);

  useEffect(() => {
    if (source !== "project" || !jobId) return;
    apiFetch<{ results: { stems: Array<{ id: string; name: string }> } }>(`/api/jobs/${jobId}/results`)
      .then((d) =>
        setRows(d.results.stems.map((s) => ({ key: s.id, label: s.name, volume: 1, pan: 0, muted: false, solo: false })))
      )
      .catch(() => setRows([]));
  }, [jobId, source]);

  useEffect(() => {
    if (source !== "files") return;
    setRows(files.map((f, i) => ({ key: String(i), label: f.name, volume: 1, pan: 0, muted: false, solo: false })));
  }, [files, source]);

  const patch = (key: string, p: Partial<MixRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  return (
    <div>
      <div className="mb-4 inline-flex rounded-lg border border-white/10 bg-[#111522] p-1 text-sm">
        <button onClick={() => setSource("project")} className={`rounded-md px-3 py-1.5 ${source === "project" ? "bg-[#8B5CF6]" : "text-[#94A3B8]"}`}>
          Depuis un projet séparé
        </button>
        <button onClick={() => setSource("files")} className={`rounded-md px-3 py-1.5 ${source === "files" ? "bg-[#8B5CF6]" : "text-[#94A3B8]"}`}>
          Importer 2 à 8 fichiers
        </button>
      </div>

      {source === "project" ? (
        jobs.length === 0 ? (
          <p className="text-sm text-[#94A3B8]">
            Aucun projet terminé disponible dans votre session.{" "}
            <Link href="/studio" className="text-[#22D3EE] underline">
              Lancez une séparation
            </Link>{" "}
            ou importez vos propres pistes.
          </p>
        ) : (
          <select value={jobId} onChange={(e) => setJobId(e.target.value)} className={fieldCls}>
            <option value="">Choisir un projet…</option>
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title} — {j.stem_count} pistes ({j.model_name})
              </option>
            ))}
          </select>
        )
      ) : (
        <label className="flex cursor-pointer flex-col items-center rounded-xl border border-dashed border-white/15 bg-[#111522] px-4 py-6 text-sm text-[#94A3B8] hover:border-[#8B5CF6]/50">
          <Upload className="h-5 w-5 text-[#A78BFA]" />
          {files.length ? `${files.length} fichier(s) sélectionné(s)` : "Sélectionnez 2 à 8 pistes audio"}
          <input
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 8))}
          />
        </label>
      )}

      {rows.length > 0 && (
        <div className="mt-4 space-y-2">
          {rows.map((r) => (
            <div key={r.key} className="grid grid-cols-1 items-center gap-2 rounded-lg border border-white/10 bg-[#111522] p-2.5 sm:grid-cols-[1fr_auto_160px_140px]">
              <span className="truncate text-sm">{r.label}</span>
              <div className="flex gap-1">
                <button onClick={() => patch(r.key, { solo: !r.solo })} className={`h-7 w-7 rounded text-xs font-bold ${r.solo ? "bg-[#F59E0B] text-black" : "border border-white/10 text-[#94A3B8]"}`}>S</button>
                <button onClick={() => patch(r.key, { muted: !r.muted })} className={`h-7 w-7 rounded text-xs font-bold ${r.muted ? "bg-[#EF4444]" : "border border-white/10 text-[#94A3B8]"}`}>M</button>
              </div>
              <label className="flex items-center gap-2 text-[10px] text-[#94A3B8]">
                Vol
                <input type="range" min={0} max={1.5} step={0.01} value={r.volume} onChange={(e) => patch(r.key, { volume: parseFloat(e.target.value) })} className="studio-slider w-full" />
                <span className="w-8 font-mono">{Math.round(r.volume * 100)}%</span>
              </label>
              <label className="flex items-center gap-2 text-[10px] text-[#94A3B8]">
                Pan
                <input type="range" min={-1} max={1} step={0.01} value={r.pan} onChange={(e) => patch(r.key, { pan: parseFloat(e.target.value) })} className="studio-slider w-full" />
              </label>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <label className="flex items-center gap-2 text-xs text-[#94A3B8]">
              Master
              <input type="range" min={0} max={2} step={0.01} value={master} onChange={(e) => setMaster(parseFloat(e.target.value))} className="studio-slider w-32" />
              <span className="font-mono">{Math.round(master * 100)}%</span>
            </label>
            <select value={fmt} onChange={(e) => setFmt(e.target.value)} className="rounded-lg border border-white/10 bg-[#111522] px-3 py-1.5 text-sm">
              <option value="wav">WAV</option>
              <option value="flac">FLAC</option>
              <option value="mp3">MP3</option>
            </select>
          </div>
        </div>
      )}

      <RunButton
        {...t}
        disabled={source === "project" ? !jobId || rows.length === 0 : files.length < 2}
        label="Générer le mixage"
        onClick={() => {
          const fd = new FormData();
          if (source === "project") {
            fd.append("job_id", jobId);
            fd.append("mix_config_json", JSON.stringify(rows.map((r) => ({ id: r.key, volume: r.volume, pan: r.pan, muted: r.muted, solo: r.solo }))));
          } else {
            files.forEach((f) => fd.append("files", f));
            fd.append("mix_config_json", JSON.stringify(rows.map((r) => ({ volume: r.volume, pan: r.pan, muted: r.muted, solo: r.solo }))));
          }
          fd.append("master_volume", String(master));
          fd.append("export_format", fmt);
          void t.run("/api/tools/mix", fd);
        }}
      />
      <ErrorBox error={t.error} />
      {t.result && <ResultCard result={t.result} />}
    </div>
  );
}

/* ---------------- Tool 9: Audio Information ---------------- */
interface AudioInfo {
  filename: string;
  format: string;
  codec: string;
  duration_seconds: number;
  sample_rate: number;
  bit_depth: number;
  bit_rate_kbps: number | null;
  channels: number;
  channel_layout: string;
  size_bytes: number;
  peak_dbfs: number;
  rms_dbfs: number;
  integrated_lufs: number;
  is_silent: boolean;
  estimated_bpm: number | null;
  stereo_correlation: number | null;
  waveform_peaks: number[];
}

function InfoTool() {
  const [file, setFile] = useState<File | null>(null);
  const t = useToolRunner();
  const info = t.result as unknown as AudioInfo | null;
  const metrics: Array<[string, string]> = info
    ? [
        ["Durée", `${formatDuration(info.duration_seconds)} (${info.duration_seconds.toFixed(2)} s)`],
        ["Sample rate", `${info.sample_rate.toLocaleString("fr-FR")} Hz`],
        ["Bit depth", `${info.bit_depth} bits`],
        ["Canaux", `${info.channels} (${info.channel_layout})`],
        ["Taille", formatBytes(info.size_bytes)],
        ["Format / Codec", `${info.format} / ${info.codec}`],
        ["Débit", info.bit_rate_kbps ? `${info.bit_rate_kbps} kbps` : "—"],
        ["Sonie intégrée", `${info.integrated_lufs} LUFS`],
        ["Crête", `${info.peak_dbfs} dBFS`],
        ["RMS", `${info.rms_dbfs} dBFS`],
        ["Tempo estimé", info.estimated_bpm ? `${info.estimated_bpm} BPM (estimation)` : "—"],
        ["Corrélation stéréo", info.stereo_correlation !== null ? String(info.stereo_correlation) : "—"],
      ]
    : [];
  return (
    <div>
      <FilePicker file={file} onChange={setFile} />
      <RunButton
        {...t}
        disabled={!file}
        label="Analyser"
        onClick={() => {
          if (!file) return;
          const fd = new FormData();
          fd.append("file", file);
          void t.run("/api/tools/info", fd);
        }}
      />
      <ErrorBox error={t.error} />
      {info && (
        <div className="mt-5 rounded-xl border border-white/10 bg-[#111522] p-4">
          <p className="truncate text-sm font-semibold">{info.filename}</p>
          {info.is_silent && <p className="mt-1 text-xs text-[#F59E0B]">Fichier silencieux détecté (crête &lt; −80 dBFS).</p>}
          <div className="mt-3 flex h-16 items-center gap-[1px]">
            {info.waveform_peaks.map((p, i) => (
              <div key={i} className="flex-1 rounded-sm bg-[#8B5CF6]" style={{ height: `${Math.max(2, p * 100)}%`, opacity: 0.85 }} />
            ))}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {metrics.map(([k, v]) => (
              <div key={k} className="rounded-lg bg-[#171D2B] px-3 py-2">
                <dt className="text-[10px] uppercase tracking-wide text-[#94A3B8]">{k}</dt>
                <dd className="mt-0.5 font-mono text-sm">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}

export default function ToolsPage() {
  const [active, setActive] = useState<ToolId>("convert");
  const current = TOOLS.find((x) => x.id === active)!;
  const CurrentIcon = current.icon;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#22D3EE]">Suite d&apos;outils</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Outils audio STEMORA</h1>
        <p className="mt-3 text-[#94A3B8]">
          Neuf outils réellement exécutés sur le moteur STEMORA : traitement DSP (FFmpeg, libsoxr, BS.1770-4) et inférence
          neuronale HTDemucs v4 pour les isolateurs.
        </p>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[280px_1fr]">
        <nav className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1">
          {TOOLS.map((tool) => {
            const Icon = tool.icon;
            const on = tool.id === active;
            return (
              <button
                key={tool.id}
                onClick={() => setActive(tool.id)}
                className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                  on ? "border-[#8B5CF6]/50 bg-[#8B5CF6]/10" : "border-white/[0.07] bg-[#111522] hover:border-white/15"
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${on ? "text-[#A78BFA]" : "text-[#94A3B8]"}`} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">{tool.name}</span>
                  <span className="hidden truncate text-[11px] text-[#94A3B8] sm:block">{tool.desc}</span>
                </span>
              </button>
            );
          })}
        </nav>

        <section className="rounded-2xl border border-white/10 bg-[#171D2B] p-5 sm:p-6">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#8B5CF6]/15">
              <CurrentIcon className="h-5 w-5 text-[#A78BFA]" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">{current.name}</h2>
              <p className="text-xs text-[#94A3B8]">{current.desc}</p>
            </div>
            <BarChart3 className="ml-auto hidden h-5 w-5 text-[#22D3EE]/40 sm:block" />
          </div>
          {active === "convert" && <ConverterTool />}
          {active === "vocals" && <IsolatorTool target="vocals" label="Isoler les voix" />}
          {active === "instrumental" && <IsolatorTool target="instrumental" label="Extraire l'instrumental" />}
          {active === "drums" && <IsolatorTool target="drums" label="Isoler la batterie" />}
          {active === "bass" && <IsolatorTool target="bass" label="Isoler la basse" />}
          {active === "trim" && <TrimmerTool />}
          {active === "normalize" && <NormalizerTool />}
          {active === "mix" && <MixerTool />}
          {active === "info" && <InfoTool />}
        </section>
      </div>
    </div>
  );
}
