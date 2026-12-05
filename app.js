
const ENGINE = {
  name: "STEAM ENGINE",
  market: "NIFTY 50",
  timeframes: ["5m", "10m", "15m", "30m"],
  status: "DATA NOT CONNECTED"
};

document.addEventListener("DOMContentLoaded", () => {
  const status = document.getElementById("market-status");

  if (status) {
    status.textContent = ENGINE.status;
  }

  console.log("STEAM ENGINE initialized");
  console.log("Market:", ENGINE.market);
  console.log("Timeframes:", ENGINE.timeframes.join(", "));
});
