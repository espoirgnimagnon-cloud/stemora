# STEMORA — Studio Professionnel de Séparation Audio par IA

**STEMORA** est une plateforme web complète de séparation intelligente des sources audio (*AI Music Source Separation*) exécutant réellement des modèles neuronaux open source (**Meta HTDemucs v4** 4-stems / 6-stems et cascade vocale **MDX-Net ONNX `UVR_MDXNET_KARA_2`**) couplée à un studio DAW multipiste synchronisé (Web Audio API à horloge unique, dérive `0.00 ms`) et une suite de **9 outils DSP/IA** fonctionnels.

---

## Architecture & Documentation Technique

| Document | Contenu |
|---|---|
| [`AI_MODELS_RESEARCH.md`](./AI_MODELS_RESEARCH.md) | Comparatif technique (SDR, mémoire, latence CPU/GPU, licences code & poids) de Demucs, HTDemucs, HTDemucs 6s, MDX-Net/UVR, Spleeter, Open-Unmix et BS-RoFormer |
| [`SKILLS_RESEARCH.md`](./SKILLS_RESEARCH.md) | Audit des 17 domaines techniques, bibliothèques retenues, compatibilité, licences et intégration |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | Architecture complète, diagrammes Mermaid, pipeline DSP zéro-dérive, sécurité multi-locataire, Worker Local CPU vs Worker GPU distant |
| [`DESIGN_AND_PRODUCT_SPEC.md`](./DESIGN_AND_PRODUCT_SPEC.md) | Design System *Premium Audio Technology Studio*, graphe Web Audio multipiste et spécification des 12 routes |
| [`PROJECT_STATUS.md`](./PROJECT_STATUS.md) | Suivi d'avancement des 12 phases et résultats réels des tests |

---

## Fonctionnalités Réelles Implémentées

### 1. Moteur IA de Séparation Audio (`backend/app/engine.py`)
- **Mode Rapide (`htdemucs`)** : 4 stems natifs (`vocals`, `drums`, `bass`, `other`) + piste `instrumental` calculée par sommation `float32` alignée à l'échantillon près.
- **Mode Détaillé (`htdemucs_6s`)** : 6 stems natifs (`vocals`, `piano`, `guitar`, `bass`, `drums`, `other`) avec transparence sur les limites acoustiques du modèle.
- **Cascade Vocale ONNX (`UVR_MDXNET_KARA_2.onnx`)** : isolation séquentielle sur la piste vocale entre **Voix principale (`lead_vocals`)** et **Chœurs & Harmonies (`backing_vocals`)**, avec déchargement mémoire entre les deux passes (`gc.collect()` et désactivation de l'arène mémoire ONNX) pour rester sous **2 Go de RAM** sur CPU.
- **Adaptateur `SeparationEngine`** : fonctionne localement (`STEMORA_WORKER_MODE=local`, CPU ou CUDA automatique) ou délègue à un serveur GPU distant (`STEMORA_WORKER_MODE=remote_gpu`).

### 2. Studio Multipiste Synchronisé (`/studio` & `/studio/[id]`)
- **Upload validé multi-couches** : vérification des *magic bytes* binaires (`filetype` + entêtes RIFF/FLAC/ID3/MPEG/ftyp/OggS), sonde `ffprobe` durcie (`-protocol_whitelist file,pipe`), décodage de vérification `ffmpeg -xerror`.
- **Progression réelle** : télémétrie en direct issue des callbacks natifs par segment de `demucs.apply.apply_model` et des chunks ONNX (aucune barre simulée), avec annulation coopérative (`DELETE /api/jobs/{id}`).
- **Console DAW Web Audio API (`src/lib/multitrackEngine.ts`)** : horloge `AudioContext` unique, Mute (`M`), Solo (`S`), Volume `0–150 %`, Panoramique `L–C–R`, A/B Original ↔ Stems, Zoom `1×–8×`, Canvas HiDPI 60fps sans re-render React, export par piste ou archive ZIP `STEMORA_EXPORT` avec `metadata.json` (WAV 16/24-bit, FLAC, MP3 320k).

### 3. Suite de 9 Outils Audio (`/tools` & `/api/tools/*`)
1. **Audio Converter** (WAV, FLAC, MP3, M4A, OGG + rééchantillonnage `soxr` + mono/stéréo)
2. **Vocal Isolator** (HTDemucs v4)
3. **Instrumental Extractor** (HTDemucs v4)
4. **Drum Isolator** (HTDemucs v4)
5. **Bass Isolator** (HTDemucs v4)
6. **Audio Trimmer** (découpe à l'échantillon près + fondus en cosinus anti-clic)
7. **Audio Normalizer** (ITU-R BS.1770-4 LUFS ou Peak dBFS + limiteur doux anti-clip)
8. **Stem Mixer** (sommateur 32-bit float à loi de panoramique puissance constante, sur projet séparé ou 2–8 fichiers)
9. **Audio Information** (durée, sample rate, bit depth, canaux, taille, format/codec, LUFS intégré, Peak/RMS dBFS, corrélation stéréo, tempo BPM estimé, forme d'onde)

### 4. Sécurité, Confidentialité & Comptes
- **Mode Invité signé HMAC-SHA256** (`X-Guest-Token`) + **Comptes JWT / bcrypt** avec migration automatique des projets invités à l'inscription.
- **Isolation multi-locataire stricte** : chaque requête SQL filtre par `(owner_type, owner_id)`.
- **URLs médias signées expirables** (`/api/media/...` avec support HTTP `206 Partial Content` Range).
- **Purge automatique TTL Reaper** : suppression automatique des fichiers expirés (6h invité / 72h utilisateur par défaut) + bouton de purge immédiate et suppression de compte RGPD dans `/settings`.

---

## Installation & Lancement Local

### Prérequis
- **Node.js 20+** (testé avec Node `v24.21.0`)
- **Python 3.12** (`uv` recommandé)
- **FFmpeg** (installé automatiquement via `static-ffmpeg` dans l'environnement virtuel backend si absent du `PATH`)

### 1. Configuration
Copier le modèle d'environnement :
```bash
cp .env.example .env
```

### 2. Backend FastAPI (Port 8000)
```bash
cd backend
uv venv .venv --python 3.12
uv pip install --python .venv/Scripts/python.exe torch torchaudio --index-url https://download.pytorch.org/whl/cpu
uv pip install --python .venv/Scripts/python.exe -r requirements.txt
.venv/Scripts/uvicorn.exe app.main:app --host 127.0.0.1 --port 8000
```
Documentation interactive Swagger : `http://127.0.0.1:8000/docs`

### 3. Frontend Next.js (Port 3000)
```bash
cd frontend
npm install
npm run dev
```
Interface accessible sur `http://localhost:3000`.

---

## Tests Automatisés & Résultats Réels

### 1. Vérification d'inférence IA directe (`backend/tests/verify_real_separation.py`)
- **`htdemucs` (Mode Rapide)** : 5 stems générés (`drums`, `bass`, `other`, `vocals`, `instrumental`), alignement exact à l'échantillon près (`264 600` échantillons), résidu RMS de reconstruction de phase = **`0.00310`**.
- **`htdemucs_6s` + `UVR_MDXNET_KARA_2.onnx` (Mode Détaillé + Cascade)** : 7 stems FLAC synchronisés (`drums`, `bass`, `other`, `guitar`, `piano`, `lead_vocals`, `backing_vocals`), exécutés sous 4,17 Go de RAM CPU.

### 2. Suite Complète Pytest (`backend/tests/test_stemora_full.py`)
Commande :
```bash
cd backend
.venv/Scripts/pytest.exe -v tests/test_stemora_full.py
```
**Résultat réel obtenu :** **`23 passed`** (0 échec) couvrant :
- Uploads et validations WAV, MP3, FLAC, M4A, OGG, Mono, Stéréo, fichier silencieux, fréquences inhabituelles (48 kHz), multi-segments.
- Rejets sécurité : faux `.mp3` contenant un exécutable `MZ` (`415`), faux `.wav` contenant `<script>` (`415`), fichier vide (`400`), fichier corrompu tronqué (`422`), fichier trop volumineux (`413`).
- Workflow complet de séparation asynchrone, HTTP `206 Partial Content`, conversion à la volée, archive ZIP + `metadata.json`.
- Les 9 outils `/api/tools/*`.
- Isolation multi-utilisateurs (`404` sur accès croisé), jeton invité falsifié (`401`), signature HMAC altérée/expirée (`403`), *path traversal* bloqué, migration invité → compte, annulation de tâche et *rate limiting* (`429`).

---

## Déploiement Production

### Frontend (Vercel)
Le dossier `frontend/` contient `vercel.json` et se déploie directement sur Vercel :
- **Root Directory** : `frontend`
- **Variable d'environnement** : `NEXT_PUBLIC_API_URL=https://api.votre-domaine-backend.com`

### Backend Audio (Docker CPU ou GPU CUDA)
Ne jamais déployer l'inférence PyTorch/Demucs dans une Serverless Function Vercel. Utilisez les conteneurs dédiés :
- **Serveur CPU / VPS** : `backend/Dockerfile` (`docker compose up -d --build`)
- **Serveur GPU CUDA** (RunPod, Modal, AWS g5/g4dn, Scaleway, OVH GPU) : `backend/Dockerfile.gpu` (CUDA 12.1 + `onnxruntime-gpu`), puis configurez sur le backend API :
  ```env
  STEMORA_WORKER_MODE=remote_gpu
  STEMORA_REMOTE_WORKER_URL=https://gpu-worker.votre-domaine.com
  STEMORA_REMOTE_WORKER_TOKEN=<votre_token_secret>
  ```

---

## Maintenance & Exploitation
- **Mise à jour des modèles** : les checkpoints sont mis en cache dans `STEMORA_MODEL_CACHE_DIR`. Vider ce répertoire force le retéléchargement propre ; de nouveaux modèles Demucs/ONNX s'ajoutent dans `MODEL_CATALOG` (`backend/app/engine.py`).
- **Nettoyage des fichiers** : le démon TTL Reaper purge automatiquement `uploads/`, `jobs/`, `tools/` et `exports/` toutes les `STEMORA_CLEANUP_INTERVAL_SECONDS` (300 s par défaut).
- **Surveillance** : sonder `GET /api/health` (retourne `status`, `worker_mode`, `device`, `queue_depth`).
- **Optimisation des coûts** : les paliers `FREE`, `PRO` et `STUDIO` (`backend/app/tiers.py`) pilotent les quotas journaliers, tailles maximales et durées via variables d'environnement (`STEMORA_*`) sans redéploiement de code.
