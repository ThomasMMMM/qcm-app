$log = @()

$htmlPath = ".\public\prof.html"
$html = Get-Content -Path $htmlPath -Raw -Encoding UTF8

if ($html -notmatch 'id="filtreSeancesClasse"') {
  $cible = '<table style="margin-top:16px;">'
  if (-not $html.Contains($cible)) { throw "Cible introuvable dans prof.html" }
  $barre = @'
<div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; margin-top:14px; padding:10px 12px; background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px;">
            <div style="display:flex; flex-wrap:wrap; gap:10px; align-items:center;">
              <label for="filtreSeancesClasse" style="font-size:0.84rem; font-weight:bold; color:#334155; margin:0;">Classe :</label>
              <select id="filtreSeancesClasse" class="input-field" style="margin-bottom:0; min-width:170px;" onchange="afficherListeSeancesProf()">
                <option value="">Toutes les classes</option>
              </select>
              <label for="filtreSeancesStatut" style="font-size:0.84rem; font-weight:bold; color:#334155; margin:0;">Statut :</label>
              <select id="filtreSeancesStatut" class="input-field" style="margin-bottom:0; min-width:170px;" onchange="afficherListeSeancesProf()">
                <option value="toutes">Toutes les séances</option>
                <option value="effectuees">Séances effectuées (clôturées)</option>
                <option value="actives">Séances actives</option>
              </select>
            </div>
            <span id="compteurFiltreSeances" style="font-size:0.8rem; color:#64748b; font-weight:600;"></span>
          </div>

          <table style="margin-top:16px;">
