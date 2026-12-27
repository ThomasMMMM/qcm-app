let listeSeancesMemoire = [];
let offsetSemaine = 0;

async function creerNouvelleSeance() {
  const qcmId = document.getElementById('selectSeanceQcm').value;
  const classeId = document.getElementById('selectSeanceClasse').value;
  const codeSession = document.getElementById('codeSeanceInput').value.trim().toUpperCase();
  const dateSeance = document.getElementById('seanceDateInput').value;
  const horaireSeance = document.getElementById('seanceHoraireInput').value.trim();

  if (!qcmId || !classeId || !codeSession) {
    alert("Veuillez sélectionner un QCM, une classe et choisir un code d'épreuve.");
    return;
  }

  const res = await fetch('/api/seances', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      prof_id: currentProf.id,
      qcm_id: parseInt(qcmId),
      classe_id: parseInt(classeId),
      code_session: codeSession,
      date_seance: dateSeance || null,
      horaire_seance: horaireSeance || null
    })
  });

  const data = await res.json();
  if (res.ok) {
    alert(`Séance activée avec succès pour le ${dateSeance || 'cours habituel'} (${codeSession}) !`);
    document.getElementById('codeSeanceInput').value = "";
    chargerSeancesProf();
  } else {
    alert("Erreur: " + data.error);
  }
}

async function toggleEtatSeance(seanceId, etatActuel) {
  await fetch('/api/seances', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: "toggle_actif", seance_id: seanceId, actif: !etatActuel })
  });
  chargerSeancesProf();
}

async function supprimerSeance(seanceId, code) {
  if (!confirm(`Voulez-vous vraiment supprimer la séance "${code}" ainsi que les copies associées ?`)) return;
  try {
    const res = await fetch(`/api/seances?seance_id=${seanceId}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok) {
      await chargerSeancesProf();
      if (typeof chargerResultatsProf === 'function') await chargerResultatsProf();
    } else {
      alert("Erreur lors de la suppression : " + (data.error || "Erreur serveur"));
    }
  } catch (e) {}
}

async function chargerSeancesProf() {
  if (!currentProf) return;
  try {
    const res = await fetch(`/api/seances?prof_id=${currentProf.id}`);
    listeSeancesMemoire = await res.json();

    if (typeof mettreAJourOptionsSeancesSelonClasse === 'function') {
      mettreAJourOptionsSeancesSelonClasse();
    } else {
      const selFiltre = document.getElementById('filtreSeanceSelect');
      if (selFiltre) {
        selFiltre.innerHTML = '<option value="">Toutes les séances</option>' +
          listeSeancesMemoire.map(s => `<option value="${s.id}">${s.code_session} (${s.classe_nom})</option>`).join('');
      }
    }

    const tbody = document.getElementById('tableSeancesBody');
    tbody.innerHTML = listeSeancesMemoire.length === 0 ? "<tr><td colspan='7' style='text-align:center; color:#94a3b8; padding:14px;'>Aucune séance active.</td></tr>" :
      listeSeancesMemoire.map(s => `
        <tr>
          <td><span class="badge-session">${s.code_session}</span></td>
          <td>${s.qcm_titre}${Number(s.est_parcours_grains) === 1 ? ' <span class="badge" style="background:#ede9fe; color:#6d28d9; margin-left:4px;">🎓 Parcours</span>' : ''}</td>
          <td><strong>${s.classe_nom}</strong></td>
          <td>${s.date_seance ? `${s.date_seance} (${s.horaire_seance || ''})` : '-'}</td>
          <td style="text-align:center;">
            <span class="${s.actif ? 'badge-active' : 'badge-closed'}">${s.actif ? 'Active' : 'Clôturée'}</span>
          </td>
          <td style="text-align:center;">${s.nb_copies || 0}</td>
          <td style="white-space:nowrap; text-align:center;">
            <div style="display:inline-flex; gap:5px; align-items:center; justify-content:center; flex-wrap:nowrap;">
              <button type="button" class="btn" style="background:#0284c7; margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="ouvrirSuiviDirectSeance(${s.id})">📡 Direct</button>
              <button type="button" class="btn btn-simu" style="margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="lancerSimulationSeance(${s.id})">🔍 Tester</button>
              <button type="button" class="btn btn-pdf" style="background:${s.actif ? '#eab308' : '#16a34a'}; margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="toggleEtatSeance(${s.id}, ${s.actif})">${s.actif ? '🔒 Fermer' : '🔓 Rouvrir'}</button>
              <button type="button" class="btn btn-danger" style="margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="supprimerSeance(${s.id}, '${s.code_session}')">🗑️ Suppr</button>
            </div>
          </td>
        </tr>
      `).join('');

    synchroniserFiltreClassesSeances();
    afficherListeSeancesProf();
    if (typeof rafraichirHistoriqueClasseSiOuvert === 'function') rafraichirHistoriqueClasseSiOuvert();
    afficherPlanningSemaine();
  } catch (e) {}
}

function changerSemainePlanning(delta) {
  offsetSemaine += delta;
  afficherPlanningSemaine();
}

function getLundiSemaine(offset) {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = (day === 0 ? -6 : 1) - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + diffToMonday + (offset * 7));
  monday.setHours(0, 0, 0, 0);
  return monday;
}

function afficherPlanningSemaine() {
  const grilles = [
    document.getElementById('grillePlanningSemaine'),
    document.getElementById('grillePlanningSemaineAccueil')
  ].filter(Boolean);

  if (grilles.length === 0) return;

  const lundi = getLundiSemaine(offsetSemaine);
  const vendredi = new Date(lundi);
  vendredi.setDate(lundi.getDate() + 4);

  const formatJourMois = (d) => `${d.getDate()} ${d.toLocaleDateString('fr-FR', { month: 'short' })}`;
  const texteSemaine = `Semaine du ${formatJourMois(lundi)} au ${formatJourMois(vendredi)} ${vendredi.getFullYear()}`;

  ['labelSemainePlanning', 'labelSemainePlanningAccueil'].forEach(idLbl => {
    const el = document.getElementById(idLbl);
    if (el) el.innerText = texteSemaine;
  });

  const aujourdhui = new Date();
  const strAujourdhui = `${aujourdhui.getFullYear()}-${String(aujourdhui.getMonth() + 1).padStart(2, '0')}-${String(aujourdhui.getDate()).padStart(2, '0')}`;

  const joursSemaine = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi"];
  const extraireMinutesDebut = (h) => {
    if (!h) return 9999;
    const m = String(h).trim().match(/^(\d{1,2})\s*[hH:]\s*(\d{0,2})/);
    if (!m) return 9999;
    return (parseInt(m[1], 10) * 60) + (m[2] ? parseInt(m[2], 10) : 0);
  };

  let htmlColonnes = "";

  for (let i = 0; i < 5; i++) {
    const curDate = new Date(lundi);
    curDate.setDate(lundi.getDate() + i);
    const yyyy = curDate.getFullYear();
    const mm = String(curDate.getMonth() + 1).padStart(2, '0');
    const dd = String(curDate.getDate()).padStart(2, '0');
    const strDateIso = `${yyyy}-${mm}-${dd}`;
    const estAujourdhui = strDateIso === strAujourdhui;

    const seancesDuJour = (listeSeancesMemoire || [])
      .filter(s => s.date_seance === strDateIso)
      .sort((a, b) => extraireMinutesDebut(a.horaire_seance) - extraireMinutesDebut(b.horaire_seance));

    let cartesHtml = "";
    if (seancesDuJour.length === 0) {
      cartesHtml = "<div style='font-size:0.75rem; color:#94a3b8; font-style:italic; padding:10px 0;'>Aucun devoir</div>";
    } else {
      cartesHtml = seancesDuJour.map(s => {
        const nbCopies = Number(s.nb_copies || 0);
        const nbExp = Number(s.nb_copies_exportees || 0);
        const toutExporte = nbCopies > 0 && nbExp >= nbCopies;
        const partielExporte = nbCopies > 0 && nbExp > 0 && nbExp < nbCopies;

        let badgePronoteHtml = '';
        if (toutExporte) {
          badgePronoteHtml = `<span style="display:inline-block; background:#dcfce7; color:#15803d; border:1px solid #86efac; border-radius:4px; padding:1px 6px; font-size:0.68rem; font-weight:800;">✓ Exporté Pronote (${nbExp}/${nbCopies})</span>`;
        } else if (partielExporte) {
          badgePronoteHtml = `<span style="display:inline-block; background:#fef3c7; color:#b45309; border:1px solid #fcd34d; border-radius:4px; padding:1px 6px; font-size:0.68rem; font-weight:800;">⏳ Partiel Pronote (${nbExp}/${nbCopies})</span>`;
        } else if (nbCopies > 0) {
          badgePronoteHtml = `<span style="display:inline-block; background:#fff7ed; color:#c2410c; border:1px solid #fdba74; border-radius:4px; padding:1px 6px; font-size:0.68rem; font-weight:800;">⏳ À exporter (${nbCopies})</span>`;
        }

        const btnPronoteStyle = toutExporte
          ? 'background:#16a34a; color:#ffffff; border:none; border-radius:5px; padding:2px 6px; font-size:0.68rem; font-weight:700; cursor:pointer;'
          : 'background:#0284c7; color:#ffffff; border:none; border-radius:5px; padding:2px 6px; font-size:0.68rem; font-weight:700; cursor:pointer;';

        return `
          <div class="seance-item" onclick="ouvrirCopiesSeanceDepuisPlanning(${s.id}, ${s.classe_id || 'null'}, false)" title="Cliquer pour ouvrir les copies de cette séance" style="border-left:3px solid ${s.actif ? '#22c55e' : (toutExporte ? '#16a34a' : '#94a3b8')}; cursor:pointer; transition:transform 0.12s ease, box-shadow 0.12s ease;" onmouseover="this.style.transform='translateY(-1px)'; this.style.boxShadow='0 3px 8px rgba(15,23,42,0.12)';" onmouseout="this.style.transform='none'; this.style.boxShadow='none';">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px;">
              <span style="font-weight:bold; font-size:0.8rem; color:#1e293b;">${s.horaire_seance || ''}</span>
              <span class="badge-session" style="font-size:0.65rem; padding:1px 5px;">${s.code_session || ''}</span>
            </div>
            <div style="font-weight:bold; font-size:0.85rem; color:var(--pronote-blue);">${s.classe_nom}</div>
            <div style="font-size:0.75rem; color:#475569; margin:2px 0;">${s.qcm_titre}</div>
            ${badgePronoteHtml ? `<div style="margin-top:4px;">${badgePronoteHtml}</div>` : ''}
            <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-top:5px; padding-top:4px; border-top:1px dashed #e2e8f0;">
              <span style="font-size:0.72rem; font-weight:700; color:#0369a1;">📄 ${nbCopies} copie(s)</span>
              <button type="button" onclick="event.stopPropagation(); ouvrirCopiesSeanceDepuisPlanning(${s.id}, ${s.classe_id || 'null'}, true);" style="${btnPronoteStyle}" title="Ouvrir directement l'export Pronote">📤 Pronote</button>
            </div>
          </div>
        `;
      }).join('');
    }

    htmlColonnes += `
      <div class="carte-jour" style="${estAujourdhui ? 'border:2px solid #0284c7; background:#f0f9ff;' : ''}">
        <div class="carte-jour-titre" style="${estAujourdhui ? 'color:#0284c7;' : ''}">${joursSemaine[i]} ${curDate.getDate()}${estAujourdhui ? ' • Aujourd\'hui' : ''}</div>
        ${cartesHtml}
      </div>
    `;
  }

  grilles.forEach(g => { g.innerHTML = htmlColonnes; });
}

// ==============================================================================
// SUIVI EN DIRECT DU QCM EN CLASSE (LIVE CLASS MONITOR)
// ==============================================================================
let intervalSuiviDirect = null;
let seanceSuiviDirectId = null;
let donneesSuiviDirectCache = null;

function ouvrirSuiviDirectSeance(seanceId) {
  const modalExistante = document.getElementById('modalSuiviDirectClasse');
  if (
    seanceSuiviDirectId !== null &&
    String(seanceSuiviDirectId) === String(seanceId) &&
    modalExistante &&
    modalExistante.style.display === 'flex'
  ) {
    fermerSuiviDirectSeance();
    return;
  }
  seanceSuiviDirectId = seanceId;
  const modal = document.getElementById('modalSuiviDirectClasse');
  if (modal) modal.style.display = 'flex';

  rafraichirSuiviDirect();
  if (intervalSuiviDirect) clearInterval(intervalSuiviDirect);
  intervalSuiviDirect = setInterval(() => { if (!document.hidden) rafraichirSuiviDirect(); }, 15000);
}

function fermerSuiviDirectSeance() {
  if (intervalSuiviDirect) {
    clearInterval(intervalSuiviDirect);
    intervalSuiviDirect = null;
  }
  seanceSuiviDirectId = null;
  const modal = document.getElementById('modalSuiviDirectClasse');
  if (modal) modal.style.display = 'none';
}

let verrouAbsentJusqua = 0;

async function rafraichirSuiviDirect(forcer = false) {
  if (!seanceSuiviDirectId) return;
  if (!forcer && Date.now() < verrouAbsentJusqua) return;
  try {
    const res = await fetch(`/api/suivi_direct?seance_id=${seanceSuiviDirectId}&t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return;
    const data = await res.json();
    if (!forcer && Date.now() < verrouAbsentJusqua) return;
    donneesSuiviDirectCache = data;
    rendreSuiviDirect(data);
  } catch (e) {}
}

async function toggleAbsentEleveSeance(eleveId, estAbsent) {
  if (!seanceSuiviDirectId) return;
  verrouAbsentJusqua = Date.now() + 3500;

  // Mise à jour optimiste immédiate dans le cache local
  if (donneesSuiviDirectCache && Array.isArray(donneesSuiviDirectCache.eleves)) {
    const cible = donneesSuiviDirectCache.eleves.find(e => Number(e.id) === Number(eleveId));
    if (cible) cible.est_absent = Boolean(estAbsent);
    rendreSuiviDirect(donneesSuiviDirectCache);
  }

  try {
    const res = await fetch('/api/suivi_direct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: "toggle_absent",
        seance_id: seanceSuiviDirectId,
        eleve_id: eleveId,
        est_absent: Boolean(estAbsent)
      })
    });
    if (!res.ok) {
      alert("Erreur lors de l'enregistrement de l'absence.");
    }
    verrouAbsentJusqua = 0;
    await rafraichirSuiviDirect(true);
  } catch (e) {
    verrouAbsentJusqua = 0;
  }
}

async function majStatutGrainSeance(grainId, nouveauStatut, refaireAutorise) {
  if (!seanceSuiviDirectId || !donneesSuiviDirectCache || !donneesSuiviDirectCache.grains_meta) return;

  const cfg = {};
  donneesSuiviDirectCache.grains_meta.grains.forEach(g => {
    if (g.id === grainId) {
      g.statut = nouveauStatut;
      g.refaire_autorise = Boolean(refaireAutorise);
    }
    cfg[g.id] = {
      statut: g.statut,
      refaire_autorise: Boolean(g.refaire_autorise)
    };
  });

  rendreSuiviDirect(donneesSuiviDirectCache);

  try {
    const res = await fetch('/api/seances', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: "update_config_grains",
        seance_id: seanceSuiviDirectId,
        config_grains: cfg
      })
    });
    if (!res.ok) {
      alert("Erreur lors de la mise à jour du grain.");
    }
  } catch (e) {
    alert("Erreur réseau lors du pilotage du grain.");
  }
}

function rendrePanneauPilotageGrains(data) {
  const box = document.getElementById('liveDirectPilotageGrainsBox');
  const list = document.getElementById('liveDirectGrainsList');
  if (!box || !list) return;

  if (!data.grains_meta || !data.grains_meta.est_parcours || !Array.isArray(data.grains_meta.grains)) {
    box.style.display = 'none';
    list.innerHTML = '';
    return;
  }

  box.style.display = 'block';
  list.innerHTML = data.grains_meta.grains.map(g => {
    const bgCard = g.statut === 'ouvert' ? '#ecfdf5' : (g.statut === 'cloture' ? '#eff6ff' : '#f8fafc');
    const borderCard = g.statut === 'ouvert' ? '#6ee7b7' : (g.statut === 'cloture' ? '#93c5fd' : '#cbd5e1');
    return `
      <div style="background:${bgCard}; border:1.5px solid ${borderCard}; border-radius:8px; padding:5px 8px; display:flex; flex-direction:column; gap:4px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong style="font-size:0.82rem; color:#0f172a;">${g.titre}</strong>
          <span style="font-size:0.72rem; color:#475569; white-space:nowrap;">${g.nb_questions} Q</span>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; flex-wrap:wrap;">
          <select class="input-field" style="margin:0; padding:4px 7px; font-size:0.78rem; font-weight:700;"
                  onchange="majStatutGrainSeance('${g.id}', this.value, ${g.refaire_autorise ? 'true' : 'false'})">
            <option value="ouvert" ${g.statut === 'ouvert' ? 'selected' : ''}>🔓 Ouvert (actif)</option>
            <option value="pause" ${g.statut === 'pause' ? 'selected' : ''}>⏸️ En pause</option>
            <option value="cloture" ${g.statut === 'cloture' ? 'selected' : ''}>✅ Clôturé</option>
          </select>
          <label style="font-size:0.75rem; font-weight:700; color:#334155; display:inline-flex; align-items:center; gap:4px; cursor:pointer; ${g.statut !== 'ouvert' ? 'opacity:0.5;' : ''}">
            <input type="checkbox" ${g.refaire_autorise ? 'checked' : ''} ${g.statut !== 'ouvert' ? 'disabled' : ''}
                   onchange="majStatutGrainSeance('${g.id}', '${g.statut}', this.checked)">
            🔄 Refaire
          </label>
        </div>
      </div>
    `;
  }).join('');
}

function rendreSuiviDirect(data) {
  if (!data || !data.seance) return;

  const titreEl = document.getElementById('liveDirectTitreSeance');
  if (titreEl) {
    titreEl.innerHTML = `📡 Suivi en direct — <strong>${data.seance.classe_nom}</strong> • ${data.seance.qcm_titre} <span class="badge-session" style="margin-left:6px;">${data.seance.code_session}</span>`;
  }

  const r = data.resume || {};
  const kpiEl = document.getElementById('liveDirectKpis');
  if (kpiEl) {
    kpiEl.innerHTML = `
      <div style="background:#f0f9ff; border:1px solid #bae6fd; border-radius:8px; padding:5px 8px; text-align:center;">
        <div style="font-size:0.66rem; color:#0369a1; font-weight:700; text-transform:uppercase; line-height:1.1;">Connectés</div>
        <div style="font-size:1.05rem; font-weight:800; line-height:1.2; color:#0f172a;">${r.connectes || 0} / ${r.effectif_total || 0}</div>
      </div>
      <div style="background:#f0fdf4; border:1px solid #bbf7d0; border-radius:8px; padding:5px 8px; text-align:center;">
        <div style="font-size:0.66rem; color:#15803d; font-weight:700; text-transform:uppercase; line-height:1.1;">Terminés / En cours</div>
        <div style="font-size:1.05rem; font-weight:800; line-height:1.2; color:#15803d;">${r.termines || 0} <span style="font-size:0.9rem; color:#0284c7;">(${r.en_cours || 0} en cours)</span></div>
      </div>
      <div style="background:#fefce8; border:1px solid #fef08a; border-radius:8px; padding:5px 8px; text-align:center;">
        <div style="font-size:0.66rem; color:#a16207; font-weight:700; text-transform:uppercase; line-height:1.1;">Moyenne provisoire</div>
        <div style="font-size:1.05rem; font-weight:800; line-height:1.2; color:#854d0e;">${r.moyenne_provisoire !== null ? r.moyenne_provisoire.toFixed(1) + ' / 20' : '—'}</div>
      </div>
      <div style="background:${(r.hors_ecran_actuel > 0 || r.total_alertes_sorties > 0) ? '#fef2f2' : '#f8fafc'}; border:1px solid ${(r.hors_ecran_actuel > 0 || r.total_alertes_sorties > 0) ? '#fecaca' : '#e2e8f0'}; border-radius:8px; padding:5px 8px; text-align:center;">
        <div style="font-size:0.66rem; color:#b91c1c; font-weight:700; text-transform:uppercase; line-height:1.1;">Sorties d'application</div>
        <div style="font-size:1.05rem; font-weight:800; line-height:1.2; color:${r.hors_ecran_actuel > 0 ? '#dc2626' : '#334155'};">
          ${r.hors_ecran_actuel > 0 ? `🚨 ${r.hors_ecran_actuel} dehors !` : `${r.total_alertes_sorties || 0} sortie(s)`}
        </div>
      </div>
    `;
  }

  rendrePanneauPilotageGrains(data);

  // Radar des questions
  const radarEl = document.getElementById('liveDirectRadarQuestions');
  if (radarEl && Array.isArray(data.stats_questions)) {
    radarEl.innerHTML = data.stats_questions.map(sq => {
      const taux = sq.repondus > 0 ? Math.round(((sq.justes + sq.partiels * 0.5) / sq.repondus) * 100) : null;
      const bg = taux === null ? '#f1f5f9' : (taux >= 70 ? '#dcfce7' : (taux >= 45 ? '#fef9c3' : '#fee2e2'));
      const color = taux === null ? '#64748b' : (taux >= 70 ? '#15803d' : (taux >= 45 ? '#a16207' : '#b91c1c'));
      return `
        <div style="background:${bg}; color:${color}; border:1px solid rgba(0,0,0,0.08); border-radius:6px; padding:5px 10px; font-size:0.78rem; font-weight:700;" title="${sq.titre}">
          Q${sq.numero} : ${taux !== null ? taux + '%' : '—'}
        </div>
      `;
    }).join('');
  }

  // Tri de la liste des élèves
  const critereTri = document.getElementById('selectTriSuiviDirect')?.value || 'nom';
  const eleves = [...(data.eleves || [])];

  if (critereTri === 'alertes') {
    eleves.sort((a, b) => (b.hors_ecran - a.hors_ecran) || (b.nb_sorties - a.nb_sorties) || a.nom.localeCompare(b.nom));
  } else if (critereTri === 'score_asc') {
    eleves.sort((a, b) => {
      const na = a.note_sur_20 !== null ? a.note_sur_20 : 999;
      const nb = b.note_sur_20 !== null ? b.note_sur_20 : 999;
      return na - nb;
    });
  } else if (critereTri === 'avancement') {
    eleves.sort((a, b) => (b.question_courante - a.question_courante));
  }

  const tbody = document.getElementById('tableSuiviDirectBody');
  if (!tbody) return;
  const scrollContainer = tbody.closest('div');
  const prevScrollTop = scrollContainer ? scrollContainer.scrollTop : 0;

  if (Number(data.seance.actif) === 0 && intervalSuiviDirect) { clearInterval(intervalSuiviDirect); intervalSuiviDirect = null; }
  const nbQ = data.seance.total_questions || 1;

  tbody.innerHTML = eleves.map(el => {
    const nbQEleve = el.total_questions || nbQ;
    let badgeStatut = `<span style="background:#f1f5f9; color:#64748b; padding:3px 8px; border-radius:99px; font-size:0.75rem; font-weight:700;">⚪ En attente</span>`;
    if (el.est_absent && el.statut === 'non_connecte') {
      badgeStatut = `<span style="background:#e2e8f0; color:#334155; padding:3px 8px; border-radius:99px; font-size:0.75rem; font-weight:800;">🚫 Absent</span>`;
    } else if (el.hors_ecran === 1 && el.statut === 'en_cours') {
      badgeStatut = `<span style="background:#dc2626; color:#ffffff; padding:3px 8px; border-radius:99px; font-size:0.75rem; font-weight:800; animation: pulse 1.2s infinite;">🚨 HORS ÉCRAN !</span>`;
    } else if (el.statut === 'termine') {
      badgeStatut = `<span style="background:#dcfce7; color:#15803d; padding:3px 8px; border-radius:99px; font-size:0.75rem; font-weight:700;">✅ Terminé</span>`;
    } else if (el.statut === 'en_cours') {
      badgeStatut = `<span style="background:#e0f2fe; color:#0369a1; padding:3px 8px; border-radius:99px; font-size:0.75rem; font-weight:700;">🔵 Q${Math.min(el.question_courante, nbQEleve)} / ${nbQEleve}</span>`;
    }

    let badgeSorties = `<span style="color:#94a3b8; font-size:0.78rem;">0</span>`;
    if (el.nb_sorties > 0) {
      badgeSorties = `<span style="background:#fee2e2; color:#b91c1c; border:1px solid #fca5a5; padding:2px 7px; border-radius:6px; font-size:0.75rem; font-weight:800;">⚠️ ${el.nb_sorties}x (${el.duree_sorties_sec}s)</span>`;
    }

    let pastillesHtml = '';
    if (data.grains_meta && data.grains_meta.est_parcours && Array.isArray(data.grains_meta.grains)) {
      pastillesHtml = '<div style="display:flex; gap:5px; flex-wrap:wrap;">';
      data.grains_meta.grains.forEach(g => {
        let ptsObt = 0;
        let ptsMax = 0;
        let nbRep = 0;
        for (let k = 0; k < g.nb_questions; k++) {
          const rep = Array.isArray(el.reponses) ? el.reponses[g.start_index + k] : null;
          if (rep && Number(rep.max) > 0) {
            ptsObt += Number(rep.score || 0);
            ptsMax += Number(rep.max || 0);
            nbRep++;
          }
        }
        let bgG = '#f1f5f9';
        let colG = '#64748b';
        let bordG = '#cbd5e1';
        let labelG = `G${g.numero}`;

        if (g.statut === 'pause' && nbRep === 0) {
          labelG = `G${g.numero} 🔒`;
        } else if (nbRep > 0 && ptsMax > 0) {
          const noteG = Math.round(((ptsObt / ptsMax) * 20) * 10) / 10;
          labelG = `G${g.numero} : ${noteG}/20`;
          if (noteG >= 14) { bgG = '#dcfce7'; colG = '#15803d'; bordG = '#86efac'; }
          else if (noteG >= 10) { bgG = '#fef9c3'; colG = '#854d0e'; bordG = '#fde047'; }
          else { bgG = '#fee2e2'; colG = '#b91c1c'; bordG = '#fca5a5'; }
        } else if (g.statut === 'ouvert') {
          bgG = '#e0f2fe'; colG = '#0369a1'; bordG = '#7dd3fc';
          labelG = `G${g.numero} : …`;
        }

        pastillesHtml += `<span title="${g.titre}" style="display:inline-flex; align-items:center; padding:3px 7px; border-radius:6px; background:${bgG}; color:${colG}; border:1px solid ${bordG}; font-size:0.73rem; font-weight:800; white-space:nowrap;">${labelG}</span>`;
      });
      pastillesHtml += '</div>';
    } else {
      pastillesHtml = '<div style="display:flex; gap:4px; flex-wrap:wrap;">';
      for (let i = 0; i < nbQEleve; i++) {
        const rep = Array.isArray(el.reponses) ? el.reponses[i] : null;
        let bgP = '#e2e8f0';
        let colP = '#475569';
        if (rep && rep.etat === 'juste') { bgP = '#22c55e'; colP = '#ffffff'; }
        else if (rep && rep.etat === 'partiel') { bgP = '#f59e0b'; colP = '#ffffff'; }
        else if (rep && rep.etat === 'faux') { bgP = '#ef4444'; colP = '#ffffff'; }

        pastillesHtml += `<span style="display:inline-flex; align-items:center; justify-content:center; width:24px; height:24px; border-radius:5px; background:${bgP}; color:${colP}; font-size:0.72rem; font-weight:800;">${i + 1}</span>`;
      }
      pastillesHtml += '</div>';
    }

    const noteTxt = el.note_sur_20 !== null
      ? `<strong style="color:${el.note_sur_20 >= 10 ? '#15803d' : '#dc2626'}; font-size:0.92rem;">${el.note_sur_20.toFixed(1)} / 20</strong>`
      : `<span style="color:#94a3b8;">—</span>`;

    const rowBg = (el.hors_ecran === 1 && el.statut === 'en_cours')
      ? 'background:#fef2f2;'
      : (el.est_absent ? 'background:#f8fafc; opacity:0.75;' : '');
    const disableAbsent = (el.statut === 'termine' || el.statut === 'en_cours') ? 'disabled title="Élève connecté"' : '';

    return `
      <tr style="${rowBg}">
        <td style="text-align:center;">
          <input type="checkbox" ${el.est_absent ? 'checked' : ''} ${disableAbsent}
                 onchange="toggleAbsentEleveSeance(${el.id}, this.checked)"
                 style="width:17px; height:17px; cursor:pointer; accent-color:#dc2626;">
        </td>
        <td><strong>${el.nom}</strong> ${el.prenom}${el.est_pap ? ` <span style="background:#fdf4ff; color:#7e22ce; border:1px solid #e9d5ff; padding:1px 6px; border-radius:6px; font-size:0.68rem; font-weight:800; vertical-align:middle;">PAP</span>` : ``}</td>
        <td style="text-align:center;">${badgeStatut}</td>
        <td>${pastillesHtml}</td>
        <td style="text-align:center;">${badgeSorties}</td>
          ${(() => { const n3 = calculerTroisNotesLigneDirect(el, data); return `<td style="text-align:center; font-size:0.76rem; font-weight:700; color:#0f172a;">${n3.apprentissage}</td><td style="text-align:center; font-size:0.76rem; font-weight:800; color:#854d0e;">${n3.provisoire}</td><td style="text-align:center; font-size:0.76rem; font-weight:700; color:#1d4ed8;">${n3.final}</td>`; })()}
        <td style="text-align:center;">
          ${(el.statut === 'termine' || el.statut === 'en_cours') ? `
            <button type="button" class="btn" style="background:#0284c7; padding:4px 8px; font-size:0.73rem; margin:0; white-space:nowrap;"
                    onclick="reproposerQcmEleveDirect(${el.id}, '${String(el.nom + ' ' + el.prenom).replace(/'/g, "\\'")}')"
                    title="Réinitialiser la copie et reproposer ce QCM à l'élève">
              🔄 Reproposer
            </button>
          ` : `<span style="color:#cbd5e1; font-size:0.75rem;">—</span>`}
        </td>
      </tr>
    `;
  }).join('');
  if (scrollContainer) scrollContainer.scrollTop = prevScrollTop;
}
async function reproposerQcmEleveDirect(eleveId, nomComplet) {
  if (!seanceSuiviDirectId) return;
  if (!confirm(`Reproposer ce QCM à ${nomComplet} ?\n\nSa copie actuelle (ou progression en cours) sera effacée et il pourra recommencer l'évaluation.`)) {
    return;
  }
  try {
    const res = await fetch('/api/suivi_direct', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: "reproposer_eleve",
        seance_id: seanceSuiviDirectId,
        eleve_id: eleveId
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      alert("Erreur : " + (data.error || "Impossible de reproposer le QCM."));
      return;
    }
    await rafraichirSuiviDirect(true);
    if (typeof chargerSeancesProf === 'function') chargerSeancesProf();
  } catch (e) {
    alert("Erreur réseau lors de la réinitialisation.");
  }
}

async function ouvrirCopiesSeanceDepuisPlanning(seanceId, classeId, ouvrirPronoteDirect = false) {
  const seance = (listeSeancesMemoire || []).find(item => String(item.id) === String(seanceId));
  const idClasseCible = classeId || (seance ? seance.classe_id : "");

  const selClasse = document.getElementById('filtreClasseSelect');
  const selSeance = document.getElementById('filtreSeanceSelect');

  // 1. Présélectionner IMMÉDIATEMENT la classe et la séance avant tout affichage
  if (selClasse) {
    if (selClasse.options.length <= 1 && Array.isArray(listeClassesMemoire) && listeClassesMemoire.length > 0) {
      selClasse.innerHTML = '<option value="">Toutes les classes</option>' +
        listeClassesMemoire.map(c => `<option value="${c.id}">${c.nom}</option>`).join('');
    }
    if (idClasseCible) selClasse.value = String(idClasseCible);
    if (!selClasse.value && seance && seance.classe_nom) {
      const optCl = Array.from(selClasse.options).find(o => o.text.trim().toLowerCase() === seance.classe_nom.trim().toLowerCase());
      if (optCl) selClasse.value = optCl.value;
    }
  }

  if (typeof mettreAJourOptionsSeancesSelonClasse === 'function') {
    mettreAJourOptionsSeancesSelonClasse();
  }

  if (selSeance && seanceId) {
    const existe = Array.from(selSeance.options).some(o => String(o.value) === String(seanceId));
    if (!existe) {
      const libelle = seance
        ? `${seance.code_session}${seance.qcm_titre ? ' — ' + seance.qcm_titre : ''}`
        : `Séance #${seanceId}`;
      selSeance.insertAdjacentHTML('beforeend', `<option value="${seanceId}">${libelle}</option>`);
    }
    selSeance.value = String(seanceId);
  }

  // 2. Afficher la rubrique (avec les filtres déjà en place, donc 0 rendu inutile des 750 copies)
  const hub = document.getElementById('vueHubProf');
  if (hub) hub.style.display = 'none';
  document.querySelectorAll('.rubrique-contenu-prof').forEach(el => el.style.display = 'none');
  const cible = document.getElementById('rubriqueResultats');
  if (cible) {
    cible.style.display = 'block';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  if (typeof marquerLienSidebarActif === 'function') marquerLienSidebarActif('rubriqueResultats');
  if (typeof fermerSidebarMobile === 'function') fermerSidebarMobile();

  // 3. Si les copies sont déjà en mémoire, filtrer instantanément (0 ms)
  const dejaEnMemoire = Array.isArray(memoireToutesLesNotes) && memoireToutesLesNotes.length > 0;
  if (dejaEnMemoire && typeof filtrerResultats === 'function') {
    filtrerResultats();
  }

  // 4. Synchroniser avec D1 (sans réafficher toutes les copies) puis re-filtrer la séance
  if (typeof chargerResultatsProf === 'function') {
    await chargerResultatsProf(true, seanceId);
    if (selSeance && seanceId) selSeance.value = String(seanceId);
    if (typeof filtrerResultats === 'function') filtrerResultats();
  }

  // 5. Ouvrir directement la modale Pronote si clic sur le bouton "📤 Pronote"
  if (ouvrirPronoteDirect && typeof ouvrirModalExportPronote === 'function') {
    await ouvrirModalExportPronote();
  }
}


function synchroniserFiltreClassesSeances() {
  const sel = document.getElementById('filtreSeancesClasse');
  if (!sel) return;
  const valeurActuelle = sel.value;
  const classesSource = Array.isArray(window.listeClassesMemoire) ? window.listeClassesMemoire : [];
  let optionsHtml = '<option value="">Toutes les classes</option>';
  if (classesSource.length > 0) {
    optionsHtml += classesSource.map(c => `<option value="${c.id}">${c.nom}</option>`).join('');
  } else {
    const vues = new Map();
    (listeSeancesMemoire || []).forEach(s => {
      if (s.classe_id && s.classe_nom && !vues.has(String(s.classe_id))) {
        vues.set(String(s.classe_id), s.classe_nom);
      }
    });
    optionsHtml += Array.from(vues.entries()).map(([id, nom]) => `<option value="${id}">${nom}</option>`).join('');
  }
  sel.innerHTML = optionsHtml;
  if (valeurActuelle && Array.from(sel.options).some(o => String(o.value) === String(valeurActuelle))) {
    sel.value = valeurActuelle;
  }
}

function afficherListeSeancesProf() {
  const tbody = document.getElementById('tableSeancesBody');
  if (!tbody) return;
  const filtreClasseId = document.getElementById('filtreSeancesClasse')?.value || '';
  const filtreStatut = document.getElementById('filtreSeancesStatut')?.value || 'toutes';

  const filtre = (listeSeancesMemoire || []).filter(s => {
    const okClasse = !filtreClasseId || String(s.classe_id) === String(filtreClasseId);
    const estCloturee = Number(s.actif) === 0;
    const okStatut = filtreStatut === 'toutes'
      || (filtreStatut === 'effectuees' && estCloturee)
      || (filtreStatut === 'actives' && !estCloturee);
    return okClasse && okStatut;
  });

  const compteur = document.getElementById('compteurFiltreSeances');
  if (compteur) {
    const nbEffectuees = filtre.filter(s => Number(s.actif) === 0).length;
    compteur.textContent = `${filtre.length} séance(s) affichée(s) dont ${nbEffectuees} effectuée(s)`;
  }

  tbody.innerHTML = filtre.length === 0
    ? "<tr><td colspan='7' style='text-align:center; color:#94a3b8; padding:14px;'>Aucune séance correspondante.</td></tr>"
    : filtre.map(s => `
        <tr>
          <td><span class="badge-session">${s.code_session}</span></td>
          <td>${s.qcm_titre}${Number(s.est_parcours_grains) === 1 ? ' <span class="badge" style="background:#ede9fe; color:#6d28d9; margin-left:4px;">🎓 Parcours</span>' : ''}</td>
          <td><strong>${s.classe_nom}</strong></td>
          <td>${s.date_seance ? `${s.date_seance} (${s.horaire_seance || ''})` : '-'}</td>
          <td style="text-align:center;">
            <span class="${s.actif ? 'badge-active' : 'badge-closed'}">${s.actif ? 'Active' : 'Effectuée (Clôturée)'}</span>
          </td>
          <td style="text-align:center;">${s.nb_copies || 0}</td>
          <td style="white-space:nowrap; text-align:center;">
            <div style="display:inline-flex; gap:5px; align-items:center; justify-content:center; flex-wrap:nowrap;">
              <button type="button" class="btn" style="background:#0284c7; margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="ouvrirSuiviDirectSeance(${s.id})">📡 Direct</button>
              <button type="button" class="btn btn-pdf" style="background:#4f46e5; margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="ouvrirCopiesSeanceDepuisPlanning(${s.id}, ${s.classe_id || 'null'}, false)">📋 Copies</button>
              <button type="button" class="btn btn-simu" style="margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="lancerSimulationSeance(${s.id})">🔍 Tester</button>
              <button type="button" class="btn btn-pdf" style="background:${s.actif ? '#eab308' : '#16a34a'}; margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="toggleEtatSeance(${s.id}, ${s.actif})">${s.actif ? '🔒 Fermer' : '🔓 Rouvrir'}</button>
              <button type="button" class="btn btn-danger" style="margin:0; padding:5px 9px; font-size:0.75rem; line-height:1.2; display:inline-flex; align-items:center; gap:4px; white-space:nowrap; height:28px;" onclick="supprimerSeance(${s.id}, '${s.code_session}')">🗑️ Suppr</button>
            </div>
          </td>
        </tr>
      `).join('');
}



function calculerTroisNotesLigneDirect(el, data) {
  if (!el) return { apprentissage: "—", provisoire: "—", final: "—" };
  if (el.est_absent || el.absent) return { apprentissage: "ABS", provisoire: "ABS", final: "ABS" };

  const fmt20 = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? `${Math.max(0, Math.min(20, n)).toFixed(1)}/20` : "—";
  };

  let appObt = 0, appMax = 0;
  let finalObt = 0, finalMax = 0;
  let hasGrainApp = false;
  let hasGrainFinal = false;

  const grains = (data && data.grains_meta && data.grains_meta.est_parcours && Array.isArray(data.grains_meta.grains))
    ? data.grains_meta.grains
    : [];
  const reps = Array.isArray(el.reponses) ? el.reponses : [];

  if (grains.length > 0 && reps.length > 0) {
    grains.forEach((g) => {
      const titreL = String(g.titre || g.id || "").toLowerCase();
      const estBonus = Boolean(g.est_bonus) || titreL.includes("bonus") || titreL.includes("aller plus loin");
      const estFinal = Boolean(g.est_evaluation_finale) || /évaluation\s+(finale|sommative)|qcm\s+final|test\s+final/.test(titreL);
      if (estBonus) return;

      let gObt = 0, gMax = 0, nbRep = 0;
      const start = Number(g.start_index) || 0;
      const nb = Number(g.nb_questions) || 0;
      for (let k = 0; k < nb; k++) {
        const rep = reps[start + k];
        if (rep && Number(rep.max) > 0) {
          gObt += Number(rep.score || 0);
          gMax += Number(rep.max || 0);
          nbRep++;
        }
      }
      if (nbRep > 0 && gMax > 0) {
        if (estFinal) {
          finalObt += gObt;
          finalMax += gMax;
          hasGrainFinal = true;
        } else {
          appObt += gObt;
          appMax += gMax;
          hasGrainApp = true;
        }
      }
    });
  }

  const noteApp = hasGrainApp
    ? (appObt / appMax) * 20
    : (Number.isFinite(Number(el.note_apprentissage)) ? Number(el.note_apprentissage) : null);

  const noteFinal = (el.note_qcm_final !== null && el.note_qcm_final !== undefined && Number.isFinite(Number(el.note_qcm_final)))
    ? Number(el.note_qcm_final)
    : ((el.note_eval_finale !== null && el.note_eval_finale !== undefined && Number.isFinite(Number(el.note_eval_finale)))
      ? Number(el.note_eval_finale)
      : (hasGrainFinal ? (finalObt / finalMax) * 20 : null));

  const scoreAct = Number(el.score_actuel);
  const scoreMax = Number(el.score_max_courant);
  const ratio20 = (Number.isFinite(scoreAct) && Number.isFinite(scoreMax) && scoreMax > 0)
    ? (scoreAct / scoreMax) * 20
    : null;

  const noteProv = (el.note_sur_20 !== null && el.note_sur_20 !== undefined && Number.isFinite(Number(el.note_sur_20)))
    ? Number(el.note_sur_20)
    : ((el.note_provisoire !== null && el.note_provisoire !== undefined && Number.isFinite(Number(el.note_provisoire)))
      ? Number(el.note_provisoire)
      : ratio20);

  return {
    apprentissage: fmt20(noteApp),
    provisoire: fmt20(noteProv),
    final: fmt20(noteFinal)
  };
}