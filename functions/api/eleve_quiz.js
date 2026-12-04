function melangerTableau(arr) {
  const copie = [...arr];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copie[i], copie[j]] = [copie[j], copie[i]];
  }
  return copie;
}

function preparerQuestions(questions, estPap = false) {
  let liste = [...questions];

  if (estPap && liste.length > 1) {
    const nbQuestionsARetirer = Math.max(1, Math.round(liste.length * 0.25));
    liste = liste.slice(0, liste.length - nbQuestionsARetirer);
  }

  return liste.map(q => {
    const points = Number(q.points) > 0 ? Number(q.points) : 1;
    
    if (q.type === "multichoice") {
      const reponsesFormatees = (q.answers || []).map((a, idx) => ({
        id: idx,
        text: a.text || "",
        image: a.image || null,
        fraction: (typeof a.fraction === "number" && !isNaN(a.fraction)) ? a.fraction : (parseFloat(a.fraction) || 0),
        feedback: a.feedback || ""
      }));

      return {
        type: q.type,
        title: q.title || "",
        enonce: q.enonce || "",
        image: q.image || null,
        points: points,
        single: q.single,
        generalFeedback: q.generalFeedback || "",
        variantes: Array.isArray(q.variantes) ? q.variantes : [],
        answers: melangerTableau(reponsesFormatees)
      };

    } else if (q.type === "matching") {
      const subqs = q.subquestions || [];
      const repVar = Array.isArray(q.variantes)
        ? q.variantes.flatMap(v => Array.isArray(v.subquestions) ? v.subquestions.map(s => s.answer) : [])
        : [];
      const toutesLesChoixUniques = [...new Set([...subqs.map(s => s.answer), ...repVar].filter(Boolean))];
      const tousLesChoix = melangerTableau(toutesLesChoixUniques);

      return {
        type: q.type,
        title: q.title || "",
        enonce: q.enonce || "",
        image: q.image || null,
        points: points,
        generalFeedback: q.generalFeedback || "",
        variantes: Array.isArray(q.variantes) ? q.variantes : [],
        subquestions: subqs,
        choices: tousLesChoix
      };
    }
    return q;
  });
}

function preparerParcoursGrains(rawObj, configGrainsJson, estPap = false) {
  if (!rawObj || Array.isArray(rawObj) || Number(rawObj.version) !== 2 || rawObj.type !== "parcours_grains" || !Array.isArray(rawObj.grains)) {
    return null;
  }
  let cfgLive = {};
  try { cfgLive = JSON.parse(configGrainsJson || "{}"); } catch (e) {}

  const grainsPrepares = rawObj.grains.map((g, gIdx) => {
    const gid = String(g.id || `grain_${gIdx + 1}`);
    const c = cfgLive[gid] || {};
    const statut = ["ouvert", "pause", "cloture"].includes(c.statut)
      ? c.statut
      : (["ouvert", "pause", "cloture"].includes(g.statut_initial) ? g.statut_initial : (gIdx === 0 ? "ouvert" : "pause"));
    const refaire_autorise = c.refaire_autorise !== undefined
      ? Boolean(c.refaire_autorise)
      : (g.refaire_autorise !== false);

    let qsBrutes = Array.isArray(g.questions) ? g.questions : [];
    if (estPap && qsBrutes.length > 1) {
      const essentielles = qsBrutes.filter(q => q.est_essentielle !== false);
      if (essentielles.length > 0) qsBrutes = essentielles;
    }

    const qsPrep = preparerQuestions(qsBrutes, false).map((qp, qIdx) => ({
      ...qp,
      competence_code: qsBrutes[qIdx]?.competence_code || "C1",
      est_essentielle: qsBrutes[qIdx]?.est_essentielle !== false,
      indice_etayage: qsBrutes[qIdx]?.indice_etayage || ""
    }));

    return {
      id: gid,
      titre: g.titre || `Grain ${gIdx + 1}`,
      est_bonus: Boolean(g.est_bonus),
      est_evaluation_finale: Boolean(g.est_evaluation_finale),
      statut,
      refaire_autorise,
      amorce: g.amorce || null,
      capsule_html: g.capsule_html || "",
      questions: qsPrep,
      synthese_flash: g.synthese_flash || ""
    };
  });

  return {
    version: 2,
    type: "parcours_grains",
    titre: rawObj.titre || "",
    matiere_suggeree: rawObj.matiere_suggeree || "",
    niveau: rawObj.niveau || "",
    introduction: rawObj.introduction || null,
    parametres: rawObj.parametres || {},
    grains: grainsPrepares
  };
}

async function ensureColsQcmBanque(db) {
  try { await db.prepare("ALTER TABLE qcm_banque ADD COLUMN fiche_id INTEGER DEFAULT NULL").run(); } catch (e) {}
  try { await db.prepare("ALTER TABLE qcm_banque ADD COLUMN matiere_id INTEGER DEFAULT NULL").run(); } catch (e) {}
  try { await db.prepare("ALTER TABLE qcm_banque ADD COLUMN competence_code TEXT DEFAULT NULL").run(); } catch (e) {}
}

export async function onRequestGet(context) {
  try {
    const { request, env } = context;
    const url = new URL(request.url);
    const code = url.searchParams.get("code");
    const code_eleve = url.searchParams.get("code_eleve");
    
    const simuQcmId = url.searchParams.get("simulateur_qcm_id");
    const simuSeanceId = url.searchParams.get("simulateur_seance_id");

    await ensureColsQcmBanque(env.DB);

    // 1. Simulation Banque
    if (simuQcmId) {
      const qcm = await env.DB.prepare(`
        SELECT q.id, q.titre, q.data_json, q.document_html, q.fiche_id, fs.contenu_html AS fiche_html
        FROM qcm_banque q
        LEFT JOIN fiches_synthese fs ON q.fiche_id = fs.id
        WHERE q.id = ?
      `).bind(simuQcmId).first();
      if (!qcm) return new Response(JSON.stringify({ error: "QCM introuvable" }), { status: 404 });
      const brute = JSON.parse(qcm.data_json);
      const parcoursSimu = preparerParcoursGrains(brute, null, false);
      if (parcoursSimu) {
        parcoursSimu.grains.forEach(g => { g.statut = "ouvert"; g.refaire_autorise = true; });
      }
      return new Response(JSON.stringify({
        qcm_id: qcm.id,
        titre: qcm.titre,
        document_html: qcm.document_html || qcm.fiche_html || null,
        parcours: parcoursSimu,
        questions: parcoursSimu ? parcoursSimu.grains.flatMap(g => g.questions) : preparerQuestions(brute, false)
      }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store, no-cache, must-revalidate" } });
    }

    // 2. Simulation Séance
    if (simuSeanceId) {
      let seance = null;
      try {
        seance = await env.DB.prepare(`
          SELECT s.id, s.code_session, s.config_grains_json, q.titre, q.data_json, q.document_html, q.fiche_id AS fiche_liee_id,
                 q.matiere_id, q.competence_code, fs.titre AS fiche_liee_titre, fs.contenu_html AS fiche_html
          FROM seances s
          INNER JOIN qcm_banque q ON s.qcm_id = q.id
          LEFT JOIN fiches_synthese fs ON q.fiche_id = fs.id
          WHERE s.id = ?
        `).bind(simuSeanceId).first();
      } catch (eCol) {
        seance = await env.DB.prepare(`
          SELECT s.id, s.code_session, q.titre, q.data_json, q.document_html, q.fiche_id AS fiche_liee_id,
                 q.matiere_id, q.competence_code, fs.titre AS fiche_liee_titre, fs.contenu_html AS fiche_html
          FROM seances s
          INNER JOIN qcm_banque q ON s.qcm_id = q.id
          LEFT JOIN fiches_synthese fs ON q.fiche_id = fs.id
          WHERE s.id = ?
        `).bind(simuSeanceId).first();
      }
      if (!seance) return new Response(JSON.stringify({ error: "Séance introuvable" }), { status: 404 });
      const brute = JSON.parse(seance.data_json);
      const parcoursSimuSeance = preparerParcoursGrains(brute, seance.config_grains_json || null, false);
      return new Response(JSON.stringify({
        seance_id: seance.id,
        titre: seance.titre,
        code_session: seance.code_session,
        document_html: seance.document_html || seance.fiche_html || null,
        fiche_liee_id: seance.fiche_liee_id || null,
        fiche_liee_titre: seance.fiche_liee_titre || null,
        parcours: parcoursSimuSeance,
        questions: parcoursSimuSeance ? parcoursSimuSeance.grains.flatMap(g => g.questions) : preparerQuestions(brute, false)
      }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store, no-cache, must-revalidate" } });
    }

    // 3. Passation Élève
    if (!code || !code_eleve) {
      return new Response(JSON.stringify({ error: "Code d'épreuve et code élève requis" }), { status: 400 });
    }

    const cleanCode = code.toUpperCase().trim();
    const cleanCodeEleve = code_eleve.toUpperCase().trim();

    let seance = null;
    try {
      seance = await env.DB.prepare(`
        SELECT s.id AS seance_id, s.code_session, s.actif, s.classe_id, s.config_grains_json, q.titre, q.data_json, q.document_html,
               q.fiche_id AS fiche_liee_id, q.matiere_id, q.competence_code, fs.titre AS fiche_liee_titre,
               c.nom AS classe_nom
        FROM seances s
        INNER JOIN qcm_banque q ON s.qcm_id = q.id
        INNER JOIN classes c ON s.classe_id = c.id
        LEFT JOIN fiches_synthese fs ON q.fiche_id = fs.id
        WHERE s.code_session = ?
      `).bind(cleanCode).first();
    } catch (eColS) {
      seance = await env.DB.prepare(`
        SELECT s.id AS seance_id, s.code_session, s.actif, s.classe_id, q.titre, q.data_json, q.document_html,
               q.fiche_id AS fiche_liee_id, q.matiere_id, q.competence_code, fs.titre AS fiche_liee_titre,
               c.nom AS classe_nom
        FROM seances s
        INNER JOIN qcm_banque q ON s.qcm_id = q.id
        INNER JOIN classes c ON s.classe_id = c.id
        LEFT JOIN fiches_synthese fs ON q.fiche_id = fs.id
        WHERE s.code_session = ?
      `).bind(cleanCode).first();
    }

    if (!seance) return new Response(JSON.stringify({ error: "Séance introuvable. Vérifiez le code." }), { status: 404 });
    if (!seance.actif) return new Response(JSON.stringify({ error: "Cette épreuve est actuellement clôturée par le professeur." }), { status: 403 });

    const eleve = await env.DB.prepare(
      "SELECT id, prenom, COALESCE(est_pap, 0) AS est_pap FROM eleves WHERE code_eleve = ? AND classe_id = ?"
    ).bind(cleanCodeEleve, seance.classe_id).first();

    if (!eleve) return new Response(JSON.stringify({ error: "Code individuel élève non reconnu dans cette classe." }), { status: 403 });

    // Vérifier si l'élève a déjà rendu sa copie ou terminé cette séance
    const copieDejaRendue = await env.DB.prepare(
      "SELECT id FROM resultats_qcm WHERE seance_id = ? AND (UPPER(prenom) LIKE ? OR LOWER(TRIM(nom)) = ?)"
    ).bind(seance.seance_id, `%${cleanCodeEleve}%`, String(eleve.prenom || "").trim().toLowerCase()).first();

    let suiviDejaTermine = null;
    try {
      suiviDejaTermine = await env.DB.prepare(
        "SELECT id FROM suivi_direct WHERE seance_id = ? AND UPPER(TRIM(code_eleve)) = ? AND statut = 'termine'"
      ).bind(seance.seance_id, cleanCodeEleve).first();
    } catch (eSdCheck) {}

    const questionsBrutes = JSON.parse(seance.data_json);
    const estPap = (Number(eleve.est_pap) === 1 || eleve.est_pap === true);
    const parcoursEleve = preparerParcoursGrains(questionsBrutes, seance.config_grains_json || null, estPap);

    if (!parcoursEleve && (copieDejaRendue || suiviDejaTermine)) {
      return new Response(JSON.stringify({
        error: "Vous avez déjà terminé et rendu votre copie pour cette évaluation."
      }), { status: 403 });
    }

    let suiviEnCours = null;
    try {
      suiviEnCours = await env.DB.prepare(
        "SELECT question_courante, total_questions, score_actuel, score_max_courant, reponses_json, nb_sorties, duree_sorties_sec FROM suivi_direct WHERE seance_id = ? AND UPPER(TRIM(code_eleve)) = ? AND statut = 'en_cours'"
      ).bind(seance.seance_id, cleanCodeEleve).first();
    } catch (eSdRun) {}

    return new Response(JSON.stringify({
      seance_id: seance.seance_id,
      suivi_en_cours: suiviEnCours,
      code_session: seance.code_session,
      titre: seance.titre,
      classe_nom: seance.classe_nom,
      eleve_prenom: eleve.prenom,
      est_pap: estPap,
      document_html: seance.document_html || null,
      fiche_liee_id: seance.fiche_liee_id || null,
      fiche_liee_titre: seance.fiche_liee_titre || null,
      matiere_id: seance.matiere_id || null,
      competence_code: seance.competence_code || null,
      parcours: parcoursEleve,
      questions: parcoursEleve ? parcoursEleve.grains.flatMap(g => g.questions) : preparerQuestions(questionsBrutes, estPap)
    }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store, no-cache, must-revalidate" } });

  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}