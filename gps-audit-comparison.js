/* TRANSPIX GPS AUDIT — COMPARATEUR GPS */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const norm = s => String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
 
  // Détection prudente de la nature d'un lieu.
  // Si aucun mot suffisamment explicite n'est trouvé,
  // le type reste inconnu : aucune correspondance automatique.

  function detectType(name) {
    const n = " " + norm(name) + " ";

    const rules = [
      ["sante", /\b(hopital|hospital|clinique|clinic|pharmacie|pharmacy|dispensaire|centre medical|medical center|health center|laboratoire|laboratory)\b/],
      ["enseignement", /\b(ecole|school|college|lycee|universite|university|institut|institute|faculte|faculty|academie|academy|campus)\b/],
      ["hotellerie", /\b(hotel|hostel|auberge|guest house|residence hoteliere)\b/],
      ["commerce", /\b(marche|market|supermarche|supermarket|boutique|shop|magasin|mall|centre commercial)\b/],
      ["transport", /\b(aeroport|airport|gare|station|port|terminal|bus station|train station)\b/],
      ["administration", /\b(mairie|city hall|prefecture|ministere|ministry|ambassade|embassy|commissariat|police|gendarmerie|tribunal|palais de justice)\b/],
      ["culte", /\b(eglise|church|cathedrale|cathedral|mosquee|mosque|temple|paroisse|parish)\b/],
      ["banque", /\b(banque|bank|microfinance|credit union)\b/],
      ["sport", /\b(stade|stadium|gymnase|gymnasium|terrain de sport|sport complex|complexe sportif)\b/]
    ];

    const found = rules.filter(rule => rule[1].test(n));

    return found.length === 1 ? found[0][0] : "inconnu";
  }

  // Mesure la ressemblance des noms sans exiger
  // qu'ils soient strictement identiques.
  function nameSimilarity(a, b) {
    const stop = new Set([
      "de", "du", "des", "la", "le", "les", "a", "au",
      "aux", "et", "en", "the", "of", "and"
    ]);

    const words = value => new Set(
      norm(value).split(" ").filter(w => w.length > 1 && !stop.has(w))
    );

    const A = words(a);
    const B = words(b);

    if (!A.size || !B.size) return 0;

    let common = 0;
    A.forEach(w => {
      if (B.has(w)) common++;
    });

    return common / (A.size + B.size - common);
  } 

  function distanceM(a, b) {
    const R = 6371000;
    const rad = x => x * Math.PI / 180;
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lon - a.lon);
    const q = Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) *
      Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(q));
  }

  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, c =>
      ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]
    );
  }

  function saveFile(name, content, type) {
    const blob = new Blob([content], {type: type || "text/plain"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  function createPanel() {
    if (!$("auditResults") || $("gpsComparePanel")) return;

    const panel = document.createElement("section");
    panel.id = "gpsComparePanel";
    panel.className = "panel";

    panel.innerHTML = `
      <h3>Comparaison des coordonnées GPS</h3>

      <p>
        Compare les lieux des fichiers de villes
        avec les liens GPS extraits.
      </p>

          <label>Rayon maximal de recherche des candidats</label>
      <select id="gpsTolerance">
        <option value="500" selected>500 mètres</option>
        <option value="1000">1 kilomètre</option>
        <option value="1500">1,5 kilomètre</option>
        <option value="2000">2 kilomètres</option>
        <option value="2500">2,5 kilomètres</option>
        <option value="3000">3 kilomètres</option>
        <option value="5000">5 kilomètres</option>
      </select>

      <div class="actions">
        <button class="primary" id="gpsCompare">
          Comparer les coordonnées
        </button>

        <button id="gpsCopy">
          Copier les corrections
        </button>

        <button id="gpsDownload">
          Télécharger les corrections
        </button>
      </div>

      <div class="stats">
        <div class="stat">
          <b id="gpsGood">0</b>
          <span>Concordants</span>
        </div>
        <div class="stat">
          <b id="gpsBad">0</b>
          <span>Écarts</span>
        </div>
        <div class="stat">
          <b id="gpsMissing">0</b>
          <span>Sans source exacte</span>
        </div>
        <div class="stat">
          <b id="gpsAmbiguous">0</b>
          <span>Ambigus</span>
        </div>
      </div>

      <h4>Corrections JavaScript proposées</h4>
      <pre class="code" id="gpsCorrections">
Aucune comparaison effectuée.
      </pre>
            <h4>Candidats possibles dans les lieux TransPrix</h4>

      <p>
        Les propositions seront classées selon la nature du lieu,
        la ressemblance du nom et la distance GPS.
        Aucune association ne sera enregistrée sans confirmation.
      </p>

      <div id="gpsCandidates">
        Lance une comparaison pour afficher les candidats.
      </div>
    `;

    $("auditResults").closest(".scroll")
      ?.insertAdjacentElement("beforebegin", panel);

    const head = $("auditResults").closest("table")
      ?.querySelector("thead tr");

    if (head) {
      
head.innerHTML = `
  <th>Fichier</th>
  <th>Ligne</th>
  <th>Lieu</th>
  <th>Latitude</th>
  <th>Longitude</th>
  <th>Distance</th>
  <th>Statut GPS</th>
  <th>Source GPS</th>
`;
    }
  }

  
function renderTable() {
  const body = $("auditResults");
  if (!body || !Array.isArray(auditOut)) return;

  body.innerHTML = auditOut.map(x => {
    const cls = x.geo === "Concordant" ? "ok" :
      x.geo === "Écart détecté" ? "bad" :
      x.geo === "Ambigu" ? "warn" : "";

    
const sourceLink = x.source
  ? `<a href="${esc(x.source)}" target="_blank" rel="noopener noreferrer">
       Ouvrir la source GPS
     </a>`
  : `
      ${x.searchUrl ? `<a href="${esc(x.searchUrl)}" target="_blank" rel="noopener noreferrer">Rechercher sur Google Maps</a>` : ''}
      ${x.pointUrl ? `<br><a href="${esc(x.pointUrl)}" target="_blank" rel="noopener noreferrer">Voir le point enregistré</a>` : ''}
    `;
    
    return `
      <tr>
        <td>${esc(x.file)}</td>
        <td>${x.line || "—"}</td>
        <td>${esc(x.name)}</td>
        <td>${x.lat}</td>
        <td>${x.lon}</td>
        <td>${x.distance == null ? "—" :
          x.distance.toFixed(1) + " m"}</td>
        <td><span class="badge ${cls}">
          ${esc(x.geo || "À vérifier")}
        </span></td>
        <td>${sourceLink}</td>
      </tr>
    `;
  }).join("");
}
  
  function findGPSCandidates(tolerance) {
    if (!Array.isArray(linksOut) || !Array.isArray(auditOut)) {
      return [];
    }

    const results = [];

    linksOut.forEach(source => {
      if (
        !source.ok ||
        !Number.isFinite(Number(source.lat)) ||
        !Number.isFinite(Number(source.lon))
      ) return;

      const sourceType = detectType(source.name);

      if (sourceType === "inconnu") return;

      const candidates = auditOut
        .map(place => {
          const placeType = detectType(place.name);

          if (placeType === "inconnu" || placeType !== sourceType) {
            return null;
          }

          const similarity = nameSimilarity(source.name, place.name);

          if (similarity <= 0) return null;

          const distance = distanceM(
            {
              lat: Number(source.lat),
              lon: Number(source.lon)
            },
            {
              lat: Number(place.lat),
              lon: Number(place.lon)
            }
          );

          if (distance > tolerance) return null;

          return {
            file: place.file,
            line: place.line,
            name: place.name,
            lat: Number(place.lat),
            lon: Number(place.lon),
            type: placeType,
            similarity,
            distance,
            sourceName: source.name,
            sourceUrl: source.url,
            sourceLat: Number(source.lat),
            sourceLon: Number(source.lon)
          };
        })
        .filter(Boolean)
        .sort((a, b) =>
          b.similarity - a.similarity ||
          a.distance - b.distance
        );

      results.push({
        sourceName: source.name,
        sourceUrl: source.url,
        sourceLat: Number(source.lat),
        sourceLon: Number(source.lon),
        type: sourceType,
        candidates
      });
    });

    return results;
  }
  
  function renderCandidates(results) {
    const container = $("gpsCandidates");
    if (!container) return;

    if (!results.length) {
      container.innerHTML =
        "Aucun candidat exploitable. Vérifie les liens GPS et les types de lieux.";
      return;
    }

    let html = "";

    results.forEach(source => {
      const sourceMap =
        `https://www.google.com/maps?q=${source.sourceLat},${source.sourceLon}`;

      const safeSourceUrl =
        /^https?:\/\//i.test(source.sourceUrl || "")
          ? esc(source.sourceUrl)
          : "";

      html += `
        <section class="panel">
          <h4>Source GPS : ${esc(source.sourceName)}</h4>

          <p>
            <strong>Type détecté :</strong> ${esc(source.type)}
          </p>

          <p>
            <strong>Coordonnées source :</strong>
            ${source.sourceLat}, ${source.sourceLon}
          </p>

          <p>
            <a href="${sourceMap}" target="_blank"
               rel="noopener noreferrer">
              Voir la position source sur Google Maps
            </a>
            ${safeSourceUrl ? `
              <br>
              <a href="${safeSourceUrl}" target="_blank"
                 rel="noopener noreferrer">
                Ouvrir le lien GPS original
              </a>
            ` : ""}
          </p>

          <h4>Candidats TransPrix (${source.candidates.length})</h4>
      `;

      if (!source.candidates.length) {
        html += `<p>Aucun candidat trouvé dans le rayon choisi.</p>`;
      }

      source.candidates.forEach((candidate, index) => {
        const candidateMap =
          `https://www.google.com/maps?q=${candidate.lat},${candidate.lon}`;

        html += `
          <div class="candidate-item">
            <h4>Candidat ${index + 1} : ${esc(candidate.name)}</h4>

            <p><strong>Fichier :</strong> ${esc(candidate.file)}</p>
            <p><strong>Ligne :</strong> ${candidate.line || "À retrouver"}</p>

            <p>
              <strong>Distance réelle :</strong>
              ${candidate.distance.toFixed(1)} mètres
            </p>

            <p>
              <strong>Ressemblance des noms :</strong>
              ${(candidate.similarity * 100).toFixed(1)} %
            </p>

            <p>
              <strong>Coordonnées TransPrix :</strong>
              ${candidate.lat}, ${candidate.lon}
            </p>

            <p>
              <a href="${candidateMap}" target="_blank"
                 rel="noopener noreferrer">
                Voir le point TransPrix sur Google Maps
              </a>
            </p>

            <p>
              <strong>Attention :</strong>
              la proximité et la ressemblance des noms
              ne prouvent pas que les deux points désignent
              le même lieu. Aucune association n'est validée ici.
            </p>
          </div>
          <hr>
        `;
      });

      html += `</section>`;
    });

    container.innerHTML = html;
  }

  function compareGPS() {
    if (!Array.isArray(auditOut) || !auditOut.length) {
      alert("Charge d'abord les fichiers de villes.");
      return;
    }

    if (!Array.isArray(linksOut) ||
        !linksOut.some(x => x.ok)) {
      alert("Analyse d'abord les liens GPS.");
      return;
    }

    const tolerance = Math.max(0,
      Math.min(5000, Number($("gpsTolerance").value) || 0)
    );

    const counts = {
      "Concordant": 0,
      "Écart détecté": 0,
      "Sans source exacte": 0,
      "Ambigu": 0
    };

    auditOut.forEach(place => {
      place.distance = null;
      place.source = null;

      const key = norm(place.name);

      const matches = linksOut.filter(link =>
        link.ok &&
        link.name &&
        norm(link.name) === key &&
        Number.isFinite(Number(link.lat)) &&
        Number.isFinite(Number(link.lon))
      );

      if (matches.length === 0) {
        place.geo = "Sans source exacte";
      } else if (matches.length > 1) {
        place.geo = "Ambigu";
      } else {
        const source = matches[0];

        place.distance = distanceM(
          {lat: Number(place.lat), lon: Number(place.lon)},
          {lat: Number(source.lat), lon: Number(source.lon)}
        );

        place.source = source.url;
        place.sourceLat = Number(source.lat);
        place.sourceLon = Number(source.lon);

        place.geo = place.distance <= tolerance
          ? "Concordant"
          : "Écart détecté";
      }

      counts[place.geo]++;
    });

    $("gpsGood").textContent = counts["Concordant"];
    $("gpsBad").textContent = counts["Écart détecté"];
    $("gpsMissing").textContent = counts["Sans source exacte"];
    $("gpsAmbiguous").textContent = counts["Ambigu"];

    const corrections = auditOut
      .filter(x => x.geo === "Écart détecté")
      .map(x => `
 // Fichier : ${x.file}
 // Ligne : ${x.line || "à retrouver"}
 // Écart : ${x.distance.toFixed(1)} mètres
 // Source GPS : ${x.source}
 ${JSON.stringify(x.name)}: {
   lat: ${x.sourceLat},
   lon: ${x.sourceLon}
 },
      `.trim())
      .join("\n\n");

    $("gpsCorrections").textContent = corrections ||
      "Aucune correction proposée. Vérifie les lieux sans source exacte ou ambigus.";

    renderTable();

    if ($("auditStatus")) {
      $("auditStatus").textContent =
        "Comparaison terminée. Les coordonnées proches sont concordantes avec la source fournie, mais cela ne certifie pas indépendamment l'identité du lieu.";
    }
  }

  function connect() {
    createPanel();

    $("gpsCompare").onclick = compareGPS;

    $("gpsCopy").onclick = () => {
      navigator.clipboard.writeText(
        $("gpsCorrections").textContent
      );
    };

    $("gpsDownload").onclick = () => {
      saveFile(
        "corrections-gps-a-verifier.js",
        $("gpsCorrections").textContent
      );
    };
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", connect);
  } else {
    connect();
  }
})();
