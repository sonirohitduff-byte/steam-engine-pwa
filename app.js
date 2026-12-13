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

  // Keep the existing stored-candle table inside Additional Information.
  const candleSection = document.createElement("section");
  candleSection.id = "realtime-candle-section";
  candleSection.className = "card";
  candleSection.innerHTML = `
    <h3>STORED CANDLES - NIFTY 50 &amp; SENSEX</h3>
    <p id="candle-status">Connecting to Worker API...</p>
    <div id="candle-data"></div>
  `;
  if (historyData) historyData.insertAdjacentElement("afterend", candleSection);
  else document.querySelector("#additional-information")?.appendChild(candleSection);

  const candleStatus = document.getElementById("candle-status");
  const candleData = document.getElementById("candle-data");
  let candleRefreshRunning = false;
  const INDEXES = [
    { key: "nifty", name: "NIFTY 50", chart: "nifty-chart", price: "nifty-price", state: "nifty-status", time: "nifty-chart-time" },
    { key: "sensex", name: "SENSEX", chart: "sensex-chart", price: "sensex-price", state: "sensex-status", time: "sensex-chart-time" }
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
      ctx.fillStyle = "#64748b";
      ctx.font = "12px sans-serif";
      ctx.fillText("No stored candles available", 12, 24);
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
    ctx.strokeStyle = "#e2e8f0"; ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const gy = pad.top + (plotH * i / 3);
      ctx.beginPath(); ctx.moveTo(pad.left, gy); ctx.lineTo(width - pad.right, gy); ctx.stroke();
    }
    const slot = plotW / candles.length;
    const bodyW = Math.max(2, Math.min(12, slot * 0.58));
    candles.forEach((c, i) => {
      const open = Number(c.open), close = Number(c.close), high = Number(c.high), low = Number(c.low);
      if (![open, close, high, low].every(Number.isFinite)) return;
      const x = pad.left + slot * (i + 0.5);
      const rising = close >= open;
      const color = rising ? "#16a34a" : "#dc2626";
      ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, y(high)); ctx.lineTo(x, y(low)); ctx.stroke();
      const top = Math.min(y(open), y(close));
      const bodyH = Math.max(1.5, Math.abs(y(open) - y(close)));
      ctx.fillRect(x - bodyW / 2, top, bodyW, bodyH);
    });
    ctx.fillStyle = "#64748b"; ctx.font = "10px sans-serif";
    ctx.fillText(formatNumber(max), pad.left, height - 6);
    ctx.textAlign = "right"; ctx.fillText(formatNumber(min), width - pad.right, height - 6);
  }

  async function fetchIndexCandles(index) {
    const url = new URL(`${API_BASE}/api/realtime-candles`);
    url.searchParams.set("market_index", index.name);
    url.searchParams.set("timeframe", "5 Minute");
    url.searchParams.set("limit", "100");
    const response = await fetch(url.toString(), { method: "GET", cache: "no-store", headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error(`${index.name}: HTTP ${response.status}`);
    const data = await response.json();
    if (data.success !== true || !Array.isArray(data.candles)) throw new Error(data.error || `${index.name}: invalid API response`);
    return data.candles;
  }

  async function loadRealtimeCandles() {
    if (candleRefreshRunning) return;
    candleRefreshRunning = true;
    try {
      const results = await Promise.all(INDEXES.map(async index => {
        try { return { index, candles: await fetchIndexCandles(index), error: null }; }
        catch (error) { return { index, candles: [], error }; }
      }));
      let totalCandles = 0;
      const tableRows = [];
      results.forEach(({ index, candles, error }) => {
        const priceEl = document.getElementById(index.price);
        const stateEl = document.getElementById(index.state);
        const timeEl = document.getElementById(index.time);
        const canvas = document.getElementById(index.chart);
        const latest = candles.length ? candles[candles.length - 1] : null;
        totalCandles += candles.length;
        if (stateEl) stateEl.textContent = error ? "API ERROR" : (candles.length ? `${candles.length} candles` : "API connected · No candles");
        if (priceEl) priceEl.textContent = latest ? formatNumber(latest.close) : "--";
        if (timeEl) timeEl.textContent = error
          ? `Could not load candles: ${error.message}`
          : latest ? `Latest stored candle: ${formatTime(latest.candle_time)} · Not a live tick price` : "Waiting for stored candles...";
        drawCandlestickChart(canvas, candles);
        candles.forEach(c => tableRows.push([index.name, formatTime(c.candle_time), c.timeframe, formatNumber(c.open), formatNumber(c.high), formatNumber(c.low), formatNumber(c.close), c.volume, c.source]));
      });

      ENGINE.status = results.some(r => r.error) ? "PARTIAL DATA" : "API CONNECTED";
      if (status) status.textContent = `API CONNECTED | ${totalCandles} STORED CANDLES`;
      const niftyLatest = results.find(r => r.index.key === "nifty")?.candles.at(-1);
      if (marketPrice && niftyLatest) marketPrice.textContent = formatNumber(niftyLatest.close);
      if (scannerStatus) scannerStatus.textContent = "Scanner runs through Cloudflare Worker schedule";
      if (telegramStatus) telegramStatus.textContent = "Worker-managed alerts";
      if (candleStatus) candleStatus.textContent = `NIFTY 50: ${results[0].candles.length} · SENSEX: ${results[1].candles.length} stored 5-minute candles · Refreshed ${new Date().toLocaleTimeString("en-IN")}`;
      if (candleData) candleData.replaceChildren(makeTable(["Index", "Date / Time", "Timeframe", "Open", "High", "Low", "Close", "Volume", "Source"], tableRows));
      console.log("REALTIME CANDLES REFRESHED", results.map(r => ({ index: r.index.name, count: r.candles.length, error: r.error?.message || null })));
    } catch (error) {
      ENGINE.status = "LIVE DATA NOT CONNECTED";
      if (status) status.textContent = "LIVE DATA NOT CONNECTED | Worker API request failed";
      if (candleStatus) candleStatus.textContent = `Could not load stored candles: ${error.message}`;
      console.error("CANDLE DATA ERROR:", error);
    } finally { candleRefreshRunning = false; }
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
        if (!groups.length) {
          probabilityTable.textContent = "No probability data available.";
        } else {
          const rows = groups.map((group) => {
            const marketIndex = group.market_index || group.index || "UNKNOWN";
            const key = [marketIndex, group.timeframe, group.pattern, group.pivot_name].join("|");
            const result = accuracyMap.get(key) || { matched: 0, total: 0 };
            const accuracy = result.total > 0 ? (result.matched / result.total) * 100 : null;
            return [
              marketIndex,
              group.timeframe,
              group.pattern,
              group.pivot_name,
              group.total_events,
              group.up_pct_beta_smoothed == null ? "--" : `${Number(group.up_pct_beta_smoothed).toFixed(2)}%`,
              group.down_pct_raw == null ? "--" : `${Number(group.down_pct_raw).toFixed(2)}%`,
              group.neutral_pct == null ? "--" : `${Number(group.neutral_pct).toFixed(2)}%`,
              group.up_wilson_95_low == null || group.up_wilson_95_high == null
                ? "--"
                : `${Number(group.up_wilson_95_low).toFixed(2)}% – ${Number(group.up_wilson_95_high).toFixed(2)}%`,
              `${result.matched} / ${result.total}`,
              result.total < 20 || accuracy === null ? "INSUFFICIENT SAMPLE" : `${accuracy.toFixed(2)}%`,
              group.evidence_status
            ];
          });
          probabilityTable.replaceChildren(makeTable(
            ["Index", "Timeframe", "Pattern", "Pivot", "Total Samples (30 Days)", "UP %", "DOWN %", "NEUTRAL %", "95% UP Range", "Matched Signals", "Directional Accuracy", "Evidence Status"],
            rows
          ));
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
