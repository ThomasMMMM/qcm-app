export async function onRequestGet(context) {
  const { request, env } = context;
  const db = env.DB;
  const url = new URL(request.url);
  const profId = url.searchParams.get("prof_id");
  const classeId = url.searchParams.get("classe_id");
  const matiereId = url.searchParams.get("matiere_id");
  const progressionId = url.searchParams.get("progression_id");
  const codeEleve = url.searchParams.get("code_eleve");

  const headers = { "Content-Type": "application/json; charset=utf-8" };

  try {
    // 1) VUE ELEVE : progression complete + statuts croises (copies / absences / suivi_direct / validations manuelles)
    if (codeEleve) {
      const eleve = await db.prepare(
        "SELECT id, classe_id, prenom, nom, code_eleve FROM eleves WHERE code_eleve = ?"
      ).bind(codeEleve.trim()).first();

      if (!eleve) {
        return new Response(JSON.stringify({ error: "Élève introuvable" }), { status: 404, headers });
      }

      // Matieres de la classe de l'eleve
      const matieresRes = await db.prepare(
        `SELECT m.id, m.nom
         FROM matieres m
         INNER JOIN classes_matieres cm ON cm.matiere_id = m.id
         WHERE cm.classe_id = ?
         ORDER BY m.nom ASC`
      ).bind(eleve.classe_id).all();
      const matieres = matieresRes.results || [];

      const activeMatiereId = matiereId
        ? Number(matiereId)
        : (matieres.length > 0 ? matieres[0].id : null);

      if (!activeMatiereId) {
        return new Response(JSON.stringify({ eleve, matieres, progression: null, themes: [], modules: [] }), { headers });
      }

      const prog = await db.prepare(
        `SELECT p.*, m.nom AS matiere_nom
         FROM progressions p
         LEFT JOIN matieres m ON m.id = p.matiere_id
         WHERE p.classe_id = ? AND p.matiere_id = ? AND p.est_modele = 0
         LIMIT 1`
      ).bind(eleve.classe_id, activeMatiereId).first();

      const themesRes = await db.prepare(
        "SELECT id, nom, couleur_hex, ordre FROM progression_themes WHERE matiere_id = ? ORDER BY ordre ASC, id ASC"
      ).bind(activeMatiereId).all();
      const themes = themesRes.results || [];

      if (!prog) {
        return new Response(JSON.stringify({ eleve, matieres, matiere_id: activeMatiereId, progression: null, themes, modules: [] }), { headers });
      }

      const modulesRes = await db.prepare(
        `SELECT pm.*, pt.nom AS theme_nom, pt.couleur_hex AS theme_couleur,
                fs.titre AS fiche_titre
         FROM progression_modules pm
         LEFT JOIN progression_themes pt ON pt.id = pm.theme_id
         LEFT JOIN fiches_synthese fs ON fs.id = pm.fiche_id
         WHERE pm.progression_id = ?
         ORDER BY pm.ordre ASC, pm.id ASC`
      ).bind(prog.id).all();
      const rawModules = modulesRes.results || [];

      // Parcours / QCM lies aux modules de cette progression
      const qcmsRes = await db.prepare(
        `SELECT id, titre, progression_module_id, fiche_id
         FROM qcm_banque
         WHERE progression_module_id IN (SELECT id FROM progression_modules WHERE progression_id = ?)`
      ).bind(prog.id).all();
      const qcmsByModule = {};
      for (const q of (qcmsRes.results || [])) {
        if (!qcmsByModule[q.progression_module_id]) qcmsByModule[q.progression_module_id] = [];
        qcmsByModule[q.progression_module_id].push(q);
      }

      // Copies de l'eleve (resultats_qcm croises via seances.qcm_id)
      const copiesRes = await db.prepare(
        `SELECT r.id AS copie_id, r.seance_id, r.note, r.total, r.note_eval_finale,
                r.exporte_pronote, r.date_soumission, s.qcm_id, s.actif AS seance_actif
         FROM resultats_qcm r
         INNER JOIN seances s ON s.id = r.seance_id
         WHERE s.classe_id = ? AND r.prenom = ? AND (r.nom = ? OR ? IS NULL)
         ORDER BY r.date_soumission DESC, r.id DESC`
      ).bind(eleve.classe_id, eleve.prenom, eleve.nom || null, eleve.nom || null).all();
      const copiesByQcm = {};
      for (const c of (copiesRes.results || [])) {
        if (!copiesByQcm[c.qcm_id]) copiesByQcm[c.qcm_id] = c;
      }

      // Absences declarees de l'eleve
      const absRes = await db.prepare(
        `SELECT a.seance_id, s.qcm_id, s.date_seance, s.horaire_seance
         FROM absences_seances a
         INNER JOIN seances s ON s.id = a.seance_id
         WHERE a.eleve_id = ?`
      ).bind(eleve.id).all();
      const absByQcm = {};
      for (const a of (absRes.results || [])) {
        if (!absByQcm[a.qcm_id]) absByQcm[a.qcm_id] = a;
      }

      // Suivi en direct (en cours)
      const suiviRes = await db.prepare(
        `SELECT sd.seance_id, sd.statut, sd.score_actuel, sd.score_total_possible, s.qcm_id, s.actif AS seance_actif
         FROM suivi_direct sd
         INNER JOIN seances s ON s.id = sd.seance_id
         WHERE sd.code_eleve = ?
         ORDER BY sd.derniere_activite DESC`
      ).bind(eleve.code_eleve).all();
      const suiviByQcm = {};
      for (const sv of (suiviRes.results || [])) {
        if (!suiviByQcm[sv.qcm_id]) suiviByQcm[sv.qcm_id] = sv;
      }

      // Validations manuelles (oral, TP, dispense)
      const valRes = await db.prepare(
        `SELECT module_id, statut, commentaire, date_validation
         FROM progression_validations_manuelles
         WHERE eleve_id = ?`
      ).bind(eleve.id).all();
      const valByModule = {};
      for (const v of (valRes.results || [])) {
        valByModule[v.module_id] = v;
      }

      const modules = rawModules.map((m) => {
        const qcms = qcmsByModule[m.id] || [];
        let copie = null;
        let absence = null;
        let suivi = null;
        let ficheId = m.fiche_id || null;

        for (const q of qcms) {
          if (!ficheId && q.fiche_id) ficheId = q.fiche_id;
          if (!copie && copiesByQcm[q.id]) copie = copiesByQcm[q.id];
          if (!absence && absByQcm[q.id]) absence = absByQcm[q.id];
          if (!suivi && suiviByQcm[q.id]) suivi = suiviByQcm[q.id];
        }

        const valMan = valByModule[m.id] || null;

        // Ordre de priorite : effectue > absent > en_cours > valide/adapte > a_faire
        let statut = "a_faire";
        if (copie) {
          statut = "effectue";
        } else if (absence) {
          statut = "absent";
        } else if (suivi && suivi.statut === "en_cours") {
          statut = "en_cours";
        } else if (valMan) {
          statut = valMan.statut;
        }

        return {
          ...m,
          fiche_id: ficheId,
          qcms_lies: qcms.map((q) => ({ id: q.id, titre: q.titre })),
          statut,
          copie: copie ? {
            copie_id: copie.copie_id,
            seance_id: copie.seance_id,
            note: copie.note,
            total: copie.total,
            note_eval_finale: copie.note_eval_finale,
            exporte_pronote: copie.exporte_pronote,
            date_soumission: copie.date_soumission,
            seance_actif: copie.seance_actif
          } : null,
          absence: absence ? {
            seance_id: absence.seance_id,
            date_seance: absence.date_seance,
            horaire_seance: absence.horaire_seance
          } : null,
          validation_manuelle: valMan
        };
      });

      return new Response(JSON.stringify({
        eleve,
        matieres,
        matiere_id: activeMatiereId,
        progression: prog,
        themes,
        modules
      }), { headers });
    }

    // 2) DETAIL D'UNE PROGRESSION (cote prof)
    if (progressionId) {
      const prog = await db.prepare(
        `SELECT p.*, m.nom AS matiere_nom, c.nom AS classe_nom
         FROM progressions p
         LEFT JOIN matieres m ON m.id = p.matiere_id
         LEFT JOIN classes c ON c.id = p.classe_id
         WHERE p.id = ?`
      ).bind(Number(progressionId)).first();

      if (!prog) {
        return new Response(JSON.stringify({ error: "Progression introuvable" }), { status: 404, headers });
      }

      const themesRes = await db.prepare(
        "SELECT * FROM progression_themes WHERE matiere_id = ? ORDER BY ordre ASC, id ASC"
      ).bind(prog.matiere_id).all();

      const modulesRes = await db.prepare(
        `SELECT pm.*, pt.nom AS theme_nom, pt.couleur_hex AS theme_couleur,
                fs.titre AS fiche_titre
         FROM progression_modules pm
         LEFT JOIN progression_themes pt ON pt.id = pm.theme_id
         LEFT JOIN fiches_synthese fs ON fs.id = pm.fiche_id
         WHERE pm.progression_id = ?
         ORDER BY pm.ordre ASC, pm.id ASC`
      ).bind(prog.id).all();

      const qcmsRes = await db.prepare(
        `SELECT id, titre, progression_module_id
         FROM qcm_banque
         WHERE progression_module_id IN (SELECT id FROM progression_modules WHERE progression_id = ?)`
      ).bind(prog.id).all();
      const qcmsByModule = {};
      for (const q of (qcmsRes.results || [])) {
        if (!qcmsByModule[q.progression_module_id]) qcmsByModule[q.progression_module_id] = [];
        qcmsByModule[q.progression_module_id].push(q);
      }

      const modules = (modulesRes.results || []).map((m) => ({
        ...m,
        qcms_lies: qcmsByModule[m.id] || []
      }));

      return new Response(JSON.stringify({
        progression: prog,
        themes: themesRes.results || [],
        modules
      }), { headers });
    }

    // 3) LISTE DES PROGRESSIONS & MODELES (cote prof)
    let where = "WHERE 1=1";
    const binds = [];
    if (profId) { where += " AND (p.prof_id = ? OR p.prof_id IS NULL)"; binds.push(Number(profId)); }
    if (classeId) { where += " AND p.classe_id = ?"; binds.push(Number(classeId)); }
    if (matiereId) { where += " AND p.matiere_id = ?"; binds.push(Number(matiereId)); }

    const listRes = await db.prepare(
      `SELECT p.*, m.nom AS matiere_nom, c.nom AS classe_nom,
              (SELECT COUNT(*) FROM progression_modules pm WHERE pm.progression_id = p.id) AS nb_modules
       FROM progressions p
       LEFT JOIN matieres m ON m.id = p.matiere_id
       LEFT JOIN classes c ON c.id = p.classe_id
       ${where}
       ORDER BY p.est_modele DESC, m.nom ASC, c.nom ASC, p.id DESC`
    ).bind(...binds).all();

    let themes = [];
    if (matiereId) {
      const tRes = await db.prepare(
        "SELECT * FROM progression_themes WHERE matiere_id = ? ORDER BY ordre ASC, id ASC"
      ).bind(Number(matiereId)).all();
      themes = tRes.results || [];
    } else if (profId) {
      const tRes = await db.prepare(
        "SELECT * FROM progression_themes WHERE prof_id = ? OR prof_id IS NULL ORDER BY matiere_id ASC, ordre ASC, id ASC"
      ).bind(Number(profId)).all();
      themes = tRes.results || [];
    }

    return new Response(JSON.stringify({
      progressions: listRes.results || [],
      themes
    }), { headers });

  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const db = env.DB;
  const headers = { "Content-Type": "application/json; charset=utf-8" };

  try {
    const body = await request.json();
    const action = body.action || "";

    // --- THEMES ---
    if (action === "init_themes_pse") {
      const { prof_id, matiere_id } = body;
      if (!matiere_id) return new Response(JSON.stringify({ error: "matiere_id requis" }), { status: 400, headers });
      const defaults = [
        { nom: "Santé", couleur_hex: "#16a34a", ordre: 1 },
        { nom: "Environnement", couleur_hex: "#0284c7", ordre: 2 },
        { nom: "Risques professionnels", couleur_hex: "#ea580c", ordre: 3 }
      ];
      for (const t of defaults) {
        await db.prepare(
          "INSERT INTO progression_themes (prof_id, matiere_id, nom, couleur_hex, ordre) VALUES (?, ?, ?, ?, ?)"
        ).bind(prof_id || null, Number(matiere_id), t.nom, t.couleur_hex, t.ordre).run();
      }
      const res = await db.prepare("SELECT * FROM progression_themes WHERE matiere_id = ? ORDER BY ordre ASC").bind(Number(matiere_id)).all();
      return new Response(JSON.stringify({ ok: true, themes: res.results || [] }), { headers });
    }

    if (action === "create_theme") {
      const { prof_id, matiere_id, nom, couleur_hex, ordre } = body;
      if (!matiere_id || !nom) return new Response(JSON.stringify({ error: "matiere_id et nom requis" }), { status: 400, headers });
      const r = await db.prepare(
        "INSERT INTO progression_themes (prof_id, matiere_id, nom, couleur_hex, ordre) VALUES (?, ?, ?, ?, ?)"
      ).bind(prof_id || null, Number(matiere_id), nom.trim(), couleur_hex || "#3b82f6", Number(ordre || 0)).run();
      return new Response(JSON.stringify({ ok: true, id: r.meta.last_row_id }), { headers });
    }

    if (action === "update_theme") {
      const { id, nom, couleur_hex, ordre } = body;
      await db.prepare(
        "UPDATE progression_themes SET nom = ?, couleur_hex = ?, ordre = ? WHERE id = ?"
      ).bind(nom.trim(), couleur_hex || "#3b82f6", Number(ordre || 0), Number(id)).run();
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    if (action === "delete_theme") {
      await db.prepare("DELETE FROM progression_themes WHERE id = ?").bind(Number(body.id)).run();
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    // --- PROGRESSIONS & MODELES ---
    if (action === "create_progression") {
      const { prof_id, matiere_id, classe_id, est_modele, titre_formation, titre_annuel, annee_active } = body;
      if (!matiere_id || !titre_formation) {
        return new Response(JSON.stringify({ error: "matiere_id et titre_formation requis" }), { status: 400, headers });
      }
      const isModele = est_modele ? 1 : 0;
      const cid = isModele ? null : (classe_id ? Number(classe_id) : null);
      const r = await db.prepare(
        `INSERT INTO progressions (prof_id, matiere_id, classe_id, est_modele, titre_formation, titre_annuel, annee_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        prof_id || null,
        Number(matiere_id),
        cid,
        isModele,
        titre_formation.trim(),
        (titre_annuel || titre_formation).trim(),
        annee_active || "2de"
      ).run();
      return new Response(JSON.stringify({ ok: true, id: r.meta.last_row_id }), { headers });
    }

    if (action === "update_progression") {
      const { id, titre_formation, titre_annuel, annee_active } = body;
      await db.prepare(
        "UPDATE progressions SET titre_formation = ?, titre_annuel = ?, annee_active = ? WHERE id = ?"
      ).bind(titre_formation.trim(), titre_annuel.trim(), annee_active || "2de", Number(id)).run();
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    if (action === "delete_progression") {
      await db.prepare("DELETE FROM progressions WHERE id = ?").bind(Number(body.id)).run();
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    if (action === "duplicate_to_class") {
      const { source_id, target_classe_id, replace, annee_active } = body;
      if (!source_id || !target_classe_id) {
        return new Response(JSON.stringify({ error: "source_id et target_classe_id requis" }), { status: 400, headers });
      }
      const src = await db.prepare("SELECT * FROM progressions WHERE id = ?").bind(Number(source_id)).first();
      if (!src) return new Response(JSON.stringify({ error: "Source introuvable" }), { status: 404, headers });

      const existing = await db.prepare(
        "SELECT id FROM progressions WHERE classe_id = ? AND matiere_id = ? AND est_modele = 0"
      ).bind(Number(target_classe_id), src.matiere_id).first();

      if (existing && !replace) {
        return new Response(JSON.stringify({
          ok: false,
          conflict: true,
          existing_id: existing.id,
          error: "Cette classe possède déjà une progression pour cette matière."
        }), { status: 409, headers });
      }

      if (existing && replace) {
        await db.prepare("DELETE FROM progressions WHERE id = ?").bind(existing.id).run();
      }

      const ins = await db.prepare(
        `INSERT INTO progressions (prof_id, matiere_id, classe_id, est_modele, titre_formation, titre_annuel, annee_active)
         VALUES (?, ?, ?, 0, ?, ?, ?)`
      ).bind(
        src.prof_id,
        src.matiere_id,
        Number(target_classe_id),
        src.titre_formation,
        src.titre_annuel,
        annee_active || src.annee_active || "2de"
      ).run();
      const newProgId = ins.meta.last_row_id;

      const mods = await db.prepare(
        "SELECT * FROM progression_modules WHERE progression_id = ? ORDER BY ordre ASC, id ASC"
      ).bind(src.id).all();
      for (const m of (mods.results || [])) {
        await db.prepare(
          `INSERT INTO progression_modules (progression_id, theme_id, fiche_id, titre, niveau_annee, ordre)
           VALUES (?, ?, ?, ?, ?, ?)`
        ).bind(newProgId, m.theme_id, m.fiche_id, m.titre, m.niveau_annee, m.ordre).run();
      }

      return new Response(JSON.stringify({ ok: true, id: newProgId, nb_modules: (mods.results || []).length }), { headers });
    }

    // --- MODULES ---
    if (action === "create_module") {
      const { progression_id, theme_id, fiche_id, titre, niveau_annee, ordre } = body;
      if (!progression_id || !titre) {
        return new Response(JSON.stringify({ error: "progression_id et titre requis" }), { status: 400, headers });
      }
      let ord = ordre;
      if (ord === undefined || ord === null) {
        const mx = await db.prepare("SELECT COALESCE(MAX(ordre), 0) AS m FROM progression_modules WHERE progression_id = ?").bind(Number(progression_id)).first();
        ord = (mx ? mx.m : 0) + 1;
      }
      const r = await db.prepare(
        `INSERT INTO progression_modules (progression_id, theme_id, fiche_id, titre, niveau_annee, ordre)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(
        Number(progression_id),
        theme_id ? Number(theme_id) : null,
        fiche_id ? Number(fiche_id) : null,
        titre.trim(),
        niveau_annee || "2de",
        Number(ord)
      ).run();
      return new Response(JSON.stringify({ ok: true, id: r.meta.last_row_id }), { headers });
    }

    if (action === "update_module") {
      const { id, theme_id, fiche_id, titre, niveau_annee, ordre } = body;
      await db.prepare(
        `UPDATE progression_modules
         SET theme_id = ?, fiche_id = ?, titre = ?, niveau_annee = ?, ordre = ?
         WHERE id = ?`
      ).bind(
        theme_id ? Number(theme_id) : null,
        fiche_id ? Number(fiche_id) : null,
        titre.trim(),
        niveau_annee || "2de",
        Number(ordre || 0),
        Number(id)
      ).run();
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    if (action === "delete_module") {
      const mid = Number(body.id);
      await db.prepare("UPDATE qcm_banque SET progression_module_id = NULL WHERE progression_module_id = ?").bind(mid).run();
      await db.prepare("DELETE FROM progression_modules WHERE id = ?").bind(mid).run();
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    if (action === "reorder_modules") {
      const orderedIds = Array.isArray(body.ordered_ids) ? body.ordered_ids : [];
      for (let i = 0; i < orderedIds.length; i++) {
        await db.prepare("UPDATE progression_modules SET ordre = ? WHERE id = ?").bind(i + 1, Number(orderedIds[i])).run();
      }
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    // --- LIAISON QCM / PARCOURS <-> MODULE ---
    if (action === "link_qcm_module") {
      const { qcm_id, progression_module_id } = body;
      await db.prepare("UPDATE qcm_banque SET progression_module_id = ? WHERE id = ?").bind(
        progression_module_id ? Number(progression_module_id) : null,
        Number(qcm_id)
      ).run();
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    // --- VALIDATION MANUELLE ELEVE ---
    if (action === "set_validation_manuelle") {
      const { module_id, eleve_id, statut, commentaire } = body;
      if (!statut) {
        await db.prepare("DELETE FROM progression_validations_manuelles WHERE module_id = ? AND eleve_id = ?").bind(Number(module_id), Number(eleve_id)).run();
      } else {
        await db.prepare(
          `INSERT INTO progression_validations_manuelles (module_id, eleve_id, statut, commentaire)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(module_id, eleve_id) DO UPDATE SET statut = excluded.statut, commentaire = excluded.commentaire, date_validation = CURRENT_TIMESTAMP`
        ).bind(Number(module_id), Number(eleve_id), statut, commentaire || null).run();
      }
      return new Response(JSON.stringify({ ok: true }), { headers });
    }

    return new Response(JSON.stringify({ error: "Action inconnue : " + action }), { status: 400, headers });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers });
  }
}