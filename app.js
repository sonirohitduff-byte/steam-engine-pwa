
const ENGINE = {
  name: "STEAM ENGINE",
  market: "NIFTY 50",
  timeframes: ["5m", "10m", "15m", "30m"],
  status: "LOADING HISTORICAL DATA"
};

document.addEventListener("DOMContentLoaded", async () => {
  const status = document.getElementById("market-status");
  const probabilityStatus = document.getElementById("probability-status");
  const historyStatus = document.getElementById("history-status");
  const probabilityTable = document.getElementById("probability-table");
  const historyData = document.getElementById("history-data");

  try {
    const response = await fetch(
      "https://steam-engine-api.sonitanuja-28.workers.dev/api/data",
      {
        cache: "no-store"
      }
    );

    if (!response.ok) {
      throw new Error("Historical API data not found");
    }

    const data = await response.json();

    if (data.success !== true) {
      throw new Error("Database API returned an unsuccessful response");
    }

    const events = data.historical_events || [];
    const groups = data.probability_groups || [];

    if (status) {
      status.textContent =
        `HISTORICAL DATA LOADED | ${events.length} EVENTS | ${groups.length} GROUPS`;
    }

    if (probabilityStatus) {
      probabilityStatus.textContent = `${groups.length} groups available`;
    }

    if (historyStatus) {
      historyStatus.textContent = `${events.length} historical events`;
    }

    // Calculate matched outcomes for each pattern group
    const accuracyMap = new Map();

    events.forEach(event => {
      const key = [
        event.timeframe,
        event.pattern,
        event.pivot_name
      ].join("|");

      if (!accuracyMap.has(key)) {
        accuracyMap.set(key, {
          matched: 0,
          total: 0
        });
      }

      const result = accuracyMap.get(key);
      const expected = event.expected_direction;
      const actual = event.outcome;

      if (
        (expected === "UP" || expected === "DOWN") &&
        (actual === "UP" || actual === "DOWN")
      ) {
        result.total++;

        if (expected === actual) {
          result.matched++;
        }
      }
    });

    // Probability table
    if (probabilityTable) {
      if (groups.length === 0) {
        probabilityTable.textContent = "No probability data available.";
      } else {
        const table = document.createElement("table");

        table.innerHTML = `
          <thead>
            <tr>
              <th>Timeframe</th>
              <th>Pattern</th>
              <th>Pivot</th>
              <th>Samples</th>
              <th>UP %</th>
              <th>DOWN %</th>
              <th>95% UP Range</th>
              <th>Matched</th>
              <th>Directional Accuracy</th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody></tbody>
        `;

        const tbody = table.querySelector("tbody");

        groups.forEach(group => {
          const row = document.createElement("tr");

          const key = [
            group.timeframe,
            group.pattern,
            group.pivot_name
          ].join("|");

          const result = accuracyMap.get(key) || {
            matched: 0,
            total: 0
          };

          const accuracy =
            result.total > 0
              ? (result.matched / result.total) * 100
              : null;

          const cells = [
            group.timeframe,
            group.pattern,
            group.pivot_name,
            group.directional_n,
            group.up_pct_beta_smoothed == null
              ? "--"
              : `${Number(group.up_pct_beta_smoothed).toFixed(2)}%`,
            group.down_pct_raw == null
              ? "--"
              : `${Number(group.down_pct_raw).toFixed(2)}%`,
            group.up_wilson_95_low == null ||
            group.up_wilson_95_high == null
              ? "--"
              : `${Number(group.up_wilson_95_low).toFixed(2)}% – ${Number(group.up_wilson_95_high).toFixed(2)}%`,
            `${result.matched} / ${result.total}`,
            result.total < 20 || accuracy === null
              ? "INSUFFICIENT SAMPLE"
              : `${accuracy.toFixed(2)}%`,
            group.evidence_status
          ];

          cells.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value == null ? "--" : String(value);
            row.appendChild(cell);
          });

          tbody.appendChild(row);
        });

        probabilityTable.replaceChildren(table);
      }
    }

    // Historical records: show latest 20
    if (historyData) {
      const sortedEvents = [...events].sort((a, b) =>
        new Date(b.timestamp) - new Date(a.timestamp)
      );

      const recentEvents = sortedEvents.slice(0, 20);

      if (recentEvents.length === 0) {
        historyData.textContent = "No historical events available.";
      } else {
        const table = document.createElement("table");

        table.innerHTML = `
          <thead>
            <tr>
              <th>Date / Time</th>
              <th>Timeframe</th>
              <th>Pattern</th>
              <th>Pivot</th>
              <th>Expected</th>
              <th>Outcome</th>
            </tr>
          </thead>
          <tbody></tbody>
        `;

        const tbody = table.querySelector("tbody");

        recentEvents.forEach(event => {
          const row = document.createElement("tr");

          const cells = [
            event.timestamp,
            event.timeframe,
            event.pattern,
            event.pivot_name,
            event.expected_direction,
            event.outcome
          ];

          cells.forEach(value => {
            const cell = document.createElement("td");
            cell.textContent = value == null ? "--" : String(value);
            row.appendChild(cell);
          });

          tbody.appendChild(row);
        });

        historyData.replaceChildren(table);
      }
    }

    console.log("STEAM ENGINE DATA CONNECTION SUCCESSFUL");
    console.log("Historical Events:", events.length);
    console.log("Probability Groups:", groups.length);

  } catch (error) {
    ENGINE.status = "DATA CONNECTION ERROR";

    if (status) status.textContent = ENGINE.status;
    if (probabilityStatus) probabilityStatus.textContent = "Data unavailable";
    if (historyStatus) historyStatus.textContent = "Data unavailable";
    if (probabilityTable) probabilityTable.textContent = "Could not load probability data.";
    if (historyData) historyData.textContent = "Could not load historical records.";

    console.error("STEAM ENGINE ERROR:", error);
  }
});
