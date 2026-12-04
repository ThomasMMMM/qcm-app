/**
 * arene_prof.js
 * Panneau de pilotage enseignant pour l'Arène Sprint éclair (ON/OFF + podium vidéoprojetable)
 * dans le Suivi en direct (public/prof.html).
 */
(function () {
  "use strict";

  let pollingProfInterval = null;
  let seanceCouranteId = null;

  function detecterSeanceIdSuiviDirect() {
    if (window.seanceSuiviDirectId) return parseInt(window.seanceSuiviDirectId, 10);
    if (window.currentSeanceDirect?.id) return parseInt(window.currentSeanceDirect.id, 10);

    // Recherche dans le DOM du panneau de suivi en direct
    const elAvecData = document.querySelector("[data-seance-id]");
    if (elAvecData) {
      const val = parseInt(elAvecData.getAttribute("data-seance-id"), 10);
      if (val) return val;
    }
    return null;
  }

  async function basculerEtatArene(seanceId, nouvelEtat) {
    const btn = document.getElementById("btn-toggle-arene-prof");
    if (btn) btn.disabled = true;

    try {
      const resp = await fetch("/api/arene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_arene",
          seance_id: seanceId,
          activer_minijeu: nouvelEtat
        })
      });
      const data = await resp.json();
      if (data.success) {
        rafraichirWidgetAreneProf(seanceId);
      }
    } catch (e) {
      alert("Erreur lors du changement d'état de l'arène : " + e.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function rafraichirWidgetAreneProf(seanceId) {
    const zone = document.getElementById("widget-arene-prof-contenu");
    if (!zone || !seanceId) return;

    try {
      const resp = await fetch(`/api/arene?seance_id=${encodeURIComponent(seanceId)}`);
      const data = await resp.json();
      if (!data.success) return;

      const active = Boolean(data.arene_active);
      const classement = data.classement || [];
      const medailles = ["🥇", "🥈", "🥉"];

      const podiumHtml = classement.length === 0
        ? `<span style="color:#64748b;font-size:0.88rem;">Aucun élève dans l'arène pour le moment (s'ouvre dès la fin du parcours).</span>`
        : `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
            ${classement.slice(0, 5).map((j, i) => `
              <span style="background:#f8fafc;border:1px solid #cbd5e1;border-radius:999px;padding:3px 10px;font-size:0.85rem;font-weight:600;">
                ${medailles[i] || `#${i + 1}`} ${j.prenom_eleve} : <strong>${j.meilleur_score} pts</strong> (${j.nb_sprints}x)
              </span>
            `).join("")}
          </div>`;

      zone.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;">
          <div>
            <strong style="font-size:0.98rem;">⚡ Arène Sprint éclair (Fin de parcours)</strong>
            <span style="margin-left:8px;padding:2px 8px;border-radius:999px;font-size:0.8rem;font-weight:700;background:${active ? "#dcfce7" : "#fee2e2"};color:${active ? "#166534" : "#991b1b"};">
              ${active ? "OUVERTE AUX ÉLÈVES" : "FERMÉE / PAUSE"}
            </span>
          </div>
          <button id="btn-toggle-arene-prof"
            onclick="window.AreneProf.basculer(${seanceId}, ${!active})"
            style="padding:6px 14px;border:none;border-radius:8px;font-weight:700;cursor:pointer;background:${active ? "#ef4444" : "#10b981"};color:#ffffff;">
            ${active ? "⏸️ Couper l'arène" : "▶️ Ouvrir l'arène"}
          </button>
        </div>
        <div style="margin-top:6px;">${podiumHtml}</div>
      `;
    } catch (e) {}
  }

  function injecterWidgetDansSuiviDirect() {
    const conteneurSuivi =
      document.getElementById("contenuSuiviDirect") ||
      document.getElementById("modalSuiviDirectBody") ||
      document.getElementById("zoneSuiviDirect");

    if (!conteneurSuivi || conteneurSuivi.offsetParent === null) {
      if (pollingProfInterval) {
        clearInterval(pollingProfInterval);
        pollingProfInterval = null;
        seanceCouranteId = null;
      }
      return;
    }

    const seanceId = detecterSeanceIdSuiviDirect();
    if (!seanceId) return;

    if (!document.getElementById("widget-arene-prof")) {
      const encart = document.createElement("div");
      encart.id = "widget-arene-prof";
      encart.style.cssText = "margin:10px 0 14px;padding:12px 16px;border-radius:12px;background:#eef2ff;border:1px solid #c7d2fe;";
      encart.innerHTML = `<div id="widget-arene-prof-contenu">Chargement de l'arène...</div>`;
      conteneurSuivi.prepend(encart);
    }

    if (seanceCouranteId !== seanceId) {
      seanceCouranteId = seanceId;
      rafraichirWidgetAreneProf(seanceId);
      clearInterval(pollingProfInterval);
      pollingProfInterval = setInterval(() => rafraichirWidgetAreneProf(seanceId), 5000);
    }
  }

  document.addEventListener("DOMContentLoaded", () => {
    const observer = new MutationObserver(() => injecterWidgetDansSuiviDirect());
    observer.observe(document.body, { childList: true, subtree: true });
  });

  window.AreneProf = {
    basculer: basculerEtatArene,
    rafraichir: rafraichirWidgetAreneProf
  };
})();