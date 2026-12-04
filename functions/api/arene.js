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
    // =========================================================================
    // GET /api/arene?seance_id=...
    // =========================================================================
    if (request.method === "GET") {
      const url = new URL(request.url);
      const seanceId = parseInt(url.searchParams.get("seance_id"), 10);

      if (!seanceId || isNaN(seanceId)) {
        return new Response(JSON.stringify({ error: "seance_id manquant ou invalide" }), {
          status: 400,
          headers: corsHeaders
        });
      }

      const seance = await db
        .prepare("SELECT id, actif, config_grains_json FROM seances WHERE id = ?")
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
        try {
          configGrains = JSON.parse(seance.config_grains_json);
        } catch (e) {
          configGrains = {};
        }
      }

      const areneActive = Number(seance.actif) === 1 && configGrains.activer_minijeu !== false;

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
          seance_id: seanceId,
          seance_ouverte: Number(seance.actif) === 1,
          arene_active: areneActive,
          classement: classement || []
        }),
        { headers: corsHeaders }
      );
    }

    // =========================================================================
    // POST /api/arene
    // =========================================================================
    if (request.method === "POST") {
      const body = await request.json();
      const seanceId = parseInt(body.seance_id, 10);

      if (!seanceId || isNaN(seanceId)) {
        return new Response(JSON.stringify({ error: "seance_id manquant ou invalide" }), {
          status: 400,
          headers: corsHeaders
        });
      }

      // --- Action Enseignant : Activer / Couper l'arène en direct ---
      if (body.action === "toggle_arene") {
        const seance = await db
          .prepare("SELECT id, config_grains_json FROM seances WHERE id = ?")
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
          try {
            config = JSON.parse(seance.config_grains_json);
          } catch (e) {
            config = {};
          }
        }

        const nouvelEtat = body.activer_minijeu !== undefined
          ? Boolean(body.activer_minijeu)
          : config.activer_minijeu === false;

        config.activer_minijeu = nouvelEtat;

        await db
          .prepare("UPDATE seances SET config_grains_json = ? WHERE id = ?")
          .bind(JSON.stringify(config), seanceId)
          .run();

        return new Response(
          JSON.stringify({
            success: true,
            seance_id: seanceId,
            arene_active: nouvelEtat
          }),
          { headers: corsHeaders }
        );
      }

      // --- Action Élève : Enregistrer le score d'un sprint terminé ---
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
        try {
          configGrains = JSON.parse(seance.config_grains_json);
        } catch (e) {
          configGrains = {};
        }
      }

      if (configGrains.activer_minijeu === false) {
        return new Response(JSON.stringify({ error: "L'arène a été mise en pause par l'enseignant." }), {
          status: 403,
          headers: corsHeaders
        });
      }

      // Vérifier si c'est le 1er sprint de l'élève sur cette séance (pour le bonus +5)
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

      // Crédit unique de +5 bonus dans la cagnotte élève lors du 1er sprint terminé
      let bonusCredite = 0;
      if (estPremierSprint) {
        const resBonus = await db
          .prepare("UPDATE eleves SET solde_bonus = COALESCE(solde_bonus, 0) + 5 WHERE code_eleve = ?")
          .bind(codeEleve)
          .run();
        if (resBonus?.meta?.changes > 0) {
          bonusCredite = 5;
        }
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