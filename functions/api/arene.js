async function ensureTableLive(db) {
  try {
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS arene_live_etat (
        seance_id INTEGER NOT NULL,
        code_eleve TEXT NOT NULL,
        prenom_eleve TEXT NOT NULL,
        score_brut INTEGER DEFAULT 0,
        bonus_combo INTEGER DEFAULT 0,
        malus_combo INTEGER DEFAULT 0,
        en_sprint INTEGER DEFAULT 1,
        bouclier_jusqua INTEGER DEFAULT 0,
        dernier_combo_id INTEGER DEFAULT 0,
        dernier_attaquant TEXT DEFAULT '',
        dernier_vol_pts INTEGER DEFAULT 5,
        dernier_combo_ts INTEGER DEFAULT 0,
        derniere_activite INTEGER DEFAULT 0,
        PRIMARY KEY (seance_id, code_eleve)
      )
    `).run();
  } catch (e) {}
  try { await db.prepare("ALTER TABLE arene_live_etat ADD COLUMN bonus_combo INTEGER DEFAULT 0").run(); } catch (e) {}
  try { await db.prepare("ALTER TABLE arene_live_etat ADD COLUMN dernier_vol_pts INTEGER DEFAULT 5").run(); } catch (e) {}
}

function calculerScoreLive(row) {
  return Math.max(
    0,
    Number(row?.score_brut || 0) + Number(row?.bonus_combo || 0) - Number(row?.malus_combo || 0)
  );
}

async function listerJoueursActifs(db, seanceId, nowMs) {
  const seuilPresence = nowMs - 180000;
  const seuilSprint = nowMs - 60000;
  const { results } = await db.prepare(`
    SELECT e.code_eleve, e.prenom_eleve, e.score_brut, e.bonus_combo, e.malus_combo,
           e.bouclier_jusqua, e.en_sprint, e.derniere_activite,
           COALESCE(a.meilleur_score, 0) AS record_seance
    FROM arene_live_etat e
    LEFT JOIN arene_seance a
      ON a.seance_id = e.seance_id
     AND UPPER(TRIM(a.code_eleve)) = UPPER(TRIM(e.code_eleve))
    WHERE e.seance_id = ? AND e.derniere_activite >= ?
    ORDER BY (COALESCE(e.score_brut, 0) + COALESCE(e.bonus_combo, 0) - COALESCE(e.malus_combo, 0)) DESC,
             COALESCE(a.meilleur_score, 0) DESC,
             e.prenom_eleve ASC
  `).bind(seanceId, seuilPresence).all();

  return (results || []).map((r) => {
    const scoreLive = calculerScoreLive(r);
    const recordSeance = Math.max(0, Number(r.record_seance || 0));
    const enSprintActif = Number(r.en_sprint) === 1 && Number(r.derniere_activite || 0) >= seuilSprint;
    const scoreAffiche = (enSprintActif && scoreLive > 0) ? scoreLive : recordSeance;
    const typeScore = (enSprintActif && scoreLive > 0) ? "live" : (recordSeance > 0 ? "record" : "zero");

    return {
      code_eleve: String(r.code_eleve || "").trim().toUpperCase(),
      prenom_eleve: r.prenom_eleve,
      score: scoreAffiche,
      type_score: typeScore,
      en_sprint: enSprintActif,
      bouclier_restant: Math.max(0, Math.ceil((Number(r.bouclier_jusqua || 0) - nowMs) / 1000))
    };
  });
}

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
      const codeEleveParam = (url.searchParams.get("code_eleve") || "").trim().toUpperCase();
      const seanceId = parseInt(url.searchParams.get("seance_id"), 10);
      const includeData = url.searchParams.get("include_data") === "1";

      if (codeEleveParam && (!seanceId || isNaN(seanceId))) {
        const eleve = await db
          .prepare("SELECT id, classe_id, prenom, code_eleve, est_pap FROM eleves WHERE UPPER(TRIM(code_eleve)) = ?")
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

      const codeEleve = String(body.code_eleve || "").trim().toUpperCase();
      const prenomEleve = String(body.prenom_eleve || "Élève").trim();

      if (!codeEleve) {
        return new Response(JSON.stringify({ error: "code_eleve requis" }), {
          status: 400,
          headers: corsHeaders
        });
      }

      await ensureTableLive(db);
      const nowMs = Date.now();

      if (body.action === "ping_arene") {
        await db.prepare(`
          INSERT INTO arene_live_etat (
            seance_id, code_eleve, prenom_eleve, score_brut, bonus_combo, malus_combo, en_sprint, derniere_activite
          )
          VALUES (?, ?, ?, 0, 0, 0, 0, ?)
          ON CONFLICT(seance_id, code_eleve) DO UPDATE SET
            prenom_eleve = excluded.prenom_eleve,
            en_sprint = 0,
            derniere_activite = excluded.derniere_activite
        `).bind(seanceId, codeEleve, prenomEleve, nowMs).run();

        const joueursActifs = await listerJoueursActifs(db, seanceId, nowMs);
        return new Response(JSON.stringify({ success: true, joueurs_actifs: joueursActifs }), { headers: corsHeaders });
      }

      if (body.action === "sync_live") {
        const scoreBrut = Math.max(0, Math.min(5000, parseInt(body.score_brut, 10) || 0));
        const resetDebut = Boolean(body.reset_debut);

        if (resetDebut) {
          await db.prepare(`
            INSERT INTO arene_live_etat (
              seance_id, code_eleve, prenom_eleve, score_brut, bonus_combo, malus_combo, en_sprint,
              bouclier_jusqua, dernier_combo_id, dernier_attaquant, dernier_vol_pts, dernier_combo_ts, derniere_activite
            )
            VALUES (?, ?, ?, 0, 0, 0, 1, 0, 0, '', 5, 0, ?)
            ON CONFLICT(seance_id, code_eleve) DO UPDATE SET
              prenom_eleve = excluded.prenom_eleve,
              score_brut = 0,
              bonus_combo = 0,
              malus_combo = 0,
              en_sprint = 1,
              bouclier_jusqua = 0,
              derniere_activite = excluded.derniere_activite
          `).bind(seanceId, codeEleve, prenomEleve, nowMs).run();
        } else {
          await db.prepare(`
            INSERT INTO arene_live_etat (
              seance_id, code_eleve, prenom_eleve, score_brut, bonus_combo, malus_combo, en_sprint, derniere_activite
            )
            VALUES (?, ?, ?, ?, 0, 0, 1, ?)
            ON CONFLICT(seance_id, code_eleve) DO UPDATE SET
              prenom_eleve = excluded.prenom_eleve,
              score_brut = excluded.score_brut,
              en_sprint = 1,
              derniere_activite = excluded.derniere_activite
          `).bind(seanceId, codeEleve, prenomEleve, scoreBrut, nowMs).run();
        }

        const monEtat = await db.prepare(`
          SELECT bonus_combo, malus_combo, bouclier_jusqua, dernier_combo_id, dernier_attaquant, COALESCE(dernier_vol_pts, 5) AS dernier_vol_pts
          FROM arene_live_etat
          WHERE seance_id = ? AND code_eleve = ?
        `).bind(seanceId, codeEleve).first();

        const joueursActifs = await listerJoueursActifs(db, seanceId, nowMs);
        const bouclierRestant = monEtat
          ? Math.max(0, Math.ceil((Number(monEtat.bouclier_jusqua || 0) - nowMs) / 1000))
          : 0;

        return new Response(
          JSON.stringify({
            success: true,
            bonus_combo: Number(monEtat?.bonus_combo || 0),
            malus_combo: Number(monEtat?.malus_combo || 0),
            bouclier_restant: bouclierRestant,
            dernier_combo_id: Number(monEtat?.dernier_combo_id || 0),
            dernier_attaquant: monEtat?.dernier_attaquant || "",
            dernier_vol_pts: Number(monEtat?.dernier_vol_pts || 5),
            joueurs_actifs: joueursActifs
          }),
          { headers: corsHeaders }
        );
      }

      if (body.action === "quitter_sprint") {
        await db.prepare(`
          UPDATE arene_live_etat
          SET en_sprint = 0, score_brut = 0, bonus_combo = 0, malus_combo = 0
          WHERE seance_id = ? AND code_eleve = ?
        `).bind(seanceId, codeEleve).run();

        return new Response(JSON.stringify({ success: true }), { headers: corsHeaders });
      }

      // Vol de points Combooo ! (jusqu'à 5 pts pris à la cible, crédités à l'attaquant, bouclier 20 s)
      if (body.action === "lancer_combo") {
        const cibleCode = String(body.cible_code || "").trim().toUpperCase();
        if (!cibleCode || cibleCode === codeEleve) {
          return new Response(JSON.stringify({ success: false, reason: "cible_invalide" }), { headers: corsHeaders });
        }

        const cible = await db.prepare(`
          SELECT e.code_eleve, e.prenom_eleve, e.score_brut, e.bonus_combo, e.malus_combo,
                 e.en_sprint, e.bouclier_jusqua, e.derniere_activite,
                 COALESCE(a.meilleur_score, 0) AS record_seance
          FROM arene_live_etat e
          LEFT JOIN arene_seance a
            ON a.seance_id = e.seance_id
           AND UPPER(TRIM(a.code_eleve)) = UPPER(TRIM(e.code_eleve))
          WHERE e.seance_id = ? AND e.code_eleve = ?
        `).bind(seanceId, cibleCode).first();

        if (!cible || Number(cible.derniere_activite || 0) < nowMs - 180000) {
          const joueursActifs = await listerJoueursActifs(db, seanceId, nowMs);
          return new Response(JSON.stringify({ success: false, reason: "hors_piste", joueurs_actifs: joueursActifs }), { headers: corsHeaders });
        }

        const bouclierJusqua = Number(cible.bouclier_jusqua || 0);
        if (bouclierJusqua > nowMs) {
          const joueursActifs = await listerJoueursActifs(db, seanceId, nowMs);
          return new Response(
            JSON.stringify({
              success: false,
              reason: "bouclier",
              bouclier_restant: Math.ceil((bouclierJusqua - nowMs) / 1000),
              joueurs_actifs: joueursActifs
            }),
            { headers: corsHeaders }
          );
        }

        const scoreLiveCible = calculerScoreLive(cible);
        const recordCible = Math.max(0, Number(cible.record_seance || 0));
        const enSprintActif = Number(cible.en_sprint) === 1 && Number(cible.derniere_activite || 0) >= nowMs - 60000;

        const scoreDisponible = (enSprintActif && scoreLiveCible > 0) ? scoreLiveCible : recordCible;
        if (scoreDisponible <= 0) {
          const joueursActifs = await listerJoueursActifs(db, seanceId, nowMs);
          return new Response(JSON.stringify({ success: false, reason: "score_zero", joueurs_actifs: joueursActifs }), { headers: corsHeaders });
        }

        const pointsPris = Math.min(5, scoreDisponible);
        const nouveauBouclier = nowMs + 20000;

        if (enSprintActif && scoreLiveCible > 0) {
          await db.prepare(`
            UPDATE arene_live_etat
            SET malus_combo = COALESCE(malus_combo, 0) + ?,
                bouclier_jusqua = ?,
                dernier_combo_id = COALESCE(dernier_combo_id, 0) + 1,
                dernier_attaquant = ?,
                dernier_vol_pts = ?,
                dernier_combo_ts = ?
            WHERE seance_id = ? AND code_eleve = ?
          `).bind(pointsPris, nouveauBouclier, prenomEleve, pointsPris, nowMs, seanceId, cibleCode).run();
        } else {
          await db.prepare(`
            UPDATE arene_seance
            SET meilleur_score = MAX(0, COALESCE(meilleur_score, 0) - ?)
            WHERE seance_id = ? AND UPPER(TRIM(code_eleve)) = ?
          `).bind(pointsPris, seanceId, cibleCode).run();

          await db.prepare(`
            UPDATE arene_live_etat
            SET bouclier_jusqua = ?,
                dernier_combo_id = COALESCE(dernier_combo_id, 0) + 1,
                dernier_attaquant = ?,
                dernier_vol_pts = ?,
                dernier_combo_ts = ?
            WHERE seance_id = ? AND code_eleve = ?
          `).bind(nouveauBouclier, prenomEleve, pointsPris, nowMs, seanceId, cibleCode).run();
        }

        await db.prepare(`
          UPDATE arene_live_etat
          SET bonus_combo = COALESCE(bonus_combo, 0) + ?,
              derniere_activite = ?
          WHERE seance_id = ? AND code_eleve = ?
        `).bind(pointsPris, nowMs, seanceId, codeEleve).run();

        const monEtatMaj = await db.prepare(
          "SELECT bonus_combo, malus_combo FROM arene_live_etat WHERE seance_id = ? AND code_eleve = ?"
        ).bind(seanceId, codeEleve).first();

        const joueursActifs = await listerJoueursActifs(db, seanceId, nowMs);
        return new Response(
          JSON.stringify({
            success: true,
            cible_prenom: cible.prenom_eleve,
            points_pris: pointsPris,
            bonus_combo: Number(monEtatMaj?.bonus_combo || 0),
            malus_combo: Number(monEtatMaj?.malus_combo || 0),
            joueurs_actifs: joueursActifs
          }),
          { headers: corsHeaders }
        );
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

      let bonusFinal = 0;
      let malusFinal = 0;
      try {
        const etatFin = await db.prepare(
          "SELECT bonus_combo, malus_combo FROM arene_live_etat WHERE seance_id = ? AND code_eleve = ?"
        ).bind(seanceId, codeEleve).first();
        bonusFinal = Number(etatFin?.bonus_combo || 0);
        malusFinal = Number(etatFin?.malus_combo || 0);
        await db.prepare(
          "UPDATE arene_live_etat SET en_sprint = 0, score_brut = 0, bonus_combo = 0, malus_combo = 0, derniere_activite = ? WHERE seance_id = ? AND code_eleve = ?"
        ).bind(nowMs, seanceId, codeEleve).run();
      } catch (e) {}

      const scoreBrutRecu = body.score_brut !== undefined
        ? Math.max(0, Math.min(5000, parseInt(body.score_brut, 10) || 0))
        : Math.max(0, Math.min(5000, parseInt(body.score, 10) || 0));
      const score = Math.max(0, scoreBrutRecu + bonusFinal - malusFinal);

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
          .prepare("UPDATE eleves SET solde_bonus = COALESCE(solde_bonus, 0) + 5 WHERE UPPER(TRIM(code_eleve)) = ?")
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
          score_final: score,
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