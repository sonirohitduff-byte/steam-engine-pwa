
const ENGINE = {
  name: "STEAM ENGINE",
  market: "NIFTY 50",
  timeframes: ["5m", "10m", "15m", "30m"],
  status: "LOADING HISTORICAL DATA"
};

document.addEventListener("DOMContentLoaded", async () => {
  const status = document.getElementById("market-status");

  if (status) {
    status.textContent = ENGINE.status;
  }

  console.log("STEAM ENGINE initialized");
  console.log("Market:", ENGINE.market);
  console.log("Timeframes:", ENGINE.timeframes.join(", "));

  try {
    const response = await fetch("./steam_engine_data.json", {
      cache: "no-store"
    });

    if (!response.ok) {
      throw new Error("JSON file could not be loaded");
    }

    const data = await response.json();

    const eventCount = data.historical_events.length;
    const groupCount = data.probability_groups.length;

    ENGINE.status = "HISTORICAL DATA LOADED";

    if (status) {
      status.textContent =
        `HISTORICAL DATA LOADED | ${eventCount} EVENTS | ${groupCount} GROUPS`;
    }

    console.log("Historical Events:", eventCount);
    console.log("Probability Groups:", groupCount);
    console.log("STEAM ENGINE DATA CONNECTION SUCCESSFUL");

  } catch (error) {
    ENGINE.status = "DATA CONNECTION ERROR";

    if (status) {
      status.textContent = ENGINE.status;
    }

    console.error("STEAM ENGINE ERROR:", error);
  }
});
