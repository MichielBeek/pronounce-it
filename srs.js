// Decides when a word comes back for practice.

"use strict";

// Spaced repetition: decides when a card comes back. No screen code in here.
// Progress per card looks like: { interval: 3, due: "2026-12-09" }
// "interval" is the waiting time in days. 0 means: still learning, due today.

const SRS = (() => {
  const NEW_PER_DAY = 5;
  const STEPS = [1, 3, 7, 14, 30, 60, 120]; // days, for "Goed"
  const MAX_DAYS = 365;

  // A date as "YYYY-MM-DD" in your own time zone.
  function day(date = new Date()) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function addDays(isoDay, days) {
    const [y, m, d] = isoDay.split("-").map(Number);
    return day(new Date(y, m - 1, d + days));
  }

  function nextInterval(interval, rating) {
    if (rating === "again") return 0;
    const good = interval === 0 ? 1 : STEPS.find((s) => s > interval) || interval * 2;
    let next = good;
    if (rating === "hard") next = interval === 0 ? 1 : Math.max(interval + 1, Math.round(interval * 1.2));
    if (rating === "easy") next = interval === 0 ? 4 : Math.max(Math.round(interval * 2.5), good + 1);
    return Math.min(next, MAX_DAYS);
  }

  function schedule(state, rating, today) {
    const interval = nextInterval(state ? state.interval : 0, rating);
    return { interval, due: addDays(today, interval) };
  }

  // Cards you've seen before that are due today (or overdue), oldest first.
  function dueCards(cards, progress, today) {
    return cards
      .filter((c) => progress[c.id] && progress[c.id].due <= today)
      .sort((a, b) => progress[a.id].due.localeCompare(progress[b.id].due));
  }

  // Cards you've never seen, in the order of the word list.
  function newCards(cards, progress, count) {
    return cards.filter((c) => !progress[c.id]).slice(0, Math.max(0, count));
  }

  return { NEW_PER_DAY, day, addDays, schedule, dueCards, newCards };
})();

if (typeof module !== "undefined") module.exports = SRS; // lets tests load this file
