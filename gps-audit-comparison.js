/* TRANSPIX GPS AUDIT — COMPARATEUR GPS */
(() => {
  "use strict";

  const $ = id => document.getElementById(id);
const NEW_PLACES_KEY = "transprixGpsNewPlaces";

function loadNewPlaces() {
  try {
    return JSON.parse(
      localStorage.getItem(NEW_PLACES_KEY) || "[]"
    );
  } catch (e) {
    return [];
  }
}

function saveNewPlaces(places) {
  localStorage.setItem(
    NEW_PLACES_KEY,
    JSON.stringify(places)
  );
}
  function saveAsNewPlace(source) {
  const city = prompt("Dans quelle ville se trouve ce lieu ?");
  if (!city || !city.trim()) return;

  const type = prompt(
    "Quel est le type de ce lieu ?",
    source.type === "inconnu" ? "" : source.type
  );

  const places = loadNewPlaces();

  const duplicate = places.some(place =>
    Number(place.lat) === Number(source.sourceLat) &&
    Number(place.lon) === Number(source.sourceLon)
  );

  if (duplicate) {
    alert("Ce point GPS existe déjà dans la liste des nouveaux lieux.");
    return;
  }
  const existingMatches = Array.isArray(auditOut)
    ? auditOut
        .map(place => ({
          ...place,
          distance: distanceM(
            {
              lat: Number(source.sourceLat),
              lon: Number(source.sourceLon)
            },
            {
              lat: Number(place.lat),
              lon: Number(place.lon)
            }
          )
        }))
        .filter(place =>
          Number.isFinite(place.distance) &&
          place.distance <= 20
        )
        .sort((a, b) => a.distance - b.distance)
    : [];

  if (existingMatches.length) {
    const details = existingMatches.map(place =>
      `${place.name} — ${place.file}, ligne ${place.line} — ${place.distance.toFixed(1)} m`
    ).join("\n");

    const proceed = confirm(
      "ATTENTION : un ou plusieurs lieux TransPrix sont déjà très proches :\n\n" +
      details +
      "\n\nAprès vérification, confirmes-tu qu'il s'agit bien d'un nouveau lieu distinct ?"
    );

    if (!proceed) return;
  }
  places.push({
    name: source.sourceName,
    city: city.trim(),
    type: type && type.trim() ? type.trim() : "À confirmer",
    lat: Number(source.sourceLat),
    lon: Number(source.sourceLon),
    sourceUrl: source.sourceUrl || "",
    status: "À vérifier"
  });

  saveNewPlaces(places);
  renderNewPlaces();

  alert("Nouveau lieu enregistré dans la liste séparée.");
}
  function renderNewPlaces() {
  const container = $("gpsNewPlaces");
  if (!container) return;

  const places = loadNewPlaces();

  if (!places.length) {
    container.innerHTML =
      "Aucun nouveau lieu enregistré pour le moment.";
    return;
  }

  container.innerHTML = places.map((place, index) => `
    <div class="candidate-item">
      <h4>${esc(place.name || "Nom à confirmer")}</h4>
      <p><strong>Ville :</strong> ${esc(place.city || "À confirmer")}</p>
      <p><strong>Type :</strong> ${esc(place.type || "À confirmer")}</p>
      <p><strong>Latitude :</strong> ${esc(place.lat ?? "—")}</p>
      <p><strong>Longitude :</strong> ${esc(place.lon ?? "—")}</p>
      <p><strong>État :</strong> ${esc(place.status || "À vérifier")}</p>
      <p>
        ${place.sourceUrl
          ? `<a href="${esc(place.sourceUrl)}" target="_blank" rel="noopener noreferrer">Ouvrir la source GPS</a>`
          : "Aucune source GPS"}
      </p>
    </div>
  `).join("");
}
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
  // Recherche aussi les lieux portant un nom ressemblant,
  // même lorsque leur position dépasse le rayon GPS choisi.
  function findNameMatches(source) {
    if (!Array.isArray(auditOut)) return [];

    const sourceType = detectType(source.name);

    return auditOut
      .map(place => {
        const similarity = nameSimilarity(
          source.name,
          place.name
        );

        if (similarity <= 0) return null;

        const placeType = detectType(place.name);

        if (
          sourceType !== "inconnu" &&
          placeType !== "inconnu" &&
          sourceType !== placeType
        ) return null;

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

        return {
          file: place.file,
          line: place.line,
          name: place.name,
          lat: Number(place.lat),
          lon: Number(place.lon),
          type: placeType,
          similarity,
          distance
        };
      })
      .filter(Boolean)
      .sort((a, b) =>
        b.similarity - a.similarity ||
        a.distance - b.distance
      );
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

<h4>Nouveaux lieux à intégrer dans TransPrix</h4>

<p>
  Les lieux sans candidat TransPrix pourront être examinés ici,
  puis conservés séparément après confirmation.
  Aucun lieu ne sera ajouté automatiquement.
</p>

<div id="gpsNewPlaces">
  Aucun nouveau lieu enregistré pour le moment.
</div>
    `;

    $("auditResults").closest(".scroll")
      ?.insertAdjacentElement("beforebegin", panel);
    renderNewPlaces();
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
        // Récupérer les lieux déjà vérifiés et enregistrés.
    let verifiedKeys = new Set();

    try {
      const saved = JSON.parse(
        localStorage.getItem('transprixGpsAuditVerified') || '[]'
      );

      if (Array.isArray(saved)) {
        verifiedKeys = new Set(saved);
      }
    } catch (e) {
      verifiedKeys = new Set();
    }

    linksOut.forEach(source => {
      if (
        !source.ok ||
        !Number.isFinite(Number(source.lat)) ||
        !Number.isFinite(Number(source.lon))
      ) return;

      const sourceType = detectType(source.name);

      const candidates = auditOut
        .map(place => {
                    // Ne jamais reproposer un lieu déjà vérifié.
          const verificationKey =
            `${place.file}::${place.name}::${place.lat}::${place.lon}`;

          if (place.verified || verifiedKeys.has(verificationKey)) {
            return null;
          }
          const placeLat = Number(place.lat);
          const placeLon = Number(place.lon);

          if (
            !Number.isFinite(placeLat) ||
            !Number.isFinite(placeLon)
          ) return null;

          const placeType = detectType(place.name);

          // Écarter seulement les types connus et incompatibles.
          if (
            sourceType !== "inconnu" &&
            placeType !== "inconnu" &&
            sourceType !== placeType
          ) return null;

          const similarity = nameSimilarity(
            source.name,
            place.name
          );

        // Ne pas rejeter un candidat uniquement parce que son nom est différent.

          const distance = distanceM(
            {
              lat: Number(source.lat),
              lon: Number(source.lon)
            },
            {
              lat: placeLat,
              lon: placeLon
            }
          );

          if (distance > tolerance) return null;

          return {
            file: place.file,
            line: place.line,
            name: place.name,
            lat: placeLat,
            lon: placeLon,
            type: placeType,
            typeStatus:
              sourceType === "inconnu" || placeType === "inconnu"
                ? "Type à confirmer"
                : "Types compatibles",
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
        typeStatus:
          sourceType === "inconnu"
            ? "Type à confirmer"
            : "Type détecté",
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

    results.forEach((source, sourceIndex) => {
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
            <strong>Statut du type :</strong> ${esc(source.typeStatus)}
(${esc(source.type)})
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
          <div class="candidate-item" style="
            border:1px solid #d5dce5;
            border-radius:12px;
            padding:16px;
            margin:14px 0;
            background:#fff;
          ">
            <h3 style="margin-top:0;">
              ${esc(candidate.name)}
            </h3>

            <p style="margin:6px 0;color:#555;">
              Fichier : <strong>${esc(candidate.file)}</strong>
              — Ligne : <strong>${candidate.line || "À retrouver"}</strong>
            </p>

            <div style="
              display:grid;
              grid-template-columns:repeat(auto-fit,minmax(190px,1fr));
              gap:12px;
              margin:16px 0;
            ">
              <div style="
                background:#f1f5f9;
                padding:12px;
                border-radius:8px;
              ">
                <strong>Coordonnées de la source</strong>
                <p>${source.sourceLat}, ${source.sourceLon}</p>
              </div>

              <div style="
                background:#f1f5f9;
                padding:12px;
                border-radius:8px;
              ">
                <strong>Coordonnées TransPrix</strong>
                <p>${candidate.lat}, ${candidate.lon}</p>
              </div>
            </div>

            <p style="
              font-size:20px;
              font-weight:bold;
              margin:12px 0;
            ">
              Distance : ${candidate.distance.toFixed(1)} mètres
            </p>

            <p>
              Ressemblance des noms :
              ${(candidate.similarity * 100).toFixed(1)} %
            </p>

            <p style="
              background:#fff7ed;
              padding:10px;
              border-radius:8px;
            ">
              À confirmer : vérifie que la source et le lieu TransPrix
              désignent bien le même endroit.
            </p>

            <a href="${candidateMap}" target="_blank"
               rel="noopener noreferrer">
              Voir le point TransPrix sur Google Maps
            </a>
            <button
  type="button"
  class="gps-validate-match"
  data-source-index="${sourceIndex}"
  data-candidate-index="${index}"
  style="display:block;width:100%;margin-top:16px;padding:13px;border:0;border-radius:8px;background:#167a52;color:white;font-weight:bold;cursor:pointer;"
>
  Valider et enregistrer la source
</button>
          </div>
        `;
      });
      html += `</section>`;
    });

    container.innerHTML = html;

container.querySelectorAll("[data-validate-match], .gps-validate-match").forEach(button => {
  button.addEventListener("click", () => {
    const sourceIndex = Number(button.dataset.sourceIndex);
    const candidateIndex = Number(button.dataset.candidateIndex);

    const source = results[sourceIndex];
    const candidate = source?.candidates?.[candidateIndex];

    if (!source || !candidate || !source.sourceUrl) {
      alert("Impossible de retrouver le candidat ou son lien source.");
      return;
    }

    const confirmed = confirm(
      `Confirmer que "${candidate.name}" correspond bien à "${source.sourceName}" ?\n\nLa source sera enregistrée et le lieu marqué comme vérifié.`
    );

    if (!confirmed) return;

    const saved = window.saveVerifiedGpsMatch(
      candidate,
      source.sourceUrl
    );

    if (saved) {
      button.textContent = "Source enregistrée · Lieu vérifié";
      button.disabled = true;
    }
  });
  });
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

    const tolerance = Math.max(50,
      Math.min(5000, Number($("gpsTolerance").value) || 500)
    );

    const results = findGPSCandidates(tolerance);

    const totalCandidates = results.reduce(
      (total, source) => total + source.candidates.length,
      0
    );

    const sourcesWithCandidates = results.filter(
      source => source.candidates.length > 0
    ).length;

    const sourcesWithoutCandidates = results.filter(
      source => source.candidates.length === 0
    ).length;

    const sourcesAmbiguous = results.filter(
      source => source.candidates.length > 1
    ).length;

    $("gpsGood").textContent = sourcesWithCandidates;
    $("gpsBad").textContent = totalCandidates;
    $("gpsMissing").textContent = sourcesWithoutCandidates;
    $("gpsAmbiguous").textContent = sourcesAmbiguous;

    renderCandidates(results);

    $("gpsCorrections").textContent =
      "Aucune correction automatique. Examine les candidats et confirme manuellement chaque association avant toute modification.";

    if ($("auditStatus")) {
      $("auditStatus").textContent =
        `Recherche terminée : ${totalCandidates} candidat(s) trouvé(s) dans un rayon de ${tolerance} mètres. Aucune coordonnée ni aucun statut n'a été modifié.`;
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
