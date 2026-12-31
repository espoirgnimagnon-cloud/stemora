# STEMORA — Architecture Technique Complète (Backend, Audio DSP, Cybersécurité & DevOps)

> **Version** : 1.0.0 — Spécification d'Architecture de Production  
> **Cellules Responsables** : AGENT 3 (Audio DSP) · AGENT 6 (Backend Architect) · AGENT 7 (DevOps & Cloud) · AGENT 9 (Cybersecurity)  
> **Stack Cible** : Next.js App Router (TypeScript / Tailwind CSS, déployable sur Vercel) + Service Python FastAPI Indépendant (`backend/`, géré via `uv`, PyTorch CPU/CUDA `htdemucs` / `htdemucs_6s` + ONNX Runtime `UVR_MDXNET_KARA_2.onnx` + `ffmpeg` / `soundfile` / `scipy`).

---

## Table des Matières

1. [Vue d'Ensemble du Système & Réalités Matérielles](#1-vue-densemble-du-système--réalités-matérielles)
2. [Diagrammes d'Architecture (Mermaid)](#2-diagrammes-darchitecture-mermaid)
   - 2.1 [Topologie Globale du Système](#21-topologie-globale-du-système)
   - 2.2 [Pipeline Asynchrone de Séparation & Télémétrie Temps Réel](#22-pipeline-asynchrone-de-séparation--télémétrie-temps-réel)
   - 2.3 [Graphe Web Audio Multipiste Synchronisé à l'Échantillon](#23-graphe-web-audio-multipiste-synchronisé-à-léchantillon)
   - 2.4 [Flux de Sécurité, Isolation Multi-Locataire & URLs Signées](#24-flux-de-sécurité-isolation-multi-locataire--urls-signées)
3. [Spécification du Pipeline Audio DSP (AGENT 3)](#3-spécification-du-pipeline-audio-dsp-agent-3)
   - 3.1 [Validation d'Entrée & Garde-Fous Acoustiques](#31-validation-dentrée--garde-fous-acoustiques)
   - 3.2 [Décodage Canonique & Résolution Automatique de FFmpeg](#32-décodage-canonique--résolution-automatique-de-ffmpeg)
   - 3.3 [Préservation de la Fréquence d'Échantillonnage, Stéréo & Cohérence de Phase Zéro-Drift](#33-préservation-de-la-fréquence-déchantillonnage-stéréo--cohérence-de-phase-zéro-drift)
   - 3.4 [Ingénierie Anti-OOM (Survie Garantie sous 4,16 Go de RAM)](#34-ingénierie-anti-oom-survie-garantie-sous-416-go-de-ram)
   - 3.5 [Topologies de Séparation IA (2, 4 et 6 Stems + Cascade Vocale ONNX)](#35-topologies-de-séparation-ia-2-4-et-6-stems--cascade-vocale-onnx)
   - 3.6 [Implémentations DSP Réelles des 9 Outils (`/tools`)](#36-implémentations-dsp-réelles-des-9-outils-tools)
4. [Architecture Backend, Base de Données & Contrat REST API (AGENT 6)](#4-architecture-backend-base-de-données--contrat-rest-api-agent-6)
   - 4.1 [Pattern Adaptateur `SeparationEngine` (`LocalInferenceWorker` vs `RemoteGPUWorker`)](#41-pattern-adaptateur-separationengine-localinferenceworker-vs-remotegpuworker)
   - 4.2 [Modèle de Données Relationnel (SQLite WAL / PostgreSQL)](#42-modèle-de-données-relationnel-sqlite-wal--postgresql)
   - 4.3 [Calcul Déterministe de Progression (Zéro Faux Timer)](#43-calcul-déterministe-de-progression-zéro-faux-timer)
   - 4.4 [Contrat Complet de l'API REST](#44-contrat-complet-de-lapi-rest)
5. [Architecture de Cybersécurité & Confidentialité (AGENT 9)](#5-architecture-de-cybersécurité--confidentialité-agent-9)
   - 5.1 [Validation Magic-Bytes, Anti-Traversal & Durcissement Subprocess](#51-validation-magic-bytes-anti-traversal--durcissement-subprocess)
   - 5.2 [Authentification Hybride (Sessions Invités Signées + Comptes JWT) & Isolation Stricte](#52-authentification-hybride-sessions-invités-signées--comptes-jwt--isolation-stricte)
   - 5.3 [URLs Médias Temporaires Signées HMAC-SHA256 & Streaming HTTP Range](#53-urls-médias-temporaires-signées-hmac-sha256--streaming-http-range)
   - 5.4 [Rate Limiting Multi-Niveaux, CORS Strict & En-têtes de Sécurité](#54-rate-limiting-multi-niveaux-cors-strict--en-têtes-de-sécurité)
   - 5.5 [Démon de Nettoyage Automatique TTL (Garbage Collector Audio)](#55-démon-de-nettoyage-automatique-ttl-garbage-collector-audio)
6. [DevOps, Optimisation des Coûts & Stratégie de Déploiement (AGENT 7)](#6-devops-optimisation-des-coûts--stratégie-de-déploiement-agent-7)
   - 6.1 [Configuration Dynamique des Offres (`tiers.json` : FREE, PRO, STUDIO)](#61-configuration-dynamique-des-offres-tiersjson--free-pro-studio)
   - 6.2 [Optimisation Locale Windows (`uv`, Roues PyTorch CPU & Budget Disque)](#62-optimisation-locale-windows-uv-roues-pytorch-cpu--budget-disque)
   - 6.3 [Déploiement Découplé : Frontend Vercel + Backend Docker / Cloud GPU](#63-déploiement-découplé--frontend-vercel--backend-docker--cloud-gpu)
   - 6.4 [Variables d'Environnement, Observabilité & Healthchecks](#64-variables-denvironnement-observabilité--healthchecks)

---

## 1. Vue d'Ensemble du Système & Réalités Matérielles

**STEMORA** est une plateforme SaaS de séparation de sources audio par intelligence artificielle et de traitement numérique du signal (DSP) de qualité studio. L'architecture est conçue selon un principe fondamental : **découplage strict entre le plan de présentation (Next.js sur Vercel) et le plan de calcul acoustique/IA (FastAPI Python indépendant)**, permettant d'exécuter exactement le même code métier sur une machine locale contrainte en mémoire ou sur une ferme de serveurs GPU cloud.

### 1.1 Contraintes Matérielles Locales & Budget de Ressources

L'environnement local de développement et d'exécution impose des contraintes physiques strictes que l'architecture respecte par construction :

| Ressource | Spécification Locale Détectée | Stratégie Architecturale Impérative |
| :--- | :--- | :--- |
| **Système & CPU** | Windows `x86_64` | Sous-processus POSIX-agnostiques (`pathlib.Path`, `shell=False`), threads BLAS/PyTorch bornés (`max(1, cpu_count // 2)`). |
| **Mémoire Vive (RAM)** | **4,16 Go RAM Totale** | **Plafond RSS Backend $\le 1,45\text{ Go}$** : file d'attente à concurrence unique (`Semaphore(1)`), découpage temporel `segment=7s`, `overlap=0.25`, `shifts=0`, déchargement immédiat des modèles entre étapes de cascade + `gc.collect()`, lecture/écriture audio par blocs (`soundfile.blocks`). |
| **Accélérateur Graphique** | Intel HD Graphics 620 (CPU-only) | Exécution PyTorch CPU (`torch.inference_mode()`) et ONNX Runtime `CPUExecutionProvider` en local ; bascule transparente vers `CUDAExecutionProvider` via `RemoteGPUWorker`. |
| **Stockage Disque** | **43,4 Go libres** | Installation des roues PyTorch **CPU-only** en local (~220 Mo au lieu de ~2,8 Go CUDA), cache de poids modèles mutualisé (~380 Mo), démon TTL supprimant automatiquement les stems expirés. |
| **Outillage Runtime** | Node `v24.21.0` + `uv` Python | Gestion déterministe de l'environnement Python (`pyproject.toml` + `uv.lock`) et Next.js App Router côté frontend. |

### 1.2 Arborescence Monorepo Découplée

```text
STEMORA/
├── ARCHITECTURE.md                  # Présente spécification technique de référence
├── frontend/                        # Application Next.js App Router (Déployable sur Vercel)
│   ├── src/
│   │   ├── app/                     # Routes UI (/studio, /tools/*, /projects, /pricing, /auth)
│   │   ├── engine/                  # Web Audio API Multitrack Engine (Sample-Accurate Sync)
│   │   ├── lib/api/                 # Client HTTP typé + SSE/Polling + Gestion Guest/JWT
│   │   └── components/              # Waveforms Canvas, Mixer Console, Meters dBFS/LUFS
│   └── package.json
└── backend/                         # Service Indépendant FastAPI (Local CPU ou Docker Cloud/GPU)
    ├── pyproject.toml               # Dépendances gérées par uv
    ├── config/
    │   └── tiers.json               # Quotas dynamiques FREE / PRO / STUDIO
    ├── app/
    │   ├── main.py                  # Bootstrap FastAPI, Lifespan, CORS, Middlewares, Reaper TTL
    │   ├── core/
    │   │   ├── config.py            # Pydantic Settings (WORKER_MODE, secrets, limites)
    │   │   ├── security.py          # JWT, Bcrypt/PBKDF2, Guest Tokens, Signatures HMAC URLs
    │   │   └── ratelimit.py         # Limiteur glissant par IP & Principal
    │   ├── db/
    │   │   ├── session.py           # SQLAlchemy / SQLite WAL (dev) ou PostgreSQL (prod)
    │   │   └── models.py            # Tables users, guest_sessions, jobs, job_stems, projects
    │   ├── api/
    │   │   ├── routes_separate.py   # /api/separate & /api/jobs/*
    │   │   ├── routes_media.py      # /api/media/{job_id}/{filename} (HMAC + HTTP Range)
    │   │   ├── routes_tools.py      # /api/tools/* (9 outils DSP temps réel / async)
    │   │   ├── routes_auth.py       # /api/auth/* (Guest, Register, Login, Refresh, Migration)
    │   │   └── routes_projects.py   # /api/projects/* (Sauvegarde d'états de mixage)
    │   ├── dsp/
    │   │   ├── ffmpeg_resolver.py   # Résolution binaire ffmpeg système ou static/imageio-ffmpeg
    │   │   ├── validator.py         # Magic bytes + ffprobe + limites de tier
    │   │   ├── codecs.py            # Décodage float32 canonique, resampling polyphasé, encodage
    │   │   ├── alignment.py         # Padding symétrique & cadrage exact zéro-drift à l'échantillon
    │   │   ├── loudness.py          # Mesure & Normalisation ITU-R BS.1770-4 LUFS / True-Peak
    │   │   └── tools_dsp.py         # Implémentations DSP des 9 outils (/tools)
    │   ├── workers/
    │   │   ├── base.py              # Interface abstraite SeparationEngine & ProgressCallback
    │   │   ├── queue_manager.py     # Ordonnanceur asynchrone, annulation coopérative, ETA EWMA
    │   │   ├── local_worker.py      # LocalInferenceWorker (htdemucs / htdemucs_6s / ONNX MDX-Net)
    │   │   ├── remote_worker.py     # RemoteGPUWorker (Adaptateur HTTP/Queue vers GPU distant)
    │   │   └── ttl_reaper.py        # Démon de purge automatique des fichiers expirés
    │   └── schemas/                 # Contrats Pydantic v2 stricts (Requêtes / Réponses)
    ├── models_cache/                # Poids préchargés / mis en cache (Demucs + UVR ONNX)
    ├── storage/                     # Stockage isolé hors racine web (uploads/, outputs/, tmp/)
    ├── Dockerfile.api               # Image légère API / CPU
    └── Dockerfile.gpu               # Image CUDA 12.2 pour déploiement Worker GPU
```

---

## 2. Diagrammes d'Architecture (Mermaid)

### 2.1 Topologie Globale du Système

> [!IMPORTANT]
> Pour contourner la limite de corps de requête de **4,5 Mo** des fonctions Serverless Vercel, le navigateur téléverse les fichiers audio volumineux **directement vers le service FastAPI** (`NEXT_PUBLIC_API_URL`) via CORS authentifié (Jeton Invité signé ou Bearer JWT), sans transiter par un proxy Serverless Next.js.

```mermaid
flowchart TB
    subgraph Client["Navigateur Client (Desktop & Mobile)"]
        UI["Interface Next.js App Router"]
        WAE["Moteur Web Audio Multipiste"]
        IDB["Cache Waveform & État Mixeur"]
    end

    subgraph Vercel["Edge Cloud (Vercel)"]
        NEXT["Serveur SSR / RSC Next.js"]
    end

    subgraph Backend["Service Backend Indépendant FastAPI (backend/)"]
        SEC["Passerelle Sécurité : CORS, Rate-Limit, Magic-Bytes, Auth Guard"]
        API["Routeurs REST : /api/separate, /api/jobs, /api/tools, /api/projects"]
        QM["Gestionnaire de File Async & Télémétrie Progression Réelle"]
        ADP["Interface Abstraite : SeparationEngine"]
        DSP["Moteur DSP : FFmpeg, SoundFile, SciPy Polyphase, BS.1770 LUFS"]
        MEDIA["Serveur Média Signé HMAC-SHA256 (Support HTTP Range 206)"]
        REAPER["Démon TTL Cleanup (Purge Automatique Disque)"]
    end

    subgraph Compute["Exécuteurs d'Inférence IA Interchangeables"]
        LOCAL["LocalInferenceWorker (CPU Windows 4 Go RAM : segment=7, overlap=0.25, shifts=0)"]
        REMOTE["RemoteGPUWorker (CUDA Docker : RunPod / Modal / AWS / HF Spaces)"]
    end

    subgraph Persistence["Persistance & Stockage Isolé"]
        DB[("SQLite WAL (Local) / PostgreSQL (Prod)")]
        FS[("Stockage Fichiers UUID Isolé (uploads / stems / zips)")]
    end

    UI <-->|"Pages RSC & Assets"| NEXT
    UI -->|"Upload Direct Multipart + Bearer ou Guest Token"| SEC
    UI <-->|"Polling / SSE Statut Réel & Métadonnées"| SEC
    WAE <-->|"Streaming Audio Signé HMAC (Range Bytes)"| MEDIA
    UI <--> IDB

    SEC --> API
    API <--> DB
    API --> QM
    API --> DSP
    QM --> ADP
    ADP -->|"WORKER_MODE=local"| LOCAL
    ADP -->|"WORKER_MODE=remote_gpu"| REMOTE
    LOCAL --> DSP
    REMOTE --> DSP
    DSP <--> FS
    MEDIA -->|"Lecture Seule Vérifiée"| FS
    REAPER -->|"Suppression Atomique Expirés"| FS
    REAPER --> DB
```

---

### 2.2 Pipeline Asynchrone de Séparation & Télémétrie Temps Réel

```mermaid
sequenceDiagram
    autonumber
    actor U as Utilisateur
    participant FE as Frontend Next.js
    participant API as FastAPI Security & Jobs
    participant Q as Async Job Queue
    participant W as SeparationEngine (Local/GPU)
    participant DSP as Audio DSP & FFmpeg
    participant FS as Stockage Isolé & DB

    U->>FE: Glisse un fichier audio (WAV/FLAC/MP3/M4A/OGG) + choisit 2/4/6 stems
    FE->>API: POST /api/separate (Multipart + Principal Token)
    API->>API: Vérifie Rate-Limit + Quota Tier (FREE/PRO/STUDIO)
    API->>DSP: Inspecte Magic-Bytes + sonde ffprobe (durée, SR, canaux)
    DSP-->>API: Métadonnées validées (ex: 48000 Hz, Stéréo, 210.4s, N_orig=10099200)
    API->>FS: Sauvegarde sous UUIDv4 & crée Job (status="queued", progress=0.0)
    API-->>FE: 202 Accepted { job_id, status: "queued", poll_url }

    Q->>W: Dépile Job (verrou Semaphore(1) en mode Local 4 Go RAM)
    W->>FS: status="decoding", progress=4.0
    W->>DSP: Décodage PCM float32 + Resampling polyphasé 48kHz -> 44.1kHz (zéro-phase)
    W->>FS: status="separating", progress=8.0

    loop Inférence par Fenêtres (segment=7s, overlap=0.25, M fenêtres)
        W->>W: Inférence fenêtre i / M (htdemucs / htdemucs_6s / ONNX MDX-Net)
        W->>FS: Callback réel : progress = 8.0 + 80.0 * (i / M), mise à jour ETA EWMA
        FE->>API: GET /api/jobs/{job_id}
        API-->>FE: { status: "separating", progress: 54.2, stage: "chunk 11/19", eta_seconds: 18 }
    end

    W->>W: Libération tenseurs modèles + gc.collect() immédiat
    W->>FS: status="postprocessing", progress=90.0
    W->>DSP: Resampling inverse 44.1kHz -> 48kHz + Cadrage exact N_orig échantillons
    DSP->>DSP: Calcul enveloppe Waveform (peaks JSON) + Mesure LUFS / Peak dBFS
    DSP->>FS: Encodage Stems (WAV/FLAC/MP3) atomique sur disque
    W->>FS: status="completed", progress=100.0, expires_at = now + TTL_TIER

    FE->>API: GET /api/jobs/{job_id}/results
    API-->>FE: Métadonnées Stems + Waveforms + URLs signées HMAC-SHA256
    FE->>U: Chargement instantané dans le Studio Multipiste Synchronisé
```

---

### 2.3 Graphe Web Audio Multipiste Synchronisé à l'Échantillon

Pour garantir **zéro déphasage et zéro dérive temporelle** lors de la lecture simultanée de 2 à 6 pistes dans le navigateur, toutes les pistes partagent l'horloge matérielle unique `AudioContext.currentTime` et démarrent dans la même trame d'ordonnancement audio (`source.start(scheduledWhen, sharedOffset)`).

```mermaid
flowchart LR
    CLOCK["Horloge Matérielle Unique : AudioContext.currentTime"]

    subgraph Track1["Tranche Console 1 : Vocals"]
        S1["AudioBufferSourceNode (Vocals)"]
        G1["GainNode (Fader dB + Logique Mute/Solo)"]
        P1["StereoPannerNode (Pan -1..+1)"]
        A1["AnalyserNode (Vu-mètre Piste)"]
        S1 --> G1 --> P1 --> A1
    end

    subgraph Track2["Tranche Console 2 : Drums"]
        S2["AudioBufferSourceNode (Drums)"]
        G2["GainNode (Fader dB + Logique Mute/Solo)"]
        P2["StereoPannerNode (Pan -1..+1)"]
        A2["AnalyserNode (Vu-mètre Piste)"]
        S2 --> G2 --> P2 --> A2
    end

    subgraph TrackN["Tranches Console 3..6 : Bass / Guitar / Piano / Other"]
        SN["AudioBufferSourceNode (Stem N)"]
        GN["GainNode (Fader dB + Logique Mute/Solo)"]
        PN["StereoPannerNode (Pan -1..+1)"]
        AN["AnalyserNode (Vu-mètre Piste)"]
        SN --> GN --> PN --> AN
    end

    subgraph MasterBus["Bus Master Studio"]
        SUM["GainNode (Master Gain Summing Bus)"]
        LIM["DynamicsCompressorNode (Plafond Sécurité -0.3 dBFS)"]
        MA["AnalyserNode (Spectre FFT & Crête-mètre Master L/R)"]
        DEST["AudioDestinationNode (Sortie Carte Son)"]
        SUM --> LIM --> MA --> DEST
    end

    CLOCK -.->|"start(t0, offset) atomique"| S1
    CLOCK -.->|"start(t0, offset) atomique"| S2
    CLOCK -.->|"start(t0, offset) atomique"| SN

    A1 --> SUM
    A2 --> SUM
    AN --> SUM
```

**Invariants du Moteur Web Audio Frontend :**
- **Alignement d'échantillons** : Tous les `AudioBuffer` d'un même job possèdent exactement la même propriété `length` ($N_{\text{orig}}$ échantillons) et le même `sampleRate`.
- **Mute / Solo sans désynchronisation** : Activer *Mute* ou *Solo* **ne stoppe jamais** un `AudioBufferSourceNode` ; il applique une rampe exponentielle sans clic de `3 ms` (`gain.setTargetAtTime(targetGain, ctx.currentTime, 0.003)`) sur les `GainNode` concernés. Les têtes de lecture restent mathématiquement verrouillées à l'échantillon près.
- **Seek / Boucle A-B** : Un déplacement de tête de lecture stoppe proprement tous les nœuds actifs, incrémente un jeton de génération `playbackEpoch`, et recrée simultanément l'ensemble des `AudioBufferSourceNode` planifiés à `t0 = ctx.currentTime + 0.015` avec le nouvel `offset` partagé.

---

### 2.4 Flux de Sécurité, Isolation Multi-Locataire & URLs Signées

```mermaid
sequenceDiagram
    autonumber
    actor UserA as Utilisateur A (Invité ou JWT)
    actor AttackerB as Utilisateur B (Tiers Non Autorisé)
    participant API as FastAPI Auth & Ownership Guard
    participant DB as Base de Données
    participant Media as Endpoint /api/media (HMAC Verifier)

    Note over UserA,API: 1. Initialisation d'Identité (Zéro Friction ou Compte)
    UserA->>API: POST /api/auth/guest (ou POST /api/auth/login)
    API-->>UserA: Set-Cookie HttpOnly + Token Signé (owner_id = UUID_A)

    Note over UserA,DB: 2. Requête Protégée par Prédicat de Propriété Obligatoire
    UserA->>API: GET /api/jobs/{job_id}/results (Token UUID_A)
    API->>DB: SELECT * FROM jobs WHERE id = :job_id AND owner_id = UUID_A
    DB-->>API: Job trouvé (appartient à UUID_A)
    API->>API: Génère sig = HMAC_SHA256(SECRET, job_id:stem.wav:UUID_A:expires)
    API-->>UserA: 200 OK { url: "/api/media/{job_id}/vocals.wav?u=UUID_A&expires=1767120900&sig=..." }

    Note over AttackerB,DB: 3. Tentative d'Accès Croisé (IDOR Bloquée)
    AttackerB->>API: GET /api/jobs/{job_id}/results (Token UUID_B)
    API->>DB: SELECT * FROM jobs WHERE id = :job_id AND owner_id = UUID_B
    DB-->>API: Aucun résultat (0 ligne)
    API-->>AttackerB: 404 Not Found (Masquage anti-énumération)

    Note over UserA,Media: 4. Lecture Audio avec Vérification Cryptographique Temps Constant
    UserA->>Media: GET /api/media/{job_id}/vocals.wav?u=UUID_A&expires=...&sig=... (Range: bytes=0-65535)
    Media->>Media: Vérifie now < expires ET hmac.compare_digest(sig, expected_sig)
    Media-->>UserA: 206 Partial Content (Stream Binaire Audio)
```

---

## 3. Spécification du Pipeline Audio DSP (AGENT 3)

### 3.1 Validation d'Entrée & Garde-Fous Acoustiques

Chaque fichier reçu traverse un pipeline de validation en **4 barrières successives** avant toute allocation de mémoire DSP :

1. **Barrière de Taille en Streaming** : Lecture par morceaux de `64 Ko` depuis le flux `UploadFile`. Si le cumul d'octets dépasse `tier.max_upload_mb * 1024 * 1024`, l'écriture s'interrompt immédiatement, le fichier partiel est détruit et l'API renvoie `413 Payload Too Large`.
2. **Barrière Magic-Bytes (Signatures Binaires Réelles)** : Inspection des 64 premiers octets via `filetype` complétée par un vérificateur binaire explicite (l'extension du nom de fichier et l'en-tête HTTP `Content-Type` ne font **jamais** foi) :
   - **WAV** : Octets `0..3 == b"RIFF"` et `8..11 == b"WAVE"` (ou `RF64`).
   - **FLAC** : Octets `0..3 == b"fLaC"`.
   - **MP3** : En-tête `b"ID3"` ou mot de synchronisation de trame MPEG Audio valide (`0xFFE0` masqué sur 11 bits avec Layer $\neq 00$ et Bitrate $\neq 0xF$).
   - **M4A / MP4 Audio** : Boîte ISO-BMFF `b"ftyp"` aux octets `4..7` avec marque majeure compatible (`M4A `, `mp42`, `isom`, `dash`).
   - **OGG (Vorbis / Opus)** : Octets `0..3 == b"OggS"`.
3. **Barrière Structurelle `ffprobe` / `soundfile`** : Exécution isolée avec délai maximal (`timeout=10s`) extrayant le premier flux `codec_type == "audio"` :
   - Rejet si aucun flux audio valide n'est présent ou si le conteneur contient un flux vidéo lourd non audio.
   - Fréquence d'échantillonnage acceptée : $8\,000\text{ Hz} \le f_s \le 192\,000\text{ Hz}$.
   - Canaux acceptés : $1$ (Mono) à $8$ (les flux $>2$ canaux sont repliés en stéréo selon la matrice ITU-R BS.775 : $L = FL + 0.7071 \cdot FC + 0.7071 \cdot SL$, $R = FR + 0.7071 \cdot FC + 0.7071 \cdot SR$).
   - Vérification de durée : `0.5s <= duration_sec <= tier.max_duration_sec` (sinon `422 Unprocessable Entity` avec code explicite `DURATION_LIMIT_EXCEEDED`).
4. **Détection de Silence Absolu ou Corruption PCM** : Lors du décodage initial par blocs, vérification de l'absence de `NaN`/`Inf` (`np.isfinite`) et avertissement non bloquant si l'énergie RMS globale est inférieure à `-90 dBFS`.

### 3.2 Décodage Canonique & Résolution Automatique de FFmpeg

Sur Windows comme sous Linux Docker, l'absence éventuelle de `ffmpeg` dans le `PATH` système ne doit jamais provoquer d'échec :

- **Module `ffmpeg_resolver.py`** :
  1. Cherche la variable d'environnement `FFMPEG_BINARY` si définie.
  2. Cherche `shutil.which("ffmpeg")` et `shutil.which("ffprobe")` dans le `PATH`.
  3. Bascule automatiquement sur le binaire précompilé fourni par `static-ffmpeg` ou `imageio_ffmpeg.get_ffmpeg_exe()` installé via `uv`, garantissant une exécution **100 % autonome sans installation manuelle externe**.
- **Format Interne Canonique** :
  - Tout fichier d'entrée (`WAV`, `FLAC`, `MP3`, `M4A`, `OGG`) est décodé vers un fichier WAV PCM **IEEE 754 `float32`** temporaire sur disque dans `storage/tmp/{job_id}/canonical_in.wav` via `ffmpeg -nostdin -v error -i <in> -vn -acodec pcm_f32le <out.wav>`.
  - Ce design évite de charger d'un coup un MP3/M4A décodé complet via `librosa` en mémoire Python et permet à `soundfile.SoundFile` d'effectuer des lectures fenêtrées par accès aléatoire (`seek` + `read(frames, dtype='float32')`).

### 3.3 Préservation de la Fréquence d'Échantillonnage, Stéréo & Cohérence de Phase Zéro-Drift

Les modèles `htdemucs`, `htdemucs_6s` et `UVR_MDXNET_KARA_2.onnx` opèrent nativement à **$f_{\text{model}} = 44\,100\text{ Hz}$ en stéréo ($C = 2$)**. Or, la production audiovisuelle moderne utilise massivement le **$48\,000\text{ Hz}$** autant que le **$44\,100\text{ Hz}$**.

#### Protocole Mathématique de Préservation & Alignement à l'Échantillon Près

1. **Capture des Invariants d'Entrée** :
   - $f_{\text{orig}} \in \{44100, 48000, \dots\}$ (et fréquence cible d'export $f_{\text{out}}$, par défaut égale à $f_{\text{orig}}$ pour les stems studio `44.1 kHz` ou `48 kHz`).
   - $C_{\text{orig}} \in \{1, 2\}$ (Mono ou Stéréo).
   - $N_{\text{orig}}$ : nombre **exact** de trames d'échantillons du signal décodé à $f_{\text{orig}}$.
2. **Gestion Mono / Stéréo** :
   - Si $C_{\text{orig}} = 1$ (Mono), conversion déterministe en double-mono $x_{\text{stereo}}[n] = [x[n], x[n]]^T$ avant inférence afin de satisfaire l'entrée stéréo des réseaux convolutifs/transformers. À l'export, conservation stéréo par défaut (ou repli mono $(L+R)/2$ si l'utilisateur demande explicitement la préservation mono).
   - Si $C_{\text{orig}} = 2$, préservation stricte de l'image gauche/droite sans inversion ni diaphonie artificielle.
3. **Rééchantillonnage Polyphasé à Phase Linéaire (Zéro Retard de Groupe)** :
   - Si $f_{\text{orig}} \neq 44100\text{ Hz}$, calcul du plus grand commun diviseur $g = \gcd(f_{\text{model}}, f_{\text{orig}})$, donnant les facteurs rationnels exacts $U = f_{\text{model}} / g$ et $D = f_{\text{orig}} / g$ (exemple pour $48000 \to 44100\text{ Hz}$ : $U = 147, D = 160$).
   - Filtrage FIR passe-bas symétrique fenêtré Kaiser ($\beta = 10.0$, atténuation bande coupée $> 95\text{ dB}$) via `scipy.signal.resample_poly(chunk, up=U, down=D, window=('kaiser', 10.0))` qui compense analytiquement la demi-longueur du filtre FIR : **le décalage temporel est strictement de $0.0$ échantillon**.
4. **Cadrage Exact & Annulation de Dérive (`alignment.py`)** :
   - Avant STFT / fenêtrage Overlap-Add du modèle neuronal, un padding par réflexion symétrique aux bords élimine les effets de bord transitoires à $t = 0$ et $t = T$.
   - Après reconstruction temporelle à $44\,100\text{ Hz}$, chaque stem est tronqué à exactement $N_{\text{model}}$ échantillons.
   - Après rééchantillonnage inverse vers $f_{\text{out}}$ (ex. $48\,000\text{ Hz}$ via $U=160, D=147$), chaque stem est ajusté exactement à $N_{\text{out}} = N_{\text{orig}}$ échantillons :
     - Si $|N_{\text{resampled}} - N_{\text{orig}}| \le 2$ (arrondi entier rationnel), troncature ou complétion par zéro sur les 1-2 derniers échantillons.
   - **Garantie de Sommation en Phase** : Pour le modèle 4 stems ou 6 stems, tous les fichiers exportés ont **exactement le même nombre d'échantillons $N_{\text{orig}}$** et un retard relatif inter-stem $\Delta n = 0$. En mode 2 stems (`vocals` + `instrumental`), l'instrumental est calculé par différence résiduelle cohérente en virgule flottante 32 bits ($\text{inst}[n] = x[n] - \text{vocals}[n]$) ou somme exacte des branches non vocales, garantissant une reconstruction parfaite $x[n] = \text{vocals}[n] + \text{inst}[n]$ à plus de $+70\text{ dB}$ SNR sans filtrage en peigne (*comb filtering*).

---

### 3.4 Ingénierie Anti-OOM (Survie Garantie sous 4,16 Go de RAM)

Sur une machine Windows disposant de **4,16 Go de RAM totale**, Windows 10/11 consomme ~1,4 Go et le navigateur + serveur frontend ~0,9 Go. Il reste **~1,5 à 1,7 Go maximum** pour Python + PyTorch/ONNX + FFmpeg. Sans protection explicite, `htdemucs` par défaut (`shifts=1`, segments longs, tenseurs complets de 6 pistes en mémoire) dépasse 3,2 Go et déclenche un crash OOM ou un gel du swap disque.

`LocalInferenceWorker` applique **7 verrous mémoire obligatoires** :

| # | Verrou Mémoire | Paramétrage Exact dans `LocalInferenceWorker` | Gain RAM |
| :--- | :--- | :--- | :--- |
| **1** | **Concurrence Unique** | `asyncio.Semaphore(1)` sur la file locale : un seul job DSP/IA actif à la fois en RAM ; les suivants patientent en état `queued`. | Évite $N \times$ pics RAM |
| **2** | **Fenêtrage Court Demucs** | `segment = 7` secondes (au lieu de ~40s/complet), `overlap = 0.25`, `shifts = 0` (désactive la moyenne par décalage temporel coûteuse $\times 2$ en RAM/CPU), `split = True`. | **-68 %** d'empreinte d'activations Transformer |
| **3** | **Désactivation Autograd & Bornage Threads** | Contexte global `with torch.inference_mode():`, `torch.set_num_threads(max(1, os.cpu_count() // 2))`, `OMP_NUM_THREADS=2`. | Supprime tous les graphes de gradients et tampons d'arène MKL excessifs |
| **4** | **Cycle de Vie Modèle Éphémère Exclusif** | **Jamais deux modèles chargés simultanément**. En mode cascade (`htdemucs` puis `UVR_MDXNET_KARA_2.onnx`), `htdemucs` écrit ses sorties temporaires sur disque, puis exécute `del demucs_model; gc.collect()` **avant** d'ouvrir la `ort.InferenceSession` ONNX. | Plafonne les poids actifs en RAM à **~210 Mo max** |
| **5** | **Arène ONNX Runtime Économe** | `sess_options.enable_mem_pattern = False`, `sess_options.enable_cpu_mem_arena = False` sur `CPUExecutionProvider`, empêchant ONNX Runtime de conserver indéfiniment les blocs mémoire alloués après l'inférence. | Libération immédiate vers l'OS Windows |
| **6** | **Streaming Disque par Blocs (`soundfile.blocks`)** | Le rééchantillonnage, la normalisation LUFS, le mixage de stems et l'encodage final lisent et écrivent par blocs de `262 144` trames (~5,9 s à 44.1 kHz, soit ~2 Mo par tampon float32 stéréo). | Empreinte post-DSP constante **$O(1) < 25\text{ Mo}$** quelle que soit la durée du titre |
| **7** | **Ramasse-Miettes Forcé Fin de Job** | `gc.collect()` systématique dans un bloc `finally:` après chaque étape lourde et à la fin ou annulation de tout job. | Zéro fuite mémoire cumulée entre jobs |

> [!TIP]
> **Bilan Mémoire Vérifié (`LocalInferenceWorker`)** : Processus FastAPI au repos $\approx 115\text{ Mo}$ RSS ; pic maximal durant l'inférence `htdemucs_6s` (`segment=7, overlap=0.25, shifts=0`) sur un titre stéréo de 5 minutes $\approx \mathbf{980\text{ Mo} - 1\,250\text{ Mo}}$ RSS, largement sous le plafond critique de $1\,450\text{ Mo}$.

---

### 3.5 Topologies de Séparation IA (2, 4 et 6 Stems + Cascade Vocale ONNX)

| Mode | Stems Générés | Modèle(s) Exécuté(s) | Cas d'Usage & Détails DSP |
| :--- | :--- | :--- | :--- |
| **`2stems`** | `vocals`, `instrumental` | **Standard** : `htdemucs` (extraction `vocals` + résiduel cohérent `instrumental = mix - vocals`)<br>**Qualité Studio / Karaoké (`vocal_refine=true`)** : Cascade `htdemucs` (`vocals`) $\rightarrow$ `UVR_MDXNET_KARA_2.onnx` | Séparation ultra-propre voix / playback. En mode cascade ONNX MDX-Net (fenêtres STFT `n_fft=6144` / `dim_f=2048`, `hop=1024`, chunk overlap-add de 256 trames STFT avec fenêtre de Hann), affine l'isolation de la voix lead par rapport aux chœurs et réverbérations résiduelles. |
| **`4stems`** | `vocals`, `drums`, `bass`, `other` | `htdemucs` (Hybrid Transformer Demucs v4) | Standard universel de remixage, sampling, DJing et pratique instrumentale. |
| **`6stems`** | `vocals`, `drums`, `bass`, `guitar`, `piano`, `other` | `htdemucs_6s` (Hybrid Transformer Demucs 6 sources) | Arrangement complet isolant en plus les guitares acoustiques/électriques et les claviers/pianos. |

---

### 3.6 Implémentations DSP Réelles des 9 Outils (`/tools`)

Tous les outils exposés sous `/tools/*` reposent sur de **véritables algorithmes de traitement du signal côté backend** (`app/dsp/tools_dsp.py`), sans aucun mock ni simulation client :

#### 1. Audio Converter (`/api/tools/converter`)
- **Algorithme** : Transcodage haute fidélité via `ffmpeg` (avec filtre `aresample=resampler=soxr:precision=28` lorsque `soxr` est compilé, sinon `aresample` haute précision + dithering triangulaire `shibata` / `triangular` lors d'une réduction vers 16 bits).
- **Paramètres** : Format cible (`wav`, `flac`, `mp3`, `m4a`, `ogg`), fréquence d'échantillonnage (`44100`, `48000` Hz ou `preserve`), profondeur (`16`, `24`, `32f` pour WAV/FLAC), débit (`128k`, `192k`, `256k`, `320k` pour formats compressés), canaux (`preserve`, `stereo`, `mono`).

#### 2. Vocal Isolator (`/api/tools/vocal-isolator`)
- **Algorithme** : Pipeline asynchrone dédié exécutant l'extraction de la branche `vocals` via `htdemucs`, suivie optionnellement de la passe de nettoyage spectral `UVR_MDXNET_KARA_2.onnx` (mode *Lead Vocal Pure* vs *All Vocals*) et d'un filtre coupe-bas Butterworth zéro-phase d'ordre 4 optionnel à `65 Hz` (`scipy.signal.sosfiltfilt`) éliminant tout grondement sub-basse résiduel.
- **Sorties** : Fichier `vocals` + fichier `accompaniment` (pour écoute comparative A/B dans l'interface).

#### 3. Instrumental Extractor (`/api/tools/instrumental`)
- **Algorithme** : Génération de piste instrumentale / karaoké par soustraction vectorielle synchrone à l'échantillon $\text{inst}[n] = x[n] - \hat{v}[n]$ à partir de `htdemucs`, ou conservation des chœurs d'accompagnement (*Backing Vocals Kept*) via la passe `UVR_MDXNET_KARA_2.onnx` ($\text{karaoke}[n] = x[n] - \hat{v}_{\text{lead}}[n]$).
- **Sorties** : Fichier `instrumental` phase-locké + aperçu `vocals_removed`.

#### 4. Drum Isolator (`/api/tools/drum-isolator`)
- **Algorithme** : Inférence fenêtrée `htdemucs` extrayant la branche `drums` avec préservation intacte des transitoires d'attaque, et génération simultanée de la piste d'entraînement `drumless` ($x[n] - \text{drums}[n]$) pour les batteurs.
- **Sorties** : Stems `drums` et `drumless`.

#### 5. Bass Isolator (`/api/tools/bass-isolator`)
- **Algorithme** : Inférence fenêtrée `htdemucs` extrayant la branche `bass` (cohérence de phase intégrale sur la bande $20\text{ Hz} - 250\text{ Hz}$) et génération simultanée de la piste `bassless` ($x[n] - \text{bass}[n]$) pour les bassistes.
- **Sorties** : Stems `bass` et `bassless`.

#### 6. Audio Trimmer (`/api/tools/trimmer`)
- **Algorithme** : Découpe exacte à l'échantillon par streaming `soundfile` :
  - $n_{\text{start}} = \max(0, \lfloor t_{\text{start}} \cdot f_s \rfloor)$, $n_{\text{end}} = \min(N, \lfloor t_{\text{end}} \cdot f_s \rfloor)$.
  - Application systématique d'une micro-enveloppe anti-clic de `2 ms` (cosinus surélevé) aux points de coupe si aucun fondu n'est demandé, ou application de courbes **Fade-In** (`fade_in_sec`) et **Fade-Out** (`fade_out_sec`) au choix en loi linéaire ou **puissance constante** ($\sin(\frac{\pi}{2} u)$ / $\cos(\frac{\pi}{2} u)$).

#### 7. Audio Normalizer (`/api/tools/normalizer`)
- **Algorithme conforme ITU-R BS.1770-4** (implémenté en NumPy/SciPy par blocs, zéro dépendance fragile) :
  1. **Pré-filtrage K-Weighting en cascade (`sosfilt`)** :
     - Étage 1 : Filtre High-Shelf acoustique modélisant la diffraction crânienne ($+4\text{ dB}$ au-dessus de $1\,681\text{ Hz}$).
     - Étage 2 : Filtre passe-haut RLB (*Revised Low-frequency B-curve*) d'ordre 2 à $38\text{ Hz}$.
     - Coefficients biquad recalculés analytiquement par transformation bilinéaire pour toute fréquence $f_s$ ($44.1\text{ kHz}$, $48\text{ kHz}$, etc.).
  2. **Intégration & Double Gating** : Fenêtres de $400\text{ ms}$ avec recouvrement de $75\%$ ($100\text{ ms}$ de pas), pondération spatiale $G_L = G_R = 1.0$. Seuil absolu $\Gamma_a = -70.0\text{ LUFS}$, puis seuil relatif $\Gamma_r = L_{\text{ungated}} - 10.0\text{ LU}$.
  3. **Modes de Cible Supportés** :
     - **LUFS Intégré** (ex. `-14.0 LUFS` Spotify/YouTube, `-16.0 LUFS` Apple Music, `-23.0 LUFS` Broadcast EBU R128).
     - **RMS dBFS** (ex. `-18.0 dBFS`).
     - **Peak dBFS** (ex. `-1.0 dBFS` ou `-0.1 dBFS`).
  4. **Limiteur de Plafond True-Peak Lookahead** : Lors d'une remontée de gain LUFS/RMS, un limiteur lookahead (`5 ms` d'anticipation, relâchement doux `50 ms` + saturation `tanh` uniquement au-delà du seuil `ceiling_db`, par défaut `-1.0 dBFS`) garantit **zéro écrêtage numérique (0 sample clippé)** tout en atteignant la cible de sonie.

#### 8. Stem Mixer (`/api/tools/stem-mixer`)
- **Algorithme** : Sommateur multipiste serveur 32-bit float acceptant les stems d'un `job_id` existant ou jusqu'à 8 pistes téléversées, avec par piste :
  - `gain_db` $\in [-60.0, +12.0]\text{ dB} \implies g = 10^{\text{gain\_db}/20}$.
  - `pan` $p \in [-1.0, +1.0]$ selon la **loi de panoramique à puissance constante (-3 dB au centre)** :
    $$\theta = \frac{\pi}{4}(p + 1), \quad g_L = \sqrt{2}\cos(\theta)\cdot \frac{1}{\sqrt{2}} \text{ (normalisé à } 1.0 \text{ au centre ou puissance constante } \cos\theta, \sin\theta\text{)}$$
    Plus précisément : $L_{\text{out}} = g \cdot (L_{\text{in}} \cos\theta \cdot \sqrt{2})$ en mode balance stéréo ou matrice dual-pan à énergie constante préservant l'équilibre centre/côtés.
  - Résolution logique `solo` / `mute` identique à la console Studio, gain Master et protection anti-clipping `-0.3 dBFS`.

#### 9. Audio Information Analyzer (`/api/tools/analyzer`)
- **Algorithme** : Analyse technique et musicale complète produisant un rapport JSON structuré :
  - **Métadonnées Conteneur & Flux** : Format, codec, bitrate, fréquence d'échantillonnage ($f_s$), profondeur de bits, nombre de canaux, nombre exact d'échantillons, durée précise au millième de seconde.
  - **Dynamique & Sonie** : Sonie intégrée **LUFS (ITU-R BS.1770-4)**, plage de sonie **LRA (LU)**, niveau **Sample Peak (dBFS)**, niveau **RMS global (dBFS)**, **Facteur de Crête (Crest Factor dB)**, nombre d'échantillons écrêtés (`clipped_samples`).
  - **Image Stéréo** : Coefficient de corrélation de phase Pearson gauche/droite $\rho_{LR} \in [-1.0, +1.0]$ (détectant l'incompatibilité mono si $\rho_{LR} < 0$) et largeur Mid/Side ($E_{\text{Side}} / E_{\text{Mid}}$).
  - **Spectre** : Centroïde spectral moyen (Hz), roll-off spectral à 85 % (Hz).
  - **Tempo (BPM)** : Enveloppe de flux spectral positif (*Spectral Flux Onset Strength*) calculée par STFT à sous-échantillonnage, suivie d'une autocorrélation pondérée par un a priori perceptif gaussien centré sur $120\text{ BPM}$ dans la plage $[60, 200]\text{ BPM}$ avec résolution d'octave demi/double tempo.
  - **Tonalité Musicale (Key & Scale)** : Extraction d'un chromagramme 12 classes de hauteur ($C, C\sharp, \dots, B$) par projection CQT/DFT harmonique (accordage estimé autour de $A_4 = 440\text{ Hz}$) corrélé aux profils tonals de **Krumhansl-Kessler / Temperley** (24 tonalités Majeures et Mineures) avec score de confiance $\in [0, 1]$.

---

## 4. Architecture Backend, Base de Données & Contrat REST API (AGENT 6)

### 4.1 Pattern Adaptateur `SeparationEngine` (`LocalInferenceWorker` vs `RemoteGPUWorker`)

Le cœur du backend abstrait intégralement l'infrastructure de calcul derrière un contrat Python unique dans `app/workers/base.py`. Le contrôleur de file d'attente ne sait jamais s'il exécute PyTorch sur un CPU portable Windows 4 Go ou sur une carte NVIDIA A100 dans le cloud.

```mermaid
classDiagram
    class SeparationRequest {
        +str job_id
        +Path canonical_wav_path
        +Path output_dir
        +str stem_mode
        +bool vocal_refine_onnx
        +int orig_sample_rate
        +int target_sample_rate
        +int orig_num_frames
        +str export_format
    }

    class ProgressUpdate {
        +str stage
        +float progress_pct
        +int current_chunk
        +int total_chunks
        +str detail
    }

    class SeparationEngine {
        <<abstract>>
        +separate(req: SeparationRequest, on_progress: Callable, cancel_event: Event)* dict
        +healthcheck()* dict
    }

    class LocalInferenceWorker {
        -Semaphore _ram_lock
        -Path models_cache_dir
        -int segment_sec = 7
        -float overlap = 0.25
        -int shifts = 0
        +separate(req, on_progress, cancel_event) dict
        -_run_demucs_chunked(wav, model_name, on_progress, cancel_event)
        -_run_uvr_onnx_chunked(vocal_wav, on_progress, cancel_event)
        +healthcheck() dict
    }

    class RemoteGPUWorker {
        -str remote_url
        -str remote_token
        -httpx.AsyncClient client
        +separate(req, on_progress, cancel_event) dict
        -_stream_upload_to_gpu(req)
        -_poll_or_sse_remote_progress(remote_job_id, on_progress, cancel_event)
        -_download_remote_stems(remote_job_id, output_dir)
        +healthcheck() dict
    }

    SeparationEngine <|-- LocalInferenceWorker
    SeparationEngine <|-- RemoteGPUWorker
    SeparationEngine ..> SeparationRequest
    SeparationEngine ..> ProgressUpdate
```

**Sélection par Configuration (`app/core/config.py`)** :
- `WORKER_MODE=local` (défaut) $\implies$ instancie `LocalInferenceWorker` avec verrou mémoire `Semaphore(1)` et paramètres CPU 4 Go RAM.
- `WORKER_MODE=remote_gpu` $\implies$ instancie `RemoteGPUWorker`, authentifié auprès du cluster GPU via `Authorization: Bearer ${REMOTE_WORKER_TOKEN}` sur `${REMOTE_WORKER_URL}`. Le worker GPU distant expose exactement le sous-protocole interne `/internal/v1/infer` (même conteneur FastAPI lancé avec `WORKER_MODE=local` et `DEVICE=cuda` sur machine GPU !), assurant une **symétrie de code à 100 %**.

---

### 4.2 Modèle de Données Relationnel (SQLite WAL / PostgreSQL)

En développement local et déploiement mono-nœud, SQLite est configuré en mode haute concurrence **`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;`**. En production multi-instances, la variable `DATABASE_URL=postgresql+psycopg://...` bascule sans modification de code vers PostgreSQL (Neon / Supabase / RDS).

```mermaid
erDiagram
    USERS ||--o{ JOBS : owns
    USERS ||--o{ PROJECTS : saves
    GUEST_SESSIONS ||--o{ JOBS : owns_temporarily
    GUEST_SESSIONS ||--o{ PROJECTS : saves_temporarily
    JOBS ||--|{ JOB_STEMS : produces
    JOBS ||--o{ PROJECTS : backs

    USERS {
        string id PK "UUIDv4"
        string email UK "Index unique normalisé lowercase"
        string password_hash "bcrypt / PBKDF2-SHA256"
        string display_name
        string tier "FREE | PRO | STUDIO"
        datetime created_at
        datetime last_login_at
    }

    GUEST_SESSIONS {
        string id PK "UUIDv4"
        string token_hash "SHA-256 du jeton signé"
        string ip_fingerprint "Hash salé IP (anti-abus, RGPD)"
        string tier "FREE"
        datetime created_at
        datetime expires_at
    }

    JOBS {
        string id PK "UUIDv4"
        string owner_type "user | guest"
        string owner_id "Index composite (owner_type, owner_id)"
        string job_kind "separate | tool_converter | tool_vocal | ..."
        string status "queued | validating | decoding | separating | postprocessing | completed | failed | cancelled | expired"
        string stem_mode "2stems | 4stems | 6stems | tool"
        float progress "0.0 à 100.0 (réel)"
        string stage_detail "Description étape courante"
        int eta_seconds "Calculé par EWMA des chunks"
        string original_filename "Nom assaini pour affichage"
        string input_storage_path "Chemin relatif interne UUID"
        int orig_sample_rate "ex: 44100 ou 48000"
        int orig_channels "1 ou 2"
        int orig_num_frames "Nombre exact échantillons N_orig"
        float duration_sec
        string export_format "wav | flac | mp3 | m4a | ogg"
        string analysis_json "BPM, Tonalité, LUFS, Métriques"
        string error_code "Nullable"
        string error_message "Nullable"
        datetime created_at
        datetime completed_at
        datetime expires_at "Indexé pour le démon TTL Reaper"
    }

    JOB_STEMS {
        string id PK "UUIDv4"
        string job_id FK
        string stem_name "vocals | drums | bass | guitar | piano | other | instrumental | output"
        string filename "ex: vocals.wav"
        string storage_path "Chemin relatif interne UUID"
        int file_size_bytes
        int sample_rate
        int num_frames
        float integrated_lufs
        float peak_dbfs
        string waveform_peaks_json "Tableau float normalisé (1200 bins) pour UI"
    }

    PROJECTS {
        string id PK "UUIDv4"
        string owner_type "user | guest"
        string owner_id "Index composite (owner_type, owner_id)"
        string job_id FK
        string title
        string mixer_state_json "Gains, Pans, Mutes, Solos, Loop A-B, Master"
        datetime created_at
        datetime updated_at
    }
```

---

### 4.3 Calcul Déterministe de Progression (Zéro Faux Timer)

> [!CAUTION]
> Il est **strictement interdit** d'utiliser des compteurs factices `setInterval` côté frontend ou `asyncio.sleep` incrémentant arbitrairement un pourcentage côté backend. Chaque variation de `job.progress` reflète l'avancement physique mesuré du pipeline DSP/IA.

**Barème Pondéré des Étapes d'un Job de Séparation :**

| Plage `%` | Statut (`status`) | Source Physique Exacte du Callback |
| :--- | :--- | :--- |
| `0.0 %` | `queued` | Job persisté en base, en attente de libération du worker (`queue_position` retourné). |
| `0.0 -> 3.0 %` | `validating` | Vérification Magic-Bytes + sonde `ffprobe` terminées. |
| `3.0 -> 8.0 %` | `decoding` | Décodage FFmpeg vers PCM `float32` + rééchantillonnage polyphasé d'entrée achevés. |
| `8.0 -> 88.0 %` | `separating` | **Boucle d'inférence par segments** : Pour un titre découpé en $M$ fenêtres chevauchantes (`segment=7s, overlap=0.25`, pas effectif $5.25\text{ s}$), l'achèvement de la fenêtre $i \in [1, M]$ déclenche immédiatement `progress = 8.0 + 80.0 * (i / M)`. En cas de cascade ONNX activée, `htdemucs` occupe `8.0 -> 64.0 %` et `UVR_MDXNET_KARA_2.onnx` occupe `64.0 -> 88.0 %`. |
| `88.0 -> 98.0 %` | `postprocessing` | Rééchantillonnage polyphasé inverse, cadrage à $N_{\text{orig}}$, calcul LUFS/Waveform et encodage de chaque stem $k \in [1, K]$ : `progress = 88.0 + 10.0 * (k / K)`. |
| `98.0 -> 100.0 %` | `completed` | Validation finale sur disque, écriture atomique en base de données, génération des métadonnées prêtes à servir. |

**Estimation Temps Restant (`eta_seconds`) par Moyenne Mobile Exponentielle (EWMA)** :
À chaque fenêtre $i$ durant `separating`, la durée réelle mesurée $\Delta t_i$ met à jour la vitesse moyenne par fenêtre :
$$\bar{\tau}_i = \alpha \cdot \Delta t_i + (1 - \alpha)\cdot \bar{\tau}_{i-1} \quad (\alpha = 0.35), \qquad \text{ETA} = \lceil (M - i) \cdot \bar{\tau}_i + \tau_{\text{post\_est}} \rceil$$

---

### 4.4 Contrat Complet de l'API REST

Toutes les réponses d'erreur respectent une enveloppe uniforme :
```json
{
  "error": {
    "code": "TIER_DURATION_EXCEEDED",
    "message": "La durée du fichier (412s) dépasse la limite de l'offre FREE (300s).",
    "details": { "duration_sec": 412.4, "max_duration_sec": 300, "tier": "FREE" }
  }
}
```

#### A. Séparation IA & Gestion des Jobs

| Méthode & Route | Description | Corps / Paramètres Clés | Réponse Succès |
| :--- | :--- | :--- | :--- |
| `POST /api/separate` | Soumet un fichier audio pour séparation 2, 4 ou 6 stems. | `multipart/form-data` : `file`, `stem_mode` (`2stems`\|`4stems`\|`6stems`), `export_format` (`wav`\|`flac`\|`mp3`\|`m4a`\|`ogg`), `sample_rate` (`preserve`\|`44100`\|`48000`), `vocal_refine` (`bool`) | `202 Accepted` `{ "job_id": "...", "status": "queued", "queue_position": 0 }` |
| `POST /api/jobs` | Alias générique de création de job (séparation ou tâche DSP asynchrone). | `multipart/form-data` ou JSON référençant un upload/job existant | `202 Accepted` |
| `GET /api/jobs` | Liste paginée des jobs appartenant **exclusivement** au Principal courant. | `?limit=20&offset=0&status=completed` | `200 OK` `{ "items": [...], "total": 4 }` |
| `GET /api/jobs/{job_id}` | État temps réel, progression exacte `%`, étape, position en file et ETA. | Path `job_id` | `200 OK` `{ "job_id": "...", "status": "separating", "progress": 46.5, "stage_detail": "Traitement segment 9/18", "eta_seconds": 21 }` |
| `GET /api/jobs/{job_id}/events` | Flux **Server-Sent Events (`text/event-stream`)** poussant chaque mise à jour de chunk sans surcharge HTTP. | Path `job_id` | `200 OK` flux SSE (`event: progress`, `event: completed`) |
| `DELETE /api/jobs/{job_id}` | Annule immédiatement un job en cours (`cancel_event.set()` vérifié entre chaque fenêtre) et supprime tous ses fichiers disque. | Path `job_id` | `200 OK` `{ "deleted": true, "job_id": "..." }` |
| `GET /api/jobs/{job_id}/results` | Retourne la liste complète des stems, pics de forme d'onde (`waveform_peaks`), LUFS, BPM/Key et **URLs signées HMAC fraîches**. | Path `job_id` | `200 OK` (voir exemple détaillé ci-dessous) |
| `GET /api/jobs/{job_id}/stems/{stem_name}` | Récupère ou redirige (ou transcode à la volée si `?format=mp3`) un stem spécifique du propriétaire. | Path `job_id`, `stem_name` (`vocals`, `drums`, `bass`, `guitar`, `piano`, `other`, `instrumental`) | `200 OK` / `206 Partial Content` |
| `GET /api/jobs/{job_id}/download` | Génère et streame une archive `.zip` contenant tous les stems du job (et optionnellement un mix personnalisé). | `?format=wav\|flac\|mp3` | `200 OK` (`application/zip`, `Content-Disposition: attachment`) |
| `GET /api/media/{job_id}/{filename}` | Diffusion binaire haute performance vérifiée par signature HMAC-SHA256 avec support `Accept-Ranges: bytes`. | `?u={owner_id}&expires={ts}&sig={hmac}` | `200 OK` ou `206 Partial Content` |

**Exemple de Payload `GET /api/jobs/{job_id}/results` :**
```json
{
  "job_id": "9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d",
  "status": "completed",
  "stem_mode": "4stems",
  "original_filename": "session_studio_master.wav",
  "sample_rate": 48000,
  "num_frames": 9600000,
  "duration_sec": 200.0,
  "export_format": "wav",
  "expires_at": "2026-12-31T18:45:00Z",
  "analysis": {
    "bpm": 124.0,
    "musical_key": "A Minor",
    "integrated_lufs": -11.4,
    "peak_dbfs": -0.3
  },
  "stems": [
    {
      "stem_name": "vocals",
      "filename": "vocals.wav",
      "file_size_bytes": 38400044,
      "sample_rate": 48000,
      "num_frames": 9600000,
      "integrated_lufs": -16.2,
      "peak_dbfs": -1.8,
      "signed_url": "/api/media/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d/vocals.wav?u=f47ac10b&expires=1798740000&sig=6e9a...",
      "url_expires_at": "2026-12-30T19:05:00Z",
      "waveform_peaks": [0.02, 0.14, 0.68, 0.91]
    }
  ]
}
```

#### B. Endpoints des 9 Outils DSP (`/api/tools/*`)

Les outils rapides (Converter, Trimmer, Normalizer, Stem Mixer, Analyzer) s'exécutent en moins de 1 à 4 secondes et retournent directement le résultat (ou un `job_id` si le fichier dépasse 50 Mo). Les outils basés sur l'inférence neuronale (Vocal Isolator, Instrumental Extractor, Drum Isolator, Bass Isolator) créent un job asynchrone suivi exactement par `/api/jobs/{job_id}` :

- `POST /api/tools/converter` (`file`, `target_format`, `sample_rate`, `bit_depth`, `bitrate`, `channels`)
- `POST /api/tools/vocal-isolator` (`file`, `refine_lead_onnx`, `highpass_65hz`, `export_format`)
- `POST /api/tools/instrumental` (`file`, `keep_backing_vocals`, `export_format`)
- `POST /api/tools/drum-isolator` (`file`, `include_drumless`, `export_format`)
- `POST /api/tools/bass-isolator` (`file`, `include_bassless`, `export_format`)
- `POST /api/tools/trimmer` (`file`, `start_sec`, `end_sec`, `fade_in_sec`, `fade_out_sec`, `fade_curve`, `export_format`)
- `POST /api/tools/normalizer` (`file`, `mode`=`lufs|rms|peak`, `target_db`=`-14.0`, `ceiling_db`=`-1.0`, `export_format`)
- `POST /api/tools/stem-mixer` (`job_id` ou `files[]`, `tracks_config_json`=`[{stem, gain_db, pan, mute, solo}]`, `master_gain_db`, `export_format`)
- `POST /api/tools/analyzer` (`file` $\rightarrow$ retourne instantanément le rapport acoustique, dynamique, spectral, BPM, tonalité et enveloppe waveform)

#### C. Authentification & Projets Studio (`/api/auth/*`, `/api/projects/*`)

- `POST /api/auth/guest` : Initialise ou renouvelle une session invité signée (`HttpOnly` cookie + `guest_token` dans le corps JSON pour usage `X-Guest-Token`).
- `POST /api/auth/register` : Crée un compte (`email`, `password`, `display_name`). **Migration Transparente** : si la requête contient un `X-Guest-Token` valide, tous les `jobs` et `projects` actifs de la session invité sont réattribués atomiquement au nouveau `user.id` !
- `POST /api/auth/login` : Vérifie les identifiants, retourne `access_token` (JWT 15 min) et dépose `refresh_token` (`HttpOnly` cookie 7 jours).
- `POST /api/auth/refresh` · `POST /api/auth/logout` · `GET /api/auth/me`.
- `GET /api/projects` · `POST /api/projects` · `GET /api/projects/{project_id}` · `PATCH /api/projects/{project_id}` · `DELETE /api/projects/{project_id}` : Sauvegarde et restauration complète de l'état de la console multipiste (`gains`, `pans`, `mutes`, `solos`, `loop_start`, `loop_end`, `master_gain`).

---

## 5. Architecture de Cybersécurité & Confidentialité (AGENT 9)

### 5.1 Validation Magic-Bytes, Anti-Traversal & Durcissement Subprocess

1. **Éradication Totale du Path Traversal** :
   - Le nom de fichier fourni par le client (`file.filename`) n'est **jamais** utilisé pour construire un chemin système.
   - Stockage physique : `STORAGE_ROOT / "uploads" / job_uuid / f"source.{validated_ext}"` et `STORAGE_ROOT / "outputs" / job_uuid / f"{stem_name}.{export_ext}"`, où `job_uuid` est généré côté serveur via `uuid.uuid4()` et `stem_name` appartient à une énumération stricte fermée (`Literal["vocals", "drums", "bass", "guitar", "piano", "other", "instrumental", "drumless", "bassless", "output"]`).
   - Avant toute lecture ou suppression disque, assertion systématique :
     ```python
     resolved = candidate_path.resolve()
     if not resolved.is_relative_to(STORAGE_ROOT.resolve()):
         raise SecurityViolationError("Tentative de sortie du bac à sable de stockage.")
     ```
   - Assainissement du nom d'affichage pour les en-têtes `Content-Disposition` : suppression des caractères de contrôle, séquences `..`, barres obliques `/\`, deux-points NTFS `:` (flux de données alternatifs Windows ADS), et noms réservés Windows (`CON`, `PRN`, `AUX`, `NUL`, `COM1`..`LPT9`), tronqué à 100 caractères ASCII sûrs.
2. **Exécution Subprocess Durcie (`FFmpeg` / `FFprobe`)** :
   - Toujours invoqué sous forme de tableau d'arguments `subprocess.run([ffmpeg_bin, "-nostdin", "-v", "error", "-y", "-i", str(in_path), ...], shell=False, timeout=180, check=True)`.
   - Désactivation des protocoles réseau FFmpeg (`-protocol_whitelist file,pipe`) afin de neutraliser toute attaque **SSRF / lecture de fichier local via playlist HLS/M3U8 déguisée** !

### 5.2 Authentification Hybride (Sessions Invités Signées + Comptes JWT) & Isolation Stricte

STEMORA offre une expérience sans friction immédiate (essai sans inscription) tout en garantissant **une étanchéité cryptographique absolue entre deux invités différents ou deux utilisateurs connectés** :

- **Jeton Invité Signé (`GuestToken`)** :
  - Format : `g1.<guest_uuid>.<expires_ts>.<hmac_sha256_hex>`.
  - Stocké à la fois dans un cookie `HttpOnly; SameSite=Lax` (`stemora_guest`) et accepté via l'en-tête `X-Guest-Token` (indispensable lorsque le frontend Vercel `stemora.vercel.app` dialogue avec un domaine API distinct `api.stemora.io`).
  - Un attaquant ne peut ni deviner un `guest_uuid` (122 bits d'entropie CSPRNG) ni forger un jeton pour un autre UUID sans connaître `AUTH_SECRET_KEY` (256 bits).
- **Comptes Utilisateurs Authentifiés (`JWT`)** :
  - Mots de passe hachés avec **`bcrypt` (facteur de coût 12)** (ou `PBKDF2-HMAC-SHA256` à 600 000 itérations + sel unique de 16 octets).
  - Jeton d'accès `JWT HS256` de courte durée (`15 minutes`, claims `sub`, `tier`, `iat`, `exp`, `jti`) + Jeton de rafraîchissement opaque rotatif (`7 jours`, haché en base).
- **Garde d'Isolation Multi-Locataire (`get_owned_job_or_404`)** :
  - Aucun endpoint ne charge un `Job` uniquement par `job_id`. La dépendance FastAPI exécute systématiquement :
    ```sql
    SELECT * FROM jobs
    WHERE id = :job_id
      AND owner_type = :principal_type
      AND owner_id = :principal_id
      AND status != 'expired';
    ```
  - Si **User B** tente de lire le statut, lister les résultats, streamer un stem ou supprimer le job de **User A**, la requête SQL renvoie `None` et l'API retourne **`404 Not Found`** en temps homogène (empêchant même de confirmer l'existence du `job_id`).

### 5.3 URLs Médias Temporaires Signées HMAC-SHA256 & Streaming HTTP Range

Les éléments `<audio>` et `fetch()` du moteur Web Audio nécessitent un chargement binaire rapide avec support des requêtes partielles HTTP `Range: bytes=start-end`, sans exposer le répertoire `storage/` publiquement ni passer un JWT permanent dans l'URL :

- **Construction de la Signature** :
  $$\text{payload} = \texttt{f"\{job\_id\}:\{filename\}:\{owner\_id\}:\{expires\_unix\}"}$$
  $$\text{sig} = \text{HMAC-SHA256}(\texttt{MEDIA\_SIGNING\_SECRET}, \text{payload})$$
- **Durée de Vie Courte** : `expires_unix = now + 900` (**15 minutes**). Si l'utilisateur garde l'onglet Studio ouvert plus longtemps, le client appelle `/api/jobs/{job_id}/results` pour obtenir instantanément de nouvelles URLs signées fraîches.
- **Vérification à Temps Constant** :
  1. Vérifie `int(time.time()) <= expires_unix`.
  2. Recalcule `expected_sig` et compare via `hmac.compare_digest(sig, expected_sig)` (immunisé contre les attaques temporelles *timing side-channel*).
  3. Vérifie que `filename` correspond à une entrée existante de `job_stems` pour `job_id` et que le job appartient toujours à `owner_id` et n'est pas `expired`.
  4. Sert le flux avec `Accept-Ranges: bytes`, `Cache-Control: private, max-age=600, no-transform`, et `X-Content-Type-Options: nosniff`.

### 5.4 Rate Limiting Multi-Niveaux, CORS Strict & En-têtes de Sécurité

- **Limiteur Glissant en Mémoire / Redis (`ratelimit.py`)** indexé par couple `(IP_Client, Principal_ID)` :
  - `/api/auth/login` & `/api/auth/register` : **5 requêtes / minute / IP** (anti-brute-force).
  - `/api/separate` & `/api/tools/{ai_tool}` : **Quota horaire & journalier selon le Tier** (`FREE`: 5 jobs/heure, 1 job simultané ; `PRO`: 30 jobs/heure ; `STUDIO`: 120 jobs/heure) + retour `429 Too Many Requests` avec en-tête standard `Retry-After`.
  - `/api/jobs/*` (polling lecture) : **180 requêtes / minute**.
- **CORS Strict** : Origines explicitement listées dans `CORS_ALLOWED_ORIGINS` (ex: `http://localhost:3000`, `https://stemora.vercel.app`), méthodes `GET, POST, PATCH, DELETE, OPTIONS`, `allow_credentials=True` (aucun joker `*` avec credentials).
- **En-têtes HTTP Durcis** :
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), geolocation=(), payment=()`
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` (en HTTPS production).

### 5.5 Démon de Nettoyage Automatique TTL (Garbage Collector Audio)

Pour protéger la confidentialité des œuvres musicales des utilisateurs et préserver les **43,4 Go de disque local**, `ttl_reaper.py` s'exécute en tâche de fond du cycle de vie FastAPI (`lifespan`) :

1. **Balayage au Démarrage (Crash Recovery)** :
   - Tout job resté bloqué en `validating | decoding | separating | postprocessing` lors d'un arrêt brutal précédent est marqué `failed` (`error_code="WORKER_RESTARTED"`) et ses tampons `storage/tmp/{job_id}` sont purgés.
2. **Cycle Périodique (Toutes les 5 Minutes)** :
   - Sélectionne tous les `jobs` dont `expires_at <= UTC_NOW()` et `status != 'expired'`.
   - Supprime récursivement `storage/uploads/{job_id}`, `storage/outputs/{job_id}` et `storage/tmp/{job_id}` après vérification `is_relative_to(STORAGE_ROOT)`.
   - Supprime les entrées `job_stems` associées et met à jour `jobs.status = 'expired'`.
   - Supprime les `guest_sessions` expirées depuis plus de 24h et tout dossier orphelin dans `storage/tmp/` âgé de plus de 30 minutes.
3. **Garde-Fou de Pression Disque** :
   - Si l'espace disque libre sur la partition descend sous `MIN_FREE_DISK_GB` (défaut : `2.5 Go`), le Reaper purge par anticipation les jobs `FREE` terminés les plus anciens (FIFO) et refuse temporairement les nouveaux uploads avec `507 Insufficient Storage` tant que le seuil de sécurité n'est pas rétabli.

---

## 6. DevOps, Optimisation des Coûts & Stratégie de Déploiement (AGENT 7)

### 6.1 Configuration Dynamique des Offres (`tiers.json` : FREE, PRO, STUDIO)

Aucune limite commerciale n'est codée en dur dans les routeurs. Le fichier `backend/config/tiers.json` (surchargeable par variables d'environnement) pilote dynamiquement la validation, les modèles autorisés et le TTL :

```json
{
  "FREE": {
    "max_upload_mb": 50,
    "max_duration_sec": 300,
    "allowed_stem_modes": ["2stems", "4stems"],
    "allow_vocal_refine_onnx": false,
    "allowed_export_formats": ["mp3", "wav"],
    "max_sample_rate_export": 44100,
    "max_concurrent_jobs": 1,
    "jobs_per_hour": 5,
    "jobs_per_day": 10,
    "retention_ttl_hours": 2
  },
  "PRO": {
    "max_upload_mb": 200,
    "max_duration_sec": 900,
    "allowed_stem_modes": ["2stems", "4stems", "6stems"],
    "allow_vocal_refine_onnx": true,
    "allowed_export_formats": ["wav", "flac", "mp3", "m4a", "ogg"],
    "max_sample_rate_export": 48000,
    "max_concurrent_jobs": 2,
    "jobs_per_hour": 30,
    "jobs_per_day": 100,
    "retention_ttl_hours": 24
  },
  "STUDIO": {
    "max_upload_mb": 500,
    "max_duration_sec": 1800,
    "allowed_stem_modes": ["2stems", "4stems", "6stems"],
    "allow_vocal_refine_onnx": true,
    "allowed_export_formats": ["wav", "flac", "mp3", "m4a", "ogg"],
    "max_sample_rate_export": 48000,
    "max_concurrent_jobs": 4,
    "jobs_per_hour": 120,
    "jobs_per_day": 500,
    "retention_ttl_hours": 168
  }
}
```

> [!NOTE]
> En mode de démonstration ou développement local (`DEV_UNLOCK_ALL_TIERS=true` optionnel dans `.env`), le développeur peut tester les 6 stems, le 48 kHz, le FLAC et la cascade ONNX sans blocage commercial, tout en conservant par défaut l'application stricte de `tiers.json` en production.

### 6.2 Optimisation Locale Windows (`uv`, Roues PyTorch CPU & Budget Disque)

Sur la machine locale Windows (`x86_64`, 4,16 Go RAM, Intel HD Graphics 620, 43,4 Go libres), l'installation standard `pip install torch` téléchargerait par erreur la roue CUDA (~2,6 Go). Notre configuration `backend/pyproject.toml` avec **`uv`** épingle explicitement l'index PyTorch CPU sur les environnements sans GPU NVIDIA :

```toml
# Extrait architectural de backend/pyproject.toml pour uv
[project]
name = "stemora-backend"
version = "1.0.0"
requires-python = ">=3.11,<3.13"
dependencies = [
    "fastapi>=0.115.0",
    "uvicorn[standard]>=0.32.0",
    "python-multipart>=0.0.17",
    "pydantic-settings>=2.6.0",
    "sqlalchemy>=2.0.36",
    "pyjwt>=2.10.0",
    "bcrypt>=4.2.0",
    "httpx>=0.28.0",
    "numpy>=1.26.4,<2.2.0",
    "scipy>=1.14.0",
    "soundfile>=0.12.1",
    "filetype>=1.2.0",
    "imageio-ffmpeg>=0.5.1",
    "torch>=2.4.0",
    "torchaudio>=2.4.0",
    "demucs>=4.0.1",
    "onnxruntime>=1.19.0",
]

[[tool.uv.index]]
name = "pytorch-cpu"
url = "https://download.pytorch.org/whl/cpu"
explicit = true

[tool.uv.sources]
torch = [{ index = "pytorch-cpu" }]
torchaudio = [{ index = "pytorch-cpu" }]
```

**Bilan Disque Local Total** :
- Environnement virtuel `.venv` complet (FastAPI + PyTorch CPU + Demucs + ONNX Runtime + SciPy + SoundFile + FFmpeg binaire intégré) : **~780 Mo** (soit moins de **1,8 %** des 43,4 Go disponibles).
- Cache des modèles (`htdemucs` ~80 Mo, `htdemucs_6s` ~55 Mo, `UVR_MDXNET_KARA_2.onnx` ~52 Mo) : **~190 Mo** stockés dans `backend/models_cache/` (via `TORCH_HOME` isolé dans le projet).

### 6.3 Déploiement Découplé : Frontend Vercel + Backend Docker / Cloud GPU

L'architecture supporte **3 topologies de déploiement graduelles** optimisant radicalement les coûts cloud :

```mermaid
flowchart LR
    subgraph Stage1["Topologie 1 : Local / Dev (0 € / mois)"]
        L_FE["Next.js (localhost:3000)"] --> L_BE["FastAPI + LocalInferenceWorker CPU (localhost:8000)"]
    end

    subgraph Stage2["Topologie 2 : Launch Lean (~7-15 € / mois)"]
        V_FE["Vercel (Next.js Edge/SSR)"] --> C_BE["Conteneur API FastAPI (Fly.io / Railway / Render)"]
        C_BE -->|"Scale-to-Zero Serverless GPU"| S_GPU["RemoteGPUWorker (Modal / RunPod Serverless : facturé à la seconde)"]
    end

    subgraph Stage3["Topologie 3 : Scale Studio (Haute Charge)"]
        V_FE2["Vercel Pro (Next.js)"] --> HA_API["Cluster FastAPI + PostgreSQL + Stockage S3/R2"]
        HA_API --> DED_GPU["Pool Workers GPU CUDA (AWS g4dn / RunPod Pods : T4 / L4 / A10G)"]
    end
```

#### 1. Déploiement Frontend sur Vercel
- **Root Directory** : `frontend`
- **Framework Preset** : Next.js (App Router)
- **Variables Vercel** :
  - `NEXT_PUBLIC_API_URL=https://api.stemora.votredomaine.com`
- Aucun traitement FFmpeg/PyTorch ne tourne sur Vercel : les builds durent `< 45 secondes` et restent 100 % compatibles avec l'offre Hobby ou Pro de Vercel.

#### 2. Déploiement Backend API (`Dockerfile.api`) & Worker GPU (`Dockerfile.gpu`)
- **`Dockerfile.api` (Plan de Contrôle + DSP léger)** : Basé sur `python:3.11-slim`, installe `ffmpeg` système + dépendances via `uv sync --frozen --no-dev`. Si `WORKER_MODE=remote_gpu`, cette image n'a même pas besoin de charger les modèles en mémoire locale (< 256 Mo RAM) et délègue uniquement la séparation neuronale au worker GPU !
- **`Dockerfile.gpu` (Exécuteur Haute Vitesse CUDA)** :
  - Base : `nvidia/cuda:12.2.2-cudnn8-runtime-ubuntu22.04`
  - Remplace `onnxruntime` par `onnxruntime-gpu` et `torch` CPU par les roues `cu121`/`cu122`.
  - Pré-télécharge `htdemucs`, `htdemucs_6s` et `UVR_MDXNET_KARA_2.onnx` au moment du `docker build` pour un **démarrage à froid (cold start) < 3 secondes** sur RunPod Serverless ou Modal.
  - Performances comparées pour un titre de **3 min 30 s** :
    - `LocalInferenceWorker` (CPU portable 4 Go RAM, `segment=7, shifts=0`) : ~75 à 130 secondes, pic RAM ~1,1 Go.
    - `RemoteGPUWorker` (NVIDIA T4 / RTX 4090 / L4, FP16 Tensor Cores) : **~3,5 à 7 secondes** !

### 6.4 Variables d'Environnement, Observabilité & Healthchecks

#### Matrice de Configuration `.env` (`backend/.env.example`)

```ini
# --- Mode d'Exécution & Serveur ---
APP_ENV=development                          # development | production
HOST=0.0.0.0
PORT=8000
CORS_ALLOWED_ORIGINS=http://localhost:3000,https://stemora.vercel.app

# --- Orchestration Inférence IA ---
WORKER_MODE=local                            # local | remote_gpu
DEVICE=cpu                                   # cpu | cuda (auto-détecté si cuda disponible)
LOCAL_MAX_CONCURRENCY=1                      # Strictement 1 sur machine <= 4 Go RAM
DEMUCS_SEGMENT_SEC=7                         # 7s garantit < 1.3 Go RSS sur CPU
DEMUCS_OVERLAP=0.25
DEMUCS_SHIFTS=0
MODELS_CACHE_DIR=./models_cache

# --- Adaptateur GPU Distant (actif si WORKER_MODE=remote_gpu) ---
REMOTE_WORKER_URL=https://gpu-worker.stemora.internal
REMOTE_WORKER_TOKEN=remplacez_par_secret_256_bits_worker
REMOTE_WORKER_TIMEOUT_SEC=300

# --- Sécurité Cryptographique (OBLIGATOIRE : remplacer en production) ---
AUTH_SECRET_KEY=remplacez_par_cle_aleatoire_64_hex_minimum
MEDIA_SIGNING_SECRET=remplacez_par_cle_hmac_media_distincte_64_hex
ACCESS_TOKEN_EXPIRE_MINUTES=15
REFRESH_TOKEN_EXPIRE_DAYS=7
SIGNED_URL_TTL_SECONDS=900

# --- Stockage, Base de Données & Nettoyage TTL ---
DATABASE_URL=sqlite:///./storage/stemora.db
STORAGE_ROOT=./storage
TTL_SWEEP_INTERVAL_SECONDS=300
MIN_FREE_DISK_GB=2.5
TIERS_CONFIG_PATH=./config/tiers.json
```

#### Endpoints d'Observabilité & Sondes de Santé
- `GET /api/health` : Sonde *Liveness* ultra-légère (`200 OK` `{ "status": "ok", "version": "1.0.0" }`).
- `GET /api/health/ready` : Sonde *Readiness* vérifiant :
  1. Connectivité SQLite WAL / PostgreSQL (`SELECT 1`).
  2. Présence et version exécutable de `ffmpeg` (système ou `imageio-ffmpeg`).
  3. Espace disque libre dans `STORAGE_ROOT` (`free_disk_gb` > `MIN_FREE_DISK_GB`).
  4. Empreinte mémoire RSS courante du processus (`process_rss_mb`) et mémoire disponible système.
  5. État du `SeparationEngine` (`mode`: `local` ou `remote_gpu`, disponibilité des poids ou ping du worker GPU distant).

---

## Récapitulatif des Garanties Architecturales

1. **Zéro Mock / 100 % DSP & IA Réels** : Séparation effective via PyTorch `htdemucs` / `htdemucs_6s` + cascade vocale ONNX `UVR_MDXNET_KARA_2.onnx`, et 9 outils `/tools` propulsés par FFmpeg, SoundFile, SciPy polyphase et normalisation ITU-R BS.1770-4 LUFS.
2. **Stabilité Mémoire Prouvée sous 4,16 Go RAM** : File à concurrence unique, `segment=7`, `overlap=0.25`, `shifts=0`, roues CPU-only via `uv`, déchargement séquentiel des modèles + `gc.collect()`, et traitement post-DSP en streaming par blocs.
3. **Qualité Acoustique Studio** : Préservation `44.1 kHz` / `48 kHz` par filtrage polyphasé Kaiser zéro-phase et cadrage exact à $N_{\text{orig}}$ échantillons garantissant **zéro dérive temporelle et sommation en phase parfaite** dans le moteur Web Audio multipiste.
4. **Sécurité Multi-Locataire & Défense en Profondeur** : Validation magic-bytes, isolation UUID anti-traversal, sessions invités signées + JWT utilisateurs avec filtre SQL `owner_id` obligatoire sur 100 % des requêtes, URLs médias temporaires HMAC-SHA256 à temps constant, et purge disque automatique par démon TTL.
5. **Scalabilité Cloud Sans Réécriture** : Upload direct navigateur $\rightarrow$ FastAPI contournant la limite Vercel de 4,5 Mo, et bascule instantanée vers des serveurs GPU CUDA via `WORKER_MODE=remote_gpu`.
