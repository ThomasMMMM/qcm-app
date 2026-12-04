# Descriptif Technique Exhaustif — Application Web QCM & Parcours (PSE / Lycée Professionnel)

Ce document constitue le référentiel technique complet de l'application QCM & Parcours d'apprentissage (architecture des fichiers, routes API, schéma intégral des 16 tables de la base de données Cloudflare D1, fonctionnalités déployées et pistes d'évolution). Il permet de reprendre immédiatement le développement dans une nouvelle session ou avec une autre IA sans perte de contexte.

## 1. Infrastructure & Déploiement

* **Dépôt Git :** `https://github.com/ThomasMMMM/qcm-app.git` (branche `main`)
* **Hébergement Frontend & Backend :** Cloudflare Pages + Cloudflare Pages Functions (déploiement continu automatique à chaque `git push origin main`).
* **Plan Cloudflare :** Workers Paid (limites D1 étendues : 25 milliards de lectures/mois et 50 millions d'écritures/mois).
* **Base de données distante :** Cloudflare D1
  * **Nom de la base :** `qcm-db`
  * **UUID :** `6d01ac01-53aa-4b85-a031-9404ea3352ff`
* **Stack :** HTML5, CSS3, JavaScript Vanilla (ES6+), SQLite (D1), Wrangler CLI (`v4.158.0+`).

## 2. Arborescence Complète du Projet

```text
qcm-app/
├── .gitignore
├── package.json
├── package-lock.json
├── wrangler.toml                                       # Configuration Cloudflare Pages & binding D1 (qcm-db)
├── schema.sql                                          # Schéma initial historique (remplacé par la base D1 distante)
├── update.ps1                                          # Script utilitaire PowerShell de mise à jour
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
│       ├── import_pronote.js                             # Importation des listes d'élèves / classes depuis un export Pronote
│       ├── lecteur.js                                  # API de lecture/présentation autonome de capsules ou fiches
│       ├── prof_quiz.js                                # Gestion rapide de sessions quiz côté enseignant
│       ├── resultats.js                                # Récupération/filtrage des copies (GET), marquage d'export Pronote (POST) et acquittement alertes bonus
│       ├── seances.js                                  # Création, planification, gestion des absences (toggle_absent) et clôture avec 0 auto
│       ├── soumettre.js                                # Enregistrement d'une copie/parcours dans resultats_qcm (note brute + proportionnelle + éval finale + crédit bonus)
│       ├── suivi_classes.js                            # Suivi longitudinal des résultats par classe
│       ├── suivi_direct.js                             # Suivi temps réel de la classe (GET état complet / POST pings élèves & sorties)
│       └── valider_reponse.js                          # Validation côté serveur d'une réponse élève en cours de QCM
│
└── public/
    ├── _headers                                        # Directives anti-cache Cloudflare Pages (/index.html, /prof.html, /js/*)
    ├── index.html                                      # Interface Élève complète (cagnotte bonus, parcours en grains, QCM, cahier de texte, fiches, compétences)
    ├── lecteur.html                                    # Visionneuse autonome de ressources pédagogiques
    ├── prof.html                                       # Tableau de bord Enseignant (menu latéral avec Banque QCM + Banque Parcours séparées, alertes bonus, Pronote)
    ├── robots.txt
    ├── css/
    │   ├── commun.css                                  # Styles partagés (typographie, boutons, cartes, modales)
    │   └── prof.css                                    # Styles spécifiques au tableau de bord enseignant
    └── js/
        ├── eleve/
        │   └── parcours_grains.js                      # Moteur complet des parcours d'apprentissage en grains JSON v2 côté élève (capsules, grains bonus, éval finale)
        └── prof/
            ├── analyse.js                              # Tableau de bord analytique (matrice Élèves × Compétences, suivi PAP)
            ├── auth.js                                 # Session enseignant, navigation sidebar, KPIs accueil (compteurs distincts Banque QCM / Banque Parcours)
            ├── banque.js                               # Import XML Moodle/Pronote & JSON v2, séparation tableaux Banque QCM / Banque Parcours, modale d'édition complète
            ├── classes.js                              # Gestion des classes, élèves, PAP, codes individuels, import Pronote et matières par classe
            ├── export_pronote.js                       # Modale d'export Pronote (presse-papier / CSV, colonne Éval. finale, verrouillage auto des notes exportées)
            ├── fiches.js                               # Gestion des matières, éditeur de compétences par matière et fiches de synthèse HTML
            ├── resultats.js                            # Tableau des copies (badge +1 pt bonus, bandeau d'alerte bonus élève, filtre copies non exportées)
            ├── seances.js                              # Planification, pilotage des séances actives et modale de Suivi en direct + Absences
            └── simulateur.js                           # Mode simulation permettant à l'enseignant de tester un QCM ou un Parcours comme un élève
```

## 3. Schéma Intégral de la Base de Données D1 (`qcm-db`)

La base distante `qcm-db` comporte **16 tables** actives. Les tables et colonnes ajoutées lors des dernières évolutions (parcours en grains, cagnotte bonus élève, alertes Pronote) sont intégrées ci-dessous.

### 3.1 Utilisateurs, Classes et Matières

#### `professeurs`
```sql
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
```sql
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
```sql
CREATE TABLE professeurs_classes (
  prof_id INTEGER NOT NULL REFERENCES professeurs(id),
  classe_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  PRIMARY KEY (prof_id, classe_id)
);
```

#### `eleves`
```sql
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
```sql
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
```sql
CREATE TABLE matieres (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prof_id INTEGER,
  nom TEXT NOT NULL,
  date_creation DATETIME DEFAULT CURRENT_TIMESTAMP,
  competences_json TEXT DEFAULT NULL
);
```

#### `classes_matieres`
```sql
CREATE TABLE classes_matieres (
  classe_id INTEGER NOT NULL,
  matiere_id INTEGER NOT NULL,
  PRIMARY KEY (classe_id, matiere_id)
);
```

### 3.2 Contenus Pédagogiques (Banque QCM, Banque Parcours & Fiches Synthèse)

#### `qcm_banque`
Stocke à la fois les QCM classiques (tableau JSON de questions) et les Parcours d'apprentissage en grains (`data_json` contenant `"type": "parcours_grains"`).
```sql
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
```sql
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
```sql
CREATE TABLE seances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code_session TEXT UNIQUE NOT NULL,
  prof_id INTEGER NOT NULL REFERENCES professeurs(id),
  qcm_id INTEGER NOT NULL REFERENCES qcm_banque(id),
  classe_id INTEGER NOT NULL REFERENCES classes(id),
  actif INTEGER DEFAULT 1,
  date_creation DATETIME DEFAULT CURRENT_TIMESTAMP,
  date_seance TEXT,
  horaire_seance TEXT
);
```

#### `suivi_direct` *(Télémétrie temps réel en classe)*
Enregistre en temps réel la progression question par question (`reponses_json`), la question courante, le score provisoire et le statut d'écran (`hors_ecran`, `nb_sorties`, `duree_sorties_sec`) de chaque élève pendant la passation.
```sql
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
```sql
CREATE TABLE absences_seances (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seance_id INTEGER NOT NULL,
  eleve_id INTEGER NOT NULL,
  UNIQUE(seance_id, eleve_id)
);
```

#### `sorties_ecran`
Journal global des pertes de focus (`page_masquee` / `retour_qcm`).
```sql
CREATE TABLE sorties_ecran (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  eleve_id TEXT,
  type_evenement TEXT,
  horodatage DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

#### `resultats_qcm` *(Table principale des copies et notes)*
```sql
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

### 4.1 Parcours d'Apprentissage en Grains (`JSON v2`) & Séparation des Banques
* **Architecture JSON v2 (`type: "parcours_grains"`) :**
  * Un parcours est structuré en grains progressifs (`grains[]`), chacun comportant une capsule pédagogique HTML (`capsule_html`), une synthèse éclair (`synthese_flash`) et des questions interactives (`multichoice`, `matching`, `cloze`, `ordering`).
  * **Types de grains :**
    * **Grains obligatoires / d'apprentissage :** constituent la note principale d'apprentissage (`note / 20`).
    * **Grains bonus (`est_bonus: true`) :** approfondissement culturel ou écologique ; n'altèrent pas la note d'apprentissage mais créditent la cagnotte bonus de l'élève (+25 bonus).
    * **Grain d'évaluation finale (`est_eval_finale: true`) :** génère une note dédiée (`note_eval_finale`) affichée dans une colonne séparée lors de l'export Pronote.
* **Organisation de l'Espace Enseignant (`public/prof.html` + `banque.js`) :**
  * Le menu latéral sépare désormais **Banque QCM** (`#rubriqueBanque`, questionnaires XML/Moodle classiques) et **Banque Parcours** (`#rubriqueBanqueParcours`, parcours JSON v2), chacun avec son propre badge compteur dans le menu et son formulaire d'import dédié.
  * La modale d'édition permet de modifier les paramètres d'un parcours (mode libre/linéaire, seuil de réussite, second essai, coefficient), le statut de chaque grain, sa capsule HTML, sa synthèse éclair et ses questions.

### 4.2 Système Gamifié « Cagnotte Bonus Élève » & Alertes Pronote
* **Acquisition des bonus (`parcours_grains.js` + `functions/api/soumettre.js`) :**
  * Lorsqu'un élève réussit un grain bonus avec un score $\ge 75\%$, l'identifiant du grain est transmis dans `bonus_grains_valides`.
  * L'API crédite **+25 bonus** dans `eleves.solde_bonus`, protégé par la contrainte `UNIQUE(code_eleve, seance_id, grain_id)` dans `eleves_bonus_gains` (gain unique par grain et par séance).
* **Utilisation en autonomie (`public/index.html` + `functions/api/eleve_espace.js`) :**
  * L'élève visualise son solde en haut de son espace personnel (`⭐ Cagnotte : X bonus`).
  * Dans l'historique de ses devoirs passés, dès qu'il dispose d'au moins **100 bonus**, un bouton **`⭐ +1 pt (100 bonus)`** apparaît sur ses copies remplissant les conditions : note $< 20/20$, copie non encore exportée vers Pronote (`exporte_pronote = 0`) et aucun bonus déjà utilisé sur cette copie (`bonus_points_utilises = 0`, plafond de **+1 point par devoir**).
* **Synchronisation & Alerte Enseignant (`resultats.js` + `export_pronote.js`) :**
  * **Verrouillage automatique à l'export :** dès que l'enseignant clique sur *Copier dans le presse-papier* ou *Télécharger CSV Pronote*, toutes les copies affichées dans l'export sont automatiquement marquées `exporte_pronote = 1`, empêchant toute modification rétroactive par l'élève.
  * **Alerte visuelle immédiate :** si un élève utilise 100 bonus sur une copie non encore exportée, `bonus_notif_prof` passe à `1` et un bandeau d'alerte ambré s'affiche en haut de **Résultats & Copies** avec le bouton **`✓ Vu / Mis à jour sur Pronote`** pour acquitter la notification.

### 4.3 Types de Questions Supportés (QCM & Parcours)
L'application importe, simule (`public/js/prof/simulateur.js`), fait passer côté élève (`public/index.html` / `parcours_grains.js`) et corrige post-séance (`functions/api/eleve_copie.js`) **4 typologies de questions** :
1. **`multichoice` :** QCM à choix unique (`radio`) ou multiple (`checkbox`), avec fractions positives/négatives, feedbacks spécifiques par choix et images base64 intégrées.
2. **`matching` :** Appariement par listes déroulantes (`subquestions`).
3. **`cloze` (Texte à trous / Étapes d'analyse) :** Détection des balises Moodle `{1:MC:=Bonne~Fausse1~Fausse2}` et `{1:SA:=Réponse}`, rendu en menus déroulants ou champs texte pondérés.
4. **`ordering` (Mise en ordre / Procédure avec intrus) :** Interface tactile à deux zones avec boutons `▲`, `▼`, `✖` et pénalisation des distracteurs/intrus.

### 4.4 Suivi en Direct (`📡 Direct`), Absences & Clôture
* **Télémétrie temps réel (`suivi_direct.js` + `seances.js`) :** Rafraîchissement toutes les 4 secondes, KPIs en direct, radar de réussite `Q1..Qn` et détection des sorties d'écran (`visibilitychange` + `keepalive`).
* **Gestion des absents (`absences_seances`) & `0 / 20` automatique :** Les élèves cochés « Absent » sont exclus ; les présents sans copie rendue reçoivent automatiquement `0 / 20` à la clôture (`🔒 Fermer`).

## 5. Pistes d'Évolution & Points d'Attention

1. **Distinguer visuellement Parcours et QCM dans l'onglet Séances (`public/js/prof/seances.js`) :**
   * Ajouter un filtre ou un badge `[🎓 Parcours]` / `[📝 QCM]` dans le menu déroulant de création de séance (`selectSeanceQcm`) et ajouter une 6e tuile KPI « Parcours en banque » sur la vue d'ensemble (`prof.html`).
2. **Application des bonus depuis le Cahier de texte élève (`public/index.html`) :**
   * Proposer également le bouton `⭐ +1 pt (100 bonus)` directement dans la vue **Cahier de texte** de l'élève en plus de son tableau d'historique des notes.
3. **Gestion manuelle de la cagnotte par l'enseignant (`public/js/prof/classes.js`) :**
   * Afficher le solde `solde_bonus` de chaque élève dans le tableau de sa classe avec un bouton `+25` / `-25` permettant à l'enseignant d'accorder un bonus oral ou comportemental.
4. **Notification de nouveau badge de compétence débloqué (`public/index.html`) :**
   * Comparer le niveau de badge (Bronze, Argent, Or, Diamant) avant et après soumission pour afficher une félicitation dédiée lorsqu'un palier est franchi.

## 6. Commandes Utiles (PowerShell / Wrangler)

* **Autoriser les scripts PowerShell sur la session courante :**
  ```powershell
  Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
  ```
* **Vérifier les soldes bonus et copies bonifiées dans D1 (`qcm-db`) :**
  ```powershell
  npx wrangler d1 execute qcm-db --remote --command "SELECT prenom, code_eleve, solde_bonus FROM eleves WHERE solde_bonus > 0 ORDER BY solde_bonus DESC;"
  npx wrangler d1 execute qcm-db --remote --command "SELECT id, nom, prenom, note, note_eval_finale, bonus_points_utilises, bonus_notif_prof, exporte_pronote FROM resultats_qcm ORDER BY id DESC LIMIT 15;"
  ```
* **Consulter les parcours en grains enregistrés dans `qcm_banque` :**
  ```powershell
  npx wrangler d1 execute qcm-db --remote --command "SELECT id, titre, matiere_id, competence_code, date_creation FROM qcm_banque WHERE data_json LIKE '%parcours_grains%' ORDER BY id DESC;"
  ```
* **Déployer les modifications sur Cloudflare Pages :**
  ```powershell
  git add .
  git commit -m "Message explicite"
  git push origin main
  ```