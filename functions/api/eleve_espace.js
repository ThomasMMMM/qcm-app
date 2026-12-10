const COMPETENCES_PSE_DEFAUT = [
  { code: "C1", libelle: "Traiter l'information" },
  { code: "C2", libelle: "Appliquer une démarche d'analyse" },
  { code: "C3", libelle: "Expliquer un phénomène / enjeu en lien avec la prévention" },
  { code: "C4", libelle: "Proposer une solution pour résoudre un problème" },
  { code: "C5", libelle: "Argumenter un choix" }
];

function calculerNiveauBadge(nbReussis, moyenne) {
  if (nbReussis >= 4 && moyenne >= 16) return 4; // Diamant
  if (nbReussis >= 3 && moyenne >= 14) return 3; // Or
  if (nbReussis >= 2) return 2;                  // Argent
  if (nbReussis >= 1) return 1;                  // Bronze
  return 0;
}

function getProchainObjectifTexte(niveau, nbReussis, moyenne) {
  if (niveau === 0) return "Réussir 1 QCM (≥ 10/20) pour valider le Niveau 1 (Maîtrise insuffisante)";
  if (niveau === 1) return `Encore ${2 - nbReussis} QCM réussi (≥ 10/20) pour atteindre le Niveau 2 (Maîtrise fragile)`;
  if (niveau === 2) {
    if (nbReussis < 3) return `Encore ${3 - nbReussis} QCM réussi (moy. ≥ 14/20) pour le Niveau 3 (Très bonne maîtrise)`;
    return `Atteindre 14/20 de moyenne (actuellement ${moyenne.toFixed(1)}/20) pour le Niveau 3 (Très bonne maîtrise)`;
  }
  if (niveau === 3) {
    if (nbReussis < 4) return `Encore ${4 - nbReussis} QCM réussi (moy. ≥ 16/20) pour le Niveau 4 (Excellente maîtrise)`;
    return `Atteindre 16/20 de moyenne (actuellement ${moyenne.toFixed(1)}/20) pour le Niveau 4 (Excellente maîtrise)`;
  }
  return "Niveau maximal atteint — Excellente maîtrise !";
}

export async function onRequestPost(context) {
  try {
    const { request, env } = context;
    const body = await request.json();
    
    // Migration colonnes bonus si absentes
    try { await env.DB.prepare("ALTER TABLE eleves ADD COLUMN solde_bonus INTEGER DEFAULT 0").run(); } catch (e) {}
    try { await env.DB.prepare("ALTER TABLE eleves ADD COLUMN est_pap INTEGER DEFAULT 0").run(); } catch (ePap) {}
    try { await env.DB.prepare("ALTER TABLE resultats_qcm ADD COLUMN bonus_points_utilises INTEGER DEFAULT 0").run(); } catch (e) {}
    try { await env.DB.prepare("ALTER TABLE resultats_qcm ADD COLUMN bonus_notif_prof INTEGER DEFAULT 0").run(); } catch (e) {}

    // Action dédiée : dépenser 50 bonus pour gagner +1 point sur une copie
    if (body.action === "utiliser_bonus") {
      const cleanCodeB = String(body.code_eleve || "").trim().toUpperCase();
      const resultatId = parseInt(body.resultat_id, 10);
      if (!cleanCodeB || isNaN(resultatId)) {
        return new Response(JSON.stringify({ error: "Paramètres invalides" }), { status: 400 });
      }
      const elRow = await env.DB.prepare(
        "SELECT id, COALESCE(solde_bonus, 0) AS solde_bonus FROM eleves WHERE UPPER(TRIM(code_eleve)) = ? LIMIT 1"
      ).bind(cleanCodeB).first();
      if (!elRow || Number(elRow.solde_bonus) < 50) {
        return new Response(JSON.stringify({ error: "Il faut au moins 50 bonus pour gagner +1 point." }), { status: 400 });
      }

      const copieRow = await env.DB.prepare(
        "SELECT id, note, total, COALESCE(exporte_pronote, 0) AS exporte_pronote, COALESCE(bonus_points_utilises, 0) AS bonus_points_utilises FROM resultats_qcm WHERE id = ? AND UPPER(prenom) LIKE ?"
      ).bind(resultatId, `%${cleanCodeB}%`).first();

      if (!copieRow) {
        return new Response(JSON.stringify({ error: "Copie introuvable." }), { status: 404 });
      }
      if (Number(copieRow.exporte_pronote) === 1) {
        return new Response(JSON.stringify({ error: "Cette note a déjà été exportée vers Pronote." }), { status: 400 });
      }
      if (Number(copieRow.bonus_points_utilises) >= 1) {
        return new Response(JSON.stringify({ error: "Vous avez déjà utilisé un bonus (+1 pt) sur cette copie." }), { status: 400 });
      }
      const maxNote = Number(copieRow.total || 20);
      if (Number(copieRow.note) >= maxNote) {
        return new Response(JSON.stringify({ error: "Votre note est déjà au maximum (" + maxNote + "/" + maxNote + ")." }), { status: 400 });
      }

      const nouvelleNote = Math.min(maxNote, Math.round((Number(copieRow.note) + 1) * 100) / 100);
      const nouveauSolde = Number(elRow.solde_bonus) - 50;

      await env.DB.prepare("UPDATE eleves SET solde_bonus = ? WHERE id = ?").bind(nouveauSolde, elRow.id).run();
      await env.DB.prepare(
        "UPDATE resultats_qcm SET note = ?, note_proportionnelle = CASE WHEN note_proportionnelle IS NOT NULL THEN MIN(?, note_proportionnelle + 1) ELSE NULL END, bonus_points_utilises = 1, bonus_notif_prof = 1 WHERE id = ?"
      ).bind(nouvelleNote, maxNote, copieRow.id).run();

      return new Response(JSON.stringify({
        success: true,
        nouvelle_note: nouvelleNote,
        solde_bonus: nouveauSolde
      }), { headers: { "Content-Type": "application/json" } });
    }

    const { prenom, date_naissance, code_eleve } = body;

    if (!prenom || !code_eleve) {
      return new Response(JSON.stringify({ error: "Prénom et code individuel requis" }), { status: 400 });
    }

    const cleanPrenom = prenom.trim().toLowerCase();
    const cleanCode = code_eleve.trim().toUpperCase();
    const cleanDate = (date_naissance || "").trim();

    const queryEleve = `
      SELECT e.id, e.prenom, e.date_naissance, e.code_eleve, e.classe_id, COALESCE(e.est_pap, 0) AS est_pap, COALESCE(e.solde_bonus, 0) AS solde_bonus,
             c.nom AS classe_nom
      FROM eleves e
      LEFT JOIN classes c ON e.classe_id = c.id
      WHERE UPPER(TRIM(e.code_eleve)) = ?
      LIMIT 1
    `;
    const eleve = await env.DB.prepare(queryEleve).bind(cleanCode).first();
    if (eleve && !eleve.classe_nom) eleve.classe_nom = "Classe";

    if (!eleve) {
      return new Response(JSON.stringify({ error: "Identifiants incorrects. Vérifiez votre prénom et votre code." }), { status: 404 });
    }

    if (eleve.date_naissance && cleanDate) {
      const dDb = eleve.date_naissance.replace(/[-/]/g, "");
      const dSaisie = cleanDate.replace(/[-/]/g, "");
      const revSaisie = cleanDate.split("-").reverse().join("");
      if (!dDb.includes(dSaisie) && !dDb.includes(revSaisie)) {
        return new Response(JSON.stringify({ error: "La date de naissance ne correspond pas." }), { status: 403 });
      }
    }

    // 2. Synchronisation de secours depuis suivi_direct si l'élève a terminé le QCM
    try {
      const { results: terminesSd } = await env.DB.prepare(`
        SELECT sd.*, s.code_session, c.nom AS classe_nom, q.titre AS qcm_titre
        FROM suivi_direct sd
        INNER JOIN seances s ON sd.seance_id = s.id
        LEFT JOIN classes c ON s.classe_id = c.id
        LEFT JOIN qcm_banque q ON s.qcm_id = q.id
        WHERE UPPER(TRIM(sd.code_eleve)) = ? AND sd.statut = 'termine'
      `).bind(cleanCode).all();

      for (const sd of (terminesSd || [])) {
        const dejaLa = await env.DB.prepare(
          "SELECT id FROM resultats_qcm WHERE seance_id = ? AND (UPPER(prenom) LIKE ? OR UPPER(prenom) LIKE ?)"
        ).bind(sd.seance_id, `%[${cleanCode}]%`, `%[CODE: ${cleanCode}]%`).first();

        if (!dejaLa) {
          const sc = Number(sd.score_actuel || 0);
          const maxSc = Number(sd.score_max_courant || sd.score_total_possible || 20);
          const note20 = maxSc > 0 ? Math.round(((sc / maxSc) * 20) * 100) / 100 : 0;
          await env.DB.prepare(`
            INSERT INTO resultats_qcm (
              seance_id, nom, prenom, classe, qcm_titre, session_code,
              note, total, nb_sorties, duree_sorties, questions_traitees, questions_totales, date_soumission
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 20, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP))
          `).bind(
            sd.seance_id,
            sd.prenom_eleve || eleve.prenom || "",
            `[Code: ${cleanCode}]`,
            sd.classe_nom || eleve.classe_nom || "",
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
    } catch (eSyncEl) {}

    // Récupération des copies déjà soumises avec matière et compétence du QCM
    let passes = [];
    let seanceIdsPassees = [];

    try {
      const prenomBase = cleanPrenom.split(/\s+/)[0];
      const resCopies = await env.DB.prepare(`
        SELECT DISTINCT r.id, COALESCE(r.seance_id, s.id) AS seance_id, r.note, r.total, r.note_proportionnelle, r.note_eval_finale, r.questions_traitees, r.questions_totales, COALESCE(r.exporte_pronote, 0) AS exporte_pronote, COALESCE(r.bonus_points_utilises, 0) AS bonus_points_utilises,
               r.date_soumission, COALESCE(s.code_session, r.session_code) AS code_session, COALESCE(s.actif, 1) AS seance_actif,
               COALESCE(q.titre, r.qcm_titre) AS qcm_titre, q.matiere_id, q.competence_code, CASE WHEN q.data_json LIKE '%"parcours_grains"%' THEN 1 ELSE 0 END AS est_parcours_grains
        FROM resultats_qcm r
        LEFT JOIN seances s ON (r.seance_id = s.id OR UPPER(TRIM(r.session_code)) = UPPER(TRIM(s.code_session)))
        LEFT JOIN qcm_banque q ON s.qcm_id = q.id
        WHERE (s.classe_id = ? OR s.classe_id IS NULL)
          AND (
            UPPER(r.prenom) LIKE ?
            OR LOWER(TRIM(r.nom)) = ?
            OR (LOWER(TRIM(r.nom)) = ? AND s.classe_id = ?)
          )
        ORDER BY r.date_soumission DESC
      `).bind(eleve.classe_id, `%${cleanCode}%`, cleanPrenom, prenomBase, eleve.classe_id).all();

      passes = resCopies.results || [];
      seanceIdsPassees = passes.map(p => p.seance_id);
    } catch (e1) {
      passes = [];
      seanceIdsPassees = [];
    }

    // 3. Toutes les séances de la classe (pour "À faire" ET "Cahier de texte")
    const resToutesSeances = await env.DB.prepare(`
      SELECT s.id AS seance_id, s.code_session, s.date_seance, s.horaire_seance, s.date_creation,
             COALESCE(s.actif, 1) AS actif,
             q.id AS qcm_id, q.titre AS qcm_titre, q.matiere_id, q.competence_code, CASE WHEN q.data_json LIKE '%"parcours_grains"%' THEN 1 ELSE 0 END AS est_parcours_grains,
             CASE WHEN q.document_html IS NOT NULL AND TRIM(q.document_html) != '' THEN 1 ELSE 0 END AS has_document,
             m.nom AS matiere_nom
      FROM seances s
      INNER JOIN qcm_banque q ON s.qcm_id = q.id
      LEFT JOIN matieres m ON q.matiere_id = m.id
      WHERE s.classe_id = ?
      ORDER BY COALESCE(s.date_seance, substr(s.date_creation, 1, 10)) DESC, s.id DESC
    `).bind(eleve.classe_id).all();

    const toutesSeances = resToutesSeances.results || [];

    const setIdsPassees = new Set(seanceIdsPassees.map(id => Number(id)));
    const aFaire = toutesSeances
      .filter(s => {
        if (!(s.actif == 1 || s.actif === '1')) return false;
        const estParcours = Number(s.est_parcours_grains || 0) === 1;
        if (estParcours) return true;
        return !setIdsPassees.has(Number(s.seance_id));
      })
      .map(s => {
        const copie = passes.find(p => Number(p.seance_id) === Number(s.seance_id));
        const qTraitees = copie ? Number(copie.questions_traitees || 0) : 0;
        const qTotales = copie ? Number(copie.questions_totales || 0) : 0;
        const estTermine = Boolean(copie) && (qTotales > 0 ? qTraitees >= qTotales : true);
        return {
          ...s,
          est_parcours_grains: Number(s.est_parcours_grains || 0) === 1 ? 1 : 0,
          deja_entame: Boolean(copie) && !estTermine,
          parcours_termine: Number(s.est_parcours_grains || 0) === 1 && estTermine,
          note_obtenue: copie ? copie.note : null,
          questions_traitees: qTraitees,
          questions_totales: qTotales
        };
      });

    const cahierTexte = toutesSeances.map(s => {
      const copie = passes.find(p => Number(p.seance_id) === Number(s.seance_id));
      const estActif = (s.actif == 1 || s.actif === '1');
      let statut = "cloture";
      if (copie) statut = "fait";
      else if (estActif) statut = "a_faire";

      return {
        seance_id: s.seance_id,
        qcm_id: s.qcm_id,
        code_session: s.code_session,
        date_seance: s.date_seance || (s.date_creation ? String(s.date_creation).slice(0, 10) : ""),
        horaire_seance: s.horaire_seance || "",
        qcm_titre: s.qcm_titre,
        matiere_id: s.matiere_id,
        matiere_nom: s.matiere_nom || "Enseignement",
        competence_code: s.competence_code || "",
        est_parcours_grains: Number(s.est_parcours_grains) === 1,
        has_document: (s.has_document === 1) && (Number(s.est_parcours_grains) !== 1 || statut === "fait"),
        statut,
        seance_actif: estActif,
        resultat_id: copie ? copie.id : null,
        note: copie ? copie.note : null,
        total: copie ? copie.total : 20,
        note_proportionnelle: copie ? copie.note_proportionnelle : null,
        note_eval_finale: copie ? copie.note_eval_finale : null,
        questions_traitees: copie ? copie.questions_traitees : null,
        questions_totales: copie ? copie.questions_totales : null,
        date_soumission: copie ? copie.date_soumission : null,
        exporte_pronote: copie ? (Number(copie.exporte_pronote) === 1) : false
      };
    });

    // 4. Construction de l'arbre de compétences : STRICTEMENT les matières associées à la classe de l'élève
    let arbreCompetences = [];
    try {
      try {
        await env.DB.prepare("ALTER TABLE fiches_synthese ADD COLUMN competence_code TEXT DEFAULT NULL").run();
      } catch (eCol) {}

      const { results: fichesClasse } = await env.DB.prepare(`
        SELECT f.id, f.matiere_id, f.titre, f.competence_code
        FROM fiches_synthese f
        INNER JOIN classes_matieres cm ON f.matiere_id = cm.matiere_id
        WHERE cm.classe_id = ?
        ORDER BY f.titre ASC
      `).bind(eleve.classe_id).all();

      const { results: matieresClasse } = await env.DB.prepare(`
        SELECT m.id, m.nom, m.competences_json
        FROM matieres m
        INNER JOIN classes_matieres cm ON m.id = cm.matiere_id
        WHERE cm.classe_id = ?
        ORDER BY m.nom ASC
      `).bind(eleve.classe_id).all();

      arbreCompetences = (matieresClasse || []).map(mat => {
        let listeComps = COMPETENCES_PSE_DEFAUT;
        if (mat.competences_json) {
          try {
            const p = JSON.parse(mat.competences_json);
            if (Array.isArray(p) && p.length > 0) listeComps = p;
          } catch (e) {}
        }

        const branches = listeComps.map(comp => {
          const copiesComp = passes.filter(p =>
            Number(p.matiere_id) === Number(mat.id) &&
            String(p.competence_code || "").toUpperCase() === String(comp.code || "").toUpperCase()
          );

          const notesRetenues = copiesComp.map(p => {
            const estIncomplet = (
              p.note_proportionnelle !== null &&
              p.note_proportionnelle !== undefined &&
              p.questions_traitees !== null &&
              p.questions_totales !== null &&
              Number(p.questions_traitees) < Number(p.questions_totales)
            );
            return estIncomplet ? Number(p.note_proportionnelle) : Number(p.note || 0);
          });

          const nbTotal = notesRetenues.length;
          const nbReussis = notesRetenues.filter(n => n >= 10).length;
          const moyenne = nbTotal > 0 ? (notesRetenues.reduce((a, b) => a + b, 0) / nbTotal) : 0;
          const niveau = calculerNiveauBadge(nbReussis, moyenne);

          const codeCompUpper = String(comp.code || "").trim().toUpperCase();
          const fichesLiees = (fichesClasse || [])
            .filter(f => {
              if (Number(f.matiere_id) !== Number(mat.id)) return false;
              const fCode = String(f.competence_code || "").trim().toUpperCase();
              if (fCode && fCode === codeCompUpper) return true;
              // Correspondance automatique si le titre mentionne explicitement le code compétence (ex: "Fiche C1", "[C1]")
              const regexCode = new RegExp(`(^|[^A-Z0-9])${codeCompUpper}([^A-Z0-9]|$)`, "i");
              return !fCode && regexCode.test(f.titre || "");
            })
            .map(f => ({ id: f.id, titre: f.titre }));

          return {
            code: comp.code,
            libelle: comp.libelle,
            niveau,
            nb_qcm: nbTotal,
            nb_reussis: nbReussis,
            moyenne: Number(moyenne.toFixed(1)),
            objectif: getProchainObjectifTexte(niveau, nbReussis, moyenne),
            fiches: fichesLiees
          };
        });

        return {
          matiere_id: mat.id,
          matiere_nom: mat.nom,
          competences: branches
        };
      });
    } catch (e2) {
      arbreCompetences = [];
    }

    return new Response(JSON.stringify({
      success: true,
      eleve: {
        id: eleve.id,
        prenom: eleve.prenom,
        classe_id: eleve.classe_id,
        classe_nom: eleve.classe_nom,
        code_eleve: eleve.code_eleve,
        est_pap: eleve.est_pap === 1,
        solde_bonus: Number(eleve.solde_bonus || 0)
      },
      a_faire: await (async () => {
        try {
          const { results: suivisEnCours } = await env.DB.prepare(
            "SELECT seance_id, question_courante, total_questions, score_actuel, score_max_courant, reponses_json, nb_sorties, duree_sorties_sec FROM suivi_direct WHERE UPPER(TRIM(code_eleve)) = ? AND statut = 'en_cours'"
          ).bind(String(eleve.code_eleve || '').trim().toUpperCase()).all();
          const mapSd = new Map((suivisEnCours || []).map(s => [Number(s.seance_id), s]));
          return (aFaire || []).map(item => {
            const sd = mapSd.get(Number(item.seance_id || item.id));
            return sd ? Object.assign({}, item, { suivi_en_cours: sd }) : item;
          });
        } catch (eSd) {
          return aFaire;
        }
      })(),
      passes: passes,
      cahier_texte: cahierTexte,
      arbre_competences: arbreCompetences
    }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500 });
  }
}