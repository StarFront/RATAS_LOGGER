const REQUIRED_CHEST_COLUMNS = [
  "fecha",
  "jugador",
  "objeto",
  "encantamiento",
  "calidad",
  "cantidad",
];

const REQUIRED_COMBAT_COLUMNS = [
  "timestamp_utc",
  "looted_by__name",
  "item_id",
  "item_name",
  "quantity",
];

const ALBION_RENDER_BASE = "https://render.albiononline.com/v1/item/";
const ITEM_ICON_SIZE = 128;

const state = {
  chestRows: [],
  combatRows: [],
  compareRows: [],
  stripGroups: [],
  totals: [],
  filters: {
    player: "all",
    item: "",
    onlyMissing: false,
  },
};

const elements = {
  chestDrop: document.getElementById("chest-drop"),
  chestInput: document.getElementById("chest-input"),
  chestStatus: document.getElementById("chest-status"),
  combatDrop: document.getElementById("combat-drop"),
  combatInput: document.getElementById("combat-input"),
  combatStatus: document.getElementById("combat-status"),
  playerFilter: document.getElementById("player-filter"),
  itemFilter: document.getElementById("item-filter"),
  missingFilter: document.getElementById("missing-filter"),
  resultBody: document.getElementById("result-body"),
  blockList: document.getElementById("block-list"),
  totalsBody: document.getElementById("totals-body"),
  errorBox: document.getElementById("error-box"),
  statItems: document.getElementById("stat-items"),
  statPlayers: document.getElementById("stat-players"),
  statMissing: document.getElementById("stat-missing"),
};

function init() {
  setupDropzone(elements.chestDrop, elements.chestInput, handleChestFile);
  setupDropzone(elements.combatDrop, elements.combatInput, handleCombatFile);

  elements.playerFilter.addEventListener("change", (event) => {
    state.filters.player = event.target.value;
    applyFilters();
  });

  elements.itemFilter.addEventListener("input", (event) => {
    state.filters.item = event.target.value;
    applyFilters();
  });

  elements.missingFilter.addEventListener("change", (event) => {
    state.filters.onlyMissing = event.target.checked;
    applyFilters();
  });
}

function setupDropzone(dropEl, inputEl, onFile) {
  dropEl.addEventListener("click", () => inputEl.click());

  inputEl.addEventListener("change", (event) => {
    const file = event.target.files[0];
    if (file) {
      onFile(file);
    }
    inputEl.value = "";
  });

  dropEl.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropEl.classList.add("is-dragover");
  });

  dropEl.addEventListener("dragleave", () => {
    dropEl.classList.remove("is-dragover");
  });

  dropEl.addEventListener("drop", (event) => {
    event.preventDefault();
    dropEl.classList.remove("is-dragover");
    const file = event.dataTransfer.files[0];
    if (file) {
      onFile(file);
    }
  });
}

async function handleChestFile(file) {
  clearError();
  setLoading(elements.chestDrop, true);
  try {
    const text = await readFileText(file);
    const parsed = parseCSV(text);
    validateColumns(parsed.headers, REQUIRED_CHEST_COLUMNS, "Chest loot");
    state.chestRows = parsed.rows;
    updateStatus(
      elements.chestStatus,
      `${file.name} • ${parsed.rows.length} filas • sep: ${labelSeparator(parsed.separator)}`,
      "ok"
    );
  } catch (error) {
    state.chestRows = [];
    updateStatus(elements.chestStatus, `Error: ${error.message}`, "error");
    showError(error.message);
  } finally {
    setLoading(elements.chestDrop, false);
  }

  tryAnalyze();
}

async function handleCombatFile(file) {
  clearError();
  setLoading(elements.combatDrop, true);
  try {
    const text = await readFileText(file);
    const parsed = parseCSV(text);
    validateColumns(parsed.headers, REQUIRED_COMBAT_COLUMNS, "Combat loot");
    state.combatRows = parsed.rows.map((row) => ({
      ...row,
      timestamp_local: toLocalDate(row.timestamp_utc),
    }));
    updateStatus(
      elements.combatStatus,
      `${file.name} • ${parsed.rows.length} filas • sep: ${labelSeparator(parsed.separator)}`,
      "ok"
    );
  } catch (error) {
    state.combatRows = [];
    updateStatus(elements.combatStatus, `Error: ${error.message}`, "error");
    showError(error.message);
  } finally {
    setLoading(elements.combatDrop, false);
  }

  tryAnalyze();
}

function tryAnalyze() {
  if (!state.chestRows.length || !state.combatRows.length) {
    return;
  }

  const combatGrouped = groupLoot(state.combatRows, "combat");
  const chestGrouped = groupLoot(state.chestRows, "chest");
  state.compareRows = compareLoot(combatGrouped, chestGrouped);
  state.stripGroups = buildStripGroups(state.compareRows, state.combatRows);
  state.totals = calculateTotals(state.compareRows);

  renderPlayerFilter(state.compareRows);
  applyFilters();
  renderTotals(state.totals);
  updateStats(state.compareRows);
}

function updateStats(rows) {
  const playerSet = new Set(rows.map((row) => normalizeText(row.player)));
  const missingCount = rows.filter((row) => row.status !== "Depositado completo").length;

  elements.statItems.textContent = formatNumber(rows.length);
  elements.statPlayers.textContent = formatNumber(playerSet.size);
  elements.statMissing.textContent = formatNumber(missingCount);
}

function applyFilters() {
  if (!state.compareRows.length) {
    return;
  }

  const itemTerm = normalizeText(state.filters.item);

  const filtered = state.compareRows.filter((row) => {
    if (state.filters.player !== "all") {
      if (normalizeText(row.player) !== state.filters.player) {
        return false;
      }
    }

    if (itemTerm) {
      const normalizedItem = normalizeText(row.item);
      if (!normalizedItem.includes(itemTerm)) {
        return false;
      }
    }

    if (state.filters.onlyMissing && row.status === "Depositado completo") {
      return false;
    }

    return true;
  });

  renderTable(filtered);
  renderStripBlocks(filterStripGroups(state.stripGroups, itemTerm));
}

function renderPlayerFilter(rows) {
  const players = Array.from(new Set(rows.map((row) => row.player))).sort((a, b) =>
    a.localeCompare(b, "es", { sensitivity: "base" })
  );

  elements.playerFilter.innerHTML = "";

  const defaultOption = document.createElement("option");
  defaultOption.value = "all";
  defaultOption.textContent = "Todos";
  elements.playerFilter.appendChild(defaultOption);

  for (const player of players) {
    const option = document.createElement("option");
    option.value = normalizeText(player);
    option.textContent = player;
    elements.playerFilter.appendChild(option);
  }

  if (!players.length) {
    state.filters.player = "all";
  } else if (!players.some((player) => normalizeText(player) === state.filters.player)) {
    state.filters.player = "all";
    elements.playerFilter.value = "all";
  } else {
    elements.playerFilter.value = state.filters.player;
  }
}

function renderTable(rows) {
  if (!rows.length) {
    elements.resultBody.innerHTML =
      '<tr><td colspan="6" class="empty">Sin resultados con estos filtros.</td></tr>';
    return;
  }

  elements.resultBody.innerHTML = rows
    .map((row) => {
      const statusClass = getStatusClass(row.status);
      const chipClass = row.status === "Depositado completo" ? "success" : "danger";

      return `
        <tr class="${statusClass}">
          <td>${escapeHtml(row.player)}</td>
          <td>${renderItemCell(row)}</td>
          <td>${formatNumber(row.looted)}</td>
          <td>${formatNumber(row.deposited)}</td>
          <td>${formatNumber(row.difference)}</td>
          <td>
            <span class="status-chip ${chipClass}">${escapeHtml(row.status)}</span>
          </td>
        </tr>
      `;
    })
    .join("");
}

function renderStripBlocks(groups) {
  if (!elements.blockList) {
    return;
  }

  if (!groups.length) {
    elements.blockList.innerHTML = '<div class="empty">Sin resultados con estos filtros.</div>';
    return;
  }

  elements.blockList.innerHTML = groups.map(renderPlayerStrip).join("");
}

function renderPlayerStrip(group) {
  const itemCount = group.items.length;
  const guildLabel = group.guild ? escapeHtml(group.guild) : "Sin gremio";

  const itemsMarkup = group.items
    .map((item) => {
      const variant = item.status === "Depositado completo" ? "success" : "danger";
      const quantity =
        item.status === "Depositado completo" ? item.deposited : item.missing;
      const detail = `Loot: ${formatNumber(item.looted)} | Dep: ${formatNumber(
        item.deposited
      )} | Falta: ${formatNumber(item.missing)}`;
      return renderStripItem(item, variant, quantity, detail);
    })
    .join("");

  return `
    <article class="player-strip">
      <div class="player-info">
        <div class="player-name">
          ${escapeHtml(group.player)} <span class="player-count">(${itemCount})</span>
        </div>
        <div class="player-guild">${guildLabel}</div>
      </div>
      <div class="player-items">${itemsMarkup}</div>
    </article>
  `;
}

function renderStripItem(item, variant, quantity, detail) {
  const itemName = escapeHtml(item.item);
  const imageUrl = item.itemId ? escapeHtml(getItemImageUrl(item.itemId)) : "";
  const dataAttrs = item.itemId ? ` data-item-id="${escapeHtml(item.itemId)}"` : "";
  const figureContent = imageUrl
    ? `<img src="${imageUrl}" alt="${itemName}" loading="lazy"${dataAttrs} onerror="handleItemImageError(this)" />
       <span class="strip-fallback">?</span>`
    : '<span class="strip-fallback">?</span>';
  const noImageClass = imageUrl ? "" : " no-image";

  return `
    <div class="strip-item ${variant}${noImageClass}" title="${escapeHtml(detail)}">
      ${figureContent}
      <span class="strip-overlay"></span>
      <span class="strip-qty">${formatNumber(quantity)}</span>
    </div>
  `;
}

function renderItemCell(row) {
  const itemName = escapeHtml(row.item);
  const imageUrl = row.itemId ? escapeHtml(getItemImageUrl(row.itemId)) : "";
  const dataAttrs = row.itemId ? ` data-item-id="${escapeHtml(row.itemId)}"` : "";

  if (!imageUrl) {
    return `
      <div class="item-cell no-image">
        <span class="item-fallback">?</span>
        <span>${itemName}</span>
      </div>
    `;
  }

  return `
    <div class="item-cell">
      <img
        class="item-icon"
        src="${imageUrl}"
        alt="${itemName}"
        loading="lazy"${dataAttrs}
        onerror="handleItemImageError(this)"
      />
      <span class="item-fallback">?</span>
      <span>${itemName}</span>
    </div>
  `;
}

function renderTotals(totals) {
  if (!totals.length) {
    elements.totalsBody.innerHTML =
      '<tr><td colspan="4" class="empty">Sin datos.</td></tr>';
    return;
  }

  elements.totalsBody.innerHTML = totals
    .map((row) => {
      return `
        <tr>
          <td>${escapeHtml(row.player)}</td>
          <td>${formatNumber(row.looted)}</td>
          <td>${formatNumber(row.deposited)}</td>
          <td>${formatPercent(row.pct)}</td>
        </tr>
      `;
    })
    .join("");
}

function parseCSV(text) {
  const separator = detectSeparator(text);
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n").filter((line) => line.trim() !== "");

  if (!lines.length) {
    throw new Error("CSV vacio.");
  }

  const rawHeaders = parseLine(lines[0], separator);
  const headers = rawHeaders.map(normalizeHeader);
  const rows = [];

  for (let i = 1; i < lines.length; i += 1) {
    const values = parseLine(lines[i], separator);

    if (values.length === 1 && values[0].trim() === "") {
      continue;
    }

    const row = {};
    for (let j = 0; j < headers.length; j += 1) {
      const key = headers[j] || `col_${j}`;
      row[key] = (values[j] ?? "").trim();
    }
    rows.push(row);
  }

  return { separator, headers, rows };
}

function parseLine(line, separator) {
  const result = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === separator && !inQuotes) {
      result.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  result.push(current);
  return result;
}

function detectSeparator(text) {
  const firstLine = text.split(/\r?\n/).find((line) => line.trim() !== "") || "";
  const candidates = [",", ";", "\t"];

  let best = ",";
  let bestScore = -1;

  for (const candidate of candidates) {
    const score = countChar(firstLine, candidate);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }

  if (bestScore <= 0) {
    const secondLine = text
      .split(/\r?\n/)
      .slice(1)
      .find((line) => line.trim() !== "") || "";

    for (const candidate of candidates) {
      const score = countChar(secondLine, candidate);
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
  }

  return best;
}

function countChar(text, char) {
  let count = 0;
  for (const current of text) {
    if (current === char) {
      count += 1;
    }
  }
  return count;
}

function normalizeHeader(value) {
  let header = String(value ?? "");
  if (header.charCodeAt(0) === 0xfeff) {
    header = header.slice(1);
  }
  return header.trim().toLowerCase();
}

function normalizeText(value) {
  if (value == null) {
    return "";
  }
  return String(value)
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\uFFFD/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function groupLoot(rows, type) {
  const grouped = new Map();

  for (const row of rows) {
    if (type === "combat") {
      const playerRaw = row.looted_by__name || "";
      const itemRaw = row.item_name || "";
      const itemIdRaw = row.item_id || "";
      const quantity = toNumber(row.quantity);

      if (!playerRaw || !itemRaw || quantity <= 0) {
        continue;
      }

      const playerKey = normalizeText(playerRaw);
      const itemKey = normalizeText(itemRaw);
      const key = `${playerKey}||${itemKey}`;
      const itemId = itemIdRaw.trim();

      const entry = grouped.get(key) || {
        player: playerRaw.trim(),
        playerKey,
        item: itemRaw.trim(),
        itemKey,
        itemId,
        quantity: 0,
      };

      entry.quantity += quantity;
      if (!entry.itemId && itemId) {
        entry.itemId = itemId;
      }
      grouped.set(key, entry);
    } else if (type === "chest") {
      const playerRaw = row.jugador || "";
      const itemRaw = row.objeto || "";
      const quantity = toNumber(row.cantidad);

      if (!playerRaw || !itemRaw) {
        continue;
      }

      if (quantity < 0) {
        continue;
      }

      const playerKey = normalizeText(playerRaw);
      const itemKey = normalizeText(itemRaw);
      const key = `${playerKey}||${itemKey}`;

      const entry = grouped.get(key) || {
        player: playerRaw.trim(),
        playerKey,
        item: itemRaw.trim(),
        itemKey,
        quantity: 0,
      };

      entry.quantity += quantity;
      grouped.set(key, entry);
    }
  }

  return grouped;
}

function compareLoot(combatMap, chestMap) {
  const results = [];

  for (const entry of combatMap.values()) {
    const key = `${entry.playerKey}||${entry.itemKey}`;
    const chestEntry = chestMap.get(key);
    const deposited = chestEntry ? chestEntry.quantity : 0;
    const hasDeposit = chestMap.has(key);
    const looted = entry.quantity;
    const missing = Math.max(looted - deposited, 0);

    let status = "Depositado completo";
    if (!hasDeposit) {
      status = "No depositado";
    } else if (deposited < looted) {
      status = "Faltante";
    }

    results.push({
      player: entry.player,
      item: entry.item,
      itemId: entry.itemId,
      looted,
      deposited,
      difference: missing,
      status,
      missing,
    });
  }

  results.sort((a, b) => {
    if (b.missing !== a.missing) {
      return b.missing - a.missing;
    }
    const playerCompare = a.player.localeCompare(b.player, "es", { sensitivity: "base" });
    if (playerCompare !== 0) {
      return playerCompare;
    }
    return a.item.localeCompare(b.item, "es", { sensitivity: "base" });
  });

  return results;
}

function buildStripGroups(compareRows, combatRows) {
  const guildMap = buildGuildMap(combatRows);
  const groups = new Map();

  for (const row of compareRows) {
    const playerKey = normalizeText(row.player);
    const group = groups.get(playerKey) || {
      player: row.player,
      playerKey,
      guild: guildMap.get(playerKey) || "",
      items: [],
    };

    group.items.push({
      item: row.item,
      itemKey: normalizeText(row.item),
      itemId: row.itemId || "",
      status: row.status,
      looted: row.looted,
      deposited: row.deposited,
      missing: row.difference,
    });

    groups.set(playerKey, group);
  }

  const result = Array.from(groups.values()).map((group) => ({
    ...group,
    items: group.items.sort((a, b) => {
      const statusRankA = a.status === "Depositado completo" ? 1 : 0;
      const statusRankB = b.status === "Depositado completo" ? 1 : 0;
      if (statusRankA !== statusRankB) {
        return statusRankA - statusRankB;
      }
      if (b.missing !== a.missing) {
        return b.missing - a.missing;
      }
      return a.item.localeCompare(b.item, "es", { sensitivity: "base" });
    }),
  }));

  result.sort((a, b) => a.player.localeCompare(b.player, "es", { sensitivity: "base" }));
  return result;
}

function filterStripGroups(groups, itemTerm) {
  return groups
    .filter((group) => {
      if (state.filters.player !== "all") {
        return normalizeText(group.player) === state.filters.player;
      }
      return true;
    })
    .map((group) => {
      const filteredItems = group.items.filter((item) => {
        if (itemTerm && !normalizeText(item.item).includes(itemTerm)) {
          return false;
        }
        if (state.filters.onlyMissing && item.status === "Depositado completo") {
          return false;
        }
        return true;
      });

      return { ...group, items: filteredItems };
    })
    .filter((group) => group.items.length > 0);
}

function buildGuildMap(rows) {
  const playerGuildCounts = new Map();

  for (const row of rows) {
    const player = row.looted_by__name || "";
    const guild = row.looted_by__guild || "";

    if (!player || !guild) {
      continue;
    }

    const key = normalizeText(player);
    const counts = playerGuildCounts.get(key) || new Map();
    counts.set(guild, (counts.get(guild) || 0) + 1);
    playerGuildCounts.set(key, counts);
  }

  const result = new Map();

  for (const [key, counts] of playerGuildCounts.entries()) {
    let bestGuild = "";
    let bestCount = -1;

    for (const [guild, count] of counts.entries()) {
      if (count > bestCount) {
        bestGuild = guild;
        bestCount = count;
      }
    }

    if (bestGuild) {
      result.set(key, bestGuild);
    }
  }

  return result;
}

function calculateTotals(rows) {
  const totalsMap = new Map();

  for (const row of rows) {
    const key = normalizeText(row.player);
    const entry = totalsMap.get(key) || {
      player: row.player,
      looted: 0,
      deposited: 0,
    };

    entry.looted += row.looted;
    entry.deposited += row.deposited;
    totalsMap.set(key, entry);
  }

  return Array.from(totalsMap.values())
    .map((entry) => ({
      ...entry,
      pct: entry.looted > 0 ? (entry.deposited / entry.looted) * 100 : 100,
    }))
    .sort((a, b) => b.pct - a.pct);
}

function validateColumns(headers, required, label) {
  const missing = required.filter((column) => !headers.includes(column));
  if (missing.length) {
    throw new Error(`${label}: faltan columnas -> ${missing.join(", ")}`);
  }
}

function labelSeparator(separator) {
  if (separator === "\t") {
    return "tab";
  }
  if (separator === ";") {
    return ";";
  }
  return ",";
}

function getItemImageUrl(itemId) {
  if (!itemId) {
    return "";
  }
  return `${ALBION_RENDER_BASE}${encodeURIComponent(itemId)}.png?quality=1&size=${ITEM_ICON_SIZE}`;
}

function handleItemImageError(img) {
  if (!img || !img.dataset) {
    return;
  }

  const parent = img.closest(".strip-item, .item-cell");
  const itemId = img.dataset.itemId || "";

  if (img.dataset.fallbackTried !== "1" && itemId.includes("@")) {
    img.dataset.fallbackTried = "1";
    img.src = getItemImageUrl(itemId.split("@")[0]);
    return;
  }

  if (parent) {
    parent.classList.add("no-image");
  }
  img.remove();
}

function toNumber(value) {
  if (value == null) {
    return 0;
  }
  const cleaned = String(value).trim().replace(",", ".");
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toLocalDate(value) {
  if (!value) {
    return "";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleString();
}

function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.readAsText(file, "utf-8");
  });
}

function setLoading(element, isLoading) {
  element.classList.toggle("loading", isLoading);
}

function updateStatus(element, text, status) {
  element.textContent = text;
  element.classList.remove("ok", "error");
  if (status === "ok") {
    element.classList.add("ok");
  }
  if (status === "error") {
    element.classList.add("error");
  }
}

function showError(message) {
  elements.errorBox.textContent = message;
  elements.errorBox.classList.add("show");
}

function clearError() {
  elements.errorBox.textContent = "";
  elements.errorBox.classList.remove("show");
}

function getStatusClass(status) {
  if (status === "Depositado completo") {
    return "status-complete";
  }
  if (status === "Faltante") {
    return "status-missing";
  }
  return "status-none";
}

function formatNumber(value) {
  if (!Number.isFinite(value)) {
    return "0";
  }
  return value.toLocaleString("en-US");
}

function formatPercent(value) {
  if (!Number.isFinite(value)) {
    return "0%";
  }
  return `${value.toFixed(1)}%`;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

init();
