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

  const candleSection = document.createElement("section");
  candleSection.id = "realtime-candle-section";
  candleSection.className = "card";
  candleSection.innerHTML = `
    <h2>STORED CANDLES - NIFTY 50</h2>
    <p id="candle-status">Connecting to Worker API...</p>
    <div id="candle-data"></div>
  `;
  if (historyData) historyData.insertAdjacentElement("afterend", candleSection);
  else document.querySelector("main")?.appendChild(candleSection);

  const candleStatus = document.getElementById("candle-status");
  const candleData = document.getElementById("candle-data");
  let candleRefreshRunning = false;

  async function loadRealtimeCandles() {
    if (candleRefreshRunning) return;
    candleRefreshRunning = true;

    try {
      const url = new URL(`${API_BASE}/api/realtime-candles`);
      url.searchParams.set("market_index", "NIFTY 50");
      url.searchParams.set("timeframe", "5 Minute");
      url.searchParams.set("limit", "100");

      const response = await fetch(url.toString(), {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" }
      });
      if (!response.ok) throw new Error(`Realtime API HTTP ${response.status}`);

      const data = await response.json();
      if (data.success !== true || !Array.isArray(data.candles)) {
        throw new Error(data.error || "Unexpected realtime API response");
      }

      const candles = data.candles;
      const latest = candles.length ? candles[candles.length - 1] : null;
      ENGINE.status = "LIVE DATA CONNECTED";

      if (status) {
        status.textContent = candles.length
          ? `LIVE DATA CONNECTED | ${candles.length} STORED CANDLES`
          : "API CONNECTED | NO STORED CANDLES";
      }
      if (marketPrice) {
        marketPrice.textContent = latest
          ? formatNumber(latest.close)
          : "--";
      }
      if (scannerStatus) {
        scannerStatus.textContent = "Scanner runs through Cloudflare Worker schedule";
      }
      if (telegramStatus) {
        telegramStatus.textContent = "Worker-managed alerts";
      }

      if (candleStatus) {
        candleStatus.textContent = latest
          ? `${candles.length} candles | Latest stored candle: ${formatTime(latest.candle_time)} | Refreshed: ${new Date().toLocaleTimeString("en-IN")}`
          : "Worker API connected, but no stored candles were returned.";
      }

      if (!candles.length) {
        if (candleData) candleData.textContent = "No stored candles available yet.";
        return;
      }

      const rows = candles.map((candle) => [
        formatTime(candle.candle_time),
        candle.timeframe,
        formatNumber(candle.open),
        formatNumber(candle.high),
        formatNumber(candle.low),
        formatNumber(candle.close),
        candle.volume,
        candle.source
      ]);
      if (candleData) {
        candleData.replaceChildren(makeTable(
          ["Date / Time", "Timeframe", "Open", "High", "Low", "Close", "Volume", "Source"],
          rows
        ));
      }
      console.log("REALTIME CANDLES REFRESHED:", candles.length);
    } catch (error) {
      ENGINE.status = "LIVE DATA NOT CONNECTED";
      if (status) status.textContent = "LIVE DATA NOT CONNECTED | Worker API request failed";
      if (candleStatus) candleStatus.textContent = `Could not load stored candles: ${error.message}`;
      if (marketPrice) marketPrice.textContent = "--";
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
      const groups = Array.isArray(data.probability_groups) ? data.probability_groups : [];

      if (probabilityStatus) probabilityStatus.textContent = `${groups.length} groups available`;
      if (historyStatus) historyStatus.textContent = `${events.length} historical events`;

      const accuracyMap = new Map();
      events.forEach((event) => {
        const key = [event.timeframe, event.pattern, event.pivot_name].join("|");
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
            const key = [group.timeframe, group.pattern, group.pivot_name].join("|");
            const result = accuracyMap.get(key) || { matched: 0, total: 0 };
            const accuracy = result.total > 0 ? (result.matched / result.total) * 100 : null;
            return [
              group.timeframe,
              group.pattern,
              group.pivot_name,
              group.directional_n,
              group.up_pct_beta_smoothed == null ? "--" : `${Number(group.up_pct_beta_smoothed).toFixed(2)}%`,
              group.down_pct_raw == null ? "--" : `${Number(group.down_pct_raw).toFixed(2)}%`,
              group.up_wilson_95_low == null || group.up_wilson_95_high == null
                ? "--"
                : `${Number(group.up_wilson_95_low).toFixed(2)}% – ${Number(group.up_wilson_95_high).toFixed(2)}%`,
              `${result.matched} / ${result.total}`,
              result.total < 20 || accuracy === null ? "INSUFFICIENT SAMPLE" : `${accuracy.toFixed(2)}%`,
              group.evidence_status
            ];
          });
          probabilityTable.replaceChildren(makeTable(
            ["Timeframe", "Pattern", "Pivot", "Samples", "UP %", "DOWN %", "95% UP Range", "Matched", "Directional Accuracy", "Evidence"],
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
});
