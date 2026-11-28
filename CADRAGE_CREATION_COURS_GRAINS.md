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

## 3. Schema JSON v2 attendu
Structure racine : version=2, type='parcours_grains', titre, matiere_suggeree, niveau, parametres (mode_defaut, seuil_reussite_grain, autoriser_second_essai, coeff_second_essai, notation_par_grain, noter_uniquement_grains_actifs, notation_sur=20), grains (id, titre, statut_initial, refaire_autorise, amorce, capsule_html, questions, synthese_flash).

## 4. Les 5 formats de questions
1. multichoice (single: true/false, options: texte/fraction/feedback)
2. matching (paires: item/cible)
3. cloze (syntaxe Moodle {1:MC:=Bonne#Ok~Fausse#Non})
4. ordering (etapes: texte/est_intrus/feedback)
5. Chaque question porte competence_code (C1..C5), est_essentielle (true/false), indice_etayage et feedback_erreur.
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