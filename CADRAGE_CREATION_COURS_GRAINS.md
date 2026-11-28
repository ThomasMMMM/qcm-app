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
