let schemaSeancesVerifie = false;

async function ensureSchemaSeancesGrains(db) {
  if (schemaSeancesVerifie) return;
  try {
    await db.prepare("ALTER TABLE seances ADD COLUMN config_grains_json TEXT DEFAULT NULL").run();
  } catch (e) {}
  schemaSeancesVerifie = true;
}

function construireConfigGrainsInitiale(dataJsonStr) {
  try {
    const parsed = JSON.parse(dataJsonStr || "[]");
    if (!parsed || Array.isArray(parsed) || Number(parsed.version) !== 2 || parsed.type !== "parcours_grains" || !Array.isArray(parsed.grains)) {
      return null;
    }
    const cfg = {};
    parsed.grains.forEach((g, idx) => {
      const gid = String(g.id || `grain_${idx + 1}`);
      cfg[gid] = {
        statut: ["ouvert", "pause", "cloture"].includes(g.statut_initial) ? g.statut_initial : (idx === 0 ? "ouvert" : "pause"),
        refaire_autorise: g.refaire_autorise !== false
      };
    });
    return JSON.stringify(cfg);
  } catch (e) {
    return null;
  }
}

export async function onRequestGet(context) {
  try {
    const { request, env } = context;
    const url = new URL(request.url);
    const prof_id = url.searchParams.get("prof_id");

    if (!prof_id) {
      return new Response(JSON.stringify([]), { headers: { "Content-Type": "application/json" } });
    }

    await ensureSchemaSeancesGrains(env.DB);

    const query = `
      SELECT s.*, c.nom AS classe_nom, c.jour_cours, c.horaire_cours, q.titre AS qcm_titre,
             CASE WHEN q.data_json LIKE '%"parcours_grains"%' THEN 1 ELSE 0 END AS est_parcours_grains,
             (SELECT COUNT(*) FROM resultats_qcm r WHERE r.seance_id = s.id) AS nb_copies,
             (SELECT COUNT(*) FROM resultats_qcm r WHERE r.seance_id = s.id AND COALESCE(r.exporte_pronote, 0) = 1) AS nb_copies_exportees
      FROM seances s
      INNER JOIN classes c ON s.classe_id = c.id
      INNER JOIN qcm_banque q ON s.qcm_id = q.id
      WHERE s.prof_id = ?
      ORDER BY s.date_seance DESC, s.date_creation DESC
    `;

    const { results } = await env.DB.prepare(query).bind(prof_id).all();
    return new Response(JSON.stringify(results), { headers: { "Content-Type": "application/json" } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const body = await request.json();
    const { action, seance_id, actif, prof_id, qcm_id, classe_id, code_session, date_seance, horaire_seance, config_grains } = body;

    await ensureSchemaSeancesGrains(env.DB);

    // 1. Basculer l'état Actif / Clôturé
    if (action === "toggle_actif" && seance_id !== undefined) {
      await env.DB.prepare(
        "UPDATE seances SET actif = ? WHERE id = ?"
      ).bind(actif ? 1 : 0, seance_id).run();
      return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } });
    }

    // 1b. Mise à jour du pilotage des grains en direct (ouvert / pause / cloture + refaire)
    if (action === "update_config_grains" && seance_id !== undefined && config_grains && typeof config_grains === "object") {
      await env.DB.prepare(
        "UPDATE seances SET config_grains_json = ? WHERE id = ?"
      ).bind(JSON.stringify(config_grains), seance_id).run();
      return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } });
    }

    // 2. Création d'une nouvelle séance
    if (!prof_id || !qcm_id || !classe_id || !code_session) {
      return new Response(JSON.stringify({ error: "Tous les champs sont requis" }), { status: 400 });
    }

    const cleanCode = code_session.trim().toUpperCase();

    const exist = await env.DB.prepare(
      "SELECT id FROM seances WHERE code_session = ? AND actif = 1"
    ).bind(cleanCode).first();

    if (exist) {
      return new Response(JSON.stringify({ error: "Ce code de séance est déjà actif." }), { status: 400 });
    }

    const qcmRow = await env.DB.prepare("SELECT fiche_id, data_json FROM qcm_banque WHERE id = ?").bind(qcm_id).first();
    const configGrainsInit = qcmRow ? construireConfigGrainsInitiale(qcmRow.data_json) : null;

    const res = await env.DB.prepare(`
      INSERT INTO seances (prof_id, qcm_id, classe_id, code_session, actif, date_seance, horaire_seance, config_grains_json)
      VALUES (?, ?, ?, ?, 1, ?, ?, ?)
    `).bind(prof_id, qcm_id, classe_id, cleanCode, date_seance || null, horaire_seance || null, configGrainsInit).run();

    // Déblocage automatique de la fiche synthèse liée au QCM pour cette classe
    try {
      if (qcmRow && qcmRow.fiche_id) {
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS fiches_classes (fiche_id INTEGER NOT NULL, classe_id INTEGER NOT NULL, PRIMARY KEY (fiche_id, classe_id))").run();
        await env.DB.prepare("INSERT OR IGNORE INTO fiches_classes (fiche_id, classe_id) VALUES (?, ?)").bind(qcmRow.fiche_id, classe_id).run();
        await env.DB.prepare("UPDATE fiches_synthese SET ciblage_classes = 1 WHERE id = ?").bind(qcmRow.fiche_id).run();
      }
    } catch (eAutoFiche) {}

    return new Response(JSON.stringify({ success: true, id: res.meta.last_row_id }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}

// 3. GESTIONNAIRE DE SUPPRESSION RÉELLE D'UNE SÉANCE
export async function onRequestDelete(context) {
  try {
    const { request, env } = context;
    const url = new URL(request.url);
    const seance_id = url.searchParams.get("seance_id");

    if (!seance_id) {
      return new Response(JSON.stringify({ error: "Identifiant de séance requis" }), { status: 400 });
    }

    await env.DB.prepare("DELETE FROM resultats_qcm WHERE seance_id = ?").bind(seance_id).run();
    await env.DB.prepare("DELETE FROM seances WHERE id = ?").bind(seance_id).run();

    return new Response(JSON.stringify({ success: true }), {
      headers: { "Content-Type": "application/json" }
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}