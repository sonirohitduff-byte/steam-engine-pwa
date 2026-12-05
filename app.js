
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
    const response = await fetch("./steam_engine_data.json", {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("Historical JSON file not found");
    }

    const data = await response.json();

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
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody></tbody>
        `;

        const tbody = table.querySelector("tbody");

        groups.forEach(group => {
          const row = document.createElement("tr");

          const cells = [
            group.timeframe,
            group.pattern,
            group.pivot_name,
            group.directional_n,
            group.up_pct_beta_smoothed,
            group.down_pct_raw,
            `${group.up_wilson_95_low}% – ${group.up_wilson_95_high}%`,
            group.evidence_status
          ];

          cells.forEach((value, index) => {
            const cell = document.createElement("td");

            if (index === 4 || index === 5) {
              cell.textContent =
                value == null ? "--" : `${Number(value).toFixed(1)}%`;
            } else {
              cell.textContent = value == null ? "--" : String(value);
            }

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

          cells.forEach((value, index) => {
  const cell = document.createElement("td");

  if (index === 4 || index === 5) {
    cell.textContent =
      value == null ? "--" : `${Number(value).toFixed(2)}%`;
  }
  else if (index === 6) {
    const range = value == null ? "--" :
      value.replace(/[\d.]+/g, n => Number(n).toFixed(2));

    cell.textContent = range;
  }
  else {
    cell.textContent = value == null ? "--" : String(value);
  }

  row.appendChild(cell);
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
