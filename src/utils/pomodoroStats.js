import { format } from "date-fns";

export const POMODORO_STATS_KEY = "caldo_v2_pomodoro_stats";

function todayKey() {
  return format(new Date(), "yyyy-MM-dd");
}

function emptyStats(dateKey = todayKey()) {
  return {
    dateKey,
    sessions: 0,
    focusSeconds: 0,
  };
}

/** Load today's Pomodoro summary from localStorage (resets when the calendar day changes). */
export function loadPomodoroDailyStats() {
  try {
    const raw = localStorage.getItem(POMODORO_STATS_KEY);
    if (!raw) return emptyStats();
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.dateKey !== todayKey()) return emptyStats();
    return {
      dateKey: parsed.dateKey,
      sessions: Math.max(0, Number(parsed.sessions) || 0),
      focusSeconds: Math.max(0, Number(parsed.focusSeconds) || 0),
    };
  } catch {
    return emptyStats();
  }
}

export function savePomodoroDailyStats(stats) {
  const safe = {
    dateKey: stats?.dateKey || todayKey(),
    sessions: Math.max(0, Number(stats?.sessions) || 0),
    focusSeconds: Math.max(0, Number(stats?.focusSeconds) || 0),
  };
  try {
    localStorage.setItem(POMODORO_STATS_KEY, JSON.stringify(safe));
  } catch {}
  return safe;
}

/** Record a completed focus session. `focusSeconds` is the duration of that block. */
export function recordPomodoroFocusSession(focusSeconds = 0) {
  const current = loadPomodoroDailyStats();
  const next = {
    dateKey: todayKey(),
    sessions: current.sessions + 1,
    focusSeconds: current.focusSeconds + Math.max(0, Math.floor(Number(focusSeconds) || 0)),
  };
  return savePomodoroDailyStats(next);
}

export function formatFocusDuration(totalSeconds) {
  const secs = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  if (minutes > 0) return `${minutes}m`;
  if (secs > 0) return `${secs}s`;
  return "0m";
}
