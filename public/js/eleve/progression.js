(function () {
  const STATE = {
    codeEleve: null,
    matiereId: null,
    vue: "annuelle",        // "annuelle" | "formation"
    groupByTheme: false,
    themeFilter: null,
    data: null,
    loading: false
  };

  function esc(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function badgeStatut(mod) {
    const s = mod.statut || "a_faire";
    if (s === "effectue") {
      const noteTxt = (mod.copie && mod.copie.note !== null && mod.copie.note !== undefined)
        ? ` · ${mod.copie.note}/${mod.copie.total || 20}`
        : "";
      const pronoteBadge = (mod.copie && Number(mod.copie.exporte_pronote) === 1)
        ? ` <span class="prog-badge prog-badge-pronote" title="Note exportée sur Pronote">🔒 Pronote</span>`
        : "";
      return `<span class="prog-badge prog-badge-ok">✓ Effectué${esc(noteTxt)}</span>${pronoteBadge}`;
    }
    if (s === "absent") {
      const dateTxt = (mod.absence && mod.absence.date_seance) ? ` (${esc(mod.absence.date_seance)})` : "";
      return `<span class="prog-badge prog-badge-abs">⚠ Absent — à rattraper${dateTxt}</span>`;
    }
    if (s === "en_cours") {
      return `<span class="prog-badge prog-badge-wip">⏳ En cours</span>`;
    }
    if (s === "valide") {
      return `<span class="prog-badge prog-badge-ok">✓ Validé</span>`;
    }
    if (s === "adapte") {
      return `<span class="prog-badge prog-badge-ada">◈ Adapté</span>`;
    }
    return `<span class="prog-badge prog-badge-todo">○ À faire</span>`;
  }

  function injectStyles() {
    if (document.getElementById("eleveProgressionStyles")) return;
    const st = document.createElement("style");
    st.id = "eleveProgressionStyles";
    st.textContent = `
      .prog-wrap { display:flex; flex-direction:column; gap:14px; }
      .prog-toolbar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; }
      .prog-tabs { display:inline-flex; gap:6px; background:#f1f5f9; padding:4px; border-radius:10px; }
      .prog-tab { border:none; background:transparent; padding:7px 12px; border-radius:8px; font-weight:700; cursor:pointer; color:#334155; }
      .prog-tab.active { background:#0f172a; color:#fff; }
      .prog-select { padding:7px 10px; border-radius:8px; border:1px solid #cbd5e1; background:#fff; font-weight:600; }
      .prog-legend { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
      .prog-chip { display:inline-flex; align-items:center; gap:6px; padding:5px 10px; border-radius:999px; border:1px solid #cbd5e1; background:#fff; font-size:0.85rem; font-weight:600; cursor:pointer; }
      .prog-chip.active { outline:2px solid #0f172a; }
      .prog-dot { width:10px; height:10px; border-radius:999px; display:inline-block; }
      .prog-bar-box { background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:12px 14px; }
      .prog-bar-track { height:10px; background:#e2e8f0; border-radius:999px; overflow:hidden; margin-top:8px; }
      .prog-bar-fill { height:100%; background:#16a34a; transition:width .25s ease; }
      .prog-list { display:flex; flex-direction:column; gap:10px; }
      .prog-card { background:#fff; border:1px solid #e2e8f0; border-left:5px solid #94a3b8; border-radius:10px; padding:12px 14px; display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; }
      .prog-card-title { font-weight:700; color:#0f172a; }
      .prog-card-meta { display:flex; flex-wrap:wrap; gap:6px; align-items:center; margin-top:4px; font-size:0.85rem; color:#475569; }
      .prog-badge { display:inline-flex; align-items:center; gap:4px; padding:2px 8px; border-radius:999px; font-size:0.78rem; font-weight:700; }
      .prog-badge-ok { background:#dcfce7; color:#166534; }
      .prog-badge-abs { background:#fef3c7; color:#92400e; }
      .prog-badge-wip { background:#dbeafe; color:#1e40af; }
      .prog-badge-ada { background:#ede9fe; color:#5b21b6; }
      .prog-badge-todo { background:#f1f5f9; color:#475569; }
      .prog-badge-pronote { background:#e2e8f0; color:#0f172a; }
      .prog-actions { display:flex; gap:8px; flex-wrap:wrap; }
      .prog-btn { border:1px solid #cbd5e1; background:#fff; color:#0f172a; padding:6px 10px; border-radius:8px; font-size:0.84rem; font-weight:700; cursor:pointer; text-decoration:none; }
      .prog-btn:hover { background:#f8fafc; }
      .prog-sep { font-size:0.82rem; font-weight:800; color:#334155; background:#e2e8f0; padding:6px 12px; border-radius:8px; margin-top:4px; }
    `;
    document.head.appendChild(st);
  }

  function ouvrirFiche(ficheId) {
    if (!ficheId) return;
    if (typeof window.ouvrirFicheSynthese === "function") {
      window.ouvrirFicheSynthese(ficheId);
      return;
    }
    window.open(`/lecteur.html?fiche_id=${encodeURIComponent(ficheId)}`, "_blank", "noopener");
  }

  function ouvrirCopie(copie) {
    if (!copie || !copie.copie_id) return;
    if (Number(copie.seance_actif) === 1) {
      alert("La séance est encore active : la consultation détaillée de la copie sera disponible après clôture.");
      return;
    }
    if (typeof window.ouvrirCopieEleve === "function") {
      window.ouvrirCopieEleve(copie.copie_id);
      return;
    }
    window.open(`/api/eleve_copie?copie_id=${encodeURIComponent(copie.copie_id)}`, "_blank", "noopener");
  }

  function renderCard(mod) {
    const color = mod.theme_couleur || "#94a3b8";
    const themeTag = mod.theme_nom
      ? `<span class="prog-chip" style="padding:2px 8px;font-size:0.78rem;cursor:default;"><span class="prog-dot" style="background:${esc(color)}"></span>${esc(mod.theme_nom)}</span>`
      : "";
    const nivTag = `<span class="prog-badge prog-badge-todo">${esc(mod.niveau_annee || "")}</span>`;

    let actionsHtml = "";
    if (mod.fiche_id) {
      actionsHtml += `<button type="button" class="prog-btn" data-action="fiche" data-fiche-id="${esc(mod.fiche_id)}">📄 Fiche synthèse</button>`;
    }
    if (mod.statut === "effectue" && mod.copie && mod.copie.copie_id) {
      actionsHtml += `<button type="button" class="prog-btn" data-action="copie" data-copie-id="${esc(mod.copie.copie_id)}" data-seance-actif="${esc(mod.copie.seance_actif || 0)}">📝 Mon évaluation</button>`;
    }

    return `
      <div class="prog-card" style="border-left-color:${esc(color)}">
        <div>
          <div class="prog-card-title">${esc(mod.titre)}</div>
          <div class="prog-card-meta">
            ${nivTag}
            ${themeTag}
            ${badgeStatut(mod)}
          </div>
        </div>
        <div class="prog-actions">${actionsHtml}</div>
      </div>
    `;
  }

  function render(containerId) {
    injectStyles();
    const root = document.getElementById(containerId);
    if (!root) return;

    if (STATE.loading) {
      root.innerHTML = `<div class="prog-bar-box">Chargement de la progression…</div>`;
      return;
    }

    const d = STATE.data;
    if (!d || !d.progression) {
      root.innerHTML = `<div class="prog-bar-box">Aucune progression configurée pour cette matière pour le moment.</div>`;
      return;
    }

    const anneeActive = d.progression.annee_active || "2de";
    const allModules = Array.isArray(d.modules) ? d.modules : [];
    const filteredByVue = (STATE.vue === "annuelle")
      ? allModules.filter((m) => (m.niveau_annee || "") === anneeActive)
      : allModules;

    const visibleModules = STATE.themeFilter
      ? filteredByVue.filter((m) => Number(m.theme_id) === Number(STATE.themeFilter))
      : filteredByVue;

    const faits = filteredByVue.filter((m) => m.statut === "effectue" || m.statut === "valide").length;
    const absents = filteredByVue.filter((m) => m.statut === "absent").length;
    const pct = filteredByVue.length > 0 ? Math.round((faits / filteredByVue.length) * 100) : 0;

    const titreAffiche = (STATE.vue === "annuelle")
      ? (d.progression.titre_annuel || d.progression.titre_formation)
      : d.progression.titre_formation;

    const matieresHtml = (d.matieres && d.matieres.length > 1)
      ? `<select id="progMatiereSelect" class="prog-select">${
          d.matieres.map((m) => `<option value="${m.id}" ${Number(m.id) === Number(d.matiere_id) ? "selected" : ""}>${esc(m.nom)}</option>`).join("")
        }</select>`
      : "";

    const themes = Array.isArray(d.themes) ? d.themes : [];
    const legendHtml = themes.length > 0
      ? `<div class="prog-legend">
          <button type="button" class="prog-chip ${STATE.themeFilter === null ? "active" : ""}" data-theme="">Tous les thèmes</button>
          ${themes.map((t) => `
            <button type="button" class="prog-chip ${Number(STATE.themeFilter) === Number(t.id) ? "active" : ""}" data-theme="${t.id}">
              <span class="prog-dot" style="background:${esc(t.couleur_hex)}"></span>${esc(t.nom)}
            </button>
          `).join("")}
        </div>`
      : "";

    let listHtml = "";
    if (visibleModules.length === 0) {
      listHtml = `<div class="prog-bar-box">Aucun module à afficher avec ce filtre.</div>`;
    } else if (STATE.groupByTheme) {
      const groups = {};
      for (const m of visibleModules) {
        const key = m.theme_nom || "Sans thème";
        if (!groups[key]) groups[key] = [];
        groups[key].push(m);
      }
      listHtml = Object.keys(groups).map((k) =>
        `<div class="prog-sep">${esc(k)}</div>` + groups[k].map(renderCard).join("")
      ).join("");
    } else if (STATE.vue === "formation") {
      let lastYear = null;
      const parts = [];
      for (const m of visibleModules) {
        const yr = m.niveau_annee || "Autre";
        if (yr !== lastYear) {
          const marker = (yr === anneeActive) ? ` — Vous êtes ici (${yr})` : "";
          parts.push(`<div class="prog-sep">${esc(yr + marker)}</div>`);
          lastYear = yr;
        }
        parts.push(renderCard(m));
      }
      listHtml = parts.join("");
    } else {
      listHtml = visibleModules.map(renderCard).join("");
    }

    root.innerHTML = `
      <div class="prog-wrap">
        <div class="prog-toolbar">
          <div class="prog-tabs">
            <button type="button" class="prog-tab ${STATE.vue === "annuelle" ? "active" : ""}" data-vue="annuelle">Mon année (${esc(anneeActive)})</button>
            <button type="button" class="prog-tab ${STATE.vue === "formation" ? "active" : ""}" data-vue="formation">Ma formation</button>
          </div>
          <div class="prog-actions">
            ${matieresHtml}
            <button type="button" class="prog-btn" id="progToggleGroup">${STATE.groupByTheme ? "Ordre de passage" : "Grouper par thème"}</button>
          </div>
        </div>

        <div class="prog-bar-box">
          <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;font-weight:700;">
            <span>${esc(titreAffiche)}</span>
            <span>${faits} / ${filteredByVue.length} validés (${pct}%)${absents > 0 ? ` · ${absents} absent(s)` : ""}</span>
          </div>
          <div class="prog-bar-track"><div class="prog-bar-fill" style="width:${pct}%"></div></div>
        </div>

        ${legendHtml}
        <div class="prog-list">${listHtml}</div>
      </div>
    `;

    root.querySelectorAll("[data-vue]").forEach((btn) => {
      btn.addEventListener("click", () => {
        STATE.vue = btn.getAttribute("data-vue");
        render(containerId);
      });
    });

    const selMat = root.querySelector("#progMatiereSelect");
    if (selMat) {
      selMat.addEventListener("change", () => charger(STATE.codeEleve, containerId, Number(selMat.value)));
    }

    const btnGrp = root.querySelector("#progToggleGroup");
    if (btnGrp) {
      btnGrp.addEventListener("click", () => {
        STATE.groupByTheme = !STATE.groupByTheme;
        render(containerId);
      });
    }

    root.querySelectorAll("[data-theme]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute("data-theme");
        STATE.themeFilter = val ? Number(val) : null;
        render(containerId);
      });
    });

    root.querySelectorAll("[data-action='fiche']").forEach((btn) => {
      btn.addEventListener("click", () => ouvrirFiche(btn.getAttribute("data-fiche-id")));
    });

    root.querySelectorAll("[data-action='copie']").forEach((btn) => {
      btn.addEventListener("click", () => {
        const copieId = Number(btn.getAttribute("data-copie-id"));
        const seanceActif = Number(btn.getAttribute("data-seance-actif") || 0);
        const found = (STATE.data && STATE.data.modules || []).find((m) => m.copie && Number(m.copie.copie_id) === copieId);
        ouvrirCopie(found ? found.copie : { copie_id: copieId, seance_actif: seanceActif });
      });
    });
  }

  async function charger(codeEleve, containerId, matiereId) {
    if (!codeEleve) return;
    STATE.codeEleve = codeEleve;
    if (matiereId) STATE.matiereId = matiereId;
    STATE.loading = true;
    render(containerId);

    try {
      const qs = new URLSearchParams({ code_eleve: codeEleve });
      if (STATE.matiereId) qs.set("matiere_id", String(STATE.matiereId));
      const res = await fetch(`/api/progressions?${qs.toString()}`);
      STATE.data = await res.json();
      if (STATE.data && STATE.data.matiere_id) STATE.matiereId = STATE.data.matiere_id;
    } catch (e) {
      STATE.data = null;
    } finally {
      STATE.loading = false;
      render(containerId);
    }
  }

  window.ProgressionEleve = { charger, render };
})();