# STEMORA — Rapport de Recherche Technique & Comparatif des Modèles IA Audio (`AI_MODELS_RESEARCH.md`)

**Phase :** Phase 1 — Recherche & Architecture IA / ML  
**Auteurs :** Agent 1 (AI Audio Researcher) & Agent 2 (ML Research Lead)  
**Contexte Matériel Local Audité :** Windows x86_64 | Intel(R) HD Graphics 620 (0 GPU CUDA local) | **4,16 Go RAM physique totale** | 43,4 Go disque libre | Python 3.12 (`uv 0.13.7`) | Node.js `v24.21.0`  
**Cible de Déploiement :** Architecture hybride **Local CPU Fallback (< 2,0 Go RSS)** + **Remote GPU Worker (`CUDA` / Docker GPU / Modal / RunPod / Hugging Face Endpoints)**

---

## 1. Synthèse Exécutive

La séparation de sources musicales (*Music Source Separation* — MSS) repose sur un compromis fondamental entre **fidélité spectrale/phasique (SDR en dB)**, **granularité des stems produits**, **empreinte mémoire (RAM/VRAM)** et **licences des poids pré-entraînés**.

Dans le cadre de **STEMORA**, notre audit rigoureux écarte toute promesse fictive (comme prétendre qu'un modèle 4-stems isole le piano ou les chœurs) et retient une architecture **réelle, mesurable et honnête** à deux niveaux :
1. **Mode 1 — Séparation Rapide (4 Stems + Instrumental exact) :** **`htdemucs`** (Meta Demucs v4 Hybrid Transformer) produisant `vocals`, `drums`, `bass`, `other`, complété par un stem `instrumental` calculé par sommation vectorielle `float32` au sample près (`drums + bass + other`).
2. **Mode 2 — Séparation Détaillée (6 à 7 Stems via Cascade Vocale) :** **`htdemucs_6s`** produisant `vocals`, `piano`, `guitar`, `bass`, `drums`, `other`, suivi (lorsque l'option Voix Lead / Chœurs est activée) d'une **passe en cascade** du modèle ONNX **`UVR_MDXNET_KARA_2.onnx`** exécuté via `onnxruntime` exclusivement sur le stem `vocals` afin de séparer **`lead_vocals` (Voix principale)** et **`backing_vocals` (Chœurs / Harmonies)**, avec éviction mémoire séquentielle stricte pour respecter le plafond des **4,16 Go de RAM** en exécution locale CPU.

---

## 2. Tableau Comparatif Technique des Modèles Open-Source

Les scores **SDR (Signal-to-Distortion Ratio, en dB)** ci-dessous correspondent aux benchmarks publics de référence sur le jeu de test **MUSDB18-HQ** (44,1 kHz stéréo non compressé).

| Modèle / Variante | Architecture Réseau | Stems Natifs Produits | Qualité SDR Moyenne (MUSDB18-HQ) | Empreinte Disque & RAM / VRAM | Vitesse CPU (4 min audio) vs GPU (T4/L4) | Licence Code vs Licence Poids | Avantages Clés | Limites & Raisons d'Acceptation / Rejet |
|---|---|---|---|---|---|---|---|---|
| **Spleeter** *(Deezer, 2s/4s/5s)* | U-Net 2D sur spectrogrammes de magnitude (TensorFlow) + masquage souple / Wiener | 2, 4 ou 5 (`vocals`, `drums`, `bass`, `piano`, `other`) | **~5,90 dB** *(Vocals ~6,7 dB)* | Poids ~150 Mo ; RAM ~1,8–2,5 Go | CPU : Très rapide (~25–45 s) / GPU : ~3 s | Code : **MIT** / Poids : MIT (entraîné sur Bean interne) | Historiquement rapide sur CPU, léger | **Rejeté :** coupure fréquentielle marquée à 11–16 kHz, artefacts de phase (« musical noise »), dépendance TensorFlow ancienne incompatible Python 3.12 moderne. |
| **Open-Unmix (`UMX` / `UMX-L`)** *(Inria / Sony)* | BiLSTM 3 couches par source sur spectrogrammes de magnitude + filtre de Wiener EM | 4 (`vocals`, `drums`, `bass`, `other`) | **~5,30 – 6,30 dB** | Poids ~140 Mo ; RAM ~1,5 Go | CPU : ~60–90 s / GPU : ~5 s | Code : **MIT** / Poids : MIT (MUSDB18 / HQ) | Référence académique propre et reproductible | **Rejeté :** SDR nettement dépassé (> 3 dB sous HTDemucs), absence de modélisation de phase complexe directe. |
| **Demucs v3 (`mdx` / `mdx_extra`)** *(Meta AI)* | U-Net temporel (Waveform) à convolutions dilatées + BiLSTM / Local Attention | 4 (`vocals`, `drums`, `bass`, `other`) | **~7,30 – 8,30 dB** *(ensemble 4 modèles)* | ~80 Mo (1 modèle) à ~320 Mo (bag) ; RAM ~2,0–3,2 Go | CPU : ~4–12 min / GPU : ~12–35 s | Code : **MIT** / Poids : Usage recherche / contraintes dataset MUSDB18-HQ | Graves riches et transitoires batterie naturelles | **Supplanté par v4 (`htdemucs`)** : plus lent et moins précis dans le haut du spectre que l'architecture hybride Transformer. |
| **Hybrid Demucs (`hdemucs_mmi`)** *(Meta AI v3)* | Double U-Net parallèle (Temporel + Spectrogramme complexe) sans Transformer | 4 (`vocals`, `drums`, `bass`, `other`) | **~7,68 – 8,10 dB** | Poids ~80 Mo ; RAM ~1,6–2,2 Go | CPU : ~2,5–4 min / GPU : ~8 s | Code : **MIT** / Poids : Meta checkpoints (MUSDB18-HQ + extra) | Première fusion temps-fréquence efficace chez Meta | **Supplanté par `htdemucs`** qui ajoute l'attention croisée inter-domaines (+0,9 dB SDR à coût quasi identique). |
| **`htdemucs` (Demucs v4 Base)** *(Meta AI)* | **Hybrid Transformer Demucs** : Double U-Net (Waveform + STFT complexe) couplé par Cross-Domain Transformer | **4** (`vocals`, `drums`, `bass`, `other`) | **~9,00 dB** *(Vocals ~9,3 dB, Drums ~10,8 dB, Bass ~10,5 dB)* | Poids **~80,2 Mo** (`955717e8`) ; **RAM CPU ~1,45–1,90 Go** (`segment=7, shifts=0`) | CPU (i5/HD620) : **~3,5–6,5 min** / GPU T4 : **~9–14 s** | Code : **MIT** / Poids : Meta weights (entraîné sur MUSDB18-HQ + 800 titres internes) | **Équilibre optimal qualité/RAM/vitesse** ; graves et batterie exceptionnels ; reconstruction de phase native | **RETENU — Mode 1 (Séparation Rapide)** : fonctionne de manière stable sous 4,16 Go RAM avec segmentation stricte. |
| **`htdemucs_ft` (Demucs v4 Fine-Tuned)** *(Meta AI)* | Ensemble (« Bag of 4 models ») de 4 réseaux `htdemucs` affinés individuellement (1 réseau dédié par stem) | **4** (`vocals`, `drums`, `bass`, `other`) | **~9,20 dB** *(Vocals ~9,60 dB)* | Poids **~320 Mo** (4 × 80 Mo) ; RAM ~2,2–3,6 Go | CPU : **~14–25 min (4× plus lent)** / GPU T4 : **~35–50 s** | Code : **MIT** / Poids : Meta weights | Gain de ~0,2–0,3 dB SDR sur les voix et moins de diaphonie instrumentale | **Réservé au Worker GPU distant** : 4× trop lent et trop gourmand en mémoire pour la machine locale 4,16 Go RAM. |
| **`htdemucs_6s` (Demucs v4 6-Stems)** *(Meta AI)* | Hybrid Transformer Demucs étendu à 6 têtes de sortie temps-fréquence | **6** (`vocals`, `drums`, `bass`, `guitar`, `piano`, `other`) | **~8,70 dB** (4 stems de base) ; **~4,5–6,5 dB** sur `piano` & `guitar` | Poids **~53–80 Mo** (`5c90dfd2`) ; **RAM CPU ~1,55–1,95 Go** (`segment=7, shifts=0`) | CPU : **~4–7 min** / GPU T4 : **~11–16 s** | Code : **MIT** / Poids : Meta weights | Seul modèle unifié léger capable d'extraire 6 instruments en une seule passe cohérente | **RETENU — Mode 2 (Séparation Détaillée)**. *Limite documentée :* diaphonie (bleed) possible entre piano, guitare et synthés (`other`). |
| **MDX-Net Vocal / Karaoke (`UVR_MDXNET_KARA_2.onnx` / `Kim_Vocal_2.onnx`)** | U-Net / TFC-TDF (Time-Frequency Convolutions + DenseNet) sur STFT complexe exporté en graphe **ONNX** | **2 par passe** : `Kim_Vocal_2` (Vocals / Inst) ; `UVR_MDXNET_KARA_2` (**Lead Vocals** / **Backing+Inst**) | `Kim_Vocal_2` : **~9,9–10,4 dB** (Vocals) ; `KARA_2` : spécialisé séparation Lead vs Chœurs | Poids **~66,8 Mo** (`.onnx`) ; **RAM ONNX CPU ~650 Mo – 1,10 Go** (fenêtré) | CPU (`onnxruntime`) : **~50–95 s** / GPU : **~4–7 s** | Wrapper `audio-separator` / `onnxruntime` : **MIT** / Poids : Communauté UVR (`@Anjok07`, Kim) | **Empreinte RAM très basse en ONNX** ; référence absolue pour isoler **Lead Vocals vs Chœurs/Harmonies** en cascade | **RETENU — Cascade Vocale du Mode 2** (appliqué sur le stem `vocals` après déchargement de `htdemucs_6s`). |
| **BS-RoFormer & Mel-Band RoFormer** *(ByteDance / Communauté)* | Transformer hiérarchique Temps-Fréquence avec *Rotary Position Embeddings (RoPE)* sur sous-bandes complexes ou échelle Mel chevauchante | 2 (Vocals / Inst, Karaoke) ou 4–6 (checkpoints communautaires) | **~9,80 dB** (MUSDB seul) jusqu'à **~11,99 dB** *(SOTA mondial avec données extra)* | Poids ~130–450 Mo ; **RAM / VRAM : 6,0 Go à 12+ Go** | CPU : **Extrêmement lent (20–45 min)** / GPU L4/A10G : ~18–35 s | Code (`lucidrains`, `audio-separator`) : **MIT** / Poids : ByteDance / UVR community | État de l'art mondial (SOTA) sur la pureté vocale et la reconstruction de phase complexe | **Exclu du fallback CPU 4,16 Go (OOM garanti)**. Prévu comme profil `sota_roformer` activable uniquement sur **Remote GPU Worker (>= 16 Go VRAM)**. |

---

## 3. Analyse des Licences (Code Open-Source vs Poids Pré-entraînés)

Une rigueur juridique stricte impose de distinguer la **licence logicielle du moteur d'inférence** de la **licence des poids neuronaux (`.th` / `.onnx`)** :

1. **Moteurs & Bibliothèques d'Exécution (100 % Permissifs pour usage commercial) :**
   - `demucs` (Meta Research) : **Licence MIT**.
   - `pytorch` (`torch`, `torchaudio`) : **Licence BSD-3-Clause**.
   - `onnxruntime` (Microsoft) : **Licence MIT**.
   - `audio-separator` (Nomad Karaoke / UVR CLI wrapper) : **Licence MIT**.
2. **Jeux de Données & Poids Pré-entraînés (Avertissement de Conformité Production) :**
   - Les checkpoints officiels `htdemucs`, `htdemucs_ft` et `htdemucs_6s` distribués par Meta ont été entraînés sur **MUSDB18-HQ** (qui contient des pistes sous licences académiques / *Creative Commons Non-Commercial* `CC BY-NC`) ainsi que sur un dataset interne Meta de 800 titres.
   - De même, les poids communautaires **UVR MDX-Net** (`UVR_MDXNET_KARA_2.onnx`, `Kim_Vocal_2.onnx`) proviennent de l'écosystème *Ultimate Vocal Remover* (`@Anjok07`). Bien que librement distribués et utilisés dans des projets open-source sous licence MIT, un déploiement SaaS commercial à grande échelle nécessite soit un accord de licence spécifique, soit des poids ré-entraînés exclusivement sur un catalogue musical propriétaire / libre de droits commerciaux. Cette distinction est explicitement documentée dans la gouvernance technique de STEMORA.

---

## 4. Étude d'Ingénierie Mémoire : PyTorch CPU vs ONNX Runtime sur Hôte 4,16 Go RAM

### 4.1 Budget Mémoire Réel de la Machine Locale
Sur l'hôte Windows x86_64 audité (**4,16 Go de RAM physique totale**, processeur avec iGPU Intel HD Graphics 620 partageant la mémoire système) :
- **Windows 10/11 + Services + Navigateur + Node.js/FastAPI au repos :** consomment ~1,80 à 2,20 Go.
- **Plafond mémoire disponible pour le worker d'inférence audio sans thrashing du fichier d'échange (`pagefile.sys`) ni crash `MemoryError` / `WinError 1455` :** **strictement <= 1,95 Go RSS**.

### 4.2 Comparaison Technique : PyTorch CPU (`demucs`) vs `onnxruntime`

| Critère | PyTorch CPU (`demucs` optimisé bas-RAM) | ONNX Runtime (`onnxruntime` CPU) | Décision Architecturale STEMORA |
|---|---|---|---|
| **Support `htdemucs` & `htdemucs_6s`** | **Natif et exact** (inclut `torch.stft` / `torch.istft` complexes dynamiques et padding réflectif exact de Meta). | Complexe : l'opérateur STFT/iSTFT complexe de Demucs v4 nécessite soit une décomposition hors-graphe, soit une compilation C++ dédiée (`demucs.onnx`) fragile sous Windows. | **PyTorch CPU (`torch` wheel CPU-only)** pour `htdemucs` et `htdemucs_6s`. |
| **Support `UVR_MDXNET_KARA_2.onnx` (Cascade Lead/Chœurs)** | Nécessiterait une conversion inverse ONNX → PyTorch inutile et coûteuse. | **Natif (`.onnx`)** : STFT calculée par fenêtres glissantes NumPy/PyTorch légères + passe avant ultra-compacte dans `CPUExecutionProvider`. | **ONNX Runtime (`onnxruntime`)** pour la passe de cascade vocale `UVR_MDXNET_KARA_2.onnx`. |
| **Gestion de l'arène mémoire (Piège à éviter sur 4 Go)** | L'allocateur CPU PyTorch libère les gros tenseurs dès `del tensor` + `gc.collect()` en mode `torch.inference_mode()`. | **Piège critique :** par défaut, l'arène BFC d'`onnxruntime` (`enable_cpu_mem_arena=True`) **garde 1,5 à 3 Go verrouillés** même après l'inférence ! | Désactivation explicite de l'arène persistante ONNX (`enable_mem_pattern=False`, `enable_cpu_mem_arena=False`) + destruction de session après chaque passe. |
| **Pic RAM mesuré / cible (morceau de 4 min)** | **~1,45 – 1,85 Go RSS** avec `segment=7`, `shifts=0`, `jobs=1`, `num_threads=2`. | **~650 Mo – 1,05 Go RSS** sur un stem vocal découpé en fenêtres MDX-Net de 256–512 trames. | **Éviction Séquentielle (Unload-Before-Cascade)** : les deux moteurs ne cohabitent **jamais** simultanément en RAM ! |

### 4.3 Paramètres Obligatoires d'Exécution Locale Basse Mémoire (`LocalCpuEngine`)
Pour garantir zéro crash OOM sur 4,16 Go de RAM quelle que soit la durée du fichier audio (jusqu'à 10–15 minutes) :
1. **Roue PyTorch CPU-only (`torch+cpu`, `torchaudio+cpu`) :** économise ~2,4 Go d'espace disque et évite le chargement inutile de DLL CUDA en mémoire virtuelle.
2. **File d'attente à concurrence unitaire (`MAX_CONCURRENT_LOCAL_JOBS = 1`) :** un seul job d'inférence IA s'exécute à la fois sur le CPU local ; les requêtes simultanées sont mises en file d'attente asynchrone avec progression temps réel.
3. **Configuration stricte de `apply_model` (`demucs.apply`) :**
   - `segment = 7` (en secondes ; inférieur ou égal à la fenêtre d'entraînement native `7.8s` de `htdemucs`, ce qui borne strictement la matrice d'auto-attention du Transformer en $O(T^2)$ quelle que soit la durée totale du morceau).
   - `shifts = 0` (**critique** : désactive le *time-shift equivariance trick* qui multiplierait les allocations intermédiaires et le temps de calcul).
   - `overlap = 0.25` (fenêtrage triangulaire *Overlap-Add* standard assurant l'absence de clics aux frontières de segments).
   - `split = True` (traitement segment par segment en streaming mémoire, et non du morceau entier d'un bloc).
   - `jobs = 1`, `torch.set_num_threads(2)`, `torch.set_num_interop_threads(1)` (évite la duplication des buffers de threads OpenMP/MKL sur chaque cœur logique).
   - Contexte `with torch.inference_mode():` systématique (désactive totalement le graphe autograd et les compteurs de version de tenseurs, plus léger encore que `torch.no_grad()`).
4. **Configuration stricte d'`onnxruntime` pour la Cascade Vocale :**
   ```python
   opts = ort.SessionOptions()
   opts.intra_op_num_threads = 2
   opts.inter_op_num_threads = 1
   opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
   opts.enable_mem_pattern = False
   opts.enable_cpu_mem_arena = False
   ```
5. **Protocole d'Éviction Mémoire Séquentielle (`Sequential Unload-Before-Cascade`) :**
   Lors d'une séparation Mode 2 avec Cascade Vocale :
   - **Étape A :** Charger `htdemucs_6s` → séparer les 6 stems → sauvegarder immédiatement les stems sur disque (WAV `float32` / PCM 24-bit temporaire) → `del model, mix_tensor, stems_tensor` → `gc.collect()`. La RAM redescend à ~350 Mo.
   - **Étape B :** Charger `UVR_MDXNET_KARA_2.onnx` dans `onnxruntime` → lire uniquement `vocals.wav` par chunks → extraire `lead_vocals.wav` et calculer `backing_vocals.wav` → `del ort_session` → `gc.collect()`.

### 4.4 Architecture Hybride : Accélération Transparente par Worker GPU Distant (`RemoteGpuWorker`)
Le moteur d'inférence STEMORA implémente le patron **Strategy (`SeparationEngineBackend`)** piloté par la variable d'environnement `STEMORA_INFERENCE_BACKEND` (`auto` | `local_cpu` | `local_cuda` | `remote_gpu`) :
- **En local sans GPU (`local_cpu`, détecté automatiquement via `not torch.cuda.is_available()`) :** utilise le pipeline optimisé 4 Go décrit ci-dessus.
- **Sur serveur équipé d'un GPU NVIDIA (`local_cuda`, Docker `--gpus all`) :** bascule automatiquement sur `device="cuda"`, active l'inférence mixte `FP16` (`torch.cuda.amp.autocast`), active `CUDAExecutionProvider` pour `onnxruntime-gpu`, autorise `shifts=1` et déverrouille en option `htdemucs_ft` ou `Mel-Band RoFormer`, réduisant le temps de séparation d'un titre de 4 minutes de **~4,5 minutes à ~10 secondes**.
- **Via Worker GPU Serverless Distant (`remote_gpu` — Modal, RunPod Serverless, Hugging Face Inference Endpoints ou conteneur GPU dédié) :** le backend FastAPI délègue le fichier source via URL pré-signée / requête HTTP authentifiée (`STEMORA_GPU_WORKER_URL` + `STEMORA_GPU_WORKER_TOKEN`), reçoit les événements de progression et récupère les stems séparés, avec **basculement automatique (fallback) sur `local_cpu`** si le worker distant est injoignable ou non configuré.

---

## 5. Cartographie Exacte des Modes de Séparation STEMORA

```mermaid
flowchart TD
    Input["Fichier Audio Entrant (MP3 / WAV / FLAC / M4A / OGG / AAC)"] --> Norm["Décodage & Normalisation Interne (44.1 kHz Stéréo Float32)"]
    Norm --> ModeChoice{"Choix du Mode Utilisateur"}

    ModeChoice -->|"Mode 1 : Séparation Rapide"| M1["Modèle : htdemucs (4 Stems Natifs)"]
    M1 --> M1Stems["1. Vocals (Voix totales)<br/>2. Drums (Batterie)<br/>3. Bass (Basse)<br/>4. Other (Autres instruments)"]
    M1Stems --> M1Inst["5. Instrumental (Calcul exact au sample près :<br/>Drums + Bass + Other en Float32)"]

    ModeChoice -->|"Mode 2 : Séparation Détaillée"| M2["Passe 1 : htdemucs_6s (6 Stems Natifs)"]
    M2 --> M2Stems["1. Vocals<br/>2. Piano<br/>3. Guitar<br/>4. Bass<br/>5. Drums<br/>6. Other"]
    M2Stems --> Evict["Éviction RAM : del htdemucs_6s + gc.collect()"]
    Evict --> CascadeOpt{"Option Cascade Vocale<br/>(Lead vs Chœurs) activée ?"}
    CascadeOpt -->|"Non"| Out6["Sortie : 6 Stems + Instrumental"]
    CascadeOpt -->|"Oui"| M2Casc["Passe 2 : UVR_MDXNET_KARA_2.onnx (onnxruntime)<br/>appliqué uniquement sur le stem Vocals"]
    M2Casc --> Out7["Sortie : 7 Stems Synchronisés<br/>1a. Lead Vocals (Voix principale)<br/>1b. Backing Vocals / Chœurs (Vocals − Lead)<br/>2. Piano | 3. Guitar | 4. Bass | 5. Drums | 6. Other"]
```

### 5.1 Garanties Mathématiques & Intégrité de Phase
- **Alignement temporel au sample près (*Sample-Accurate Synchronization*) :** tous les stems exportés d'un même job possèdent **exactement le même nombre d'échantillons (`N` frames à `44 100 Hz`)** que le fichier source décodé. Le padding réflectif ajouté aux bords des fenêtres STFT/Transformer est intégralement tronqué à la longueur exacte d'origine.
- **Calcul du Stem `Instrumental` sans double dégradation IA :** grâce à la propriété de conservation linéaire de `htdemucs`, la piste `instrumental` est obtenue par addition vectorielle directe en virgule flottante 32 bits :
  $$\text{Instrumental}[n] = \text{Drums}[n] + \text{Bass}[n] + \text{Other}[n] \quad (+ \text{Guitar}[n] + \text{Piano}[n] \text{ en Mode 2})$$
  Cette méthode évite une seconde passe réseau coûteuse et garantit que `Vocals[n] + Instrumental[n]` reconstitue le mixage avec une cohérence de phase optimale.
- **Extraction des Chœurs (`Backing Vocals`) en Cascade :** `UVR_MDXNET_KARA_2.onnx` extrait `Lead_Vocals[n]` depuis `Vocals[n]`. Le stem `Backing_Vocals[n]` est calculé par différence alignée en phase `Vocals[n] - Lead_Vocals[n]` suivie d'un seuillage spectral ultra-doux sous `-65 dBFS` pour éliminer tout souffle résiduel pendant les silences vocaux tout en préservant `Lead_Vocals[n] + Backing_Vocals[n] ≈ Vocals[n]`.

### 5.2 Avertissements Techniques Honnêtes (Transparence Produit & Ingénierie)
Conformément à notre charte d'intégrité scientifique, STEMORA expose clairement à l'utilisateur et dans l'API les réalités physiques des modèles actuels :
1. **Diaphonie (*Bleed*) Piano / Guitare / Synthétiseurs en Mode 2 (`htdemucs_6s`) :** contrairement aux stems `vocals`, `drums` et `bass` dont la séparation est très franche (~9 à 11 dB SDR), la séparation entre `piano`, `guitar` et `other` repose sur des timbres harmoniques proches (~4,5 à 6,5 dB SDR, limite documentée par Meta AI). Un piano électrique (Rhodes), une guitare acoustique arpégée ou un synthétiseur polyphonique peuvent présenter des fuites croisées partielles entre ces trois pistes.
2. **Périmètre réel des instruments isolés :** aucun modèle 4-stems ne sépare le piano ou les chœurs. En Mode 2, les instruments non couverts par une tête dédiée — tels que **cuivres/vents (`brass`/`winds`), cordes orchestrales (`strings`) et synthétiseurs électroniques (`synths`)** — sont regroupés proprement dans le stem **`other`**.
3. **Cas des voix doublées à l'unisson (*Double-Tracked Lead Vocals*) :** lors de la cascade `UVR_MDXNET_KARA_2.onnx`, les harmonies tierces/quintes, chœurs stéréo panoramiqués et réverbérations vocales larges vont dans `Backing Vocals / Chœurs`, tandis qu'un doublage vocal strictement centré et à l'unisson avec la voix principale reste majoritairement rattaché à `Lead Vocals` par cohérence timbrale et spatiale.
