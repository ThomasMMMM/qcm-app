# Descriptif Technique Exhaustif (v8.5) — Application Web QCM & Parcours (PSE / Lycée Professionnel)

Ce document constitue le référentiel technique complet de l'application QCM & Parcours d'apprentissage (architecture des fichiers, routes API, schéma intégral des 16 tables de la base de données Cloudflare D1, fonctionnalités déployées, garde-fous de résilience et conventions PowerShell). Il permet de reprendre immédiatement le développement dans une nouvelle session ou avec une autre IA sans perte de contexte ni erreur d'exécution console.

## 1. Infrastructure & Déploiement

* **Dépôt Git :** `https://github.com/ThomasMMMM/qcm-app.git` (branche `main`)

* **Hébergement Frontend & Backend :** Cloudflare Pages + Cloudflare Pages Functions (déploiement continu automatique à chaque `git push origin main`, ou déploiement direct via Wrangler CLI).

* **Plan Cloudflare :** Workers Paid (limites D1 étendues : 25 milliards de lectures/mois et 50 millions d'écritures/mois).

* **Base de données distante :** Cloudflare D1

  * **Nom de la base :** `qcm-db`

  * **UUID :** `6d01ac01-53aa-4b85-a031-9404ea3352ff`

* **Stack :** HTML5, CSS3, JavaScript Vanilla (ES6+), SQLite (D1), Wrangler CLI (`v4.158.0+`), Windows PowerShell `5.1`.

## 2. Arborescence Complète du Projet

```
qcm-app/
├── .gitignore
├── package.json
├── package-lock.json
├── wrangler.toml                                       # Configuration Cloudflare Pages & binding D1 (qcm-db)
├── schema.sql                                          # Schéma initial historique (remplacé par la base D1 distante)
├── update.ps1                                          # Script utilitaire PowerShell de mise à jour
├── CADRAGE_CREATION_COURS_GRAINS.md                    # Référentiel de génération IA des parcours JSON v2.1 et script de contrôle qualité pré-vol
├── descriptif_technique_exhaustif_v8_2.md              # Référentiel technique exhaustif à jour (v8.5)
├── qrcode.png                                          # QR Code d'accès rapide à l'application élève
│
├── functions/
│   └── api/                                            # 19 endpoints serverless Cloudflare Pages Functions
│       ├── analyse.js                                  # Agrégation statistique par classe, matière, compétence et suivi PAP
│       ├── auth.js                                     # Authentification enseignant (inscription, connexion, PBKDF2 + salt)
│       ├── banque.js                                   # CRUD de la banque de QCM & Parcours (JSON v2, document HTML, matiere_id, competence_code, fiche_id)
│       ├── classes.js                                  # Gestion des classes, créneaux horaires, codes de partage, PAP et élèves
│       ├── eleve_copie.js                              # Consultation détaillée et correction post-séance de la copie élève
│       ├── eleve_espace.js                             # Espace personnel élève (parcours, devoirs, cahier de texte, fiches, arbre de compétences, cagnotte bonus)
│       ├── eleve_portal.js                             # Portail de connexion élève (par code individuel)
│       ├── eleve_quiz.js                               # Chargement du QCM ou Parcours actif côté élève (questions, document support, barème, PAP)
│       ├── evenement.js                                # Journalisation des événements de surveillance (sorties d'écran / perte de focus)
│       ├── fiches.js                                   # CRUD des matières (avec competences_json), fiches de synthèse et classes_matieres
│       ├── import_pronote.js                           # Importation des listes d'élèves / classes depuis un export Pronote
│       ├── lecteur.js                                  # API de lecture/présentation autonome de capsules ou fiches
│       ├── prof_quiz.js                                # Gestion rapide de sessions quiz côté enseignant
│       ├── resultats.js                                # Récupération/filtrage SQL des copies (seance_id, classe_id, stats_only), export Pronote et alertes bonus
│       ├── seances.js                                  # Création, planification, pilotage grains (config_grains_json), absences (toggle_absent), stats copies/export et clôture avec 0 auto
│       ├── soumettre.js                                # Enregistrement/mise à jour d'une copie/parcours dans resultats_qcm (note brute + proportionnelle + éval finale + crédit bonus + fiches)
│       ├── suivi_classes.js                            # Suivi longitudinal des résultats par classe
│       ├── suivi_direct.js                             # Suivi temps réel de la classe (GET état complet / POST pings élèves & sorties / action reproposer_eleve)
│       └── valider_reponse.js                          # Validation côté serveur d'une réponse élève en cours de QCM
│
└── public/
    ├── _headers                                        # Directives anti-cache Cloudflare Pages (/index.html, /prof.html, /js/*)
    ├── index.html                                      # Interface Élève complète (cagnotte bonus, parcours en grains, QCM, cahier de texte, fiches, compétences, badge footer #appBuildVersion)
    ├── lecteur.html                                  # Visionneuse autonome de ressources pédagogiques
    ├── prof.html                                       # Tableau de bord Enseignant (6 tuiles KPI + Planning interactif sur l'accueil, Banques QCM/Parcours séparées, import banque vers fiches, modale #modalSuiviDirectClasse, badge footer #appBuildVersion)
    ├── robots.txt
    ├── css/
    │   ├── commun.css                                  # Styles partagés (typographie, boutons, cartes, modales)
    │   └── prof.css                                    # Styles spécifiques au tableau de bord enseignant
    └── js/
        ├── eleve/
        │   ├── arene_sprint.js                         # Mode Arène Sprint éclair multijoueur côté élève
        │   └── parcours_grains.js                      # Moteur complet des parcours d'apprentissage en grains JSON v2 côté élève (variantes FNV-1a, capsules, grains bonus, éval finale, cloisonnement stockage/mémoire ordering & purge si reproposé)
        └── prof/
            ├── analyse.js                              # Tableau de bord analytique (matrice Élèves × Compétences, suivi PAP)
            ├── auth.js                                 # Session enseignant, navigation sidebar, KPIs accueil (compteurs distincts Banque QCM / Banque Parcours / Copies)
            ├── banque.js                               # Import XML Moodle/Pronote & JSON v2, séparation tableaux Banque QCM / Banque Parcours, modale d'édition complète
            ├── classes.js                              # Gestion des classes, élèves, PAP, codes individuels, import Pronote et matières par classe
            ├── export_pronote.js                       # Modale d'export Pronote (presse-papier / CSV, déduction auto de la classe depuis la séance, verrouillage auto)
            ├── fiches.js                               # Gestion des matières, éditeur de compétences par matière, fiches de synthèse HTML et pré-remplissage depuis un parcours en grains ou document QCM
            ├── resultats.js                              # Tableau des copies (chargement SQL ciblé par séance/classe, badge +1 pt bonus, alerte bonus, filtre non exportées)
            ├── seances.js                              # Planification, double planning hebdomadaire (Accueil + Onglet Planning), navigation directe vers copies/Pronote, Suivi direct & reproposerQcmEleveDirect
            ├── simulateur.js                           # Mode simulation enseignant avec bandeau Aperçu anti-triche (Élève A / Élève B / Élève C)
            ├── suivi_classes.js                        # Suivi longitudinal des performances par classe
            ├── arene_prof.js                           # Panneau de pilotage enseignant pour l'Arène Sprint éclair dans #modalSuiviDirectClasse
            └── bilan_seance.js                         # Module autonome de bilan post-séance (Top 3 des erreurs, pièges fréquents & remédiation dans #modalSuiviDirectClasse)

```

## 3. Schéma Intégral de la Base de Données D1 (`qcm-db`)

La base distante `qcm-db` comporte **16 tables** actives.

### 3.1 Utilisateurs, Classes et Matières

#### `professeurs`

```
CREATE TABLE professeurs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE,
  password_hash TEXT,
  salt TEXT,
  nom TEXT,
  date_creation DATETIME DEFAULT CURRENT_TIMESTAMP
);

```

#### `classes`

```
CREATE TABLE classes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT NOT NULL,
  prof_id INTEGER,
  date_creation DATETIME DEFAULT CURRENT_TIMESTAMP,
  code_partage TEXT,
  jour_cours TEXT DEFAULT 'Lundi',
  horaire_cours TEXT DEFAULT '08h-09h'
);

```

#### `professeurs_classes`

```
CREATE TABLE professeurs_classes (
  prof_id INTEGER NOT NULL REFERENCES professeurs(id),
  classe_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  PRIMARY KEY (prof_id, classe_id)
);

```

#### `eleves`

```
CREATE TABLE eleves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  classe_id INTEGER NOT NULL,
  prenom TEXT NOT NULL,
  date_naissance TEXT,
  code_eleve TEXT NOT NULL UNIQUE,
  est_pap INTEGER DEFAULT 0,
  ordre INTEGER DEFAULT 0,
  nom TEXT,
  solde_bonus INTEGER DEFAULT 0
);

```

#### `eleves_bonus_gains` *(Journal anti-doublon des bonus gagnés sur les grains bonus)*

```
CREATE TABLE eleves_bonus_gains (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_eleve TEXT NOT NULL,
  seance_id INTEGER NOT NULL,
  grain_id TEXT NOT NULL,
  points_gagnes INTEGER DEFAULT 25,
  date_gain DATETIME DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(code_eleve, seance_id, grain_id)
);

```

#### `matieres`

```
CREATE TABLE matieres (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prof_id INTEGER,
  nom TEXT NOT NULL,
  date_creation DATETIME DEFAULT CURRENT_TIMESTAMP,
  competences_json TEXT DEFAULT NULL
);

```

#### `classes_matieres`

```
CREATE TABLE classes_matieres (
  classe_id INTEGER NOT NULL,
  matiere_id INTEGER NOT NULL,
  PRIMARY KEY (classe_id, matiere_id)
);

```

### 3.2 Contenus Pédagogiques (Banque QCM, Banque Parcours & Fiches Synthèse)

#### `qcm_banque`

Stocke à la fois les QCM classiques (tableau JSON de questions) et les Parcours d'apprentissage en grains (`data_json` contenant `"type": "parcours_grains"`).

```
CREATE TABLE qcm_banque (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prof_id INTEGER,
  titre TEXT NOT NULL,
  data_json TEXT NOT NULL,
  date_creation DATETIME DEFAULT CURRENT_TIMESTAMP,
  document_html TEXT DEFAULT NULL,
  matiere_id INTEGER DEFAULT NULL,
  competence_code TEXT DEFAULT NULL,
  fiche_id INTEGER DEFAULT NULL
);

```

#### `fiches_synthese`

```
CREATE TABLE fiches_synthese (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prof_id INTEGER,
  matiere_id INTEGER NOT NULL,
  titre TEXT NOT NULL,
  contenu_html TEXT NOT NULL,
  competence_code TEXT DEFAULT NULL,
  date_creation DATETIME DEFAULT CURRENT_TIMESTAMP
);

```

### 3.3 Séances, Suivi Temps Réel, Absences et Résultats

#### `seances`

```
CREATE TABLE seances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_session TEXT UNIQUE NOT NULL,
  prof_id INTEGER NOT NULL REFERENCES professeurs(id),
  qcm_id INTEGER NOT NULL REFERENCES qcm_banque(id),
  classe_id INTEGER NOT NULL REFERENCES classes(id),
  actif INTEGER DEFAULT 1,
  date_creation DATETIME DEFAULT CURRENT_TIMESTAMP,
  date_seance TEXT,
  horaire_seance TEXT,
  config_grains_json TEXT DEFAULT NULL
);

```

#### `suivi_direct` *(Télémétrie temps réel en classe)*

Enregistre en temps réel la progression question par question (`reponses_json`), la question courante, le score provisoire et le statut d'écran (`hors_ecran`, `nb_sorties`, `duree_sorties_sec`) de chaque élève pendant la passation.

```
CREATE TABLE suivi_direct (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seance_id INTEGER NOT NULL,
  eleve_id INTEGER,
  code_eleve TEXT NOT NULL,
  nom_eleve TEXT,
  prenom_eleve TEXT,
  statut TEXT DEFAULT 'en_cours',
  question_courante INTEGER DEFAULT 1,
  total_questions INTEGER DEFAULT 1,
  score_actuel REAL DEFAULT 0,
  score_max_courant REAL DEFAULT 0,
  score_total_possible REAL DEFAULT 0,
  reponses_json TEXT DEFAULT '[]',
  hors_ecran INTEGER DEFAULT 0,
  nb_sorties INTEGER DEFAULT 0,
  duree_sorties_sec INTEGER DEFAULT 0,
  derniere_activite TEXT DEFAULT (datetime('now')),
  UNIQUE(seance_id, code_eleve)
);

```

#### `absences_seances` *(Appel en direct)*

Enregistre les élèves déclarés absents par l'enseignant pendant une séance afin de les exclure de l'attribution automatique du `0 / 20` à la clôture.

```
CREATE TABLE absences_seances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seance_id INTEGER NOT NULL,
  eleve_id INTEGER NOT NULL,
  UNIQUE(seance_id, eleve_id)
);

```

#### `sorties_ecran`

Journal global des pertes de focus (`page_masquee` / `retour_qcm`).

```
CREATE TABLE sorties_ecran (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  eleve_id TEXT,
  type_evenement TEXT,
  horodatage DATETIME DEFAULT CURRENT_TIMESTAMP
);

```

#### `resultats_qcm` *(Table principale des copies et notes)*

```
CREATE TABLE resultats_qcm (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nom TEXT,
  prenom TEXT,
  classe TEXT,
  qcm_titre TEXT,
  note REAL,
  total REAL,
  date_soumission DATETIME DEFAULT CURRENT_TIMESTAMP,
  session_code TEXT,
  seance_id INTEGER REFERENCES seances(id),
  nb_sorties INTEGER DEFAULT 0,
  duree_sorties INTEGER DEFAULT 0,
  questions_traitees INTEGER DEFAULT NULL,
  questions_totales INTEGER DEFAULT NULL,
  note_proportionnelle REAL DEFAULT NULL,
  reponses_json TEXT DEFAULT NULL,
  note_eval_finale REAL DEFAULT NULL,
  bonus_points_utilises INTEGER DEFAULT 0,
  bonus_notif_prof INTEGER DEFAULT 0,
  exporte_pronote INTEGER DEFAULT 0
);

```

#### `quiz_sessions` & `copies`

Tables historiques conservées pour rétrocompatibilité (`quiz_sessions` pour les sessions rapides par code ; `copies` remplacée en production par `resultats_qcm`).

## 4. Fonctionnalités Déployées & Logique Métier

### 4.1 Cockpit Enseignant, Accueil & Planning Hebdomadaire Interactif (`prof.html` + `seances.js` + `auth.js`)

* **En-tête d'actions rapides (`dashboard-welcome-header`) :**

  * Trois boutons d'accès direct : **Lancer une séance** (`#22c55e`), **Importer un QCM** (`var(--pronote-blue)`) et **Importer un parcours** (`#7c3aed`).

* **Grille de 6 tuiles KPI sur l'Accueil (`vueHubProf`) :**

  1. **QCM en banque** (`#kpiNbQcm`) → ouvre `rubriqueBanque`.

  2. **Parcours en banque** (`#kpiNbParcours`) → ouvre `rubriqueBanqueParcours`.

  3. **Classes configurées** (`#kpiNbClasses`) → ouvre `rubriqueClasses`.

  4. **Fiches synthèse** (`#kpiNbFiches`) → ouvre `rubriqueFiches`.

  5. **Séances actives** (`#kpiNbSeances`) → ouvre `rubriqueSeances`.

  6. **Copies rendues** (`#kpiNbCopies`) → affiche le compteur de copies à exporter vers Pronote et ouvre `rubriqueResultats`.

* **Planning Hebdomadaire Interactif directement sur l'Accueil (synchronisé avec `rubriquePlanning`) :**

  * Navigation fluide entre les semaines (`← Semaine précédente`, `Aujourd'hui`, `Semaine suivante →`) avec mise en évidence de la journée courante.

  * Chaque tuile de séance affiche son horaire, code d'épreuve, classe, titre, badge d'état Pronote (`✓ Exporté Pronote`, `⏳ Partiel Pronote`, `⏳ À exporter`) et le compteur de copies.

  * **Navigation directe & Export Pronote (`ouvrirCopiesSeanceDepuisPlanning`) :**

    * Un clic sur la tuile ouvre **Résultats & Copies** en présélectionnant **immédiatement** la **classe** (`filtreClasseSelect`) et la **séance** (`filtreSeanceSelect`) avant tout rendu DOM, puis interroge `/api/resultats?prof_id=...&seance_id=...`.

    * Un clic sur le bouton **`📤 Pronote`** enchaîne directement l'ouverture de la modale d'export Pronote (`ouvrirModalExportPronote`), avec filet de sécurité déduisant automatiquement la classe depuis la séance sélectionnée.

### 4.2 Optimisation SQL des Résultats & Copies (`functions/api/resultats.js` + `resultats.js`)

* **Filtrage SQL ciblé (`seance_id`, `classe_id`) :** Lorsqu'une séance ou une classe est sélectionnée, la requête D1 ne rapatrie que les copies correspondantes (`LIMIT 500`), évitant de charger l'intégralité des copies. En vue générale sans filtre, le listing est plafonné aux `150` copies les plus récentes (`LIMIT 150`).

* **Calcul SQL des statistiques globales (`stats_only=1` / objet `stats`) :** L'API retourne également les agrégats SQL globaux (`total_copies`, `non_exportees`, `moyenne_globale`).

### 4.3 Parcours d'Apprentissage en Grains (`JSON v2.1`), Cadrage IA & Dispositif Anti-Triche

* **Architecture JSON v2.1 (`type: "parcours_grains"`, cadrée par `CADRAGE_CREATION_COURS_GRAINS.md`) :**

  * Parcours structuré en grains progressifs (`grains[]`), chacun comportant une amorce flash (`amorce`), une capsule pédagogique HTML (`capsule_html`), une synthèse éclair (`synthese_flash`) et **au moins 5 questions interactives par grain**.

  * **Exigences pédagogiques & docimologiques obligatoires sur les questions :**

    * **Minimum 5 questions par grain** (`grain.questions.length >= 5`), y compris sur le grain d'évaluation finale (`5 à 8` questions).

    * **Minimum 5 propositions de réponse par question QCM (`multichoice`)** (`answers.length >= 5`), calibrées en longueur (ratio max $\le 2,4$) et incluant les QCM d'analyse QQOQCP d'introduction.

    * **Diversité complète des 4 typologies de questions :** chaque parcours doit obligatoirement mobiliser l'ensemble des **4 formats** supportés par le lecteur (`multichoice`, `matching`, `cloze` et `ordering`).

  * **Types de grains & règle stricte `refaire_autorise` :**

    * **Grains obligatoires / d'apprentissage :** constituent la note principale d'apprentissage (`note / 20`) avec `"refaire_autorise": true` **obligatoire**.

    * **Grain d'évaluation finale (`est_eval_finale: true`) :** placé en avant-dernière position du tableau `grains` (5 à 8 questions bilan sans indice d'étayage ni second essai) ; **seul grain** où `"refaire_autorise": false` est autorisé. Génère une note dédiée (`note_eval_finale`) exportable dans une colonne séparée vers Pronote.

    * **Grain final bonus (`est_bonus: true`) :** placé en toute dernière position avec `"refaire_autorise": true` ; ouverture citoyenne et sélection culturelle (Filmographie, BDgraphie, Bibliographie).

  * **Contrôle qualité bloquant (`validerParcoursAvantD1`) :** script Node.js exécuté avant toute insertion D1 vérifiant les clés exactes (`answers` à $\ge 5$ propositions calibrées, `subquestions`, `enonce_template` + `etapes`, `items`), le quota de $\ge 5$ questions par grain, la présence des 4 types de questions dans le parcours, la présence des grains `est_eval_finale` / `est_bonus` et le respect de `refaire_autorise: true` sur tous les grains hors évaluation finale.

* **Dispositif anti-triche déterministe (`individualiserParcoursPourEleve`) :**

  * Calcul d'un hachage **FNV-1a** sur `code_eleve + grain.id + indexQuestion` pour sélectionner de manière reproductible par élève une variante (`variantes[]` / `amorces[]`) et mélanger automatiquement l'ordre des choix (`answers`, `subquestions`, `etapes[].options`, `items`).

  * Bandeau enseignant **Aperçu anti-triche (Élève A / Élève B / Élève C)** dans `simulateur.js` pour contrôler chaque variante d'un clic.

* **Organisation de l'Espace Enseignant (`public/prof.html` + `banque.js`) :**

  * Menu latéral séparant **Banque QCM** (`#rubriqueBanque`, questionnaires XML/Moodle classiques) et **Banque Parcours** (`#rubriqueBanqueParcours`, parcours JSON v2), chacun avec son badge compteur et son formulaire d'import dédié.

### 4.4 Fiches Synthèse & Import depuis la Banque (`public/prof.html` + `public/js/prof/fiches.js` + `functions/api/soumettre.js`)

* **Génération manuelle / pré-remplissage depuis la banque (`#selectSourceBanquePourFiche` + `importerContenuBanqueDansFiche`) :**

  * Dans **Fiches Synthèse & Dossiers Ressources → 2. Rédiger ou importer une nouvelle Fiche Synthèse**, un bandeau **Importer depuis la banque** (`alimenterSelectSourceBanquePourFiche`) liste automatiquement tous les éléments éligibles de `qcm_banque` (`[🎓 Parcours]` et `[📄 Document QCM]`).

  * Le clic sur **`📥 Pré-remplir la fiche`** extrait :

    * Pour un parcours en grains (`type: "parcours_grains"`) : l'introduction (`texte_intro`) ainsi que les sections HTML compilant les `capsule_html` et les encarts `synthese_flash` (*À retenir*) de chaque grain.

    * Pour un QCM accompagné d'un document (`document_html`) : l'intégralité du HTML du document support.

  * Pré-remplit également le titre (`Fiche synthèse — <titre>`) s'il est vide, permettant à l'enseignant de vérifier/retoucher le HTML, choisir la matière, la compétence et les classes destinataires avant publication.

* **Publication automatique post-séance (`functions/api/soumettre.js`) :** lors de la soumission d'un parcours ou QCM comportant un support de cours, la fiche associée est également synchronisée dans `fiches_synthese` pour les élèves de la classe.

### 4.5 Système Gamifié « Bonus Élève » (Grain Bonus +2 pts & Cagnotte) & Alertes Pronote

* **Double mécanisme de valorisation des grains bonus (`est_bonus: true`) :**

  1. **Bonus direct sur la note du parcours (+2 points max) :** la réussite du grain final *« 🌟 Pour aller plus loin »* (`est_bonus: true`) rapporte jusqu'à **+2 points bonus** directement ajoutés à la note du parcours (plafonnée à `20/20`), sans jamais pénaliser les élèves qui s'arrêtent au tronc commun.

  2. **Crédit de cagnotte (`parcours_grains.js` + `functions/api/soumettre.js`) :** réussite d'un grain bonus ($\ge 75\%$) → crédit de **+25 bonus** dans `eleves.solde_bonus` (et **+5 bonus** par amorce réussie du premier coup), protégé contre les doublons par `UNIQUE(code_eleve, seance_id, grain_id)` dans `eleves_bonus_gains`.

* **Utilisation de la cagnotte en autonomie (`public/index.html` + `functions/api/eleve_espace.js`) :**

  * Bouton **`⭐ +1 pt (100 bonus)`** affiché sur les copies passées non encore exportées vers Pronote (`exporte_pronote = 0`, note $< 20/20$, plafond +1 pt par devoir).

* **Synchronisation & Alerte Enseignant (`resultats.js` + `export_pronote.js`) :**

  * Verrouillage automatique (`exporte_pronote = 1`) lors de la copie ou du téléchargement CSV Pronote, et bandeau d'alerte ambré avec bouton **`✓ Vu / Mis à jour sur Pronote`** (`bonus_notif_prof`) lorsqu'un élève utilise sa cagnotte pour bonifier une copie avant export.

### 4.6 Types de Questions Supportés & Pilotage Granulaire en Suivi Temps Réel

* **4 typologies de questions obligatoirement mobilisées par parcours :** `multichoice` (radio/checkbox avec fractions, $\ge 5$ propositions et images base64), `matching` (appariement via `subquestions`), `cloze` (texte à trous via `enonce_template` + `etapes`) et `ordering` (mise en ordre chronologique via `items` avec intrus et boutons `▲`, `▼`, `✖`).

* **Suivi en Direct (`📡 Direct` — `seances.js` + `suivi_direct.js` + `#modalSuiviDirectClasse`) :**

  * Télémétrie régulière, détection des sorties d'écran, gestion des absents (`absences_seances`) et attribution automatique du `0 / 20` aux absents non déclarés lors de la clôture (`🔒 Fermer`).

  * **Pilotage grain par grain (`config_grains_json`) :** possibilité depuis le suivi en direct d'ouvrir/verrouiller des grains ou de réinitialiser l'état d'un grain précis.

  * **Réinitialisation individuelle complète (« 🔄 Reproposer » — `reproposerQcmEleveDirect` + `reproposer_eleve`) :**

    * Supprime la ligne de `suivi_direct`, la ligne éventuelle dans `absences_seances` et toutes les copies correspondantes dans `resultats_qcm`.

    * **Purge client synchronisée (`parcours_grains.js` → `rehydraterProgressionGrainsDepuisServeur`) :** lorsque `/api/suivi_direct` retourne `found: false` (absence de suivi actif côté serveur), le lecteur élève réinitialise automatiquement `window.etatProgressionGrains = {}` et supprime la clé `localStorage` cloisonnée du module (`getCleStorageGrains(..., data)`) afin qu'aucune ancienne réponse locale ne survive sur le poste de l'élève.

    * **Mise à jour directe de `note_eval_finale` (`functions/api/soumettre.js`) :** lors d'un `UPDATE` sur `resultats_qcm`, `note_eval_finale = ?` remplace l'ancien `COALESCE(?, note_eval_finale)` afin d'écraser ou remettre à `null` toute ancienne note d'évaluation finale tant que l'élève n'a pas repassé l'évaluation finale dans sa nouvelle tentative.

### 4.7 Garde-fous, Résilience du Lecteur Élève & Traçabilité de Déploiement (`parcours_grains.js` + `index.html` + `prof.html`)

* **Ordre d'initialisation des variantes (`cleQ`) :** dans `parcours_grains.js`, `const cleQ` doit impérativement être déclaré **avant** le traitement du tableau `variantes` afin d'éviter toute `ReferenceError: Cannot access 'cleQ' before initialization` (*Temporal Dead Zone*) lors de la fusion des choix d'appariement (`matching`).

* **Initialisation défensive de l'état (`validerQuestionDansGrain`) :** avant toute écriture dans `window.etatProgressionGrains[grain.id].reponses_q`, vérifier et reconstruire au besoin `window.etatProgressionGrains`, `window.etatProgressionGrains[grain.id]` et la sous-propriété `.reponses_q` (protection contre les objets partiels restaurés depuis `localStorage`), normaliser les comparaisons `matching` avec `.trim()`, et encadrer la validation dans un bloc `try/catch` explicite.

* **Résilience réseau au chargement (`demarrerQuizDepuisEspace`) :** mécanisme de réessai automatique sur les appels `fetch` vers `/api/eleve_quiz` et séparation claire entre les erreurs réseau et les exceptions JavaScript internes post-chargement.

* **Cloisonnement strict de l'état local et en mémoire par module (`getIdentifiantModuleGrain` + `getCleStorageGrains` + `cleOrderingUnique`) :**

  * **Stockage `localStorage` par module :** `chargerProgressionGrainsLocale(codeSession, data)`, `sauvegarderProgressionGrainsLocale(parcoursArg)` et `rehydraterProgressionGrainsDepuisServeur(data)` transmettent systématiquement l'objet du module actif à `getCleStorageGrains(codeSession, dataObj)` afin d'utiliser la clé cloisonnée `qcm_grains_v2_${codeSession}_${modKey}_${codeEl}` (et non la clé générique `"default"`).

  * **Cloisonnement mémoire des questions par étapes avec intrus (`ordering`) :** dans `demarrerLecteurParcoursGrains`, `window.grainOrderingReserve`, `window.grainOrderingSelected` et `window.grainOrderingQIdx` sont explicitement réinitialisés au lancement d'un parcours ; lors du rendu d'une question `ordering`, la réserve est indexée par la clé composite unique `cleOrderingUnique = getIdentifiantModuleGrain() + "__" + String(grain.id || "") + "__" + String(window.indexQuestionDansGrain)` afin qu'une question `ordering` située au même rang dans deux parcours différents ne réutilise jamais la réserve d'items du parcours précédent.

  * Dans `rehydraterProgressionGrainsDepuisServeur(data)`, une garde vérifie la concordance entre `qcm_id` / `module_id` courant et `payload.suivi.qcm_id` avant toute fusion des réponses distantes.

* **Traçabilité visuelle du déploiement en pied de page (`#appBuildVersion` dans `#footerRgpdMention`) :**

  * Affichage dans `public/index.html` et `public/prof.html` d'un badge pilule lisible indiquant la date et l'heure exactes de mise en ligne (`Mise à jour : JJ/MM/AAAA à HHhMM`), synchronisé avec le paramètre cache-busting `?v=` des scripts `/js/*` et feuilles `/css/*` pour contrôler immédiatement en classe que les postes élèves sont à jour.

### 4.8 Bilan Post-Séance « Top 3 des Erreurs » (`public/js/prof/bilan_seance.js` + `public/prof.html`)

* **Module autonome injecté dans `#modalSuiviDirectClasse` :** suit le même modèle d'encart modulaire que `arene_prof.js`, avec un bouton **`🎯 Top 3 erreurs`** dans l'en-tête de la modale de suivi en direct et un conteneur dédié (`#bilanTop3SeanceContainer`).

* **Affichage automatique ou à la demande :** s'affiche automatiquement lorsque la séance est clôturée (`seance.actif === 0`) et peut être basculé à tout moment en cours de séance via le bouton dédié.

* **Calcul et restitution pédagogique :** agrège les réponses par question en excluant les élèves absents (`est_absent` / `absent`), calcule le taux d'erreur ($\text{erreurs} / \text{tentatives}$) et le taux de réussite, affiche une jauge visuelle avec podium (`🥇`, `🥈`, `🥉`) et met en avant la réponse fausse / le piège le plus fréquent pour faciliter la remédiation collective.

## 5. Règles & Protocoles PowerShell / Wrangler (Zéro Friction en Console)

> **Règle d'or pour tout assistant IA générant des commandes terminal pour ce projet :**
> Le poste de développement tourne sous **Windows PowerShell 5.1**. Toute commande destinée à être copiée/collée dans la console doit respecter impérativement les 7 règles ci-dessous afin d'éviter toute erreur de syntaxe (`ParserError`), problème d'encodage UTF-8 ou troncature de sortie.

1. **Compatibilité stricte Windows PowerShell 5.1 :**

   * **Interdiction absolue de l'opérateur ternaire `? :`** (non supporté avant PowerShell 7 ; utiliser exclusivement `if (...) { ... } else { ... }`).

   * **Interdiction des opérateurs `&&` et `||`** pour chaîner les commandes (utiliser `;` ou des blocs `if ($LASTEXITCODE -eq 0)`).

   * Encapsuler les blocs multi-lignes dans `& { ... }` pour un collage propre d'un seul bloc dans la console.

2. **Sortie systématique vers le presse-papier Windows (`Set-Clipboard`) :**

   * Toute commande de diagnostic, lecture, vérification ou déploiement doit assembler sa sortie dans une variable texte (`$txt` ou `$out`) et exécuter `$txt | Set-Clipboard` avant `Write-Output $txt`.

   * Limiter les sorties de recherche/inspection à **120–140 lignes maximum** (`Select-Object -First 130`) afin d'éviter toute troncature dans le terminal ou le presse-papier.

3. **Encodage UTF-8 sans BOM obligatoire pour les fichiers sources (`HTML`, `JS`, `CSS`, `SQL`) :**

   * Toujours lire et écrire les fichiers avec `[System.Text.UTF8Encoding]::new($false)` via `[System.IO.File]::ReadAllText(...)` / `[System.IO.File]::WriteAllText(...)` (éviter `Set-Content -Encoding UTF8` qui ajoute un BOM UTF-8 en PowerShell 5.1, et éviter la redirection `>` qui produit de l'UTF-16LE).

4. **Exécution SQL D1 via fichier temporaire `--file=` dès qu'il y a du JSON ou des guillemets :**

   * Ne jamais passer de JSON contenant des guillemets échappés `\"` dans `--command "..."` sous PowerShell. Écrire la requête SQL dans un fichier temporaire via a here-string littérale `@' ... '@` et exécuter `npx.cmd wrangler d1 execute qcm-db --remote --file="$tmpSql"`, puis supprimer `$tmpSql`.

5. **Contrôle syntaxique JavaScript (`node --check`) :**

   * `node --check` fonctionne directement sur les scripts navigateur classiques (`public/js/...`).

   * Ne pas exécuter `node --check` tel quel sur `functions/api/*.js` (fichiers ES Modules `export async function ...` sans `"type": "module"` dans `package.json`, ce qui génère un faux positif `SyntaxError: Unexpected token 'export'`). Vérifier les endpoints API via `git diff` ou `node --input-type=module --check`.

6. **Commandes de référence prêtes à l'emploi :**

* **Autoriser les scripts PowerShell sur la session courante :**

  ```
  Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
  
  ```

* **Déployer immédiatement sur Cloudflare Pages (sans attendre un commit Git) :**

  ```
  & {
    Set-Location C:\Users\Thoma\Documents\qcm-app
    $out = (npx.cmd wrangler pages deploy public --commit-dirty=true 2>&1 | Out-String).Trim()
    $out | Set-Clipboard
    Write-Output $out
  }
  
  ```

* **Exécuter une requête SQL complexe / JSON sur D1 (`qcm-db`) sans erreur d'échappement :**

  ```
  & {
    Set-Location C:\Users\Thoma\Documents\qcm-app
    $utf8 = [System.Text.UTF8Encoding]::new($false)
    $tmpSql = [System.IO.Path]::GetTempFileName() + ".sql"
    $sql = @'
  SELECT id, code_session, qcm_id, classe_id, actif FROM seances ORDER BY id DESC LIMIT 10;
  '@
    [System.IO.File]::WriteAllText($tmpSql, $sql, $utf8)
    $out = (npx.cmd wrangler d1 execute qcm-db --remote --file="$tmpSql" 2>&1 | Out-String).Trim()
    Remove-Item $tmpSql -ErrorAction SilentlyContinue
    $out | Set-Clipboard
    Write-Output $out
  }
  
  ```

* **Vérifier les soldes bonus et copies bonifiées dans D1 (`qcm-db`) :**

  ```
  & {
    Set-Location C:\Users\Thoma\Documents\qcm-app
    $o1 = (npx.cmd wrangler d1 execute qcm-db --remote --command "SELECT prenom, code_eleve, solde_bonus FROM eleves WHERE solde_bonus > 0 ORDER BY solde_bonus DESC;" 2>&1 | Out-String).Trim()
    $o2 = (npx.cmd wrangler d1 execute qcm-db --remote --command "SELECT id, nom, prenom, note, note_eval_finale, bonus_points_utilises, bonus_notif_prof, exporte_pronote FROM resultats_qcm ORDER BY id DESC LIMIT 15;" 2>&1 | Out-String).Trim()
    $out = "$o1`r`n---`r`n$o2"
    $out | Set-Clipboard
    Write-Output $out
  }
  
  ```

* **Mettre à jour l'horodatage du footer (`#appBuildVersion`) et le cache-busting (`?v=`) avant déploiement (UTF-8 sans BOM) :**

  ```
  & {
    Set-Location C:\Users\Thoma\Documents\qcm-app
    $utf8 = [System.Text.UTF8Encoding]::new($false)
    $dateFr = Get-Date -Format "dd/MM/yyyy 'à' HH'h'mm"
    $vTag = Get-Date -Format "yyyyMMdd_HHmm"
    $badge = "<div id=`"appBuildVersion`" style=`"margin-top:8px; font-size:0.80rem; font-weight:700; color:#0f172a; background:#e2e8f0; display:inline-block; padding:3px 10px; border-radius:999px;`">Mise à jour : $dateFr</div>"
    foreach ($file in @("public\index.html", "public\prof.html")) {
      $fullPath = (Resolve-Path $file).Path
      $txt = [System.IO.File]::ReadAllText($fullPath, $utf8)
      $txt = $txt -replace '(\/(?:js|css)\/[^\s"?]+)\?v=[^"]*', "`$1?v=$vTag"
      $txt = [regex]::Replace($txt, '(?s)<div id="appBuildVersion"[^>]*>.*?</div>', $badge)
      [System.IO.File]::WriteAllText($fullPath, $txt, $utf8)
    }
    $msg = "Footer et ?v=$vTag mis à jour en UTF-8 sans BOM."
    $msg | Set-Clipboard
    Write-Output $msg
  }
  
  ```

* **Déployer via Git (déploiement continu Cloudflare Pages) :**

  ```
  & {
    Set-Location C:\Users\Thoma\Documents\qcm-app
    git add .
    git commit -m "Mise a jour application QCM & Parcours"
    $out = (git push origin main 2>&1 | Out-String).Trim()
    $out | Set-Clipboard
    Write-Output $out
  }
  
  ```

## 6. Pistes d'Évolution & Roadmap Prioritaire

### 6.1 Côté Enseignant (Gain de temps, Pilotage & Sécurité)

1. **Synchronisation SQL à la demande plutôt qu'à chaque requête (`functions/api/resultats.js`) :**

   * Déclencher `synchroniserCopiesDepuisSuiviDirect()` uniquement lors de la clôture d'une séance (`seances.js`) ou via un bouton manuel **« Synchroniser les copies manquantes »** pour accélérer l'ouverture des résultats.

2. **Gestion manuelle des bonus dans la fiche classe (`public/js/prof/classes.js`) :**

   * Ajouter une colonne **Cagnotte Bonus** (`solde_bonus`) avec des boutons rapides **`+25`** / **`-25`** face à chaque élève afin de valoriser l'oral, l'entraide ou la tenue de classe directement depuis le bureau.

3. **Clonage & programmation groupée de séances (`public/js/prof/seances.js`) :**

   * Ajouter un bouton **« Dupliquer vers une autre classe »** pour éviter de ressaisir le QCM/Parcours, le créneau et les paramètres lors d'une même séance sur plusieurs groupes.

4. **Extension du bilan « Top 3 des erreurs » (`public/js/prof/bilan_seance.js`) :**

   * Étendre l'agrégation des erreurs fréquentes à l'onglet Analyse (`analyse.js`) sur plusieurs séances d'une même classe.

5. **Sécurité des sessions (`functions/api/auth.js`) :**

   * Remplacer le stockage simple de l'ID professeur côté client par un jeton signé (**HMAC / JWT** avec expiration) dans un cookie `HttpOnly` ou un en-tête `Authorization`.

6. **Distinguer visuellement Parcours et QCM dans l'onglet Séances (`public/js/prof/seances.js`) :**

   * Ajouter un préfixe `[🎓 Parcours]` / `[📝 QCM]` dans le menu déroulant de création de séance (`selectSeanceQcm`).

### 6.2 Côté Élève (Autonomie, Engagement & Accessibilité)

1. **Mode « Révision ciblée / Mes erreurs » (`public/index.html`) :**

   * Permettre à l'élève de relancer un mini-quiz d'entraînement généré uniquement à partir des questions ratées lors de ses évaluations précédentes, sans impact sur sa note Pronote.

2. **Aménagements PAP renforcés (`public/index.html` & `public/js/eleve/parcours_grains.js`) :**

   * Pour les élèves marqués `est_pap = 1`, proposer un **tiers-temps visuel**, une option **lecture vocale** (`speechSynthesis`) des consignes et capsules, ainsi qu'un **mode police espacée / contraste doux (dyslexie)**.

3. **Utilisation des bonus directement dans le Cahier de texte (`public/index.html`) :**

   * Afficher le bouton **`⭐ +1 pt (100 bonus)`** directement sur la carte du devoir dans le cahier de texte.

4. **Feedback de progression & paliers de compétences :**

   * Afficher une bannière de félicitations dédiée lorsqu'une soumission fait passer une compétence au palier supérieur (ex. *Argent → Or*).