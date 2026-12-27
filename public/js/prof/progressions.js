(function () {
  const STATE = {
    containerId: "rubriqueProgressions",
    profId: null,
    matieres: [],
    classes: [],
    fiches: [],
    progressions: [],
    selectedProgId: null,
    detail: null,
    filterMatiereId: "",
    loading: false
  };

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getProfId() {
    if (STATE.profId) return STATE.profId;
    if (window.profSession && window.profSession.id) return window.profSession.id;
    const raw = localStorage.getItem("prof_session") || localStorage.getItem("profId");
    if (raw) {
      try {
        const p = JSON.parse(raw);
        if (p && p.id) return p.id;
      } catch (_) {}
      if (/^\d+$/.test(raw)) return Number(raw);
    }
    return null;
  }

  async function apiGet(params) {
    const qs = new URLSearchParams(params);
    const res = await fetch(`/api/progressions?${qs.toString()}`);
    return res.json();
  }

  async function apiPost(body) {
    const res = await fetch("/api/progressions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok && !data.conflict) {
      throw new Error(data.error || "Erreur API progressions");
    }
    return data;
  }

  async function chargerReferentiels() {
    const profId = getProfId();
    STATE.profId = profId;
    const qs = profId ? `?prof_id=${encodeURIComponent(profId)}` : "";
    try {
      const [mRes, cRes, fRes] = await Promise.all([
        fetch(`/api/fiches${qs}`).then((r) => r.ok ? r.json() : {}).catch(() => ({})),
        fetch(`/api/classes${qs}`).then((r) => r.ok ? r.json() : {}).catch(() => ({})),
        fetch(`/api/fiches${qs}`).then((r) => r.ok ? r.json() : {}).catch(() => ({}))
      ]);
      STATE.matieres = Array.isArray(mRes.matieres) ? mRes.matieres : [];
      STATE.classes = Array.isArray(cRes.classes) ? cRes.classes : (Array.isArray(cRes) ? cRes : []);
      STATE.fiches = Array.isArray(fRes.fiches) ? fRes.fiches : [];
    } catch (_) {}
  }

  async function chargerListe() {
    STATE.loading = true;
    render();
    const params = {};
    if (getProfId()) params.prof_id = String(getProfId());
    if (STATE.filterMatiereId) params.matiere_id = String(STATE.filterMatiereId);

    const data = await apiGet(params);
    STATE.progressions = Array.isArray(data.progressions) ? data.progressions : [];
    if (STATE.selectedProgId) {
      await chargerDetail(STATE.selectedProgId);
    } else if (STATE.progressions.length > 0) {
      await chargerDetail(STATE.progressions[0].id);
    }
    STATE.loading = false;
    render();
  }

  async function chargerDetail(progId) {
    STATE.selectedProgId = Number(progId);
    const data = await apiGet({ progression_id: String(progId) });
    if (data && data.progression) {
      STATE.detail = data;
    } else {
      STATE.detail = null;
    }
    render();
  }

  function render() {
    const root = document.getElementById(STATE.containerId);
    if (!root) return;

    const matOpts = STATE.matieres.map((m) =>
      `<option value="${m.id}" ${String(m.id) === String(STATE.filterMatiereId) ? "selected" : ""}>${esc(m.nom)}</option>`
    ).join("");

    const classOpts = STATE.classes.map((c) =>
      `<option value="${c.id}">${esc(c.nom)}</option>`
    ).join("");

    const progRows = STATE.progressions.map((p) => {
      const active = Number(p.id) === Number(STATE.selectedProgId) ? "style='background:#eff6ff;border-color:#2563eb;'" : "";
      const tag = Number(p.est_modele) === 1 ? "📐 Modèle" : `🏫 ${esc(p.classe_nom || "Classe")}`;
      return `
        <div class="card" ${active} style="padding:10px 12px;margin-bottom:8px;cursor:pointer;" data-select-prog="${p.id}">
          <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;">
            <strong>${esc(p.titre_formation)}</strong>
            <span class="badge">${tag}</span>
          </div>
          <div style="font-size:0.82rem;color:#475569;margin-top:4px;">
            ${esc(p.matiere_nom || "")} · Année active : ${esc(p.annee_active || "2de")} · ${p.nb_modules || 0} module(s)
          </div>
        </div>
      `;
    }).join("");

    let detailHtml = `<div class="card">Sélectionnez ou créez une progression à gauche.</div>`;
    if (STATE.detail && STATE.detail.progression) {
      const p = STATE.detail.progression;
      const themes = STATE.detail.themes || [];
      const modules = STATE.detail.modules || [];

      const themeOpts = `<option value="">— Sans thème —</option>` + themes.map((t) =>
        `<option value="${t.id}">${esc(t.nom)}</option>`
      ).join("");

      const ficheOpts = `<option value="">— Aucune fiche —</option>` + STATE.fiches.map((f) =>
        `<option value="${f.id}">${esc(f.titre)}</option>`
      ).join("");

      const modRows = modules.map((m, idx) => {
        const qcmTxt = (m.qcms_lies && m.qcms_lies.length)
          ? ` · ${m.qcms_lies.length} parcours lié(s)`
          : "";
        return `
          <div class="card" style="padding:10px 12px;margin-bottom:8px;border-left:5px solid ${esc(m.theme_couleur || "#94a3b8")};">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;align-items:center;">
              <div>
                <strong>${idx + 1}. ${esc(m.titre)}</strong>
                <div style="font-size:0.82rem;color:#475569;">
                  Niveau : <b>${esc(m.niveau_annee)}</b>
                  ${m.theme_nom ? ` · Thème : ${esc(m.theme_nom)}` : ""}
                  ${m.fiche_titre ? ` · Fiche : ${esc(m.fiche_titre)}` : ""}
                  ${qcmTxt}
                </div>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm" data-move-up="${m.id}" ${idx === 0 ? "disabled" : ""}>▲</button>
                <button type="button" class="btn btn-sm" data-move-down="${m.id}" ${idx === modules.length - 1 ? "disabled" : ""}>▼</button>
                <button type="button" class="btn btn-sm" data-del-mod="${m.id}">🗑</button>
              </div>
            </div>
          </div>
        `;
      }).join("");

      detailHtml = `
        <div class="card" style="margin-bottom:12px;">
          <h3>Paramètres de la progression</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;">
            <input id="progEditTitreFormation" class="input" value="${esc(p.titre_formation)}" placeholder="Titre formation (2-3 ans)" />
            <input id="progEditTitreAnnuel" class="input" value="${esc(p.titre_annuel)}" placeholder="Titre annuel" />
            <select id="progEditAnneeActive" class="input">
              ${["2de", "1ère", "Terminale", "CAP 1", "CAP 2"].map((a) =>
                `<option value="${a}" ${p.annee_active === a ? "selected" : ""}>${a}</option>`
              ).join("")}
            </select>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button type="button" class="btn btn-primary" id="btnSaveProg">💾 Enregistrer</button>
            <button type="button" class="btn" id="btnDeleteProg">🗑 Supprimer</button>
          </div>

          <hr style="margin:12px 0;" />
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <select id="progDupTargetClasse" class="input" style="max-width:240px;">
              <option value="">— Dupliquer vers une classe —</option>
              ${classOpts}
            </select>
            <button type="button" class="btn" id="btnDupProg">📋 Dupliquer</button>
            <button type="button" class="btn" id="btnInitThemesPse">🎨 Thèmes PSE types</button>
          </div>
        </div>

        <div class="card" style="margin-bottom:12px;">
          <h4>Ajouter un module</h4>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;">
            <input id="newModTitre" class="input" placeholder="Titre du module" />
            <select id="newModNiveau" class="input">
              <option value="2de">2de</option>
              <option value="1ère">1ère</option>
              <option value="Terminale">Terminale</option>
              <option value="CAP 1">CAP 1</option>
              <option value="CAP 2">CAP 2</option>
            </select>
            <select id="newModTheme" class="input">${themeOpts}</select>
            <select id="newModFiche" class="input">${ficheOpts}</select>
          </div>
          <button type="button" class="btn btn-primary" id="btnAddMod" style="margin-top:8px;">+ Ajouter le module</button>
        </div>

        <div class="card">
          <h4>Modules (${modules.length})</h4>
          ${modRows || "<p>Aucun module dans cette progression.</p>"}
        </div>
      `;
    }

    root.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:12px;">
        <h2>Progressions & Modèles</h2>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <select id="progFilterMatiere" class="input">
            <option value="">Toutes matières</option>
            ${matOpts}
          </select>
          <button type="button" class="btn btn-primary" id="btnOpenCreateProg">+ Nouvelle progression / modèle</button>
        </div>
      </div>

      <div class="card" id="progCreateBox" style="display:none;margin-bottom:12px;">
        <h4>Créer une progression ou un modèle</h4>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;">
          <select id="newProgMatiere" class="input">
            <option value="">— Matière —</option>
            ${STATE.matieres.map((m) => `<option value="${m.id}">${esc(m.nom)}</option>`).join("")}
          </select>
          <select id="newProgModele" class="input">
            <option value="0">Progression de classe</option>
            <option value="1">Modèle réutilisable</option>
          </select>
          <select id="newProgClasse" class="input">
            <option value="">— Classe (si progression) —</option>
            ${classOpts}
          </select>
          <input id="newProgTitreFormation" class="input" placeholder="Titre formation (ex: PSE Bac Pro 3 ans)" />
          <input id="newProgTitreAnnuel" class="input" placeholder="Titre annuel (ex: PSE 2de)" />
        </div>
        <div style="display:flex;gap:8px;margin-top:8px;">
          <button type="button" class="btn btn-primary" id="btnCreateProgConfirm">Créer</button>
          <button type="button" class="btn" id="btnCreateProgCancel">Annuler</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:minmax(260px,340px) 1fr;gap:14px;align-items:start;">
        <div>${STATE.loading ? "<div class='card'>Chargement…</div>" : (progRows || "<div class='card'>Aucune progression.</div>")}</div>
        <div>${detailHtml}</div>
      </div>
    `;

    const selFilter = root.querySelector("#progFilterMatiere");
    if (selFilter) {
      selFilter.addEventListener("change", () => {
        STATE.filterMatiereId = selFilter.value;
        chargerListe();
      });
    }

    const btnOpen = root.querySelector("#btnOpenCreateProg");
    const boxCreate = root.querySelector("#progCreateBox");
    if (btnOpen && boxCreate) {
      btnOpen.addEventListener("click", () => {
        boxCreate.style.display = boxCreate.style.display === "none" ? "block" : "none";
      });
    }
    const btnCancel = root.querySelector("#btnCreateProgCancel");
    if (btnCancel && boxCreate) {
      btnCancel.addEventListener("click", () => { boxCreate.style.display = "none"; });
    }

    const btnCreate = root.querySelector("#btnCreateProgConfirm");
    if (btnCreate) {
      btnCreate.addEventListener("click", async () => {
        const matiere_id = Number(root.querySelector("#newProgMatiere").value);
        const est_modele = Number(root.querySelector("#newProgModele").value) === 1;
        const classe_id = root.querySelector("#newProgClasse").value ? Number(root.querySelector("#newProgClasse").value) : null;
        const titre_formation = root.querySelector("#newProgTitreFormation").value.trim();
        const titre_annuel = root.querySelector("#newProgTitreAnnuel").value.trim() || titre_formation;
        if (!matiere_id || !titre_formation) return alert("Matière et titre requis.");
        if (!est_modele && !classe_id) return alert("Choisissez une classe ou sélectionnez Modèle.");

        const r = await apiPost({
          action: "create_progression",
          prof_id: getProfId(),
          matiere_id,
          classe_id,
          est_modele,
          titre_formation,
          titre_annuel
        });
        STATE.selectedProgId = r.id;
        await chargerListe();
      });
    }

    root.querySelectorAll("[data-select-prog]").forEach((el) => {
      el.addEventListener("click", () => chargerDetail(Number(el.getAttribute("data-select-prog"))));
    });

    const btnSave = root.querySelector("#btnSaveProg");
    if (btnSave && STATE.detail) {
      btnSave.addEventListener("click", async () => {
        await apiPost({
          action: "update_progression",
          id: STATE.detail.progression.id,
          titre_formation: root.querySelector("#progEditTitreFormation").value,
          titre_annuel: root.querySelector("#progEditTitreAnnuel").value,
          annee_active: root.querySelector("#progEditAnneeActive").value
        });
        await chargerListe();
      });
    }

    const btnDel = root.querySelector("#btnDeleteProg");
    if (btnDel && STATE.detail) {
      btnDel.addEventListener("click", async () => {
        if (!confirm("Supprimer cette progression et ses modules ?")) return;
        await apiPost({ action: "delete_progression", id: STATE.detail.progression.id });
        STATE.selectedProgId = null;
        STATE.detail = null;
        await chargerListe();
      });
    }

    const btnDup = root.querySelector("#btnDupProg");
    if (btnDup && STATE.detail) {
      btnDup.addEventListener("click", async () => {
        const targetClasseId = Number(root.querySelector("#progDupTargetClasse").value);
        if (!targetClasseId) return alert("Choisissez une classe cible.");
        let res = await apiPost({
          action: "duplicate_to_class",
          source_id: STATE.detail.progression.id,
          target_classe_id: targetClasseId,
          replace: false
        });
        if (res.conflict) {
          if (!confirm(res.error + " Voulez-vous remplacer la progression existante ?")) return;
          res = await apiPost({
            action: "duplicate_to_class",
            source_id: STATE.detail.progression.id,
            target_classe_id: targetClasseId,
            replace: true
          });
        }
        STATE.selectedProgId = res.id;
        await chargerListe();
      });
    }

    const btnInitThemes = root.querySelector("#btnInitThemesPse");
    if (btnInitThemes && STATE.detail) {
      btnInitThemes.addEventListener("click", async () => {
        await apiPost({
          action: "init_themes_pse",
          prof_id: getProfId(),
          matiere_id: STATE.detail.progression.matiere_id
        });
        await chargerDetail(STATE.detail.progression.id);
      });
    }

    const btnAddMod = root.querySelector("#btnAddMod");
    if (btnAddMod && STATE.detail) {
      btnAddMod.addEventListener("click", async () => {
        const titre = root.querySelector("#newModTitre").value.trim();
        if (!titre) return alert("Titre du module requis.");
        await apiPost({
          action: "create_module",
          progression_id: STATE.detail.progression.id,
          titre,
          niveau_annee: root.querySelector("#newModNiveau").value,
          theme_id: root.querySelector("#newModTheme").value || null,
          fiche_id: root.querySelector("#newModFiche").value || null
        });
        await chargerDetail(STATE.detail.progression.id);
      });
    }

    root.querySelectorAll("[data-del-mod]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!confirm("Supprimer ce module ?")) return;
        await apiPost({ action: "delete_module", id: Number(btn.getAttribute("data-del-mod")) });
        await chargerDetail(STATE.detail.progression.id);
      });
    });

    async function moveModule(id, dir) {
      const mods = (STATE.detail && STATE.detail.modules) || [];
      const idx = mods.findIndex((m) => Number(m.id) === Number(id));
      const target = idx + dir;
      if (idx < 0 || target < 0 || target >= mods.length) return;
      const copy = mods.map((m) => m.id);
      const tmp = copy[idx];
      copy[idx] = copy[target];
      copy[target] = tmp;
      await apiPost({ action: "reorder_modules", ordered_ids: copy });
      await chargerDetail(STATE.detail.progression.id);
    }

    root.querySelectorAll("[data-move-up]").forEach((btn) => {
      btn.addEventListener("click", () => moveModule(Number(btn.getAttribute("data-move-up")), -1));
    });
    root.querySelectorAll("[data-move-down]").forEach((btn) => {
      btn.addEventListener("click", () => moveModule(Number(btn.getAttribute("data-move-down")), 1));
    });
  }

  async function init(containerId) {
    if (containerId) STATE.containerId = containerId;
    await chargerReferentiels();
    await chargerListe();
  }

  window.ProgressionsProf = { init, chargerListe, chargerDetail };
})();