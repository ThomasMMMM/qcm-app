function deduireNoteEvalFinaleDepuisReponses(reponsesJsonStr) { if (!reponsesJsonStr) return null; try { var arr = typeof reponsesJsonStr === 'string' ? JSON.parse(reponsesJsonStr) : reponsesJsonStr; if (!Array.isArray(arr) || arr.length === 0) return null; var ptsMax = 0, ptsObt = 0, nbRep = 0; for (var i = 0; i < arr.length; i++) { var item = arr[i]; var gTitre = String((item && item.grain) || '').toLowerCase(); var estEval = (/évaluation\s+(finale|sommative)|evaluation\s+(finale|sommative)|qcm\s+final|test\s+final/.test(gTitre) && !/révision|revision|correction/.test(gTitre)); if (!estEval) continue; var pm = Number(item && item.points_max) || 1; ptsMax += pm; var rep = String((item && item.reponse_eleve) || '').trim(); if (rep && rep !== 'Non traitée') { nbRep++; ptsObt += Number((item && item.score) || 0); } } if (nbRep > 0 && ptsMax > 0) { return Math.round(((ptsObt / ptsMax) * 20) * 10) / 10; } } catch (e) {} return null; }
async function synchroniserCopiesDepuisSuiviDirect(db, profId, seanceIdFiltre = null) {
  try {
    await db.prepare(`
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
        note_eval_finale REAL DEFAULT NULL,
        reponses_json TEXT DEFAULT NULL,
        exporte_pronote INTEGER DEFAULT 0,
        date_soumission DATETIME DEFAULT CURRENT_TIMESTAMP
      )
    `).run();

    let sqlSd = `
      SELECT sd.*, s.code_session, s.classe_id, c.nom AS classe_nom, q.titre AS qcm_titre
      FROM suivi_direct sd
      INNER JOIN seances s ON sd.seance_id = s.id
      LEFT JOIN classes c ON s.classe_id = c.id
      LEFT JOIN qcm_banque q ON s.qcm_id = q.id
      WHERE sd.statut = 'termine' AND s.prof_id = ?
    `;
    const paramsSd = [profId];
    if (seanceIdFiltre) {
      sqlSd += " AND sd.seance_id = ?";
      paramsSd.push(seanceIdFiltre);
    }

    const { results: terminesSd } = await db.prepare(sqlSd).bind(...paramsSd).all();
    if (!Array.isArray(terminesSd) || terminesSd.length === 0) return;

    for (const sd of terminesSd) {
      const codeElUp = String(sd.code_eleve || "").trim().toUpperCase();
      if (!codeElUp) continue;

      const dejaLa = await db.prepare(
        "SELECT id FROM resultats_qcm WHERE seance_id = ? AND (UPPER(prenom) LIKE ? OR UPPER(prenom) LIKE ?)"
      ).bind(sd.seance_id, `%[${codeElUp}]%`, `%[CODE: ${codeElUp}]%`).first();

      if (!dejaLa) {
        const sc = Number(sd.score_actuel || 0);
        const maxSc = Number(sd.score_max_courant || sd.score_total_possible || 20);
        const note20 = maxSc > 0 ? Math.round(((sc / maxSc) * 20) * 100) / 100 : 0;
        const prenomFormate = `${sd.prenom_eleve || 'Élève'} [${codeElUp}]`;

        await db.prepare(`
          INSERT INTO resultats_qcm (
            seance_id, nom, prenom, classe, qcm_titre, session_code,
            note, total, nb_sorties, duree_sorties, questions_traitees, questions_totales, date_soumission
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 20, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
        `).bind(
          sd.seance_id,
          sd.nom_eleve || "",
          prenomFormate,
          sd.classe_nom || "",
          sd.qcm_titre || "",
          sd.code_session || "",
          note20,
          Number(sd.nb_sorties || 0),
          Number(sd.duree_sorties_sec || 0),
          Number(sd.total_questions || 1),
          Number(sd.total_questions || 1),
          sd.derniere_activite || null
        ).run();
      }
    }

    // Nettoyage automatique des doublons synthétiques "Prenom [CODE]" lorsqu'une copie officielle "[Code: CODE]" existe déjà sur la même séance
    const { results: copiesOffic } = await db.prepare(`
      SELECT r.id, r.seance_id, r.prenom, COALESCE(r.exporte_pronote, 0) AS exporte_pronote
      FROM resultats_qcm r
      INNER JOIN seances s ON r.seance_id = s.id
      WHERE s.prof_id = ? AND UPPER(r.prenom) LIKE '%[CODE:%'
    `).bind(profId).all();

    for (const off of (copiesOffic || [])) {
      const mCode = String(off.prenom || "").match(/\[CODE:\s*([A-Z0-9_-]+)\]/i);
      if (!mCode) continue;
      const codeNet = mCode[1].toUpperCase();
      const doublon = await db.prepare(`
        SELECT id, COALESCE(exporte_pronote, 0) AS exporte_pronote
        FROM resultats_qcm
        WHERE seance_id = ? AND id != ? AND UPPER(prenom) LIKE ? AND UPPER(prenom) NOT LIKE '%[CODE:%'
      `).bind(off.seance_id, off.id, `%[${codeNet}]%`).first();

      if (doublon) {
        if (Number(doublon.exporte_pronote) === 1 && Number(off.exporte_pronote) !== 1) {
          await db.prepare("UPDATE resultats_qcm SET exporte_pronote = 1 WHERE id = ?").bind(off.id).run();
        }
        await db.prepare("DELETE FROM resultats_qcm WHERE id = ?").bind(doublon.id).run();
      }
    }
  } catch (eSync) {}
}

export async function onRequestGet(context) {
  try {
    const { request, env } = context;
    const url = new URL(request.url);
    const prof_id = url.searchParams.get("prof_id");
    const seance_id = url.searchParams.get("seance_id");
    const classe_id = url.searchParams.get("classe_id");
    const export_pronote = url.searchParams.get("export_pronote");

    const jsonHeaders = {
      "Content-Type": "application/json",
      "Cache-Control": "no-store, no-cache"
    };

    if (!prof_id) {
      return new Response(JSON.stringify({ notes: [], sorties: [] }), { headers: jsonHeaders });
    }

    await synchroniserCopiesDepuisSuiviDirect(env.DB, prof_id, seance_id || null);

    // CAS EXPORT PRONOTE : Rapprochement de tous les élèves de la classe avec les notes
    if (export_pronote && seance_id) {
      const seance = await env.DB.prepare(`
        SELECT s.id, s.code_session, s.classe_id, c.nom AS classe_nom, q.titre AS qcm_titre
        FROM seances s
        INNER JOIN classes c ON s.classe_id = c.id
        INNER JOIN qcm_banque q ON s.qcm_id = q.id
        WHERE s.id = ? AND s.prof_id = ?
      `).bind(seance_id, prof_id).first();

      if (!seance) {
        return new Response(JSON.stringify({ error: "Séance introuvable" }), { status: 404, headers: jsonHeaders });
      }

      const { results: eleves } = await env.DB.prepare(
        "SELECT id, nom, prenom, date_naissance, code_eleve FROM eleves WHERE classe_id = ? ORDER BY COALESCE(ordre, id) ASC"
      ).bind(seance.classe_id).all();

      const { results: copies } = await env.DB.prepare(
        "SELECT id, nom, prenom, note, total, nb_sorties, date_soumission, COALESCE(exporte_pronote, 0) AS exporte_pronote FROM resultats_qcm WHERE seance_id = ?"
      ).bind(seance_id).all();

      const grillePronote = eleves.map(e => {
        const copie = copies.find(c => (c.prenom && c.prenom.includes(e.code_eleve)) || c.nom === e.prenom);
        return {
          id: e.id,
          copie_id: copie ? copie.id : null,
          nom: e.nom || "",
          prenom: e.prenom,
          date_naissance: e.date_naissance || "",
          code_eleve: e.code_eleve,
          note: copie ? copie.note : null,
          total: copie ? copie.total : 20,
          nb_sorties: copie ? copie.nb_sorties : 0,
          exporte_pronote: copie ? copie.exporte_pronote : 0,
          statut: copie ? "Présent" : "Absent"
        };
      });

      return new Response(JSON.stringify({
        seance_code: seance.code_session,
        classe_nom: seance.classe_nom,
        qcm_titre: seance.qcm_titre,
        eleves: grillePronote
      }), { headers: jsonHeaders });
    }

    // STATISTIQUES GLOBALES EXACTES (SQL D1)
    const statsRow = await env.DB.prepare(`
      SELECT
        COUNT(*) AS total_copies,
        SUM(CASE WHEN COALESCE(r.exporte_pronote, 0) = 0 THEN 1 ELSE 0 END) AS non_exportees,
        AVG(COALESCE(r.note_eval_finale, r.note_proportionnelle, r.note)) AS moyenne_globale
      FROM resultats_qcm r
      LEFT JOIN seances s ON r.seance_id = s.id
      WHERE (s.prof_id = ? OR r.session_code IN (SELECT code_session FROM seances WHERE prof_id = ?))
    `).bind(prof_id, prof_id).first();

    const stats = {
      total_copies: Number(statsRow?.total_copies || 0),
      non_exportees: Number(statsRow?.non_exportees || 0),
      moyenne_globale: statsRow?.moyenne_globale !== null && statsRow?.moyenne_globale !== undefined
        ? Math.round(Number(statsRow.moyenne_globale) * 100) / 100
        : null
    };

    if (url.searchParams.get("stats_only") === "1") {
      return new Response(JSON.stringify({ stats }), { headers: jsonHeaders });
    }

    // LISTING CLASSIQUE DES COPIES
    let queryNotes = `
      SELECT r.id, r.nom, r.prenom, r.classe, r.qcm_titre, r.note, r.total, r.session_code, r.seance_id, r.date_soumission,
             r.nb_sorties, COALESCE(r.duree_sorties, 0) AS duree_sorties, r.questions_traitees, r.questions_totales,
             r.note_proportionnelle, r.note_eval_finale, r.reponses_json, COALESCE(r.bonus_points_utilises, 0) AS bonus_points_utilises, COALESCE(r.bonus_notif_prof, 0) AS bonus_notif_prof, COALESCE(r.exporte_pronote, 0) AS exporte_pronote,
             s.code_session, c.nom AS classe_nom, q.titre AS qcm_nom, CASE WHEN LOWER(q.data_json) LIKE '%"est_evaluation_finale":true%' OR LOWER(q.data_json) LIKE '%"grain_eval"%' OR LOWER(q.data_json) LIKE '%évaluation finale%' OR LOWER(q.data_json) LIKE '%évaluation sommative%' THEN 1 ELSE 0 END AS a_eval_finale
      FROM resultats_qcm r
      LEFT JOIN seances s ON r.seance_id = s.id
      LEFT JOIN classes c ON s.classe_id = c.id
      LEFT JOIN qcm_banque q ON s.qcm_id = q.id
      WHERE (s.prof_id = ? OR r.session_code IN (SELECT code_session FROM seances WHERE prof_id = ?))
    `;
    const paramsNotes = [prof_id, prof_id];

    if (seance_id) {
      queryNotes += " AND r.seance_id = ?";
      paramsNotes.push(seance_id);
    }
    if (classe_id) {
      queryNotes += " AND s.classe_id = ?";
      paramsNotes.push(classe_id);
    }

    queryNotes += (seance_id || classe_id) ? " ORDER BY r.date_soumission DESC LIMIT 500" : " ORDER BY r.date_soumission DESC LIMIT 150";

    const { results: notes } = await env.DB.prepare(queryNotes).bind(...paramsNotes).all();

    const { results: sorties } = await env.DB.prepare(
      "SELECT * FROM sorties_ecran ORDER BY horodatage DESC LIMIT 100"
    ).all();

    const notesEnrichies = (Array.isArray(notes) ? notes : []).map(function(n) { var noteEval = (n.note_eval_finale !== null && n.note_eval_finale !== undefined && n.note_eval_finale !== '') ? Number(n.note_eval_finale) : deduireNoteEvalFinaleDepuisReponses(n.reponses_json); var copiePropre = Object.assign({}, n); delete copiePropre.reponses_json; copiePropre.note_eval_finale = noteEval; copiePropre.a_eval_finale = (noteEval !== null ? 1 : Number(n.a_eval_finale || 0)); return copiePropre; });
    return new Response(JSON.stringify({ notes: notesEnrichies, sorties, stats }), { headers: jsonHeaders });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const body = await request.json();

    if (body.action === "acquitter_alerte_bonus") {
      try { await env.DB.prepare("ALTER TABLE resultats_qcm ADD COLUMN bonus_notif_prof INTEGER DEFAULT 0").run(); } catch (e) {}
      const ids = Array.isArray(body.copie_ids)
        ? body.copie_ids.map(id => parseInt(id, 10)).filter(id => !isNaN(id))
        : [];
      if (ids.length > 0) {
        const placeholders = ids.map(() => "?").join(",");
        await env.DB.prepare(`UPDATE resultats_qcm SET bonus_notif_prof = 0 WHERE id IN (${placeholders})`)
          .bind(...ids)
          .run();
      }
      return new Response(JSON.stringify({ ok: true, count: ids.length }), {
        headers: { "Content-Type": "application/json" }
      });
    }

    if (body.action === "marquer_export_pronote") {
      const ids = Array.isArray(body.copie_ids)
        ? body.copie_ids.map(id => parseInt(id, 10)).filter(id => !isNaN(id))
        : [];
      const valeur = body.exporte ? 1 : 0;

      if (ids.length > 0) {
        const placeholders = ids.map(() => "?").join(",");
        await env.DB.prepare(`UPDATE resultats_qcm SET exporte_pronote = ? WHERE id IN (${placeholders})`)
          .bind(valeur, ...ids)
          .run();
      }

      return new Response(JSON.stringify({ ok: true, count: ids.length, exporte: valeur }), {
        headers: { "Content-Type": "application/json" }
      });
    }

    return new Response(JSON.stringify({ error: "Action non reconnue" }), {
      status: 400,
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" }
    });
  }
}