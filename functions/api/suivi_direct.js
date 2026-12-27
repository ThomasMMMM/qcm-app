function extraireQuestionsMetaDepuisDataJson(rawDataJson) { if (!rawDataJson) return []; const extraireTexteQ = (q) => (!q || typeof q !== "object") ? "" : (q.enonce || q.question || q.consigne || q.texte || q.text || q.titre || q.title || q.label || ""); try { const parsed = typeof rawDataJson === "string" ? JSON.parse(rawDataJson) : rawDataJson; let liste = []; if (Array.isArray(parsed)) { liste = parsed.map((q, idx) => ({ index: idx, question: extraireTexteQ(q), grain: q?.grain || "", type: q?.type || "" })); } else if (parsed && Array.isArray(parsed.grains)) { let k = 0; for (const g of parsed.grains) { const gTitre = g?.titre || g?.id || ""; const qs = Array.isArray(g?.questions) ? g.questions : []; for (const q of qs) { liste.push({ index: k++, question: extraireTexteQ(q), grain: gTitre, type: q?.type || "" }); } } } else if (parsed && Array.isArray(parsed.questions)) { liste = parsed.questions.map((q, idx) => ({ index: idx, question: extraireTexteQ(q), grain: q?.grain || "", type: q?.type || "" })); } return liste; } catch (e) { return []; } }
let schemaSuiviEtIndexVerifies = false;

async function ensureTableSuiviDirect(db) {
  if (schemaSuiviEtIndexVerifies) return;
  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS suivi_direct (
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
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_suivi_direct_seance ON suivi_direct(seance_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_resultats_seance ON resultats_qcm(seance_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_resultats_session_code ON resultats_qcm(session_code)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_resultats_classe ON resultats_qcm(classe)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_eleves_classe ON eleves(classe_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_seances_prof ON seances(prof_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_seances_classe ON seances(classe_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_qcm_banque_prof ON qcm_banque(prof_id)`)
  ]);
  schemaSuiviEtIndexVerifies = true;
}

export async function onRequestGet(context) {
  try {
    const { request, env } = context;
    const url = new URL(request.url);
    const seance_id = url.searchParams.get("seance_id");
    const code_eleve_param = url.searchParams.get("code_eleve");

    if (!seance_id) {
      return new Response(JSON.stringify({ error: "seance_id requis" }), { status: 400 });
    }

    await ensureTableSuiviDirect(env.DB);

    // Consultation individuelle par un élève pour reprise automatique après déconnexion / changement de navigateur
    if (code_eleve_param) {
      const codeClean = String(code_eleve_param).trim().toUpperCase();
      const svEl = await env.DB.prepare(
        "SELECT id, seance_id, eleve_id, code_eleve, statut, question_courante, total_questions, score_actuel, score_max_courant, score_total_possible, reponses_json, nb_sorties, duree_sorties_sec FROM suivi_direct WHERE seance_id = ? AND code_eleve = ?"
      ).bind(seance_id, codeClean).first();

      return new Response(JSON.stringify({
        found: Boolean(svEl),
        suivi: svEl || null
      }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store, no-cache" } });
    }

    let seance = null;
    try {
      seance = await env.DB.prepare(`
        SELECT s.id, s.code_session, s.classe_id, s.actif, s.config_grains_json, c.nom AS classe_nom, q.titre AS qcm_titre, q.data_json
        FROM seances s
        INNER JOIN classes c ON s.classe_id = c.id
        INNER JOIN qcm_banque q ON s.qcm_id = q.id
        WHERE s.id = ?
      `).bind(seance_id).first();
    } catch (eColS) {
      seance = await env.DB.prepare(`
        SELECT s.id, s.code_session, s.classe_id, s.actif, c.nom AS classe_nom, q.titre AS qcm_titre, q.data_json
        FROM seances s
        INNER JOIN classes c ON s.classe_id = c.id
        INNER JOIN qcm_banque q ON s.qcm_id = q.id
        WHERE s.id = ?
      `).bind(seance_id).first();
    }

    if (!seance) {
      return new Response(JSON.stringify({ error: "Séance introuvable" }), { status: 404 });
    }

    let questionsList = [];
    let grainsMetaObj = null;
    try {
      const parsedRaw = JSON.parse(seance.data_json || "[]");
      if (parsedRaw && !Array.isArray(parsedRaw) && Number(parsedRaw.version) === 2 && parsedRaw.type === "parcours_grains" && Array.isArray(parsedRaw.grains)) {
        let cfg = {};
        try { cfg = JSON.parse(seance.config_grains_json || "{}"); } catch (e) {}
        let offsetQ = 0;
        const grainsList = parsedRaw.grains.map((g, idx) => {
          const gid = String(g.id || `grain_${idx + 1}`);
          const c = cfg[gid] || {};
          const qsG = Array.isArray(g.questions) ? g.questions : [];
          const info = {
            id: gid,
            numero: idx + 1,
            titre: g.titre || `Grain ${idx + 1}`,
            start_index: offsetQ,
            nb_questions: qsG.length,
            statut: ["ouvert", "pause", "cloture"].includes(c.statut)
              ? c.statut
              : (["ouvert", "pause", "cloture"].includes(g.statut_initial) ? g.statut_initial : (idx === 0 ? "ouvert" : "pause")),
            refaire_autorise: c.refaire_autorise !== undefined ? Boolean(c.refaire_autorise) : (g.refaire_autorise !== false)
          };
          offsetQ += qsG.length;
          return info;
        });
        grainsMetaObj = {
          est_parcours: true,
          parametres: parsedRaw.parametres || {},
          grains: grainsList
        };
        questionsList = parsedRaw.grains.flatMap(g => Array.isArray(g.questions) ? g.questions : []);
      } else if (Array.isArray(parsedRaw)) {
        questionsList = parsedRaw;
      }
    } catch (e) {}

    // Récupérer tous les élèves de la classe
    const { results: elevesClasse } = await env.DB.prepare(`
      SELECT id, nom, prenom, code_eleve, COALESCE(est_pap, 0) AS est_pap
      FROM eleves
      WHERE classe_id = ?
      ORDER BY nom ASC, prenom ASC
    `).bind(seance.classe_id).all();

    // Récupérer les suivis en direct enregistrés pour cette séance
    const { results: suivis } = await env.DB.prepare(`
      SELECT * FROM suivi_direct WHERE seance_id = ?
    `).bind(seance_id).all();

    // Récupérer aussi les copies déjà soumises dans resultats_qcm
    const { results: copiesFinales } = await env.DB.prepare(`
      SELECT id, nom, prenom, note, total, nb_sorties, duree_sorties, reponses_json FROM resultats_qcm WHERE seance_id = ?
    `).bind(seance_id).all();

    const setAbsents = new Set();
    try { const { results: absR } = await env.DB.prepare('SELECT eleve_id FROM absences_seances WHERE seance_id = ?').bind(seance_id).all(); (absR || []).forEach(a => setAbsents.add(Number(a.eleve_id))); } catch(e) {}
    const mapSuivi = new Map();
    suivis.forEach(sv => mapSuivi.set(String(sv.code_eleve).trim().toUpperCase(), sv));

    const mapCopies = new Map();
    copiesFinales.forEach(cp => {
      const nLow = String(cp.nom || "").trim().toLowerCase();
      const pLow = String(cp.prenom || "").trim().toLowerCase();
      if (nLow) mapCopies.set(nLow, cp);
      mapCopies.set(`${nLow}_${pLow}`, cp);
      elevesClasse.forEach(el => {
        const cUp = String(el.code_eleve || "").trim().toUpperCase();
        if (cUp && String(cp.prenom || "").toUpperCase().includes(cUp)) {
          mapCopies.set(cUp, cp);
        }
      });
    });

    const nbQuestionsTotal = questionsList.length || 1;
    const fusionEleves = [];
    const statsQuestions = Array.from({ length: nbQuestionsTotal }, (_, i) => ({
      index: i,
      numero: i + 1,
      titre: questionsList[i]?.title || `Q${i + 1}`,
      justes: 0,
      partiels: 0,
      faux: 0,
      repondus: 0
    }));

    let nbConnectes = 0;
    let nbTermines = 0;
    let nbEnCours = 0;
    let nbHorsEcranActuel = 0;
    let totalAlertesSorties = 0;
    let sommeNotesProvisoires = 0;
    let nbNotesProvisoires = 0;

    elevesClasse.forEach(el => {
      const codeUpper = String(el.code_eleve || "").trim().toUpperCase();
      const cleNom = `${String(el.nom || "").trim().toLowerCase()}_${String(el.prenom || "").trim().toLowerCase()}`;
      const sv = mapSuivi.get(codeUpper);
      const cp = mapCopies.get(codeUpper) || mapCopies.get(cleNom) || mapCopies.get(String(el.prenom || "").trim().toLowerCase());

      let statut = "non_connecte";
      let reponses = [];
      let questionCourante = 0;
      let scoreActuel = 0;
      let scoreMaxCourant = 0;
      let scoreTotalPossible = 0;
      let noteSur20 = null;
      let horsEcran = 0;
      let nbSorties = 0;
      let dureeSortiesSec = 0;
      let derniereActivite = null;

      if (sv) {
        statut = cp ? "termine" : (sv.statut || "en_cours");
        questionCourante = sv.question_courante || 1;
        scoreActuel = Number(sv.score_actuel || 0);
        scoreMaxCourant = Number(sv.score_max_courant || 0);
        scoreTotalPossible = Number(sv.score_total_possible || 0);
        horsEcran = Number(sv.hors_ecran || 0);
        nbSorties = Number(sv.nb_sorties || 0);
        dureeSortiesSec = Number(sv.duree_sorties_sec || 0);
        derniereActivite = sv.derniere_activite;
        try {
          reponses = JSON.parse(sv.reponses_json || "[]");
        } catch (e) {}

        if (cp && cp.note !== undefined && cp.note !== null) {
          const totCp = Number(cp.total) > 0 ? Number(cp.total) : 20;
          noteSur20 = Math.round(((Number(cp.note) / totCp) * 20) * 10) / 10;
          if (Number(cp.nb_sorties || 0) > nbSorties) nbSorties = Number(cp.nb_sorties || 0);
          if (Number(cp.duree_sorties || 0) > dureeSortiesSec) dureeSortiesSec = Number(cp.duree_sorties || 0);
          if ((!Array.isArray(reponses) || reponses.every(r => !r)) && cp.reponses_json) {
            try {
              const det = JSON.parse(cp.reponses_json);
              if (Array.isArray(det)) {
                reponses = Array.from({ length: nbQuestionsTotal }, (_, idx) => {
                  const d = det.find(item => Number(item.index) === idx) || det[idx];
                  if (!d || d.score === undefined || d.score === null) return null;
                  const ptsMax = Number(d.points || 1);
                  const sc = Number(d.score || 0);
                  return { etat: sc >= ptsMax ? "juste" : (sc > 0 ? "partiel" : "faux"), score: sc, max: ptsMax, reponse_eleve: d.reponse_eleve ?? d.reponses_eleve ?? null, question: d.question ?? null };
                });
              }
            } catch (e) {}
          }
        } else {
          let scCalc = scoreActuel;
          let maxCalc = scoreMaxCourant;
          if (maxCalc <= 0 && Array.isArray(reponses)) {
            scCalc = 0;
            maxCalc = 0;
            reponses.forEach(r => {
              if (r && Number(r.max) > 0) {
                scCalc += Number(r.score || 0);
                maxCalc += Number(r.max || 0);
              }
            });
          }
          if (maxCalc > 0) {
            noteSur20 = Math.round(((scCalc / maxCalc) * 20) * 10) / 10;
          }
        }
      } else if (cp) {
        statut = "termine";
        const totCp = Number(cp.total) > 0 ? Number(cp.total) : 20;
        noteSur20 = Math.round(((Number(cp.note || 0) / totCp) * 20) * 10) / 10;
        nbSorties = Number(cp.nb_sorties || 0);
        dureeSortiesSec = Number(cp.duree_sorties || 0);
        if (cp.reponses_json) {
          try {
            const det = JSON.parse(cp.reponses_json);
            if (Array.isArray(det)) {
              reponses = Array.from({ length: nbQuestionsTotal }, (_, idx) => {
                const d = det.find(item => Number(item.index) === idx) || det[idx];
                if (!d || d.score === undefined || d.score === null) return null;
                const ptsMax = Number(d.points || 1);
                const sc = Number(d.score || 0);
                return { etat: sc >= ptsMax ? "juste" : (sc > 0 ? "partiel" : "faux"), score: sc, max: ptsMax, reponse_eleve: d.reponse_eleve ?? d.reponses_eleve ?? null, question: d.question ?? null };
              });
            }
          } catch (e) {}
        }
      }

      if (statut !== "non_connecte") nbConnectes++;
      if (statut === "termine") nbTermines++;
      if (statut === "en_cours") nbEnCours++;
      if (horsEcran === 1 && statut === "en_cours") nbHorsEcranActuel++;
      if (nbSorties > 0) totalAlertesSorties += nbSorties;

      if (noteSur20 !== null && !isNaN(noteSur20)) {
        sommeNotesProvisoires += noteSur20;
        nbNotesProvisoires++;
      }

      // Alimenter les stats par question
      reponses.forEach((rep, idx) => {
        if (statsQuestions[idx] && rep && rep.etat) {
          statsQuestions[idx].repondus++;
          if (rep.etat === "juste") statsQuestions[idx].justes++;
          else if (rep.etat === "partiel") statsQuestions[idx].partiels++;
          else if (rep.etat === "faux") statsQuestions[idx].faux++;
        }
      });

      const estPapEleve = (Number(el.est_pap) === 1 || el.est_pap === true);
      const nbQuestionsPap = (estPapEleve && nbQuestionsTotal > 1)
        ? (nbQuestionsTotal - Math.max(1, Math.round(nbQuestionsTotal * 0.25)))
        : nbQuestionsTotal;
      const nbQuestionsAttendues = (sv && Number(sv.total_questions) > 0 && Number(sv.total_questions) <= nbQuestionsTotal)
        ? Number(sv.total_questions)
        : nbQuestionsPap;

      fusionEleves.push({
        id: el.id,
        est_absent: setAbsents.has(Number(el.id)),
        est_pap: estPapEleve,
        nom: el.nom,
        prenom: el.prenom,
        code_eleve: el.code_eleve,
        statut,
        question_courante: questionCourante,
        total_questions: nbQuestionsAttendues,
        reponses,
        note_sur_20: noteSur20,
        hors_ecran: horsEcran,
        nb_sorties: nbSorties,
        duree_sorties_sec: dureeSortiesSec,
        derniere_activite: derniereActivite
      });
    });

    const moyenneProvisoire = nbNotesProvisoires > 0
      ? Math.round((sommeNotesProvisoires / nbNotesProvisoires) * 10) / 10
      : null;

    return new Response(JSON.stringify({
      grains_meta: grainsMetaObj,
      seance: {
        id: seance.id,
        code_session: seance.code_session,
        classe_nom: seance.classe_nom,
        qcm_titre: seance.qcm_titre,
        actif: seance.actif,
        total_questions: nbQuestionsTotal
      },
      resume: {
        effectif_total: elevesClasse.length,
        connectes: nbConnectes,
        en_cours: nbEnCours,
        termines: nbTermines,
        hors_ecran_actuel: nbHorsEcranActuel,
        total_alertes_sorties: totalAlertesSorties,
        moyenne_provisoire: moyenneProvisoire
      },
      questions_meta: extraireQuestionsMetaDepuisDataJson(seance.data_json),
      stats_questions: statsQuestions,
      eleves: await enrichirElevesAvecTroisNotes(env.DB, seance_id, fusionEleves)
    }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store, no-cache" } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const body = await request.json();

    // Reproposer le QCM à un élève en particulier (réinitialisation complète de sa tentative)
    if (body.action === "reproposer_eleve") {
      const sid = parseInt(body.seance_id, 10);
      const eid = parseInt(body.eleve_id, 10);
      if (!sid || !eid) {
        return new Response(JSON.stringify({ error: "seance_id et eleve_id requis" }), { status: 400 });
      }

      const seance = await env.DB.prepare("SELECT id, code_session, qcm_id, classe_id FROM seances WHERE id = ?").bind(sid).first();
      const eleve = await env.DB.prepare("SELECT id, nom, prenom, code_eleve FROM eleves WHERE id = ?").bind(eid).first();
      if (!seance || !eleve) {
        return new Response(JSON.stringify({ error: "Séance ou élève introuvable" }), { status: 404 });
      }

      const codeElUp = String(eleve.code_eleve || "").trim().toUpperCase();
      const codeSessUp = String(seance.code_session || "").trim().toUpperCase();
      const prenomElUp = String(eleve.prenom || "").trim().toUpperCase();
      const nomElUp = String(eleve.nom || "").trim().toUpperCase();

      await ensureTableSuiviDirect(env.DB);

      // 1. Suppression dans suivi_direct par eleve_id OU code_eleve OU prénom/nom
      const resSd1 = await env.DB.prepare(
        "DELETE FROM suivi_direct WHERE seance_id = ? AND (eleve_id = ? OR UPPER(TRIM(code_eleve)) = ? OR (UPPER(TRIM(prenom_eleve)) = ? AND UPPER(TRIM(nom_eleve)) = ?))"
      ).bind(sid, eid, codeElUp, prenomElUp, nomElUp).run();

      // 2. Suppression dans absences_seances
      try {
        await env.DB.prepare("DELETE FROM absences_seances WHERE seance_id = ? AND eleve_id = ?").bind(sid, eid).run();
      } catch (e) {}

      // 3. Suppression exhaustive dans resultats_qcm (par seance_id ou code_session)
      let nbDelRes = 0;
      if (codeElUp) {
        const r1 = await env.DB.prepare(
          "DELETE FROM resultats_qcm WHERE (seance_id = ? OR UPPER(TRIM(session_code)) = ?) AND (UPPER(prenom) LIKE ? OR UPPER(nom) LIKE ?)"
        ).bind(sid, codeSessUp, `%${codeElUp}%`, `%${codeElUp}%`).run();
        nbDelRes += (r1.meta?.changes || 0);
      }
      if (prenomElUp) {
        const r2 = await env.DB.prepare(
          "DELETE FROM resultats_qcm WHERE (seance_id = ? OR UPPER(TRIM(session_code)) = ?) AND (UPPER(TRIM(nom)) = ? OR UPPER(TRIM(prenom)) = ? OR UPPER(TRIM(prenom)) LIKE ?)"
        ).bind(sid, codeSessUp, prenomElUp, prenomElUp, `${prenomElUp} [%`).run();
        nbDelRes += (r2.meta?.changes || 0);
      }
      if (nomElUp && prenomElUp) {
        const r3 = await env.DB.prepare(
          "DELETE FROM resultats_qcm WHERE (seance_id = ? OR UPPER(TRIM(session_code)) = ?) AND UPPER(TRIM(nom)) = ? AND UPPER(TRIM(prenom)) LIKE ?"
        ).bind(sid, codeSessUp, nomElUp, `${prenomElUp}%`).run();
        nbDelRes += (r3.meta?.changes || 0);
      }

      return new Response(JSON.stringify({
        ok: true,
        deleted_suivi: resSd1.meta?.changes || 0,
        deleted_resultats: nbDelRes
      }), { headers: { "Content-Type": "application/json" } });
    }

    // Gestion directe des absences depuis la modale de suivi en direct
    if (body.action === "toggle_absent") {
      const sid = parseInt(body.seance_id, 10);
      const eid = parseInt(body.eleve_id, 10);
      const absent = Boolean(body.est_absent);
      if (!sid || !eid) {
        return new Response(JSON.stringify({ error: "seance_id et eleve_id requis" }), { status: 400 });
      }
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS absences_seances (
          seance_id INTEGER NOT NULL,
          eleve_id INTEGER NOT NULL,
          PRIMARY KEY (seance_id, eleve_id)
        )
      `).run();

      if (absent) {
        await env.DB.prepare("INSERT OR IGNORE INTO absences_seances (seance_id, eleve_id) VALUES (?, ?)").bind(sid, eid).run();
      } else {
        await env.DB.prepare("DELETE FROM absences_seances WHERE seance_id = ? AND eleve_id = ?").bind(sid, eid).run();
      }
      return new Response(JSON.stringify({ ok: true, seance_id: sid, eleve_id: eid, est_absent: absent }), {
        headers: { "Content-Type": "application/json" }
      });
    }
    const {
      seance_id,
      eleve_id,
      code_eleve,
      nom_eleve,
      prenom_eleve,
      statut,
      question_courante,
      total_questions,
      score_actuel,
      score_max_courant,
      score_total_possible,
      reponses,
      hors_ecran,
      nb_sorties,
      duree_sorties_sec
    } = body;

    if (!seance_id || !code_eleve) {
      return new Response(JSON.stringify({ ok: false, ignored: true }), {
        headers: { "Content-Type": "application/json" }
      });
    }

    await ensureTableSuiviDirect(env.DB);

    const existing = await env.DB.prepare(`
      SELECT * FROM suivi_direct WHERE seance_id = ? AND code_eleve = ?
    `).bind(seance_id, String(code_eleve).trim().toUpperCase()).first();

    if (!existing) {
      await env.DB.prepare(`
        INSERT INTO suivi_direct (
          seance_id, eleve_id, code_eleve, nom_eleve, prenom_eleve,
          statut, question_courante, total_questions,
          score_actuel, score_max_courant, score_total_possible,
          reponses_json, hors_ecran, nb_sorties, duree_sorties_sec, derniere_activite
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).bind(
        seance_id,
        eleve_id || null,
        String(code_eleve).trim().toUpperCase(),
        nom_eleve || "",
        prenom_eleve || "",
        statut || "en_cours",
        question_courante || 1,
        total_questions || 1,
        score_actuel !== undefined ? score_actuel : 0,
        score_max_courant !== undefined ? score_max_courant : 0,
        score_total_possible !== undefined ? score_total_possible : 0,
        reponses ? JSON.stringify(reponses) : "[]",
        hors_ecran !== undefined ? (hors_ecran ? 1 : 0) : 0,
        nb_sorties !== undefined ? nb_sorties : 0,
        duree_sorties_sec !== undefined ? duree_sorties_sec : 0
      ).run();
    } else {
      const exQ = Number(existing.question_courante || 1);
      const exSc = Number(existing.score_actuel || 0);
      const inQ = question_courante !== undefined ? Number(question_courante) : exQ;
      const inSc = score_actuel !== undefined ? Number(score_actuel) : exSc;
      const estDemarrageVierge = (statut === "en_cours" && inQ <= 1 && inSc === 0 && (exQ > 1 || exSc > 0));

      const nextStatut = existing.statut === "termine" ? "termine" : (statut || existing.statut);
      const nextQ = estDemarrageVierge ? exQ : (question_courante !== undefined ? question_courante : existing.question_courante);
      const nextTotQ = total_questions !== undefined ? total_questions : existing.total_questions;
      const inScoreMax = score_max_courant !== undefined ? Number(score_max_courant) : 0;
      const conserverAncienScore = estDemarrageVierge || (inScoreMax <= 0 && Number(existing.score_max_courant || 0) > 0);
      const nextScore = conserverAncienScore ? exSc : (score_actuel !== undefined ? score_actuel : existing.score_actuel);
      const nextScoreMax = conserverAncienScore ? Number(existing.score_max_courant || 0) : (score_max_courant !== undefined ? score_max_courant : existing.score_max_courant);
      const nextScoreTot = score_total_possible !== undefined ? score_total_possible : existing.score_total_possible;
      const nextRepJson = estDemarrageVierge ? existing.reponses_json : (reponses !== undefined ? JSON.stringify(reponses) : existing.reponses_json);
      const nextHorsEcran = hors_ecran !== undefined ? (hors_ecran ? 1 : 0) : existing.hors_ecran;
      const nextNbSorties = nb_sorties !== undefined ? nb_sorties : existing.nb_sorties;
      const nextDureeSorties = duree_sorties_sec !== undefined ? duree_sorties_sec : existing.duree_sorties_sec;

      await env.DB.prepare(`
        UPDATE suivi_direct
        SET statut = ?,
            question_courante = ?,
            total_questions = ?,
            score_actuel = ?,
            score_max_courant = ?,
            score_total_possible = ?,
            reponses_json = ?,
            hors_ecran = ?,
            nb_sorties = ?,
            duree_sorties_sec = ?,
            derniere_activite = datetime('now')
        WHERE id = ?
      `).bind(
        nextStatut, nextQ, nextTotQ, nextScore, nextScoreMax, nextScoreTot,
        nextRepJson, nextHorsEcran, nextNbSorties, nextDureeSorties, existing.id
      ).run();
    }

    return new Response(JSON.stringify({ ok: true }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}
function extraireCodeEleveCopie(row) {
  if (!row) return "";
  if (row.code_eleve) return String(row.code_eleve).trim().toUpperCase();
  const m = String(row.prenom || "").match(/\[Code:\s*([A-Z0-9]+)\]/i);
  return m ? m[1].trim().toUpperCase() : "";
}

function arrondirNote20(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return null;
  return Math.max(0, Math.min(20, Math.round(n * 10) / 10));
}

async function enrichirElevesAvecTroisNotes(db, seanceId, eleves) {
  if (!Array.isArray(eleves) || eleves.length === 0) return eleves;
  let copies = [];
  try {
    const res = await db.prepare(
      "SELECT code_eleve, prenom, nom, note, total, note_proportionnelle, note_eval_finale FROM resultats_qcm WHERE seance_id = ?"
    ).bind(seanceId).all();
    copies = Array.isArray(res && res.results) ? res.results : [];
  } catch (e) {
    copies = [];
  }

  const mapCopies = new Map();
  for (const c of copies) {
    const code = extraireCodeEleveCopie(c);
    if (code && !mapCopies.has(code)) mapCopies.set(code, c);
  }

  return eleves.map((el) => {
    const code = String(el.code_eleve || "").trim().toUpperCase();
    const copie = code ? mapCopies.get(code) : null;

    const scoreAct = Number(el.score_actuel);
    const scoreMax = Number(el.score_max_courant);
    const ratioCourant20 = (Number.isFinite(scoreAct) && Number.isFinite(scoreMax) && scoreMax > 0)
      ? arrondirNote20((scoreAct / scoreMax) * 20)
      : null;

    const noteCopie = copie ? arrondirNote20(copie.note) : null;
    const noteProp = copie ? arrondirNote20(copie.note_proportionnelle) : null;
    const noteEvalFinal = copie ? arrondirNote20(copie.note_eval_finale) : null;

    const noteApprentissage = (noteProp !== null) ? noteProp : ((noteCopie !== null) ? noteCopie : ratioCourant20);
    const noteProvisoire = (noteCopie !== null) ? noteCopie : ratioCourant20;

    return Object.assign({}, el, {
      note_apprentissage: noteApprentissage,
      note_provisoire: noteProvisoire,
      note_qcm_final: noteEvalFinal
    });
  });
}