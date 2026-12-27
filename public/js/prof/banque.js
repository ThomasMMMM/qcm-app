let listeBanqueQcmMemoire = [];

function parserQuestionClozeMoodle(enonceHtml, pointsDefaut) {
  // Détecte les balises Moodle Cloze : {1:MC:=Bonne~Fausse1~Fausse2} ou {1:MULTICHOICE:...} ou {1:SHORTANSWER:=Rep}
  const regexCloze = /\{(\d+)?\s*:\s*(MC|MCV|MCH|MULTICHOICE|MULTICHOICE_V|MULTICHOICE_H|SA|SHORTANSWER|MW|NUMERICAL|NM)\s*:\s*([^}]+)\}/gi;
  const sousEtapes = [];
  let match;
  let idx = 0;

  const htmlAvecPlaceholders = enonceHtml.replace(regexCloze, (fullMatch, poidsStr, subType, contenu) => {
    const poids = poidsStr ? parseFloat(poidsStr) : 1;
    const typeUpper = subType.toUpperCase();
    const isShort = (typeUpper === "SA" || typeUpper === "SHORTANSWER" || typeUpper === "MW" || typeUpper === "NUMERICAL" || typeUpper === "NM");

    const morceaux = contenu.split('~').map(s => s.trim()).filter(Boolean);
    const options = [];
    let bonneReponse = "";

    morceaux.forEach(m => {
      let estCorrect = false;
      let texteOpt = m;
      let feedbackOpt = "";

      if (texteOpt.startsWith('=')) {
        estCorrect = true;
        texteOpt = texteOpt.slice(1).trim();
      } else if (/^%100%/.test(texteOpt)) {
        estCorrect = true;
        texteOpt = texteOpt.replace(/^%100%/, '').trim();
      } else if (/^%\d+%/.test(texteOpt)) {
        texteOpt = texteOpt.replace(/^%\d+%/, '').trim();
      }

      if (texteOpt.includes('#')) {
        const parts = texteOpt.split('#');
        texteOpt = parts[0].trim();
        feedbackOpt = parts.slice(1).join('#').trim();
      }

      if (estCorrect && !bonneReponse) bonneReponse = texteOpt;
      options.push({ text: texteOpt, correct: estCorrect, feedback: feedbackOpt });
    });

    if (!bonneReponse && options.length > 0) {
      bonneReponse = options[0].text;
      options[0].correct = true;
    }

    const token = `[[CLOZE_STEP_${idx}]]`;
    sousEtapes.push({
      index: idx,
      mode: isShort ? "text" : "select",
      poids,
      bonne_reponse: bonneReponse,
      options
    });
    idx++;
    return token;
  });

  if (sousEtapes.length === 0) return null;

  const totalPoids = sousEtapes.reduce((acc, s) => acc + (s.poids || 1), 0);
  return {
    type: "cloze",
    enonce_template: htmlAvecPlaceholders,
    etapes: sousEtapes,
    points: pointsDefaut || totalPoids || 1
  };
}

function alimenterSelectMatieresBanque() {
  const selMatParcours = document.getElementById('selectParcoursMatiereImport');
  if (selMatParcours) {
    const valP = selMatParcours.value;
    const matsP = (typeof listeMatieresMemoire !== 'undefined') ? listeMatieresMemoire : [];
    selMatParcours.innerHTML = '<option value="">-- Aucune matière --</option>' +
      matsP.map(m => `<option value="${m.id}">${m.nom}</option>`).join('');
    if (valP) selMatParcours.value = valP;
  }
  const selMat = document.getElementById('selectBanqueMatiereImport');
  if (!selMat) return;
  const matieres = (typeof listeMatieresMemoire !== 'undefined') ? listeMatieresMemoire : [];
  const valActuelle = selMat.value;
  selMat.innerHTML = '<option value="">-- Aucune matière --</option>' +
    matieres.map(m => `<option value="${m.id}">${m.nom}</option>`).join('');
  if (valActuelle) selMat.value = valActuelle;
  majSelectCompetencesImport();
}

function majSelectCompetencesImport() {
  const selMat = document.getElementById('selectBanqueMatiereImport');
  const selComp = document.getElementById('selectBanqueCompetenceImport');
  if (!selMat || !selComp) return;

  const matId = selMat.value;
  if (!matId) {
    selComp.innerHTML = '<option value="">-- Sélectionner une matière d\'abord --</option>';
    return;
  }

  const matieres = (typeof listeMatieresMemoire !== 'undefined') ? listeMatieresMemoire : [];
  const mat = matieres.find(m => String(m.id) === String(matId));
  const comps = (mat && Array.isArray(mat.competences)) ? mat.competences : [];

  selComp.innerHTML = '<option value="">-- Aucune compétence ciblée --</option>' +
    comps.map(c => `<option value="${c.code}">${c.code} — ${c.libelle}</option>`).join('');
}

async function renommerQcmBanque(qcmId) {
  const q = listeBanqueQcmMemoire.find(item => Number(item.id) === Number(qcmId));
  if (!q) return;
  const nouveauTitre = prompt("Nouveau titre du QCM :", q.titre || "");
  if (nouveauTitre === null) return;
  const titreNettoye = nouveauTitre.trim();
  if (!titreNettoye || titreNettoye === q.titre) return;

  try {
    const res = await fetch('/api/banque', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: "update_titre",
        qcm_id: qcmId,
        titre: titreNettoye
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      alert("Erreur lors du renommage : " + (data.error || "Erreur serveur"));
      return;
    }
    q.titre = titreNettoye;
    afficherTableauBanqueQcm();
    const selQcm = document.getElementById('selectSeanceQcm');
    if (selQcm) {
      const valSel = selQcm.value;
      selQcm.innerHTML = listeBanqueQcmMemoire.map(item => '<option value="' + item.id + '">' + item.titre + '</option>').join('');
      if (valSel) selQcm.value = valSel;
    }
    if (typeof chargerSeancesProf === 'function') chargerSeancesProf();
  } catch (e) {
    alert("Erreur réseau lors du renommage.");
  }
}

async function modifierFicheLieeQcmInline(qcmId, nouvelleFicheId) {
  try {
    await fetch('/api/banque', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: "update_fiche_liee",
        qcm_id: qcmId,
        fiche_id: nouvelleFicheId || null
      })
    });
    const q = listeBanqueQcmMemoire.find(item => Number(item.id) === Number(qcmId));
    if (q) {
      q.fiche_id = nouvelleFicheId ? parseInt(nouvelleFicheId, 10) : null;
    }
    afficherTableauBanqueQcm();
    if (typeof afficherTableauFiches === 'function') afficherTableauFiches();
  } catch (e) {}
}

async function modifierCompetenceQcmInline(qcmId, nouvelleMatiereId, nouvelleCompCode) {
  try {
    await fetch('/api/banque', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: "update_competence",
        qcm_id: qcmId,
        matiere_id: nouvelleMatiereId || null,
        competence_code: nouvelleCompCode || null
      })
    });
    const q = listeBanqueQcmMemoire.find(item => Number(item.id) === Number(qcmId));
    if (q) {
      q.matiere_id = nouvelleMatiereId ? parseInt(nouvelleMatiereId, 10) : null;
      q.competence_code = nouvelleCompCode || null;
    }
    afficherTableauBanqueQcm();
  } catch (e) {}
}

function afficherTableauBanqueQcm() {
  const tbody = document.getElementById('tableBanqueQcmBody');
  const tbodyParcours = document.getElementById('tableBanqueParcoursBody');
  if (!tbody && !tbodyParcours) return;

  const matieres = (typeof listeMatieresMemoire !== 'undefined') ? listeMatieresMemoire : [];
  const fiches = (typeof listeFichesMemoire !== 'undefined') ? listeFichesMemoire : [];

  const genererLigneBanque = (q) => {
      const mat = matieres.find(m => Number(m.id) === Number(q.matiere_id));
      const comps = (mat && Array.isArray(mat.competences)) ? mat.competences : [];

      const optionsMat = '<option value="">Matière...</option>' +
        matieres.map(m => `<option value="${m.id}" ${Number(m.id) === Number(q.matiere_id) ? 'selected' : ''}>${m.nom}</option>`).join('');

      const optionsComp = '<option value="">Compétence...</option>' +
        comps.map(c => `<option value="${c.code}" ${String(c.code) === String(q.competence_code || '') ? 'selected' : ''}>${c.code} — ${c.libelle}</option>`).join('');

      const fichesTriees = [...fiches].sort((a, b) => {
        const aMatch = q.matiere_id && Number(a.matiere_id) === Number(q.matiere_id) ? 0 : 1;
        const bMatch = q.matiere_id && Number(b.matiere_id) === Number(q.matiere_id) ? 0 : 1;
        if (aMatch !== bMatch) return aMatch - bMatch;
        return String(a.titre || '').localeCompare(String(b.titre || ''));
      });
      const optionsFiches = '<option value="">— Aucune fiche —</option>' +
        fichesTriees.map(f => `<option value="${f.id}" ${Number(f.id) === Number(q.fiche_id) ? 'selected' : ''}>${f.matiere_nom ? '[' + f.matiere_nom + '] ' : ''}${f.titre}</option>`).join('');

      return `
        <tr>
          <td>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <strong>${q.titre}</strong>${Number(q.est_parcours_grains) === 1 ? ' <span class="badge" style="background:#ede9fe; color:#6d28d9; white-space:nowrap;">🎓 Parcours en grains</span>' : ''}
              ${q.document_html ? '<span class="badge" style="background:#e0f2fe; color:#0369a1; white-space:nowrap;">📄 Doc inclus</span>' : ''}
            </div>
          </td>
          <td>
            <div style="display:flex; gap:5px; flex-wrap:nowrap; align-items:center;">
              <select class="input-field" style="margin:0; padding:4px 6px; font-size:0.78rem; width:125px;" onchange="modifierCompetenceQcmInline(${q.id}, this.value, '')">
                ${optionsMat}
              </select>
              <select class="input-field" style="margin:0; padding:4px 6px; font-size:0.78rem; width:130px;" ${!q.matiere_id ? 'disabled' : ''} onchange="modifierCompetenceQcmInline(${q.id}, '${q.matiere_id || ''}', this.value)">
                ${optionsComp}
              </select>
            </div>
          </td>
          <td>
            <div style="display:flex; gap:4px; align-items:center;">
              <select class="input-field" style="margin:0; padding:4px 6px; font-size:0.78rem; flex:1; min-width:140px;" onchange="modifierFicheLieeQcmInline(${q.id}, this.value)">
                ${optionsFiches}
              </select>
              ${q.fiche_id ? `<button type="button" class="btn btn-simu" style="padding:4px 7px; font-size:0.74rem;" onclick="previsualiserFiche(${q.fiche_id})" title="Aperçu de la fiche liée">👁️</button>` : ''}
            </div>
          </td>
          <td style="text-align:center;">${new Date(q.date_creation).toLocaleDateString()}</td>
          <td style="text-align:center; white-space:nowrap;">
            <div style="display:inline-flex; gap:5px; justify-content:center; align-items:center; flex-wrap:nowrap;">
              <button type="button" class="btn" style="background:#0284c7; padding:4px 8px; font-size:0.75rem; white-space:nowrap;" onclick="ouvrirModaleEditionQcm(${q.id})" title="Modifier le titre, le support ou les questions">✏️ Modifier</button>
          <button type="button" class="btn" style="background:#0f766e; padding:4px 8px; font-size:0.75rem; white-space:nowrap;" onclick="ouvrirModalLienModuleProgression(${q.id})" title="Lier à un module de progression">🗺️ Module</button>
              <button type="button" class="btn btn-simu" style="padding:4px 8px; font-size:0.75rem; white-space:nowrap;" onclick="lancerSimulationBanque(${q.id})">🔍 Tester</button>
              <button type="button" class="btn btn-danger" style="padding:4px 8px; font-size:0.75rem; white-space:nowrap;" onclick="supprimerQcmBanque(${q.id})">Suppr</button>
            </div>
          </td>
        </tr>
      `;
    };

  const listeQcmClassiques = listeBanqueQcmMemoire.filter(q => Number(q.est_parcours_grains) !== 1);
  const listeParcours = listeBanqueQcmMemoire.filter(q => Number(q.est_parcours_grains) === 1);

  if (tbody) {
    tbody.innerHTML = listeQcmClassiques.length === 0
      ? "<tr><td colspan='5' style='text-align:center; color:#94a3b8; padding:14px;'>Aucun QCM enregistré.</td></tr>"
      : listeQcmClassiques.map(genererLigneBanque).join('');
  }

  if (tbodyParcours) {
    tbodyParcours.innerHTML = listeParcours.length === 0
      ? "<tr><td colspan='5' style='text-align:center; color:#94a3b8; padding:14px;'>Aucun parcours en grains enregistré. Importez un fichier JSON v2 ci-dessus.</td></tr>"
      : listeParcours.map(genererLigneBanque).join('');
  }

  if (typeof actualiserCompteursTuiles === 'function') actualiserCompteursTuiles();
}

async function chargerBanqueProf() {
  if (!currentProf) return;
  try {
    if ((!Array.isArray(listeFichesMemoire) || listeFichesMemoire.length === 0) && typeof chargerFichesProf === 'function') {
      await chargerFichesProf();
    }
    const res = await fetch('/api/banque?prof_id=' + currentProf.id + '&t=' + Date.now(), { cache: "no-store" });
    listeBanqueQcmMemoire = await res.json();

    alimenterSelectMatieresBanque();
    afficherTableauBanqueQcm();

    const selQcm = document.getElementById('selectSeanceQcm');
    if (selQcm) selQcm.innerHTML = listeBanqueQcmMemoire.map(q => '<option value="' + q.id + '">' + q.titre + '</option>').join('');
  } catch (e) {}
}

function importerFichierHtmlDoc(input) {
  const file = input.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    const fullContent = e.target.result;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(fullContent, 'text/html');
      const bodyHtml = (doc.body && doc.body.innerHTML.trim().length > 0) ? doc.body.innerHTML.trim() : fullContent.trim();
      document.getElementById('documentHtmlInput').value = bodyHtml;
      alert('✓ Fichier "' + file.name + '" importé avec succès dans le document ressource !');
    } catch (err) {
      document.getElementById('documentHtmlInput').value = fullContent.trim();
      alert('✓ Fichier "' + file.name + '" importé !');
    }
  };
  reader.readAsText(file, "UTF-8");
  input.value = "";
}

function convertirImageEtInsererHtml(input) {
  const file = input.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    const base64Data = e.target.result;
    const tagImg = '\n<img src="' + base64Data + '" alt="Ressource" style="max-width:100%; height:auto; border-radius:6px; margin:10px 0; border:1px solid #cbd5e1; display:block;">\n';
    const textarea = document.getElementById('documentHtmlInput');
    if (textarea) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      textarea.value = textarea.value.substring(0, start) + tagImg + textarea.value.substring(end);
      alert("Image convertie en Base64 et insérée dans le HTML !");
    }
  };
  reader.readAsDataURL(file);
  input.value = "";
}

async function lierFicheAuQcm(select) {
  const ficheId = select.value;
  if (!ficheId) return;
  try {
    const res = await fetch('/api/fiches?fiche_id=' + ficheId);
    const f = await res.json();
    if (f && f.contenu_html) {
      document.getElementById('documentHtmlInput').value = f.contenu_html;
      if (f.matiere_id) {
        const selMat = document.getElementById('selectBanqueMatiereImport');
        if (selMat) {
          selMat.value = f.matiere_id;
          majSelectCompetencesImport();
        }
      }
      alert('✓ Contenu de la fiche "' + f.titre + '" injecté en tant que Document Ressource du QCM !');
    }
  } catch (e) {}
}

function normaliserQuestionDepuisJsonV2(qBrute) {
  const type = String(qBrute.type || "multichoice").toLowerCase();
  const points = Number(qBrute.points) || 1;
  const competence_code = qBrute.competence_code ? String(qBrute.competence_code).trim().toUpperCase() : "C1";
  const est_essentielle = qBrute.est_essentielle !== false;
  const indice_etayage = String(qBrute.indice_etayage || "").trim();
  const feedback_erreur = String(qBrute.feedback_erreur || qBrute.generalFeedback || "").trim();
  const enonce = String(qBrute.enonce || "").trim();
  const title = String(qBrute.title || qBrute.titre || "").trim();

  if (type === "multichoice") {
    const single = qBrute.single !== false;
    const rawOpts = Array.isArray(qBrute.options) ? qBrute.options : (Array.isArray(qBrute.answers) ? qBrute.answers : []);
    const answers = rawOpts.map(o => ({
      text: String(o.texte ?? o.text ?? "").trim(),
      fraction: Number(o.fraction) || 0,
      feedback: String(o.feedback || "").trim()
    })).filter(o => o.text !== "");
    return { type: "multichoice", title, enonce, points, single, competence_code, est_essentielle, indice_etayage, generalFeedback: feedback_erreur, answers };
  }

  if (type === "matching") {
    const rawPaires = Array.isArray(qBrute.paires) ? qBrute.paires : (Array.isArray(qBrute.subquestions) ? qBrute.subquestions : []);
    const subquestions = rawPaires.map(p => ({
      question: String(p.item ?? p.question ?? "").trim(),
      answer: String(p.cible ?? p.answer ?? "").trim()
    })).filter(p => p.question && p.answer);
    return { type: "matching", title, enonce, points, competence_code, est_essentielle, indice_etayage, generalFeedback: feedback_erreur, subquestions };
  }

  if (type === "cloze") {
    const parsed = parserQuestionClozeMoodle(enonce, points);
    if (!parsed) return null;
    return {
      type: "cloze",
      title,
      enonce,
      enonce_template: parsed.enonce_template,
      etapes: parsed.etapes,
      points: parsed.points,
      competence_code,
      est_essentielle,
      indice_etayage,
      generalFeedback: feedback_erreur
    };
  }

  if (type === "ordering") {
    const rawEtapes = Array.isArray(qBrute.etapes) ? qBrute.etapes : (Array.isArray(qBrute.items) ? qBrute.items : []);
    let ordreIdx = 1;
    const items = rawEtapes.map((et, i) => {
      const isDistracteur = Boolean(et.est_intrus ?? et.distracteur);
      const txt = String(et.texte ?? et.text ?? "").trim();
      if (!txt) return null;
      return {
        id: i,
        text: txt,
        ordre: isDistracteur ? 0 : ordreIdx++,
        distracteur: isDistracteur,
        feedback: String(et.feedback || "").trim()
      };
    }).filter(Boolean);
    return { type: "ordering", title, enonce, points, competence_code, est_essentielle, indice_etayage, generalFeedback: feedback_erreur, items };
  }

  return null;
}

function normaliserParcoursJsonV2(rawObj, nomFichier) {
  if (!rawObj || Number(rawObj.version) !== 2 || rawObj.type !== "parcours_grains" || !Array.isArray(rawObj.grains)) {
    return null;
  }
  const titre = String(rawObj.titre || nomFichier.replace(/\.[^/.]+$/, "")).trim();
  const params = rawObj.parametres || {};
  const parametres = {
    mode_defaut: params.mode_defaut === "evaluation" ? "evaluation" : "apprentissage",
    seuil_reussite_grain: Number.isFinite(Number(params.seuil_reussite_grain)) ? Number(params.seuil_reussite_grain) : 70,
    autoriser_second_essai: params.autoriser_second_essai !== false,
    coeff_second_essai: Number(params.coeff_second_essai) === 0.5 ? 0.5 : 1.0,
    notation_par_grain: true,
    noter_uniquement_grains_actifs: true,
    notation_sur: 20
  };

  const grains = rawObj.grains.map((g, gIdx) => {
    const questionsNorm = (Array.isArray(g.questions) ? g.questions : [])
      .map(normaliserQuestionDepuisJsonV2)
      .filter(Boolean);

    let amorceNorm = null;
    if (g.amorce && g.amorce.enonce && Array.isArray(g.amorce.options) && g.amorce.options.length >= 2) {
      amorceNorm = {
        enonce: String(g.amorce.enonce).trim(),
        options: g.amorce.options.map(o => String(o).trim()),
        correct: Number(g.amorce.correct) || 0,
        explication: String(g.amorce.explication || "").trim()
      };
    }

    return {
      id: String(g.id || `grain_${gIdx + 1}`).trim(),
      titre: String(g.titre || `Grain ${gIdx + 1}`).trim(),
      statut_initial: ["ouvert", "pause", "cloture"].includes(g.statut_initial) ? g.statut_initial : (gIdx === 0 ? "ouvert" : "pause"),
      refaire_autorise: g.refaire_autorise !== false,
      amorce: amorceNorm,
      capsule_html: String(g.capsule_html || "").trim(),
      questions: questionsNorm,
      synthese_flash: String(g.synthese_flash || "").trim()
    };
  }).filter(g => g.questions.length > 0);

  if (grains.length === 0) return null;

  return {
    version: 2,
    type: "parcours_grains",
    titre,
    matiere_suggeree: String(rawObj.matiere_suggeree || "").trim(),
    niveau: String(rawObj.niveau || "").trim(),
    introduction: rawObj.introduction || null,
    parametres,
    grains
  };
}

async function importerDansBanque() {
  const fileInput = document.getElementById('xmlBanqueInput');
  const file = fileInput.files[0];
  if (!file) { alert("Veuillez sélectionner un fichier XML Pronote ou un fichier Cours JSON v2."); return; }

  const text = await file.text();
  const estJson = file.name.toLowerCase().endsWith('.json') || text.trim().startsWith('{');

  // ==================== CAS 1 : COURS EN GRAINS JSON V2 ====================
  if (estJson) {
    let parsedJson = null;
    try {
      parsedJson = JSON.parse(text);
    } catch (e) {
      alert("Le fichier JSON est invalide (erreur de syntaxe) : " + e.message);
      return;
    }

    const parcours = normaliserParcoursJsonV2(parsedJson, file.name);
    if (!parcours) {
      alert("Ce fichier JSON ne correspond pas au schéma attendu (version: 2, type: 'parcours_grains', grains: [...]).");
      return;
    }

    let matiereId = document.getElementById('selectBanqueMatiereImport')?.value || null;
    if (!matiereId && parcours.matiere_suggeree && Array.isArray(listeMatieresMemoire)) {
      const matMatch = listeMatieresMemoire.find(m => m.nom.toLowerCase().includes(parcours.matiere_suggeree.toLowerCase().slice(0, 10)));
      if (matMatch) matiereId = matMatch.id;
    }

    // Assemblage automatique d'un document ressource global si l'utilisateur n'en a pas saisi un
    let docHtml = document.getElementById('documentHtmlInput').value.trim() || null;
    if (!docHtml) {
      docHtml = parcours.grains.map(g => `
        <section style="margin-bottom:18px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
          ${g.capsule_html}
          ${g.synthese_flash ? `<p style="background:#f0f9ff; border-left:4px solid #0284c7; padding:8px 12px; border-radius:6px; margin-top:8px;"><strong>💡 ${g.synthese_flash}</strong></p>` : ''}
        </section>
      `).join('');
    }

    const totalQuestions = parcours.grains.reduce((acc, g) => acc + g.questions.length, 0);
    const res = await fetch('/api/banque', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        titre: parcours.titre,
        questions: parcours,
        prof_id: currentProf.id,
        document_html: docHtml,
        matiere_id: matiereId,
        competence_code: document.getElementById('selectBanqueCompetenceImport')?.value || null,
        fiche_id: document.getElementById('selectFichePourQcm')?.value || null
      })
    });

    if (res.ok) {
      alert(`✓ Parcours d'apprentissage "${parcours.titre}" importé (${parcours.grains.length} grains, ${totalQuestions} questions) !`);
      fileInput.value = "";
      document.getElementById('documentHtmlInput').value = "";
      chargerBanqueProf();
    } else {
      alert("Erreur lors de l'enregistrement du parcours dans la banque.");
    }
    return;
  }

  // ==================== CAS 2 : XML PRONOTE / MOODLE V1 ====================
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(text, "text/xml");

  let titreQcm = file.name.replace(/\.[^/.]+$/, "");
  const catTextNode = xmlDoc.querySelector('question[type="category"] text');
  if (catTextNode && catTextNode.textContent) {
    let brut = catTextNode.textContent.trim();
    const matchName = brut.match(/<name>([^<]+)<\/name>/i);
    if (matchName && matchName[1]) {
      titreQcm = matchName[1].trim();
    } else if (!brut.startsWith('<') && brut.length > 0) {
      titreQcm = brut.replace(/^\$course\$\/(?:[^/]+\/)*/i, '').trim() || brut;
    }
  }

  const questionsNodes = xmlDoc.querySelectorAll('question:not([type="category"])');
  const questions = [];

  questionsNodes.forEach(qn => {
    const type = qn.getAttribute("type");
    const nameNode = qn.querySelector('name text');
    const questionTextNode = qn.querySelector('questiontext text');
    const defaultGradeNode = qn.querySelector('defaultgrade');
    const generalFeedbackNode = qn.querySelector('generalfeedback text');

    const title = nameNode ? nameNode.textContent.trim() : "";
    const enonce = questionTextNode ? questionTextNode.textContent.trim() : "";
    const points = defaultGradeNode ? parseFloat(defaultGradeNode.textContent) : 1;
    const generalFeedback = generalFeedbackNode ? generalFeedbackNode.textContent.trim() : "";

    if (type === "multichoice") {
      const single = qn.querySelector('single') ? qn.querySelector('single').textContent.trim() === 'true' : true;
      const answersNodes = qn.querySelectorAll('answer');
      const answers = [];
      answersNodes.forEach(an => {
        const fraction = parseFloat(an.getAttribute("fraction")) || 0;
        const textAns = an.querySelector('text') ? an.querySelector('text').textContent.trim() : "";
        const fbAns = an.querySelector('feedback text') ? an.querySelector('feedback text').textContent.trim() : "";
        answers.push({ text: textAns, fraction, feedback: fbAns });
      });
      questions.push({ type, title, enonce, points, single, generalFeedback, answers });
    } else if (type === "matching") {
      const subqNodes = qn.querySelectorAll('subquestion');
      const subquestions = [];
      subqNodes.forEach(sq => {
        const sqText = sq.querySelector('text') ? sq.querySelector('text').textContent.trim() : "";
        const ansText = sq.querySelector('answer text') ? sq.querySelector('answer text').textContent.trim() : "";
        if (sqText && ansText) subquestions.push({ question: sqText, answer: ansText });
      });
      questions.push({ type, title, enonce, points, generalFeedback, subquestions });
    } else if (type === "cloze") {
      const parsedCloze = parserQuestionClozeMoodle(enonce, points);
      if (parsedCloze) {
        questions.push({
          type: "cloze",
          title,
          enonce: enonce,
          enonce_template: parsedCloze.enonce_template,
          etapes: parsedCloze.etapes,
          points: parsedCloze.points,
          generalFeedback
        });
      }
    } else if (type === "ordering") {
      const answersNodes = qn.querySelectorAll('answer');
      const items = [];
      let ordreIdx = 1;
      answersNodes.forEach(an => {
        const fraction = parseFloat(an.getAttribute("fraction")) || 0;
        const textAns = an.querySelector('text') ? an.querySelector('text').textContent.trim() : "";
        const fbAns = an.querySelector('feedback text') ? an.querySelector('feedback text').textContent.trim() : "";
        if (textAns) {
          const isDistracteur = fraction <= 0;
          items.push({
            id: items.length,
            text: textAns,
            ordre: isDistracteur ? 0 : ordreIdx++,
            distracteur: isDistracteur,
            feedback: fbAns
          });
        }
      });
      if (items.length >= 2) {
        questions.push({ type: "ordering", title, enonce, points, generalFeedback, items });
      }
    }
  });

  if (questions.length === 0) {
    alert("Aucune question valide trouvée dans ce fichier XML Pronote.");
    return;
  }

  const docHtml = document.getElementById('documentHtmlInput').value.trim() || null;
  const matiereId = document.getElementById('selectBanqueMatiereImport')?.value || null;
  const competenceCode = document.getElementById('selectBanqueCompetenceImport')?.value || null;

  const res = await fetch('/api/banque', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      titre: titreQcm,
      questions,
      prof_id: currentProf.id,
      document_html: docHtml,
      matiere_id: matiereId,
      competence_code: competenceCode,
      fiche_id: document.getElementById('selectFichePourQcm')?.value || null
    })
  });

  if (res.ok) {
    alert('✓ QCM "' + titreQcm + '" importé avec succès (' + questions.length + ' questions) !');
    fileInput.value = "";
    document.getElementById('documentHtmlInput').value = "";
    chargerBanqueProf();
  } else {
    alert("Erreur lors de l'enregistrement dans la banque.");
  }
}

async function supprimerQcmBanque(qcmId) {
  if (!confirm("Voulez-vous vraiment supprimer ce QCM de votre banque ?\n\n(Les éventuelles séances de test associées seront également nettoyées.)")) return;
  try {
    const res = await fetch('/api/banque?qcm_id=' + qcmId, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      alert("Impossible de supprimer ce QCM : " + (data.error || "Erreur serveur"));
      return;
    }
    listeBanqueQcmMemoire = listeBanqueQcmMemoire.filter(q => Number(q.id) !== Number(qcmId));
    afficherTableauBanqueQcm();
    await chargerBanqueProf();
    if (typeof chargerSeancesProf === 'function') chargerSeancesProf();
  } catch (e) {
    alert("Erreur réseau lors de la suppression du QCM.");
  }
}


let qcmEnCoursEdition = null;

function echapperHtmlAttr(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function genererHtmlCarteQuestionEdition(q, keyPrefix, numeroAffiche, isGrainMode) {
  const typeLabel = q.type === 'multichoice' ? (q.single ? 'QCM (choix unique)' : 'QCM (choix multiples)')
    : q.type === 'matching' ? 'Appariement'
    : q.type === 'cloze' ? 'Texte à trous'
    : q.type === 'ordering' ? 'Mise en ordre'
    : q.type;

  const compActuelle = String(q.competence_code || 'C1').toUpperCase();
  const optionsComp = ['C1', 'C2', 'C3', 'C4', 'C5'].map(c =>
    `<option value="${c}" ${compActuelle === c ? 'selected' : ''}>${c}</option>`
  ).join('');

  let blocReponses = '';
  if (q.type === 'multichoice' && Array.isArray(q.answers)) {
    blocReponses = `
      <div style="margin-top:8px; display:flex; flex-direction:column; gap:6px;">
        <span style="font-size:0.78rem; font-weight:700; color:#475569;">Propositions (cochez les bonnes réponses) :</span>
        ${q.answers.map((a, aIdx) => `
          <div style="display:flex; gap:6px; align-items:center;">
            <input type="checkbox" class="edit-q-ans-ok" data-key="${keyPrefix}" data-a="${aIdx}" ${Number(a.fraction) > 0 ? 'checked' : ''} title="Réponse correcte">
            <input type="text" class="input-field edit-q-ans-text" data-key="${keyPrefix}" data-a="${aIdx}" value="${echapperHtmlAttr(a.text)}" style="margin:0; padding:5px 8px; font-size:0.84rem; flex:1;">
          </div>
        `).join('')}
      </div>
    `;
  } else if (q.type === 'matching' && Array.isArray(q.subquestions)) {
    blocReponses = `
      <div style="margin-top:8px; display:flex; flex-direction:column; gap:6px;">
        <span style="font-size:0.78rem; font-weight:700; color:#475569;">Paires à associer :</span>
        ${q.subquestions.map((sq, sIdx) => `
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px;">
            <input type="text" class="input-field edit-q-match-q" data-key="${keyPrefix}" data-s="${sIdx}" value="${echapperHtmlAttr(sq.question)}" style="margin:0; padding:5px 8px; font-size:0.84rem;">
            <input type="text" class="input-field edit-q-match-a" data-key="${keyPrefix}" data-s="${sIdx}" value="${echapperHtmlAttr(sq.answer)}" style="margin:0; padding:5px 8px; font-size:0.84rem;">
          </div>
        `).join('')}
      </div>
    `;
  } else if (q.type === 'ordering' && Array.isArray(q.items)) {
    blocReponses = `
      <div style="margin-top:8px; display:flex; flex-direction:column; gap:6px;">
        <span style="font-size:0.78rem; font-weight:700; color:#475569;">Étapes (ordre chronologique puis intrus) :</span>
        ${q.items.map((it, iIdx) => `
          <div style="display:flex; gap:6px; align-items:center;">
            <span style="font-size:0.76rem; color:${it.distracteur ? '#dc2626' : '#64748b'}; width:48px; font-weight:700;">${it.distracteur ? 'Intrus' : '#' + (iIdx + 1)}</span>
            <input type="text" class="input-field edit-q-ord-text" data-key="${keyPrefix}" data-i="${iIdx}" value="${echapperHtmlAttr(it.text)}" style="margin:0; padding:5px 8px; font-size:0.84rem; flex:1;">
          </div>
        `).join('')}
      </div>
    `;
  }

  return `
    <div style="border:1px solid #cbd5e1; border-radius:8px; padding:11px; background:#ffffff; margin-top:8px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
        <span style="font-weight:700; color:var(--pronote-blue); font-size:0.86rem;">Question ${numeroAffiche} <span class="badge" style="margin-left:4px;">${typeLabel}</span></span>
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
          ${isGrainMode ? `
            <label style="font-size:0.78rem; font-weight:700; color:#7c3aed; display:inline-flex; align-items:center; gap:4px; cursor:pointer;" title="Conserver cette question pour les élèves bénéficiant d'un PAP">
              <input type="checkbox" class="edit-q-essentielle" data-key="${keyPrefix}" ${q.est_essentielle !== false ? 'checked' : ''}>
              ⭐ Essentielle (PAP)
            </label>
            <div style="display:flex; align-items:center; gap:4px;">
              <label style="font-size:0.78rem; color:#475569;">Comp. :</label>
              <select class="input-field edit-q-comp" data-key="${keyPrefix}" style="margin:0; padding:3px 6px; font-size:0.8rem;">${optionsComp}</select>
            </div>
          ` : ''}
          <div style="display:flex; align-items:center; gap:4px;">
            <label style="font-size:0.78rem; color:#475569;">Points :</label>
            <input type="number" step="0.5" min="0.5" class="input-field edit-q-points" data-key="${keyPrefix}" value="${q.points || 1}" style="margin:0; padding:3px 6px; width:60px; font-size:0.82rem;">
          </div>
        </div>
      </div>
      <div style="margin-bottom:6px;">
        <input type="text" class="input-field edit-q-title" data-key="${keyPrefix}" value="${echapperHtmlAttr(q.title)}" placeholder="Titre court (optionnel)" style="margin:0; padding:5px 8px; font-size:0.82rem; width:100%; box-sizing:border-box;">
      </div>
      <div>
        <textarea class="input-field edit-q-enonce" data-key="${keyPrefix}" rows="2" placeholder="Énoncé de la question" style="margin:0; padding:6px 8px; font-size:0.84rem; width:100%; box-sizing:border-box;">${echapperHtmlAttr(q.enonce)}</textarea>
      </div>
      ${blocReponses}
      ${isGrainMode ? `
        <div style="margin-top:8px;">
          <input type="text" class="input-field edit-q-indice" data-key="${keyPrefix}" value="${echapperHtmlAttr(q.indice_etayage || '')}" placeholder="💡 Indice d'étayage affiché après une 1re erreur (sans donner la réponse)" style="margin:0; padding:5px 8px; font-size:0.82rem; width:100%; box-sizing:border-box; background:#fffbeb; border-color:#fde68a;">
        </div>
      ` : ''}
      <div style="margin-top:6px;">
        <input type="text" class="input-field edit-q-feedback" data-key="${keyPrefix}" value="${echapperHtmlAttr(q.generalFeedback || '')}" placeholder="📖 Explication / feedback affiché après validation" style="margin:0; padding:5px 8px; font-size:0.82rem; width:100%; box-sizing:border-box; background:#f8fafc;">
      </div>
    </div>
  `;
}

function appliquerRelectureQuestionEdition(qSource, keyPrefix, isGrainMode) {
  const copieQ = JSON.parse(JSON.stringify(qSource));
  const elTitre = document.querySelector(`.edit-q-title[data-key="${keyPrefix}"]`);
  const elEnonce = document.querySelector(`.edit-q-enonce[data-key="${keyPrefix}"]`);
  const elPoints = document.querySelector(`.edit-q-points[data-key="${keyPrefix}"]`);
  const elFb = document.querySelector(`.edit-q-feedback[data-key="${keyPrefix}"]`);

  if (elTitre) copieQ.title = elTitre.value.trim();
  if (elEnonce) copieQ.enonce = elEnonce.value.trim();
  if (elPoints) copieQ.points = parseFloat(elPoints.value) || 1;
  if (elFb) copieQ.generalFeedback = elFb.value.trim();

  if (isGrainMode) {
    const elEss = document.querySelector(`.edit-q-essentielle[data-key="${keyPrefix}"]`);
    const elComp = document.querySelector(`.edit-q-comp[data-key="${keyPrefix}"]`);
    const elIndice = document.querySelector(`.edit-q-indice[data-key="${keyPrefix}"]`);
    if (elEss) copieQ.est_essentielle = elEss.checked;
    if (elComp) copieQ.competence_code = elComp.value;
    if (elIndice) copieQ.indice_etayage = elIndice.value.trim();
  }

  if (copieQ.type === 'multichoice' && Array.isArray(copieQ.answers)) {
    const coches = [];
    copieQ.answers.forEach((a, aIdx) => {
      const elTxt = document.querySelector(`.edit-q-ans-text[data-key="${keyPrefix}"][data-a="${aIdx}"]`);
      const elOk = document.querySelector(`.edit-q-ans-ok[data-key="${keyPrefix}"][data-a="${aIdx}"]`);
      if (elTxt) a.text = elTxt.value.trim();
      if (elOk && elOk.checked) coches.push(aIdx);
    });
    if (coches.length > 0) {
      const frac = Math.round((100 / coches.length) * 100) / 100;
      copieQ.answers.forEach((a, aIdx) => {
        a.fraction = coches.includes(aIdx) ? frac : 0;
      });
    }
  } else if (copieQ.type === 'matching' && Array.isArray(copieQ.subquestions)) {
    copieQ.subquestions.forEach((sq, sIdx) => {
      const elMq = document.querySelector(`.edit-q-match-q[data-key="${keyPrefix}"][data-s="${sIdx}"]`);
      const elMa = document.querySelector(`.edit-q-match-a[data-key="${keyPrefix}"][data-s="${sIdx}"]`);
      if (elMq) sq.question = elMq.value.trim();
      if (elMa) sq.answer = elMa.value.trim();
    });
  } else if (copieQ.type === 'ordering' && Array.isArray(copieQ.items)) {
    copieQ.items.forEach((it, iIdx) => {
      const elOt = document.querySelector(`.edit-q-ord-text[data-key="${keyPrefix}"][data-i="${iIdx}"]`);
      if (elOt) it.text = elOt.value.trim();
    });
  }
  return copieQ;
}

async function ouvrirModaleEditionQcm(qcmId) {
  try {
    const res = await fetch('/api/banque?qcm_id=' + encodeURIComponent(qcmId) + '&t=' + Date.now(), { cache: "no-store" });
    if (!res.ok) {
      alert("Impossible de charger ce module.");
      return;
    }
    const qcm = await res.json();
    let parsedData = [];
    try {
      parsedData = JSON.parse(qcm.data_json || "[]");
    } catch (e) {}

    const isParcoursV2 = parsedData && !Array.isArray(parsedData) && Number(parsedData.version) === 2 && Array.isArray(parsedData.grains);

    qcmEnCoursEdition = {
      id: qcm.id,
      titre: qcm.titre || "",
      document_html: qcm.document_html || "",
      isParcoursV2,
      parcoursData: isParcoursV2 ? parsedData : null,
      questions: isParcoursV2 ? [] : (Array.isArray(parsedData) ? parsedData : [])
    };

    document.getElementById('editQcmIdHidden').value = qcmEnCoursEdition.id;
    document.getElementById('editQcmTitreInput').value = qcmEnCoursEdition.titre;
    document.getElementById('editQcmDocHtmlInput').value = qcmEnCoursEdition.document_html;

    const paramsBox = document.getElementById('editParcoursParamsBox');
    const cont = document.getElementById('editQcmQuestionsContainer');

    if (isParcoursV2) {
      paramsBox.style.display = 'block';
      const p = parsedData.parametres || {};
      document.getElementById('editParcoursMode').value = p.mode_defaut || 'apprentissage';
      document.getElementById('editParcoursSeuil').value = String(p.seuil_reussite_grain ?? 70);
      document.getElementById('editParcoursSecondEssai').value = p.autoriser_second_essai === false ? '0' : '1';
      document.getElementById('editParcoursCoeffSecond').value = String(p.coeff_second_essai ?? 1);

      const totalQ = parsedData.grains.reduce((acc, g) => acc + (g.questions?.length || 0), 0);
      document.getElementById('editQcmLabelContenu').innerHTML = `🎓 Structure du parcours (${parsedData.grains.length} grains — ${totalQ} questions) :`;

      cont.innerHTML = parsedData.grains.map((g, gIdx) => `
        <details ${gIdx === 0 ? 'open' : ''} style="border:1.5px solid #93c5fd; border-radius:10px; padding:12px; background:#f8fafc;">
          <summary style="cursor:pointer; font-weight:800; color:#1e3a8a; font-size:0.92rem;">
            📦 ${echapperHtmlAttr(g.titre)} (${g.questions.length} questions)
          </summary>
          <div style="margin-top:12px; display:flex; flex-direction:column; gap:10px;">
            <div style="display:grid; grid-template-columns:2fr 1fr 1fr; gap:8px;">
              <div>
                <label style="font-size:0.78rem; font-weight:700; color:#334155;">Titre du grain :</label>
                <input type="text" class="input-field edit-grain-titre" data-g="${gIdx}" value="${echapperHtmlAttr(g.titre)}" style="margin:3px 0 0 0; padding:5px 8px; font-size:0.84rem; width:100%; box-sizing:border-box;">
              </div>
              <div>
                <label style="font-size:0.78rem; font-weight:700; color:#334155;">Statut initial :</label>
                <select class="input-field edit-grain-statut" data-g="${gIdx}" style="margin:3px 0 0 0; padding:5px 8px; font-size:0.82rem; width:100%;">
                  <option value="ouvert" ${g.statut_initial === 'ouvert' ? 'selected' : ''}>🔓 Ouvert</option>
                  <option value="pause" ${g.statut_initial === 'pause' ? 'selected' : ''}>⏸️ En pause</option>
                  <option value="cloture" ${g.statut_initial === 'cloture' ? 'selected' : ''}>✅ Clôturé</option>
                </select>
              </div>
              <div>
                <label style="font-size:0.78rem; font-weight:700; color:#334155;">Droit à refaire :</label>
                <select class="input-field edit-grain-refaire" data-g="${gIdx}" style="margin:3px 0 0 0; padding:5px 8px; font-size:0.82rem; width:100%;">
                  <option value="1" ${g.refaire_autorise !== false ? 'selected' : ''}>🔄 Oui (autorisé)</option>
                  <option value="0" ${g.refaire_autorise === false ? 'selected' : ''}>🔒 Non (1 fois)</option>
                </select>
              </div>
            </div>

            <div>
              <label style="font-size:0.78rem; font-weight:700; color:#334155;">📖 Capsule ressource HTML du grain :</label>
              <textarea class="input-field edit-grain-capsule" data-g="${gIdx}" rows="3" style="margin:3px 0 0 0; padding:6px 8px; font-family:monospace; font-size:0.82rem; width:100%; box-sizing:border-box;">${echapperHtmlAttr(g.capsule_html || '')}</textarea>
            </div>

            <div>
              <label style="font-size:0.78rem; font-weight:700; color:#334155;">💡 Synthèse éclair (2 phrases à retenir) :</label>
              <input type="text" class="input-field edit-grain-synthese" data-g="${gIdx}" value="${echapperHtmlAttr(g.synthese_flash || '')}" style="margin:3px 0 0 0; padding:5px 8px; font-size:0.83rem; width:100%; box-sizing:border-box;">
            </div>

            <div>
              <strong style="font-size:0.82rem; color:#334155;">Questions de ce grain :</strong>
              ${g.questions.map((q, qIdx) => genererHtmlCarteQuestionEdition(q, `g${gIdx}_q${qIdx}`, `${gIdx + 1}.${qIdx + 1}`, true)).join('')}
            </div>
          </div>
        </details>
      `).join('');
    } else {
      paramsBox.style.display = 'none';
      document.getElementById('editQcmLabelContenu').innerHTML = `Questions du QCM (<span id="editQcmNbQuestions">${qcmEnCoursEdition.questions.length}</span>) :`;
      cont.innerHTML = qcmEnCoursEdition.questions.map((q, idx) =>
        genererHtmlCarteQuestionEdition(q, `q_${idx}`, idx + 1, false)
      ).join('');
    }

    document.getElementById('modaleEditionQcm').style.display = 'block';
  } catch (e) {
    alert("Erreur réseau lors de l'ouverture du module.");
  }
}

function fermerModaleEditionQcm() {
  const mod = document.getElementById('modaleEditionQcm');
  if (mod) mod.style.display = 'none';
  qcmEnCoursEdition = null;
}

async function enregistrerModificationsQcm() {
  if (!qcmEnCoursEdition) return;
  const nouveauTitre = document.getElementById('editQcmTitreInput').value.trim();
  if (!nouveauTitre) {
    alert("Le titre ne peut pas être vide.");
    return;
  }
  const nouveauDocHtml = document.getElementById('editQcmDocHtmlInput').value;

  let payloadQuestions = null;

  if (qcmEnCoursEdition.isParcoursV2 && qcmEnCoursEdition.parcoursData) {
    const copieParcours = JSON.parse(JSON.stringify(qcmEnCoursEdition.parcoursData));
    copieParcours.titre = nouveauTitre;
    copieParcours.parametres = {
      ...(copieParcours.parametres || {}),
      mode_defaut: document.getElementById('editParcoursMode').value,
      seuil_reussite_grain: parseInt(document.getElementById('editParcoursSeuil').value, 10) || 0,
      autoriser_second_essai: document.getElementById('editParcoursSecondEssai').value === '1',
      coeff_second_essai: parseFloat(document.getElementById('editParcoursCoeffSecond').value) || 1
    };

    copieParcours.grains = copieParcours.grains.map((g, gIdx) => {
      const elTitreG = document.querySelector(`.edit-grain-titre[data-g="${gIdx}"]`);
      const elStatutG = document.querySelector(`.edit-grain-statut[data-g="${gIdx}"]`);
      const elRefaireG = document.querySelector(`.edit-grain-refaire[data-g="${gIdx}"]`);
      const elCapsuleG = document.querySelector(`.edit-grain-capsule[data-g="${gIdx}"]`);
      const elSynthG = document.querySelector(`.edit-grain-synthese[data-g="${gIdx}"]`);

      if (elTitreG) g.titre = elTitreG.value.trim() || g.titre;
      if (elStatutG) g.statut_initial = elStatutG.value;
      if (elRefaireG) g.refaire_autorise = elRefaireG.value === '1';
      if (elCapsuleG) g.capsule_html = elCapsuleG.value.trim();
      if (elSynthG) g.synthese_flash = elSynthG.value.trim();

      g.questions = g.questions.map((q, qIdx) =>
        appliquerRelectureQuestionEdition(q, `g${gIdx}_q${qIdx}`, true)
      );
      return g;
    });

    payloadQuestions = copieParcours;
  } else {
    payloadQuestions = qcmEnCoursEdition.questions.map((q, idx) =>
      appliquerRelectureQuestionEdition(q, `q_${idx}`, false)
    );
  }

  try {
    const res = await fetch('/api/banque', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: "update_qcm",
        qcm_id: qcmEnCoursEdition.id,
        titre: nouveauTitre,
        document_html: nouveauDocHtml,
        questions: payloadQuestions
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      alert("Erreur lors de l'enregistrement : " + (data.error || "Erreur serveur"));
      return;
    }

    fermerModaleEditionQcm();
    await chargerBanqueProf();
    if (typeof chargerSeancesProf === 'function') chargerSeancesProf();
    alert("✓ Modifications enregistrées avec succès !");
  } catch (e) {
    alert("Erreur réseau lors de l'enregistrement.");
  }
}

function majSelectCompetencesImportParcours() {
  const selMat = document.getElementById('selectParcoursMatiereImport');
  const selComp = document.getElementById('selectParcoursCompetenceImport');
  if (!selMat || !selComp) return;
  const matId = selMat.value;
  if (!matId) {
    selComp.innerHTML = '<option value="">-- Sélectionner une matière d\'abord --</option>';
    return;
  }
  const matieres = (typeof listeMatieresMemoire !== 'undefined') ? listeMatieresMemoire : [];
  const mat = matieres.find(m => String(m.id) === String(matId));
  const comps = (mat && Array.isArray(mat.competences)) ? mat.competences : [];
  selComp.innerHTML = '<option value="">-- Aucune compétence --</option>' +
    comps.map(c => `<option value="${c.code}">${c.code} — ${c.libelle}</option>`).join('');
}

async function importerDansBanqueParcours() {
  const fileInput = document.getElementById('jsonParcoursInput');
  const file = fileInput && fileInput.files ? fileInput.files[0] : null;
  if (!file) {
    alert("Veuillez sélectionner un fichier Parcours JSON v2 (.json).");
    return;
  }
  const text = await file.text();
  let parsedJson = null;
  try {
    parsedJson = JSON.parse(text);
  } catch (e) {
    alert("Le fichier JSON est invalide (erreur de syntaxe) : " + e.message);
    return;
  }
  const parcours = normaliserParcoursJsonV2(parsedJson, file.name);
  if (!parcours) {
    alert("Ce fichier JSON ne correspond pas au schéma attendu (version: 2, type: 'parcours_grains', grains: [...]).");
    return;
  }

  let matiereId = document.getElementById('selectParcoursMatiereImport')?.value || null;
  if (!matiereId && parcours.matiere_suggeree && Array.isArray(listeMatieresMemoire)) {
    const matMatch = listeMatieresMemoire.find(m => m.nom.toLowerCase().includes(parcours.matiere_suggeree.toLowerCase().slice(0, 10)));
    if (matMatch) matiereId = matMatch.id;
  }

  const docHtml = parcours.grains.map(g => `
    <section style="margin-bottom:18px; padding-bottom:12px; border-bottom:1px solid #e2e8f0;">
      ${g.capsule_html}
      ${g.synthese_flash ? `<p style="background:#f0f9ff; border-left:4px solid #0284c7; padding:8px 12px; border-radius:6px; margin-top:8px;"><strong>💡 ${g.synthese_flash}</strong></p>` : ''}
    </section>
  `).join('');

  const res = await fetch('/api/banque', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      titre: parcours.titre,
      questions: parcours,
      prof_id: currentProf.id,
      document_html: docHtml,
      matiere_id: matiereId,
      competence_code: document.getElementById('selectParcoursCompetenceImport')?.value || null,
      fiche_id: null
    })
  });

  if (res.ok) {
    alert(`✓ Parcours "${parcours.titre}" ajouté dans Banque Parcours (${parcours.grains.length} grains) !`);
    fileInput.value = '';
    await chargerBanqueProf();
  } else {
    alert("Erreur lors de l'import du parcours.");
  }
}


async function ouvrirModalLienModuleProgression(qcmId) {
  let modal = document.getElementById("modalLienModuleProgression");
  if (!modal) {
    modal = document.createElement("div");
    modal.id = "modalLienModuleProgression";
    modal.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,0.55);display:flex;align-items:center;justify-content:center;z-index:9999;padding:16px;";
    modal.innerHTML = `
      <div style="background:#fff;border-radius:12px;max-width:480px;width:100%;padding:18px;box-shadow:0 20px 40px rgba(0,0,0,0.2);">
        <h3 style="margin:0 0 8px 0;">🗺️ Lier à un module de progression</h3>
        <p style="margin:0 0 12px 0;font-size:0.86rem;color:#475569;">Choisissez la progression puis le module auquel rattacher ce parcours ou QCM.</p>
        <label style="font-size:0.82rem;font-weight:700;">Progression</label>
        <select id="selectLienProgId" class="input-field" style="width:100%;margin:4px 0 10px 0;"></select>
        <label style="font-size:0.82rem;font-weight:700;">Module</label>
        <select id="selectLienModId" class="input-field" style="width:100%;margin:4px 0 14px 0;"></select>
        <div style="display:flex;justify-content:flex-end;gap:8px;">
          <button type="button" class="btn" id="btnCancelLienMod">Annuler</button>
          <button type="button" class="btn" style="background:#0f766e;" id="btnSaveLienMod">💾 Enregistrer</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
    modal.querySelector("#btnCancelLienMod").onclick = () => { modal.style.display = "none"; };
  }
  modal.style.display = "flex";

  const selProg = modal.querySelector("#selectLienProgId");
  const selMod = modal.querySelector("#selectLienModId");
  selProg.innerHTML = `<option value="">Chargement…</option>`;
  selMod.innerHTML = `<option value="">— Aucun module (détacher) —</option>`;

  const profId = (typeof currentProf !== "undefined" && currentProf && currentProf.id) ? currentProf.id : "";
  const listRes = await fetch(`/api/progressions${profId ? "?prof_id=" + encodeURIComponent(profId) : ""}`).then(r => r.json()).catch(() => ({}));
  const progs = Array.isArray(listRes.progressions) ? listRes.progressions : [];

  selProg.innerHTML = `<option value="">— Choisir une progression —</option>` + progs.map(p => {
    const label = `${Number(p.est_modele) === 1 ? "[Modèle] " : (p.classe_nom ? "[" + p.classe_nom + "] " : "")}${p.titre_formation}`;
    return `<option value="${p.id}">${label}</option>`;
  }).join("");

  selProg.onchange = async () => {
    const pid = selProg.value;
    if (!pid) {
      selMod.innerHTML = `<option value="">— Aucun module (détacher) —</option>`;
      return;
    }
    const det = await fetch(`/api/progressions?progression_id=${encodeURIComponent(pid)}`).then(r => r.json()).catch(() => ({}));
    const mods = Array.isArray(det.modules) ? det.modules : [];
    selMod.innerHTML = `<option value="">— Aucun module (détacher) —</option>` + mods.map(m =>
      `<option value="${m.id}">[${m.niveau_annee || ""}] ${m.titre}</option>`
    ).join("");
  };

  modal.querySelector("#btnSaveLienMod").onclick = async () => {
    const modId = selMod.value || null;
    await fetch("/api/progressions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "link_qcm_module",
        qcm_id: Number(qcmId),
        progression_module_id: modId ? Number(modId) : null
      })
    });
    modal.style.display = "none";
    alert(modId ? "Module lié avec succès !" : "Lien avec le module retiré.");
  };
}