export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const body = await request.json();
    const {
      nom,
      prenom,
      session_code,
      seance_id,
      nb_sorties,
      duree_sorties,
      note,
      total,
      questions_traitees,
      questions_totales,
      note_proportionnelle,
      note_eval_finale,
      bonus_grains_valides,
      bonus_amorces_valides,
      reponses_detaillees
    } = body;

    const noteFinale = parseFloat(note) || 0;
    const totalMax = parseFloat(total) || 20;
    const sorties = parseInt(nb_sorties) || 0;
    const tempsSorties = parseInt(duree_sorties) || 0;
    const qTraitees = (questions_traitees !== undefined && questions_traitees !== null) ? parseInt(questions_traitees) : null;
    const qTotales = (questions_totales !== undefined && questions_totales !== null) ? parseInt(questions_totales) : null;
    const noteProp = (note_proportionnelle !== undefined && note_proportionnelle !== null) ? parseFloat(note_proportionnelle) : null;
    const noteEvalFinale = (note_eval_finale !== undefined && note_eval_finale !== null && note_eval_finale !== "") ? parseFloat(note_eval_finale) : null;
    const reponsesJsonStr = Array.isArray(reponses_detaillees) ? JSON.stringify(reponses_detaillees) : null;

    try {
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS resultats_qcm (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          seance_id INTEGER,
          nom TEXT,
          prenom TEXT,
          classe TEXT,
          qcm_titre TEXT,
          session_code TEXT,
          note REAL,
          total REAL,
          nb_sorties INTEGER DEFAULT 0,
          duree_sorties INTEGER DEFAULT 0,
          questions_traitees INTEGER DEFAULT NULL,
          questions_totales INTEGER DEFAULT NULL,
          note_proportionnelle REAL DEFAULT NULL,
          reponses_json TEXT DEFAULT NULL,
          date_soumission DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `).run();

      try {
        await env.DB.prepare(`ALTER TABLE resultats_qcm ADD COLUMN reponses_json TEXT DEFAULT NULL`).run();
      } catch (eCol) {}
      try {
        await env.DB.prepare(`ALTER TABLE resultats_qcm ADD COLUMN note_eval_finale REAL DEFAULT NULL`).run();
      } catch (eCol) {}

      let nomOfficiel = nom;
      let prenomOfficiel = prenom;
      let copieExistanteId = null;
      const mCodeSoum = String(prenom || "").match(/\[(?:CODE:\s*)?([A-Z0-9_-]+)\]/i);
      if (mCodeSoum) {
        const cUp = mCodeSoum[1].toUpperCase();
        try {
          const elDb = await env.DB.prepare(
            "SELECT nom, prenom FROM eleves WHERE UPPER(TRIM(code_eleve)) = ? LIMIT 1"
          ).bind(cUp).first();
          if (elDb) {
            if (elDb.nom) nomOfficiel = elDb.nom;
            if (elDb.prenom) prenomOfficiel = `${elDb.prenom} [Code: ${cUp}]`;
          }
        } catch (eEl) {}
      }
      if (seance_id && mCodeSoum) {
        const cUp = mCodeSoum[1].toUpperCase();
        const ex = await env.DB.prepare(
          "SELECT id FROM resultats_qcm WHERE seance_id = ? AND (UPPER(prenom) LIKE ? OR UPPER(prenom) LIKE ?)"
        ).bind(seance_id, `%[${cUp}]%`, `%[CODE: ${cUp}]%`).first();
        if (ex) copieExistanteId = ex.id;
      }

      if (copieExistanteId) {
        await env.DB.prepare(`
          UPDATE resultats_qcm
          SET nom = ?, prenom = ?, session_code = ?, note = ?, total = ?, nb_sorties = ?, duree_sorties = ?,
              questions_traitees = ?, questions_totales = ?, note_proportionnelle = ?,
              note_eval_finale = COALESCE(?, note_eval_finale),
              reponses_json = COALESCE(?, reponses_json)
          WHERE id = ?
        `).bind(
          nomOfficiel || "",
          prenomOfficiel || "",
          session_code || "",
          noteFinale,
          totalMax,
          sorties,
          tempsSorties,
          qTraitees,
          qTotales,
          noteProp,
          noteEvalFinale,
          reponsesJsonStr,
          copieExistanteId
        ).run();
      } else {
        await env.DB.prepare(`
          INSERT INTO resultats_qcm (
            seance_id, nom, prenom, session_code, note, total, nb_sorties, duree_sorties,
            questions_traitees, questions_totales, note_proportionnelle, note_eval_finale, reponses_json
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
          seance_id || null,
          nomOfficiel || "",
          prenomOfficiel || "",
          session_code || "",
          noteFinale,
          totalMax,
          sorties,
          tempsSorties,
          qTraitees,
          qTotales,
          noteProp,
          noteEvalFinale,
          reponsesJsonStr
        ).run();
      }
    } catch (e1) {
      console.error("Erreur insertion resultats_qcm :", e1);
    }

    
    // Attribution des points bonus (25 bonus par grain bonus validé, 1 seule fois par grain/séance)
    try {
      await env.DB.prepare("ALTER TABLE eleves ADD COLUMN solde_bonus INTEGER DEFAULT 0").run();
    } catch (eColB) {}
    try {
      await env.DB.prepare(`
        CREATE TABLE IF NOT EXISTS eleves_bonus_gains (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code_eleve TEXT NOT NULL,
          seance_id INTEGER NOT NULL,
          grain_id TEXT NOT NULL,
          points_gagnes INTEGER DEFAULT 25,
          date_gain DATETIME DEFAULT CURRENT_TIMESTAMP,
          UNIQUE(code_eleve, seance_id, grain_id)
        )
      `).run();
    } catch (eTabB) {}

    let nouveauxBonusCredites = 0;
    const hasGrainsBonus = Array.isArray(bonus_grains_valides) && bonus_grains_valides.length > 0;
    const hasAmorcesBonus = Array.isArray(bonus_amorces_valides) && bonus_amorces_valides.length > 0;
    if ((hasGrainsBonus || hasAmorcesBonus) && seance_id) {
      const mCodeB = String(prenom || "").match(/\[(?:CODE:\s*)?([A-Z0-9_-]+)\]/i);
      if (mCodeB) {
        const cUpB = mCodeB[1].toUpperCase();
        if (hasGrainsBonus) {
          for (const gIdRaw of bonus_grains_valides) {
            const gId = String(gIdRaw || "").trim();
            if (!gId) continue;
            try {
              const insB = await env.DB.prepare(
                "INSERT OR IGNORE INTO eleves_bonus_gains (code_eleve, seance_id, grain_id, points_gagnes) VALUES (?, ?, ?, 25)"
              ).bind(cUpB, seance_id, gId).run();
              if (insB && insB.meta && Number(insB.meta.changes || 0) > 0) {
                await env.DB.prepare(
                  "UPDATE eleves SET solde_bonus = COALESCE(solde_bonus, 0) + 25 WHERE UPPER(TRIM(code_eleve)) = ?"
                ).bind(cUpB).run();
                nouveauxBonusCredites += 25;
              }
            } catch (eGain) {}
          }
        }
        if (hasAmorcesBonus) {
          for (const aIdRaw of bonus_amorces_valides) {
            const aId = String(aIdRaw || "").trim();
            if (!aId) continue;
            try {
              const insA = await env.DB.prepare(
                "INSERT OR IGNORE INTO eleves_bonus_gains (code_eleve, seance_id, grain_id, points_gagnes) VALUES (?, ?, ?, 5)"
              ).bind(cUpB, seance_id, aId).run();
              if (insA && insA.meta && Number(insA.meta.changes || 0) > 0) {
                await env.DB.prepare(
                  "UPDATE eleves SET solde_bonus = COALESCE(solde_bonus, 0) + 5 WHERE UPPER(TRIM(code_eleve)) = ?"
                ).bind(cUpB).run();
                nouveauxBonusCredites += 5;
              }
            } catch (eGainA) {}
          }
        }
      }
    }

    return new Response(JSON.stringify({ success: true, nouveaux_bonus_credites: nouveauxBonusCredites }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}