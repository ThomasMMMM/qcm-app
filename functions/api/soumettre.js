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
              note_eval_finale = ?,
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

    
    // === PUBLICATION POST-REALISATION VERS FICHES SYNTHESE ===
    if (seance_id) {
      try {
        await env.DB.prepare("ALTER TABLE fiches_synthese ADD COLUMN competence_code TEXT DEFAULT NULL").run();
      } catch (eC1) {}
      try {
        await env.DB.prepare("ALTER TABLE fiches_synthese ADD COLUMN ciblage_classes INTEGER DEFAULT 0").run();
      } catch (eC2) {}
      try {
        await env.DB.prepare(`
          CREATE TABLE IF NOT EXISTS fiches_classes (
            fiche_id INTEGER NOT NULL,
            classe_id INTEGER NOT NULL,
            PRIMARY KEY (fiche_id, classe_id)
          )
        `).run();
      } catch (eC3) {}

      try {
        const seanceRow = await env.DB.prepare(
          "SELECT id, prof_id, qcm_id, classe_id FROM seances WHERE id = ? LIMIT 1"
        ).bind(seance_id).first();

        if (seanceRow && seanceRow.qcm_id) {
          const qcmRow = await env.DB.prepare(
            "SELECT id, prof_id, titre, document_html, fiche_id, matiere_id, competence_code, data_json FROM qcm_banque WHERE id = ? LIMIT 1"
          ).bind(seanceRow.qcm_id).first();

          if (qcmRow) {
            let contenuRessource = String(qcmRow.document_html || "").trim();
            if (!contenuRessource && qcmRow.data_json) {
              try {
                const parsedData = typeof qcmRow.data_json === "string" ? JSON.parse(qcmRow.data_json) : qcmRow.data_json;
                const grains = Array.isArray(parsedData && parsedData.grains) ? parsedData.grains : [];
                const blocsCapsules = grains.map((g, idx) => {
                  const titreG = String(g.titre || ("Étape " + (idx + 1))).trim();
                  const cap = String(g.capsule_html || "").trim();
                  const synth = String(g.synthese_flash || "").trim();
                  if (!cap && !synth) return "";
                  return `<div style="margin-bottom:16px; padding:12px 14px; border:1px solid #e2e8f0; border-radius:8px; background:#ffffff;">
                    <h4 style="margin:0 0 8px 0; color:#0f172a;">${titreG}</h4>
                    ${cap ? `<div>${cap}</div>` : ""}
                    ${synth ? `<p style="background:#f0f9ff; border-left:4px solid #0284c7; padding:8px 12px; border-radius:6px; margin:8px 0 0 0;"><strong>💡 ${synth}</strong></p>` : ""}
                  </div>`;
                }).filter(Boolean);
                if (blocsCapsules.length > 0) {
                  contenuRessource = blocsCapsules.join("\n");
                }
              } catch (eParseDoc) {}
            }

            if (contenuRessource) {
              const profId = qcmRow.prof_id || seanceRow.prof_id;
              let classeCibleId = seanceRow.classe_id || null;
              if (!classeCibleId && mCodeSoum) {
                try {
                  const elCls = await env.DB.prepare(
                    "SELECT classe_id FROM eleves WHERE UPPER(TRIM(code_eleve)) = ? LIMIT 1"
                  ).bind(mCodeSoum[1].toUpperCase()).first();
                  if (elCls && elCls.classe_id) classeCibleId = elCls.classe_id;
                } catch (eElCls) {}
              }

              let matiereId = qcmRow.matiere_id || null;
              if (!matiereId && classeCibleId) {
                try {
                  const cmRow = await env.DB.prepare(
                    "SELECT matiere_id FROM classes_matieres WHERE classe_id = ? LIMIT 1"
                  ).bind(classeCibleId).first();
                  if (cmRow && cmRow.matiere_id) matiereId = cmRow.matiere_id;
                } catch (eCm) {}
              }
              if (!matiereId && profId) {
                try {
                  const mRow = await env.DB.prepare(
                    "SELECT id FROM matieres WHERE prof_id = ? ORDER BY id ASC LIMIT 1"
                  ).bind(profId).first();
                  if (mRow && mRow.id) matiereId = mRow.id;
                } catch (eMat) {}
              }

              let ficheIdFinale = qcmRow.fiche_id || null;
              if (ficheIdFinale) {
                const existFiche = await env.DB.prepare(
                  "SELECT id FROM fiches_synthese WHERE id = ? LIMIT 1"
                ).bind(ficheIdFinale).first();
                if (!existFiche) ficheIdFinale = null;
              }

              if (!ficheIdFinale && profId && matiereId) {
                const titreFiche = String(qcmRow.titre || "Fiche ressource").trim();
                const ficheHomonyme = await env.DB.prepare(
                  "SELECT id FROM fiches_synthese WHERE prof_id = ? AND matiere_id = ? AND TRIM(titre) = ? LIMIT 1"
                ).bind(profId, matiereId, titreFiche).first();

                if (ficheHomonyme && ficheHomonyme.id) {
                  ficheIdFinale = ficheHomonyme.id;
                } else {
                  const insFiche = await env.DB.prepare(
                    "INSERT INTO fiches_synthese (prof_id, matiere_id, titre, contenu_html, competence_code, ciblage_classes) VALUES (?, ?, ?, ?, ?, 1)"
                  ).bind(
                    profId,
                    matiereId,
                    titreFiche,
                    contenuRessource,
                    qcmRow.competence_code || null
                  ).run();
                  ficheIdFinale = insFiche && insFiche.meta ? insFiche.meta.last_row_id : null;
                }

                if (ficheIdFinale) {
                  await env.DB.prepare(
                    "UPDATE qcm_banque SET fiche_id = ? WHERE id = ?"
                  ).bind(ficheIdFinale, qcmRow.id).run();
                }
              }

              if (ficheIdFinale && classeCibleId) {
                await env.DB.prepare(
                  "UPDATE fiches_synthese SET ciblage_classes = 1 WHERE id = ?"
                ).bind(ficheIdFinale).run();
                await env.DB.prepare(
                  "INSERT OR IGNORE INTO fiches_classes (fiche_id, classe_id) VALUES (?, ?)"
                ).bind(ficheIdFinale, classeCibleId).run();
              }
            }
          }
        }
      } catch (ePubFiche) {
        console.error("Erreur publication fiche post-réalisation :", ePubFiche);
      }
    }
    return new Response(JSON.stringify({ success: true, nouveaux_bonus_credites: nouveauxBonusCredites }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}