/**
 * arene_prof.js
 * Panneau de pilotage enseignant pour l'Arène Sprint éclair (ON/OFF + Mode Sprint direct + podium)
 * dans la modale #modalSuiviDirectClasse (public/prof.html).
 */
(function () {
  "use strict";

  let pollingProfInterval = null;
  let seanceCouranteId = null;

  function detecterSeanceIdSuiviDirect() {
    try {
      if (typeof seanceSuiviDirectId !== "undefined" && seanceSuiviDirectId) {
        return parseInt(seanceSuiviDirectId, 10);
      }
      if (typeof donneesSuiviDirectCache !== "undefined" && donneesSuiviDirectCache?.seance?.id) {
        return parseInt(donneesSuiviDirectCache.seance.id, 10);
      }
    } catch (e) {}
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
      if (data.success) rafraichirWidgetAreneProf(seanceId);
    } catch (e) {
      alert("Erreur lors du changement d'état de l'arène : " + e.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function basculerModeDirect(seanceId, nouvelEtatDirect) {
    const btn = document.getElementById("btn-toggle-direct-arene-prof");
    if (btn) btn.disabled = true;

    try {
      const resp = await fetch("/api/arene", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_mode_direct",
          seance_id: seanceId,
          mode_arene_directe: nouvelEtatDirect
        })
      });
      const data = await resp.json();
      if (data.success) rafraichirWidgetAreneProf(seanceId);
    } catch (e) {
      alert("Erreur lors du basculement en mode direct : " + e.message);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function rafraichirWidgetAreneProf(seanceId) {
    const zone = document.getElementById("widget-arene-prof-contenu");
    if (!zone || !seanceId) return;

    try {
      const resp = await fetch(`/api/arene?seance_id=${encodeURIComponent(seanceId)}&t=${Date.now()}`, { cache: "no-store" });
      const data = await resp.json();
      if (!data.success) return;

      const active = Boolean(data.arene_active);
      const modeDirect = Boolean(data.mode_direct);
      const classement = data.classement || [];
      const medailles = ["🥇", "🥈", "🥉"];

      const podiumHtml = classement.length === 0
        ? `<span style="color:#64748b;font-size:0.84rem;">Aucun élève dans l'arène pour le moment (${modeDirect ? "mode direct actif pour tous" : "s'ouvre dès la fin du parcours"}).</span>`
        : `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px;">
            ${classement.slice(0, 5).map((j, i) => `
              <span style="background:#ffffff;border:1px solid #cbd5e1;border-radius:999px;padding:3px 10px;font-size:0.82rem;font-weight:600;">
                ${medailles[i] || `#${i + 1}`} ${j.prenom_eleve} : <strong>${j.meilleur_score} pts</strong> (${j.nb_sprints}x)
              </span>
            `).join("")}
          </div>`;

      zone.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <div style="display:flex;align-items:center;flex-wrap:wrap;gap:6px;">
            <strong style="font-size:0.92rem;color:#1e1b4b;">⚡ Arène Sprint éclair</strong>
            <span style="padding:2px 8px;border-radius:999px;font-size:0.75rem;font-weight:700;background:${active ? "#dcfce7" : "#fee2e2"};color:${active ? "#166534" : "#991b1b"};">
              ${active ? "OUVERTE" : "FERMÉE"}
            </span>
            ${modeDirect ? `<span style="padding:2px 8px;border-radius:999px;font-size:0.75rem;font-weight:700;background:#fef3c7;color:#92400e;">🎮 MODE DIRECT ACTIF</span>` : ""}
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" id="btn-toggle-direct-arene-prof"
              onclick="window.AreneProf.basculerDirect(${seanceId}, ${!modeDirect})"
              title="Lance directement le mini-jeu chez tous les élèves connectés à la séance"
              style="padding:5px 11px;border:none;border-radius:7px;font-size:0.8rem;font-weight:700;cursor:pointer;background:${modeDirect ? "#d97706" : "#4f46e5"};color:#ffffff;">
              ${modeDirect ? "🎮 Mode direct : ON" : "🎮 Lancer en Sprint direct"}
            </button>
            <button type="button" id="btn-toggle-arene-prof"
              onclick="window.AreneProf.basculer(${seanceId}, ${!active})"
              style="padding:5px 11px;border:none;border-radius:7px;font-size:0.8rem;font-weight:700;cursor:pointer;background:${active ? "#ef4444" : "#10b981"};color:#ffffff;">
              ${active ? "⏸️ Couper l'arène" : "▶️ Ouvrir l'arène"}
            </button>
          </div>
        </div>
        <div style="margin-top:4px;">${podiumHtml}</div>
      `;
    } catch (e) {}
  }

  function injecterWidgetDansSuiviDirect() {
    const modal = document.getElementById("modalSuiviDirectClasse");
    if (!modal || window.getComputedStyle(modal).display === "none") {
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
      encart.style.cssText = "margin:8px 0 10px;padding:10px 14px;border-radius:10px;background:#eef2ff;border:1px solid #c7d2fe;";
      encart.innerHTML = `<div id="widget-arene-prof-contenu">Chargement de l'arène...</div>`;

      // Insertion juste au-dessus du sélecteur de tri (ou du tableau des élèves)
      const selectTri = document.getElementById("selectTriSuiviDirect");
      if (selectTri && selectTri.parentElement) {
        selectTri.parentElement.parentElement.insertBefore(encart, selectTri.parentElement);
      } else {
        const tableBody = document.getElementById("tableSuiviDirectBody");
        if (tableBody && tableBody.closest("table")) {
          tableBody.closest("table").parentElement.prepend(encart);
        }
      }
    }

    if (seanceCouranteId !== seanceId) {
      seanceCouranteId = seanceId;
      rafraichirWidgetAreneProf(seanceId);
      clearInterval(pollingProfInterval);
      pollingProfInterval = setInterval(() => rafraichirWidgetAreneProf(seanceId), 5000);
    }
  }

  // Vérification régulière + observation DOM
  document.addEventListener("DOMContentLoaded", () => {
    const observer = new MutationObserver(() => injecterWidgetDansSuiviDirect());
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"] });
    setInterval(injecterWidgetDansSuiviDirect, 1000);
  });

  window.AreneProf = {
    basculer: basculerEtatArene,
    basculerDirect: basculerModeDirect,
    rafraichir: rafraichirWidgetAreneProf
  };
})();