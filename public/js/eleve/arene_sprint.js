/**
 * arene_sprint.js
 * Mini-jeu asynchrone "drop-in" : Sprint éclair de 10 questions tirées d'un parcours en grains OU d'un QCM classique.
 * Barème : +10 pts par bonne réponse, +15 pts bonus tous les 3 bonnes réponses (Combooo !) + vol de 5 pts à un camarade.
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
    scoreBrut: 0,
    bonusPalierTotal: 0,
    bonusCombo: 0,
    malusCombo: 0,
    score: 0,
    serie: 0,
    maxSerie: 0,
    bonnesReponses: 0,
    tempsRestant: 15,
    dureeQuestion: 15,
    timerInterval: null,
    pollingInterval: null,
    liveSyncInterval: null,
    comboAutoSkipTimeout: null,
    alerteComboTimeout: null,
    modeDirectDejaOuvert: false,
    verrouReponse: false,
    enSprintActif: false,
    comboEnCours: false,
    dernierComboIdVu: 0,
    bouclierRestant: 0,
    joueursActifs: [],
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

  function echapperHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function libelleSerie(serie) {
    if (serie > 0 && serie % 3 === 0) return `${serie} (COMBOOO !)`;
    return `${serie} (${serie % 3}/3)`;
  }

  function actualiserBarreJoueursLive() {
    const barre = document.getElementById("arene-barre-joueurs-live");
    if (!barre) return;
    const autres = (STATE.joueursActifs || []).filter(
      (j) => j.code_eleve && String(j.code_eleve).trim().toUpperCase() !== STATE.codeEleve
    );
    if (autres.length === 0) {
      barre.innerHTML = `<span style="color:#64748b;">&#127939; Tu es seul en piste pour l'instant</span>`;
      return;
    }
    const puces = autres.map((j) => {
      const bouclier = Number(j.bouclier_restant || 0) > 0 ? ` &#128737;&#65039;${j.bouclier_restant}s` : "";
      const tagType = j.type_score === "record" ? " (record)" : "";
      return `<span style="background:#f1f5f9;border:1px solid #cbd5e1;padding:2px 8px;border-radius:99px;font-weight:700;color:#1e293b;">${echapperHtml(j.prenom_eleve)} : <strong>${j.score} pts</strong>${tagType}${bouclier}</span>`;
    }).join(" ");
    barre.innerHTML = `<span style="color:#475569;font-weight:700;">&#127939; En piste :</span> ${puces}`;
  }

  function recalculerScoreNet() {
    STATE.score = Math.max(0, STATE.scoreBrut + STATE.bonusCombo - STATE.malusCombo);
    const badgeScore = document.getElementById("arene-hud-score");
    if (badgeScore) {
      badgeScore.innerHTML = `&#11088; ${STATE.score} pts`;
    }
    const badgeSerie = document.getElementById("arene-hud-serie");
    if (badgeSerie) {
      const estPalier = STATE.serie > 0 && STATE.serie % 3 === 0;
      badgeSerie.style.background = estPalier ? "#fef3c7" : "#f1f5f9";
      badgeSerie.style.color = estPalier ? "#b45309" : "#334155";
      badgeSerie.innerHTML = `&#128293; S&eacute;rie : ${libelleSerie(STATE.serie)}`;
    }
    const badgeBouclier = document.getElementById("arene-hud-bouclier");
    if (badgeBouclier) {
      if (STATE.bouclierRestant > 0) {
        badgeBouclier.style.display = "inline-block";
        badgeBouclier.innerHTML = `&#128737;&#65039; Bouclier ${STATE.bouclierRestant}s`;
      } else {
        badgeBouclier.style.display = "none";
      }
    }
    actualiserBarreJoueursLive();
  }

  function recupererContexteEleve() {
    const eleve = window.eleveConnecte || window.currentEleve || JSON.parse(localStorage.getItem("eleve_session") || "null") || {};
    const quiz = window.quizActif || window.currentQuiz || window.parcoursActif || {};
    const seanceId = quiz.seance_id || window.seanceIdActuelle || eleve.seance_id || null;
    const codeEleve = eleve.code_eleve || localStorage.getItem("code_eleve") || "";
    const prenomEleve = eleve.prenom || localStorage.getItem("prenom_eleve") || "Élève";
    const estPap = Number(eleve.est_pap || quiz.est_pap || 0) === 1;
    const parcoursData = window.parcoursDataActuel || quiz.data_json || quiz.questions || quiz;

    const _sid = seanceId ? parseInt(seanceId, 10) : null;
    if (_sid) STATE.seanceId = _sid;
    const _cel = String(codeEleve).trim().toUpperCase();
    if (_cel) STATE.codeEleve = _cel;
    const _pel = String(prenomEleve).trim() || "Élève";
    if (_pel && _pel !== "Élève") STATE.prenomEleve = _pel;
    STATE.estPap = estPap;
    if (typeof parcoursData === "string" && parcoursData.trim()) {
      try { STATE.parcoursData = JSON.parse(parcoursData); } catch (e) {}
    } else if (parcoursData && typeof parcoursData === "object" && Object.keys(parcoursData).length > 0) {
      STATE.parcoursData = parcoursData;
    }
    STATE.dureeQuestion = estPap ? 25 : 15;
  }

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
        const enoncePropre = nettoyerHtml(src.question || src.enonce || src.intitule || src.texte || src.text || "");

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
            enonce: `Associer la notion suivante : &laquo; ${paire.terme} &raquo;`,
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
        position: relative;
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
      .arene-combo-panel {
        margin-top: 14px;
        padding: 16px;
        border-radius: 14px;
        background: linear-gradient(135deg, #7c2d12 0%, #b91c1c 100%);
        color: #ffffff;
        box-shadow: 0 10px 25px rgba(185, 28, 28, 0.35);
        animation: arenePopIn 0.22s ease-out;
      }
      .arene-combo-grille {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 9px;
        margin-top: 12px;
      }
      .arene-combo-tuile {
        background: #ffffff;
        color: #0f172a;
        border: 2px solid #fde047;
        border-radius: 12px;
        padding: 10px 12px;
        text-align: left;
        cursor: pointer;
        font-weight: 700;
        transition: transform 0.14s ease, box-shadow 0.14s ease;
      }
      .arene-combo-tuile:hover:not(:disabled) {
        transform: translateY(-2px) scale(1.02);
        box-shadow: 0 6px 14px rgba(0, 0, 0, 0.25);
        background: #fef9c3;
      }
      .arene-combo-tuile:disabled {
        background: rgba(255, 255, 255, 0.2);
        color: #e2e8f0;
        border-color: rgba(255, 255, 255, 0.28);
        cursor: not-allowed;
        opacity: 0.78;
      }
      .arene-alerte-recue {
        background: linear-gradient(90deg, #dc2626, #991b1b);
        color: #ffffff;
        padding: 10px 14px;
        border-radius: 12px;
        font-weight: 800;
        font-size: 0.92rem;
        margin-bottom: 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        box-shadow: 0 6px 16px rgba(220, 38, 38, 0.35);
        animation: areneShake 0.35s ease-in-out;
      }
      @keyframes arenePopIn {
        from { opacity: 0; transform: scale(0.95); }
        to { opacity: 1; transform: scale(1); }
      }
      @keyframes areneShake {
        0%, 100% { transform: translateX(0); }
        25% { transform: translateX(-6px); }
        75% { transform: translateX(6px); }
      }
    `;
    document.head.appendChild(style);
  }

  function signifierQuitterSprint() {
    if (!STATE.enSprintActif || !STATE.seanceId || !STATE.codeEleve) return;
    STATE.enSprintActif = false;
    try {
      fetch("/api/arene", {
        method: "POST",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "quitter_sprint",
          seance_id: STATE.seanceId,
          code_eleve: STATE.codeEleve
        })
      });
    } catch (e) {}
  }

  function fermerModaleArene() {
    clearInterval(STATE.timerInterval);
    clearInterval(STATE.pollingInterval);
    clearInterval(STATE.liveSyncInterval);
    clearTimeout(STATE.comboAutoSkipTimeout);
    clearTimeout(STATE.alerteComboTimeout);
    signifierQuitterSprint();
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

  function afficherNotificationComboRecu(attaquant, volPts) {
    const zone = document.getElementById("arene-zone-alerte-combo");
    if (!zone) return;
    const pts = Math.max(1, Number(volPts || 5));
    clearTimeout(STATE.alerteComboTimeout);
    zone.innerHTML = `
      <div class="arene-alerte-recue">
        <span>&#9889; <strong>${echapperHtml(attaquant || "Un camarade")}</strong> t'a pris ${pts} pt${pts > 1 ? "s" : ""} via Combooo (<strong>-${pts} pt${pts > 1 ? "s" : ""}</strong>) !</span>
        <span style="background:rgba(255,255,255,0.2);padding:2px 8px;border-radius:99px;font-size:0.78rem;white-space:nowrap;">&#128737;&#65039; Bouclier 20s</span>
      </div>
    `;
    STATE.alerteComboTimeout = setTimeout(() => {
      const z = document.getElementById("arene-zone-alerte-combo");
      if (z) z.innerHTML = "";
    }, 4500);
  }

  async function synchroniserLiveSprint(resetDebut = false) {
    if (!STATE.enSprintActif || !STATE.seanceId || !STATE.codeEleve) return;
    try {
      const resp = await fetch("/api/arene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "sync_live",
          seance_id: STATE.seanceId,
          code_eleve: STATE.codeEleve,
          prenom_eleve: STATE.prenomEleve,
          score_brut: STATE.scoreBrut,
          reset_debut: resetDebut
        })
      });
      const data = await resp.json();
      if (!data.success) return;

      if (resetDebut) {
        STATE.dernierComboIdVu = Number(data.dernier_combo_id || 0);
        STATE.bonusCombo = 0;
        STATE.malusCombo = 0;
        STATE.bouclierRestant = 0;
      } else {
        STATE.bonusCombo = Number(data.bonus_combo || 0);
        STATE.malusCombo = Number(data.malus_combo || 0);
        STATE.bouclierRestant = Number(data.bouclier_restant || 0);
        const nouveauComboId = Number(data.dernier_combo_id || 0);
        if (nouveauComboId > STATE.dernierComboIdVu) {
          STATE.dernierComboIdVu = nouveauComboId;
          afficherNotificationComboRecu(data.dernier_attaquant, data.dernier_vol_pts);
        }
      }

      STATE.joueursActifs = Array.isArray(data.joueurs_actifs) ? data.joueurs_actifs : [];
      recalculerScoreNet();
    } catch (e) {}
  }

  async function ouvrirModaleArene() {
    recupererContexteEleve();
    const codeDetecte = typeof trouverCodeEleveConnecte === "function" ? trouverCodeEleveConnecte() : "";
    if (!STATE.codeEleve && codeDetecte) STATE.codeEleve = String(codeDetecte).trim().toUpperCase();

    const conteneur = creerOuRecupererModale();

    if ((!STATE.seanceId || !STATE.parcoursData) && STATE.codeEleve) {
      conteneur.innerHTML = `<p style="text-align:center;padding:24px;">&#9203; Recherche de l'ar&egrave;ne active...</p>`;
      try {
        const r = await fetch(`/api/arene?code_eleve=${encodeURIComponent(STATE.codeEleve)}&t=${Date.now()}`, { cache: "no-store" });
        const d = await r.json();
        if (d.success && Array.isArray(d.arenes) && d.arenes.length > 0) {
          const arene = d.arenes[0];
          const el = d.eleve || { prenom: STATE.prenomEleve, code_eleve: STATE.codeEleve, est_pap: STATE.estPap ? 1 : 0 };
          return ouvrirDepuisParcours(arene.seance_id, el.code_eleve, el.prenom, el.est_pap);
        }
      } catch (e) {}
    }

    if (!STATE.seanceId || !STATE.codeEleve) {
      conteneur.innerHTML = `
        <h3>&#9889; Sprint &eacute;clair</h3>
        <p>Aucune ar&egrave;ne active n'a &eacute;t&eacute; trouv&eacute;e pour ta classe actuellement.</p>
        <button class="arene-btn-lancer" onclick="window.AreneSprint.fermer()">Fermer</button>
      `;
      return;
    }

    conteneur.innerHTML = `<p style="text-align:center;padding:24px;">&#9203; Connexion &agrave; l'ar&egrave;ne de la classe...</p>`;

    try {
      const resp = await fetch(`/api/arene?seance_id=${encodeURIComponent(STATE.seanceId)}&include_data=1&t=${Date.now()}`, { cache: "no-store" });
      const data = await resp.json();

      if (!data.arene_active) {
        conteneur.innerHTML = `
          <div style="text-align:center;padding:12px;">
            <h3>&#9208;&#65039; Ar&egrave;ne en pause</h3>
            <p>Ton enseignant a ferm&eacute; ou mis en pause le Sprint &eacute;clair pour reprendre le cours en classe.</p>
            <button class="arene-btn-lancer" style="background:#e2e8f0;" onclick="window.AreneSprint.fermer()">Retourner &agrave; mon espace</button>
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
        <p>Erreur r&eacute;seau lors de l'acc&egrave;s &agrave; l'ar&egrave;ne : ${echapperHtml(err.message)}</p>
        <button class="arene-btn-lancer" onclick="window.AreneSprint.fermer()">Fermer</button>
      `;
    }
  }

  function genererHtmlClassement(classement) {
    if (!classement || classement.length === 0) {
      return `<p style="color:#64748b;font-style:italic;margin:10px 0;">Tu es le premier dans l'ar&egrave;ne ! Lance le sprint pour fixer le score &agrave; battre.</p>`;
    }
    const medailles = ["&#129351;", "&#129352;", "&#129353;"];
    const lignes = classement.map((j, idx) => {
      const estMoi = String(j.code_eleve || "").trim().toUpperCase() === STATE.codeEleve;
      const rang = medailles[idx] || `#${idx + 1}`;
      return `
        <tr class="${estMoi ? "arene-podium-moi" : ""}">
          <td>${rang}</td>
          <td>${echapperHtml(j.prenom_eleve)}${estMoi ? " (Toi)" : ""}</td>
          <td><strong>${j.meilleur_score} pts</strong></td>
          <td style="color:#64748b;font-size:0.85rem;">${j.nb_sprints} sprint${j.nb_sprints > 1 ? "s" : ""}</td>
        </tr>
      `;
    }).join("");

    return `
      <table class="arene-podium-table">
        <thead>
          <tr><th>Rang</th><th>&Eacute;l&egrave;ve</th><th>Record</th><th>Essais</th></tr>
        </thead>
        <tbody>${lignes}</tbody>
      </table>
    `;
  }

  function afficherEcranAccueilArene(conteneur, classement) {
    clearInterval(STATE.pollingInterval);
    clearInterval(STATE.liveSyncInterval);
    STATE.enSprintActif = false;
    if (STATE.seanceId && STATE.codeEleve) {
      fetch("/api/arene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ping_arene",
          seance_id: STATE.seanceId,
          code_eleve: STATE.codeEleve,
          prenom_eleve: STATE.prenomEleve
        })
      }).catch(() => {});
    }
    const pool = construirePoolQuestions(STATE.parcoursData, STATE.estPap);

    conteneur.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <h2 style="margin:0;font-size:1.3rem;">&#9889; Sprint &eacute;clair &mdash; Ar&egrave;ne de r&eacute;vision</h2>
        <button onclick="window.AreneSprint.fermer()" style="border:none;background:#e2e8f0;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:700;">&#10006;</button>
      </div>
      <p style="margin:6px 0 12px;color:#334155;">
        Encha&icirc;ne <strong>10 questions &eacute;clair</strong> tir&eacute;es du module : <strong>+10 pts</strong> par bonne r&eacute;ponse, et toutes les <strong>3 bonnes r&eacute;ponses d'affil&eacute;e</strong> un <strong>&#128293; Combooo !</strong> (<strong>+15 pts bonus</strong> + jusqu'&agrave; <strong>5 pts pris</strong> &agrave; un camarade en piste) !
        ${STATE.estPap ? `<br><span style="color:#0369a1;font-weight:600;">&#9855; Am&eacute;nagement PAP actif : ${STATE.dureeQuestion} secondes par question.</span>` : ""}
      </p>
      <div style="text-align:center;margin:16px 0;">
        ${pool.length >= 3
          ? `<button class="arene-btn-lancer" onclick="window.AreneSprint.demarrerSprint()">&#128640; Lancer un sprint (10 questions)</button>`
          : `<p style="color:#b91c1c;">Pas assez de questions disponibles dans ce support pour lancer un sprint.</p>`
        }
      </div>
      <div style="margin-top:16px;">
        <h3 style="margin:0 0 6px;font-size:1.05rem;">&#127942; Podium en direct de la s&eacute;ance</h3>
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
        if (!STATE.seanceId) return;
        const r = await fetch(`/api/arene?seance_id=${encodeURIComponent(STATE.seanceId)}`);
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
    clearInterval(STATE.liveSyncInterval);
    clearTimeout(STATE.comboAutoSkipTimeout);

    const pool = construirePoolQuestions(STATE.parcoursData, STATE.estPap);
    STATE.questionsSprint = pool.slice(0, 10);
    STATE.indexQuestion = 0;
    STATE.scoreBrut = 0;
    STATE.bonusPalierTotal = 0;
    STATE.bonusCombo = 0;
    STATE.malusCombo = 0;
    STATE.score = 0;
    STATE.serie = 0;
    STATE.maxSerie = 0;
    STATE.bonnesReponses = 0;
    STATE.verrouReponse = false;
    STATE.comboEnCours = false;
    STATE.enSprintActif = true;
    STATE.bouclierRestant = 0;
    STATE.joueursActifs = [];

    synchroniserLiveSprint(true);
    STATE.liveSyncInterval = setInterval(() => {
      synchroniserLiveSprint(false);
    }, 2500);

    afficherQuestionSprint();
  }

  function afficherQuestionSprint() {
    clearInterval(STATE.timerInterval);
    clearTimeout(STATE.comboAutoSkipTimeout);
    STATE.comboEnCours = false;
    const conteneur = creerOuRecupererModale();

    if (STATE.indexQuestion >= STATE.questionsSprint.length) {
      terminerSprint();
      return;
    }

    const q = STATE.questionsSprint[STATE.indexQuestion];
    const estPalier = STATE.serie > 0 && STATE.serie % 3 === 0;
    STATE.tempsRestant = STATE.dureeQuestion;
    STATE.verrouReponse = false;

    conteneur.innerHTML = `
      <div id="arene-zone-alerte-combo"></div>
      <div class="arene-hud">
        <span class="arene-badge" style="background:#e0e7ff;color:#3730a3;">Question ${STATE.indexQuestion + 1} / ${STATE.questionsSprint.length}</span>
        <span id="arene-hud-serie" class="arene-badge" style="background:${estPalier ? "#fef3c7" : "#f1f5f9"};color:${estPalier ? "#b45309" : "#334155"};">&#128293; S&eacute;rie : ${libelleSerie(STATE.serie)}</span>
        <span id="arene-hud-bouclier" class="arene-badge" style="display:${STATE.bouclierRestant > 0 ? "inline-block" : "none"};background:#dbeafe;color:#1e40af;">&#128737;&#65039; Bouclier ${STATE.bouclierRestant}s</span>
        <span id="arene-hud-score" class="arene-badge" style="background:#dcfce7;color:#166534;">&#11088; ${STATE.score} pts</span>
      </div>
      <div class="arene-chrono-barre">
        <div class="arene-chrono-fill" id="arene-chrono-fill" style="width:100%;"></div>
      </div>
      <div id="arene-barre-joueurs-live" style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:0.78rem;margin-bottom:12px;"></div>
      ${q.grain ? `<div style="font-size:0.82rem;color:#64748b;margin-bottom:6px;">&#128218; ${echapperHtml(q.grain)}</div>` : ""}
      <div style="font-size:1.08rem;font-weight:700;margin-bottom:14px;">${q.enonce}</div>
      <div id="arene-liste-choix">
        ${q.choix.map((c, idx) => `
          <button class="arene-choix-btn" data-idx="${idx}" onclick="window.AreneSprint.repondre(${idx})">
            ${c.texte}
          </button>
        `).join("")}
      </div>
      <div id="arene-feedback-instant" style="min-height:28px;margin-top:8px;font-weight:700;text-align:center;"></div>
      <div id="arene-zone-combo-selecteur"></div>
    `;

    actualiserBarreJoueursLive();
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

  function passerAuSuivantApresCombo(delaiMs = 500) {
    clearTimeout(STATE.comboAutoSkipTimeout);
    STATE.comboAutoSkipTimeout = setTimeout(() => {
      STATE.comboEnCours = false;
      STATE.indexQuestion += 1;
      afficherQuestionSprint();
    }, delaiMs);
  }

  function afficherSelecteurCombo(adversaires) {
    const zone = document.getElementById("arene-zone-combo-selecteur");
    if (!zone) {
      passerAuSuivantApresCombo(400);
      return;
    }

    STATE.comboEnCours = true;
    const tuilesHtml = adversaires.length > 0
      ? adversaires.map((adv) => {
          const scoreAdv = Math.max(0, Number(adv.score || 0));
          const estProtege = Number(adv.bouclier_restant || 0) > 0;
          const estAZero = scoreAdv <= 0;
          const desactive = estProtege || estAZero;
          const ptsPrenables = Math.min(5, scoreAdv);
          let statutTxt = `&#127919; Prendre <strong>${ptsPrenables} pt${ptsPrenables > 1 ? "s" : ""}</strong> (-${ptsPrenables} / +${ptsPrenables})`;
          if (estProtege) statutTxt = `&#128737;&#65039; Bouclier (${adv.bouclier_restant}s)`;
          else if (estAZero) statutTxt = `&#128721; Plancher 0 pt`;

          return `
            <button type="button" class="arene-combo-tuile" ${desactive ? "disabled" : ""}
              onclick="window.AreneSprint.lancerCombo('${echapperHtml(adv.code_eleve)}')">
              <div style="font-size:0.95rem;margin-bottom:2px;">${echapperHtml(adv.prenom_eleve)}</div>
              <div style="font-size:0.78rem;opacity:0.85;">&#11088; ${scoreAdv} pts${adv.type_score === "record" ? " (record)" : ""}</div>
              <div style="font-size:0.76rem;margin-top:4px;color:${desactive ? "inherit" : "#b91c1c"};">${statutTxt}</div>
            </button>
          `;
        }).join("")
      : `<div style="grid-column:1/-1;background:rgba(255,255,255,0.14);padding:10px 12px;border-radius:10px;font-size:0.86rem;color:#fef3c7;">
           <strong>+15 pts bonus</strong> ajout&eacute;s ! Aucun autre camarade n'est en piste pour le moment.
         </div>`;

    zone.innerHTML = `
      <div class="arene-combo-panel">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="font-size:1.08rem;font-weight:900;">&#128293; COMBOOO ! S&eacute;rie de ${STATE.serie} (+15 pts bonus) !</div>
          <button type="button" onclick="window.AreneSprint.passerCombo()"
            style="background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.35);border-radius:99px;padding:4px 11px;font-size:0.78rem;font-weight:700;cursor:pointer;">
            Continuer &rarr;
          </button>
        </div>
        <div style="font-size:0.85rem;color:#fef3c7;margin-top:3px;">
          Clique sur un camarade en piste pour lui prendre jusqu'&agrave; <strong>5 points</strong> (-5 pts pour lui, +5 pts pour toi) :
        </div>
        <div class="arene-combo-grille" id="arene-combo-grille-cibles">
          ${tuilesHtml}
        </div>
        <div id="arene-combo-statut-envoi" style="margin-top:8px;font-size:0.84rem;font-weight:700;text-align:center;"></div>
      </div>
    `;

    clearTimeout(STATE.comboAutoSkipTimeout);
    STATE.comboAutoSkipTimeout = setTimeout(() => {
      STATE.comboEnCours = false;
      STATE.indexQuestion += 1;
      afficherQuestionSprint();
    }, 6000);
  }

  async function lancerCombo(cibleCode) {
    if (!STATE.comboEnCours || !cibleCode) return;
    clearTimeout(STATE.comboAutoSkipTimeout);

    const grille = document.getElementById("arene-combo-grille-cibles");
    if (grille) {
      grille.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    }
    const statut = document.getElementById("arene-combo-statut-envoi");
    if (statut) statut.innerHTML = `&#9889; Envoi du Combooo...`;

    try {
      const resp = await fetch("/api/arene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "lancer_combo",
          seance_id: STATE.seanceId,
          code_eleve: STATE.codeEleve,
          prenom_eleve: STATE.prenomEleve,
          cible_code: cibleCode
        })
      });
      const data = await resp.json();
      if (Array.isArray(data.joueurs_actifs)) {
        STATE.joueursActifs = data.joueurs_actifs;
      }

      if (data.success) {
        if (data.bonus_combo !== undefined) STATE.bonusCombo = Number(data.bonus_combo);
        if (data.malus_combo !== undefined) STATE.malusCombo = Number(data.malus_combo);
        const ptsPris = Math.max(1, Number(data.points_pris || 5));
        recalculerScoreNet();
        if (statut) {
          statut.style.color = "#fde047";
          statut.innerHTML = `&#128165; +${ptsPris} pt${ptsPris > 1 ? "s" : ""} pris &agrave; <strong>${echapperHtml(data.cible_prenom)}</strong> ! Bouclier 20 s activ&eacute;.`;
        }
        passerAuSuivantApresCombo(950);
      } else {
        if (statut) {
          statut.style.color = "#fecaca";
          statut.innerHTML = data.reason === "bouclier"
            ? `&#128737;&#65039; Ce camarade vient d'activer son bouclier de 20 s !`
            : `&#9888;&#65039; Cible indisponible ou d&eacute;j&agrave; &agrave; 0 pt.`;
        }
        passerAuSuivantApresCombo(950);
      }
    } catch (e) {
      passerAuSuivantApresCombo(400);
    }
  }

  async function repondre(indexChoisi) {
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

      const declencheCombo = (STATE.serie > 0 && STATE.serie % 3 === 0);
      const bonusPalier = declencheCombo ? 15 : 0;
      const gain = 10 + bonusPalier;
      STATE.scoreBrut += gain;
      STATE.bonusPalierTotal += bonusPalier;
      recalculerScoreNet();

      if (feedback) {
        feedback.style.color = "#16a34a";
        feedback.innerHTML = declencheCombo
          ? `&#128293; <strong>COMBOOO !</strong> +10 pts + <strong>15 pts bonus</strong> (S&eacute;rie de ${STATE.serie} = ${STATE.serie * 10 + STATE.bonusPalierTotal} pts) !`
          : `&#9989; Bravo ! +10 pts`;
      }

      await synchroniserLiveSprint(false);

      if (declencheCombo) {
        const adversaires = (STATE.joueursActifs || []).filter(
          (j) => j.code_eleve && String(j.code_eleve).trim().toUpperCase() !== STATE.codeEleve
        );
        afficherSelecteurCombo(adversaires);
        return;
      }
    } else {
      STATE.serie = 0;
      recalculerScoreNet();
      if (feedback) {
        feedback.style.color = "#dc2626";
        feedback.innerHTML = indexChoisi === -1
          ? "&#9201;&#65039; Temps &eacute;coul&eacute; ! S&eacute;rie remise &agrave; 0."
          : "&#10060; Rat&eacute; ! S&eacute;rie remise &agrave; 0.";
      }
      synchroniserLiveSprint(false);
    }

    setTimeout(() => {
      STATE.indexQuestion += 1;
      afficherQuestionSprint();
    }, 1150);
  }

  async function terminerSprint() {
    clearInterval(STATE.liveSyncInterval);
    clearTimeout(STATE.comboAutoSkipTimeout);
    STATE.enSprintActif = false;
    STATE.comboEnCours = false;

    const conteneur = creerOuRecupererModale();
    conteneur.innerHTML = `<p style="text-align:center;padding:24px;">&#127937; Enregistrement de ton score dans l'ar&egrave;ne...</p>`;

    let classement = [];
    let nouveauRecord = false;
    let bonusCredite = 0;
    let scoreFinal = STATE.score;

    try {
      const resp = await fetch("/api/arene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          seance_id: STATE.seanceId,
          code_eleve: STATE.codeEleve,
          prenom_eleve: STATE.prenomEleve,
          score_brut: STATE.scoreBrut,
          score: STATE.score
        })
      });
      const data = await resp.json();
      classement = data.classement || [];
      nouveauRecord = Boolean(data.nouveau_record);
      bonusCredite = Number(data.bonus_credite || 0);
      if (data.score_final !== undefined) {
        scoreFinal = Number(data.score_final);
        STATE.score = scoreFinal;
      }
    } catch (e) {}

    conteneur.innerHTML = `
      <div style="text-align:center;">
        <h2 style="margin:0 0 6px;">&#127937; Sprint termin&eacute; !</h2>
        <div style="font-size:2rem;font-weight:900;color:#4f46e5;margin:8px 0;">${scoreFinal} pts</div>
        <p style="margin:4px 0;color:#334155;">
          <strong>${STATE.bonnesReponses} / ${STATE.questionsSprint.length}</strong> bonnes r&eacute;ponses (${STATE.bonnesReponses * 10} pts) &bull; Meilleure s&eacute;rie : <strong>${STATE.maxSerie}</strong>
          ${STATE.bonusPalierTotal > 0 ? `<br><span style="font-size:0.84rem;color:#b45309;">(&#128293; +${STATE.bonusPalierTotal} pts de bonus Combooo)</span>` : ""}
          ${STATE.bonusCombo > 0 ? `<br><span style="font-size:0.84rem;color:#15803d;">(&#127919; +${STATE.bonusCombo} pt${STATE.bonusCombo > 1 ? "s" : ""} pris aux camarades)</span>` : ""}
          ${STATE.malusCombo > 0 ? `<br><span style="font-size:0.84rem;color:#b91c1c;">(&#9889; -${STATE.malusCombo} pt${STATE.malusCombo > 1 ? "s" : ""} perdu${STATE.malusCombo > 1 ? "s" : ""} via Combooo)</span>` : ""}
        </p>
        ${nouveauRecord ? `<div style="display:inline-block;background:#fef3c7;color:#92400e;padding:4px 12px;border-radius:999px;font-weight:700;margin:6px 0;">&#127881; Nouveau record personnel !</div>` : ""}
        ${bonusCredite > 0 ? `<div style="display:inline-block;background:#dcfce7;color:#166534;padding:4px 12px;border-radius:999px;font-weight:700;margin:6px 0;">&#11088; +${bonusCredite} bonus cr&eacute;dit&eacute;s sur ta cagnotte !</div>` : ""}
        <div style="margin:14px 0;display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
          <button class="arene-btn-lancer" onclick="window.AreneSprint.demarrerSprint()">&#128260; Rejouer pour battre mon record</button>
          <button onclick="window.AreneSprint.fermer()" style="padding:12px 18px;border-radius:999px;border:1px solid #cbd5e1;background:#f8fafc;font-weight:700;cursor:pointer;">Quitter l'ar&egrave;ne</button>
        </div>
      </div>
      <div style="margin-top:14px;">
        <h3 style="margin:0 0 6px;font-size:1.05rem;">&#127942; Podium en direct de la classe</h3>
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
        if (!STATE.seanceId) return;
        const r = await fetch(`/api/arene?seance_id=${encodeURIComponent(STATE.seanceId)}`);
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
      document.getElementById("viewEleveFin"),
      document.getElementById("resultatQuiz"),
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
      <div style="font-size:1.15rem;font-weight:800;margin-bottom:6px;">&#127918; Tu as termin&eacute; en avance ?</div>
      <p style="margin:0 0 12px;font-size:0.93rem;opacity:0.92;">
        Rejoins tes camarades dans l'ar&egrave;ne pour un <strong>Sprint &eacute;clair de 10 questions</strong> sur le cours (sans impact sur ta note Pronote) !
      </p>
      <button class="arene-btn-lancer" onclick="window.AreneSprint.ouvrir()">&#9889; Rejoindre le Sprint &eacute;clair</button>
    `;
    cibles[0].appendChild(banniere);
  }

  function trouverCodeEleveConnecte() {
    try {
      if (typeof sessionEleve !== "undefined" && sessionEleve?.eleve?.code_eleve) {
        return String(sessionEleve.eleve.code_eleve).trim().toUpperCase();
      }
      if (typeof sessionEleve !== "undefined" && sessionEleve?.code_eleve) {
        return String(sessionEleve.code_eleve).trim().toUpperCase();
      }
      const qcmSess = JSON.parse(localStorage.getItem("qcm_eleve_session") || "null");
      if (qcmSess?.eleve?.code_eleve) return String(qcmSess.eleve.code_eleve).trim().toUpperCase();
      if (qcmSess?.code_eleve) return String(qcmSess.code_eleve).trim().toUpperCase();

      const dernier = localStorage.getItem("dernier_code_eleve");
      if (dernier && dernier !== "INCONNU") return String(dernier).trim().toUpperCase();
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
    const code = String(codeEleve || (elSess && (elSess.code_eleve || elSess.code_perso)) || trouverCodeEleveConnecte() || "").trim().toUpperCase();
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
      conteneur.innerHTML = `<p>Erreur de chargement : ${echapperHtml(e.message)}</p><button class="arene-btn-lancer" onclick="window.AreneSprint.fermer()">Fermer</button>`;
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
        ? `&#127942; En t&ecirc;te : <strong>${echapperHtml(classement[0].prenom_eleve)}</strong> (${classement[0].meilleur_score} pts) &bull; ${classement.length} participant(s)`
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
              10 questions chrono &bull; +10 pts / r&eacute;ponse &bull; &#128293; Combooo ! (+15 pts &amp; vol de 5 pts) &bull; ${infoPodium}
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
    const observer = new MutationObserver(() => {
      tenterInjectionBoutonFinParcours();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    setInterval(verifierModeDirectSilencieux, 5000);
  });

  window.AreneSprint = {
    ouvrir: ouvrirModaleArene,
    fermer: fermerModaleArene,
    demarrerSprint: demarrerSprint,
    repondre: repondre,
    lancerCombo: lancerCombo,
    passerCombo: () => passerAuSuivantApresCombo(150),
    injecterBouton: tenterInjectionBoutonFinParcours,
    ouvrirDepuisEspace: ouvrirDepuisParcours,
    ouvrirDepuisParcours: ouvrirDepuisParcours,
    verifierPourSommaire: verifierPourSommaireParcours
  };
})();