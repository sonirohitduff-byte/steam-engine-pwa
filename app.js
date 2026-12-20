const ENGINE = {
  name: "STEAM ENGINE",
  market: "NIFTY 50",
  timeframes: ["5m", "10m", "15m", "30m"],
  status: "CONNECTING"
};

const API_BASE = "https://steam-engine-api.sonitanuja-28.workers.dev";

const formatNumber = (value) => {
  const number = Number(value);
  return Number.isFinite(number)
    ? number.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : "--";
};

const formatTime = (value) => {
  if (!value) return "--";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
};

function makeTable(headers, rows) {
  const table = document.createElement("table");
  const thead = document.createElement("thead");
  const headRow = document.createElement("tr");
  headers.forEach((header) => {
    const th = document.createElement("th");
    th.textContent = header;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = document.createElement("tbody");
  rows.forEach((values) => {
    const tr = document.createElement("tr");
    values.forEach((value) => {
      const td = document.createElement("td");
      td.textContent = value == null ? "--" : String(value);
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  return table;
}

document.addEventListener("DOMContentLoaded", async () => {
  const status = document.getElementById("market-status");
  const marketPrice = document.getElementById("market-price");
  const probabilityStatus = document.getElementById("probability-status");
  const historyStatus = document.getElementById("history-status");
  const probabilityTable = document.getElementById("probability-table");
  const historyData = document.getElementById("history-data");
  const scannerStatus = document.getElementById("scanner-status");
  const telegramStatus = document.getElementById("telegram-status");

  // Use the two Stored Candles containers already present in index.html.
  // This avoids creating a second, duplicate candle table.
  let candleRefreshRunning = false;
  const TIMEFRAMES = ["5 Minute", "10 Minute", "15 Minute", "30 Minute"];
  const INDEXES = [
    {
      key: "nifty", name: "NIFTY 50", chart: "nifty-chart", price: "nifty-price",
      state: "nifty-status", time: "nifty-chart-time", table: "nifty-candle-data", tableStatus: "nifty-candle-status"
    },
    {
      key: "sensex", name: "SENSEX", chart: "sensex-chart", price: "sensex-price",
      state: "sensex-status", time: "sensex-chart-time", table: "sensex-candle-data", tableStatus: "sensex-candle-status"
    }
  ];

  function drawCandlestickChart(canvas, candles) {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(280, Math.floor(rect.width || canvas.parentElement?.clientWidth || 280));
    const height = Math.max(180, Math.floor(rect.height || 220));
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    if (!candles.length) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px sans-serif";
      ctx.fillText("No stored 5-minute candles available", 12, 24);
      return;
    }

    const pad = { top: 12, right: 12, bottom: 22, left: 12 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const values = candles.flatMap(c => [Number(c.high), Number(c.low)]).filter(Number.isFinite);
    if (!values.length) return;
    let min = Math.min(...values), max = Math.max(...values);
    if (max === min) { const spread = Math.max(Math.abs(max) * 0.001, 1); min -= spread; max += spread; }
    const y = value => pad.top + ((max - value) / (max - min)) * plotH;
    ctx.strokeStyle = "#334155"; ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const gy = pad.top + (plotH * i / 3);
      ctx.beginPath(); ctx.moveTo(pad.left, gy); ctx.lineTo(width - pad.right, gy); ctx.stroke();
    }
    const slot = plotW / candles.length;
    const bodyW = Math.max(2, Math.min(12, slot * 0.58));
    candles.forEach(c => {
      const open = Number(c.open), close = Number(c.close), high = Number(c.high), low = Number(c.low);
      if (![open, close, high, low].every(Number.isFinite)) return;
      const i = candles.indexOf(c);
      const x = pad.left + slot * (i + 0.5);
      const color = close >= open ? "#16a34a" : "#dc2626";
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, y(high)); ctx.lineTo(x, y(low)); ctx.stroke();
      const top = Math.min(y(open), y(close));
      const bodyH = Math.max(1.5, Math.abs(y(open) - y(close)));
      ctx.fillRect(x - bodyW / 2, top, bodyW, bodyH);
    });
    ctx.fillStyle = "#94a3b8"; ctx.font = "10px sans-serif";
    ctx.fillText(formatNumber(max), pad.left, height - 6);
    ctx.textAlign = "right"; ctx.fillText(formatNumber(min), width - pad.right, height - 6);
  }

  async function fetchIndexCandles(index, timeframe) {
    const url = new URL(`${API_BASE}/api/realtime-candles`);
    url.searchParams.set("market_index", index.name);
    url.searchParams.set("timeframe", timeframe);
    url.searchParams.set("limit", "100");
    const response = await fetch(url.toString(), {
      method: "GET", cache: "no-store", headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error(`${index.name} ${timeframe}: HTTP ${response.status}`);
    const data = await response.json();
    if (data.success !== true || !Array.isArray(data.candles)) {
      throw new Error(data.error || `${index.name} ${timeframe}: invalid API response`);
    }
    return data.candles;
  }

  async function loadRealtimeCandles() {
    if (candleRefreshRunning) return;
    candleRefreshRunning = true;
    try {
      const jobs = INDEXES.flatMap(index => TIMEFRAMES.map(async timeframe => {
        try {
          return { index, timeframe, candles: await fetchIndexCandles(index, timeframe), error: null };
        } catch (error) {
          return { index, timeframe, candles: [], error };
        }
      }));
      const results = await Promise.all(jobs);
      let totalCandles = 0;
      let hasErrors = false;

      for (const index of INDEXES) {
        const indexResults = results.filter(result => result.index.key === index.key);
        const fiveMinute = indexResults.find(result => result.timeframe === "5 Minute");
        const latest = fiveMinute?.candles.length ? fiveMinute.candles[fiveMinute.candles.length - 1] : null;
        const priceEl = document.getElementById(index.price);
        const stateEl = document.getElementById(index.state);
        const timeEl = document.getElementById(index.time);
        const canvas = document.getElementById(index.chart);
        const tableEl = document.getElementById(index.table);
        const tableStatusEl = document.getElementById(index.tableStatus);

        const tableRows = [];
        let indexTotal = 0;
        indexResults.forEach(result => {
          totalCandles += result.candles.length;
          indexTotal += result.candles.length;
          if (result.error) hasErrors = true;
          result.candles.forEach(candle => tableRows.push([
            result.timeframe, formatTime(candle.candle_time), formatNumber(candle.open),
            formatNumber(candle.high), formatNumber(candle.low), formatNumber(candle.close),
            candle.volume ?? "--", candle.source ?? "--"
          ]));
        });

        if (stateEl) stateEl.textContent = fiveMinute?.error
          ? "5m API ERROR" : (fiveMinute?.candles.length ? `${fiveMinute.candles.length} · 5m candles` : "API connected · No 5m candles");
        if (priceEl) priceEl.textContent = latest ? formatNumber(latest.close) : "--";
        if (timeEl) timeEl.textContent = fiveMinute?.error
          ? `Could not load 5m candles: ${fiveMinute.error.message}`
          : latest ? `Latest stored 5-minute candle: ${formatTime(latest.candle_time)} · Not a live tick price`
            : "Waiting for stored 5-minute candles...";
        drawCandlestickChart(canvas, fiveMinute?.candles || []);

        if (tableStatusEl) {
          const failedFrames = indexResults.filter(result => result.error).map(result => result.timeframe);
          tableStatusEl.textContent = failedFrames.length
            ? `${indexTotal} candles loaded · unavailable: ${failedFrames.join(", ")} · Refreshed ${new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}`
            : `${indexTotal} stored candles across 5 / 10 / 15 / 30 minutes · Refreshed ${new Date().toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata" })}`;
        }
        if (tableEl) tableEl.replaceChildren(makeTable(
          ["Timeframe", "Date / Time", "Open", "High", "Low", "Close", "Volume", "Source"], tableRows
        ));
      }

      ENGINE.status = hasErrors ? "PARTIAL DATA" : "API CONNECTED";
      if (status) status.textContent = `API ${hasErrors ? "PARTIALLY CONNECTED" : "CONNECTED"} | ${totalCandles} STORED CANDLES · 5/10/15/30m`;
      const niftyFive = results.find(r => r.index.key === "nifty" && r.timeframe === "5 Minute");
      const niftyLatest = niftyFive?.candles.length ? niftyFive.candles[niftyFive.candles.length - 1] : null;
      if (marketPrice && niftyLatest) marketPrice.textContent = formatNumber(niftyLatest.close);
      if (scannerStatus) scannerStatus.textContent = "Scanner runs through Cloudflare Worker schedule";
      if (telegramStatus) telegramStatus.textContent = "Worker-managed alerts";
      console.log("REALTIME CANDLES REFRESHED", results.map(r => ({
        index: r.index.name, timeframe: r.timeframe, count: r.candles.length, error: r.error?.message || null
      })));
    } catch (error) {
      ENGINE.status = "LIVE DATA NOT CONNECTED";
      if (status) status.textContent = "LIVE DATA NOT CONNECTED | Worker API request failed";
      console.error("CANDLE DATA ERROR:", error);
    } finally {
      candleRefreshRunning = false;
    }
  }

  async function loadHistoricalData() {
    try {
      const response = await fetch(`${API_BASE}/api/data`, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`Historical API HTTP ${response.status}`);

      const data = await response.json();
      if (data.success !== true) throw new Error(data.error || "Historical API returned unsuccessful response");

      const events = Array.isArray(data.historical_events) ? data.historical_events : [];
      const rollingEvents = Array.isArray(data.probability_events_30d)
        ? data.probability_events_30d : [];
      const groups = Array.isArray(data.probability_groups) ? data.probability_groups : [];

      if (probabilityStatus) probabilityStatus.textContent = `${groups.length} groups · rolling 30 days`;
      if (historyStatus) historyStatus.textContent = `${events.length} historical events · all-time`;

      const accuracyMap = new Map();
      rollingEvents.forEach((event) => {
        const marketIndex = event.market_index || event.index || "UNKNOWN";
        const key = [marketIndex, event.timeframe, event.pattern, event.pivot_name].join("|");
        if (!accuracyMap.has(key)) accuracyMap.set(key, { matched: 0, total: 0 });
        const result = accuracyMap.get(key);
        const expected = event.expected_direction;
        const actual = event.outcome;
        if (["UP", "DOWN"].includes(expected) && ["UP", "DOWN"].includes(actual)) {
          result.total++;
          if (expected === actual) result.matched++;
        }
      });

      if (probabilityTable) {
        {
          const escapeHtml = (value) => String(value ?? "--").replace(/[&<>"']/g, ch => ({
            "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
          }[ch]));
          const pct = (value) => value == null || !Number.isFinite(Number(value)) ? "--" : `${Number(value).toFixed(2)}%`;
          const candleArt = (pattern) => {
            const p = String(pattern || "").toLowerCase();
            let bodies = '';
            if (p.includes("shooting star")) {
              bodies = '<path d="M18 5V31"/><rect x="14" y="25" width="8" height="7" rx="1"/><path d="M42 12V32"/><rect x="38" y="25" width="8" height="8" rx="1"/><path d="M66 4V33"/><rect x="62" y="25" width="8" height="7" rx="1"/>';
            } else if (p.includes("dragonfly")) {
              // Dragonfly Doji: open and close near the high, with a long lower shadow and virtually no upper shadow.
              bodies = '<path d="M18 8V35"/><path d="M11 8H25"/><path d="M42 7V36"/><path d="M35 7H49"/><path d="M66 9V35"/><path d="M59 9H73"/>';
            } else if (p.includes("gravestone")) {
              bodies = '<path d="M18 5V33"/><path d="M13 32H23"/><path d="M42 4V33"/><path d="M37 32H47"/><path d="M66 6V33"/><path d="M61 32H71"/>';
            } else if (p.includes("inverted hammer")) {
              // Inverted Hammer: small body near the bottom, long upper wick.
              bodies = '<path d="M18 4V32"/><rect x="14" y="25" width="8" height="7" rx="1"/><path d="M42 3V33"/><rect x="38" y="25" width="8" height="7" rx="1"/><path d="M66 5V32"/><rect x="62" y="25" width="8" height="7" rx="1"/>';
            } else if (p.includes("hammer") || p.includes("hanging man")) {
              // Hammer: small body near the top, long lower wick.
              bodies = '<path d="M18 8V35"/><rect x="14" y="8" width="8" height="7" rx="1"/><path d="M42 6V36"/><rect x="38" y="7" width="8" height="7" rx="1"/><path d="M66 8V35"/><rect x="62" y="8" width="8" height="7" rx="1"/>';
            } else if (p.includes("engulf")) {
              bodies = '<path d="M18 8V32"/><rect x="14" y="14" width="8" height="12" rx="1"/><path d="M42 5V34"/><rect x="36" y="10" width="12" height="20" rx="1"/><path d="M66 8V32"/><rect x="62" y="13" width="8" height="13" rx="1"/>';
            } else if (p.includes("doji")) {
              bodies = '<path d="M18 7V33"/><path d="M11 20H25"/><path d="M42 5V34"/><path d="M35 19H49"/><path d="M66 7V33"/><path d="M59 20H73"/>';
            } else {
              bodies = '<path d="M18 7V34"/><rect x="14" y="15" width="8" height="12" rx="1"/><path d="M42 4V35"/><rect x="38" y="11" width="8" height="17" rx="1"/><path d="M66 8V33"/><rect x="62" y="13" width="8" height="12" rx="1"/>';
            }
            return `<svg class="pattern-candle" viewBox="0 0 84 40" role="img" aria-label="${escapeHtml(pattern)} candle illustration"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${bodies}</g></svg>`;
          };

          const normalizeIndex = (group) => {
            const raw = String(group.market_index || group.index || "UNKNOWN").toUpperCase();
            if (raw.includes("NIFTY")) return "NIFTY 50";
            if (raw.includes("SENSEX")) return "SENSEX";
            return raw;
          };

          const byIndex = new Map();
          groups.forEach(group => {
            const marketIndex = normalizeIndex(group);
            if (!byIndex.has(marketIndex)) byIndex.set(marketIndex, []);
            byIndex.get(marketIndex).push(group);
          });

          const indexOrder = ["NIFTY 50", "SENSEX"];
          // Always render both supported indices, even when one has zero resolved samples.
          const orderedIndexes = [...new Set([...indexOrder, ...byIndex.keys()])];
          const pendingByIndex = new Map();
          rollingEvents.forEach(event => {
            if (["UP", "DOWN", "FLAT"].includes(String(event.outcome || "").toUpperCase())) return;
            const marketIndex = normalizeIndex(event);
            pendingByIndex.set(marketIndex, (pendingByIndex.get(marketIndex) || 0) + 1);
          });

          const indexSectionsHtml = orderedIndexes.map(marketIndex => {
            const indexGroups = byIndex.get(marketIndex) || [];
            const pendingCount = pendingByIndex.get(marketIndex) || 0;
            if (!indexGroups.length) {
              return `<section class="prob-index-section">
                <div class="prob-index-section-heading">
                  <div><h2>${escapeHtml(marketIndex)}</h2><p>0 candle patterns · 0 resolved groups · 0 samples</p></div>
                  <span class="prob-index-section-tag">INDEX PROBABILITY</span>
                </div>
                <div class="prob-empty">${pendingCount > 0 ? `${pendingCount} signal${pendingCount === 1 ? "" : "s"} waiting for 3 subsequent candles to resolve. No completed samples yet.` : "No resolved samples yet. The section will populate when an eligible pattern is recorded near a daily pivot and its outcome is resolved."}</div>
              </section>`;
            }
            const byPattern = new Map();
            indexGroups.forEach(group => {
              const pattern = group.pattern || "Unknown Pattern";
              if (!byPattern.has(pattern)) byPattern.set(pattern, []);
              byPattern.get(pattern).push(group);
            });

            const cardsHtml = [...byPattern.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([pattern, patternGroups]) => {
              const rowsHtml = patternGroups.map(group => {
                const sourceIndex = group.market_index || group.index || "UNKNOWN";
                const key = [sourceIndex, group.timeframe, group.pattern, group.pivot_name].join("|");
                const result = accuracyMap.get(key) || { matched: 0, total: 0 };
                const accuracy = result.total > 0 ? (result.matched / result.total) * 100 : null;
                const evidence = String(group.evidence_status || "--");
                return `<tr>
                  <td>${escapeHtml(group.timeframe || "--")}</td>
                  <td>${escapeHtml(group.pivot_name || "--")}</td>
                  <td class="numeric-cell">${escapeHtml(group.total_events ?? "--")}</td>
                  <td class="up-cell">${pct(group.up_pct_beta_smoothed)}</td>
                  <td class="down-cell">${pct(group.down_pct_raw)}</td>
                  <td>${pct(group.neutral_pct)}</td>
                  <td>${group.up_wilson_95_low == null || group.up_wilson_95_high == null ? "--" : `${pct(group.up_wilson_95_low)} – ${pct(group.up_wilson_95_high)}`}</td>
                  <td>${result.matched} / ${result.total}</td>
                  <td class="${accuracy == null ? "pending-cell" : "accuracy-cell"}">${accuracy == null ? "PENDING" : `${accuracy.toFixed(2)}%`}</td>
                  <td><span class="evidence-chip">${escapeHtml(evidence)}</span></td>
                </tr>`;
              }).join("");
              const sampleCount = patternGroups.reduce((sum, g) => sum + (Number(g.total_events) || 0), 0);
              return `<article class="prob-pattern-card">
                <div class="prob-pattern-heading">
                  <div class="prob-pattern-title-wrap">${candleArt(pattern)}<div><h3>${escapeHtml(pattern)}</h3><p>${patternGroups.length} data group${patternGroups.length === 1 ? "" : "s"} · ${sampleCount.toLocaleString("en-IN")} samples</p></div></div>
                  <span class="prob-pattern-badge">30 DAY HISTORY</span>
                </div>
                <div class="prob-table-scroll"><table class="prob-pattern-table"><thead><tr><th>Timeframe</th><th>Pivot</th><th>Samples</th><th>UP %</th><th>DOWN %</th><th>NEUTRAL %</th><th>95% UP Range</th><th>Matched</th><th>Accuracy</th><th>Evidence</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>
              </article>`;
            }).join("");

            const totalSamples = indexGroups.reduce((sum, group) => sum + (Number(group.total_events) || 0), 0);
            return `<section class="prob-index-section">
              <div class="prob-index-section-heading">
                <div><h2>${escapeHtml(marketIndex)}</h2><p>${byPattern.size} candle patterns · ${indexGroups.length} data groups · ${totalSamples.toLocaleString("en-IN")} samples</p></div>
                <span class="prob-index-section-tag">INDEX PROBABILITY</span>
              </div>
              <div class="prob-pattern-list">${cardsHtml}</div>
            </section>`;
          }).join("");

          probabilityTable.innerHTML = `<div class="prob-index-sections">${indexSectionsHtml}</div>`;
        }
      }

      if (historyData) {
        const recentEvents = [...events]
          .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
          .slice(0, 20);
        if (!recentEvents.length) {
          historyData.textContent = "No historical events available.";
        } else {
          const rows = recentEvents.map((event) => [
            formatTime(event.timestamp),
            event.timeframe,
            event.pattern,
            event.pivot_name,
            event.expected_direction,
            event.outcome
          ]);
          historyData.replaceChildren(makeTable(
            ["Date / Time", "Timeframe", "Pattern", "Pivot", "Expected", "Outcome"],
            rows
          ));
        }
      }

      console.log("STEAM ENGINE HISTORICAL DATA LOADED", {
        historical_events: events.length,
        probability_groups: groups.length
      });
    } catch (error) {
      if (probabilityStatus) probabilityStatus.textContent = "Data unavailable";
      if (historyStatus) historyStatus.textContent = "Data unavailable";
      if (probabilityTable) probabilityTable.textContent = "Could not load probability data.";
      if (historyData) historyData.textContent = "Could not load historical records.";
      console.error("STEAM ENGINE HISTORICAL DATA ERROR:", error);
    }
  }

  await Promise.all([loadHistoricalData(), loadRealtimeCandles()]);

  // Dashboard refreshes stored candles every 60 seconds; scanner schedule is unchanged.
  setInterval(() => {
    if (!document.hidden) loadRealtimeCandles();
  }, 60 * 1000);
  window.addEventListener("resize", () => { if (!document.hidden) loadRealtimeCandles(); });
});
