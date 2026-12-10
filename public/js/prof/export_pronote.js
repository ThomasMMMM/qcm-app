let elevesClassePourExport = [];
let copiesIdsDansExportCourant = [];

function obtenirNoteRetenuePourExport(noteFound) {
  if (!noteFound) return null;
  const noteBrute = Number(noteFound.note);
  const estIncomplet = (
    noteFound.note_proportionnelle !== null &&
    noteFound.note_proportionnelle !== undefined &&
    noteFound.questions_traitees !== null &&
    noteFound.questions_totales !== null &&
    Number(noteFound.questions_traitees) < Number(noteFound.questions_totales)
  );
  if (!estIncomplet) return noteBrute;

  const noteProp = Number(noteFound.note_proportionnelle);
  const moyenne = (noteBrute + noteProp) / 2;
  return Math.round(moyenne * 100) / 100;
}

function obtenirNotesTrieesPourExport() {
  const seanceFiltreId = document.getElementById('filtreSeanceSelect').value;
  const notesSelection = seanceFiltreId
    ? memoireToutesLesNotes.filter(n => n.seance_id == seanceFiltreId)
    : [...memoireToutesLesNotes];

  return notesSelection.sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0));
}

function selectionContientEvalFinale(notesTriees) {
  return notesTriees.some(n => Number(n.a_eval_finale) === 1 || (n.note_eval_finale !== null && n.note_eval_finale !== undefined && n.note_eval_finale !== ""));
}

function trouverCopieEleve(notesTriees, el) {
  const nomEleve = (el.nom || el.prenom || "").trim().toUpperCase();
  return notesTriees.find(n =>
    (el.code_eleve && n.prenom && n.prenom.includes(el.code_eleve)) ||
    (nomEleve && n.nom && n.nom.toUpperCase() === nomEleve) ||
    (n.nom === el.prenom)
  );
}

async function ouvrirModalExportPronote() {
  const selClasse = document.getElementById('filtreClasseSelect');
  const selSeance = document.getElementById('filtreSeanceSelect');
  let classeFiltreId = selClasse ? selClasse.value : "";

  if (!classeFiltreId && selSeance && selSeance.value && typeof listeSeancesMemoire !== 'undefined') {
    const sObj = listeSeancesMemoire.find(s => String(s.id) === String(selSeance.value));
    if (sObj && sObj.classe_id) {
      classeFiltreId = String(sObj.classe_id);
      if (selClasse) selClasse.value = classeFiltreId;
    }
  }

  if (!classeFiltreId) {
    alert("Veuillez sélectionner une classe dans le filtre au préalable.");
    return;
  }
  document.getElementById('modalExportPronote').style.display = 'flex';
  const res = await fetch(`/api/classes?classe_id=${classeFiltreId}`);
  elevesClassePourExport = await res.json();
  afficherApercuExport();
}

function fermerModalExportPronote() {
  document.getElementById('modalExportPronote').style.display = 'none';
}

function afficherApercuExport() {
  const notesTriees = obtenirNotesTrieesPourExport();
  const aEvalFinale = selectionContientEvalFinale(notesTriees);
  copiesIdsDansExportCourant = [];
  let copiesDejaExportees = 0;

  const htmlRows = elevesClassePourExport.map((el, idx) => {
    const nomComplet = [el.nom, el.prenom].filter(Boolean).join(' ');
    const noteFound = trouverCopieEleve(notesTriees, el);

    let noteStr = '<span style="color:#94a3b8; font-style:italic;">Absent / Non fait</span>';
    let evalStr = '<span style="color:#94a3b8; font-style:italic;">—</span>';

    if (noteFound) {
      copiesIdsDansExportCourant.push(noteFound.id);
      if (Number(noteFound.exporte_pronote) === 1) {
        copiesDejaExportees++;
      }

      const noteExport = obtenirNoteRetenuePourExport(noteFound);
      const estProrata = (
        noteFound.note_proportionnelle !== null &&
        noteFound.note_proportionnelle !== undefined &&
        Number(noteFound.questions_traitees) < Number(noteFound.questions_totales)
      );
      noteStr = estProrata
        ? `<strong>${noteExport} / ${noteFound.total}</strong> <span style="display:block; font-size:0.72rem; color:#b45309;">Moy. brute ${noteFound.note} & prorata ${Number(noteFound.note_proportionnelle).toFixed(2)} (${noteFound.questions_traitees}/${noteFound.questions_totales} Q.)</span>`
        : `<strong>${noteExport} / ${noteFound.total}</strong>`;

      if (noteFound.note_eval_finale !== null && noteFound.note_eval_finale !== undefined && noteFound.note_eval_finale !== "") {
        evalStr = `<strong style="color:#1d4ed8;">${Number(noteFound.note_eval_finale)} / 20</strong>`;
      } else {
        evalStr = '<span style="color:#94a3b8; font-style:italic;">Non passée</span>';
      }
    }

    return aEvalFinale
      ? `<tr><td style="text-align:center;">${idx + 1}</td><td><strong>${nomComplet || el.prenom}</strong></td><td style="text-align:center;">${noteStr}</td><td style="text-align:center;">${evalStr}</td></tr>`
      : `<tr><td style="text-align:center;">${idx + 1}</td><td><strong>${nomComplet || el.prenom}</strong></td><td style="text-align:center;">${noteStr}</td></tr>`;
  }).join('');

  const cb = document.getElementById('checkboxImportPronoteFait');
  const statutEl = document.getElementById('statutSauvegardeExportPronote');
  if (cb) {
    cb.disabled = (copiesIdsDansExportCourant.length === 0);
    cb.checked = (copiesIdsDansExportCourant.length > 0 && copiesDejaExportees === copiesIdsDansExportCourant.length);
  }
  if (statutEl) {
    if (copiesIdsDansExportCourant.length === 0) {
      statutEl.innerText = "Aucune copie à marquer";
    } else if (copiesDejaExportees === copiesIdsDansExportCourant.length) {
      statutEl.innerText = `✓ ${copiesDejaExportees}/${copiesIdsDansExportCourant.length} marquée(s)`;
    } else {
      statutEl.innerText = `${copiesDejaExportees}/${copiesIdsDansExportCourant.length} déjà marquée(s)`;
    }
  }

  document.getElementById('previewExportContainer').innerHTML = aEvalFinale
    ? `<table>
        <thead><tr><th style="width:40px; text-align:center;">N°</th><th>Élève</th><th style="text-align:center; width:145px;">Note Apprentissage</th><th style="text-align:center; width:145px; color:#1d4ed8;">Note Test final</th></tr></thead>
        <tbody>${htmlRows}</tbody>
      </table>`
    : `<table>
        <thead><tr><th style="width:40px; text-align:center;">N°</th><th>Élève</th><th style="text-align:center; width:150px;">Note exportée</th></tr></thead>
        <tbody>${htmlRows}</tbody>
      </table>`;
}

async function basculerStatutImportPronote(estFait) {
  if (!copiesIdsDansExportCourant.length) return;
  const statutEl = document.getElementById('statutSauvegardeExportPronote');
  if (statutEl) statutEl.innerText = "Enregistrement...";

  try {
    const res = await fetch('/api/resultats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: "marquer_export_pronote",
        copie_ids: copiesIdsDansExportCourant,
        exporte: estFait
      })
    });

    if (res.ok) {
      memoireToutesLesNotes.forEach(n => {
        if (copiesIdsDansExportCourant.includes(n.id)) {
          n.exporte_pronote = estFait ? 1 : 0;
        }
      });

      if (statutEl) {
        statutEl.innerText = estFait
          ? `✓ ${copiesIdsDansExportCourant.length} copie(s) marquée(s) comme exportée(s)`
          : "Marquage retiré";
      }

      if (typeof filtrerResultats === 'function') filtrerResultats();
      if (typeof actualiserCompteursTuiles === 'function') actualiserCompteursTuiles();
    } else if (statutEl) {
      statutEl.innerText = "Erreur lors de l'enregistrement";
    }
  } catch (e) {
    if (statutEl) statutEl.innerText = "Erreur réseau";
  }
}

function copierNotesPressePapier() {
  const notesTriees = obtenirNotesTrieesPourExport();
  const aEvalFinale = selectionContientEvalFinale(notesTriees);

  const colonneTexte = elevesClassePourExport.map(el => {
    const noteFound = trouverCopieEleve(notesTriees, el);
    const noteExport = obtenirNoteRetenuePourExport(noteFound);
    const col1 = (noteExport !== null && !isNaN(noteExport)) ? String(noteExport).replace('.', ',') : "";
    if (!aEvalFinale) return col1;

    const valEval = (noteFound && noteFound.note_eval_finale !== null && noteFound.note_eval_finale !== undefined && noteFound.note_eval_finale !== "")
      ? String(Number(noteFound.note_eval_finale)).replace('.', ',')
      : "";
    return `${col1}\t${valEval}`;
  }).join('\r\n');

  const cbAuto1 = document.getElementById('checkboxImportPronoteFait');
  if (cbAuto1 && !cbAuto1.checked && copiesIdsDansExportCourant.length > 0) {
    cbAuto1.checked = true;
    basculerStatutImportPronote(true);
  }
  navigator.clipboard.writeText(colonneTexte).then(() => {
    alert(aEvalFinale
      ? "✓ Les 2 colonnes de notes (Apprentissage + Évaluation) sont copiées !\n\nDans Pronote, créez deux devoirs côte à côte puis collez (Ctrl + V) dans la première case de la première colonne : les deux colonnes se rempliront simultanément."
      : "✓ Notes copiées dans le presse-papier !\n\nCollez directement dans la première case de la colonne Pronote avec Ctrl + V.");
  });
}

function telechargerCsvPronote() {
  const notesTriees = obtenirNotesTrieesPourExport();
  const aEvalFinale = selectionContientEvalFinale(notesTriees);

  let csvContent = aEvalFinale
    ? "\uFEFFNom;Prenom;Date_naissance;Note_Apprentissage;Note_Test_Final\r\n"
    : "\uFEFFNom;Prenom;Date_naissance;Note\r\n";

  elevesClassePourExport.forEach(el => {
    const nomEleve = (el.nom || el.prenom || "").trim().toUpperCase();
    const prenomEleve = (el.prenom || "").trim();
    const dateNais = (el.date_naissance || "").trim();

    const noteFound = trouverCopieEleve(notesTriees, el);
    const noteExport = obtenirNoteRetenuePourExport(noteFound);
    const noteStr = (noteExport !== null && !isNaN(noteExport)) ? String(noteExport).replace('.', ',') : "";

    if (aEvalFinale) {
      const evalStr = (noteFound && noteFound.note_eval_finale !== null && noteFound.note_eval_finale !== undefined && noteFound.note_eval_finale !== "")
        ? String(Number(noteFound.note_eval_finale)).replace('.', ',')
        : "";
      csvContent += `${nomEleve};${prenomEleve};${dateNais};${noteStr};${evalStr}\r\n`;
    } else {
      csvContent += `${nomEleve};${prenomEleve};${dateNais};${noteStr}\r\n`;
    }
  });

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);

  const selectClasse = document.getElementById('filtreClasseSelect');
  const nomClasse = (selectClasse && selectClasse.selectedOptions[0]) ? selectClasse.selectedOptions[0].text.replace(/\s+/g, '_') : "Pronote";

  link.setAttribute("download", `Notes_Pronote_${nomClasse}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  const cbAuto2 = document.getElementById('checkboxImportPronoteFait');
  if (cbAuto2 && !cbAuto2.checked && copiesIdsDansExportCourant.length > 0) {
    cbAuto2.checked = true;
    basculerStatutImportPronote(true);
  }
}
