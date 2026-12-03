import assert from "node:assert/strict";
import {
  formatFocusDuration,
  loadPomodoroDailyStats,
  recordPomodoroFocusSession,
  savePomodoroDailyStats,
  POMODORO_STATS_KEY,
} from "./pomodoroStats.js";
import { format } from "date-fns";

function resetStorage() {
  globalThis.localStorage?.removeItem?.(POMODORO_STATS_KEY);
}

// Minimal localStorage polyfill for Node
if (!globalThis.localStorage) {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

resetStorage();

assert.equal(formatFocusDuration(0), "0m");
assert.equal(formatFocusDuration(45), "45s");
assert.equal(formatFocusDuration(60), "1m");
assert.equal(formatFocusDuration(90), "1m");
assert.equal(formatFocusDuration(3600), "1h");
assert.equal(formatFocusDuration(3900), "1h 5m");

let stats = loadPomodoroDailyStats();
assert.equal(stats.sessions, 0);
assert.equal(stats.focusSeconds, 0);
assert.equal(stats.dateKey, format(new Date(), "yyyy-MM-dd"));

stats = recordPomodoroFocusSession(25 * 60);
assert.equal(stats.sessions, 1);
assert.equal(stats.focusSeconds, 25 * 60);

stats = recordPomodoroFocusSession(5 * 60);
assert.equal(stats.sessions, 2);
assert.equal(stats.focusSeconds, 30 * 60);

savePomodoroDailyStats({ dateKey: "2000-01-01", sessions: 9, focusSeconds: 999 });
stats = loadPomodoroDailyStats();
assert.equal(stats.sessions, 0, "stale day should reset");
assert.equal(stats.focusSeconds, 0);

console.log("pomodoroStats.test.js: ok");
