/**
 * arene_sprint.js
 * Mini-jeu asynchrone "drop-in" : Sprint éclair de 10 questions tirées d'un parcours en grains OU d'un QCM classique.
 * Compatible fin de parcours ET mode Sprint direct activable en cours de séance.
 */
(function () {
  "use strict";

  const STATE = {
    seanceId: null,
    codeEleve: null,
    prenomEleve: "Élève",
    estPap: false,
    parcoursData: null,
    questionsSprint: [],
    indexQuestion: 0,
    score: 0,
    serie: 0,
    maxSerie: 0,
    bonnesReponses: 0,
    tempsRestant: 15,
    dureeQuestion: 15,
    timerInterval: null,
    pollingInterval: null,
    veilleModeDirectInterval: null,
    modeDirectDejaOuvert: false,
    verrouReponse: false,
    areneActive: true
  };

  function melanger(tab) {
    const arr = tab.slice();
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function nettoyerHtml(html) {
    if (!html) return "";
    const div = document.createElement("div");
    div.innerHTML = String(html);
    return (div.textContent || div.innerText || "").trim();
  }

  function recupererContexteEleve() {
    const eleve = window.eleveConnecte || window.currentEleve || JSON.parse(localStorage.getItem("eleve_session") || "null") || {};
    const quiz = window.quizActif || window.currentQuiz || window.parcoursActif || {};
    const seanceId = quiz.seance_id || window.seanceIdActuelle || eleve.seance_id || null;
    const codeEleve = eleve.code_eleve || localStorage.getItem("code_eleve") || "";
    const prenomEleve = eleve.prenom || localStorage.getItem("prenom_eleve") || "Élève";
    const estPap = Number(eleve.est_pap || quiz.est_pap || 0) === 1;
    const parcoursData = window.parcoursDataActuel || quiz.data_json || quiz.questions || quiz;

    { const _sid = seanceId ? parseInt(seanceId, 10) : null; if (_sid) STATE.seanceId = _sid; }
    { const _cel = String(codeEleve).trim(); if (_cel) STATE.codeEleve = _cel; }
    { const _pel = String(prenomEleve).trim() || "Élève"; if (_pel && _pel !== "Élève") STATE.prenomEleve = _pel; }
    STATE.estPap = estPap;
    if (typeof parcoursData === "string" && parcoursData.trim()) {
      try { STATE.parcoursData = JSON.parse(parcoursData); } catch (e) {}
    } else if (parcoursData && typeof parcoursData === "object" && Object.keys(parcoursData).length > 0) {
      STATE.parcoursData = parcoursData;
    }
    STATE.dureeQuestion = estPap ? 25 : 15;
  }

  /**
   * Construit un pool de questions flash depuis un Parcours en grains OU un QCM classique
   */
  function construirePoolQuestions(data, estPap) {
    const pool = [];
    if (!data) return pool;

    const pairesMatchingGlobales = [];
    const sourceGrains = Array.isArray(data.grains)
      ? data.grains
      : (data.parcours && Array.isArray(data.parcours.grains))
        ? data.parcours.grains
        : null;

    const blocs = sourceGrains
      ? sourceGrains.map((g) => ({ titre: g.titre || g.nom || "", questions: g.questions || [] }))
      : Array.isArray(data)
        ? [{ titre: "", questions: data }]
        : Array.isArray(data.questions)
          ? [{ titre: data.titre || "", questions: data.questions }]
          : [];

    blocs.forEach((bloc) => {
      if (!Array.isArray(bloc.questions)) return;
      const titreBloc = bloc.titre || "";

      bloc.questions.forEach((q) => {
        if (!q || typeof q !== "object") return;
        if (estPap && q.est_essentielle === false) return;

        const candidats = [q];
        if (Array.isArray(q.variantes)) {
          q.variantes.forEach((v) => {
            if (v && typeof v === "object") candidats.push(Object.assign({}, q, v));
          });
        }

        const src = candidats[Math.floor(Math.random() * candidats.length)];
        const typeQ = String(src.type || "").toLowerCase();
        const enoncePropre = nettoyerHtml(src.question || src.enonce || src.intitule || src.texte || src.text || "");

        // 1. QCM / Choix unique (tous formats : answers, reponses, options, choix, propositions)
        const listeRep = src.answers || src.reponses || src.options || src.choix || src.propositions;
        if (Array.isArray(listeRep) && listeRep.length >= 2 && enoncePropre && enoncePropre.length <= 320) {
          const bonneRepVal = src.bonne_reponse !== undefined ? src.bonne_reponse
            : (src.reponse_correcte !== undefined ? src.reponse_correcte : src.correct_index);

          const choixNormalises = listeRep.map((a, idx) => {
            if (typeof a === "string") {
              const txt = nettoyerHtml(a);
              const estOk = (bonneRepVal === idx) || (typeof bonneRepVal === "string" && nettoyerHtml(bonneRepVal) === txt);
              return { texte: txt, correct: Boolean(estOk) };
            }
            const txt = nettoyerHtml(a.text || a.texte || a.label || a.libelle || a.valeur || "");
            const estOk = Number(a.fraction) >= 100
              || a.correct === true
              || a.est_correcte === true
              || a.is_correct === true
              || a.vrai === true
              || bonneRepVal === idx
              || (typeof bonneRepVal === "string" && nettoyerHtml(bonneRepVal) === txt);
            return { texte: txt, correct: Boolean(estOk) };
          }).filter((c) => c.texte.length > 0);

          const bonnes = choixNormalises.filter((c) => c.correct);
          if (bonnes.length === 1 && choixNormalises.length >= 2) {
            const selection = melanger(choixNormalises).slice(0, 5);
            if (!selection.some((c) => c.correct)) selection[0] = bonnes[0];
            pool.push({ grain: titreBloc, enonce: enoncePropre, choix: melanger(selection) });
          }
        }

        // 2. Appariement / Matching (subquestions, paires, associations)
        const listePaires = src.subquestions || src.paires || src.associations;
        if (Array.isArray(listePaires) && listePaires.length > 0) {
          listePaires.forEach((sq) => {
            const terme = nettoyerHtml(sq.text || sq.question || sq.gauche || sq.terme || sq.item || "");
            const assoc = nettoyerHtml(sq.answer || sq.reponse || sq.droite || sq.definition || sq.cible || "");
            if (terme && assoc && terme.length <= 180 && assoc.length <= 160) {
              pairesMatchingGlobales.push({ grain: titreBloc, terme, assoc });
            }
          });
        }
      });
    });

    if (pairesMatchingGlobales.length >= 4) {
      const reponsesUniques = [...new Set(pairesMatchingGlobales.map((p) => p.assoc))];
      if (reponsesUniques.length >= 4) {
        pairesMatchingGlobales.forEach((paire) => {
          const distracteurs = melanger(reponsesUniques.filter((r) => r !== paire.assoc)).slice(0, 3);
          const choix = melanger([
            { texte: paire.assoc, correct: true },
            ...distracteurs.map((d) => ({ texte: d, correct: false }))
          ]);
          pool.push({
            grain: paire.grain,
            enonce: `Associer la notion suivante : « ${paire.terme} »`,
            choix
          });
        });
      }
    }

    return melanger(pool);
  }

  function injecterStylesArene() {
    if (document.getElementById("arene-sprint-styles")) return;
    const style = document.createElement("style");
    style.id = "arene-sprint-styles";
    style.textContent = `
      .arene-banniere-fin {
        margin-top: 18px;
        padding: 18px;
        border-radius: 14px;
        background: linear-gradient(135deg, #1e1b4b 0%, #312e81 100%);
        color: #ffffff;
        box-shadow: 0 8px 20px rgba(49, 46, 129, 0.25);
        text-align: center;
      }
      .arene-btn-lancer {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        background: #f59e0b;
        color: #111827;
        font-weight: 800;
        font-size: 1.05rem;
        padding: 12px 22px;
        border: none;
        border-radius: 999px;
        cursor: pointer;
        box-shadow: 0 4px 12px rgba(245, 158, 11, 0.4);
        transition: transform 0.15s ease, background 0.15s ease;
      }
      .arene-btn-lancer:hover {
        transform: translateY(-2px);
        background: #fbbf24;
      }
      .arene-overlay {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.88);
        z-index: 9999;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 14px;
      }
      .arene-modal {
        background: #ffffff;
        color: #0f172a;
        width: 100%;
        max-width: 640px;
        max-height: 92vh;
        overflow-y: auto;
        border-radius: 18px;
        padding: 20px;
        box-shadow: 0 20px 45px rgba(0, 0, 0, 0.4);
      }
      body.dys-mode .arene-modal, body.confort-dys .arene-modal {
        background: #fdfbf7;
        line-height: 1.7;
        letter-spacing: 0.03em;
      }
      .arene-hud {
        display: flex;
        justify-content: space-between;
        align-items: center;
        gap: 8px;
        flex-wrap: wrap;
        padding-bottom: 12px;
        border-bottom: 2px solid #e2e8f0;
        margin-bottom: 14px;
        font-weight: 700;
      }
      .arene-badge {
        padding: 4px 10px;
        border-radius: 999px;
        font-size: 0.88rem;
      }
      .arene-chrono-barre {
        width: 100%;
        height: 8px;
        background: #e2e8f0;
        border-radius: 999px;
        overflow: hidden;
        margin-bottom: 14px;
      }
      .arene-chrono-fill {
        height: 100%;
        background: #10b981;
        transition: width 0.25s linear, background-color 0.25s ease;
      }
      .arene-choix-btn {
        display: block;
        width: 100%;
        text-align: left;
        padding: 13px 16px;
        margin-bottom: 10px;
        border: 2px solid #cbd5e1;
        border-radius: 12px;
        background: #f8fafc;
        color: #0f172a;
        font-size: 0.98rem;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.15s ease;
      }
      .arene-choix-btn:hover:not(:disabled) {
        border-color: #4f46e5;
        background: #eef2ff;
      }
      .arene-choix-btn.correct {
        border-color: #16a34a;
        background: #dcfce7;
        color: #14532d;
      }
      .arene-choix-btn.incorrect {
        border-color: #dc2626;
        background: #fee2e2;
        color: #7f1d1d;
      }
      .arene-podium-table {
        width: 100%;
        border-collapse: collapse;
        margin-top: 12px;
        font-size: 0.94rem;
      }
      .arene-podium-table th, .arene-podium-table td {
        padding: 8px 10px;
        border-bottom: 1px solid #e2e8f0;
        text-align: left;
      }
      .arene-podium-moi {
        background: #fef3c7;
        font-weight: 700;
      }
    `;
    document.head.appendChild(style);
  }

  function fermerModaleArene() {
    clearInterval(STATE.timerInterval);
    clearInterval(STATE.pollingInterval);
    const overlay = document.getElementById("arene-sprint-overlay");
    if (overlay) overlay.remove();
  }

  function creerOuRecupererModale() {
    injecterStylesArene();
    let overlay = document.getElementById("arene-sprint-overlay");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "arene-sprint-overlay";
      overlay.className = "arene-overlay";
      overlay.innerHTML = `<div class="arene-modal" id="arene-sprint-contenu"></div>`;
      document.body.appendChild(overlay);
    }
    return document.getElementById("arene-sprint-contenu");
  }

  async function ouvrirModaleArene() {
    recupererContexteEleve();
    const codeDetecte = typeof trouverCodeEleveConnecte === "function" ? trouverCodeEleveConnecte() : "";
    if (!STATE.codeEleve && codeDetecte) { const _cel = codeDetecte; if (_cel) STATE.codeEleve = _cel; }

    const conteneur = creerOuRecupererModale();

    // Si la séance ou les questions ne sont pas en mémoire, on les récupère via l'API avec le code élève
    if ((!STATE.seanceId || !STATE.parcoursData) && STATE.codeEleve) {
      conteneur.innerHTML = `<p style="text-align:center;padding:24px;">⏳ Recherche de l'arène active...</p>`;
      try {
        const r = await fetch(`/api/arene?code_eleve=${encodeURIComponent(STATE.codeEleve)}&t=${Date.now()}`, { cache: "no-store" });
        const d = await r.json();
        if (d.success && Array.isArray(d.arenes) && d.arenes.length > 0) {
          const arene = d.arenes[0];
          const el = d.eleve || { prenom: STATE.prenomEleve, code_eleve: STATE.codeEleve, est_pap: STATE.estPap ? 1 : 0 };
          return ouvrirDepuisEspaceEleve(arene.seance_id, el.code_eleve, el.prenom, el.est_pap);
        }
      } catch (e) {}
    }

    if (!STATE.seanceId || !STATE.codeEleve) {
      conteneur.innerHTML = `
        <h3>⚡ Sprint éclair</h3>
        <p>Aucune arène active n'a été trouvée pour ta classe actuellement.</p>
        <button class="arene-btn-lancer" onclick="window.AreneSprint.fermer()">Fermer</button>
      `;
      return;
    }

    conteneur.innerHTML = `<p style="text-align:center;padding:24px;">⏳ Connexion à l'arène de la classe...</p>`;

    try {
      const resp = await fetch(`/api/arene?seance_id=${encodeURIComponent(STATE.seanceId)}&include_data=1&t=${Date.now()}`, { cache: "no-store" });
      const data = await resp.json();

      if (!data.arene_active) {
        conteneur.innerHTML = `
          <div style="text-align:center;padding:12px;">
            <h3>⏸️ Arène en pause</h3>
            <p>Ton enseignant a fermé ou mis en pause le Sprint éclair pour reprendre le cours en classe.</p>
            <button class="arene-btn-lancer" style="background:#e2e8f0;" onclick="window.AreneSprint.fermer()">Retourner à mon espace</button>
          </div>
        `;
        return;
      }

      if (data.data_json && !STATE.parcoursData) {
        STATE.parcoursData = typeof data.data_json === "string" ? JSON.parse(data.data_json) : data.data_json;
      }
      afficherEcranAccueilArene(conteneur, data.classement || []);
    } catch (err) {
      conteneur.innerHTML = `
        <p>Erreur réseau lors de l'accès à l'arène : ${err.message}</p>
        <button class="arene-btn-lancer" onclick="window.AreneSprint.fermer()">Fermer</button>
      `;
    }
  }

  function genererHtmlClassement(classement) {
    if (!classement || classement.length === 0) {
      return `<p style="color:#64748b;font-style:italic;margin:10px 0;">Tu es le premier dans l'arène ! Lance le sprint pour fixer le score à battre.</p>`;
    }
    const medailles = ["🥇", "🥈", "🥉"];
    const lignes = classement.map((j, idx) => {
      const estMoi = j.code_eleve === STATE.codeEleve;
      const rang = medailles[idx] || `#${idx + 1}`;
      return `
        <tr class="${estMoi ? "arene-podium-moi" : ""}">
          <td>${rang}</td>
          <td>${j.prenom_eleve}${estMoi ? " (Toi)" : ""}</td>
          <td><strong>${j.meilleur_score} pts</strong></td>
          <td style="color:#64748b;font-size:0.85rem;">${j.nb_sprints} sprint${j.nb_sprints > 1 ? "s" : ""}</td>
        </tr>
      `;
    }).join("");

    return `
      <table class="arene-podium-table">
        <thead>
          <tr><th>Rang</th><th>Élève</th><th>Record</th><th>Essais</th></tr>
        </thead>
        <tbody>${lignes}</tbody>
      </table>
    `;
  }

  function afficherEcranAccueilArene(conteneur, classement) {
    clearInterval(STATE.pollingInterval);
    const pool = construirePoolQuestions(STATE.parcoursData, STATE.estPap);

    conteneur.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h2 style="margin:0;font-size:1.3rem;">⚡ Sprint éclair — Arène de révision</h2>
        <button onclick="window.AreneSprint.fermer()" style="border:none;background:#e2e8f0;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700;">✖</button>
      </div>
      <p style="margin:6px 0 12px;color:#334155;">
        Enchaîne <strong>10 questions éclair</strong> tirées du module. Les bonnes réponses d'affilée activent un multiplicateur <strong>x2</strong> puis <strong>x3</strong> !
        ${STATE.estPap ? `<br><span style="color:#0369a1;font-weight:600;">♿ Aménagement PAP actif : ${STATE.dureeQuestion} secondes par question.</span>` : ""}
      </p>
      <div style="text-align:center;margin:16px 0;">
        ${pool.length >= 3
          ? `<button class="arene-btn-lancer" onclick="window.AreneSprint.demarrerSprint()">🚀 Lancer un sprint (10 questions)</button>`
          : `<p style="color:#b91c1c;">Pas assez de questions disponibles dans ce support pour lancer un sprint.</p>`
        }
      </div>
      <div style="margin-top:16px;">
        <h3 style="margin:0 0 6px;font-size:1.05rem;">🏆 Podium en direct de la séance</h3>
        <div id="arene-zone-classement">${genererHtmlClassement(classement)}</div>
      </div>
    `;

    STATE.pollingInterval = setInterval(async () => {
      const zone = document.getElementById("arene-zone-classement");
      if (!zone) {
        clearInterval(STATE.pollingInterval);
        return;
      }
      try {
        if (!STATE.seanceId) return; const r = await fetch(`/api/arene?seance_id=${encodeURIComponent(STATE.seanceId)}`);
        const d = await r.json();
        if (!d.arene_active) {
          clearInterval(STATE.pollingInterval);
          ouvrirModaleArene();
          return;
        }
        zone.innerHTML = genererHtmlClassement(d.classement || []);
      } catch (e) {}
    }, 4000);
  }

  function demarrerSprint() {
    clearInterval(STATE.pollingInterval);
    clearInterval(STATE.timerInterval);

    const pool = construirePoolQuestions(STATE.parcoursData, STATE.estPap);
    STATE.questionsSprint = pool.slice(0, 10);
    STATE.indexQuestion = 0;
    STATE.score = 0;
    STATE.serie = 0;
    STATE.maxSerie = 0;
    STATE.bonnesReponses = 0;
    STATE.verrouReponse = false;

    afficherQuestionSprint();
  }

  function getMultiplicateur(serie) {
    if (serie >= 5) return 3;
    if (serie >= 3) return 2;
    return 1;
  }

  function afficherQuestionSprint() {
    clearInterval(STATE.timerInterval);
    const conteneur = creerOuRecupererModale();

    if (STATE.indexQuestion >= STATE.questionsSprint.length) {
      terminerSprint();
      return;
    }

    const q = STATE.questionsSprint[STATE.indexQuestion];
    const mult = getMultiplicateur(STATE.serie);
    STATE.tempsRestant = STATE.dureeQuestion;
    STATE.verrouReponse = false;

    conteneur.innerHTML = `
      <div class="arene-hud">
        <span class="arene-badge" style="background:#e0e7ff;color:#3730a3;">Question ${STATE.indexQuestion + 1} / ${STATE.questionsSprint.length}</span>
        <span class="arene-badge" style="background:${mult > 1 ? "#fef3c7" : "#f1f5f9"};color:${mult > 1 ? "#b45309" : "#334155"};">🔥 Série : ${STATE.serie} (x${mult})</span>
        <span class="arene-badge" style="background:#dcfce7;color:#166534;">⭐ ${STATE.score} pts</span>
      </div>
      <div class="arene-chrono-barre">
        <div class="arene-chrono-fill" id="arene-chrono-fill" style="width:100%;"></div>
      </div>
      ${q.grain ? `<div style="font-size:0.82rem;color:#64748b;margin-bottom:6px;">📚 ${q.grain}</div>` : ""}
      <div style="font-size:1.08rem;font-weight:700;margin-bottom:14px;">${q.enonce}</div>
      <div id="arene-liste-choix">
        ${q.choix.map((c, idx) => `
          <button class="arene-choix-btn" data-idx="${idx}" onclick="window.AreneSprint.repondre(${idx})">
            ${c.texte}
          </button>
        `).join("")}
      </div>
      <div id="arene-feedback-instant" style="min-height:28px;margin-top:8px;font-weight:700;text-align:center;"></div>
    `;

    STATE.timerInterval = setInterval(() => {
      STATE.tempsRestant -= 0.25;
      const pct = Math.max(0, (STATE.tempsRestant / STATE.dureeQuestion) * 100);
      const barre = document.getElementById("arene-chrono-fill");
      if (barre) {
        barre.style.width = `${pct}%`;
        if (pct < 30) barre.style.backgroundColor = "#ef4444";
        else if (pct < 60) barre.style.backgroundColor = "#f59e0b";
      }
      if (STATE.tempsRestant <= 0) {
        clearInterval(STATE.timerInterval);
        repondre(-1);
      }
    }, 250);
  }

  function repondre(indexChoisi) {
    if (STATE.verrouReponse) return;
    STATE.verrouReponse = true;
    clearInterval(STATE.timerInterval);

    const q = STATE.questionsSprint[STATE.indexQuestion];
    const boutons = document.querySelectorAll(".arene-choix-btn");
    const feedback = document.getElementById("arene-feedback-instant");

    let estCorrect = false;
    boutons.forEach((btn, idx) => {
      btn.disabled = true;
      if (q.choix[idx]?.correct) {
        btn.classList.add("correct");
        if (idx === indexChoisi) estCorrect = true;
      } else if (idx === indexChoisi) {
        btn.classList.add("incorrect");
      }
    });

    if (estCorrect) {
      STATE.serie += 1;
      if (STATE.serie > STATE.maxSerie) STATE.maxSerie = STATE.serie;
      STATE.bonnesReponses += 1;
      const mult = getMultiplicateur(STATE.serie);
      const bonusVitesse = Math.round((Math.max(0, STATE.tempsRestant) / STATE.dureeQuestion) * 50);
      const gain = (100 + bonusVitesse) * mult;
      STATE.score += gain;
      if (feedback) {
        feedback.style.color = "#16a34a";
        feedback.textContent = `✅ Bravo ! +${gain} pts (x${mult})`;
      }
    } else {
      STATE.serie = 0;
      if (feedback) {
        feedback.style.color = "#dc2626";
        feedback.textContent = indexChoisi === -1 ? "⏱️ Temps écoulé ! Série remise à 0." : "❌ Raté ! Série remise à 0.";
      }
    }

    setTimeout(() => {
      STATE.indexQuestion += 1;
      afficherQuestionSprint();
    }, 1150);
  }

  async function terminerSprint() {
    const conteneur = creerOuRecupererModale();
    conteneur.innerHTML = `<p style="text-align:center;padding:24px;">🏁 Enregistrement de ton score dans l'arène...</p>`;

    let classement = [];
    let nouveauRecord = false;
    let bonusCredite = 0;

    try {
      const resp = await fetch("/api/arene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seance_id: STATE.seanceId,
          code_eleve: STATE.codeEleve,
          prenom_eleve: STATE.prenomEleve,
          score: STATE.score
        })
      });
      const data = await resp.json();
      classement = data.classement || [];
      nouveauRecord = Boolean(data.nouveau_record);
      bonusCredite = Number(data.bonus_credite || 0);
    } catch (e) {}

    conteneur.innerHTML = `
      <div style="text-align:center;">
        <h2 style="margin:0 0 6px;">🏁 Sprint terminé !</h2>
        <div style="font-size:2rem;font-weight:900;color:#4f46e5;margin:8px 0;">${STATE.score} pts</div>
        <p style="margin:4px 0;color:#334155;">
          <strong>${STATE.bonnesReponses} / ${STATE.questionsSprint.length}</strong> bonnes réponses • Meilleure série : <strong>${STATE.maxSerie}</strong>
        </p>
        ${nouveauRecord ? `<div style="display:inline-block;background:#fef3c7;color:#92400e;padding:4px 12px;border-radius:999px;font-weight:700;margin:6px 0;">🎉 Nouveau record personnel !</div>` : ""}
        ${bonusCredite > 0 ? `<div style="display:inline-block;background:#dcfce7;color:#166534;padding:4px 12px;border-radius:999px;font-weight:700;margin:6px 0;">⭐ +${bonusCredite} bonus crédités sur ta cagnotte !</div>` : ""}
        <div style="margin:14px 0;display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
          <button class="arene-btn-lancer" onclick="window.AreneSprint.demarrerSprint()">🔄 Rejouer pour battre mon record</button>
          <button onclick="window.AreneSprint.fermer()" style="padding:12px 18px;border-radius:999px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;cursor:pointer;">Quitter l'arène</button>
        </div>
      </div>
      <div style="margin-top:14px;">
        <h3 style="margin:0 0 6px;font-size:1.05rem;">🏆 Podium en direct de la classe</h3>
        <div id="arene-zone-classement-fin">${genererHtmlClassement(classement)}</div>
      </div>
    `;

    STATE.pollingInterval = setInterval(async () => {
      const zone = document.getElementById("arene-zone-classement-fin");
      if (!zone) {
        clearInterval(STATE.pollingInterval);
        return;
      }
      try {
        if (!STATE.seanceId) return; const r = await fetch(`/api/arene?seance_id=${encodeURIComponent(STATE.seanceId)}`);
        const d = await r.json();
        if (!d.arene_active) {
          clearInterval(STATE.pollingInterval);
          ouvrirModaleArene();
          return;
        }
        zone.innerHTML = genererHtmlClassement(d.classement || []);
      } catch (e) {}
    }, 4000);
  }

  function tenterInjectionBoutonFinParcours() {
    if (document.getElementById("btn-acces-arene-fin")) return;
    recupererContexteEleve();
    const pool = construirePoolQuestions(STATE.parcoursData, STATE.estPap);
    if (!STATE.seanceId || pool.length < 3) return;

    const cibles = [
      document.getElementById("viewEleveFin"), document.getElementById("resultatQuiz"),
      document.getElementById("bilanParcours"),
      document.getElementById("zoneResultat"),
      document.querySelector(".bilan-fin-parcours")
    ].filter((el) => el && el.offsetParent !== null && el.innerHTML.trim().length > 40);

    if (cibles.length === 0) return;

    injecterStylesArene();
    const banniere = document.createElement("div");
    banniere.id = "btn-acces-arene-fin";
    banniere.className = "arene-banniere-fin";
    banniere.innerHTML = `
      <div style="font-size:1.15rem;font-weight:800;margin-bottom:6px;">🎮 Tu as terminé en avance ?</div>
      <p style="margin:0 0 12px;font-size:0.93rem;opacity:0.92;">
        Rejoins tes camarades dans l'arène pour un <strong>Sprint éclair de 10 questions</strong> sur le cours (sans impact sur ta note Pronote) !
      </p>
      <button class="arene-btn-lancer" onclick="window.AreneSprint.ouvrir()">⚡ Rejoindre le Sprint éclair</button>
    `;
    cibles[0].appendChild(banniere);
  }

  // Surveillance légère : si l'enseignant bascule la séance en "Mode Sprint direct", ouverture auto côté élève
  function demarrerVeilleModeDirect() {
    if (STATE.veilleModeDirectInterval) return;
    STATE.veilleModeDirectInterval = setInterval(async () => {
      recupererContexteEleve();
      if (!STATE.seanceId || !STATE.codeEleve || STATE.modeDirectDejaOuvert) return;
      const pool = construirePoolQuestions(STATE.parcoursData, STATE.estPap);
      if (pool.length < 3) return;

      try {
        if (!STATE.seanceId) return; const r = await fetch(`/api/arene?seance_id=${encodeURIComponent(STATE.seanceId)}`);
        const d = await r.json();
        if (d.success && d.arene_active && d.mode_direct) {
          STATE.modeDirectDejaOuvert = true;
          ouvrirModaleArene();
        }
      } catch (e) {}
    }, 6000);
  }

  document.addEventListener("DOMContentLoaded", () => {
    const observer = new MutationObserver(() => {
      tenterInjectionBoutonFinParcours();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    demarrerVeilleModeDirect();
  });

  window.AreneSprint = {
    ouvrir: ouvrirModaleArene,
    fermer: fermerModaleArene,
    demarrerSprint: demarrerSprint,
    repondre: repondre,
    injecterBouton: tenterInjectionBoutonFinParcours
  };

  // --- Accès direct depuis l'Espace Élève (pour ceux qui ont déjà fini ou rechargé la page) ---
  function trouverCodeEleveConnecte() {
    try {
      if (typeof sessionEleve !== "undefined" && sessionEleve?.eleve?.code_eleve) {
        return String(sessionEleve.eleve.code_eleve).trim();
      }
      if (typeof sessionEleve !== "undefined" && sessionEleve?.code_eleve) {
        return String(sessionEleve.code_eleve).trim();
      }
      const qcmSess = JSON.parse(localStorage.getItem("qcm_eleve_session") || "null");
      if (qcmSess?.eleve?.code_eleve) return String(qcmSess.eleve.code_eleve).trim();
      if (qcmSess?.code_eleve) return String(qcmSess.code_eleve).trim();

      const dernier = localStorage.getItem("dernier_code_eleve");
      if (dernier && dernier !== "INCONNU") return String(dernier).trim();
    } catch (e) {}
    return "";
  }

  async function ouvrirDepuisParcours(seanceId, codeEleve, prenomEleve, estPap) {
    const sid = parseInt(
      seanceId ||
      (window.parcoursGrainsActif && window.parcoursGrainsActif.seance_id) ||
      (typeof currentSeanceId !== "undefined" ? currentSeanceId : 0),
      10
    );
    const elSess = (typeof sessionEleve !== "undefined" && sessionEleve && sessionEleve.eleve) ? sessionEleve.eleve : null;
    const code = String(codeEleve || (elSess && (elSess.code_eleve || elSess.code_perso)) || trouverCodeEleveConnecte() || "").trim();
    const prenom = String(prenomEleve || (elSess && elSess.prenom) || "Eleve").trim();
    const pap = estPap !== undefined ? Number(estPap || 0) === 1 : Number((elSess && elSess.est_pap) || 0) === 1;

    if (sid) STATE.seanceId = sid;
    if (code) STATE.codeEleve = code;
    if (prenom) STATE.prenomEleve = prenom;
    STATE.estPap = pap;
    STATE.dureeQuestion = STATE.estPap ? 25 : 15;

    if (window.parcoursGrainsActif && Array.isArray(window.parcoursGrainsActif.grains)) {
      STATE.parcoursData = window.parcoursGrainsActif;
    }

    const conteneur = creerOuRecupererModale();
    conteneur.innerHTML = `<p style="text-align:center;padding:24px;">&#9203; Chargement de l'Ar&egrave;ne Sprint &eacute;clair...</p>`;

    try {
      const besoinData = STATE.parcoursData ? "" : "&include_data=1";
      const resp = await fetch(`/api/arene?seance_id=${encodeURIComponent(STATE.seanceId)}${besoinData}&t=${Date.now()}`, { cache: "no-store" });
      const data = await resp.json();
      if (!data.arene_active) {
        conteneur.innerHTML = `
          <div style="text-align:center;padding:12px;">
            <h3>&#9208;&#65039; Ar&egrave;ne en pause</h3>
            <p>Ton enseignant a ferm&eacute; ou mis en pause le Sprint &eacute;clair.</p>
            <button class="arene-btn-lancer" style="background:#e2e8f0;color:#1e293b;" onclick="window.AreneSprint.fermer()">Fermer</button>
          </div>`;
        return;
      }
      if (data.data_json) {
        STATE.parcoursData = typeof data.data_json === "string" ? JSON.parse(data.data_json) : data.data_json;
      }
      afficherEcranAccueilArene(conteneur, data.classement || []);
    } catch (e) {
      conteneur.innerHTML = `<p>Erreur de chargement : ${e.message}</p><button class="arene-btn-lancer" onclick="window.AreneSprint.fermer()">Fermer</button>`;
    }
  }

  async function verifierPourSommaireParcours(seanceId) {
    const zone = document.getElementById("zone-arene-sommaire-parcours");
    if (!zone) return;

    const sid = parseInt(
      seanceId ||
      (window.parcoursGrainsActif && window.parcoursGrainsActif.seance_id) ||
      (typeof currentSeanceId !== "undefined" ? currentSeanceId : 0),
      10
    );
    if (!sid || isNaN(sid)) {
      zone.innerHTML = "";
      return;
    }

    try {
      const resp = await fetch(`/api/arene?seance_id=${encodeURIComponent(sid)}&t=${Date.now()}`, { cache: "no-store" });
      const data = await resp.json();
      const zoneActuelle = document.getElementById("zone-arene-sommaire-parcours");
      if (!zoneActuelle) return;

      if (!data.success || !data.arene_active) {
        zoneActuelle.innerHTML = "";
        return;
      }

      if (data.mode_direct && !STATE.modeDirectDejaOuvert && !document.getElementById("arene-sprint-overlay")) {
        STATE.modeDirectDejaOuvert = true;
        ouvrirDepuisParcours(sid);
      }

      const classement = Array.isArray(data.classement) ? data.classement : [];
      const infoPodium = classement.length > 0
        ? `&#127942; En t&ecirc;te : <strong>${classement[0].prenom_eleve}</strong> (${classement[0].meilleur_score} pts) &bull; ${classement.length} participant(s)`
        : `Sois le premier de la classe &agrave; fixer le score &agrave; battre !`;

      injecterStylesArene();
      zoneActuelle.innerHTML = `
        <div style="margin-top:14px; background:linear-gradient(135deg,#1e1b4b,#312e81); color:#ffffff; border-radius:12px; padding:14px 16px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; box-shadow:0 6px 18px rgba(30,27,75,0.18);">
          <div style="flex:1; min-width:220px;">
            <div style="display:inline-block; background:rgba(255,255,255,0.14); color:#fde68a; font-size:0.74rem; font-weight:800; padding:2px 9px; border-radius:99px; margin-bottom:5px;">
              &#9889; AR&Egrave;NE SPRINT &Eacute;CLAIR OUVERTE
            </div>
            <div style="font-size:0.98rem; font-weight:800; margin-bottom:3px;">
              D&eacute;fie la classe sur les notions de ce parcours !
            </div>
            <div style="font-size:0.8rem; color:#e0e7ff;">
              10 questions chrono &bull; S&eacute;ries x2 / x3 &bull; ${infoPodium}
            </div>
          </div>
          <button type="button" class="arene-btn-lancer" style="margin:0; padding:10px 16px; font-size:0.88rem; white-space:nowrap;"
            onclick="window.AreneSprint.ouvrirDepuisParcours(${sid})">
            &#9889; Rejoindre le Sprint &eacute;clair
          </button>
        </div>
      `;
    } catch (e) {}
  }

  async function verifierModeDirectSilencieux() {
    if (document.getElementById("arene-sprint-overlay")) return;
    if (document.getElementById("zone-arene-sommaire-parcours")) {
      verifierPourSommaireParcours();
      return;
    }
    const code = trouverCodeEleveConnecte();
    if (!code) return;
    try {
      const resp = await fetch(`/api/arene?code_eleve=${encodeURIComponent(code)}&t=${Date.now()}`, { cache: "no-store" });
      const data = await resp.json();
      if (!data.success || !Array.isArray(data.arenes) || data.arenes.length === 0) return;
      const arene = data.arenes[0];
      const eleve = data.eleve || { prenom: "Eleve", code_eleve: code, est_pap: 0 };
      if (arene.mode_direct && !STATE.modeDirectDejaOuvert) {
        STATE.modeDirectDejaOuvert = true;
        ouvrirDepuisParcours(arene.seance_id, eleve.code_eleve, eleve.prenom, eleve.est_pap);
      }
    } catch (e) {}
  }

  document.addEventListener("DOMContentLoaded", () => {
    const vieuxBandeau = document.getElementById("bandeau-arene-espace-eleve");
    if (vieuxBandeau) vieuxBandeau.remove();
    setInterval(verifierModeDirectSilencieux, 5000);
  });

  window.AreneSprint.ouvrirDepuisEspace = ouvrirDepuisParcours;
  window.AreneSprint.ouvrirDepuisParcours = ouvrirDepuisParcours;
  window.AreneSprint.verifierPourSommaire = verifierPourSommaireParcours;
})();