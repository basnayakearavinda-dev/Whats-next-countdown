// Google Calendar all-day event for December 31, 2026.
// Google Calendar uses an exclusive end date for all-day events.
const calendarParams = new URLSearchParams({
  action: "TEMPLATE",
  text: "December 31",
  dates: "20261231/20270101",
  details: "December 31, 2026",
  ctz: "Asia/Colombo"
});

document.getElementById("calendar-link").href =
  "https://calendar.google.com/calendar/render?" + calendarParams.toString();
