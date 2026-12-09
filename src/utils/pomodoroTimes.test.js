import assert from "node:assert/strict";
import {
  DEFAULT_POMODORO_TIMES,
  normalizePomodoroTimes,
  resolvePhaseDuration,
} from "./pomodoroTimes.js";

assert.deepEqual(normalizePomodoroTimes(), DEFAULT_POMODORO_TIMES);
assert.deepEqual(normalizePomodoroTimes({}), DEFAULT_POMODORO_TIMES);

// Zero / invalid break durations must fall back (this was showing as 0:00)
assert.deepEqual(
  normalizePomodoroTimes({ work: 25 * 60, shortBreak: 0, longBreak: 0 }),
  DEFAULT_POMODORO_TIMES
);
assert.deepEqual(
  normalizePomodoroTimes({ work: "nope", shortBreak: null, longBreak: undefined }),
  DEFAULT_POMODORO_TIMES
);
assert.deepEqual(
  normalizePomodoroTimes({ work: 30, shortBreak: 59, longBreak: -5 }),
  DEFAULT_POMODORO_TIMES
);

assert.deepEqual(
  normalizePomodoroTimes({ work: 30 * 60, shortBreak: 8 * 60, longBreak: 20 * 60 }),
  { work: 30 * 60, shortBreak: 8 * 60, longBreak: 20 * 60 }
);

assert.equal(resolvePhaseDuration("shortBreak", { shortBreak: 0 }), DEFAULT_POMODORO_TIMES.shortBreak);
assert.equal(resolvePhaseDuration("shortBreak", { shortBreak: 5 * 60 }), 5 * 60);
assert.equal(resolvePhaseDuration("longBreak", {}, { longBreak: 15 * 60 }), 15 * 60);

console.log("pomodoroTimes.test.js: ok");
