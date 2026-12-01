# Guide de cadrage — Parcours d'apprentissage en grains (JSON v2)

## 1. Objectif pédagogique et architecture déployée

Ce document définit le format **Parcours en Grains (v2)** intégré à l'application `qcm-app` pour les élèves de lycée professionnel (2de / 1re / Terminale Bac Pro — PSE, hygiène, prévention des risques).

Chaque séquence découpée en grains repose sur une **boucle cognitive en 4 temps** par notion :
1. **Amorce flash** : question d'accroche rapide avec feedback immédiat.
2. **Capsule ressource** : mini-cours structuré en HTML court, aéré et compatible avec le mode **Confort Dys** et la **synthèse vocale**.
3. **Exercices progressifs** : 2 à 4 questions variées avec **indice d'étayage** et **second essai** en mode apprentissage.
4. **Synthèse éclair** : 1 à 2 phrases clés à retenir et calcul automatique de la note du grain sur 20.

### Fichiers techniques en production
- **Import, normalisation et édition enseignant :** `public/js/prof/banque.js`, `functions/api/banque.js`, `public/prof.html`
- **Pilotage multi-séances et suivi en direct :** `functions/api/seances.js` (colonne `config_grains_json`), `functions/api/suivi_direct.js`, `public/js/prof/seances.js`
- **Lecteur élève interactif et filtrage PAP :** `functions/api/eleve_quiz.js`, `public/js/eleve/parcours_grains.js`, `public/index.html`

## 2. Règles de conception pédagogique et docimologique
- **Découpage :** 3 à 6 grains cohérents par séquence.
- **Équilibrage docimologique :** aucune citation externe, longueur homogène entre bonnes réponses et distracteurs, distracteurs plausibles.
- **Différenciation PAP :** `est_essentielle: true` sur les questions fondamentales (70-75 % du total), `false` sur l'approfondissement.
- **Compétences & étayage :** `competence_code` (`C1` à `C5`) et `indice_etayage` guidant sans donner la réponse.

## 3. Schéma JSON v2.1 exact attendu par le lecteur (`parcours_grains.js`)

> **Règle critique :** Le lecteur élève (`public/js/eleve/parcours_grains.js`) attend strictement les noms de clés ci-dessous. Ne jamais utiliser d'anciens alias (`options`, `paires`, `etapes` sur `ordering`).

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
      "consigne": "Analyse la situation à l'aide de la méthode QQOQCP :",
      "synthese_problematique": "Question problématique centrale ?",
      "questions": [
        {
          "enonce": "<strong>1. QUI et QUOI ?</strong>",
          "single": true,
          "answers": [
            { "text": "Distracteur plausible A", "fraction": 0 },
            { "text": "Bonne réponse", "fraction": 100 },
            { "text": "Distracteur plausible B", "fraction": 0 }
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

Chaque objet de `grain.questions` porte obligatoirement : `type`, `title` (`""`), `enonce`, `points`, `competence_code` (`C1`..`C5`), `est_essentielle` (`true`/`false`), `indice_etayage`, `generalFeedback`.

1. **`multichoice` (QCM simple `single: true` ou multiple `single: false`) :**
   - Utiliser impérativement le tableau **`answers`** (jamais `options`) :
   ```json
   {
     "type": "multichoice",
     "title": "",
     "single": true,
     "points": 1,
     "competence_code": "C1",
     "est_essentielle": true,
     "enonce": "<p>Question...</p>",
     "indice_etayage": "Indice...",
     "generalFeedback": "Bilan...",
     "answers": [
       { "text": "Distracteur 1 (longueur équilibrée)", "fraction": 0, "feedback": "Pourquoi faux" },
       { "text": "Bonne réponse (longueur équilibrée)", "fraction": 100, "feedback": "Pourquoi exact" }
     ]
   }
   ```
   *(En choix multiple `single: false` à deux bonnes réponses : `fraction: 50` pour les bonnes et `fraction: -50` pour les mauvaises.)*

2. **`matching` (Appariement) :**
   - Utiliser impérativement le tableau **`subquestions`** avec `{ "question": "...", "answer": "..." }` (jamais `paires`).

3. **`cloze` (Texte à trous avec menus déroulants) :**
   - Utiliser impérativement **`enonce_template`** contenant les marqueurs `[[CLOZE_STEP_0]]`, `[[CLOZE_STEP_1]]`... **ET** le tableau **`etapes`** (ne jamais répéter `enonce` au-dessus des menus).

4. **`ordering` (Remise en ordre chronologique avec intrus) :**
   - Utiliser impérativement le tableau **`items`** (`{ "id": 0, "text": "...", "ordre": 1, "distracteur": false, "feedback": "..." }`, jamais `etapes`).

5. **Dispositif anti-triche déterministe par élève (`variantes` + `code_eleve`) :**
   - Le moteur (`individualiserParcoursPourEleve` dans `parcours_grains.js`) calcule un hachage FNV-1a sur `code_eleve + grain.id + indexQuestion`.
   - Chaque question peut intégrer un tableau optionnel **`"variantes": [ { "enonce": "...", "answers": [...], "indice_etayage": "...", "generalFeedback": "..." }, ... ]`** proposant 2 à 3 contextes professionnels ou valeurs différentes à compétences et points strictement identiques (ainsi que `amorces: [...]` pour varier l'accroche).
   - Le moteur mélange automatiquement et de manière reproductible par `code_eleve` l'ordre des réponses (`answers`, `subquestions`, `etapes[].options`, `items`).
   - En mode test enseignant, le bandeau **Aperçu anti-triche (Élève A / Élève B / Élève C)** permet de contrôler chaque variante d'un clic.

## 5. Design pédagogique des capsules (`capsule_html`), schémas animés et repères mnémotechniques

### 5.1 Principe de sobriété de l'interface
- **Zéro animation sur l'interface du lecteur :** les cartes de grains, boutons de navigation et transitions d'écran restent strictement statiques pour ne pas perturber les élèves à besoins éducatifs particuliers (DYS / troubles de l'attention).
- **Animations réservées au contenu du cours :** les animations sont utilisées **uniquement** dans `capsule_html` pour illustrer un phénomène scientifique, physiologique, biomécanique ou technique en action (flux sanguin, contraction, propagation d'un agent infectieux, cercle de Sinner, gestes et postures).

### 5.2 Repères mnémotechniques standardisés (charte visuelle)
Chaque `capsule_html` structure l'essentiel du cours autour de **3 encarts visuels constants** (inline CSS autonomes, compatibles mobile et mode Confort Dys) :
1. **⚙️ Mécanisme clé** (`background:#f8fafc; border-left:4px solid #0284c7; padding:10px 14px; border-radius:8px;`) : explique comment le phénomène fonctionne en 2 à 3 phrases courtes.
2. **🧠 À retenir + Moyen mnémotechnique** (`background:#f0fdf4; border-left:4px solid #16a34a; padding:10px 14px; border-radius:8px;`) : associe systématiquement un **acronyme ou repère mémo** (ex. `C-O-E`, `P-A-S`, `5M`) à 3 puces synthétiques.
3. **🛡️ Prévention / Sécurité** (`background:#fef2f2; border-left:4px solid #dc2626; padding:10px 14px; border-radius:8px;`) : relie la notion scientifique à une mesure de prévention concrète en milieu professionnel ou quotidien.

### 5.3 Règles techniques des schémas SVG animés dans `capsule_html`
- **100 % autonome, zéro dépendance externe :** aucun lien image externe ni vidéo YouTube ; tout schéma est embarqué en `<svg viewBox="...">` vectoriel et responsive (`style="max-width:100%; height:auto;"`).
- **Zéro `<script>` inline dans `capsule_html` :** pour garantir la compatibilité avec le lecteur de grains, l'export en document ressource global et le mode Confort Dys, les animations utilisent exclusivement **CSS `@keyframes`** (ex. `stroke-dashoffset` pour un flux d'O₂ ou d'influx nerveux, `opacity`/`transform` pour un cycle en étapes) et des balises natives `<details><summary>` pour les révélations interactives (« Cliquer pour observer l'effet de l'effort »).
- **Fiabilité géométrique :** privilégier les schémas conceptuels clairs (flux, flèches directionnelles, zoom organe/cellule, jauges comparatives repos/effort, étapes numérotées) aux dessins anatomiques complexes susceptibles d'inversions gauche/droite.
## 6. Calibrage sur le référentiel et les épreuves nationales du Bac Pro PSE

### 6.1 Architecture type de l'épreuve ponctuelle (2 h — coeff. 1 — sans calculatrice)
- **Partie 1 — Thématiques A et B (10 points) :** croise systématiquement une problématique de **santé individuelle** (sommeil, alimentation, activité physique, addictions, IST/HPV) avec un enjeu **environnemental** (qualité de l'air/ozone, empreinte carbone des transports ou de l'alimentation, gestion de l'eau/énergie, bio-amplification, gaspillage alimentaire).
- **Partie 2 — Thématique C (10 points) :** repose sur une **situation professionnelle d'entreprise** mobilisant les démarches réglementaires, préventives et ergonomiques.

### 6.2 Invariants méthodologiques à entraîner dans les parcours
Chaque parcours doit intégrer les outils récurrents des sujets nationaux :
1. **Analyse de situation (QQOQCP) et formulation de problématique** (questions 1.1 et 1.2 types).
2. **Exploitation de données chiffrées / graphiques** reliée à un **mécanisme physiologique ou écologique** (contraction musculaire Glucose + O₂ → Énergie + CO₂, circuit de la récompense/dopamine, phases du stress/SGA, principe de la vaccination, formation de l'ozone O₃).
3. **Distinction explicite mesures collectives vs gestes individuels éco-citoyens.**
4. **Approche par le risque (PAD + matrice Gravité × Probabilité = Priorité)** : identification de danger, situation dangereuse, événement déclencheur, dommage et justification de la priorité.
5. **Hiérarchisation des mesures de prévention :** suppression/réduction du risque → protection collective → protection individuelle (EPI) → formation/information.
6. **Outils et acteurs réglementaires :** DUERP (obligatoire dès 1 salarié, mise à jour annuelle ≥ 11 salariés, conservation 40 ans), CSE (≥ 11 / ≥ 50 salariés), SPST / médecine du travail (VIP, suivi renforcé) et procédures AT/MP (délais 24 h / 48 h / 15 jours, indemnisation CPAM).
7. **Démarche ergonomique (Module C11) :** schéma de compréhension (déterminants opérateur/entreprise → travail prescrit / travail réel → effets opérateur/entreprise) et formulation d'hypothèse causale.

### 6.3 Paires de notions à ne pas confondre (repérées par `/` dans le BO)
Les exercices (`matching`, `cloze` et distracteurs de QCM) doivent explicitement faire distinguer les paires sensibles du programme :
- **Santé & Environnement :** *aiguë / chronique*, *prévention primaire / secondaire*, *énergie renouvelable / non renouvelable*, *énergie épuisable / non épuisable*, *qualité microbiologique / qualité chimique*, *DLC / DDM*.
- **Prévention professionnelle :** *danger / risque*, *travail prescrit / travail réel*, *activité / tâche*, *accident du travail / accident de trajet / accident de mission*, *responsabilité civile / responsabilité pénale*, *prestation en nature / prestation en espèces*, *protection collective / protection individuelle*.

### 6.4 Alignement des compétences `C1` à `C5` sur les verbes d'action de l'examen
- **`C1` (Traiter l'information — *Relever, Identifier, Repérer*) :** questions de repérage rapide dans un document ou le mini-cours.
- **`C2` (Appliquer une démarche d'analyse — *Analyser, Mettre en relation*) :** exercices `matching` ou `ordering` sur le PAD, la démarche SST (Protéger, Examiner, Faire alerter, Secourir), la déclaration AT/MP ou le schéma ergonomique.
- **`C3` (Expliquer un phénomène / une règle — *Expliquer, Caractériser*) :** exercices `cloze` reconstituant l'enchaînement *cause → mécanisme biologique ou réglementaire → conséquence*.
- **`C4` (Proposer une solution — *Proposer, Sélectionner*) :** choix d'une mesure de prévention adaptée au niveau hiérarchique demandé.
- **`C5` (Argumenter un choix — *Argumenter, Justifier*) :** justification appuyée sur au moins deux critères objectifs (efficacité collective, faisabilité, données chiffrées).
## 7. Démarche inductive : situation déclenchante, fil conducteur et réinvestissement final

### 7.1 Écran d'accueil (`introduction` au niveau racine du JSON v2)
Pour éviter une entrée brutale dans les notions théoriques, chaque parcours débute par un bloc optionnel `introduction` :
- `situation_declenchante` : histoire concrète d'un jeune en formation professionnelle ou d'un salarié confronté à un problème réel (fatigue, blessure, risque professionnel, enjeu environnemental).
- `objectifs` : 3 objectifs formulés avec des verbes d'action clairs expliquant à l'élève **pourquoi** ce parcours lui est proposé.
- `duree_estimee` : repère temporel rassurant (ex. `15 à 20 min`).
- `enjeu_examen` : lien explicite avec les compétences évaluées à l'épreuve ponctuelle de Bac Pro PSE.

### 7.2 Fil conducteur narratif entre les grains
- **Titres interrogatifs :** formuler les titres des grains sous forme de questions concrètes (*« Bouger ou rester assis : quel impact sur ton corps ? »*) plutôt que de simples intitulés de chapitre.
- **Transitions :** terminer chaque `synthese_flash` par une courte phrase annonçant le lien logique avec le grain suivant.

### 7.3 Grain final de réinvestissement (`est_grain_synthese_finale: true`)
Le dernier grain du parcours ramène obligatoirement à la **situation déclenchante de départ** et place l'élève en posture d'acteur de prévention (`C2`, `C4`, `C5`) :
1. **Diagnostic :** relier les symptômes ou problèmes de la situation de départ aux mécanismes scientifiques appris dans les grains précédents.
2. **Proposition de solutions (`C4`) :** sélectionner et hiérarchiser des mesures individuelles et collectives adaptées.
3. **Argumentation (`C5`) :** justifier la solution retenue en croisant deux critères objectifs (ex. santé + environnement ou efficacité + faisabilité).
### 7.5 Règle stricte anti-biais de positionnement (mélange obligatoire des réponses)
- **Aucun indice dans les titres :** le champ `analyse_situation.outil` doit rester générique (`"Analyse méthodologique C2"`) pour ne jamais dévoiler le nom de la méthode attendue à l'Étape 2.
- **Interdiction absolue** de placer systématiquement la ou les bonnes réponses en première position dans les tableaux `answers` (QCM à choix unique ou multiple) ni de laisser les `answer` des appariements (`matching`) alignées dans l'ordre évident sans mélange.
- Dans chaque question générée en JSON v2, **varier aléatoirement la position** de la bonne réponse (2e, 3e ou 4e position, ou répartie de façon non prédictible pour les choix multiples).
- Le lecteur mélange également automatiquement les options des listes déroulantes d'appariement (`matching`) et des QCM d'introduction afin d'éliminer tout repère mécanique pour l'élève.
### 7.6 Cartographie SVG et Fiche « Cours complet » (`document_html`)
- **Cartographie détaillée :** lorsque le référentiel demande l'analyse d'un planisphère ou d'une carte, tracer des contours continentaux détaillés (péninsules, mers intérieures, archipels, lignes de latitude) avec une légende claire et contrastée.
- **Cours complet accessible depuis le lecteur :** chaque parcours doit être accompagné de sa fiche de synthèse structurée (`document_html` en base D1), consultable à tout moment par l'élève via le bouton **📘 Cours complet** du lecteur.
### 7.7 Grain final « 🌟 Pour aller plus loin » (`est_bonus: true`, +2 pts bonus)
- **Structure et visibilité :** placé à la suite des grains du tronc commun dans le tableau `grains` avec `"est_bonus": true`, affiché dans une carte ambrée/dorée aussi visible que les autres étapes.
- **Déblocage et barème :** automatiquement débloqué dès que tous les grains principaux sont terminés ; il rapporte jusqu'à **+2 points bonus** (plafonnés à 20/20) sans pénaliser les élèves qui s'arrêtent au tronc commun.
- **Contenu citoyen et ouverture culturelle :** ouvre la réflexion sur les choix collectifs, les politiques publiques, la justice sociale/climatique et le rôle du citoyen éclairé (dans le respect de la neutralité du service public), et s'achève par une **Sélection culturelle (Filmographie, BDgraphie, Bibliographie)** adaptée au niveau Bac Pro.

## 8. Schéma exact de la base de données Cloudflare D1 (`qcm_banque`)

> **Interdiction absolue :** Ne jamais inventer de colonnes comme `matiere` ou `niveau` dans `INSERT INTO qcm_banque`.

| Colonne SQL | Type | Obligatoire | Valeur / Règle |
| :--- | :--- | :--- | :--- |
| `prof_id` | INTEGER | Oui | `1` (ou l'ID du prof ciblé) |
| `titre` | TEXT | Oui | Titre complet du module (ex. `Entretien des locaux (Bloc 3) — ...`) |
| `matiere_id` | INTEGER | Oui | Identifiant numérique de la matière (ex. `1` pour Entretien des locaux / PSE selon la base) |
| `data_json` | TEXT | Oui | Chaîne JSON sérialisée du parcours (`version: 2`, `type: "parcours_grains"`) |
| `document_html` | TEXT | Oui | Fiche de synthèse autonome « Cours complet » (HTML mobile-friendly, sans liens externes) |

---

## 9. Matrice anti-erreurs (clés exactes attendues par `parcours_grains.js`)

Toute déviation sur l'un de ces noms de clés provoque un affichage vide ou un blocage dans le lecteur élève :

| Emplacement | Clé JSON obligatoire | Clés interdites (anciens formats) | Structure minimale exigée |
| :--- | :--- | :--- | :--- |
| **Accueil situation** | `introduction.situation_declenchante` | `situation`, `situation_html`, `contexte` | Chaîne HTML non vide décrivant le contexte professionnel |
| **Analyse QQOQCP** | `introduction.analyse_situation.questions` | `etapes`, `items` | Tableau d'objets `{ enonce, single: true, answers: [...], explication }` |
| **QCM (`multichoice`)** | `answers` | `options`, `choices`, `reponses` | **5 objets** `{ text, fraction, feedback }` équilibrés en longueur (jamais 3) |
| **Appariement (`matching`)** | `subquestions` | `paires`, `pairs`, `items` | Tableau d'objets `{ question, answer }` (3 à 5 paires) |
| **Texte à trous (`cloze`)** | `enonce_template` + `etapes` | `enonce` seul sans `enonce_template` | `enonce_template` avec `[[CLOZE_STEP_0]]`... + `etapes: [{ index, mode: "select", poids, bonne_reponse, options: [{ text, correct, feedback }] }]` |
| **Chronologie (`ordering`)** | `items` | `etapes`, `steps` | Tableau d'objets `{ id, text, ordre, distracteur, feedback }` (avec 1 intrus `distracteur: true, ordre: 0`) |
| **Anti-triche élève** | `variantes` (optionnel sur chaque question) | `variants` | Tableau de 2 à 3 variantes de même `type`, `points` et `competence_code` |
| **Grain final bonus** | `est_bonus: true` | `bonus: true` | Dernier grain du tableau `grains`, `statut_initial: "ouvert"`, +2 points max + Sélection culturelle |

---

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
      erreurs.push(`Intro Q${idx + 1} : doit comporter 5 propositions dans 'answers' (actuel : ${q.answers?.length || 0}).`);
    }
  });

  // 3. Vérification grain par grain
  if (!Array.isArray(parcours.grains) || parcours.grains.length < 3) {
    erreurs.push("Le parcours doit comporter au moins 3 grains.");
  }

  parcours.grains.forEach((g, gIdx) => {
    if (!g.id || !g.titre || !g.capsule_html) erreurs.push(`Grain ${gIdx + 1} : id, titre ou capsule_html manquant.`);
    if (!Array.isArray(g.questions) || g.questions.length === 0) erreurs.push(`Grain ${g.id} : aucune question.`);

    g.questions.forEach((q, qIdx) => {
      const prefix = `${g.id} Q${qIdx + 1} (${q.type})`;
      if (!q.competence_code || typeof q.points !== "number") erreurs.push(`${prefix} : competence_code ou points manquant.`);

      const verifierBlocQuestion = (bloc, label) => {
        if (bloc.type === "multichoice") {
          if (!Array.isArray(bloc.answers) || bloc.answers.length < 5) {
            erreurs.push(`${label} : multichoice doit avoir 5 réponses dans 'answers' (actuel : ${bloc.answers?.length || 0}).`);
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
            bloc.etapes.forEach((_, eIdx) => {
              if (!bloc.enonce_template.includes(`[[CLOZE_STEP_${eIdx}]]`)) {
                erreurs.push(`${label} : marqueur [[CLOZE_STEP_${eIdx}]] absent de enonce_template.`);
              }
            });
          }
        } else if (bloc.type === "ordering") {
          if (!Array.isArray(bloc.items) || bloc.items.length < 4) {
            erreurs.push(`${label} : ordering doit utiliser 'items' avec au moins 4 éléments (dont 1 distracteur).`);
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

  // 4. Grain bonus obligatoire en fin de parcours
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

---

## 11. Prompt d'amorçage prêt à copier-coller (pour une nouvelle discussion ou une autre IA)

> Copie-colle le bloc ci-dessous au début d'une nouvelle conversation, accompagné de tes captures d'écran de manuel et du présent fichier `CADRAGE_CREATION_COURS_GRAINS.md` :

```text
Tu es un concepteur pédagogique expert en Bac Pro (PSE / ASSP / Entretien des locaux) et développeur full-stack pour mon application qcm-app (lecteur public/js/eleve/parcours_grains.js + base Cloudflare D1 qcm-db).

RÈGLES IMPÉRATIVES À RESPECTER STRICTEMENT :
1. Lis intégralement le fichier de cadrage joint (CADRAGE_CREATION_COURS_GRAINS.md) avant de produire le moindre code.
2. Ne modifie JAMAIS les modules existants en base D1 (crée uniquement un nouveau module via INSERT INTO qcm_banque).
3. Utilise exclusivement les colonnes SQL existantes de qcm_banque : (prof_id, titre, matiere_id, data_json, document_html).
4. Respecte les clés exactes du schéma JSON v2.1 :
   - Accueil : introduction.situation_declenchante + introduction.analyse_situation.questions (QQOQCP).
   - QCM (multichoice) : clé "answers" avec OBLIGATOIREMENT 5 propositions calibrées en longueur (jamais 3), niveau Bac Pro exigeant, et des variantes anti-triche dans "variantes: [...]".
   - Appariement (matching) : clé "subquestions".
   - Texte à trous (cloze) : clés "enonce_template" (avec [[CLOZE_STEP_0]]...) + "etapes".
   - Chronologie (ordering) : clé "items" (avec 1 intrus distracteur: true, ordre: 0).
   - Grain final bonus : dernier grain avec "est_bonus: true" (+2 pts max) et une sélection culturelle (Filmographie, BDgraphie, Bibliographie).
5. Intègre si pertinent un schéma ou une animation SVG CSS (@keyframes) autonome dans la capsule du grain concerné et dans document_html.
6. Génère un script Node.js autonome qui exécute la fonction validerParcoursAvantD1(parcours, documentHtml) avant toute exécution de npx wrangler d1 execute qcm-db --remote.
```
