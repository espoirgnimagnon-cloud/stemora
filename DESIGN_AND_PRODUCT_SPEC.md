# STEMORA — Spécification Produit & Système de Design UI/UX
**Document de Référence Officiel — AGENT 4 (UI/UX Designer) & AGENT 10 (Product Manager)**  
**Direction Artistique :** *Premium Audio Technology Studio*  
**Version :** 1.0.0 — Prêt pour implémentation Full-Stack

---

## Table des Matières
1. [Vision Produit, Positionnement & Gouvernance (AGENT 10)](#1-vision-produit-positionnement--gouvernance-agent-10)
2. [Identité Visuelle & Design Tokens (AGENT 4)](#2-identité-visuelle--design-tokens-agent-4)
3. [Bibliothèque de Composants DAW & Responsive Design](#3-bibliothèque-de-composants-daw--responsive-design)
4. [Moteur Audio Multipiste Synchronisé — Spécification UX & Technique](#4-moteur-audio-multipiste-synchronisé--spécification-ux--technique)
5. [Blueprint UX Page par Page (Les 12 Routes Requises)](#5-blueprint-ux-page-par-page-les-12-routes-requises)
6. [Raccourcis Clavier DAW, Accessibilité (WCAG AA) & États d'Erreur](#6-raccourcis-clavier-daw-accessibilité-wcag-aa--états-derreur)
7. [Critères d'Acceptation Produit (Definition of Done)](#7-critères-dacceptation-produit-definition-of-done)

---

## 1. Vision Produit, Positionnement & Gouvernance (AGENT 10)

### 1.1 Proposition de Valeur Centrale
**STEMORA** est une plateforme web de séparation de sources audio par IA (*AI Stem Separation*) et d'édition sonore conçue comme un **studio technologique audio haut de gamme** (*Premium Audio Technology Studio*). Elle combine la précision acoustique d'une station de travail audionumérique (**DAW** : lecture multipiste synchronisée à l'échantillon près `0.00 ms`, formes d'ondes Canvas HiDPI, export sans perte WAV/FLAC avec `metadata.json`) et une ergonomie limpide accessible en un clic sans installation logicielle.

### 1.2 Les 5 Lois Produit Inviolables de STEMORA
1. **Zéro Fonctionnalité Factice (*Zero Fake Features / Zero "Coming Soon"*)** : Aucun bouton désactivé sous prétexte de « Bientôt disponible », aucune fausse barre de progression basée sur un `setInterval` aléatoire, aucun faux VU-mètre animé en CSS sans signal réel. Chaque contrôle agit sur le moteur DSP (serveur Python/Demucs/FFmpeg ou client Web Audio API / `OfflineAudioContext`).
2. **Transparence Totale sur les Modèles IA** : L'interface indique honnêtement ce que chaque modèle sépare réellement (ex. 4 stems natifs `htdemucs` / `htdemucs_ft` vs 6 stems natifs `htdemucs_6s` + pipeline dédié Lead/Backing Vocals si activé). Si un stem est quasiment silencieux dans le morceau source (ex. absence de piano dans un titre rock guitare/basse/batterie), l'UI affiche un badge informatif `Signal faible / Stem quasi-vide (-60 dBFS)` plutôt que de laisser croire à un bug.
3. **Synchronisation Multipiste Absolue (`0.00 ms` de dérive)** : Interdiction formelle de synchroniser plusieurs balises HTML `<audio>`. Toute lecture multipiste repose sur une horloge matérielle unique `AudioContext`.
4. **Accès Immédiat (Mode Invité Sans Friction)** : Un nouvel utilisateur peut tester `/studio` et `/tools` immédiatement via un **Mode Invité (Guest Mode)** géré par session sécurisée, sans mur d'inscription obligatoire avant la première expérience.
5. **Tarification Dynamique & Honnête** : Tous les quotas, limites de durée, formats autorisés, durées de rétention et tarifs de `/pricing` proviennent d'une configuration centrale unique (`config/plans`). Aucune promesse mensongère du type *« GPU illimité à vie »*.

### 1.3 Personas Cibles & Cas d'Usage Principaux

| Persona | Objectif Principal | Fonctionnalités Clés Attendues |
| :--- | :--- | :--- |
| **Producteur / Beatmaker** | Isoler une ligne de basse, des accords de piano ou une voix pour étudier un arrangement ou sampler des œuvres autorisées. | Mode Détaillé (6-7 stems), détection BPM/Tonalité exacte, export WAV 24-bit + `metadata.json` prêt pour Ableton / FL Studio / Logic. |
| **DJ / Remixeur** | Créer des *acapellas* propres et des versions instrumentales pour mashups et transitions live. | Séparation Rapide haute clarté, BPM & Key (notation Camelot), Pitch/Time Stretch, export FLAC/WAV/MP3 320 kbps. |
| **Musicien & Étudiant** | Couper sa propre partie (`Mute Guitar` ou `Mute Drums`) pour s'entraîner par-dessus le reste du groupe (*Minus-One*). | Bouton `Mute` instantané, boucle A-B (*Loop Region*) sur un solo complexe, ralentissement Time Stretch (`0.75x`) sans changer la tonalité. |
| **Chanteur / Chef de Chœur** | Générer un playback karaoké fidèle ou isoler la voix principale et les harmonies vocales. | Vocal Remover rapide, balance Voix/Instrumental personnalisée, Pitch Shifter (`± demi-tons`) adapté à sa tessiture, export Mix Personnalisé. |
| **Créateur Vidéo / Podcasteur** | Nettoyer une piste vocale en retirant une musique de fond gênante ou normaliser le volume à `-14 LUFS`. | Séparation Voix/Bruit-Musique, Audio Trimmer avec fondus, Volume Normalizer LUFS, Audio Converter. |

### 1.4 Parcours Utilisateur Global

```mermaid
flowchart LR
    Landing["/ (Landing Page)"] -->|"Essayer gratuitement"| Studio["/studio (Upload & Config)"]
    Landing -->|"Outils rapides"| Tools["/tools (9 Outils Audio)"]
    Login["/login ou /register"] -->|"Mode Invité 1-clic"| Studio
    Login -->|"Compte authentifié"| Dashboard["/dashboard (Historique)"]
    Studio -->|"Traitement IA temps réel"| Workspace["/studio/[id] (DAW Multipiste)"]
    Workspace -->|"Export Stems / Mix / ZIP"| Export["WAV / FLAC / MP3 + metadata.json"]
    Dashboard -->|"Rouvrir avant expiration"| Workspace
```

---

## 2. Identité Visuelle & Design Tokens (AGENT 4)

### 2.1 Philosophie Esthétique : *"Premium Audio Technology Studio"*
L'interface de STEMORA évoque une console de mastering contemporaine (inspirée par l'ergonomie matérielle de Teenage Engineering, FabFilter, Linear et Ableton Live en thème sombre profond) :
- **Contraste élevé maîtrisé** : fonds nocturnes bleu-ardoise profonds (`#090B12`) qui font ressortir les formes d'ondes lumineuses sans fatiguer la rétine lors de sessions prolongées en studio sombre.
- **Hiérarchie fonctionnelle** : les couleurs vives sont exclusivement réservées aux signaux audio actifs (formes d'ondes, VU-mètres, états Mute/Solo, actions primaires). Le châssis de l'interface reste sobre, mat et structuré par des bordures capillaires `1px`.
- **Précision instrumentale** : alignement tabulaire strict des valeurs numériques (millisecondes, décibels, hertz), graduations subtiles sur la règle temporelle et micro-retours visuels immédiats (`< 16 ms`).

### 2.2 Palette de Couleurs Fondamentale (Design Tokens CSS)

| Rôle UI | Token CSS | Valeur Hex / RGBA | Usage Strict |
| :--- | :--- | :--- | :--- |
| **Fond Primaire** | `--bg-primary` | `#090B12` | Fond global de l'application, fond du canevas des timelines multipistes. |
| **Fond Secondaire** | `--bg-secondary` | `#111522` | Barre latérale, barre de transport DAW, en-têtes de navigation, pied de page. |
| **Surface Carte / Module** | `--bg-card` | `#171D2B` | Cartes d'outils, en-têtes de pistes du mixeur, modales, panneaux de réglages. |
| **Surface Survol / Active** | `--bg-card-hover` | `#1E2638` | Survol de carte, piste sélectionnée dans le DAW, menus déroulants actifs. |
| **Accent Primaire (Violet)** | `--accent-violet` | `#8B5CF6` | Boutons CTA principaux, focus clavier, progression active, marque STEMORA. |
| **Accent Secondaire (Cyan)** | `--accent-cyan` | `#22D3EE` | Tête de lecture (*Playhead*), indicateurs temps réel, curseurs de précision DSP. |
| **Accent Tertiaire (Lavande)** | `--accent-soft` | `#A78BFA` | Liens au survol, badges secondaires, surbrillances douces et icônes actives. |
| **Texte Primaire** | `--text-primary` | `#F8FAFC` | Titres, noms de pistes, valeurs numériques actives, labels principaux. |
| **Texte Secondaire / Muet** | `--text-muted` | `#94A3B8` | Descriptions, graduations temporelles, métadonnées secondaires, placeholders. |
| **Succès / Signal Sain** | `--status-success` | `#22C55E` | Traitement terminé, niveau audio nominal (`-24` à `-6 dBFS`), validation OK. |
| **Alerte / Crête Proche** | `--status-warning` | `#F59E0B` | Expiration proche (`< 3h`), niveau audio chaud (`-6` à `-0.5 dBFS`), mode solo actif. |
| **Erreur / Clipping** | `--status-error` | `#EF4444` | Échec validation/serveur, écrêtage audio (`>= 0 dBFS`), bouton Mute engagé / Suppression. |
| **Bordure Subtile Standard** | `--border-subtle` | `rgba(255, 255, 255, 0.08)` | Séparateurs de pistes DAW, contours de cartes, grilles de panneaux. |
| **Bordure Interactive Hover** | `--border-hover` | `rgba(255, 255, 255, 0.16)` | Survol des cartes, champs de formulaire, boutons secondaires. |
| **Verre Dépoli (Transport)** | `--surface-glass` | `rgba(17, 21, 34, 0.84)` | Barre de transport collante avec `backdrop-filter: blur(14px)`. |

### 2.3 Codage Couleur Sémantique des Stems (8 Couches Audio)
Chaque catégorie de stem possède une identité chromatique invariable à travers toute l'application (Landing Page, Uploader, DAW `/studio/[id]`, Dashboard et Outils) afin de créer une mémoire visuelle instantanée chez l'utilisateur :

| Stem (Anglais / Français) | Token CSS | Couleur Vive (Crête Waveform & Point) | Fond Teinté Piste (`12%` alpha) | Bordure Active (`35%` alpha) | Icône Associée (Lucide) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Vocals** *(Voix Lead)* | `--stem-vocals` | `#8B5CF6` | `rgba(139, 92, 246, 0.12)` | `rgba(139, 92, 246, 0.35)` | `Mic2` |
| **Backing / Choir** *(Chœurs)* | `--stem-backing` | `#EC4899` | `rgba(236, 72, 153, 0.12)` | `rgba(236, 72, 153, 0.35)` | `Users` / `AudioLines` |
| **Piano / Keys** *(Claviers)* | `--stem-piano` | `#22D3EE` | `rgba(34, 211, 238, 0.12)` | `rgba(34, 211, 238, 0.35)` | `Piano` |
| **Bass** *(Basse)* | `--stem-bass` | `#F59E0B` | `rgba(245, 158, 11, 0.12)` | `rgba(245, 158, 11, 0.35)` | `Waves` |
| **Drums** *(Batterie)* | `--stem-drums` | `#10B981` | `rgba(16, 185, 129, 0.12)` | `rgba(16, 185, 129, 0.35)` | `Drum` |
| **Guitar** *(Guitare)* | `--stem-guitar` | `#F97316` | `rgba(249, 115, 22, 0.12)` | `rgba(249, 115, 22, 0.35)` | `Guitar` |
| **Other** *(Autres / Synthés)* | `--stem-other` | `#6366F1` | `rgba(99, 102, 241, 0.12)` | `rgba(99, 102, 241, 0.35)` | `Sparkles` / `Sliders` |
| **Instrumental** *(Instru)* | `--stem-instrumental` | `#14B8A6` | `rgba(20, 184, 166, 0.12)` | `rgba(20, 184, 166, 0.35)` | `Music4` |

> **Règle d'état visuel d'une piste silencieuse (Muted ou exclue par Solo)** : Lorsqu'une piste est rendue muette (via son bouton `M` ou parce qu'une autre piste est en `S` Solo), sa forme d'onde Canvas passe immédiatement à `22%` d'opacité dans une teinte désaturée `#475569`, offrant un retour visuel évident sur ce qui est réellement entendu dans le bus maître.

### 2.4 Typographie & Échelle Modulaire
- **Police UI Principale (`--font-sans`)** : **`Inter`** (`400 Regular`, `500 Medium`, `600 SemiBold`, `700 Bold`), optimisée pour la lisibilité sur écran sombre (`-webkit-font-smoothing: antialiased`).
- **Police Technique & Temporelle (`--font-mono`)** : **`JetBrains Mono`** (`400`, `500`, `600`) avec `font-variant-numeric: tabular-nums` **obligatoire** sur tous les éléments dynamiques pour empêcher tout tremblement horizontal des chiffres pendant la lecture :
  - Timecode principal : `01:42.385 / 03:58.120`
  - Valeurs de gain & crête : `-3.2 dB`, `-14.0 LUFS`, `0.0 dB`
  - Paramètres musicaux : `124.0 BPM`, `F#m (11A)`, `48.0 kHz / 24-bit`, `+2 st`

| Niveau Typographique | Taille / Interligne | Poids / Police | Tracking | Application |
| :--- | :--- | :--- | :--- | :--- |
| **Display Hero** | `clamp(2.25rem, 4.5vw, 3.75rem)` / `1.1` | `700` Inter | `-0.03em` | Titre principal de la Landing Page `/`. |
| **H1 Page Title** | `1.875rem` (30px) / `1.2` | `700` Inter | `-0.02em` | En-têtes `/studio`, `/tools`, `/pricing`, `/dashboard`. |
| **H2 Section Title** | `1.375rem` (22px) / `1.3` | `600` Inter | `-0.015em` | Sections de pages, titres de modales d'export. |
| **H3 Card / Track Title** | `1.0rem` (16px) / `1.4` | `600` Inter | `-0.01em` | Nom d'outil audio, titre de piste dans le mixeur. |
| **Body Default** | `0.9375rem` (15px) / `1.6` | `400` Inter | `0` | Texte courant, descriptions, documentation `/docs`. |
| **UI Label / Control** | `0.8125rem` (13px) / `1.4` | `500` Inter | `0.01em` | Boutons, onglets, contrôles DAW, badges de statut. |
| **Readout Technique** | `0.8125rem` (13px) / `1.2` | `500` JetBrains Mono | `0` | Faders dB, fréquences Hz, compteurs de rétention. |
| **Master Timecode** | `1.25rem` (20px) / `1.0` | `600` JetBrains Mono | `0.02em` | Horloge centrale de la barre de transport DAW. |

### 2.5 Rayons, Bordures, Ombres & Animations
- **Rayons de courbure (`border-radius`)** :
  - Cartes & Conteneurs principaux : `12px` (`rounded-xl`)
  - Contrôles internes, champs & boutons : `8px` (`rounded-lg`)
  - Boutons DAW techniques (`M`, `S`, zoom) : `6px` (`rounded-md`)
  - Badges & pilules de statut : `9999px` (`rounded-full`)
- **Bordures & Lueurs Studio** :
  - Carte standard : `border: 1px solid rgba(255, 255, 255, 0.08); background: #171D2B;`
  - Lueur d'accent subtile sur bouton primaire : `box-shadow: 0 0 24px rgba(139, 92, 246, 0.28);`
  - Focus clavier haute visibilité : `outline: 2px solid #22D3EE; outline-offset: 2px;`
- **Courbes de transition** : `150ms cubic-bezier(0.16, 1, 0.3, 1)` pour les contrôles interactifs. Les VU-mètres et la tête de lecture Canvas tournent directement dans la boucle `requestAnimationFrame` à `60–120 fps` **sans** transition CSS parasite.

---

## 3. Bibliothèque de Composants DAW & Responsive Design

### 3.1 Spécification des Contrôles de Grade DAW
1. **Boutons `M` (Mute) & `S` (Solo)** :
   - Dimensions fixes `28px × 28px` sur Desktop (`40px × 40px` zone tactile sur Mobile), police `JetBrains Mono` `700` `12px`.
   - **État Repos** : fond `#111522`, texte `#94A3B8`, bordure `rgba(255,255,255,0.08)`.
   - **État Mute Actif (`M`)** : fond `#EF4444`, texte `#F8FAFC`, lueur `0 0 10px rgba(239,68,68,0.35)`.
   - **État Solo Actif (`S`)** : fond `#F59E0B`, texte `#090B12`, lueur `0 0 10px rgba(245,158,11,0.45)`.
   - **Comportement Pro** : Un clic simple sur `S` active/désactive le solo sur cette piste (plusieurs pistes peuvent être mises en Solo simultanément pour écouter par ex. *Basse + Batterie* ensemble ; `Alt/Option + Clic` sur `S` active le **Solo Exclusif**, désactivant les autres solos d'un seul geste).
2. **Fader de Volume Logarithmique (`dB`)** :
   - Plage : `-∞ dB` (gain linéaire `0.0`) jusqu'à `+6.0 dB` (gain linéaire `~1.995`), avec position nominale crantée à **`0.0 dB`** (gain `1.0` situé à `78%` de la course du curseur pour offrir une résolution fine autour de l'unité).
   - **Double-clic** (ou `Alt + Clic`) sur n'importe quel fader de volume ou bouton de panoramique le réinitialise instantanément à sa valeur neutre (`0.0 dB` ou `C` Centre).
3. **Contrôle de Panoramique Stéréo (`Pan L/R`)** :
   - Potentiomètre rotatif compact ou mini-curseur bipolaire gradué de `L100` (`-1.0`) à `R100` (`+1.0`) avec repère central `C` (`0.0`).
4. **VU-Mètre Temps Réel par Piste & Bus Maître** :
   - Barre horizontale fine (`4px` de haut sous le fader de piste) et double barre stéréo `L/R` sur le Bus Maître, alimentées par `AnalyserNode.getFloatTimeDomainData()`.
   - Dégradé segmenté : Vert `#22C55E` (`-60` à `-12 dBFS`) → Cyan `#22D3EE` (`-12` à `-3 dBFS`) → Ambre `#F59E0B` (`-3` à `-0.1 dBFS`) → Témoin de Clip Rouge `#EF4444` (`>= 0.0 dBFS`, mémorisé 2 secondes ou réinitialisable au clic).
5. **Bascule de Comparaison A/B (`Original` vs `Stem Mix`)** :
   - Commutateur segmenté dans la barre de transport permettant de basculer **sans aucune interruption ni décalage temporel** entre le mixage original importé et la somme active des stems séparés, afin d'évaluer instantanément la qualité de l'isolation ou de son mix personnalisé.

### 3.2 Stratégie Responsive Multi-Écrans (3 Modes d'Adaptation)

| Breakpoint | Mode d'Affichage | Architecture de l'Espace de Travail `/studio/[id]` |
| :--- | :--- | :--- |
| **Desktop Studio** (`>= 1024px`) | **Full DAW Multitrack** | Barre supérieure fixe (`56px`) + Règle temporelle graduée (`28px`) + Grille synchronisée à 2 colonnes : **Colonne Gauche fixe (`272px`)** contenant les tranches de console (*Track Headers* : couleur, icône, nom, `M`, `S`, Pan, Fader dB, VU-mètre, bouton download rapide) et **Colonne Droite fluide** contenant les pistes Canvas HiDPI empilées verticalement avec Playhead continue sur toute la hauteur + Barre de Transport inférieure/supérieure complète (Play/Pause, Stop, Loop A-B, Timecode `MM:SS.mmm`, Zoom `- / +`, Switch A/B Original, Master Volume + Master VU, Bouton Export). |
| **Tablette** (`768px – 1023px`) | **Collapsible Mixer** | Tranches de console compactes (`190px`, Pan et téléchargement regroupés dans un menu rapide `⋯` ou panneau tiroir pliable) laissant `75%+` de la largeur aux formes d'ondes tactiles. Pinch-to-zoom horizontal supporté sur la timeline. |
| **Mobile** (`< 768px`) | **Streamlined Stem Rack** | Les timelines individuelles côte-à-côte deviennent illisibles sur 375px : STEMORA bascule automatiquement en **Rack de Stems Ergonomique**. En haut (collant sous le header) : **1 Timeline Globale Combinée interactive (`72px` de haut)** permettant de visualiser la structure du morceau et de naviguer au doigt (*scrub*). Au centre : **Cartes de Stems empilées** avec cibles tactiles `>= 44×44px` (`M`, `S`, Fader de volume large anti-scroll accidentel + mini-indicateur d'activité audio temps réel). En bas (`position: fixed; bottom: 0; padding-bottom: env(safe-area-inset-bottom)`) : **Barre de Transport Mobile** (Play/Pause 48px, Timecode, Switch A/B, Bouton Export). |

---

## 4. Moteur Audio Multipiste Synchronisé — Spécification UX & Technique

### 4.1 Pourquoi plusieurs balises `<audio>` dérivent en phase (Interdit dans STEMORA)
Utiliser 4 à 7 éléments HTML5 `<audio src="...">` pilotés par une boucle `.forEach(el => el.play())` provoque systématiquement une **dérive de phase catastrophique** :
1. **Démarrage séquentiel non atomique** : chaque appel `HTMLMediaElement.play()` résout une promesse asynchrone sur le thread média du navigateur avec un jitter de `5 ms` à `45 ms` entre la première et la dernière piste.
2. **Décodage et buffering indépendants** : chaque élément `<audio>` gère son propre tampon réseau/disque ; la moindre micro-latence décale une piste par rapport aux autres.
3. **Imprécision de `audio.currentTime`** : la propriété DOM `currentTime` n'est rafraîchie qu'à basse fréquence et toute tentative de resynchronisation (`if (Math.abs(a.currentTime - b.currentTime) > 0.02) b.currentTime = a.currentTime`) génère des **clics audibles, saccades et effets de filtre en peigne (*comb filtering*)** sur les fréquences partagées entre stems.

### 4.2 Architecture STEMORA à Horloge Matérielle Unique (`AudioContext`)
STEMORA élimine 100 % de la dérive de phase en décodant tous les stems dans un **unique `AudioContext` partagé** cadencé par l'horloge matérielle de la carte son :

```mermaid
flowchart LR
    subgraph Clock["Horloge Maîtresse Unique : AudioContext.currentTime (Sample-Accurate)"]
        S1["AudioBufferSourceNode (Vocals)"] --> G1["GainNode (Mute/Solo/Vol)"] --> P1["StereoPannerNode"] --> A1["AnalyserNode (VU)"]
        S2["AudioBufferSourceNode (Drums)"] --> G2["GainNode (Mute/Solo/Vol)"] --> P2["StereoPannerNode"] --> A2["AnalyserNode (VU)"]
        S3["AudioBufferSourceNode (Bass)"] --> G3["GainNode (Mute/Solo/Vol)"] --> P3["StereoPannerNode"] --> A3["AnalyserNode (VU)"]
        S4["AudioBufferSourceNode (Piano/Guitar/Other)"] --> G4["GainNode (Mute/Solo/Vol)"] --> P4["StereoPannerNode"] --> A4["AnalyserNode (VU)"]
        SO["AudioBufferSourceNode (Original Mix - A/B)"] --> GO["GainNode (A/B Crossfade 8ms)"]
    end

    A1 --> MG["Master Stem Bus GainNode"]
    A2 --> MG
    A3 --> MG
    A4 --> MG

    MG --> MB["Master Output GainNode"]
    GO --> MB
    MB --> MA["Master AnalyserNode (L/R Peak)"]
    MA --> DEST["audioCtx.destination (Sortie Matérielle)"]
```

#### Règles Techniques d'Implémentation du Transport Web Audio :
1. **Décodage Initial Parallèle avec Barre de Chargement Réelle** :
   - À l'ouverture de `/studio/[id]`, les fichiers audio des stems sont récupérés avec suivi `ReadableStream` des octets téléchargés, puis décodés via `audioCtx.decodeAudioData(arrayBuffer)` en `AudioBuffer` conservés en mémoire tant que l'onglet du studio est ouvert (et explicitement libérés au démontage du composant).
   - Tous les buffers partagent exactement la même fréquence d'échantillonnage (`audioCtx.sampleRate`) et le même nombre d'échantillons alignés dès la frame `0`.
2. **Démarrage Atomique à l'Échantillon Près (`0.00 ms` Drift)** :
   - Les nœuds `AudioBufferSourceNode` étant à usage unique selon la spécification Web Audio, une méthode `startTransportAt(offsetSeconds)` instancie un nouveau `AudioBufferSourceNode` léger pour chaque piste, le connecte au `GainNode` persistant de sa piste, puis planifie le démarrage de **toutes les pistes à la même date matérielle exacte** :
     ```ts
     const scheduleTime = audioCtx.currentTime + 0.015; // 15ms de marge d'ordonnancement atomique
     for (const track of tracks) {
       const source = audioCtx.createBufferSource();
       source.buffer = track.audioBuffer;
       source.connect(track.gainNode);
       source.start(scheduleTime, offsetSeconds);
       track.activeSource = source;
     }
     transportState.anchorContextTime = scheduleTime;
     transportState.anchorTrackOffset = offsetSeconds;
     ```
   - **Calcul de la position exacte de la tête de lecture (`currentPosition`)** :
     `currentPosition = anchorTrackOffset + Math.max(0, audioCtx.currentTime - anchorContextTime)`
     Si la boucle A-B (`loopEnabled`) est active et `currentPosition >= loopEnd`, le moteur replanifie proprement la lecture à `loopStart` à l'échantillon exact de fin de boucle.
3. **Mute / Solo / Volume / Switch A-B Instantanés & Sans Clic (*De-zippering*)** :
   - On ne coupe **jamais** ni ne recrée un `AudioBufferSourceNode` lorsqu'un utilisateur clique sur `Mute`, `Solo` ou bouge un fader ! Tous les stems continuent d'avancer en phase parfaite ; seul le gain de leur `GainNode` respectif est mis à jour avec une rampe exponentielle ultra-courte (`8 ms`) qui élimine tout bruit de commutation (*pop/click*) :
     ```ts
     const anySoloActive = tracks.some(t => t.isSolo);
     for (const track of tracks) {
       const audible = anySoloActive ? track.isSolo : !track.isMuted;
       const targetGain = audible ? dbToLinear(track.volumeDb) : 0.0;
       track.gainNode.gain.setTargetAtTime(targetGain, audioCtx.currentTime, 0.008);
     }
     ```
4. **Gestion de la Politique Autoplay Navigateur** :
   - Sur la première action utilisateur (`Play` ou `Espace`), vérifier systématiquement `if (audioCtx.state === 'suspended') await audioCtx.resume();` avant de planifier `scheduleTime`.

### 4.3 Pipeline de Formes d'Ondes `peaks.json` & Rendu Canvas HiDPI

#### Pré-calcul de `peaks.json`
- Lors de la finalisation d'une séparation sur le serveur, un fichier compact **`peaks.json`** est généré pour l'ensemble des stems (résolution cible : `150` paires `[min, max]` normalisées dans `[-1.0, 1.0]` ou quantifiées `int8 [-128, 127]` par seconde d'audio — soit à peine ~72 Ko pour un morceau de 4 minutes à 4 stems !).
- L'interface `/studio/[id]` affiche ainsi **immédiatement** toutes les formes d'ondes dès la première seconde avant même la fin du téléchargement des gros buffers WAV/FLAC, avec un fallback de calcul client dans un `Web Worker` si l'utilisateur charge un fichier local dans `/tools`.

#### Architecture de Rendu Canvas à Double Couche (60–120 FPS Garantis)
1. **Couche 1 — Canvas Statique HiDPI par Piste (`WaveformLayer`)** :
   - Dimensionné à `canvas.width = cssWidth * window.devicePixelRatio` et `canvas.height = cssHeight * window.devicePixelRatio`, puis mis à l'échelle via `ctx.scale(dpr, dpr)`.
   - Ne se redessine **que** lors d'un changement de niveau de zoom horizontal, d'un redimensionnement de fenêtre (`ResizeObserver`), ou d'un changement d'état `Mute/Solo` de la piste.
   - Dessine des barres verticales symétriques haute définition (`barWidth: 2px`, `gap: 1px`, caps arrondis) centrées sur une ligne de zéro subtile (`rgba(255,255,255,0.06)`), avec la couleur sémantique exacte du stem.
2. **Couche 2 — Overlay Dynamique Unique (`Playhead & Loop Overlay`)** :
   - Un seul élément/canvas superposé couvrant la hauteur de toutes les pistes (`pointer-events` gérés sur le conteneur timeline).
   - Rafraîchi à chaque frame par `requestAnimationFrame` uniquement lorsque `isPlaying === true` ou lors d'un scrub souris/tactile :
     - Ligne verticale `1.5px` Cyan `#22D3EE` avec lueur douce `0 0 8px rgba(34, 211, 238, 0.7)` et tête triangulaire en haut sur la règle temporelle.
     - Zone de progression déjà lue légèrement teintée (`rgba(34, 211, 238, 0.04)`).
     - Surbrillance de boucle A-B (`rgba(139, 92, 246, 0.14)` avec poignées `A` et `B` déplaçables).
3. **Interactions Utilisateur sur la Timeline** :
   - **Click-to-Seek** : un clic n'importe où sur la règle temporelle ou sur n'importe quelle forme d'onde déplace instantanément la Playhead à `t = (clickX + scrollLeft) / pixelsPerSecond` et relance les `AudioBufferSourceNode` en phase à cette position exacte (`< 16 ms`).
   - **Drag-to-Scrub** : maintenir le clic en glissant déplace le curseur avec aperçu temporel flottant (`01:28.450`) et engage le seek précis au relâchement (ou par paliers fluides débouncés de `60 ms`).
   - **Zoom Horizontal Centré (`1x` à `16x`)** : boutons `-` / `+`, slider de zoom, ou `Ctrl/Cmd + Molette` en conservant le point temporel sous le curseur immobile à l'écran + défilement automatique (*Auto-Scroll Follow Playhead*, désactivable si l'utilisateur scrolle manuellement).

---

## 5. Blueprint UX Page par Page (Les 12 Routes Requises)

### Vue d'Ensemble de la Navigation Globale
- **Header Principal (`64px` sur les pages publiques/app, `56px` compact dans `/studio/[id]`)** :
  - Gauche : Logo **STEMORA** (icône d'ondes spectrales décomposées Violet/Cyan + logotype `Inter Bold` suivi d'un badge discret `STUDIO`).
  - Centre : Liens principaux — `Studio` (`/studio`), `Outils Audio` (`/tools`), `Tarifs` (`/pricing`), `Documentation` (`/docs`).
  - Droite :
    - *Si non connecté / Invité* : Badge `Mode Invité` (si session active avec compteur de projets) + `Connexion` (`/login`) + Bouton Primaire `Ouvrir le Studio` (`/studio`).
    - *Si connecté* : `Mes Projets` (`/dashboard`), menu avatar (`Paramètres` `/settings`, `Déconnexion`).

---

### 5.1 Route 1 : `/` — Landing Page ("Premium Audio Technology Studio")

1. **Section 1 — Hero Immersif & Décomposition Interactive de Stems** :
   - **Accroche H1** : *« Séparez chaque instrument avec une précision de studio. »*
   - **Sous-titre** : *« Isolez voix, batterie, basse, piano, guitare et chœurs grâce à l'IA haute fidélité. Mixez en temps réel avec 0.00 ms de dérive de phase et exportez en WAV, FLAC ou MP3. »*
   - **CTA Principal** : `Lancer le Studio Gratuitement` (`-> /studio`, aucun compte requis) + **CTA Secondaire** : `Explorer les 9 Outils Audio` (`-> /tools`).
   - **Visuel Central Interactif (*Live Stem Layer Decomposer*)** : Composant visuel et sonore interactif présentant une piste de démonstration pré-séparée (courte boucle musicale libre de droits intégrée `12–15s`) éclatée en couches superposées lumineuses (`Vocals #8B5CF6`, `Drums #10B981`, `Bass #F59E0B`, `Piano #22D3EE`). L'utilisateur peut cliquer dès la page d'accueil sur `Écouter la démo` et activer/couper (`M` / `S`) chaque couche en direct avec animation Canvas des formes d'ondes.
2. **Section 2 — Comment ça marche (3 Étapes Limpides)** :
   - *01. Importez votre titre* (WAV, FLAC, MP3, M4A, OGG — validation instantanée et aperçu).
   - *02. Choisissez votre moteur IA* (Mode Rapide 4 stems pour l'efficacité ou Mode Détaillé 6–7 stems pour l'arrangement fin).
   - *03. Mixez dans le DAW & Exportez* (Mute, Solo, Volume, Pan, boucle A-B et export individuel ou ZIP Lossless + `metadata.json`).
3. **Section 3 — Possibilités Créatives & Aperçu de la Suite d'Outils** :
   - Grille de cartes `#171D2B` illustrant l'isolation vocale, la création de pistes *Minus-One* pour musiciens, la détection BPM/Tonalité, le Pitch Shifting et la normalisation LUFS, avec liens directs vers `/studio` et `/tools`.
4. **Section 4 — Conçu pour chaque profil audio (Target Personas)** :
   - Cartes dédiées : *Producteurs & Beatmakers*, *DJs & Remixeurs*, *Musiciens & Enseignants*, *Chanteurs & Créateurs*, mettant en avant le bénéfice concret pour chacun.
5. **Section 5 — Pourquoi STEMORA ? (Différenciateurs Techniques Réels)** :
   - Comparatif factuel en 4 piliers :
     1. *Moteur Web Audio Sample-Accurate (`0.00 ms` drift)* contre les lecteurs web désynchronisés classiques.
     2. *Export Studio Lossless (`WAV 24-bit`, `FLAC`) + `metadata.json`* prêt à glisser dans un DAW.
     3. *9 Outils DSP intégrés 100 % fonctionnels* (zéro outil factice).
     4. *Confidentialité & Purge Automatique* (vos œuvres ne servent jamais à entraîner des modèles externes).
6. **Section 6 — FAQ Accordéon Accessible** :
   - Réponses claires sur les formats supportés, la différence entre Mode Rapide et Mode Détaillé, le fonctionnement sans compte (Mode Invité), la durée de conservation des fichiers et le respect du droit d'auteur.
7. **Section 7 — Footer Studio Complet** :
   - Colonnes : Produit (`/studio`, `/tools`, `/pricing`), Ressources (`/docs`, Raccourcis DAW, Formats supportés), Compte (`/login`, `/register`, `/dashboard`, `/settings`), Légal (`/privacy`, `/terms`), mention de propriété intellectuelle et statut opérationnel du moteur audio.

---

### 5.2 Route 2 : `/studio` — Uploader, Configuration IA & Progression Temps Réel

L'écran `/studio` suit un flux fluide en 3 états sans rechargement brutal : **Sélection & Validation** → **Configuration du Modèle** → **Traitement Temps Réel Serveur**.

1. **Zone Drag-and-Drop Haute Précision & Validation Double (Client + Serveur)** :
   - Zone pointillée interactive (`border: 1.5px dashed rgba(139, 92, 246, 0.45)`, halo violet au survol d'un fichier).
   - **Validation Client Immédiate** avant upload :
     - Formats acceptés : `.wav`, `.flac`, `.mp3`, `.m4a`, `.aac`, `.ogg` (vérification MIME + extension + lecture de la durée exacte via Web Audio / métadonnées).
     - Vérification dynamique par rapport aux limites du plan actif (taille Mo max et durée minutes max issues de la config centrale). Message d'erreur explicite en `#EF4444` si un fichier est corrompu, sans piste audio, ou dépasse le quota du palier actuel.
   - **Validation Serveur Stricte** à réception : inspection `ffprobe` / magic bytes (rejet des exécutables renommés, vérification des flux audio valides, durée réelle, fréquence d'échantillonnage).
2. **Lecteur de Pré-écoute & Métadonnées Source** :
   - Dès le fichier déposé : affichage d'une carte récapitulative (`Nom du fichier`, `Durée MM:SS`, `Taille Mo`, `Format / Sample Rate`) avec **mini-lecteur waveform de pré-écoute** permettant de vérifier qu'on a bien sélectionné la bonne version du morceau, et un bouton `Changer de fichier`.
3. **Sélecteur de Mode de Séparation (Cartes Comparatives avec Badges Transparents)** :
   - **Mode 1 — Séparation Rapide (*Fast Separation*)** :
     - *Badges transparents* : `Modèle : htdemucs (4 Stems Natifs)` • `Vitesse : Rapide` • `Idéal pour : Acapella, Karaoké, DJ, Pratique rapide`.
     - *Sous-option rapide* : **4 Stems standards** (`Vocals`, `Drums`, `Bass`, `Other`) ou **2 Stems** (`Vocals` + `Instrumental` sommé sans perte).
   - **Mode 2 — Séparation Détaillée (*Detailed Separation*)** :
     - *Badges transparents* : `Modèle : htdemucs_6s (6 Stems Natifs)` (+ badge conditionnel `+ Séparation Lead / Backing Vocals` uniquement si le module vocal secondaire est activé sur le backend, sinon affiché honnêtement comme `6 Stems : Vocals, Drums, Bass, Guitar, Piano, Other`).
     - *Note UX d'honnêteté acoustique* : Infobulle claire expliquant que la séparation Piano/Guitare extrait les timbres harmoniques dédiés présents dans le mixage sans inventer d'instrument absent.
4. **Panneau "Paramètres Avancés" (Replié par défaut — Accordéon propre)** :
   - *Qualité d'inférence (Shifts / Overlap)* : `Standard (Équilibré)` vs `Haute Précision (Plus lent, réduction des artefacts de phase)` (selon plan).
   - *Format de préparation interne / Export par défaut* : `WAV (Lossless)`, `FLAC (Lossless compressé)`, `MP3 (320 kbps)`.
   - *Analyse musicale automatique* : case cochée par défaut `Détecter automatiquement le BPM et la Tonalité musicale`.
5. **Attestation Droits d'Auteur & Lancement** :
   - Case / mention explicite liée à `/terms` : *« Je confirme détenir les droits ou autorisations nécessaires pour traiter ce fichier audio à des fins personnelles, éducatives ou de production autorisée. »*
   - Bouton CTA large `#8B5CF6` : **`Lancer la Séparation Studio`**.
6. **Vue de Progression Temps Réel Serveur (SSE / WebSocket ou Polling Haute Fréquence)** :
   - Remplace le formulaire pendant l'exécution avec **les vraies étapes renvoyées par le worker backend** :
     1. `Téléversement sécurisé` (`0–100%` octets envoyés réels via `XMLHttpRequest` / `fetch` progress).
     2. `Validation & Analyse acoustique` (`ffprobe`, détection BPM/Tonalité).
     3. `Normalisation & Préparation du tenseur audio`.
     4. `Séparation IA en cours (Modèle actif — progression réelle segment par segment %)`.
     5. `Encodage des stems & Génération des formes d'ondes (peaks.json)`.
   - Affichage du temps écoulé en `JetBrains Mono`, bouton `Annuler la tâche` fonctionnel (qui interrompt réellement le job en file/worker), et redirection fluide automatique vers `/studio/[id]` dès l'état `completed`.

---

### 5.3 Route 3 : `/studio/[id]` — Espace de Travail DAW Multipiste & Export Pro

C'est le cœur battant de STEMORA. L'écran occupe `100dvh` sans scroll parasite de page globale (seule la zone des pistes défile si nécessaire).

```
+--------------------------------------------------------------------------------------------------+
| [<- Projets]  Midnight_Session.wav   [122.0 BPM] [Cm / 5A] [48kHz] [Mode Détaillé 6s]  [Exp: 23h]|
+--------------------------------------------------------------------------------------------------+
| [|<] [ > PLAY ] [ LOOP A-B ]  01:14.280 / 03:42.900   [Mix Stems | Original]  Zoom[- ===o== +]   |
|                                                       Master [======o==] 0.0dB [||||||..] [EXPORT]|
+----------------------------+---------------------------------------------------------------------+
| PISTES (272px)             | RÈGLE TEMPORELLE : 0:00    0:15    0:30    0:45    1:00   ▼Playhead |
+----------------------------+---------------------------------------------------------------------+
| ● Vocals        [M][S] [↓] |  ..|l||l|..||l|||l|...||l||l|...   (Violet #8B5CF6)       |         |
| Pan[C] [======o=] 0.0dB    |  ''|'|'|'''||'|||'|'''||'|'|''''                          |         |
+----------------------------+---------------------------------------------------------------------+
| ● Drums         [M][S] [↓] |  |..|..|..|..|..|..|..|..|..|..|   (Émeraude #10B981)     |         |
| Pan[C] [======o=] 0.0dB    |  |''|''|''|''|''|''|''|''|''|''|                          |         |
+----------------------------+---------------------------------------------------------------------+
| ● Bass          [M][S] [↓] |  .||||||..||||||..||||||..||||||   (Ambre #F59E0B)        |         |
| Pan[C] [====o===] -2.4dB   |  '||||||''||||||''||||||''||||||                          |         |
+----------------------------+---------------------------------------------------------------------+
| ● Piano         [M][S] [↓] |  ....|ll|.....|lll|....|ll|.....   (Cyan #22D3EE)         |         |
| Pan[L15][=====o=] -1.0dB   |  ''''|''|'''''|'''|''''|''|'''''                          |         |
+----------------------------+---------------------------------------------------------------------+
| ● Guitar        [M][S] [↓] |  .......||l||.......||l||.......   (Orange #F97316)       |         |
| Pan[R15][=====o=] -1.0dB   |  '''''''||'||'''''''||'||'''''''                          |         |
+----------------------------+---------------------------------------------------------------------+
| ● Other         [M][S] [↓] |  ..|.|.|.|.|.|.|.|.|.|.|.|.|.|..   (Indigo #6366F1)       |         |
| Pan[C] [======o=] 0.0dB    |  ''|'|'|'|'|'|'|'|'|'|'|'|'|'|''                          |         |
+----------------------------+---------------------------------------------------------------------+
```

#### Fonctionnalités Détaillées de `/studio/[id]` :
1. **Barre d'Informations Supérieure** :
   - Bouton retour vers `/dashboard` (ou `/studio` en mode invité), nom éditable du projet, badges techniques en `JetBrains Mono` (`BPM`, `Tonalité musicale + code Camelot`, `Fréquence d'échantillonnage`, `Modèle IA utilisé`), et badge de rétention (`Expire dans 23h 14m`).
2. **Barre de Transport Maîtresse** :
   - Bouton `Retour au début (00:00.000)`, Bouton `Play / Pause` circulaire `#8B5CF6`, Activation `Loop A-B` (avec bouton `Effacer boucle`).
   - Afficheur temporel haute précision `Courant / Total` (`MM:SS.mmm`).
   - **Bannière d'état `SOLO ACTIF` + bouton `Reset Mix`** : apparaît dès qu'au moins une piste a un `Solo`, un `Mute` ou un volume modifié, permettant de remettre toute la console à plat (`0.0 dB`, aucun Mute/Solo) en un clic.
   - **Commutateur A/B Instantané (`Stem Mix` ↔ `Original`)** : bascule sans latence entre les stems et la source originale.
   - Contrôle de Zoom Horizontal (`1x` à `16x`) + Fader **Master Volume** avec double VU-mètre stéréo `L/R` et témoin de crête.
3. **Tranches de Pistes (*Track Headers*) & Formes d'Ondes Canvas** :
   - Indicateur de couleur sémantique du stem + icône + nom clair (`Vocals`, `Backing / Choir` si présent, `Drums`, `Bass`, `Piano`, `Guitar`, `Other`, ou `Instrumental`).
   - Boutons `M` (Mute), `S` (Solo), bouton de téléchargement direct en 1 clic de cette piste individuelle (`↓`), contrôle `Pan` (`L100..C..R100`), fader de volume en `dB` avec lecture numérique en direct et VU-mètre individuel.
4. **Modale / Tiroir d'Export Professionnel (`Exporter`)** :
   - **3 Modes de Contenu exportables** :
     1. **Pack Complet Multipiste (`.zip`)** : tous les stems individuels + fichier `metadata.json` (option pour inclure également le *Custom Mixdown* dans l'archive).
     2. **Stems Individuels au Choix** : cases à cocher pour télécharger un stem précis ou un sous-ensemble.
     3. **Mix Personnalisé (*Custom Mixdown Stereo*)** : génère un fichier stéréo unique reflétant exactement les réglages actuels de l'utilisateur dans le studio (volumes `dB`, panoramiques `L/R`, pistes mutées/solo — idéal pour exporter instantanément un *Karaoké sur mesure* ou un *Minus-One Guitare*).
   - **3 Formats Audio Disponibles** :
     - **`WAV`** (*Uncompressed PCM Lossless* — `16-bit` ou `24-bit`, `44.1 kHz` ou `48 kHz`)
     - **`FLAC`** (*Lossless Compressé* — qualité studio identique au WAV pour ~50 % du poids)
     - **`MP3`** (*CBR `320 kbps` ou `192 kbps`* — léger et universel)
   - **Spécification du fichier `metadata.json` inclus dans chaque export ZIP** :
     ```json
     {
       "schema_version": "1.0",
       "generator": "STEMORA Audio Studio",
       "project_id": "stm_9f8a7b6c",
       "created_at": "2026-12-30T18:45:00Z",
       "source_file": {
         "original_name": "Midnight_Session.wav",
         "duration_seconds": 222.9,
         "sample_rate_hz": 48000,
         "channels": 2
       },
       "musical_analysis": {
         "bpm": 122.0,
         "key_standard": "C minor",
         "key_camelot": "5A"
       },
       "separation": {
         "mode": "detailed",
         "model_engine": "htdemucs_6s",
         "export_format": "wav",
         "bit_depth": 24
       },
       "stems": [
         { "id": "vocals", "filename": "01_vocals.wav", "color": "#8B5CF6", "peak_dbfs": -1.4, "sha256": "..." },
         { "id": "drums", "filename": "02_drums.wav", "color": "#10B981", "peak_dbfs": -0.8, "sha256": "..." },
         { "id": "bass", "filename": "03_bass.wav", "color": "#F59E0B", "peak_dbfs": -2.1, "sha256": "..." },
         { "id": "piano", "filename": "04_piano.wav", "color": "#22D3EE", "peak_dbfs": -4.6, "sha256": "..." },
         { "id": "guitar", "filename": "05_guitar.wav", "color": "#F97316", "peak_dbfs": -3.9, "sha256": "..." },
         { "id": "other", "filename": "06_other.wav", "color": "#6366F1", "peak_dbfs": -3.2, "sha256": "..." }
       ]
     }
     ```

---

### 5.4 Route 4 : `/tools` — Les 9 Outils Audio Fonctionnels (Zéro "Coming Soon")

`/tools` se compose d'une barre d'onglets / grille de sélection rapide en haut permettant d'ouvrir directement chacun des **9 outils DSP 100 % fonctionnels** dans un espace de travail unifié (ou via ancre/sous-état `/tools?tool=pitch-shifter`) partageant le même design system `#171D2B`, un uploader dédié avec aperçu waveform, une écoute comparative **Avant / Après** et un export réel.

| # | Nom de l'Outil | Entrées & Contrôles UI | Moteur DSP Réel (Zéro Fake) | Sortie Livrée |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Vocal Remover & Karaoke Maker** | Upload audio • Curseur de balance directe `Voix (0–100%)` / `Instrumental (0–100%)` • Boutons rapides `100% Instrumental (Karaoké)` et `100% Acapella`. | Pipeline de séparation rapide 2-stems (`Vocals` + `Instrumental`) côté serveur + mixeur Web Audio instantané. | Téléchargement `Instrumental`, `Vocals` ou `Mix Balance` en WAV/FLAC/MP3. |
| **2** | **BPM & Key Detector** | Upload audio (analyse multiple supportée jusqu'à 5 fichiers) • Affichage grand format `BPM` + `Tonalité Standard (ex. Am)` + `Code Camelot (ex. 8A)` + Métronome de vérification synchronisé commutable. | Analyse spectrale/onset réelle (`librosa` / DSP backend ou worker d'autocorrélation + profils harmoniques Krumhansl-Schmuckler). | Rapport copiables en 1 clic + export `.json` / `.csv` ou renommage auto `Track_[124BPM_8A].wav`. |
| **3** | **Pitch Shifter** | Curseur par demi-tons (`-12` à `+12 st` avec boutons `-1 / +1`) + Accordage fin (`-50` à `+50 cents`) • Affichage automatique de la nouvelle tonalité résultante. | Traitement phase-vocoder / RubberBand / FFmpeg `rubberband` haute qualité préservant la durée exacte sans effet "chipmunk" grossier. | Pré-écoute + fichier audio transposé exporté en WAV/FLAC/MP3. |
| **4** | **Time Stretcher & Speed Changer** | Curseur de vitesse `0.50x` à `2.00x` (ou saisie directe du **BPM cible**, ex. passer de `120` à `128 BPM`) • Mode `Préserver la tonalité (Time-Stretch)` vs `Mode Vinyle / Bande (Vitesse + Pitch liés)`. | Moteur DSP `rubberband` / WSOLA serveur + aperçu Web Audio instantané, calcul automatique de la nouvelle durée `MM:SS`. | Fichier audio étiré au tempo exact en WAV/FLAC/MP3. |
| **5** | **Audio Trimmer & Cutter** | Waveform Canvas interactive avec poignées de début `In` et de fin `Out` précises à la milliseconde • Curseurs `Fade In (0–5s)` et `Fade Out (0–5s)` avec courbe visualisée sur l'onde • Mode `Garder la sélection` ou `Couper la sélection`. | Rendu exact `OfflineAudioContext` client (instantané pour WAV) ou découpe sans perte / encodage FFmpeg (`afade`) serveur pour FLAC/MP3. | Extrait audio découpé avec fondus propres en WAV/FLAC/MP3. |
| **6** | **Audio Converter** | Sélection du format cible (`WAV`, `FLAC`, `MP3`, `OGG`, `M4A/AAC`), Fréquence d'échantillonnage (`44.1 kHz`, `48 kHz`), Bit-depth (`16-bit`, `24-bit` pour WAV/FLAC) ou Bitrate (`128`, `192`, `320 kbps`). | Transcodage FFmpeg serveur authentique avec affichage de la taille finale réelle et vérification d'intégrité. | Fichier converti téléchargeable immédiatement. |
| **7** | **Volume Normalizer & Loudness Meter** | Analyse initiale affichant **Integrated LUFS**, **True Peak (dBTP)** et **Dynamic Range (LRA)** • Sélecteur de cible : `Streaming (-14 LUFS / -1 dBTP)`, `Club / Master (-9 LUFS / -0.5 dBTP)`, `Podcast (-16 LUFS)`, ou `Peak Normalization (-0.1 dBFS)`. | Double passe FFmpeg `loudnorm` (EBU R128) réelle avec limiteur True Peak, plus affichage comparatif des mesures Avant / Après. | Fichier normalisé aux normes broadcast/streaming en WAV/FLAC/MP3. |
| **8** | **Studio EQ & Frequency Filter** | Courbe de réponse fréquentielle interactive sur Canvas (`20 Hz – 20 kHz`) • Filtre Coupe-Bas (*High-Pass* `20–500 Hz`), Bass Shelf, Mid Peak paramétrique (Fréquence, Gain `±15 dB`, Q), High Shelf, Filtre Coupe-Haut (*Low-Pass*) + Presets honnêtes (`Nettoyage Voix`, `Bass Boost`, `Filtre Téléphone/Lo-Fi`, `Air +10kHz`). | Chaîne `BiquadFilterNode` Web Audio en temps réel pour l'écoute instantanée sans latence + rendu final bit-exact via `OfflineAudioContext` / FFmpeg. | Fichier égalisé en WAV/FLAC/MP3. |
| **9** | **Quick Stem Mixer & Mashup Bounce** | Déposez de `2` à `8` fichiers audio (ex. un *Acapella* + un *Instrumental* ou d'anciens stems) • Réglage par piste de Volume `dB`, Pan `L/R`, Mute/Solo et **Offset temporel (`± ms / s`)** pour caler un mashup. | Sommation multipiste `AudioContext` temps réel + rendu rapide hors-ligne (`OfflineAudioContext` / FFmpeg `amix`) avec protection anti-clipping. | Mixdown stéréo unifié prêt à partager en WAV/FLAC/MP3. |

---

### 5.5 Route 5 : `/pricing` — Paliers Configurables & Transparence Absolue

1. **Architecture pilotée par configuration centrale (`SINGLE SOURCE OF TRUTH`)** :
   - Les 3 paliers **`FREE`**, **`PRO`** et **`STUDIO`** lisent exclusivement leurs attributs (nom, description, cycle mensuel/annuel si tarification active, taille max par fichier en Mo, durée max par piste en minutes, nombre de séparations quotidiennes/mensuelles, accès Mode Rapide vs Mode Détaillé, formats d'export WAV/FLAC/MP3, priorité de file d'attente, durée de rétention des projets en heures/jours) depuis l'objet de configuration central du projet (`config/plans` servi au front et appliqué à l'identique par les middlewares de quotas backend).
   - **Zéro montant codé en dur** dans le JSX : si un déploiement est configuré en mode accès ouvert / bêta ou avec une devise spécifique, l'interface s'adapte dynamiquement sans incohérence entre le texte affiché et la limite réellement vérifiée par l'API.
2. **Charte d'Honnêteté Commerciale** :
   - Interdiction de toute mention trompeuse telle que *« GPU illimité »*, *« Traitement instantané 0 seconde »* ou *« Suppression de 100 % des artefacts garantie sur tout fichier »*.
   - Présentation claire d'un tableau comparatif ligne par ligne des capacités techniques vérifiables.
3. **Parcours d'Action** :
   - Palier `FREE` : bouton `Commencer maintenant` (`-> /studio`).
   - Paliers `PRO` / `STUDIO` : si la passerelle de paiement (ex. Stripe) est configurée via variables d'environnement, déclenchement du flux Checkout réel ; si le déploiement tourne en environnement auto-hébergé sans facturation activée, affichage transparent de l'état du plan actif / modal de gestion de plan sans faux formulaire de carte bancaire.

---

### 5.6 Routes 6 & 7 : `/login` & `/register` — Authentification Sobre + Mode Invité

- **Mise en page centrée Studio** : carte `#171D2B` (`max-width: 440px`) sur fond `#090B12` avec halo radial discret violet/cyan en arrière-plan.
- **`/login`** :
  - Champs `Adresse e-mail` et `Mot de passe` (avec bouton afficher/masquer le mot de passe, validation claire et messages d'erreur précis sans fuite d'énumération).
  - Bouton primaire `Se connecter`.
  - Séparateur `OU` suivi d'un encadré mis en valeur : **`Continuer en Mode Invité (Accès immédiat)`** expliquant clairement : *« Testez la séparation de stems et les 9 outils sans créer de compte. Vos projets invités restent accessibles dans cette session jusqu'à leur expiration automatique. »*
- **`/register`** :
  - Champs `Nom / Pseudo Studio`, `Adresse e-mail`, `Mot de passe` (avec indicateur temps réel de robustesse en 4 segments), case d'acceptation de `/terms` et `/privacy`.
  - **Rattachement automatique des projets invités** : si l'utilisateur a déjà séparé un titre en Mode Invité avant de s'inscrire, ses projets actifs en cours de rétention sont automatiquement transférés dans son nouveau `/dashboard` sans perte de travail !

---

### 5.7 Route 8 : `/dashboard` — Historique des Projets & Compteur de Rétention

1. **Bandeau de Synthèse & Quotas** :
   - Affichage en temps réel de l'utilisation par rapport au palier actif (projets stockés, espace disque temporaire occupé, quota de séparations restant sur la période) + bouton CTA `+ Nouvelle Séparation` (`-> /studio`).
2. **Barre de Recherche & Filtres** :
   - Recherche instantanée par nom de titre, filtre par mode (`Tous`, `Séparation Rapide`, `Séparation Détaillée`) et tri (`Plus récents`, `Expiration proche`).
3. **Cartes / Lignes de Projets Audio** :
   - Pour chaque projet :
     - Titre du morceau + durée `MM:SS` + badges musicaux (`122 BPM`, `Cm / 5A`).
     - Pastilles colorées des stems disponibles (`Vocals`, `Drums`, `Bass`, `Piano`, `Guitar`, `Other`).
     - **Compte à rebours de rétention dynamique (`JetBrains Mono`)** :
       - `> 6h restantes` : badge neutre/vert `Expire dans 21h 15m`
       - `< 6h restantes` : badge ambre `#F59E0B` `Expire dans 03h 40m`
       - `Expiré` : fichiers purgés proprement du disque avec mention `Fichiers audio expirés et purgés` (possibilité de supprimer l'entrée d'historique ou de relancer un nouveau projet).
     - **Actions Directes** :
       - **`Ouvrir dans le Studio`** (`-> /studio/[id]`)
       - **`Télécharger ZIP`** (accès rapide au dernier pack ou choix du format)
       - **`Supprimer`** (modale de confirmation compacte qui supprime immédiatement les fichiers sur le stockage serveur ET l'entrée base de données).
4. **État Vide (*Empty State*) Soigné** :
   - Si aucun projet n'existe encore : illustration vectorielle d'ondes multipistes + bouton `Séparer mon premier morceau` + lien vers la démo interactive.

---

### 5.8 Route 9 : `/settings` — Préférences Studio, Nettoyage Stockage & Compte

Organisée en 4 sections claires sur une colonne lisible (`max-width: 760px`) :
1. **Profil & Identité** : Modification du nom d'affichage, lecture de l'adresse e-mail, badge du palier actuel (avec lien vers `/pricing`), changement de mot de passe sécurisé (pour les comptes authentifiés).
2. **Préférences Audio par Défaut** (sauvegardées en BDD pour les inscrits et en `localStorage` synchronisé pour les invités) :
   - *Format d'export par défaut* : `WAV (24-bit)`, `WAV (16-bit)`, `FLAC`, ou `MP3 (320 kbps)`.
   - *Fréquence d'échantillonnage préférée* : `44.1 kHz` ou `48 kHz`.
   - *Mode de séparation pré-sélectionné dans `/studio`* : `Rapide` ou `Détaillé`.
3. **Gestion du Stockage & Purge Immédiate (*Storage Cleanup*)** :
   - Affichage précis de l'espace disque actuellement utilisé par les stems temporaires de l'utilisateur (ex. `342.8 Mo utilisés sur 3 projets actifs`).
   - Bouton d'action **`Purger tous mes fichiers audio stockés maintenant`** : vide immédiatement les répertoires de projets de l'utilisateur sur le serveur et remet l'utilisation disque à `0.0 Mo` avec notification toast `#22C55E`.
4. **Zone de Danger — Suppression Définitive du Compte** :
   - Encadré bordé de `rgba(239, 68, 68, 0.35)`.
   - Bouton **`Supprimer mon compte et toutes mes données`** avec confirmation explicite (saisie de `SUPPRIMER` ou mot de passe), déclenchant la purge atomique des fichiers audio sur disque, des sessions et de l'utilisateur en base de données, suivie d'une redirection propre vers `/`.

---

### 5.9 Routes 10, 11 & 12 : `/privacy`, `/terms` & `/docs`

1. **`/privacy` (Politique de Confidentialité & Cycle de Vie des Fichiers)** :
   - Mise en page éditoriale lisible avec sommaire latéral collant.
   - Engagements explicites : collecte minimale (e-mail, hash de mot de passe robuste, métadonnées techniques de tâches), **traitement strictement privé et éphémère des fichiers audio** (aucun fichier importé n'est partagé publiquement ni utilisé pour entraîner un modèle d'IA), sécurité des sessions/cookies, purge automatique par tâche planifiée (*cron/worker cleanup*) à l'échéance de rétention, et droit d'effacement immédiat en libre-service via `/dashboard` et `/settings`.
2. **`/terms` (Conditions Générales d'Utilisation & Propriété Intellectuelle)** :
   - **Clause d'Attestation de Droits d'Auteur (*Copyright Ownership & Authorized Use*)** : l'utilisateur conserve 100 % de ses droits sur ses créations originales et s'engage à ne soumettre que des œuvres dont il détient les droits, les licences appropriées ou relevant d'un usage légalement autorisé (pratique personnelle, enseignement, production sous licence). Procédure de signalement/retrait claire.
   - **Politique d'Expiration Automatique des Fichiers** : STEMORA est un studio de traitement et non un service d'archivage cloud permanent ; l'utilisateur est informé des délais précis d'expiration de chaque palier et invité à exporter ses archives ZIP localement.
   - Règles d'utilisation équitable de l'API (anti-abus, limites de débit *rate-limiting*).
3. **`/docs` (Documentation Utilisateur & Guide Technique Studio)** :
   - Navigation latérale structurée en 5 chapitres avec barre de recherche rapide :
     1. **Démarrage Rapide** : Importer un fichier, comprendre les formats recommandés (pourquoi préférer un source WAV/FLAC plutôt qu'un MP3 128 kbps déjà dégradé).
     2. **Comprendre les Modèles de Séparation** : Différences acoustiques réelles entre **Mode Rapide (2/4 stems)** et **Mode Détaillé (6/7 stems)**, conseils pour minimiser les résidus spectraux (*bleed*).
     3. **Maîtriser le DAW Multipiste STEMORA** : Guide complet du Mute/Solo, Panoramique, Boucle A-B, Comparaison A/B Original, et tableau complet des **Raccourcis Clavier**.
     4. **Guide des 9 Outils Audio** : Quand et comment utiliser la normalisation `-14 LUFS`, les codes Camelot pour le DJing harmonique, le Pitch Shifter et le Time Stretcher.
     5. **Intégration DAW Externe & Spécification `metadata.json`** : Comment importer ses stems WAV/FLAC alignés à `00:00.000` au bon BPM dans **Ableton Live**, **FL Studio**, **Logic Pro**, **Pro Tools** ou **Reaper**, et documentation complète du schéma JSON exporté.

---

## 6. Raccourcis Clavier DAW, Accessibilité (WCAG AA) & États d'Erreur

### 6.1 Raccourcis Clavier Globaux dans `/studio/[id]`
*(Désactivés automatiquement lorsque le focus est dans un champ `<input>` textuel)*

| Touche | Action Studio |
| :--- | :--- |
| `Espace` | Lecture / Pause du transport multipiste (`Play / Pause`) |
| `0` ou `Home` | Retourner instantanément au début du morceau (`00:00.000`) |
| `←` / `→` | Reculer / Avancer la tête de lecture de `5.0 secondes` (`Shift + ←/→` : `1.0 seconde`) |
| `1` à `7` | Basculer le **Solo (`S`)** sur la piste `1` à `7` correspondante |
| `Shift + 1` à `7` | Basculer le **Mute (`M`)** sur la piste `1` à `7` correspondante |
| `A` ou `C` | Basculer l'écoute comparative **A/B (`Stem Mix` ↔ `Original`)** |
| `L` | Activer / Désactiver la boucle **Loop A-B** |
| `U` | Réinitialiser tous les Mute / Solo actifs (*Unmute & Unsolo All*) |
| `+` / `-` | Zoom avant / Zoom arrière sur les formes d'ondes de la timeline |
| `E` | Ouvrir la modale d'exportation (`WAV / FLAC / MP3 / ZIP`) |

### 6.2 Exigences d'Accessibilité (WCAG 2.1 Niveau AA)
- **Contrastes vérifiés** : `#F8FAFC` sur `#090B12` (`18.9:1`), `#F8FAFC` sur `#171D2B` (`14.8:1`), `#94A3B8` sur `#090B12` (`7.1:1`), `#94A3B8` sur `#171D2B` (`5.5:1` — supérieur au seuil AA `4.5:1`).
- **Sémantique ARIA sur les contrôles audio personnalisés** :
  - Chaque fader de volume utilise `<input type="range">` natif stylisé ou `role="slider"` avec `aria-label="Volume Vocals"`, `aria-valuemin="-60"`, `aria-valuemax="6"`, `aria-valuenow="0"`, et `aria-valuetext="0.0 décibels"`.
  - Les boutons `M` et `S` possèdent `aria-pressed="true|false"` et un `aria-label` explicite (`"Couper la piste Vocals"`, `"Isoler en solo la piste Batterie"`).
  - Les étapes de progression serveur dans `/studio` sont annoncées dans une région `aria-live="polite"`.
- **Respect de `prefers-reduced-motion`** : désactive les halos décoratifs animés de la Landing Page tout en préservant le mouvement fonctionnel indispensable de la Playhead et des VU-mètres dans le DAW.

### 6.3 Gestion Gracieuse des Cas Limites & États d'Erreur
- **Fichier corrompu, silencieux ou sans piste audio** : Détecté dès le client (ou `ffprobe` serveur) avec message actionnable : *« Ce fichier ne contient aucun flux audio décodable. Essayez un fichier WAV, FLAC ou MP3 valide. »*
- **Perte réseau temporaire pendant le suivi d'un job `/studio`** : Reconnexion automatique au point de statut `/api/jobs/[id]` sans faire perdre la tâche qui continue côté worker.
- **Projet expiré accédé via un ancien lien `/studio/[id]`** : Écran d'état dédié sobre (et non une page 500 générique) expliquant que le délai de rétention du projet est écoulé et que les fichiers ont été purgés conformément à la politique de confidentialité, avec bouton direct `Importer un nouveau fichier dans le Studio`.
- **Mémoire navigateur sur mobile (fichiers longs)** : Décodage séquentiel maîtrisé et libération immédiate des `ArrayBuffer` bruts après création des `AudioBuffer`.

---

## 7. Critères d'Acceptation Produit (Definition of Done)

Avant validation finale de la plateforme STEMORA, l'équipe d'ingénierie doit vérifier que les **12 points de contrôle suivants** passent à 100 % :

- [ ] **Palette & Typographie Exactes** : Tokens `#090B12`, `#111522`, `#171D2B`, `#8B5CF6`, `#22D3EE`, `#A78BFA`, `#F8FAFC`, `#94A3B8`, `#22C55E`, `#EF4444`, les 8 couleurs de stems, `Inter` + `JetBrains Mono` (`tabular-nums`) et bordures `rgba(255,255,255,0.08)` appliqués uniformément sur les 12 routes.
- [ ] **Zéro `<audio>` Multipiste** : `/studio/[id]` utilise un unique `AudioContext` maître pilotant tous les `AudioBufferSourceNode` avec `0.00 ms` de dérive de phase, y compris après 20 opérations de seek, loop A-B, solo et mute.
- [ ] **Mute / Solo / Faders Sans Clic** : Transitions de gain par `GainNode.gain.setTargetAtTime` (`~8 ms`), double-clic reset `0.0 dB`, et commutateur A/B `Original ↔ Stem Mix` fonctionnel.
- [ ] **Waveforms Canvas HiDPI + `peaks.json`** : Rendu net sur écrans Retina/HiDPI, zoom `1x–16x`, click-to-seek instantané et atténuation visuelle des pistes mutées.
- [ ] **Modes de Séparation Transparents** : `/studio` propose Mode 1 (Séparation Rapide) et Mode 2 (Séparation Détaillée) avec badges fidèles aux modèles réellement exécutés et progression serveur réelle étape par étape.
- [ ] **Exports Complets + `metadata.json`** : Export par stem individuel, Mix Personnalisé et archive ZIP complète disponibles en **WAV**, **FLAC** et **MP3**, avec `metadata.json` valide inclus dans chaque ZIP.
- [ ] **9 Outils Audio 100 % Opérationnels sur `/tools`** : Les 9 outils traitent réellement l'audio de l'utilisateur et génèrent un résultat téléchargeable — **aucun bouton "Coming Soon" ni placeholder**.
- [ ] **Tarification Centralisée sur `/pricing`** : Les paliers `FREE`, `PRO` et `STUDIO` lisent leurs limites depuis une configuration unique sans prix arbitraires codés en dur ni promesses de « GPU illimité ».
- [ ] **Mode Invité Instantané + Auth Propre** : `/login` et `/register` fonctionnels + entrée Mode Invité en 1 clic permettant d'utiliser `/studio` et `/tools` immédiatement.
- [ ] **Rétention & Nettoyage Réels** : `/dashboard` affiche le compte à rebours d'expiration réel, permet la réouverture et la suppression immédiate ; `/settings` permet de purger son stockage et de supprimer son compte.
- [ ] **Pages Légales & Documentation Complètes** : `/privacy`, `/terms` (attestation copyright + politique d'expiration automatique) et `/docs` intégralement rédigées et navigables.
- [ ] **Responsive Irréprochable** : Desktop (Full DAW Multitrack), Tablette (Collapsible Mixer) et Mobile (Streamlined Stem Rack) sans débordement horizontal ni contrôle inaccessible au doigt.
