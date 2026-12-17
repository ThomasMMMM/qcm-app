function melangerAvecCle(liste, cle) {
  const arr = [...liste];
  let h = 2166136261;
  const s = String(cle || "seed");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  for (let i = arr.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (i + 1), 16777619) >>> 0;
    const j = h % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ==============================================================================
// LECTEUR ÉLÈVE INTERACTIF PAR GRAINS D'APPRENTISSAGE (JSON V2)
// ==============================================================================
window.parcoursGrainsActif = null;
window.etatProgressionGrains = {}; // { grain_1: { amorce_ok, note_grain, score_obtenu, score_max, essais_par_q: {}, reponses_q: {}, termine } }
window.grainCourantId = null;
window.etapeGrainCourante = "sommaire"; // "sommaire" | "amorce" | "capsule" | "question" | "synthese"
window.indexQuestionDansGrain = 0;
window.secondEssaiEnCours = false;

function getIdentifiantModuleGrain(dataObj) {
  const src = dataObj || window.parcoursGrainsActif || window.parcoursGrainsBrut || {};
  const idMod = src.qcm_id || src.module_id || src.id || "";
  const titreMod = src.titre || (src.parcours && src.parcours.titre) || "";
  const rawKey = `${idMod}__${titreMod}`.trim();
  if (!rawKey || rawKey === "__") return "default";
  let h = 2166136261;
  for (let i = 0; i < rawKey.length; i++) {
    h ^= rawKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `m_${(h >>> 0).toString(36)}`;
}

function getCleStorageGrains(codeSession, dataObj) {
  const el = (typeof sessionEleve !== "undefined" && sessionEleve && sessionEleve.eleve) ? sessionEleve.eleve : null;
  const codeEl = el ? (el.code_eleve || el.code_perso || "simu") : "simu";
  const modKey = getIdentifiantModuleGrain(dataObj);
  return `qcm_grains_v2_${codeSession || "simu"}_${modKey}_${codeEl}`;
}

function chargerProgressionGrainsLocale(codeSession, data) {
  try {
    const cle = getCleStorageGrains(codeSession, data);
    const raw = localStorage.getItem(cle);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function sauvegarderProgressionGrainsLocale(parcoursArg) {
  if (!window.parcoursGrainsActif) return;
  try {
    const codeSess = (typeof currentCode !== "undefined" && currentCode) ? currentCode : "simu";
    const srcMod = parcoursArg || window.parcoursGrainsActif || window.parcoursGrainsBrut || null;
    localStorage.setItem(getCleStorageGrains(codeSess, srcMod), JSON.stringify(window.etatProgressionGrains));
  } catch (e) {}
}

function estGrainEvaluationFinale(g) { if (!g) return false; if (g.est_evaluation_finale === true) return true; var id = String(g.id || "").toLowerCase(); if (id === "grain_eval" || id === "eval_finale" || id === "evaluation_finale") return true; var t = String(g.titre || "").toLowerCase(); return (/évaluation\s+(finale|sommative)|qcm\s+final|test\s+final/.test(t) && !/révision|correction/.test(t)); }

function calculerNotesParcoursGrains() {
  if (!window.parcoursGrainsActif) {
    return { noteGlobale20: 0, noteEvalFinale20: null, totalPointsObtenus: 0, totalPointsActifs: 0, grainsActifsCount: 0, grainsCompletesCount: 0, detailsReponses: [], suiviReponses: [] };
  }

  let totalPointsTraites = 0;
  let totalPointsObtenus = 0;
  let totalPointsBonusMax = 0;
  let totalPointsBonusObtenus = 0;
  const bonusGrainsValides = [];
  const bonusAmorcesValides = [];
  let totalPointsEvalMax = 0;
  let totalPointsEvalObtenus = 0;
  let nbQuestionsEvalRepondues = 0;
  let grainsActifsCount = 0;
  let grainsCompletesCount = 0;
  const detailsReponses = [];
  const suiviReponses = [];

  window.parcoursGrainsActif.grains.forEach((g) => {
    const etatG = window.etatProgressionGrains[g.id] || {};
    const estBonus = Boolean(g.est_bonus);
    const estEvalFinale = estGrainEvaluationFinale(g);
    const estActif = (g.statut === "ouvert" || g.statut === "cloture");
    if (g.amorce && etatG.amorce_reussie_1er_coup) {
      bonusAmorcesValides.push(`${g.id}__amorce`);
    }

    if (!estBonus && !estEvalFinale && estActif) grainsActifsCount++;
    if (!estBonus && !estEvalFinale && estActif && etatG.termine) grainsCompletesCount++;

    if (estBonus) {
      let gMax = 0, gObt = 0, gRep = 0;
      (g.questions || []).forEach((q, qIdx) => {
        const pm = Number(q.points) || 1;
        gMax += pm;
        const ri = etatG.reponses_q ? etatG.reponses_q[qIdx] : null;
        if (ri && ri.etat) { gRep++; gObt += Number(ri.score || 0); }
      });
      if (gMax > 0 && gRep === (g.questions || []).length && (gObt / gMax) >= 0.75) {
        bonusGrainsValides.push(g.id);
      }
    }

    (g.questions || []).forEach((q, qIdx) => {
      const ptsMax = Number(q.points) || 1;
      const repInfo = etatG.reponses_q ? etatG.reponses_q[qIdx] : null;
      const estRepondue = Boolean(repInfo && repInfo.etat);
      const ptsObt = estRepondue ? Number(repInfo.score || 0) : 0;

      if (estEvalFinale) {
        totalPointsEvalMax += ptsMax;
        if (estRepondue) {
          nbQuestionsEvalRepondues++;
          totalPointsEvalObtenus += ptsObt;
        }
      } else if (estBonus) {
        totalPointsBonusMax += ptsMax;
        if (estRepondue) totalPointsBonusObtenus += ptsObt;
      } else {
        if (estRepondue || g.statut === "cloture") {
          totalPointsTraites += ptsMax;
          totalPointsObtenus += ptsObt;
        }
      }

      suiviReponses.push(estRepondue ? { etat: repInfo.etat, score: ptsObt, max: ptsMax } : null);
      detailsReponses.push({
        numero: detailsReponses.length + 1,
        grain: g.titre,
        competence_code: q.competence_code || "C1",
        type: q.type,
        enonce: q.enonce,
        score: ptsObt,
        points_max: ptsMax,
        reponse_eleve: estRepondue ? repInfo.reponse_eleve : "Non traitée",
        correction: estRepondue ? repInfo.correction : ""
      });
    });
  });

  const noteBase20 = totalPointsTraites > 0
    ? (totalPointsObtenus / totalPointsTraites) * 20
    : 0;
  const noteGlobale20 = totalPointsTraites > 0
    ? Math.min(20, Math.round(noteBase20 * 10) / 10)
    : 0;
  const noteEvalFinale20 = (nbQuestionsEvalRepondues > 0 && totalPointsEvalMax > 0)
    ? Math.round(((totalPointsEvalObtenus / totalPointsEvalMax) * 20) * 10) / 10
    : null;

  return {
    noteGlobale20,
    noteEvalFinale20,
    bonusGrainsValides,
    bonusAmorcesValides,
    totalPointsObtenus,
    totalPointsActifs: totalPointsTraites,
    grainsActifsCount,
    grainsCompletesCount,
    detailsReponses,
    suiviReponses
  };
}

async function verifierEtOuvrirGrain(grainId) {
  const codeSess = (typeof currentCode !== "undefined" && currentCode) ? currentCode : "";
  const codeEl = (typeof currentEleveCode !== "undefined" && currentEleveCode) ? currentEleveCode : "";
  if (!codeSess || !codeEl) {
    alert("Session élève non identifiée.");
    return;
  }

  const btn = document.getElementById("btn_acces_" + grainId);
  const texteOrig = btn ? btn.innerHTML : "🔑 Accès";
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = "⏳ Vérification...";
  }

  try {
    const url = `/api/eleve_quiz?code=${encodeURIComponent(codeSess)}&code_eleve=${encodeURIComponent(codeEl)}&t=${Date.now()}`;
    let res = await fetch(url, { cache: "no-store" });
    if (!res.ok && res.status >= 500) {
      await new Promise(r => setTimeout(r, 400));
      res = await fetch(url, { cache: "no-store" });
    }
    let data = null;
    try { data = await res.json(); } catch (eJson) {}

    if (!res.ok || !data || !data.parcours || !Array.isArray(data.parcours.grains)) {
      const motif = (data && data.error) ? ` (${data.error})` : ` [HTTP ${res.status}]`;
      window.messageVerrouillageGrain = `⚠️ Connexion au serveur interrompue${motif}. Réessaie dans un instant.`;
      rendreInterfaceParcoursGrains();
      return;
    }

    // Mettre a jour les statuts de tous les grains depuis la base D1
    const anciensGrains = (window.parcoursGrainsActif && window.parcoursGrainsActif.grains) || [];
    window.parcoursGrainsActif.grains = data.parcours.grains.map(ng => {
      const ancien = anciensGrains.find(ag => ag.id === ng.id);
      return ancien ? Object.assign({}, ancien, { statut: ng.statut, refaire_autorise: ng.refaire_autorise }) : ng;
    });

    const cible = window.parcoursGrainsActif.grains.find(g => g.id === grainId);
    const estBonus = cible && Boolean(cible.est_bonus);
    const principaux = window.parcoursGrainsActif.grains.filter(gr => !gr.est_bonus);
    const tousPrincipauxTermines = principaux.length > 0 && principaux.every(gr => (window.etatProgressionGrains[gr.id] || {}).termine);

    if (estBonus && !tousPrincipauxTermines) {
      window.messageVerrouillageGrain = "🌟 Cette étape bonus se débloquera automatiquement dès que tu auras terminé toutes les étapes précédentes.";
      rendreInterfaceParcoursGrains();
      return;
    }

    if (cible && (cible.statut === "ouvert" || (estBonus && tousPrincipauxTermines))) {
      window.messageVerrouillageGrain = "";
      const dejaFait = Boolean((window.etatProgressionGrains[grainId] || {}).termine);
      ouvrirGrainEleve(grainId, dejaFait);
      return;
    }

    if (cible && cible.statut === "cloture") {
      window.messageVerrouillageGrain = "✅ Cette étape est désormais clôturée par l'enseignant. Tu peux relire le cours.";
      rendreInterfaceParcoursGrains();
      return;
    }

    window.messageVerrouillageGrain = "🔒 Cette étape est encore verrouillée par l'enseignant. Patiente qu'il l'ouvre puis clique à nouveau sur « Accès ».";
    rendreInterfaceParcoursGrains();
  } catch (err) {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = texteOrig;
    }
    window.messageVerrouillageGrain = "⚠️ Erreur réseau lors de la vérification. Réessaie dans un instant.";
    rendreInterfaceParcoursGrains();
  }
}


function hashFnv1a(str) {
  let h = 2166136261;
  const s = String(str || "seed");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getCodeEleveActifGrains() {
  if (typeof window.varianteTestProfForcee === "string" && window.varianteTestProfForcee) return window.varianteTestProfForcee;
  if (typeof currentEleveCode !== "undefined" && currentEleveCode) return String(currentEleveCode);
  const el = (typeof sessionEleve !== "undefined" && sessionEleve && sessionEleve.eleve) ? sessionEleve.eleve : null;
  if (el && (el.code_eleve || el.code_perso)) return String(el.code_eleve || el.code_perso);
  return "ELEVE_DEMO";
}

function individualiserParcoursPourEleve(parcours) {
  if (!parcours || !Array.isArray(parcours.grains)) return parcours;
  const codeEl = getCodeEleveActifGrains();
  const clone = JSON.parse(JSON.stringify(parcours));

  if (clone.introduction && clone.introduction.analyse_situation && Array.isArray(clone.introduction.analyse_situation.questions)) {
    clone.introduction.analyse_situation.questions.forEach((iq, idx) => {
      if (Array.isArray(iq.answers) && iq.answers.length > 1) {
        iq.answers = melangerAvecCle(iq.answers, codeEl + "_intro_" + idx);
      }
    });
  }

  clone.grains.forEach((g) => {
    if (Array.isArray(g.amorces) && g.amorces.length > 0) {
      const idxAm = hashFnv1a(codeEl + "_" + g.id + "_amorce") % g.amorces.length;
      g.amorce = Object.assign({}, g.amorces[idxAm]);
    }
    if (g.amorce && Array.isArray(g.amorce.options) && typeof g.amorce.correct === "number") {
      const texteCorrect = g.amorce.options[g.amorce.correct];
      g.amorce.options = melangerAvecCle(g.amorce.options, codeEl + "_" + g.id + "_amorce_opt");
      g.amorce.correct = g.amorce.options.indexOf(texteCorrect);
    }
    if (Array.isArray(g.questions)) {
      g.questions = g.questions.map((qBase, qIdx) => {
        let q = qBase;
                const cleQ = codeEl + "_" + g.id + "_q" + qIdx;
        if (Array.isArray(qBase.variantes) && qBase.variantes.length > 0) {
          const idxVar = hashFnv1a(codeEl + "_" + g.id + "_q" + qIdx) % qBase.variantes.length;
          q = Object.assign({}, qBase, qBase.variantes[idxVar]);
          delete q.variantes;
        }
        if (q.type === "matching") {
          const baseChoices = Array.isArray(q.choices) ? q.choices : [];
          const subChoices = Array.isArray(q.subquestions) ? q.subquestions.map(s => s.answer) : [];
          const merged = [...new Set([...baseChoices, ...subChoices].filter(Boolean))];
          q.choices = melangerAvecCle(merged, cleQ + "_choices");
        }
        if (q.type === "multichoice" && Array.isArray(q.answers)) {
          q.answers = melangerAvecCle(q.answers, cleQ + "_ans");
        } else if (q.type === "matching" && Array.isArray(q.subquestions)) {
          q.subquestions = melangerAvecCle(q.subquestions, cleQ + "_sub");
        } else if (q.type === "cloze" && Array.isArray(q.etapes)) {
          q.etapes = q.etapes.map((et, eIdx) => Array.isArray(et.options)
            ? Object.assign({}, et, { options: melangerAvecCle(et.options, cleQ + "_clz_" + eIdx) })
            : et);
        }
        return q;
      });
    }
  });
  return clone;
}

window.changerVarianteTestProf = function(seedCode) {
  if (!window.parcoursGrainsBrut) return;
  window.varianteTestProfForcee = seedCode || "";
  window.parcoursGrainsActif = individualiserParcoursPourEleve(window.parcoursGrainsBrut);
  window.etatProgressionGrains = {};
  window.etatAnalyseIntro = {};
  window.indexQuestionIntro = 0;
  window.grainOrderingReserve = null;
  rendreInterfaceParcoursGrains();
};

function demarrerLecteurParcoursGrains(data) {
  window.parcoursGrainsBrut = JSON.parse(JSON.stringify(data.parcours));
  window.parcoursGrainsActif = individualiserParcoursPourEleve(window.parcoursGrainsBrut); window.etatAnalyseIntro = {}; window.indexQuestionIntro = 0; window.revoirAnalyseIntro = false;
  const codeSessInit = data.code_session || ((typeof currentCode !== "undefined" && currentCode) ? currentCode : "") || "simu";
  window.etatProgressionGrains = chargerProgressionGrainsLocale(codeSessInit, data);
  window.grainCourantId = null;
  window.grainOrderingReserve = null;
  window.grainOrderingSelected = [];
  window.grainOrderingQIdx = null;
  const estSimuInit = (typeof isModeSimulation !== "undefined" && Boolean(isModeSimulation));
  if (estSimuInit) {
    window.etatProgressionGrains = {};
  } else {
    rehydraterProgressionGrainsDepuisServeur(data);
  }
  const aDejaProgression = Object.keys(window.etatProgressionGrains || {}).length > 0;
  window.etapeGrainCourante = (data.parcours && data.parcours.introduction && (!aDejaProgression || estSimuInit)) ? "introduction" : "sommaire";

  const estSimu = (typeof isModeSimulation !== "undefined" && Boolean(isModeSimulation));
  if (estSimu) {
    const vProfDash = document.getElementById('viewProfDashboard');
    const vSimuFin  = document.getElementById('viewSimulateurFin');
    const vSimuProf = document.getElementById('viewSimulateurProf');
    if (vProfDash) vProfDash.style.display = 'none';
    if (vSimuFin)  vSimuFin.style.display = 'none';
    if (vSimuProf) vSimuProf.style.display = 'block'; const pTxt = document.getElementById('simuProgressionText'); if (pTxt && pTxt.parentElement) pTxt.parentElement.style.display = 'none'; const bSuivS = document.getElementById('btnQuestionSuivanteSimu'); if (bSuivS) bSuivS.style.display = 'none';
    if (typeof appliquerEtatModeFocusProf === "function") appliquerEtatModeFocusProf();
  } else {
    const vElLogin = document.getElementById('viewEleveLogin');
    const vElDash  = document.getElementById('viewEleveDashboard');
    const vElFin   = document.getElementById('viewEleveFin');
    const vElQcm   = document.getElementById('viewEleveQcm');
    if (vElLogin) vElLogin.style.display = 'none';
    if (vElDash)  vElDash.style.display = 'none';
    if (vElFin)   vElFin.style.display = 'none';
    if (vElQcm)   vElQcm.style.display = 'block';
  }

  const titreEl = document.getElementById('quizTitleDisplay');
  if (titreEl) titreEl.innerHTML = `🎓 ${data.titre}`;

  const docBox = document.getElementById('btnOuvrirDocBox');
  if (docBox) docBox.style.display = 'none';
  const btnAnt = document.getElementById('btnRendreCopieAnticipee');
  if (btnAnt) btnAnt.style.display = 'none';

  rendreInterfaceParcoursGrains();
}

function rendreInterfaceParcoursGrains() {
  if (window.__renduGrainsEnCours) return;
  window.__renduGrainsEnCours = true;
  try {

  const zoneQuiz = document.getElementById('singleQuestionContainer') || document.getElementById('simuSingleQuestionContainer');
  if (!zoneQuiz || !window.parcoursGrainsActif) return;

  // Masquer les boutons standards de QCM linéaire pendant le mode grains
  const btnVal = document.getElementById('btnValiderQuestion') || document.getElementById('btnValiderQuestionSimu');
  const btnSuiv = document.getElementById('btnQuestionSuivante');
  const fbCont = document.getElementById('feedbackContainer');
  if (btnVal) btnVal.style.display = 'none';
  if (btnSuiv) btnSuiv.style.display = 'none';
  if (fbCont) fbCont.innerHTML = '';

  const p = window.parcoursGrainsActif;
  const bilan = calculerNotesParcoursGrains();
  const estSimuProf = (typeof isModeSimulation !== "undefined" && Boolean(isModeSimulation));
  if (!estSimuProf) {
    const vLogin = document.getElementById('viewEleveLogin');
    const vDash  = document.getElementById('viewEleveDashboard');
    const vQcm   = document.getElementById('viewEleveQcm');
    if (vLogin) vLogin.style.display = 'none';
    const vLogin2 = document.getElementById('viewEleveLogin'); if (vLogin2) vLogin2.style.display = 'none';
    if (vDash)  vDash.style.display = 'none';
    if (vQcm)   vQcm.style.display = 'block';
  }

  // Barre de navigation libre réservée au mode aperçu professeur
  let barreSimuProfHtml = '';
  if (estSimuProf) {
    const pos = getPositionNavigationSimuGrains();
    barreSimuProfHtml = `
      <div style="background:#1e293b; color:#f8fafc; border-radius:10px; padding:10px 14px; margin-bottom:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; box-shadow:0 4px 12px rgba(15,23,42,0.12);">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span style="background:#7c3aed; color:#ffffff; padding:2px 9px; border-radius:99px; font-size:0.74rem; font-weight:800;">👁️ APERÇU PROF</span>
          <span style="font-size:0.82rem; color:#cbd5e1;">${pos.libelle} (${pos.index + 1} / ${pos.total})</span>
        </div>
        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
          <button type="button" class="btn" style="background:#334155; color:#ffffff; margin:0; padding:6px 12px; font-size:0.8rem; ${pos.index <= 0 ? 'opacity:0.45; cursor:not-allowed;' : ''}" ${pos.index <= 0 ? 'disabled' : ''} onclick="naviguerSimuGrains(-1)">
            ⬅️ Précédent
          </button>
          <button type="button" class="btn" style="background:#475569; color:#ffffff; margin:0; padding:6px 11px; font-size:0.8rem;" onclick="retourSommaireGrains()">
            📚 Sommaire
          </button>
          <button type="button" class="btn" style="background:#0284c7; color:#ffffff; margin:0; padding:6px 11px; font-size:0.8rem;" onclick="ouvrirCoursCompletParcours()">
            📖 Cours complet
          </button>
          ${p.introduction ? '<div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;"><button type="button" class="btn" style="background:#f59e0b; color:#ffffff; margin:0; padding:6px 11px; font-size:0.8rem;" onclick="ouvrirIntroductionParcours()">🎯 Départ</button><button type="button" class="btn" style="background:#eff6ff; color:#0369a1; border:1px solid #93c5fd; padding:5px 12px; font-size:0.82rem; font-weight:700;" onclick="ouvrirCoursCompletParcours()">📖 Revoir le cours</button></div>' : ''}
          
          <button type="button" class="btn btn-success" style="margin:0; padding:6px 12px; font-size:0.8rem; ${pos.index >= pos.total - 1 ? 'opacity:0.45; cursor:not-allowed;' : ''}" ${pos.index >= pos.total - 1 ? 'disabled' : ''} onclick="naviguerSimuGrains(1)">
            Suivant ➡️
          </button>
        </div>
      </div>
    `;
  }

  const progEl = document.getElementById('questionProgressionText');
  const ptsEl = document.getElementById('questionPointsText');
  if (ptsEl) ptsEl.innerHTML = '🎓 Séquence en grains';
  const barFill = document.getElementById('progressBarFill');
  if (barFill) barFill.style.width = (bilan.grainsActifsCount > 0 ? Math.round((bilan.grainsCompletesCount / bilan.grainsActifsCount) * 100) : 0) + '%';
  if (progEl) {
    progEl.innerHTML = `Séquence : <strong>${bilan.grainsCompletesCount} / ${bilan.grainsActifsCount}</strong> grain(s) ouvert(s) terminé(s) • Note actuelle : <strong>${bilan.noteGlobale20.toFixed(1)} / 20</strong>`;
  }

  // ==================== VUE 0 : SITUATION DÉCLENCHANTE (INTRODUCTION) ====================
  if (window.etapeGrainCourante === "introduction" && p.introduction) {
    const intro = p.introduction;
    const objHtml = Array.isArray(intro.objectifs) && intro.objectifs.length > 0
      ? `<ul style="margin:6px 0 0 0; padding-left:18px; color:#1e293b;">${intro.objectifs.map(o => `<li style="margin-bottom:6px;">${o}</li>`).join('')}</ul>`
      : '';

    const analyse = intro.analyse_situation;
    if (!window.etatAnalyseIntro) window.etatAnalyseIntro = {};
    if (typeof window.indexQuestionIntro !== "number") window.indexQuestionIntro = 0;
    if (typeof window.revoirAnalyseIntro !== "boolean") window.revoirAnalyseIntro = false;

    const aDesQuestions = analyse && Array.isArray(analyse.questions) && analyse.questions.length > 0;
    const totalEtapes = aDesQuestions ? analyse.questions.length : 0;
    const nbValidees = aDesQuestions
      ? analyse.questions.filter((_, i) => window.etatAnalyseIntro[i] && window.etatAnalyseIntro[i].valide).length
      : 0;
    const analyseTerminee = !aDesQuestions || nbValidees >= totalEtapes;

    let analyseHtml = '';

    // Tant que l'analyse n'est pas terminée (ou si l'élève demande à revoir les étapes), on affiche l'étape en cours
    if (aDesQuestions && (!analyseTerminee || window.revoirAnalyseIntro)) {
      if (window.indexQuestionIntro < 0) window.indexQuestionIntro = 0;
      if (window.indexQuestionIntro >= totalEtapes) window.indexQuestionIntro = totalEtapes - 1;

      const qIdx = window.indexQuestionIntro;
      const aq = analyse.questions[qIdx];
      const repEtat = window.etatAnalyseIntro[qIdx] || {};
      const pctProg = Math.round((nbValidees / totalEtapes) * 100);

      let questionCouranteHtml = '';
      if (aq.type === "matching" && Array.isArray(aq.subquestions)) {
        const reponsesUniques = [...new Set(aq.subquestions.map(s => s.answer))];
        const reponsesMelangees = melangerAvecCle(reponsesUniques, `${p.titre}_intro_match_${qIdx}`);
        questionCouranteHtml = `
          <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px;">
            <div style="font-weight:800; color:#0f172a; font-size:0.94rem; margin-bottom:10px;">Étape ${qIdx + 1} / ${totalEtapes} — ${aq.enonce}</div>
            <div style="display:flex; flex-direction:column; gap:8px;">
              ${aq.subquestions.map((sq, sIdx) => {
                const valChoisie = (repEtat.selections && repEtat.selections[sIdx]) || "";
                const estJusteLigne = repEtat.valide && valChoisie === sq.answer;
                return `
                  <div style="background:#f8fafc; padding:9px 11px; border-radius:8px; border:1px solid #e2e8f0;">
                    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
                      <span style="font-size:0.86rem; font-weight:600; color:#1e293b; flex:1; min-width:180px;">${sq.question}</span>
                      <select id="intro_match_${qIdx}_${sIdx}" ${repEtat.valide ? 'disabled' : ''} style="padding:6px 10px; border-radius:6px; border:1.5px solid ${estJusteLigne ? '#16a34a' : '#94a3b8'}; background:${estJusteLigne ? '#f0fdf4' : '#ffffff'}; color:${estJusteLigne ? '#15803d' : '#0f172a'}; font-weight:${estJusteLigne ? '700' : '400'}; font-size:0.84rem; max-width:100%;">
                        <option value="">-- Choisir --</option>
                        ${reponsesMelangees.map(opt => `<option value="${opt.replace(/"/g, '&quot;')}" ${valChoisie === opt ? 'selected' : ''}>${opt}</option>`).join('')}
                      </select>
                    </div>
                    ${repEtat.valide && !estJusteLigne ? `
                      <div style="margin-top:6px; padding:5px 9px; background:#eff6ff; border-left:3px solid #2563eb; border-radius:4px; font-size:0.82rem; color:#1e40af; font-weight:700;">
                        💡 Réponse attendue : ${sq.answer}
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      } else {
        const isMulti = aq.single === false;
        const selList = Array.isArray(repEtat.choisis) ? repEtat.choisis : [];
        const indexedAnswers = (aq.answers || []).map((ans, origIdx) => ({ ans, origIdx }));
        const shuffledAnswers = melangerAvecCle(indexedAnswers, `${p.titre}_intro_q_${qIdx}`);

        questionCouranteHtml = `
          <div style="background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:14px;">
            <div style="font-weight:800; color:#0f172a; font-size:0.94rem; margin-bottom:10px;">Étape ${qIdx + 1} / ${totalEtapes} — ${aq.enonce}</div>
            <div style="display:flex; flex-direction:column; gap:7px;">
              ${shuffledAnswers.map(({ ans, origIdx }) => {
                const checked = selList.includes(origIdx);
                const estBonne = ans.fraction > 0;
                let bgOpt = '#f8fafc';
                let borderOpt = '#cbd5e1';
                let badgeJuste = '';
                if (repEtat.valide && estBonne) {
                  bgOpt = '#f0fdf4';
                  borderOpt = '#16a34a';
                  badgeJuste = '<span style="margin-left:auto; background:#dcfce7; color:#15803d; padding:2px 8px; border-radius:99px; font-size:0.74rem; font-weight:800; white-space:nowrap;">✅ Réponse juste</span>';
                }
                return `
                  <label style="display:flex; align-items:center; gap:8px; padding:9px 11px; border-radius:8px; border:1.5px solid ${borderOpt}; background:${bgOpt}; cursor:${repEtat.valide ? 'default' : 'pointer'}; font-size:0.87rem; color:#1e293b;">
                    <input type="${isMulti ? 'checkbox' : 'radio'}" name="intro_q_${qIdx}" value="${origIdx}" ${checked ? 'checked' : ''} ${repEtat.valide ? 'disabled' : ''}>
                    <span style="flex:1;">${ans.text}</span>
                    ${badgeJuste}
                  </label>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }

      analyseHtml = `
        <div style="background:#f8fafc; border:1.5px solid #cbd5e1; border-radius:12px; padding:14px; margin-bottom:16px;">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <span style="background:#ede9fe; color:#5b21b6; padding:4px 11px; border-radius:99px; font-size:0.78rem; font-weight:800;">
              🔍 Analyse méthodologique de la situation (Compétence C2)
            </span>
            <span style="font-size:0.78rem; font-weight:800; color:#475569;">Étape ${qIdx + 1} sur ${totalEtapes} (${pctProg} % validé)</span>
          </div>

          <div style="width:100%; height:8px; background:#e2e8f0; border-radius:99px; overflow:hidden; margin-bottom:12px;">
            <div style="width:${Math.max(pctProg, Math.round(((qIdx + (repEtat.valide ? 1 : 0)) / totalEtapes) * 100))}%; height:100%; background:linear-gradient(90deg, #7c3aed, #16a34a); transition:width 0.3s ease;"></div>
          </div>

          ${analyse.consigne ? `<p style="margin:0 0 12px 0; font-size:0.85rem; color:#475569;">${analyse.consigne}</p>` : ''}

          ${questionCouranteHtml}

          <div style="margin-top:12px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
            <button type="button" class="btn" style="background:#e2e8f0; color:#334155; margin:0; padding:7px 12px; font-size:0.82rem; ${qIdx === 0 ? 'opacity:0.45; cursor:not-allowed;' : ''}" ${qIdx === 0 ? 'disabled' : ''} onclick="naviguerQuestionIntro(-1)">
              ← Étape précédente
            </button>

            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${!repEtat.valide ? `
                <button type="button" class="btn" style="background:#2563eb; color:#ffffff; margin:0; padding:8px 16px; font-size:0.86rem; font-weight:700;" onclick="validerQuestionIntro(${qIdx})">
                  Valider ma réponse
                </button>
              ` : (qIdx < totalEtapes - 1 ? `
                <button type="button" class="btn btn-success" style="margin:0; padding:8px 16px; font-size:0.86rem; font-weight:700;" onclick="naviguerQuestionIntro(1)">
                  Étape suivante (${qIdx + 2}/${totalEtapes}) →
                </button>
              ` : `
                <button type="button" class="btn btn-success" style="margin:0; padding:8px 16px; font-size:0.86rem; font-weight:700;" onclick="window.revoirAnalyseIntro=false; rendreInterfaceParcoursGrains();">
                  Terminer l'analyse et voir la synthèse ✓
                </button>
              `)}
            </div>
          </div>
        </div>
      `;
    }

    // Une fois l'analyse terminée, la dernière étape disparaît et les 3 panneaux apparaissent au même niveau
    const panneauxFinAnalyseHtml = (analyseTerminee && !window.revoirAnalyseIntro) ? `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
        <span style="background:#dcfce7; color:#15803d; padding:4px 11px; border-radius:99px; font-size:0.78rem; font-weight:800;">
          ✅ Analyse de la situation terminée
        </span>
        ${aDesQuestions ? `<button type="button" class="btn" style="background:#e2e8f0; color:#334155; padding:4px 10px; font-size:0.76rem; font-weight:700; margin:0;" onclick="window.revoirAnalyseIntro=true; window.indexQuestionIntro=0; rendreInterfaceParcoursGrains();">Revoir les étapes</button>` : ''}
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:12px; align-items:stretch; margin-bottom:16px;">
        ${aDesQuestions && analyse.synthese_problematique ? `
          <div style="background:#eff6ff; border:1.5px solid #93c5fd; border-top:4px solid #2563eb; padding:12px 14px; border-radius:10px; color:#1e3a8a; display:flex; flex-direction:column;">
            <div style="font-weight:800; color:#1d4ed8; font-size:0.88rem; margin-bottom:6px;">💡 Problématique du parcours :</div>
            <div style="font-size:0.87rem; font-weight:700; line-height:1.5; color:#0f172a;">« ${analyse.synthese_problematique} »</div>
          </div>
        ` : ''}

        <div style="background:#f8fafc; border:1.5px solid #cbd5e1; border-top:4px solid #475569; border-radius:10px; padding:12px 14px; display:flex; flex-direction:column;">
          <div style="font-weight:800; color:#0f172a; font-size:0.88rem; margin-bottom:4px;">🧭 Ce que tu vas apprendre pour résoudre ce problème :</div>
          <div style="font-size:0.84rem; line-height:1.45;">${objHtml}</div>
        </div>

        ${intro.enjeu_examen ? `
          <div style="background:#f0fdf4; border:1.5px solid #86efac; border-top:4px solid #16a34a; padding:12px 14px; border-radius:10px; color:#14532d; display:flex; flex-direction:column;">
            <div style="font-weight:800; color:#15803d; font-size:0.88rem; margin-bottom:6px;">🎓 Objectif Bac Pro PSE :</div>
            <div style="font-size:0.84rem; line-height:1.45;">${intro.enjeu_examen}</div>
          </div>
        ` : ''}
      </div>
    ` : '';

    zoneQuiz.innerHTML = barreSimuProfHtml + `
      <div style="background:#ffffff; border:1.5px solid #bae6fd; border-radius:14px; padding:18px; box-shadow:0 4px 14px rgba(15,23,42,0.05);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <span style="background:#e0f2fe; color:#0369a1; padding:4px 11px; border-radius:99px; font-size:0.78rem; font-weight:800;">
            🎯 Pourquoi ce parcours ? — Situation de départ & Analyse C2
          </span>
          ${intro.duree_estimee ? `<span style="background:#f1f5f9; color:#475569; padding:4px 10px; border-radius:99px; font-size:0.76rem; font-weight:700;">⏱️ ${intro.duree_estimee}</span>` : ''}
        </div>
        <h2 style="margin:0 0 12px 0; font-size:1.18rem; color:#0f172a;">${p.titre}</h2>

        <div style="background:#fffbeb; border-left:4px solid #f59e0b; padding:12px 14px; border-radius:8px; margin-bottom:14px; color:#78350f; line-height:1.6;">
          <div style="font-weight:800; margin-bottom:4px; color:#92400e;">📌 La situation problème à analyser :</div>
          <div>${intro.situation_declenchante || ''}</div>
        </div>

        ${analyseHtml}

        ${panneauxFinAnalyseHtml}

        <button type="button" class="btn btn-success" style="width:100%; justify-content:center; padding:12px 16px; font-size:0.96rem; font-weight:800;" onclick="window.etapeGrainCourante='sommaire'; rendreInterfaceParcoursGrains();">
          Accéder aux étapes du parcours →
        </button>
      </div>
    `;
    return;
  }

  // ==================== VUE 1 : SOMMAIRE DES GRAINS ====================
  if (window.etapeGrainCourante === "sommaire" || !window.grainCourantId) {
    zoneQuiz.innerHTML = barreSimuProfHtml + `
      <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:16px; margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">
          <div>
            <h3 style="margin:0; color:#0f172a; font-size:1.08rem;">📚 Étapes de votre séquence d'apprentissage</h3>
            <p style="margin:4px 0 0 0; font-size:0.84rem; color:#475569;">Réalisez les grains ouverts par votre professeur. Chaque grain comporte un mini-cours et des exercices guidés.</p>
            ${p.introduction ? `<div style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap;"><div style="margin-top:8px;"><button type="button" class="btn" style="background:#fffbeb; color:#92400e; border:1px solid #fcd34d; padding:5px 12px; font-size:0.82rem; font-weight:700;" onclick="ouvrirIntroductionParcours()">🎯 Revoir la situation de départ</button></div><button type="button" class="btn" style="background:#eff6ff; color:#0369a1; border:1px solid #93c5fd; padding:5px 12px; font-size:0.82rem; font-weight:700;" onclick="ouvrirCoursCompletParcours()">📖 Revoir le cours</button></div>` : ''}
          </div>
          <div style="background:#eff6ff; border:1px solid #bfdbfe; border-radius:10px; padding:8px 14px; text-align:center;">
            <div style="font-size:0.72rem; font-weight:700; color:#1d4ed8; text-transform:uppercase;">Note provisoire</div>
            <div style="font-size:1.25rem; font-weight:800; color:#1e3a8a;">${bilan.noteGlobale20.toFixed(1)} / 20</div>
          </div>
        </div>

        <div style="display:flex; flex-direction:column; gap:10px;">
          ${p.grains.map((g, idx) => {
            const etatG = window.etatProgressionGrains[g.id] || {};
            const estOuvert = g.statut === "ouvert";
            const estCloture = g.statut === "cloture";
            const estPause = g.statut === "pause";

            let badgeStatut = `<span style="background:#f1f5f9; color:#64748b; padding:3px 9px; border-radius:99px; font-size:0.75rem; font-weight:700;">⏸️ En pause (à venir)</span>`;
            if (estOuvert) badgeStatut = `<span style="background:#dcfce7; color:#15803d; padding:3px 9px; border-radius:99px; font-size:0.75rem; font-weight:700;">🔓 Ouvert</span>`;
            if (estCloture) badgeStatut = `<span style="background:#dbeafe; color:#1d4ed8; padding:3px 9px; border-radius:99px; font-size:0.75rem; font-weight:700;">✅ Clôturé</span>`;

            const noteGrainTxt = (etatG.termine && typeof etatG.note_grain === "number")
              ? `<span style="background:#fef9c3; color:#854d0e; border:1px solid #fde047; padding:3px 9px; border-radius:8px; font-size:0.8rem; font-weight:800;">Note : ${etatG.note_grain.toFixed(1)} / 20</span>`
              : ``;

            const estBonus = Boolean(g.est_bonus);
            const principauxSommaire = (p.grains || []).filter(gr => !gr.est_bonus);
            const tousPrincipauxOk = principauxSommaire.length > 0 && principauxSommaire.every(gr => (window.etatProgressionGrains[gr.id] || {}).termine);
            const bonusDebloque = estBonus && tousPrincipauxOk;

            if (estBonus && !bonusDebloque) {
              badgeStatut = `<span style="background:#fef3c7; color:#92400e; padding:3px 9px; border-radius:99px; font-size:0.75rem; font-weight:800;">🌟 Bonus (+2 pts) — À débloquer</span>`;
            } else if (bonusDebloque && !estCloture) {
              badgeStatut = `<span style="background:#fef3c7; color:#b45309; padding:3px 9px; border-radius:99px; font-size:0.75rem; font-weight:800;">🌟 Bonus débloqué (+2 pts)</span>`;
            }

            let boutonAction = ``;
            if ((estPause && !bonusDebloque) && !estSimuProf) {
              boutonAction = `<button id="btn_acces_${g.id}" type="button" class="btn" style="background:#f59e0b; color:#ffffff; border:1px solid #d97706; margin:0; padding:8px 14px; font-size:0.84rem; font-weight:700;" onclick="verifierEtOuvrirGrain('${g.id}')">🔑 Accès</button>`;
            } else if (estPause && !bonusDebloque && estSimuProf) {
              boutonAction = `<button type="button" class="btn" style="background:#7c3aed; color:#ffffff; margin:0; padding:8px 14px; font-size:0.84rem;" onclick="ouvrirGrainEleve('${g.id}', false)">👁️ Tester (en pause)</button>`;
            } else if ((estOuvert || bonusDebloque) && (!etatG.termine || g.refaire_autorise)) {
              if (estBonus) {
                const labelBonus = etatG.termine ? "🌟 Revoir ce bonus" : "🌟 Découvrir ce bonus (optionnel)";
                boutonAction = `<button type="button" class="btn" style="background:#d97706; color:#ffffff; border:1px solid #b45309; margin:0; padding:8px 14px; font-size:0.84rem; font-weight:700;" onclick="ouvrirGrainEleve('${g.id}', ${etatG.termine ? 'true' : 'false'})">${labelBonus}</button>`;
              } else {
                const labelBtn = etatG.termine ? "🔄 Refaire ce grain" : "▶️ Commencer ce grain";
                boutonAction = `<button type="button" class="btn btn-success" style="margin:0; padding:8px 14px; font-size:0.84rem;" onclick="ouvrirGrainEleve('${g.id}', ${etatG.termine ? 'true' : 'false'})">${labelBtn}</button>`;
              }
            } else {
              boutonAction = `<button type="button" class="btn" style="background:#0284c7; margin:0; padding:7px 12px; font-size:0.82rem;" onclick="consulterCapsuleSeule('${g.id}')">📖 Relire le cours</button>`;
            }

            const infoModeGrain = estOuvert
              ? (g.refaire_autorise ? ' • 🔄 Entraînement libre (refaire autorisé)' : ' • 📝 1 seule tentative évaluée')
              : '';
            return `
              <div style="background:${estBonus ? '#fffbeb' : '#ffffff'}; border:1.5px solid ${estBonus ? '#f59e0b' : (estOuvert ? '#86efac' : '#e2e8f0')}; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
                <div style="flex:1; min-width:220px;">
                  <div style="font-size:0.96rem; font-weight:700; color:#0f172a; margin-bottom:6px;">${g.titre}</div>
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:0.78rem; color:#64748b;">
                    ${badgeStatut}
                    ${noteGrainTxt}
                    <span>${g.questions.length} question(s)${infoModeGrain}</span>
                  </div>
                </div>
                <div>${boutonAction}</div>
              </div>
            `;
          }).join('')}
        </div>

        ${(() => {
          const totalGrains = Array.isArray(p.grains) ? p.grains.length : 0;
          const nbTerminesTotal = (p.grains || []).filter(gr => window.etatProgressionGrains[gr.id]?.termine).length;
          const parcoursComplet = estSimuProf || (totalGrains > 0 && nbTerminesTotal >= totalGrains);
          if (!parcoursComplet) return '';
          return `
            <div style="margin-top:14px; background:#f0fdf4; border:1.5px solid #86efac; border-radius:10px; padding:12px 14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
              <div>
                <div style="font-weight:800; color:#15803d; font-size:0.9rem;">🎉 Parcours terminé ! Tu as complété toutes les étapes.</div>
                <div style="font-size:0.78rem; color:#166534;">Vous pouvez maintenant consulter et réviser l'intégralité du cours.</div>
              </div>
              <button type="button" class="btn" style="background:#0284c7; margin:0; padding:8px 14px; font-size:0.84rem;" onclick="ouvrirCoursCompletParcours()">
                📖 Consulter le cours complet (document ressource)
              </button>
            </div>
          `;
        })()}

        <div id="zone-arene-sommaire-parcours"></div>

        <div style="margin-top:18px; padding-top:14px; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">
          <button type="button" class="btn" style="background:#64748b; margin:0; padding:8px 14px; font-size:0.84rem;" onclick="quitterVersTableauBordGrains()">
            ← Retour à mon espace
          </button>
          <span id="badgeAutoSaveGrains" style="font-size:0.8rem; color:#15803d; font-weight:600; display:inline-flex; align-items:center; gap:5px;">
            ✓ Progression enregistrée automatiquement
          </span>
        </div>
      </div>
    `;
    if (!estSimuProf && window.AreneSprint && typeof window.AreneSprint.verifierPourSommaire === "function") {
      const sidSommaire = p.seance_id || (typeof currentSeanceId !== "undefined" ? currentSeanceId : null);
      window.AreneSprint.verifierPourSommaire(sidSommaire);
    }
    return;
  }

  const grain = p.grains.find(g => g.id === window.grainCourantId);
  if (!grain) {
    window.etapeGrainCourante = "sommaire";
    rendreInterfaceParcoursGrains();
    return;
  }

  // ==================== VUE 2 : QUESTION D'AMORCE ====================
  if (window.etapeGrainCourante === "amorce" && grain.amorce) {
    zoneQuiz.innerHTML = barreSimuProfHtml + `
      <div style="background:#fffbeb; border:1.5px solid #fde68a; border-radius:12px; padding:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <span style="background:#fef3c7; color:#92400e; padding:3px 10px; border-radius:99px; font-size:0.76rem; font-weight:800;">⚡ Étape 1/4 — Question flash d'accroche</span>
          <button type="button" style="background:none; border:none; color:#64748b; cursor:pointer; font-size:0.82rem;" onclick="retourSommaireGrains()">✕ Sommaire</button>
        </div>
        <h3 style="margin:0 0 10px 0; color:#0f172a; font-size:1.02rem;">${grain.titre}</h3>
        <p style="font-weight:700; color:#1e293b; font-size:0.95rem; margin-bottom:12px;">${grain.amorce.enonce}</p>
        <div style="display:flex; flex-direction:column; gap:8px;">
          ${grain.amorce.options.map((opt, idx) => `
            <button type="button" class="btn" style="background:#ffffff; color:#0f172a; border:1.5px solid #cbd5e1; text-align:left; justify-content:flex-start; padding:10px 14px; font-size:0.9rem; margin:0;"
                    onclick="repondreAmorceGrain(${idx})">
              ${opt}
            </button>
          `).join('')}
        </div>
        <div id="feedbackAmorceBox" style="margin-top:12px;"></div>
      </div>
    `;
    return;
  }

  // ==================== VUE 3 : CAPSULE RESSOURCE ====================
  if (window.etapeGrainCourante === "capsule") {
    const modeLectureSeule = Boolean(window.lectureSeuleCapsuleGrain);
    zoneQuiz.innerHTML = barreSimuProfHtml + `
      <div style="background:#ffffff; border:1.5px solid #bae6fd; border-radius:12px; padding:18px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px;">
          <span style="background:#e0f2fe; color:#0369a1; padding:3px 10px; border-radius:99px; font-size:0.76rem; font-weight:800;">📖 Étape 2/4 — L'essentiel du cours</span>
          <button type="button" style="background:none; border:none; color:#64748b; cursor:pointer; font-size:0.82rem;" onclick="retourSommaireGrains()">✕ Sommaire</button>
        </div>
        <div class="capsule-cours-body" style="font-size:0.96rem; line-height:1.65; color:#1e293b; background:#f8fafc; padding:14px 16px; border-radius:10px; border:1px solid #e2e8f0;">
          ${grain.capsule_html}
        </div>
        ${modeLectureSeule && grain.synthese_flash ? `
          <div style="margin-top:12px; background:#f0fdf4; border-left:4px solid #16a34a; padding:10px 14px; border-radius:8px; color:#14532d; font-size:0.9rem;">
            <strong>💡 ${grain.synthese_flash}</strong>
          </div>
        ` : ''}
        <div style="margin-top:16px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
          <button type="button" class="btn" style="background:#64748b; margin:0;" onclick="retourSommaireGrains()">← Sommaire</button>
          ${!modeLectureSeule ? `
            <button type="button" class="btn btn-success" style="margin:0; padding:10px 18px;" onclick="passerAuxQuestionsGrain()">
              J'ai compris — Passer aux exercices (${grain.questions.length}) →
            </button>
          ` : ''}
        </div>
      </div>
    `;
    return;
  }

  // ==================== VUE 4 : QUESTIONS PROGRESSIVES DU GRAIN ====================
  if (window.etapeGrainCourante === "question") {
    const q = grain.questions[window.indexQuestionDansGrain];
    if (!q) {
      terminerGrainCourant();
      return;
    }

    let zoneReponseHtml = '';
    if (q.type === "multichoice") {
      const inputType = q.single ? "radio" : "checkbox";
      zoneReponseHtml = `
        <div style="display:flex; flex-direction:column; gap:8px; margin-top:12px;">
          ${(q.answers || []).map((a, idx) => `
            <label id="grain_lbl_${idx}" style="display:flex; align-items:flex-start; gap:10px; padding:10px 12px; border:1.5px solid #cbd5e1; border-radius:8px; background:#ffffff; cursor:pointer;">
              <input type="${inputType}" name="grain_q_ans" value="${idx}" style="margin-top:3px;">
              <span style="font-size:0.92rem; color:#0f172a;">${a.text}</span>
            </label>
          `).join('')}
        </div>
      `;
    } else if (q.type === "matching") {
      zoneReponseHtml = `
        <div style="display:flex; flex-direction:column; gap:8px; margin-top:12px;">
          ${(q.subquestions || []).map((sub, sIdx) => `
            <div id="grain_match_row_${sIdx}" class="grain-match-row" style="display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:8px; align-items:center; padding:8px 10px; border:1px solid #cbd5e1; border-radius:8px; background:#f8fafc;">
              <div style="font-size:0.88rem; font-weight:600; color:#1e293b;">${sub.question}</div>
              <select name="grain_match_sel_${sIdx}" class="input-field grain-match-select" style="margin:0; padding:7px 9px; font-size:0.86rem; width:100%; min-width:0; max-width:100%; box-sizing:border-box;">
                <option value="">-- Choisir --</option>
                ${(q.choices || []).map(ch => `<option value="${String(ch).replace(/"/g, '&quot;')}">${ch}</option>`).join('')}
              </select>
            </div>
          `).join('')}
        </div>
      `;
    } else if (q.type === "cloze" && Array.isArray(q.etapes)) {
      let htmlCloze = q.enonce_template || q.enonce;
      q.etapes.forEach((et, eIdx) => {
        const selectHtml = `
          <select id="grain_cloze_${eIdx}" class="input-field grain-cloze-select" style="display:inline-block; max-width:100%; min-width:0; box-sizing:border-box;" margin:2px 4px; padding:4px 8px; font-size:0.88rem; font-weight:700; border-color:#0284c7; background:#f0f9ff;">
            <option value="">-- Choisir --</option>
            ${(et.options || []).map(o => { const lbl = (typeof o === 'object' && o !== null) ? (o.text !== undefined ? o.text : (o.label !== undefined ? o.label : '')) : o; const safeLbl = String(lbl !== undefined ? lbl : ''); const escAttr = safeLbl.replace(/"/g, '&quot;'); return `<option value="${escAttr}">${safeLbl}</option>`; }).join('')}
          </select>
        `;
        htmlCloze = htmlCloze.replace(`[[CLOZE_STEP_${eIdx}]]`, selectHtml);
      });
      zoneReponseHtml = `<div style="margin-top:12px; line-height:1.8; font-size:0.93rem;">${htmlCloze}</div>`;
    } else if (q.type === "ordering" && Array.isArray(q.items)) {
      const cleOrderingUnique = getIdentifiantModuleGrain() + "__" + String(grain.id || "") + "__" + String(window.indexQuestionDansGrain);
      if (!window.grainOrderingReserve || window.grainOrderingQIdx !== cleOrderingUnique) {
        window.grainOrderingQIdx = cleOrderingUnique;
        window.grainOrderingSelected = [];
        window.grainOrderingReserve = melangerAvecCle(q.items, getCodeEleveActifGrains() + "_" + cleOrderingUnique);
      }
      zoneReponseHtml = `
        <div style="margin-top:12px; display:flex; flex-direction:column; gap:10px;">
          <div style="background:#f0fdf4; border:1.5px dashed #4ade80; border-radius:8px; padding:10px;">
            <div style="font-size:0.78rem; font-weight:800; color:#15803d; margin-bottom:6px;">1. Votre procédure dans l'ordre chronologique (cliquez pour retirer) :</div>
            <div id="grainOrderingSelectedZone" style="display:flex; flex-direction:column; gap:6px;"></div>
          </div>
          <div style="background:#f8fafc; border:1.5px solid #cbd5e1; border-radius:8px; padding:10px;">
            <div style="font-size:0.78rem; font-weight:800; color:#475569; margin-bottom:6px;">2. Étapes disponibles (cliquez pour ajouter — laissez les intrus ici) :</div>
            <div id="grainOrderingReserveZone" style="display:flex; flex-direction:column; gap:6px;"></div>
          </div>
        </div>
      `;
    }

    zoneQuiz.innerHTML = barreSimuProfHtml + `
      <div style="background:#ffffff; border:1.5px solid #cbd5e1; border-radius:12px; padding:16px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:10px;">
          <span style="background:#ede9fe; color:#6d28d9; padding:3px 10px; border-radius:99px; font-size:0.76rem; font-weight:800;">
            ✍️ Étape 3/4 — Exercice ${window.indexQuestionDansGrain + 1} / ${grain.questions.length} • Compétence ${q.competence_code || 'C1'}
          </span>
          <div style="display:flex; gap:8px; align-items:center;">
            <button type="button" class="btn" style="background:#e0f2fe; color:#0369a1; margin:0; padding:4px 10px; font-size:0.78rem;" onclick="ouvrirAideCapsuleModal()">📖 Relire le mini-cours</button>
            <button type="button" style="background:none; border:none; color:#64748b; cursor:pointer; font-size:0.82rem;" onclick="retourSommaireGrains()">✕ Sommaire</button>
          </div>
        </div>

        ${q.type === "cloze" && Array.isArray(q.etapes) ? "" : `<div style="font-size:0.96rem; color:#0f172a; line-height:1.55;">${q.enonce}</div>`}
        ${zoneReponseHtml}

        <div id="grainQuestionFeedback" style="margin-top:12px;"></div>

        <div style="margin-top:16px; display:flex; gap:10px;">
          <button type="button" id="btnValiderQuestionGrain" class="btn btn-success" style="flex:1; justify-content:center; padding:11px;" onclick="validerQuestionDansGrain()">
            Valider ma réponse
          </button>
          <button type="button" id="btnSuivanteQuestionGrain" class="btn" style="display:none; flex:1; justify-content:center; padding:11px; background:#0284c7;" onclick="passerQuestionSuivanteDansGrain()">
            Continuer →
          </button>
        </div>
      </div>

      <!-- Modale rapide de relecture de la capsule -->
      <div id="modalCapsuleAideRapide" style="display:none; position:fixed; inset:0; background:rgba(15,23,42,0.65); z-index:9999; padding:16px; overflow-y:auto;">
        <div style="background:#ffffff; max-width:680px; margin:20px auto; border-radius:12px; padding:18px; box-shadow:0 20px 40px rgba(0,0,0,0.25);">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; border-bottom:1px solid #e2e8f0; padding-bottom:8px;">
            <strong style="color:#0369a1;">📖 Mini-cours — ${grain.titre}</strong>
            <button type="button" onclick="document.getElementById('modalCapsuleAideRapide').style.display='none'" style="background:none; border:none; font-size:1.2rem; cursor:pointer;">✕</button>
          </div>
          <div style="font-size:0.94rem; line-height:1.6; color:#1e293b;">${grain.capsule_html}</div>
        </div>
      </div>
    `;

    if (q.type === "ordering") {
      rafraichirZonesOrderingGrain();
    }
    if (q.type === "matching" && typeof syncMatchCards === "function") {
      syncMatchCards();
    }
    return;
  }

  // ==================== VUE 5 : SYNTHÈSE FLASH & BILAN DU GRAIN ====================
  if (window.etapeGrainCourante === "synthese") {
    const etatG = window.etatProgressionGrains[grain.id] || {};
    const noteG = typeof etatG.note_grain === "number" ? etatG.note_grain : 0;
    zoneQuiz.innerHTML = barreSimuProfHtml + `
      <div style="background:#f0fdf4; border:1.5px solid #86efac; border-radius:12px; padding:18px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <span style="background:#dcfce7; color:#15803d; padding:3px 10px; border-radius:99px; font-size:0.76rem; font-weight:800;">🏆 Étape 4/4 — Grain terminé !</span>
          <strong style="font-size:1.1rem; color:#15803d;">Note du grain : ${noteG.toFixed(1)} / 20</strong>
        </div>
        <h3 style="margin:0 0 10px 0; color:#0f172a; font-size:1.05rem;">${grain.titre}</h3>
        ${grain.synthese_flash ? `
          <div style="background:#ffffff; border-left:4px solid #16a34a; padding:12px 14px; border-radius:8px; color:#1e293b; font-size:0.94rem; line-height:1.55; margin-bottom:14px;">
            <strong>💡 ${grain.synthese_flash}</strong>
          </div>
        ` : ''}
        <div style="display:flex; justify-content:flex-end; gap:10px; flex-wrap:wrap;">
          <button type="button" class="btn btn-success" style="margin:0; padding:10px 18px;" onclick="retourSommaireGrains()">
            Continuer vers le sommaire de la séquence →
          </button>
        </div>
      </div>
    `;
  }
  } finally { window.__renduGrainsEnCours = false; }
}

function ouvrirAideCapsuleModal() {
  const m = document.getElementById('modalCapsuleAideRapide');
  if (m) m.style.display = 'block';
}

function rafraichirZonesOrderingGrain() {
  const selZone = document.getElementById('grainOrderingSelectedZone');
  const resZone = document.getElementById('grainOrderingReserveZone');
  if (!selZone || !resZone) return;

  selZone.innerHTML = window.grainOrderingSelected.length === 0
    ? `<div style="font-size:0.8rem; color:#64748b; font-style:italic;">Cliquez sur la première étape ci-dessous...</div>`
    : window.grainOrderingSelected.map((it, idx) => `
      <button type="button" class="btn" style="background:#ffffff; color:#0f172a; border:1px solid #22c55e; text-align:left; justify-content:flex-start; margin:0; padding:7px 10px; font-size:0.85rem;"
              onclick="retirerOrderingGrain(${idx})">
        <strong style="color:#16a34a; margin-right:6px;">${idx + 1}.</strong> ${it.text}
      </button>
    `).join('');

  resZone.innerHTML = window.grainOrderingReserve.map((it, idx) => `
    <button type="button" class="btn" style="background:#ffffff; color:#0f172a; border:1px solid #cbd5e1; text-align:left; justify-content:flex-start; margin:0; padding:7px 10px; font-size:0.85rem;"
            onclick="ajouterOrderingGrain(${idx})">
      + ${it.text}
    </button>
  `).join('');
}

function ajouterOrderingGrain(resIdx) {
  const it = window.grainOrderingReserve.splice(resIdx, 1)[0];
  if (it) window.grainOrderingSelected.push(it);
  rafraichirZonesOrderingGrain();
}

function retirerOrderingGrain(selIdx) {
  const it = window.grainOrderingSelected.splice(selIdx, 1)[0];
  if (it) window.grainOrderingReserve.push(it);
  rafraichirZonesOrderingGrain();
}

function afficherAvertissementEvalFinale(grainId, reinitialiser) {
  let mod = document.getElementById("modalAvertissementEvalFinale");
  if (mod) mod.remove();
  mod = document.createElement("div");
  mod.id = "modalAvertissementEvalFinale";
  mod.setAttribute("style", "position:fixed !important; top:0 !important; left:0 !important; width:100vw !important; height:100vh !important; background:rgba(15,23,42,0.75) !important; z-index:99999 !important; display:flex !important; align-items:center !important; justify-content:center !important; padding:16px !important; box-sizing:border-box !important;");
  mod.innerHTML = "<div style=\"background:#ffffff;border-radius:12px;max-width:480px;width:100%;padding:22px;box-shadow:0 20px 40px rgba(0,0,0,0.35);border:2px solid #16a34a;color:#0f172a;\"><div style=\"font-size:1.1rem;font-weight:800;color:#0f172a;margin-bottom:10px;\">🎯 Évaluation finale</div><p style=\"margin:0 0 18px 0;font-size:0.96rem;line-height:1.55;color:#334155;\">Tu as bien revu le cours ? Alors tu peux commencer le QCM final.</p><div style=\"display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap;\"><button type=\"button\" id=\"btnVoirCoursEvalFinale\" class=\"btn\" style=\"background:#eff6ff;color:#0369a1;border:1px solid #93c5fd;margin:0;padding:10px 14px;font-weight:700;\">📖 Voir le cours</button><button type=\"button\" id=\"btnDemarrerEvalFinale\" class=\"btn btn-success\" style=\"margin:0;padding:10px 16px;font-weight:700;\">▶️ Commencer l\x27évaluation finale</button></div></div>";
  (document.body || document.documentElement).appendChild(mod);
  const btnCours = document.getElementById("btnVoirCoursEvalFinale");
  const btnDemarrer = document.getElementById("btnDemarrerEvalFinale");
  if (btnCours) {
    btnCours.addEventListener("click", function(ev) {
      ev.preventDefault();
      ev.stopPropagation();
      mod.remove();
      if (typeof ouvrirCoursCompletParcours === "function") ouvrirCoursCompletParcours();
    });
  }
  if (btnDemarrer) {
    btnDemarrer.addEventListener("click", function(ev) {
      ev.preventDefault();
      ev.stopPropagation();
      mod.remove();
      ouvrirGrainEleve(grainId, reinitialiser, true);
    });
  }
}
function ouvrirGrainEleve(grainId, reinitialiser = false, confirmeEvalFinale = false) {
  if (typeof window.ajouterLogDiagEleve === "function") window.ajouterLogDiagEleve("ouvrirGrainEleve(" + grainId + ", reinit=" + reinitialiser + ", conf=" + confirmeEvalFinale + ")");
  const grainsArr = (window.parcoursGrainsActif && Array.isArray(window.parcoursGrainsActif.grains)) ? window.parcoursGrainsActif.grains : [];
  const grain = grainsArr.find(g => String(g.id) === String(grainId));
  if (!grain) {
    return;
  }
  const estEval = estGrainEvaluationFinale(grain);
  if (estEval && !confirmeEvalFinale) {
    afficherAvertissementEvalFinale(grain.id, reinitialiser);
    return;
  }
  if (reinitialiser) {
    window.etatProgressionGrains[grain.id] = { reponses_q: {}, termine: false };
    if (typeof sauvegarderProgressionGrainsLocale === "function") sauvegarderProgressionGrainsLocale(window.parcoursGrainsActif);
  }
  window.grainCourantId = grain.id;
  window.lectureSeuleCapsuleGrain = false;
  window.indexQuestionDansGrain = 0;
  window.secondEssaiEnCours = false;
  const aCapsule = Boolean(grain.capsule_html && String(grain.capsule_html).replace(/<[^>]*>/g, "").trim() !== "");
  const aQuestions = Array.isArray(grain.questions) && grain.questions.length > 0;
  if (grain.amorce) {
    window.etapeGrainCourante = "amorce";
  } else if (!aCapsule && aQuestions) {
    window.etapeGrainCourante = "question";
  } else {
    window.etapeGrainCourante = "capsule";
  }
  if (typeof window.ajouterLogDiagEleve === "function") window.ajouterLogDiagEleve("Rendu etape=" + window.etapeGrainCourante + " qs=" + (grain.questions ? grain.questions.length : 0));
  rendreInterfaceParcoursGrains();
}

function consulterCapsuleSeule(grainId) {
  window.grainCourantId = grainId;
  window.lectureSeuleCapsuleGrain = true;
  window.etapeGrainCourante = "capsule";
  rendreInterfaceParcoursGrains();
}

function retourSommaireGrains() {
  window.grainCourantId = null;
  window.grainOrderingReserve = null;
  window.grainOrderingSelected = [];
  window.grainOrderingQIdx = null;
  window.etapeGrainCourante = "sommaire";
  rendreInterfaceParcoursGrains();
}

function repondreAmorceGrain(idxChoisi) {
  const grain = window.parcoursGrainsActif?.grains.find(g => g.id === window.grainCourantId);
  if (!grain || !grain.amorce) return;
  if (!window.etatProgressionGrains[grain.id]) window.etatProgressionGrains[grain.id] = {};
  const etatG = window.etatProgressionGrains[grain.id];
  const dejaTentee = Boolean(etatG.amorce_tentee);
  etatG.amorce_tentee = true;
  const estJuste = Number(idxChoisi) === Number(grain.amorce.correct);
  let badgeBonusHtml = "";
  const ptsAmorce = Number(grain.amorce.points_bonus ?? window.parcoursGrainsActif?.parametres?.points_bonus_amorce ?? 5);
  if (estJuste && (!dejaTentee || etatG.amorce_reussie_1er_coup)) {
    etatG.amorce_reussie_1er_coup = true;
    badgeBonusHtml = `<div style="margin-top:6px; display:inline-block; background:#fef9c3; border:1px solid #eab308; color:#854d0e; font-weight:800; padding:3px 10px; border-radius:99px; font-size:0.8rem;">🌟 +${ptsAmorce} points bonus cagnottés ! (50 pts = +1 pt en éval)</div>`;
  }
  if (typeof sauvegarderProgressionGrainsLocale === "function") sauvegarderProgressionGrainsLocale(window.parcoursGrainsActif);
  const fbBox = document.getElementById('feedbackAmorceBox');
  if (fbBox) {
    fbBox.innerHTML = `
      <div style="background:${estJuste ? '#dcfce7' : '#fef3c7'}; border:1px solid ${estJuste ? '#86efac' : '#fcd34d'}; border-radius:8px; padding:10px 12px; color:#0f172a; font-size:0.88rem;">
        <strong>${estJuste ? '✅ Bien vu !' : '💡 Réponse attendue : ' + grain.amorce.options[grain.amorce.correct]}</strong>
        ${badgeBonusHtml}
        <p style="margin:4px 0 10px 0;">${grain.amorce.explication || ''}</p>
        <button type="button" class="btn btn-success" style="margin:0; padding:8px 16px;" onclick="window.etapeGrainCourante='capsule'; rendreInterfaceParcoursGrains();">
          Découvrir le mini-cours →
        </button>
      </div>
    `;
  }
}

function passerAuxQuestionsGrain() {
  window.indexQuestionDansGrain = 0;
  window.secondEssaiEnCours = false;
  window.etapeGrainCourante = "question";
  rendreInterfaceParcoursGrains();
}

function validerQuestionDansGrain() {
  try {
  const grain = window.parcoursGrainsActif?.grains.find(g => g.id === window.grainCourantId);
  if (!grain) return;
  const q = grain.questions[window.indexQuestionDansGrain];
  if (!q) return;

  const params = window.parcoursGrainsActif.parametres || {};
  const modeApprentissage = (params.mode_defaut !== "evaluation");
  const autoriserSecond = modeApprentissage && (params.autoriser_second_essai !== false);
  const coeffSecond = Number(params.coeff_second_essai) === 0.5 ? 0.5 : 1.0;

  let scoreObtenu = 0;
  const ptsMax = Number(q.points) || 1;
  let repTexte = "";
  let corrTexte = q.generalFeedback || "";
  const feedbacksDetails = [];

  if (q.type === "multichoice") {
    const checked = Array.from(document.querySelectorAll('input[name="grain_q_ans"]:checked'));
    if (checked.length === 0) {
      alert("Veuillez sélectionner au moins une réponse.");
      return;
    }
    let frac = 0;
    const textesChoix = [];
    checked.forEach(inp => {
      const idx = parseInt(inp.value, 10);
      const ans = q.answers[idx];
      if (ans) {
        const f = Number(ans.fraction) || 0;
        frac += f;
        textesChoix.push(ans.text);
        if (ans.feedback) {
          feedbacksDetails.push(`<li><strong>${ans.text} :</strong> ${ans.feedback}</li>`);
        }
      }
    });
    repTexte = textesChoix.join(" ; ");
    scoreObtenu = ptsMax * (Math.max(0, Math.min(100, frac)) / 100);
  } else if (q.type === "matching") {
    let complet = true;
    let corrects = 0;
    const assoc = [];
    (q.subquestions || []).forEach((sub, sIdx) => {
      const sel = document.querySelector(`select[name="grain_match_sel_${sIdx}"]`);
      if (!sel || !sel.value) complet = false;
      else {
        assoc.push(`${sub.question} → ${sel.value}`);
        if (String(sel.value || '').trim() === String(sub.answer || '').trim()) {
          corrects++;
        } else {
          feedbacksDetails.push(`<li><strong>${sub.question} :</strong> attendu → <em>${sub.answer}</em></li>`);
        }
      }
    });
    if (!complet) {
      alert("Veuillez associer toutes les lignes avant de valider.");
      return;
    }
    repTexte = assoc.join(" | ");
    scoreObtenu = ptsMax * (corrects / ((q.subquestions || []).length || 1));
  } else if (q.type === "cloze" && Array.isArray(q.etapes)) {
    let toutRempli = true;
    let poidsTot = 0;
    let poidsOk = 0;
    const reps = [];
    q.etapes.forEach((et, eIdx) => {
      const sel = document.getElementById(`grain_cloze_${eIdx}`);
      if (!sel || !sel.value) toutRempli = false;
      else {
        const p = Number(et.poids) || 1;
        poidsTot += p;
        reps.push(sel.value);
        const optChoisie = (et.options || []).find(o => o.text === sel.value);
        if (sel.value.trim().toLowerCase() === String(et.bonne_reponse || "").trim().toLowerCase()) {
          poidsOk += p;
          if (optChoisie && optChoisie.feedback) {
            feedbacksDetails.push(`<li><strong>${sel.value} :</strong> ${optChoisie.feedback}</li>`);
          }
        } else {
          const fbOpt = (optChoisie && optChoisie.feedback) ? ` (${optChoisie.feedback})` : "";
          feedbacksDetails.push(`<li><strong>${sel.value}${fbOpt}</strong> → attendu : <em>${et.bonne_reponse}</em></li>`);
        }
      }
    });
    if (!toutRempli) {
      alert("Veuillez compléter tous les menus déroulants.");
      return;
    }
    repTexte = reps.join(" / ");
    scoreObtenu = ptsMax * (poidsTot > 0 ? (poidsOk / poidsTot) : 0);
  } else if (q.type === "ordering" && Array.isArray(q.items)) {
    const attendues = q.items.filter(it => !it.distracteur);
    if (window.grainOrderingSelected.length === 0) {
      alert("Veuillez sélectionner au moins une étape dans l'ordre chronologique.");
      return;
    }
    let bienPlacees = 0;
    let intrusPlaces = 0;
    window.grainOrderingSelected.forEach((it, pos) => {
      if (it.distracteur) intrusPlaces++;
      else if (attendues[pos] && attendues[pos].text === it.text) bienPlacees++;
    });
    const ratio = attendues.length > 0 ? Math.max(0, (bienPlacees - (intrusPlaces * 0.5)) / attendues.length) : 0;
    scoreObtenu = ptsMax * ratio;
    repTexte = window.grainOrderingSelected.map((it, i) => `${i + 1}. ${it.text}`).join(" | ");
  }

  const estParfait = scoreObtenu >= (ptsMax - 0.01);
  const fbBox = document.getElementById('grainQuestionFeedback');

  // Gestion de l'indice d'étayage + second essai lors d'une première erreur
  if (!estParfait && autoriserSecond && !window.secondEssaiEnCours) {
    window.secondEssaiEnCours = true;
    if (fbBox) {
      fbBox.innerHTML = `
        <div style="background:#fffbeb; border:1.5px solid #f59e0b; border-radius:8px; padding:10px 12px; color:#78350f; font-size:0.88rem;">
          <strong>💡 Ce n'est pas tout à fait exact — Essayez une seconde fois !</strong>
          <p style="margin:4px 0 0 0;">${q.indice_etayage || "Relisez attentivement le mini-cours avant de corriger votre réponse."}</p>
        </div>
      `;
    }
    return;
  }

  if (window.secondEssaiEnCours && scoreObtenu > 0) {
    scoreObtenu = Number((scoreObtenu * coeffSecond).toFixed(2));
  }

  // Enregistrement de la réponse dans l'état du grain
  if (!window.etatProgressionGrains || typeof window.etatProgressionGrains !== "object") {
    window.etatProgressionGrains = {};
  }
  if (!window.etatProgressionGrains[grain.id] || typeof window.etatProgressionGrains[grain.id] !== "object") {
    window.etatProgressionGrains[grain.id] = { reponses_q: {}, termine: false };
  }
  if (!window.etatProgressionGrains[grain.id].reponses_q || typeof window.etatProgressionGrains[grain.id].reponses_q !== "object") {
    window.etatProgressionGrains[grain.id].reponses_q = {};
  }
  const etatRep = scoreObtenu >= (ptsMax - 0.01) ? "juste" : (scoreObtenu > 0 ? "partiel" : "faux");
  window.etatProgressionGrains[grain.id].reponses_q[window.indexQuestionDansGrain] = {
    score: Number(scoreObtenu.toFixed(2)),
    max: ptsMax,
    etat: etatRep,
    reponse_eleve: repTexte,
    correction: corrTexte
  };
  sauvegarderProgressionGrainsLocale(window.parcoursGrainsActif);

  if (q.type === "multichoice") {
    document.querySelectorAll('input[name="grain_q_ans"]').forEach(inp => {
      inp.disabled = true;
      const idx = parseInt(inp.value, 10);
      const ans = q.answers[idx];
      const lbl = document.getElementById(`grain_lbl_${idx}`);
      if (!ans || !lbl) return;
      if (Number(ans.fraction) > 0) {
        lbl.style.background = "#dcfce7";
        lbl.style.borderColor = "#22c55e";
      } else if (inp.checked) {
        lbl.style.background = "#fee2e2";
        lbl.style.borderColor = "#ef4444";
      }
    });
  } else if (q.type === "matching") {
    (q.subquestions || []).forEach((sub, sIdx) => {
      const sel = document.querySelector(`select[name="grain_match_sel_${sIdx}"]`);
      const row = document.getElementById(`grain_match_row_${sIdx}`);
      if (sel) sel.disabled = true;
      if (row && sel) {
        const okRow = String(sel.value || '').trim() === String(sub.answer || '').trim();
        row.style.background = okRow ? "#dcfce7" : "#fee2e2";
        row.style.borderColor = okRow ? "#22c55e" : "#ef4444";
      }
    });
  } else if (q.type === "cloze" && Array.isArray(q.etapes)) {
    q.etapes.forEach((et, eIdx) => {
      const sel = document.getElementById(`grain_cloze_${eIdx}`);
      if (!sel) return;
      sel.disabled = true;
      const ok = sel.value.trim().toLowerCase() === String(et.bonne_reponse || "").trim().toLowerCase();
      sel.style.background = ok ? "#dcfce7" : "#fee2e2";
      sel.style.borderColor = ok ? "#22c55e" : "#ef4444";
    });
  }

  const listeDetailsHtml = feedbacksDetails.length > 0
    ? `<ul style="margin:6px 0 4px 18px; padding:0;">${feedbacksDetails.join('')}</ul>`
    : '';

  const afficherRappelGlobal = corrTexte && (etatRep !== 'juste' || feedbacksDetails.length === 0);
  if (fbBox) {
    fbBox.innerHTML = `
      <div style="background:${etatRep === 'juste' ? '#dcfce7' : (etatRep === 'partiel' ? '#fef9c3' : '#fee2e2')}; border:1px solid ${etatRep === 'juste' ? '#86efac' : (etatRep === 'partiel' ? '#fde047' : '#fca5a5')}; border-radius:8px; padding:10px 12px; color:#0f172a; font-size:0.88rem;">
        <strong>${etatRep === 'juste' ? '✅ Bonne réponse !' : (etatRep === 'partiel' ? '⚠️ Réponse partielle' : '❌ Réponse incorrecte')} (${scoreObtenu.toFixed(2)} / ${ptsMax} pt)</strong>
        ${listeDetailsHtml}
        ${afficherRappelGlobal ? `<p style="margin:4px 0 0 0;">${corrTexte}</p>` : ''}
      </div>
    `;
  }

  const btnValGrain = document.getElementById('btnValiderQuestionGrain');
  const btnSuivGrain = document.getElementById('btnSuivanteQuestionGrain');
  if (btnValGrain) btnValGrain.style.display = 'none';
  if (btnSuivGrain) btnSuivGrain.style.display = 'flex';
  } catch (errVal) {
    alert("Erreur lors de la validation de la réponse : " + (errVal && errVal.message ? errVal.message : errVal));
  }
}

function passerQuestionSuivanteDansGrain() {
  const grain = window.parcoursGrainsActif?.grains.find(g => g.id === window.grainCourantId);
  if (!grain) return;
  window.secondEssaiEnCours = false;
  if (window.indexQuestionDansGrain + 1 < grain.questions.length) {
    window.indexQuestionDansGrain++;
    rendreInterfaceParcoursGrains();
  } else {
    terminerGrainCourant();
  }
}

function terminerGrainCourant() {
  const grain = window.parcoursGrainsActif?.grains.find(g => g.id === window.grainCourantId);
  if (!grain) return;

  const etatG = window.etatProgressionGrains[grain.id] || { reponses_q: {} };
  let ptsMaxG = 0;
  let ptsObtG = 0;
  grain.questions.forEach((q, idx) => {
    const m = Number(q.points) || 1;
    ptsMaxG += m;
    if (etatG.reponses_q && etatG.reponses_q[idx]) {
      ptsObtG += Number(etatG.reponses_q[idx].score || 0);
    }
  });

  etatG.score_obtenu = Number(ptsObtG.toFixed(2));
  etatG.score_max = ptsMaxG;
  etatG.note_grain = ptsMaxG > 0 ? Math.round(((ptsObtG / ptsMaxG) * 20) * 10) / 10 : 0;
  etatG.termine = true;
  window.etatProgressionGrains[grain.id] = etatG;
  sauvegarderProgressionGrainsLocale(window.parcoursGrainsActif);

  // Synchronisation immédiate avec le suivi en direct du professeur
  synchroniserSuiviDirectGrains("en_cours");

  window.etapeGrainCourante = "synthese";
  rendreInterfaceParcoursGrains();
}

function synchroniserSuiviDirectGrains(statutForce = "en_cours") {
  if (typeof isModeSimulation !== "undefined" && isModeSimulation) return;
  const bilan = calculerNotesParcoursGrains();
  const reponduesCount = bilan.suiviReponses.filter(Boolean).length;

  if (typeof envoyerPingSuiviDirect === "function") {
    envoyerPingSuiviDirect({
      statut: statutForce,
      question_courante: Math.max(1, reponduesCount),
      score_actuel: bilan.totalPointsObtenus,
      score_max_courant: bilan.totalPointsActifs || 20,
      reponses: bilan.suiviReponses,
      hors_ecran: 0,
      nb_sorties: typeof compteurSortiesEleve !== "undefined" ? compteurSortiesEleve : 0,
      duree_sorties_sec: typeof dureeCumuleeSortiesSec !== "undefined" ? dureeCumuleeSortiesSec : 0
    });
  }
  sauvegarderCopieGrainsSilencieuse(statutForce);
}

let _timerAutoSaveGrains = null;
function sauvegarderCopieGrainsSilencieuse(statutForce) {
  if (typeof isModeSimulation !== "undefined" && isModeSimulation) return;
  if (!window.parcoursGrainsActif) return;

  clearTimeout(_timerAutoSaveGrains);
  _timerAutoSaveGrains = setTimeout(async () => {
    const bilan = calculerNotesParcoursGrains();
    if (bilan.suiviReponses.filter(Boolean).length === 0) return;

    let nomEleve = "Élève";
    let codeEleve = "";
    if (typeof sessionEleve !== "undefined" && sessionEleve && sessionEleve.eleve) {
      nomEleve = sessionEleve.eleve.prenom || "Élève";
      codeEleve = sessionEleve.eleve.code_eleve || "";
    }

    try {
      await fetch('/api/soumettre', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nom: nomEleve,
          prenom: codeEleve ? ("[Code: " + codeEleve + "]") : "",
          session_code: (typeof currentCode !== "undefined" ? currentCode : "") || "",
          seance_id: (typeof currentSeanceId !== "undefined" ? currentSeanceId : null) || null,
          nb_sorties: typeof compteurSortiesEleve !== "undefined" ? compteurSortiesEleve : 0,
          duree_sorties: typeof dureeCumuleeSortiesSec !== "undefined" ? dureeCumuleeSortiesSec : 0,
          note: bilan.noteGlobale20,
          total: 20,
          questions_traitees: bilan.suiviReponses.filter(Boolean).length,
          questions_totales: bilan.suiviReponses.length,
          note_proportionnelle: bilan.noteGlobale20,
          note_eval_finale: bilan.noteEvalFinale20,
          bonus_grains_valides: bilan.bonusGrainsValides,
          bonus_amorces_valides: bilan.bonusAmorcesValides,
          reponses_detaillees: bilan.detailsReponses
        })
      });
    } catch (e) {}
  }, 400);
}

async function enregistrerEtTerminerSessionGrains() {
  const bilan = calculerNotesParcoursGrains();
  if (typeof isModeSimulation !== "undefined" && isModeSimulation) {
    alert(`Fin de la simulation du parcours !\nNote provisoire sur les grains ouverts : ${bilan.noteGlobale20.toFixed(1)} / 20`);
    if (typeof quitterSimulateur === "function") quitterSimulateur();
    return;
  }

  let nomEleve = "Élève";
  let codeEleve = "";
  if (typeof sessionEleve !== "undefined" && sessionEleve && sessionEleve.eleve) {
    nomEleve = sessionEleve.eleve.prenom || "Élève";
    codeEleve = sessionEleve.eleve.code_eleve || "";
  }

  const tousGrainsTermines = (bilan.grainsActifsCount > 0 && bilan.grainsCompletesCount >= bilan.grainsActifsCount);
  synchroniserSuiviDirectGrains(tousGrainsTermines ? "termine" : "en_cours");

  try {
    await fetch('/api/soumettre', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nom: nomEleve,
        prenom: codeEleve ? ("[Code: " + codeEleve + "]") : "",
        session_code: (typeof currentCode !== "undefined" ? currentCode : "") || "",
        seance_id: (typeof currentSeanceId !== "undefined" ? currentSeanceId : null) || null,
        nb_sorties: typeof compteurSortiesEleve !== "undefined" ? compteurSortiesEleve : 0,
        duree_sorties: typeof dureeCumuleeSortiesSec !== "undefined" ? dureeCumuleeSortiesSec : 0,
        note: bilan.noteGlobale20,
        total: 20,
        questions_traitees: bilan.suiviReponses.filter(Boolean).length,
        questions_totales: bilan.suiviReponses.length,
        note_proportionnelle: bilan.noteGlobale20,
          note_eval_finale: bilan.noteEvalFinale20,
          bonus_grains_valides: bilan.bonusGrainsValides,
          bonus_amorces_valides: bilan.bonusAmorcesValides,
        reponses_detaillees: bilan.detailsReponses
      })
    });
  } catch (e) {}

  alert(`✓ Votre progression est enregistrée (${bilan.noteGlobale20.toFixed(1)} / 20 sur les grains ouverts) !\nVous pourrez reprendre la suite lors de la prochaine séance.`);
  quitterVersTableauBordGrains();
}

function quitterVersTableauBordGrains() {
  window.parcoursGrainsActif = null;
  if (typeof isModeSimulation !== "undefined" && Boolean(isModeSimulation)) {
    if (typeof quitterSimulation === "function") quitterSimulation();
    return;
  }
  const vQcm = document.getElementById('viewEleveQcm');
  if (vQcm) vQcm.style.display = 'none';
  const btnAnt = document.getElementById('btnRendreCopieAnticipee');
  if (btnAnt) btnAnt.style.display = 'block';
  if (typeof retournerTableauBordEleve === "function") {
    retournerTableauBordEleve();
  } else {
    const vDash = document.getElementById('viewEleveDashboard');
    if (vDash) vDash.style.display = 'block';
  }
}

function ouvrirCoursCompletParcours() {
  const p = window.parcoursGrainsActif;
  if (!p) return;
  let htmlGlobal = (typeof currentDocumentHtml !== "undefined" && currentDocumentHtml && currentDocumentHtml.trim()) ? currentDocumentHtml : "";
  if (!htmlGlobal && Array.isArray(p.grains)) {
    htmlGlobal = p.grains.map(g => `
      <section style="margin-bottom:18px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
        ${g.capsule_html || ''}
        ${g.synthese_flash ? `<p style="background:#f0f9ff; border-left:4px solid #0284c7; padding:8px 12px; border-radius:6px; margin-top:8px;"><strong>💡 ${g.synthese_flash}</strong></p>` : ''}
      </section>
    `).join('');
  }
  if (!htmlGlobal) {
    alert("Aucun document ressource global disponible pour ce parcours.");
    return;
  }
  currentDocumentHtml = htmlGlobal;
  if (typeof ouvrirDocRessourceEleve === "function") {
    ouvrirDocRessourceEleve({
      titre: p.titre || "Cours complet",
      matiere: p.matiere_suggeree || "Document ressource",
      mode: "fiche"
    });
  } else {
    const w = window.open("", "_blank");
    if (w) {
      w.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${p.titre || "Cours complet"}</title><style>body{font-family:system-ui,sans-serif;max-width:780px;margin:24px auto;padding:0 16px;line-height:1.6;color:#1e293b;}</style></head><body><h1>${p.titre || "Cours complet"}</h1>${htmlGlobal}</body></html>`);
      w.document.close();
    }
  }
}
function getEtapesLineairesSimuGrains() {
  const p = window.parcoursGrainsActif;
  const etapes = [];
  if (p && p.introduction) {
    etapes.push({ grainId: null, etape: "introduction", qIdx: 0, libelle: "Situation de départ" });
  }
  etapes.push({ grainId: null, etape: "sommaire", qIdx: 0, libelle: "Sommaire du parcours" });
  if (!p || !Array.isArray(p.grains)) return etapes;

  p.grains.forEach((g, gIdx) => {
    const prefix = `Grain ${gIdx + 1}`;
    if (g.amorce) {
      etapes.push({ grainId: g.id, etape: "amorce", qIdx: 0, libelle: `${prefix} • Question flash` });
    }
    etapes.push({ grainId: g.id, etape: "capsule", qIdx: 0, libelle: `${prefix} • Mini-cours` });
    (g.questions || []).forEach((q, qIdx) => {
      etapes.push({ grainId: g.id, etape: "question", qIdx, libelle: `${prefix} • Exercice ${qIdx + 1}/${g.questions.length}` });
    });
    etapes.push({ grainId: g.id, etape: "synthese", qIdx: 0, libelle: `${prefix} • Synthèse flash` });
  });
  return etapes;
}

function getPositionNavigationSimuGrains() {
  const etapes = getEtapesLineairesSimuGrains();
  const idx = etapes.findIndex(e =>
    e.grainId === window.grainCourantId &&
    e.etape === window.etapeGrainCourante &&
    (e.etape !== "question" || e.qIdx === window.indexQuestionDansGrain)
  );
  const safeIdx = idx >= 0 ? idx : 0;
  return {
    etapes,
    index: safeIdx,
    total: etapes.length,
    libelle: etapes[safeIdx] ? etapes[safeIdx].libelle : "Sommaire"
  };
}

function naviguerSimuGrains(delta) {
  const pos = getPositionNavigationSimuGrains();
  const cible = pos.etapes[pos.index + delta];
  if (!cible) return;
  window.lectureSeuleCapsuleGrain = false;
  window.secondEssaiEnCours = false;
  window.grainCourantId = cible.grainId;
  window.etapeGrainCourante = cible.etape;
  window.indexQuestionDansGrain = cible.qIdx || 0;
  rendreInterfaceParcoursGrains();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function ouvrirIntroductionParcours() { window.indexQuestionIntro = 0; window.grainCourantId = null; window.etapeGrainCourante = 'introduction'; rendreInterfaceParcoursGrains(); }

function naviguerQuestionIntro(delta) {
  const p = window.parcoursGrainsActif;
  const qs = p && p.introduction && p.introduction.analyse_situation && p.introduction.analyse_situation.questions;
  if (!Array.isArray(qs)) return;
  if (typeof window.indexQuestionIntro !== "number") window.indexQuestionIntro = 0;
  window.indexQuestionIntro = Math.max(0, Math.min(qs.length - 1, window.indexQuestionIntro + delta));
  rendreInterfaceParcoursGrains();
}

function validerQuestionIntro(qIdx) {
  const p = window.parcoursGrainsActif;
  const analyse = p && p.introduction && p.introduction.analyse_situation;
  if (!analyse || !analyse.questions || !analyse.questions[qIdx]) return;
  const aq = analyse.questions[qIdx];
  if (!window.etatAnalyseIntro) window.etatAnalyseIntro = {};

  if (aq.type === "matching" && Array.isArray(aq.subquestions)) {
    const selections = aq.subquestions.map((_, sIdx) => {
      const sel = document.getElementById(`intro_match_${qIdx}_${sIdx}`);
      return sel ? sel.value : "";
    });
    if (selections.some(v => !v)) {
      alert("Complète toutes les lignes avant de valider.");
      return;
    }
    window.etatAnalyseIntro[qIdx] = {
      valide: true,
      selections
    };
  } else {
    const inputs = Array.from(document.querySelectorAll(`input[name="intro_q_${qIdx}"]:checked`));
    if (inputs.length === 0) {
      alert("Sélectionne au moins une proposition avant de valider.");
      return;
    }
    const choisis = inputs.map(el => Number(el.value));
    window.etatAnalyseIntro[qIdx] = {
      valide: true,
      choisis
    };
  }
  rendreInterfaceParcoursGrains();
}


async function rehydraterProgressionGrainsDepuisServeur(data) {
  try {
    if (!window.parcoursGrainsActif || !Array.isArray(window.parcoursGrainsActif.grains)) return;
    const seanceId = data.seance_id || (typeof currentSeanceId !== "undefined" ? currentSeanceId : null);
    const el = (typeof sessionEleve !== "undefined" && sessionEleve && sessionEleve.eleve) ? sessionEleve.eleve : null;
    const codeEl = el ? (el.code_eleve || el.code_perso || "") : "";
    if (!seanceId || !codeEl) return;

    const res = await fetch(`/api/suivi_direct?seance_id=${encodeURIComponent(seanceId)}&code_eleve=${encodeURIComponent(codeEl)}&t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const payload = await res.json();
    if (!payload || !payload.found || !payload.suivi) {
      window.etatProgressionGrains = {};
      try {
        localStorage.removeItem(getCleStorageGrains(data.code_session || (typeof currentCode !== "undefined" ? currentCode : "") || "simu", data));
      } catch (eRm) {}
      if (typeof rendreInterfaceParcoursGrains === "function") {
        rendreInterfaceParcoursGrains();
      }
      return;
    }
    if (!payload.suivi.reponses_json) return;
    const modCourantId = data.qcm_id || data.module_id || (window.parcoursGrainsActif && window.parcoursGrainsActif.qcm_id) || null;
    if (modCourantId && payload.suivi.qcm_id && Number(payload.suivi.qcm_id) !== Number(modCourantId)) {
      window.etatProgressionGrains = {};
      return;
    }

    let repServeur = [];
    try { repServeur = JSON.parse(payload.suivi.reponses_json || "[]"); } catch (e) {}
    if (!Array.isArray(repServeur) || repServeur.every(r => !r)) return;

    let offsetQ = 0;
    let modifie = false;

    window.parcoursGrainsActif.grains.forEach((g) => {
      const qsG = Array.isArray(g.questions) ? g.questions : [];
      const etatActuel = window.etatProgressionGrains[g.id] || {};
      let ptsObt = 0;
      let ptsMax = 0;
      let nbRep = 0;
      const reponsesQ = Object.assign({}, etatActuel.reponses_q || {});
      const essaisParQ = Object.assign({}, etatActuel.essais_par_q || {});

      qsG.forEach((q, idxQ) => {
        const rep = repServeur[offsetQ + idxQ];
        const maxQ = Number(q.points || (rep && rep.max) || 1);
        ptsMax += maxQ;
        if (rep && rep.etat) {
          nbRep++;
          ptsObt += Number(rep.score || 0);
          if (!reponsesQ[idxQ]) {
            reponsesQ[idxQ] = {
              etat: rep.etat,
              score: Number(rep.score || 0),
              max: maxQ,
              restaure_serveur: true
            };
          }
          if (!essaisParQ[idxQ]) essaisParQ[idxQ] = 1;
        }
      });

      if (nbRep > 0 && !etatActuel.termine) {
        const toutFait = (nbRep >= qsG.length);
        window.etatProgressionGrains[g.id] = {
          amorce_ok: true,
          note_grain: ptsMax > 0 ? Math.round(((ptsObt / ptsMax) * 20) * 100) / 100 : 0,
          score_obtenu: ptsObt,
          score_max: ptsMax,
          essais_par_q: essaisParQ,
          reponses_q: reponsesQ,
          termine: toutFait
        };
        modifie = true;
      }
      offsetQ += qsG.length;
    });

    if (modifie) {
      sauvegarderProgressionGrainsLocale(window.parcoursGrainsActif);
      if (window.etapeGrainCourante === "introduction" || window.etapeGrainCourante === "sommaire") {
        window.etapeGrainCourante = "sommaire";
      }
      if (typeof rendreInterfaceParcoursGrains === "function") {
        rendreInterfaceParcoursGrains();
      }
    }
  } catch (e) {}
}

if (typeof demarrerLecteurParcoursGrains === "function") {
  window.demarrerLecteurParcoursGrains = demarrerLecteurParcoursGrains;
}

// Gestionnaire carte heuristique (déplier / replier / plein écran + repli mode étendu)
(function () {
  if (window.__carteHeuristiqueBound) return;
  window.__carteHeuristiqueBound = true;

  function setExpandedFallback(carte, active) {
    if (!carte) return;
    if (active) {
      carte.setAttribute("data-carte-expanded", "1");
      if (typeof carte.dataset.prevStyle !== "string") {
        carte.dataset.prevStyle = carte.getAttribute("style") || "";
      }
      carte.style.position = "fixed";
      carte.style.inset = "12px";
      carte.style.zIndex = "99999";
      carte.style.maxHeight = "calc(100vh - 24px)";
      carte.style.overflow = "auto";
      carte.style.background = "#f8fafc";
    } else {
      carte.removeAttribute("data-carte-expanded");
      if (typeof carte.dataset.prevStyle === "string") {
        carte.setAttribute("style", carte.dataset.prevStyle);
      }
    }
  }

  document.addEventListener("click", function (event) {
    var btn = event.target && event.target.closest ? event.target.closest("[data-carte-action]") : null;
    if (!btn) return;

    var carte = btn.closest ? btn.closest("[data-carte-heuristique]") : null;
    if (!carte) return;

    event.preventDefault();
    event.stopPropagation();

    var action = btn.getAttribute("data-carte-action");
    if (action === "expand-all") {
      carte.querySelectorAll("details").forEach(function (d) { d.open = true; });
    } else if (action === "collapse-all") {
      carte.querySelectorAll("details").forEach(function (d) { d.open = false; });
    } else if (action === "fullscreen") {
      var isExpanded = carte.getAttribute("data-carte-expanded") === "1";
      if (document.fullscreenElement) {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(function () {});
        }
        setExpandedFallback(carte, false);
        return;
      }
      if (isExpanded) {
        setExpandedFallback(carte, false);
        return;
      }
      if (carte.requestFullscreen) {
        carte.requestFullscreen().catch(function () {
          setExpandedFallback(carte, true);
        });
      } else {
        setExpandedFallback(carte, true);
      }
    }
  }, true);
})();

// Correctif responsive mobile (matching empilé, cloze et multichoice sans débordement horizontal)
(function () {
  if (window.__responsiveGrainsFixV2) return;
  window.__responsiveGrainsFixV2 = true;
  var st = document.createElement("style");
  st.id = "grains-mobile-layout-fix";
  st.textContent = [
    "#zoneParcoursGrains, #zoneParcoursGrains * { box-sizing: border-box; min-width: 0; }",
    "#zoneParcoursGrains label, #zoneParcoursGrains .option-label, #zoneParcoursGrains div { max-width: 100%; overflow-wrap: anywhere; word-break: break-word; }",
    "@media (max-width: 768px) {",
    "  .grain-match-row { grid-template-columns: 1fr !important; gap: 6px !important; }",
    "  .grain-match-select { width: 100% !important; max-width: 100% !important; font-size: 0.85rem !important; }",
    "  .grain-cloze-select { display: block !important; width: 100% !important; max-width: 100% !important; margin: 6px 0 !important; font-size: 0.85rem !important; }",
    "}"
  ].join("\n");
  document.head.appendChild(st);
})();

// Sélecteur matching compact (évite la surcharge visuelle tout en gardant la lisibilité)
(function () {
  window.__matchingMobileCardsV4 = true;
  if (document.getElementById("matching-compact-style")) return;
  var st = document.createElement("style");
  st.id = "matching-compact-style";
  st.textContent = [
    ".grain-match-row { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 10px; align-items: center; }",
    ".grain-match-select { width: 100%; max-width: 100%; min-width: 0; box-sizing: border-box; }",
    ".grain-match-preview { margin-top: 5px; padding: 6px 9px; border-radius: 6px; background: #f0f9ff; border-left: 3px solid #0284c7; color: #0f172a; font-size: 0.82rem; line-height: 1.35; white-space: normal; overflow-wrap: anywhere; }",
    "@media (max-width: 768px) { .grain-match-row { grid-template-columns: 1fr !important; gap: 6px !important; } }"
  ].join("\n");
  document.head.appendChild(st);

  window.syncMatchCards = function () {
    document.querySelectorAll("select.grain-match-select").forEach(function (sel) {
      sel.classList.remove("grain-match-select-native");
      var parent = sel.parentNode;
      if (!parent) return;
      var prev = parent.querySelector(".grain-match-preview");
      if (!sel.value) {
        if (prev) prev.remove();
        return;
      }
      if (!prev) {
        prev = document.createElement("div");
        prev.className = "grain-match-preview";
        parent.appendChild(prev);
      }
      prev.textContent = sel.value;
      if (!sel.dataset.previewBound) {
        sel.dataset.previewBound = "1";
        sel.addEventListener("change", function () { window.syncMatchCards(); });
      }
    });
  };
})();

// Garde-fou propre en fin de grain (affiche la synthèse puis le sommaire sans quitter vers l'espace élève)
(function () {
  if (window.__gardeFouFinGrainV2) return;
  window.__gardeFouFinGrainV2 = true;

  document.addEventListener("click", function (ev) {
    var btn = ev.target && ev.target.closest ? ev.target.closest("#btnSuivanteQuestionGrain, button[onclick*='retourSommaireGrains']") : null;
    if (!btn || btn.disabled) return;

    var onclickAttr = btn.getAttribute("onclick") || "";
    if (onclickAttr.indexOf("retourSommaireGrains") !== -1) {
      ev.preventDefault();
      ev.stopPropagation();
      window.grainCourantId = null;
      window.grainOrderingReserve = null;
      window.grainOrderingSelected = [];
      window.grainOrderingQIdx = null;
      window.etapeGrainCourante = "sommaire";
      if (typeof rendreInterfaceParcoursGrains === "function") {
        rendreInterfaceParcoursGrains();
      }
      return;
    }

    if (btn.id === "btnSuivanteQuestionGrain") {
      var grain = window.parcoursGrainsActif && Array.isArray(window.parcoursGrainsActif.grains)
        ? window.parcoursGrainsActif.grains.find(function (g) { return g.id === window.grainCourantId; })
        : null;
      if (!grain) return;
      var nbQ = Array.isArray(grain.questions) ? grain.questions.length : 0;
      var idx = Number(window.indexQuestionDansGrain || 0);
      if (idx + 1 >= nbQ) {
        ev.preventDefault();
        ev.stopPropagation();
        window.secondEssaiEnCours = false;
        if (typeof terminerGrainCourant === "function") {
          try {
            terminerGrainCourant();
          } catch (e) {
            window.etapeGrainCourante = "synthese";
            if (typeof rendreInterfaceParcoursGrains === "function") rendreInterfaceParcoursGrains();
          }
        } else {
          window.etapeGrainCourante = "synthese";
          if (typeof rendreInterfaceParcoursGrains === "function") rendreInterfaceParcoursGrains();
        }
      }
    }
  }, true);
})();


// Recadrage ciblé des pseudo-puces ("• ...") dans les nœuds de carte heuristique
(function () {
  if (window.__fixPseudoBulletsBound) return;
  window.__fixPseudoBulletsBound = true;

  function alignPseudoBullets() {
    var nodes = document.querySelectorAll("div, p, span, li");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (el.children && el.children.length > 0) continue;
      var txt = (el.textContent || "").trim();
      if (!txt.startsWith("\u2022")) continue;

      el.style.setProperty("text-align", "left", "important");
      el.style.setProperty("margin-left", "0px", "important");

      var parent = el.parentElement;
      if (parent && parent !== document.body) {
        var pStyle = window.getComputedStyle(parent);
        if (pStyle.display === "flex" || pStyle.display === "inline-flex") {
          parent.style.setProperty("align-items", "flex-start", "important");
          parent.style.setProperty("justify-content", "flex-start", "important");
        }
        if (pStyle.marginLeft && pStyle.marginLeft !== "0px" && parent.children.length <= 8) {
          parent.style.setProperty("margin-left", "0px", "important");
        }
      }
    }
  }

  document.addEventListener("DOMContentLoaded", alignPseudoBullets);
  setInterval(alignPseudoBullets, 600);
})();


// Recadrage des textes SVG commencant par "•" dans [data-carte-heuristique]
(function () {
  if (window.__fixSvgCarteBulletsBound) return;
  window.__fixSvgCarteBulletsBound = true;

  function fixCarteSvgBullets() {
    var cartes = document.querySelectorAll("[data-carte-heuristique]");
    for (var c = 0; c < cartes.length; c++) {
      var texts = cartes[c].querySelectorAll("svg text");
      for (var i = 0; i < texts.length; i++) {
        var t = texts[i];
        var raw = (t.textContent || "").trim();
        if (!raw.startsWith("\u2022")) continue;

        // Chercher un rectangle/boite englobant proche pour caler x a gauche + marge
        var parent = t.parentElement;
        var rect = parent && parent.querySelector ? parent.querySelector("rect") : null;
        if (rect && typeof rect.getAttribute === "function") {
          var rx = parseFloat(rect.getAttribute("x"));
          if (!isNaN(rx)) {
            var targetX = rx + 14;
            if (t.getAttribute("data-orig-x") === null) {
              t.setAttribute("data-orig-x", t.getAttribute("x") || "");
            }
            t.setAttribute("x", String(targetX));
            t.setAttribute("text-anchor", "start");
          }
        } else {
          t.setAttribute("text-anchor", "start");
        }
      }
    }
  }

  document.addEventListener("DOMContentLoaded", fixCarteSvgBullets);
  setInterval(fixCarteSvgBullets, 500);
})();


// === FIX_SVG_CARTE_COLUMNS_START ===
(function () {
  if (window.__fixSvgCarteColumnsBound) return;
  window.__fixSvgCarteColumnsBound = true;

  var rafPending = false;

  function applyColumnPositions() {
    rafPending = false;
    var svgs = document.querySelectorAll("svg");
    for (var s = 0; s < svgs.length; s++) {
      var texts = svgs[s].querySelectorAll("text");
      for (var i = 0; i < texts.length; i++) {
        var t = texts[i];
        var anchor = (t.getAttribute("text-anchor") || "").trim();
        var origAttr = t.getAttribute("data-orig-x");
        var curX = parseFloat(t.getAttribute("x"));

        if ((origAttr === null || origAttr === "") && !isNaN(curX) && curX !== 24 && curX !== 700 && curX !== 364) {
          t.setAttribute("data-orig-x", String(curX));
          origAttr = String(curX);
        }

        var refX = (origAttr !== null && origAttr !== "" && !isNaN(parseFloat(origAttr)))
          ? parseFloat(origAttr)
          : curX;

        if (isNaN(refX)) continue;

        var txt = (t.textContent || "").trim();
        var hasSavedOrig = (origAttr !== null && origAttr !== "" && !isNaN(parseFloat(origAttr)));
        var isDetail = txt.startsWith("\u2022") || anchor === "start" || hasSavedOrig;
        if (!isDetail) continue;

        if (refX >= 340 && refX <= 580) continue;

        var targetX = (refX < 340) ? 24 : 700;
        var targetStr = String(targetX);
        if (anchor !== "start") t.setAttribute("text-anchor", "start");
        if (t.getAttribute("x") !== targetStr) t.setAttribute("x", targetStr);

        var actualX = parseFloat(t.getAttribute("x"));
        if (!isNaN(actualX) && actualX !== targetX) {
          var dx = targetX - actualX;
          var tr = "translate(" + dx + ", 0)";
          if (t.getAttribute("transform") !== tr) t.setAttribute("transform", tr);
        } else if (t.hasAttribute("transform")) {
          t.removeAttribute("transform");
        }
      }
    }
  }

  function scheduleAlign() {
    if (rafPending) return;
    rafPending = true;
    if (typeof window.requestAnimationFrame === "function") {
      window.requestAnimationFrame(applyColumnPositions);
    } else {
      applyColumnPositions();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", scheduleAlign);
  } else {
    scheduleAlign();
  }

  if (typeof window.MutationObserver === "function" && document.body) {
    var obs = new MutationObserver(function (mutations) {
      for (var m = 0; m < mutations.length; m++) {
        var mut = mutations[m];
        if (mut.type === "attributes" && mut.attributeName === "x") {
          var target = mut.target;
          if (target && target.tagName && target.tagName.toLowerCase() === "text") {
            var val = target.getAttribute("x");
            if (val !== "24" && val !== "700") {
              scheduleAlign();
              return;
            }
          }
        } else if (mut.type === "childList" && (mut.addedNodes.length > 0 || mut.removedNodes.length > 0)) {
          scheduleAlign();
          return;
        }
      }
    });
    obs.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["x"]
    });
  }

  setInterval(scheduleAlign, 1500);
})();
// === FIX_SVG_CARTE_COLUMNS_END ===
