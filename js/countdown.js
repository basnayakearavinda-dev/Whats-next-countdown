// Target: December 31, 2026 at 00:00 in Sri Lanka (UTC+05:30).
// The explicit UTC offset makes the target independent of the visitor's device timezone.
const target = new Date("2026-12-31T00:00:00+05:30").getTime();
const pad = n => String(n).padStart(2, "0");
const fields = {
  days: document.getElementById("days"),
  hours: document.getElementById("hours"),
  minutes: document.getElementById("minutes"),
  seconds: document.getElementById("seconds")
};

function updateCountdown() {
  const remaining = Math.max(0, target - Date.now());
  const totalSeconds = Math.floor(remaining / 1000);
  const values = {
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };
  for (const [id, value] of Object.entries(values)) {
    fields[id].textContent = pad(value);
  }
  if (remaining <= 0) {
    clearInterval(timerId);
  }
}

const timerId = setInterval(updateCountdown, 250);
updateCountdown();
