export async function onRequest(context) {
  const { request, env } = context;
  const db = env.DB;

  const corsHeaders = {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  };

  if (request.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    if (request.method === "GET") {
      const url = new URL(request.url);
      const codeEleveParam = (url.searchParams.get("code_eleve") || "").trim();
      const seanceId = parseInt(url.searchParams.get("seance_id"), 10);
      const includeData = url.searchParams.get("include_data") === "1";

      // --- Mode Espace Élève : lister les arènes actives de la classe de l'élève ---
      if (codeEleveParam && (!seanceId || isNaN(seanceId))) {
        const eleve = await db
          .prepare("SELECT id, classe_id, prenom, code_eleve, est_pap FROM eleves WHERE code_eleve = ?")
          .bind(codeEleveParam)
          .first();

        if (!eleve) {
          return new Response(JSON.stringify({ success: true, arenes: [] }), { headers: corsHeaders });
        }

        const { results: seances } = await db
          .prepare(`
            SELECT s.id AS seance_id, s.config_grains_json, q.titre
            FROM seances s
            JOIN qcm_banque q ON q.id = s.qcm_id
            WHERE s.classe_id = ? AND s.actif = 1
            ORDER BY s.id DESC
            LIMIT 1
          `)
          .bind(eleve.classe_id)
          .all();

        const arenes = (seances || [])
          .map((s) => {
            let cfg = {};
            try { cfg = s.config_grains_json ? JSON.parse(s.config_grains_json) : {}; } catch (e) {}
            return {
              seance_id: s.seance_id,
              titre: s.titre,
              arene_active: cfg.activer_minijeu !== false,
              mode_direct: Boolean(cfg.mode_arene_directe)
            };
          })
          .filter((a) => a.arene_active);

        return new Response(
          JSON.stringify({
            success: true,
            eleve: { prenom: eleve.prenom, code_eleve: eleve.code_eleve, est_pap: Number(eleve.est_pap || 0) },
            arenes
          }),
          { headers: corsHeaders }
        );
      }

      if (!seanceId || isNaN(seanceId)) {
        return new Response(JSON.stringify({ error: "seance_id manquant ou invalide" }), {
          status: 400,
          headers: corsHeaders
        });
      }

      const seance = await db
        .prepare(`
          SELECT s.id, s.actif, s.config_grains_json, q.titre, q.data_json
          FROM seances s
          JOIN qcm_banque q ON q.id = s.qcm_id
          WHERE s.id = ?
        `)
        .bind(seanceId)
        .first();

      if (!seance) {
        return new Response(JSON.stringify({ error: "Séance introuvable" }), {
          status: 404,
          headers: corsHeaders
        });
      }

      let configGrains = {};
      if (seance.config_grains_json) {
        try { configGrains = JSON.parse(seance.config_grains_json); } catch (e) {}
      }

      const areneActive = Number(seance.actif) === 1 && configGrains.activer_minijeu !== false;
      const modeDirect = Boolean(configGrains.mode_arene_directe);

      const { results: classement } = await db
        .prepare(`
          SELECT code_eleve, prenom_eleve, meilleur_score, nb_sprints, derniere_maj
          FROM arene_seance
          WHERE seance_id = ?
          ORDER BY meilleur_score DESC, derniere_maj ASC
          LIMIT 30
        `)
        .bind(seanceId)
        .all();

      const payload = {
        success: true,
        seance_id: seanceId,
        titre: seance.titre,
        seance_ouverte: Number(seance.actif) === 1,
        arene_active: areneActive,
        mode_direct: modeDirect,
        classement: classement || []
      };

      if (includeData && areneActive) {
        payload.data_json = seance.data_json;
      }

      return new Response(JSON.stringify(payload), { headers: corsHeaders });
    }

    if (request.method === "POST") {
      const body = await request.json();
      const seanceId = parseInt(body.seance_id, 10);

      if (!seanceId || isNaN(seanceId)) {
        return new Response(JSON.stringify({ error: "seance_id manquant ou invalide" }), {
          status: 400,
          headers: corsHeaders
        });
      }

      if (body.action === "toggle_arene" || body.action === "toggle_mode_direct") {
        const seance = await db
          .prepare("SELECT id, classe_id, config_grains_json FROM seances WHERE id = ?")
          .bind(seanceId)
          .first();

        if (!seance) {
          return new Response(JSON.stringify({ error: "Séance introuvable" }), {
            status: 404,
            headers: corsHeaders
          });
        }

        let config = {};
        if (seance.config_grains_json) {
          try { config = JSON.parse(seance.config_grains_json); } catch (e) {}
        }

        if (body.action === "toggle_arene") {
          const nouvelEtat = body.activer_minijeu !== undefined
            ? Boolean(body.activer_minijeu)
            : config.activer_minijeu === false;
          config.activer_minijeu = nouvelEtat;
          if (!nouvelEtat) {
            config.mode_arene_directe = false;
            if (seance.classe_id) {
              const { results: autres } = await db
                .prepare("SELECT id, config_grains_json FROM seances WHERE classe_id = ? AND actif = 1 AND id != ?")
                .bind(seance.classe_id, seanceId)
                .all();
              for (const autre of (autres || [])) {
                let c = {};
                try { c = autre.config_grains_json ? JSON.parse(autre.config_grains_json) : {}; } catch (e) {}
                if (c.activer_minijeu !== false || c.mode_arene_directe) {
                  c.activer_minijeu = false;
                  c.mode_arene_directe = false;
                  await db.prepare("UPDATE seances SET config_grains_json = ? WHERE id = ?")
                    .bind(JSON.stringify(c), autre.id)
                    .run();
                }
              }
            }
          }
        } else if (body.action === "toggle_mode_direct") {
          const nouveauModeDirect = body.mode_arene_directe !== undefined
            ? Boolean(body.mode_arene_directe)
            : !Boolean(config.mode_arene_directe);
          config.mode_arene_directe = nouveauModeDirect;
          if (nouveauModeDirect) config.activer_minijeu = true;
        }

        await db
          .prepare("UPDATE seances SET config_grains_json = ? WHERE id = ?")
          .bind(JSON.stringify(config), seanceId)
          .run();

        return new Response(
          JSON.stringify({
            success: true,
            seance_id: seanceId,
            arene_active: config.activer_minijeu !== false,
            mode_direct: Boolean(config.mode_arene_directe)
          }),
          { headers: corsHeaders }
        );
      }

      const codeEleve = String(body.code_eleve || "").trim();
      const prenomEleve = String(body.prenom_eleve || "Élève").trim();
      const score = Math.max(0, Math.min(5000, parseInt(body.score, 10) || 0));

      if (!codeEleve) {
        return new Response(JSON.stringify({ error: "code_eleve requis" }), {
          status: 400,
          headers: corsHeaders
        });
      }

      const seance = await db
        .prepare("SELECT id, actif, config_grains_json FROM seances WHERE id = ?")
        .bind(seanceId)
        .first();

      if (!seance || Number(seance.actif) !== 1) {
        return new Response(JSON.stringify({ error: "La séance est clôturée." }), {
          status: 403,
          headers: corsHeaders
        });
      }

      let configGrains = {};
      if (seance.config_grains_json) {
        try { configGrains = JSON.parse(seance.config_grains_json); } catch (e) {}
      }

      if (configGrains.activer_minijeu === false) {
        return new Response(JSON.stringify({ error: "L'arène a été mise en pause par l'enseignant." }), {
          status: 403,
          headers: corsHeaders
        });
      }

      const existant = await db
        .prepare("SELECT id, meilleur_score, nb_sprints FROM arene_seance WHERE seance_id = ? AND code_eleve = ?")
        .bind(seanceId, codeEleve)
        .first();

      const estPremierSprint = !existant;
      const nouveauRecord = !existant || score > Number(existant.meilleur_score || 0);

      await db
        .prepare(`
          INSERT INTO arene_seance (seance_id, code_eleve, prenom_eleve, meilleur_score, nb_sprints, derniere_maj)
          VALUES (?, ?, ?, ?, 1, datetime('now'))
          ON CONFLICT(seance_id, code_eleve) DO UPDATE SET
            prenom_eleve = excluded.prenom_eleve,
            meilleur_score = MAX(arene_seance.meilleur_score, excluded.meilleur_score),
            nb_sprints = arene_seance.nb_sprints + 1,
            derniere_maj = datetime('now')
        `)
        .bind(seanceId, codeEleve, prenomEleve, score)
        .run();

      let bonusCredite = 0;
      if (estPremierSprint) {
        const resBonus = await db
          .prepare("UPDATE eleves SET solde_bonus = COALESCE(solde_bonus, 0) + 5 WHERE code_eleve = ?")
          .bind(codeEleve)
          .run();
        if (resBonus?.meta?.changes > 0) bonusCredite = 5;
      }

      const { results: classement } = await db
        .prepare(`
          SELECT code_eleve, prenom_eleve, meilleur_score, nb_sprints, derniere_maj
          FROM arene_seance
          WHERE seance_id = ?
          ORDER BY meilleur_score DESC, derniere_maj ASC
          LIMIT 30
        `)
        .bind(seanceId)
        .all();

      return new Response(
        JSON.stringify({
          success: true,
          nouveau_record: nouveauRecord,
          bonus_credite: bonusCredite,
          classement: classement || []
        }),
        { headers: corsHeaders }
      );
    }

    return new Response(JSON.stringify({ error: "Méthode non autorisée" }), {
      status: 405,
      headers: corsHeaders
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || "Erreur serveur arène" }), {
      status: 500,
      headers: corsHeaders
    });
  }
}