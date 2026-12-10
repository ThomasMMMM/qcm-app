# Guide de cadrage — Parcours d'apprentissage en grains (JSON v2)

## 1. Objectif pédagogique et architecture déployée

Ce document définit le format **Parcours en Grains (v2)** intégré à l'application `qcm-app` pour les élèves de lycée professionnel (2de / 1re / Terminale Bac Pro — PSE, ASSP, hygiène, prévention des risques, co-intervention).

Chaque séquence découpée en grains repose sur une **boucle cognitive en 4 temps** par notion :

1. **Amorce flash** : question d'accroche rapide avec feedback immédiat.

2. **Capsule ressource** : mini-cours structuré en HTML court, aéré et compatible avec le mode **Confort Dys** et la **synthèse vocale**.

3. **Exercices progressifs** : **au moins 5 questions variées par grain** mobilisant les **4 formats de questions** (`multichoice`, `matching`, `cloze`, `ordering`), avec **indice d'étayage** et **second essai** en mode apprentissage.

4. **Synthèse éclair** : 1 à 2 phrases clés à retenir et calcul automatique de la note du grain sur 20.

### Fichiers techniques en production

* **Import, normalisation et édition enseignant :** `public/js/prof/banque.js`, `functions/api/banque.js`, `public/prof.html`

* **Pilotage multi-séances et suivi en direct :** `functions/api/seances.js` (colonne `config_grains_json`), `functions/api/suivi_direct.js`, `public/js/prof/seances.js`

* **Lecteur élève interactif et filtrage PAP :** `functions/api/eleve_quiz.js`, `public/js/eleve/parcours_grains.js`, `public/index.html`

## 2. Règles de conception pédagogique et docimologique

* **Découpage :** 3 à 6 grains cohérents par séquence (hors évaluation finale et grain bonus).

* **Volume et diversité obligatoires :**

  * **Minimum 5 questions par grain** (`grain.questions.length >= 5`), sur tous les grains sans exception.

  * **Minimum 5 propositions de réponse par QCM (`multichoice`)** (`answers.length >= 5`).

  * **Diversité complète des formats :** chaque parcours doit obligatoirement proposer les **4 typologies de questions** (`multichoice`, `matching`, `cloze` et `ordering`).

* **Niveau d'exigence cognitive approfondi et rigueur docimologique (OBLIGATOIRE) :**

  * **Niveau Bac Pro exigeant / pré-post-bac :** viser une maîtrise approfondie et nuancée des savoirs (référentiels officiels, textes réglementaires précis, données chiffrées réalistes, protocoles professionnels complets) plutôt qu'un simple survol déclaratif.

  * **Zéro question triviale ou de simple bon sens :** proscrire absolument les questions auxquelles un élève peut répondre sans avoir étudié la capsule, ainsi que les distracteurs absurdes, hors sujet ou caricaturaux.

  * **Distracteurs haute crédibilité (pièges professionnels réalistes) :** chaque mauvaise réponse doit reposer sur une erreur fréquente de terrain, une confusion réglementaire ou anatomique réelle, une inversion de niveau hiérarchique, ou une erreur de calcul plausible (ex. : mauvaise base de pourcentage, inversion numérateur/dénominateur).

  * **Raisonnement multi-étapes et transferts :** privilégier les études de cas complexes, le croisement de plusieurs paramètres (ex. : croiser une donnée statistique avec une priorité de prévention, ou adapter un protocole à un cas particulier) et la distinction fine entre notions proches.

  * **Proportion élevée de compétences supérieures (`C2` à `C5`) :** limiter les questions de simple repérage (`C1`) à **20-25 % maximum** par grain ; consacrer au moins **75 %** des questions à l'analyse (`C2`), l'explication de mécanismes (`C3`), la résolution de situations-problèmes (`C4`) et l'argumentation multicritère (`C5`).

* **Équilibrage docimologique :** aucune citation externe, longueur homogène entre bonnes réponses et distracteurs (ratio max 2,4).

* **Différenciation PAP :** `est_essentielle: true` sur les questions fondamentales (70-75 % du total), `false` sur l'approfondissement.

* **Compétences & étayage :** `competence_code` (`C1` à `C5`) et `indice_etayage` guidant méthodologiquement sans jamais dévoiler la réponse.

## 3. Schéma JSON v2.1 exact attendu par le lecteur (`parcours_grains.js`)

> **Règle critique :** Le lecteur élève (`public/js/eleve/parcours_grains.js`) attend strictement les noms de clés ci-dessous. Ne jamais utiliser d'anciens alias (`options` sur `multichoice`, `paires` sur `matching`, `etapes` sur `ordering`).

```json
{
  "version": 2,
  "type": "parcours_grains",
  "titre": "Module XX — Titre du module",
  "matiere_suggeree": "PSE",
  "niveau": "Bac Pro",
  "parametres": {
    "mode_defaut": "apprentissage",
    "seuil_reussite_grain": 60,
    "autoriser_second_essai": true,
    "coeff_second_essai": 1.0,
    "notation_par_grain": true,
    "noter_uniquement_grains_actifs": true,
    "notation_sur": 20
  },
  "introduction": {
    "situation_declenchante": "<div style=\"...\">Situation déclenchante...</div>",
    "objectifs": ["Objectif 1", "Objectif 2", "Objectif 3"],
    "analyse_situation": {
      "outil": "Analyse méthodologique C2",
      "consigne": "Analyse la situation à l'aide de la méthode QQOQCP :",
      "synthese_problematique": "Question problématique centrale ?",
      "questions": [
        {
          "enonce": "<strong>1. QUI et QUOI ?</strong>",
          "single": true,
          "answers": [
            { "text": "Distracteur plausible A", "fraction": 0 },
            { "text": "Bonne réponse", "fraction": 100 },
            { "text": "Distracteur plausible B", "fraction": 0 },
            { "text": "Distracteur plausible C", "fraction": 0 },
            { "text": "Distracteur plausible D", "fraction": 0 }
          ],
          "explication": "Justification pédagogique."
        }
      ]
    }
  },
  "grains": [
    {
      "id": "grain_1",
      "titre": "1. Titre interrogatif du grain ?",
      "est_bonus": false,
      "statut_initial": "ouvert",
      "refaire_autorise": true,
      "amorce": {
        "enonce": "Question flash d'accroche ?",
        "options": ["Choix A", "Choix B", "Choix C"],
        "correct": 1,
        "explication": "Explication courte."
      },
      "capsule_html": "<h3>Mini-cours structuré...</h3>",
      "questions": [],
      "synthese_flash": "À retenir + lien vers le grain suivant."
    }
  ]
}
```

## 4. Les 4 formats de questions et variantes anti-triche par élève

Chaque grain comporte **au moins 5 questions** (`grain.questions.length >= 5`), et chaque parcours mobilise obligatoirement les **4 formats** ci-dessous. Chaque objet de `grain.questions` porte obligatoirement : `id` (unique sur tout le parcours, ex. `grain_1_q1`), `type`, `title` (`""`), `enonce`, `points`, `competence_code` (`C1`..`C5`), `est_essentielle` (`true`/`false`), `indice_etayage`, `generalFeedback`.

1. **`multichoice` (QCM simple `single: true` ou multiple `single: false`) :**

   * Utiliser impérativement le tableau **`answers`** avec **au moins 5 propositions** calibrées en longueur (jamais `options`, jamais moins de 5 propositions) :

   ```json
   {
     "id": "grain_1_q1",
     "type": "multichoice",
     "title": "",
     "single": true,
     "points": 1,
     "competence_code": "C2",
     "est_essentielle": true,
     "enonce": "<p>Question...</p>",
     "indice_etayage": "Indice...",
     "generalFeedback": "Bilan...",
     "answers": [
       { "text": "Distracteur 1 (techniquement crédible)", "fraction": 0, "feedback": "Pourquoi faux" },
       { "text": "Bonne réponse (longueur équilibrée)", "fraction": 100, "feedback": "Pourquoi exact" },
       { "text": "Distracteur 2 (techniquement crédible)", "fraction": 0, "feedback": "Pourquoi faux" },
       { "text": "Distracteur 3 (techniquement crédible)", "fraction": 0, "feedback": "Pourquoi faux" },
       { "text": "Distracteur 4 (techniquement crédible)", "fraction": 0, "feedback": "Pourquoi faux" }
     ]
   }
   ```

   *(En choix multiple `single: false` à deux bonnes réponses : `fraction: 50` pour les bonnes et `fraction: -50` pour les mauvaises.)*

2. **`matching` (Appariement) :**

   * Utiliser impérativement le tableau **`subquestions`** avec `{ "question": "...", "answer": "..." }` (jamais `paires`).

3. **`cloze` (Texte à trous avec menus déroulants) :**

   * Utiliser impérativement **`enonce_template`** contenant les marqueurs `[[CLOZE_STEP_0]]`, `[[CLOZE_STEP_1]]`... **ET** le tableau **`etapes`** (ne jamais répéter `enonce` au-dessus des menus).

   * **Règle critique sur `etapes[].options` :** chaque élément du tableau `options` doit impérativement être une **chaîne de caractères simple** (`"options": ["Choix A", "Choix B", "Choix C"]`), et **jamais** un objet `{ text, correct, feedback }` (sinon le menu déroulant affiche `[object Object]`).

4. **`ordering` (Remise en ordre chronologique avec intrus) :**

   * Utiliser impérativement le tableau **`items`** (`{ "id": 1001, "text": "...", "ordre": 1, "distracteur": false, "feedback": "..." }`, jamais `etapes`).

   * **Règle critique d'unicité des identifiants (`id`) :** les `id` des éléments de `items` doivent être **globalement uniques sur l'ensemble du parcours** (ex. numérotation continue `1001`, `1002`, `1003`... à travers tous les grains, sans jamais réinitialiser à `0` d'un grain à l'autre) et varier la position des exercices `ordering` entre deux grains consécutifs afin d'éviter toute collision d'état dans le lecteur élève.

5. **Dispositif anti-triche déterministe par élève (`variantes` + `code_eleve`) :**

   * Le moteur (`individualiserParcoursPourEleve` dans `parcours_grains.js`) calcule un hachage FNV-1a sur `code_eleve + grain.id + indexQuestion`.

   * Chaque question peut intégrer un tableau optionnel **`"variantes": [ { "enonce": "...", "answers": [...], "indice_etayage": "...", "generalFeedback": "..." }, ... ]`** proposant 2 à 3 contextes professionnels ou valeurs différentes à compétences et points strictement identiques (ainsi que `amorces: [...]` pour varier l'accroche).

   * Le moteur mélange automatiquement et de manière reproductible par `code_eleve` l'ordre des réponses (`answers`, `subquestions`, `etapes[].options`, `items`).

   * En mode test enseignant, le bandeau **Aperçu anti-triche (Élève A / Élève B / Élève C)** permet de contrôler chaque variante d'un clic.

## 5. Design pédagogique des capsules (`capsule_html`), schémas animés et repères mnémotechniques

### 5.1 Principe de sobriété de l'interface

* **Zéro animation sur l'interface du lecteur :** les cartes de grains, boutons de navigation et transitions d'écran restent strictement statiques pour ne pas perturber les élèves à besoins éducatifs particuliers (DYS / troubles de l'attention).

* **Animations réservées au contenu du cours :** les animations sont utilisées **uniquement** dans `capsule_html` pour illustrer un phénomène scientifique, physiologique, biomécanique ou technique en action (flux sanguin, contraction, propagation d'un agent infectieux, cercle de Sinner, gestes et postures).

### 5.2 Repères mnémotechniques standardisés (charte visuelle)

Chaque `capsule_html` structure l'essentiel du cours autour de **3 encarts visuels constants** (inline CSS autonomes, compatibles mobile et mode Confort Dys) :

1. **⚙️ Mécanisme clé** (`background:#f8fafc; border-left:4px solid #0284c7; padding:10px 14px; border-radius:8px;`) : explique comment le phénomène fonctionne en 2 à 3 phrases courtes.

2. **🧠 À retenir + Moyen mnémotechnique** (`background:#f0fdf4; border-left:4px solid #16a34a; padding:10px 14px; border-radius:8px;`) : associe systématiquement un **acronyme ou repère mémo** (ex. `C-O-E`, `P-A-S`, `5M`) à 3 puces synthétiques.

3. **🛡️ Prévention / Sécurité** (`background:#fef2f2; border-left:4px solid #dc2626; padding:10px 14px; border-radius:8px;`) : relie la notion scientifique à une mesure de prévention concrète en milieu professionnel ou quotidien.

### 5.3 Règles techniques des schémas SVG animés dans `capsule_html`

* **100 % autonome, zéro dépendance externe :** aucun lien image externe ni vidéo YouTube ; tout schéma est embarqué en `<svg viewBox="...">` vectoriel et responsive (`style="max-width:100%; height:auto;"`).

* **Zéro `<script>` inline dans `capsule_html` :** pour garantir la compatibilité avec le lecteur de grains, l'export en document ressource global et le mode Confort Dys, les animations utilisent exclusivement **CSS `@keyframes`** (ex. `stroke-dashoffset` pour un flux d'O₂ ou d'influx nerveux, `opacity`/`transform` pour un cycle en étapes) et des balises natives `<details><summary>` pour les révélations interactives.

* **Fiabilité géométrique :** privilégier les schémas conceptuels clairs (flux, flèches directionnelles, zoom organe/cellule, jauges comparatives repos/effort, étapes numérotées) aux dessins anatomiques complexes susceptibles d'inversions gauche/droite.

## 6. Calibrage sur le référentiel et les épreuves nationales du Bac Pro PSE

### 6.1 Architecture type de l'épreuve ponctuelle (2 h — coeff. 1 — sans calculatrice)

* **Partie 1 — Thématiques A et B (10 points) :** croise systématiquement une problématique de **santé individuelle** (sommeil, alimentation, activité physique, addictions, IST/HPV) avec un enjeu **environnemental** (qualité de l'air/ozone, empreinte carbone des transports ou de l'alimentation, gestion de l'eau/énergie, bio-amplification, gaspillage alimentaire).

* **Partie 2 — Thématique C (10 points) :** repose sur une **situation professionnelle d'entreprise** mobilisant les démarches réglementaires, préventives et ergonomiques.

### 6.2 Invariants méthodologiques à entraîner dans les parcours

Chaque parcours doit intégrer les outils récurrents des sujets nationaux :

1. **Analyse de situation (QQOQCP) et formulation de problématique** (questions 1.1 et 1.2 types).

2. **Exploitation de données chiffrées / graphiques** reliée à un **mécanisme physiologique ou écologique**.

3. **Distinction explicite mesures collectives vs gestes individuels éco-citoyens.**

4. **Approche par le risque (PAD + matrice Gravité × Probabilité = Priorité)** : identification de danger, situation dangereuse, événement déclencheur, dommage et justification de la priorité.

5. **Hiérarchisation des mesures de prévention :** suppression/réduction du risque → protection collective → protection individuelle (EPI) → formation/information.

6. **Outils et acteurs réglementaires :** DUERP (obligatoire dès 1 salarié, mise à jour annuelle ≥ 11 salariés, conservation 40 ans), CSE (≥ 11 / ≥ 50 salariés), SPST / médecine du travail (VIP, suivi renforcé) et procédures AT/MP (délais 24 h / 48 h / 15 jours, indemnisation CPAM).

7. **Démarche ergonomique (Module C11) :** schéma de compréhension (déterminants opérateur/entreprise → travail prescrit / travail réel → effets opérateur/entreprise) et formulation d'hypothèse causale.

### 6.3 Paires de notions à ne pas confondre (repérées par `/` dans le BO)

Les exercices (`matching`, `cloze` et distracteurs de QCM) doivent explicitement faire distinguer les paires sensibles du programme :

* **Santé & Environnement :** *aiguë / chronique*, *prévention primaire / secondaire*, *énergie renouvelable / non renouvelable*, *énergie épuisable / non épuisable*, *qualité microbiologique / qualité chimique*, *DLC / DDM*.

* **Prévention professionnelle :** *danger / risque*, *travail prescrit / travail réel*, *activité / tâche*, *accident du travail / accident de trajet / accident de mission*, *responsabilité civile / responsabilité pénale*, *prestation en nature / prestation en espèces*, *protection collective / protection individuelle*.

### 6.4 Alignement des compétences `C1` à `C5` sur les verbes d'action de l'examen

* **`C1` (Traiter l'information — *Relever, Identifier, Repérer*) :** questions de repérage rapide dans un document ou le mini-cours.

* **`C2` (Appliquer une démarche d'analyse — *Analyser, Mettre en relation*) :** exercices `matching` ou `ordering` sur le PAD, la démarche SST (Protéger, Examiner, Faire alerter, Secourir), la déclaration AT/MP ou le schéma ergonomique.

* **`C3` (Expliquer un phénomène / une règle — *Expliquer, Caractériser*) :** exercices `cloze` reconstituant l'enchaînement *cause → mécanisme biologique ou réglementaire → conséquence*.

* **`C4` (Proposer une solution — *Proposer, Sélectionner*) :** choix d'une mesure de prévention adaptée au niveau hiérarchique demandé.

* **`C5` (Argumenter un choix — *Argumenter, Justifier*) :** justification appuyée sur au moins deux critères objectifs (efficacité collective, faisabilité, données chiffrées).

## 7. Démarche inductive : situation déclenchante, fil conducteur, évaluation finale et ouverture

### 7.1 Écran d'accueil (`introduction` au niveau racine du JSON v2)

Chaque parcours débute par un bloc `introduction` :

* `situation_declenchante` : histoire concrète d'un jeune en formation professionnelle ou d'un salarié confronté à un problème réel.

* `objectifs` : 3 objectifs formulés avec des verbes d'action clairs.

* `duree_estimee` : repère temporel rassurant (ex. `15 à 20 min`).

* `enjeu_examen` : lien explicite avec les compétences évaluées à l'épreuve ponctuelle de Bac Pro.

### 7.2 Fil conducteur narratif entre les grains

* **Titres interrogatifs :** formuler les titres des grains sous forme de questions concrètes.

* **Transitions :** terminer chaque `synthese_flash` par une courte phrase annonçant le lien logique avec le grain suivant.

### 7.3 Grain final de réinvestissement (`est_grain_synthese_finale: true`)

Le dernier grain d'apprentissage du tronc commun ramène obligatoirement à la **situation déclenchante de départ** et place l'élève en posture d'acteur (`C2`, `C4`, `C5`).

### 7.4 Grain d'évaluation finale des acquis (`est_eval_finale: true`)

Juste après les grains d'apprentissage du tronc commun et **avant** le grain bonus, chaque parcours intègre un **grain d'évaluation sommative** (`"est_eval_finale": true`) :

* **Position et visibilité :** avant-dernière position du tableau `grains` (juste avant le grain bonus), avec `"statut_initial": "ouvert"` et `"refaire_autorise": false` (**seul grain** où `refaire_autorise` vaut `false`).

* **Conditions d'évaluation réalistes :** pas de capsule de cours (`capsule_html` limité à une consigne d'examen), pas d'indice d'étayage ni de second essai (`"indice_etayage": ""`), **5 à 20 questions de synthèse** (selon la demande enseignant) avec des **`variantes` anti-triche** obligatoires.

* **Autonomie totale des énoncés (RÈGLE CRITIQUE) :** dans le grain d'évaluation finale (`est_eval_finale: true`), l'élève ne peut plus consulter les capsules précédentes ni les fiches papier de cours/TD. Il est donc **strictement interdit** de renvoyer à un document externe ou inaccessible dans les énoncés, options ou corrections visibles avant réponse (ex. proscrire *"selon le Doc 1"*, *"d'après l'Activité 2"*, *"comme vu dans le TD 38"*, *"dans le grain précédent"*). Chaque question doit être **100 % autonome** et fournir dans son énoncé toutes les données contextuelles ou chiffrées nécessaires pour répondre.

* **Export Pronote dédié (`note_eval_finale`) :** le moteur `parcours_grains.js` calcule automatiquement la note sur 20 de ce grain et l'enregistre dans `resultats_qcm.note_eval_finale`.

### 7.5 Règle stricte anti-biais de positionnement (mélange obligatoire des réponses)

* **Aucun indice dans les titres :** `analyse_situation.outil` doit rester générique (`"Analyse méthodologique C2"`).

* **Interdiction absolue** de placer systématiquement la ou les bonnes réponses en première position dans `answers`. Varier aléatoirement la position (2e, 3e, 4e ou 5e position).

### 7.6 Cartographie SVG et Fiche « Cours complet » (`document_html`)

* **Cartographie détaillée :** tracer des contours détaillés avec une légende claire et contrastée lorsque pertinent.

* **Cours complet accessible depuis le lecteur :** chaque parcours est accompagné de sa fiche de synthèse structurée (`document_html` en base D1).

### 7.7 Grain final « 🌟 Pour aller plus loin » (`est_bonus: true`, +2 pts bonus)

* Placé en toute dernière position du tableau `grains` (après `est_eval_finale: true`) avec `"est_bonus": true` et `"refaire_autorise": true`, comportant **au moins 5 questions**, un contenu citoyen/ouverture et une **Sélection culturelle (Filmographie, BDgraphie, Bibliographie)**.

## 8. Schéma exact de la base de données Cloudflare D1 (`qcm_banque`)

> **Interdiction absolue :** Ne jamais inventer de colonnes comme `matiere` ou `niveau` dans `INSERT INTO qcm_banque`.
> **Limite Cloudflare D1 :** Chaque instruction SQL dans un fichier `.sql` exécuté via `wrangler d1 execute` doit peser **moins de 100 Ko** (`SQLITE_TOOBIG`). Pour les modules volumineux (images/SVG), découper l'injection de `data_json` en segments de 40 à 60 Ko via `SET data_json = data_json || '...'`.

| Colonne SQL | Type | Obligatoire | Valeur / Règle |
| --- | --- | --- | --- |
| `prof_id` | INTEGER | Oui | `1` (ou l'ID du prof ciblé) |
| `titre` | TEXT | Oui | Titre complet du module |
| `matiere_id` | INTEGER | Oui | Identifiant numérique de la matière |
| `data_json` | TEXT | Oui | Chaîne JSON sérialisée du parcours (`version: 2`, `type: "parcours_grains"`) |
| `document_html` | TEXT | Oui | Fiche de synthèse autonome « Cours complet » (HTML mobile-friendly, sans liens externes) |

## 9. Matrice anti-erreurs (clés exactes attendues par `parcours_grains.js`)

| Emplacement | Clé JSON obligatoire | Clés interdites (anciens formats) | Structure minimale exigée |
| --- | --- | --- | --- |
| **Accueil situation** | `introduction.situation_declenchante` | `situation`, `situation_html`, `contexte` | Chaîne HTML non vide décrivant le contexte professionnel |
| **Analyse QQOQCP** | `introduction.analyse_situation.questions` | `etapes`, `items` | Tableau d'objets `{ enonce, single: true, answers: [...], explication }` (**≥ 5** propositions dans `answers`) |
| **Volume & diversité** | `grain.questions` (≥ 5 par grain) | Moins de 5 questions / typologie manquante | **≥ 5 questions par grain** (avec `id` unique sur tout le parcours) et présence des **4 formats** (`multichoice`, `matching`, `cloze`, `ordering`) |
| **QCM (`multichoice`)** | `answers` | `options`, `choices`, `reponses` | **Au moins 5 objets** `{ text, fraction, feedback }` équilibrés en longueur (jamais 3) |
| **Appariement (`matching`)** | `subquestions` | `paires`, `pairs`, `items` | Tableau d'objets `{ question, answer }` (3 à 5 paires) |
| **Texte à trous (`cloze`)** | `enonce_template` + `etapes` | `enonce` seul ; objets dans `etapes[].options` | `enonce_template` avec `[[CLOZE_STEP_0]]`... + `etapes: [{ index, mode: "select", poids, bonne_reponse, options: ["Choix A", "Choix B", ...] }]` (**chaînes de caractères uniquement** dans `options`) |
| **Chronologie (`ordering`)** | `items` | `etapes`, `steps` ; `id` dupliqués | Tableau d'objets `{ id, text, ordre, distracteur, feedback }` avec **1 intrus** (`distracteur: true, ordre: 0`) et des **`id` globalement uniques sur tout le parcours** |
| **Anti-triche élève** | `variantes` | `variants` | Tableau de 2 à 3 variantes de même `type`, `points` et `competence_code` |
| **Option refaire** | `refaire_autorise: true` | `refaire_autorise: false` sur grain d'apprentissage | `true` sur tous les grains d'apprentissage et bonus ; `false` **uniquement** sur `est_eval_finale: true` |
| **Évaluation finale** | `est_eval_finale: true` | `eval_finale: true`, `is_final: true` ; renvois à des documents externes | Avant-dernier grain, `refaire_autorise: false`, 5 à 20 questions bilan **100 % autonomes** (sans renvoi à *Doc X*, *TD X*, *Activité X* ou capsule) avec `variantes`, alimente `note_eval_finale` |
| **Grain final bonus** | `est_bonus: true` | `bonus: true` | Dernier grain, `statut_initial: "ouvert"`, `refaire_autorise: true`, ≥ 5 questions, +2 points max + Sélection culturelle |

## 10. Contrôle qualité bloquant avant déploiement D1 (Script de pré-vol Node.js)

Lors de la création d'un nouveau module, **exécuter systématiquement ce validateur** avant toute requête SQL `INSERT` ou `UPDATE` :

```javascript
function validerParcoursAvantD1(parcours, documentHtml) {
  const erreurs = [];
  const brut = JSON.stringify(parcours) + (documentHtml || "");

  // 1. Zéro balise parasite ou lien externe
  if (/\[cite/i.test(brut)) erreurs.push("Balise parasite [cite...] détectée.");
  if (/<a\s+href=/i.test(brut)) erreurs.push("Lien externe <a href=...> interdit.");

  // 2. Introduction et situation déclenchante
  if (!parcours.introduction || typeof parcours.introduction.situation_declenchante !== "string" || parcours.introduction.situation_declenchante.trim().length < 30) {
    erreurs.push("introduction.situation_declenchante manquante ou trop courte.");
  }
  const introQs = parcours.introduction?.analyse_situation?.questions || [];
  if (introQs.length < 2) erreurs.push("introduction.analyse_situation.questions doit contenir au moins 2 questions QQOQCP.");
  introQs.forEach((q, idx) => {
    if (!Array.isArray(q.answers) || q.answers.length < 5) {
      erreurs.push(`Intro Q${idx + 1} : doit comporter au moins 5 propositions dans 'answers' (actuel : ${q.answers?.length || 0}).`);
    }
  });

  // 3. Vérification grain par grain (volume >= 5 questions, unicité des IDs, diversité des 4 types)
  if (!Array.isArray(parcours.grains) || parcours.grains.length < 4) {
    erreurs.push("Le parcours doit comporter au moins 4 grains (apprentissage + évaluation finale + bonus).");
  }

  const typesPresents = new Set();
  const questionIds = new Set();
  const orderingItemIds = new Set();
  const refDocRegex = /\b(doc(ument)?\s*\d+|td\s*\d+|activit[eé]\s*\d+|annexe\s*\d+|grain\s*(pr[eé]c[eé]dent|\d+)|capsule\s*(de\s*cours|pr[eé]c[eé]dente))\b/i;

  parcours.grains.forEach((g, gIdx) => {
    if (!g.id || !g.titre || !g.capsule_html) erreurs.push(`Grain ${gIdx + 1} : id, titre ou capsule_html manquant.`);
    if (g.est_eval_finale !== true && g.refaire_autorise !== true) {
      erreurs.push(`Grain ${g.id} : refaire_autorise doit être true sur tous les grains hors évaluation finale.`);
    }
    if (!Array.isArray(g.questions) || g.questions.length < 5) {
      erreurs.push(`Grain ${g.id} : doit comporter au moins 5 questions (actuel : ${g.questions?.length || 0}).`);
    }

    (g.questions || []).forEach((q, qIdx) => {
      typesPresents.add(q.type);
      const prefix = `${g.id} Q${qIdx + 1} (${q.type})`;
      if (!q.id) {
        erreurs.push(`${prefix} : propriété 'id' manquante sur la question.`);
      } else if (questionIds.has(q.id)) {
        erreurs.push(`${prefix} : identifiant de question dupliqué '${q.id}'.`);
      } else {
        questionIds.add(q.id);
      }
      if (!q.competence_code || typeof q.points !== "number") erreurs.push(`${prefix} : competence_code ou points manquant.`);

      const verifierBlocQuestion = (bloc, label) => {
        // Interdiction des renvois à des documents externes ou inaccessibles dans l'évaluation finale
        if (g.est_eval_finale === true) {
          const textesEleve = [
            bloc.enonce,
            bloc.enonce_template,
            ...(bloc.answers || []).map(a => a.text),
            ...(bloc.subquestions || []).flatMap(s => [s.question, s.answer]),
            ...(bloc.items || []).map(i => i.text)
          ].filter(Boolean).join(" ");
          const matchRef = textesEleve.match(refDocRegex);
          if (matchRef) {
            erreurs.push(`${label} : renvoi interdit à un support externe ou inaccessible dans l'évaluation finale ('${matchRef[0]}').`);
          }
        }

        if (bloc.type === "multichoice") {
          if (!Array.isArray(bloc.answers) || bloc.answers.length < 5) {
            erreurs.push(`${label} : multichoice doit avoir au moins 5 réponses dans 'answers' (actuel : ${bloc.answers?.length || 0}).`);
          } else {
            const bonnes = bloc.answers.filter(a => Number(a.fraction) > 0);
            if (bonnes.length === 0) erreurs.push(`${label} : aucune bonne réponse (fraction > 0).`);
            const lens = bloc.answers.map(a => String(a.text || "").length);
            const ratio = Math.max(...lens) / Math.max(1, Math.min(...lens));
            if (ratio > 2.4) erreurs.push(`${label} : déséquilibre de longueur détecté entre réponses (ratio ${ratio.toFixed(1)}).`);
          }
        } else if (bloc.type === "matching") {
          if (!Array.isArray(bloc.subquestions) || bloc.subquestions.length < 3) {
            erreurs.push(`${label} : matching doit utiliser 'subquestions' avec au moins 3 paires.`);
          }
        } else if (bloc.type === "cloze") {
          if (!bloc.enonce_template || !Array.isArray(bloc.etapes) || bloc.etapes.length < 1) {
            erreurs.push(`${label} : cloze doit utiliser 'enonce_template' et 'etapes'.`);
          } else {
            bloc.etapes.forEach((etape, eIdx) => {
              if (!bloc.enonce_template.includes(`[[CLOZE_STEP_${eIdx}]]`)) {
                erreurs.push(`${label} : marqueur [[CLOZE_STEP_${eIdx}]] absent de enonce_template.`);
              }
              if (!Array.isArray(etape.options) || etape.options.some(opt => typeof opt !== "string")) {
                erreurs.push(`${label} étape ${eIdx + 1} : etapes[].options doit contenir uniquement des chaînes de caractères (string), jamais d'objets.`);
              }
            });
          }
        } else if (bloc.type === "ordering") {
          if (!Array.isArray(bloc.items) || bloc.items.length < 4) {
            erreurs.push(`${label} : ordering doit utiliser 'items' avec au moins 4 éléments (dont 1 distracteur).`);
          } else {
            bloc.items.forEach((it, itIdx) => {
              if (it.id === undefined || it.id === null) {
                erreurs.push(`${label} item ${itIdx + 1} : propriété 'id' manquante.`);
              } else if (orderingItemIds.has(it.id)) {
                erreurs.push(`${label} item ${itIdx + 1} : identifiant d'item ordering dupliqué (${it.id}). Chaque item doit avoir un id unique sur tout le parcours.`);
              } else {
                orderingItemIds.add(it.id);
              }
            });
          }
        } else {
          erreurs.push(`${label} : type inconnu '${bloc.type}'.`);
        }
      };

      verifierBlocQuestion(q, prefix);
      if (Array.isArray(q.variantes)) {
        q.variantes.forEach((v, vIdx) => {
          verifierBlocQuestion(Object.assign({}, q, v), `${prefix} variante ${vIdx + 1}`);
        });
      }
    });
  });

  ["multichoice", "matching", "cloze", "ordering"].forEach(typeReq => {
    if (!typesPresents.has(typeReq)) {
      erreurs.push(`Typologie manquante : le parcours doit obligatoirement inclure au moins une question de type '${typeReq}'.`);
    }
  });

  // 4. Grain d'évaluation finale (avant-dernier grain) et grain bonus (dernier grain)
  const avantDernier = parcours.grains[parcours.grains.length - 2];
  if (!avantDernier || avantDernier.est_eval_finale !== true) {
    erreurs.push("L'avant-dernier grain doit être un grain d'évaluation finale avec 'est_eval_finale: true'.");
  } else if (!Array.isArray(avantDernier.questions) || avantDernier.questions.length < 5) {
    erreurs.push("Le grain d'évaluation finale ('est_eval_finale: true') doit comporter au moins 5 questions de synthèse.");
  }

  const dernier = parcours.grains[parcours.grains.length - 1];
  if (!dernier || dernier.est_bonus !== true) {
    erreurs.push("Le dernier grain doit être un grain bonus avec 'est_bonus: true'.");
  }

  // 5. Fiche Cours complet
  if (!documentHtml || documentHtml.trim().length < 200) {
    erreurs.push("document_html (Cours complet) manquant ou trop court.");
  }

  if (erreurs.length > 0) {
    throw new Error("ÉCHEC DU CONTRÔLE QUALITÉ :\n - " + erreurs.join("\n - "));
  }
  console.log("✅ AUDIT QUALITÉ RÉUSSI : 0 erreur détectée.");
}
```

## 11. Prompt d'amorçage prêt à copier-coller (pour une nouvelle discussion ou une autre IA)

> Copie-colle le bloc ci-dessous au début d'une nouvelle conversation, accompagné de tes captures d'écran de manuel et du présent fichier `CADRAGE_CREATION_COURS_GRAINS.md` :

```text
Tu es un concepteur pédagogique expert en Bac Pro (PSE / ASSP / Entretien des locaux / Co-intervention) et développeur full-stack pour mon application qcm-app (lecteur public/js/eleve/parcours_grains.js + base Cloudflare D1 qcm-db).

RÈGLES IMPÉRATIVES À RESPECTER STRICTEMENT :
1. Lis intégralement le fichier de cadrage joint (CADRAGE_CREATION_COURS_GRAINS.md) avant de produire le moindre code.
2. Ne modifie JAMAIS les modules existants en base D1 (crée uniquement un nouveau module via INSERT INTO qcm_banque).
3. Utilise exclusivement les colonnes SQL existantes de qcm_banque : (prof_id, titre, matiere_id, data_json, document_html).
4. NIVEAU D'EXIGENCE APPROFONDI (OBLIGATOIRE) :
   - Calibre le contenu sur un niveau Bac Pro exigeant / pré-post-bac (maîtrise précise des référentiels, protocoles et données chiffrées).
   - Interdiction absolue des questions triviales, de simple bon sens ou à distracteurs caricaturaux : chaque distracteur doit être techniquement crédible (erreur de terrain réelle, confusion réglementaire/anatomique fréquente ou erreur de calcul plausible sans calculatrice).
   - Consacre au moins 75 % des questions aux compétences supérieures (C2 à C5 : analyse multi-étapes, croisement de critères, transfert sur cas pratiques, justification multicritère) et limite C1 à 20-25 % maximum.
5. Respecte les clés exactes, l'unicité des identifiants et les seuils obligatoires du schéma JSON v2.1 :
   - Accueil : introduction.situation_declenchante + introduction.analyse_situation.questions (QQOQCP, avec >= 5 propositions dans "answers").
   - Volume, unicité & diversité obligatoires : AU MOINS 5 questions par grain (sur tous les grains), chaque question portant un "id" unique sur tout le parcours (ex. "grain_1_q1"), AU MOINS 5 propositions calibrées en longueur par question QCM ("answers"), et mobilisation des 4 formats de questions (multichoice, matching, cloze, ordering) dans le parcours.
   - Option refaire : "refaire_autorise: true" obligatoire sur TOUS les grains d'apprentissage et le grain bonus ("refaire_autorise: false" uniquement sur le grain "est_eval_finale: true").
   - QCM (multichoice) : clé "answers" avec OBLIGATOIREMENT au moins 5 propositions calibrées en longueur (jamais 3), niveau approfondi exigeant, et des variantes anti-triche dans "variantes: [...]".
   - Appariement (matching) : clé "subquestions".
   - Texte à trous (cloze) : clés "enonce_template" (avec [[CLOZE_STEP_0]]...) + "etapes", où "etapes[].options" contient STRICTEMENT des chaînes de caractères simples (jamais d'objets).
   - Chronologie (ordering) : clé "items" (avec 1 intrus distracteur: true, ordre: 0) dont chaque élément porte un "id" globalement unique sur l'ensemble du parcours (ex. 1001, 1002, 1003...).
   - Grain d'évaluation finale : avant-dernier grain avec "est_eval_finale: true" (5 à 20 questions bilan sans indice d'étayage ni second essai, avec variantes anti-triche, alimentant note_eval_finale). Tous les énoncés de l'évaluation finale doivent être 100 % autonomes : AUCUN renvoi à un document externe ou inaccessible (jamais "selon le Doc 1", "d'après le TD 38", "Activité 2", "grain précédent", etc.).
   - Grain final bonus : dernier grain avec "est_bonus: true" (+2 pts max + 25 bonus cagnotte) et une sélection culturelle (Filmographie, BDgraphie, Bibliographie).
6. Intègre si pertinent un schéma ou une animation SVG CSS (@keyframes) autonome dans la capsule du grain concerné et dans document_html.
7. Génère un script Node.js autonome qui exécute la fonction validerParcoursAvantD1(parcours, documentHtml) avant toute exécution de npx wrangler d1 execute qcm-db --remote (et découpe les instructions SQL < 70 Ko si le JSON est volumineux, avec redirection PowerShell vers | Out-String | Set-Clipboard).
```