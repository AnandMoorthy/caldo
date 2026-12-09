export const DEFAULT_POMODORO_TIMES = {
  work: 25 * 60,
  shortBreak: 5 * 60,
  longBreak: 15 * 60,
};

/** Coerce saved/custom durations to valid whole seconds (min 1 minute). */
export function normalizePomodoroTimes(times = {}) {
  const read = (key, fallback) => {
    const seconds = Number(times?.[key]);
    if (!Number.isFinite(seconds) || seconds < 60) return fallback;
    return Math.round(seconds);
  };
  return {
    work: read("work", DEFAULT_POMODORO_TIMES.work),
    shortBreak: read("shortBreak", DEFAULT_POMODORO_TIMES.shortBreak),
    longBreak: read("longBreak", DEFAULT_POMODORO_TIMES.longBreak),
  };
}

export function resolvePhaseDuration(phase, times, fallbackTimes = DEFAULT_POMODORO_TIMES) {
  const fromTimes = Number(times?.[phase]);
  if (Number.isFinite(fromTimes) && fromTimes >= 60) return Math.round(fromTimes);
  const fromFallback = Number(fallbackTimes?.[phase]);
  if (Number.isFinite(fromFallback) && fromFallback >= 60) return Math.round(fromFallback);
  return DEFAULT_POMODORO_TIMES.work;
}
