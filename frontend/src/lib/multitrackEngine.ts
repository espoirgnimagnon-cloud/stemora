/**
 * STEMORA Synchronized Web Audio Multitrack Engine
 * Uses a single shared hardware AudioContext clock so all separated stems
 * play, pause, seek, mute, solo, pan, and A/B switch with 0.00ms phase drift.
 */

export interface TrackControlState {
  id: string;
  volume: number; // 0.0 .. 1.5
  muted: boolean;
  solo: boolean;
  pan: number; // -1.0 .. 1.0
}

interface InternalTrackNode {
  id: string;
  buffer: AudioBuffer;
  gainNode: GainNode;
  panNode: StereoPannerNode;
  sourceNode: AudioBufferSourceNode | null;
}

export class SynchronizedMultitrackEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private originalGain: GainNode | null = null;
  private originalBuffer: AudioBuffer | null = null;
  private originalSource: AudioBufferSourceNode | null = null;

  private tracks: Map<string, InternalTrackNode> = new Map();
  private states: Map<string, TrackControlState> = new Map();

  private isPlaying = false;
  private abOriginalActive = false;
  private masterVolume = 1.0;
  private duration = 0;

  private startedAtCtxTime = 0;
  private pausedOffset = 0;
  private onEndedCallback?: () => void;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.originalGain = this.ctx.createGain();
      this.originalGain.gain.value = 0;
      this.originalGain.connect(this.masterGain);
    }
    return this.ctx;
  }

  async loadStems(
    stemInputs: Array<{ id: string; url: string }>,
    originalUrl?: string,
    onLoadProgress?: (loaded: number, total: number) => void
  ): Promise<number> {
    this.stop();
    this.disposeTracks();

    const ctx = this.ensureContext();
    const total = stemInputs.length + (originalUrl ? 1 : 0);
    let completed = 0;

    const decodeOne = async (url: string): Promise<AudioBuffer> => {
      const resp = await fetch(url);
      if (!resp.ok) {
        throw new Error(`Impossible de charger le flux audio (${resp.status})`);
      }
      const arrayBuf = await resp.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
      completed += 1;
      onLoadProgress?.(completed, total);
      return audioBuf;
    };

    const decodedStems = await Promise.all(
      stemInputs.map(async (s) => ({
        id: s.id,
        buffer: await decodeOne(s.url),
      }))
    );

    let maxDur = 0;
    for (const item of decodedStems) {
      const gainNode = ctx.createGain();
      const panNode = ctx.createStereoPanner();
      gainNode.connect(panNode);
      panNode.connect(this.masterGain!);

      this.tracks.set(item.id, {
        id: item.id,
        buffer: item.buffer,
        gainNode,
        panNode,
        sourceNode: null,
      });
      this.states.set(item.id, {
        id: item.id,
        volume: 1.0,
        muted: false,
        solo: false,
        pan: 0.0,
      });
      if (item.buffer.duration > maxDur) maxDur = item.buffer.duration;
    }

    if (originalUrl) {
      try {
        this.originalBuffer = await decodeOne(originalUrl);
        if (this.originalBuffer.duration > maxDur) {
          maxDur = this.originalBuffer.duration;
        }
      } catch {
        this.originalBuffer = null;
      }
    }

    this.duration = maxDur;
    this.applyMixerGains(true);
    return this.duration;
  }

  setOnEnded(cb: () => void): void {
    this.onEndedCallback = cb;
  }

  getDuration(): number {
    return this.duration;
  }

  getIsPlaying(): boolean {
    return this.isPlaying;
  }

  getCurrentTime(): number {
    if (!this.isPlaying || !this.ctx) {
      return Math.min(this.duration, Math.max(0, this.pausedOffset));
    }
    const elapsed = this.ctx.currentTime - this.startedAtCtxTime;
    const pos = this.pausedOffset + Math.max(0, elapsed);
    if (pos >= this.duration && this.duration > 0) {
      return this.duration;
    }
    return pos;
  }

  async play(fromOffset?: number): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    if (typeof fromOffset === "number") {
      this.pausedOffset = Math.max(0, Math.min(this.duration, fromOffset));
    } else if (this.pausedOffset >= this.duration - 0.02) {
      this.pausedOffset = 0;
    }

    this.stopSourcesOnly();

    // Schedule all AudioBufferSourceNodes atomically 18ms in the future for 0.00ms inter-stem skew
    const startAt = ctx.currentTime + 0.018;
    const offset = this.pausedOffset;
    let longestSource: AudioBufferSourceNode | null = null;
    let longestDur = -1;

    this.tracks.forEach((track) => {
      if (offset < track.buffer.duration) {
        const src = ctx.createBufferSource();
        src.buffer = track.buffer;
        src.connect(track.gainNode);
        src.start(startAt, offset);
        track.sourceNode = src;
        if (track.buffer.duration > longestDur) {
          longestDur = track.buffer.duration;
          longestSource = src;
        }
      }
    });

    if (this.originalBuffer && this.originalGain && offset < this.originalBuffer.duration) {
      const origSrc = ctx.createBufferSource();
      origSrc.buffer = this.originalBuffer;
      origSrc.connect(this.originalGain);
      origSrc.start(startAt, offset);
      this.originalSource = origSrc;
    }

    this.startedAtCtxTime = startAt;
    this.isPlaying = true;
    this.applyMixerGains(true);

    if (longestSource) {
      (longestSource as AudioBufferSourceNode).onended = () => {
        if (this.isPlaying && this.getCurrentTime() >= this.duration - 0.08) {
          this.isPlaying = false;
          this.pausedOffset = 0;
          this.stopSourcesOnly();
          this.onEndedCallback?.();
        }
      };
    }
  }

  pause(): void {
    if (!this.isPlaying) return;
    this.pausedOffset = this.getCurrentTime();
    this.isPlaying = false;
    this.stopSourcesOnly();
  }

  stop(): void {
    this.isPlaying = false;
    this.pausedOffset = 0;
    this.stopSourcesOnly();
  }

  seek(targetSeconds: number): void {
    const clamped = Math.max(0, Math.min(this.duration, targetSeconds));
    this.pausedOffset = clamped;
    if (this.isPlaying) {
      void this.play(clamped);
    }
  }

  setTrackState(id: string, patch: Partial<TrackControlState>): TrackControlState | null {
    const cur = this.states.get(id);
    if (!cur) return null;
    const updated: TrackControlState = { ...cur, ...patch };
    this.states.set(id, updated);
    this.applyMixerGains(false);
    return updated;
  }

  soloSingleTrack(id: string): Map<string, TrackControlState> {
    const target = this.states.get(id);
    if (!target) return this.states;
    const othersSolo = Array.from(this.states.values()).some((s) => s.id !== id && s.solo);
    const shouldEnableOnlyThis = !target.solo || othersSolo;
    this.states.forEach((s, key) => {
      this.states.set(key, {
        ...s,
        solo: shouldEnableOnlyThis ? key === id : false,
        muted: key === id && shouldEnableOnlyThis ? false : s.muted,
      });
    });
    this.applyMixerGains(false);
    return new Map(this.states);
  }

  resetAllTracks(): Map<string, TrackControlState> {
    this.abOriginalActive = false;
    this.states.forEach((s, key) => {
      this.states.set(key, { ...s, volume: 1.0, muted: false, solo: false, pan: 0.0 });
    });
    this.applyMixerGains(false);
    return new Map(this.states);
  }

  setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1.5, vol));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.008);
    }
  }

  setABOriginalMode(active: boolean): boolean {
    if (!this.originalBuffer) return false;
    this.abOriginalActive = active;
    this.applyMixerGains(false);
    return this.abOriginalActive;
  }

  hasOriginalReference(): boolean {
    return this.originalBuffer !== null;
  }

  getAllTrackStates(): Record<string, TrackControlState> {
    const out: Record<string, TrackControlState> = {};
    this.states.forEach((v, k) => {
      out[k] = { ...v };
    });
    return out;
  }

  private applyMixerGains(immediate: boolean): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const tau = immediate ? 0.001 : 0.008;
    const anySolo = Array.from(this.states.values()).some((s) => s.solo);

    this.tracks.forEach((track, id) => {
      const st = this.states.get(id);
      if (!st) return;
      const audible = !this.abOriginalActive && !st.muted && (!anySolo || st.solo);
      const targetGain = audible ? st.volume : 0.0;
      track.gainNode.gain.setTargetAtTime(targetGain, now, tau);
      track.panNode.pan.setTargetAtTime(st.pan, now, tau);
    });

    if (this.originalGain) {
      const origTarget = this.abOriginalActive ? 1.0 : 0.0;
      this.originalGain.gain.setTargetAtTime(origTarget, now, tau);
    }
  }

  private stopSourcesOnly(): void {
    this.tracks.forEach((track) => {
      if (track.sourceNode) {
        try {
          track.sourceNode.onended = null;
          track.sourceNode.stop();
          track.sourceNode.disconnect();
        } catch {
          // already stopped
        }
        track.sourceNode = null;
      }
    });
    if (this.originalSource) {
      try {
        this.originalSource.stop();
        this.originalSource.disconnect();
      } catch {
        // ignore
      }
      this.originalSource = null;
    }
  }

  private disposeTracks(): void {
    this.tracks.forEach((t) => {
      try {
        t.gainNode.disconnect();
        t.panNode.disconnect();
      } catch {
        // ignore
      }
    });
    this.tracks.clear();
    this.states.clear();
    this.originalBuffer = null;
    this.abOriginalActive = false;
  }

  destroy(): void {
    this.stop();
    this.disposeTracks();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.originalGain = null;
    }
  }
}
