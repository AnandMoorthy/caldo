import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Play, Pause, RotateCcw, Settings, X, Focus, Coffee, SkipForward } from "lucide-react";
import {
  DEFAULT_POMODORO_TIMES as DEFAULT_TIMES,
  normalizePomodoroTimes,
  resolvePhaseDuration,
} from "../utils/pomodoroTimes.js";

const POMODORO_PHASES = {
  WORK: 'work',
  SHORT_BREAK: 'shortBreak',
  LONG_BREAK: 'longBreak'
};

const PHASE_THEME = {
  [POMODORO_PHASES.WORK]: {
    title: 'Focus Time',
    accent: 'text-rose-600 dark:text-rose-400',
    ring: 'stroke-rose-500 dark:stroke-rose-400',
    ringTrack: 'stroke-rose-500/15 dark:stroke-rose-400/20',
    soft: 'from-rose-500/15 via-transparent to-transparent dark:from-rose-500/20',
    progress: 'bg-rose-500 dark:bg-rose-400',
    dot: 'bg-rose-500 dark:bg-rose-400',
    button: 'bg-rose-600 hover:bg-rose-500 dark:bg-rose-500 dark:hover:bg-rose-400 text-white',
    icon: Focus,
  },
  [POMODORO_PHASES.SHORT_BREAK]: {
    title: 'Short Break',
    accent: 'text-emerald-600 dark:text-emerald-400',
    ring: 'stroke-emerald-500 dark:stroke-emerald-400',
    ringTrack: 'stroke-emerald-500/15 dark:stroke-emerald-400/20',
    soft: 'from-emerald-500/15 via-transparent to-transparent dark:from-emerald-500/20',
    progress: 'bg-emerald-500 dark:bg-emerald-400',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    button: 'bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white',
    icon: Coffee,
  },
  [POMODORO_PHASES.LONG_BREAK]: {
    title: 'Long Break',
    accent: 'text-sky-600 dark:text-sky-400',
    ring: 'stroke-sky-500 dark:stroke-sky-400',
    ringTrack: 'stroke-sky-500/15 dark:stroke-sky-400/20',
    soft: 'from-sky-500/15 via-transparent to-transparent dark:from-sky-500/20',
    progress: 'bg-sky-500 dark:bg-sky-400',
    dot: 'bg-sky-500 dark:bg-sky-400',
    button: 'bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white',
    icon: Coffee,
  },
};

export default function PomodoroTimer({ 
  isOpen, 
  onClose, 
  currentTask = null,
  onTaskComplete = null 
}) {
  const [phase, setPhase] = useState(POMODORO_PHASES.WORK);
  const [timeLeft, setTimeLeft] = useState(DEFAULT_TIMES.work);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [showSettings, setShowSettings] = useState(false);
  const [customTimes, setCustomTimes] = useState(DEFAULT_TIMES);
  
  const intervalRef = useRef(null);

  // Load settings from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('pomodoro_settings');
    if (saved) {
      try {
        const settings = JSON.parse(saved);
        setCustomTimes(normalizePomodoroTimes(settings.times || {}));
      } catch (e) {
        console.warn('Failed to load Pomodoro settings');
      }
    }
  }, []);

  // Save settings to localStorage
  const saveSettings = useCallback((newTimes) => {
    const normalized = normalizePomodoroTimes(newTimes);
    localStorage.setItem('pomodoro_settings', JSON.stringify({ times: normalized }));
    setCustomTimes(normalized);
  }, []);

  const handlePhaseCompleteRef = useRef(null);
  const phaseCompleteLockRef = useRef(false);

  // Timer logic — never call phase completion inside a setState updater.
  // Returning 0 from the updater after setTimeLeft(break) was racing and left Break at 0:00.
  useEffect(() => {
    if (!isRunning) {
      phaseCompleteLockRef.current = false;
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return undefined;
    }

    if (timeLeft <= 0) {
      if (!phaseCompleteLockRef.current) {
        phaseCompleteLockRef.current = true;
        handlePhaseCompleteRef.current?.();
      }
      return undefined;
    }

    phaseCompleteLockRef.current = false;
    intervalRef.current = setInterval(() => {
      setTimeLeft((prev) => Math.max(0, prev - 1));
    }, 1000);

    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isRunning, timeLeft]);

  // Browser notifications
  useEffect(() => {
    if ('Notification' in window && Notification.permission === 'default') {
      Notification.requestPermission();
    }
  }, []);

  const playNotificationSound = useCallback(() => {
    try {
      // Create a simple beep sound using Web Audio API
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();
      
      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);
      
      oscillator.frequency.setValueAtTime(800, audioContext.currentTime);
      oscillator.frequency.setValueAtTime(600, audioContext.currentTime + 0.1);
      oscillator.frequency.setValueAtTime(800, audioContext.currentTime + 0.2);
      
      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
      
      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.5);
    } catch (error) {
      console.warn('Could not play notification sound:', error);
    }
  }, []);

  const showNotification = useCallback((title, body) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, icon: `${import.meta.env.BASE_URL}icons/icon-192.png` });
    }
    // Play sound notification
    playNotificationSound();
  }, [playNotificationSound]);

  const beginPhase = useCallback((nextPhase, seconds) => {
    const duration = resolvePhaseDuration(nextPhase, { [nextPhase]: seconds }, customTimes);
    setPhase(nextPhase);
    setTimeLeft(duration);
  }, [customTimes]);

  const handlePhaseComplete = useCallback(() => {
    setIsRunning(false);
    
    if (phase === POMODORO_PHASES.WORK) {
      const newSessions = sessionsCompleted + 1;
      setSessionsCompleted(newSessions);
      
      // Check if it's time for a long break (every 4 sessions)
      if (newSessions % 4 === 0) {
        beginPhase(POMODORO_PHASES.LONG_BREAK, customTimes.longBreak);
        showNotification('Long Break Time!', 'Take a 15-minute break. You\'ve completed 4 Pomodoros!');
      } else {
        beginPhase(POMODORO_PHASES.SHORT_BREAK, customTimes.shortBreak);
        showNotification('Break Time!', 'Take a 5-minute break.');
      }
      
      // Mark current task as completed if provided
      if (currentTask && onTaskComplete) {
        onTaskComplete(currentTask);
      }
    } else {
      // Break is over, start work phase
      beginPhase(POMODORO_PHASES.WORK, customTimes.work);
      showNotification('Work Time!', 'Break is over. Time to focus!');
    }
  }, [phase, sessionsCompleted, customTimes, currentTask, onTaskComplete, showNotification, beginPhase]);

  handlePhaseCompleteRef.current = handlePhaseComplete;

  const startTimer = () => {
    setIsRunning(true);
  };

  const pauseTimer = () => {
    setIsRunning(false);
  };

  const resetTimer = () => {
    setIsRunning(false);
    setTimeLeft(resolvePhaseDuration(phase, customTimes));
  };

  const skipPhase = () => {
    // Advance phase without counting a completed focus session or marking the task done
    setIsRunning(false);
    if (phase === POMODORO_PHASES.WORK) {
      beginPhase(POMODORO_PHASES.SHORT_BREAK, customTimes.shortBreak);
    } else {
      beginPhase(POMODORO_PHASES.WORK, customTimes.work);
    }
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const theme = PHASE_THEME[phase] || PHASE_THEME[POMODORO_PHASES.WORK];
  const Icon = theme.icon;
  const total = customTimes[phase] || 1;
  const progress = Math.min(100, Math.max(0, ((total - timeLeft) / total) * 100));
  const circumference = 2 * Math.PI * 88;
  const strokeDashoffset = circumference * (1 - progress / 100);
  const filledDots = phase === POMODORO_PHASES.LONG_BREAK && sessionsCompleted > 0 && sessionsCompleted % 4 === 0
    ? 4
    : sessionsCompleted % 4;

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4"
      >
        <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm" onClick={onClose} />
        <motion.div
          initial={{ opacity: 0, scale: 0.94, y: 12 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: 12 }}
          transition={{ type: 'spring', stiffness: 420, damping: 28 }}
          className="relative w-full max-w-md overflow-hidden rounded-3xl border border-slate-200/80 dark:border-slate-700/80 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl shadow-[0_24px_64px_-16px_rgba(15,23,42,0.45)]"
        >
          <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${theme.soft}`} />

          {/* Header */}
          <div className="relative flex items-center justify-between px-5 pt-5 pb-2">
            <div className="flex items-center gap-2.5">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${theme.accent} bg-white/70 dark:bg-slate-950/40 border border-slate-200/70 dark:border-slate-700/70`}>
                <Icon size={14} strokeWidth={2.5} />
                {theme.title}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => setShowSettings(true)}
                className="p-2 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 rounded-full transition-colors text-slate-500 dark:text-slate-400"
                aria-label="Settings"
              >
                <Settings size={16} />
              </button>
              <button
                onClick={onClose}
                className="p-2 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 rounded-full transition-colors text-slate-500 dark:text-slate-400"
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Timer Display */}
          <div className="relative px-6 pb-6 pt-2 text-center">
            <div className="relative w-56 h-56 mx-auto mb-5">
              <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200" aria-hidden="true">
                <circle
                  cx="100"
                  cy="100"
                  r="88"
                  fill="none"
                  strokeWidth="8"
                  className={theme.ringTrack}
                />
                <motion.circle
                  cx="100"
                  cy="100"
                  r="88"
                  fill="none"
                  strokeWidth="8"
                  strokeLinecap="round"
                  className={theme.ring}
                  strokeDasharray={circumference}
                  animate={{ strokeDashoffset }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className={`text-5xl font-semibold tabular-nums tracking-tight ${theme.accent}`}>
                  {formatTime(timeLeft)}
                </div>
                <div className="mt-3 flex items-center gap-1.5" aria-label={`${sessionsCompleted} sessions completed`}>
                  {Array.from({ length: 4 }).map((_, i) => (
                    <span
                      key={i}
                      className={`h-1.5 w-1.5 rounded-full transition-colors ${
                        i < filledDots ? theme.dot : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  ))}
                </div>
                <div className="mt-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {sessionsCompleted} sessions complete
                </div>
              </div>
            </div>

            {/* Current Task */}
            {currentTask && (
              <div className="mb-5 mx-auto max-w-xs rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-950/40 px-4 py-3 text-left">
                <div className="text-[11px] uppercase tracking-wider font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Working on
                </div>
                <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                  {currentTask.title}
                </div>
              </div>
            )}

            {/* Controls */}
            <div className="flex items-center justify-center gap-2.5">
              {!isRunning ? (
                <button
                  onClick={startTimer}
                  className={`inline-flex items-center gap-2 h-11 px-6 rounded-full font-semibold transition-all active:scale-[0.97] ${theme.button}`}
                >
                  <Play size={18} fill="currentColor" />
                  Start
                </button>
              ) : (
                <button
                  onClick={pauseTimer}
                  className="inline-flex items-center gap-2 h-11 px-6 rounded-full font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-all active:scale-[0.97]"
                >
                  <Pause size={18} fill="currentColor" />
                  Pause
                </button>
              )}
              
              <button
                onClick={resetTimer}
                className="h-11 w-11 inline-flex items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                aria-label="Reset"
              >
                <RotateCcw size={18} />
              </button>
              
              <button
                onClick={skipPhase}
                className="h-11 w-11 inline-flex items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                aria-label="Skip phase"
              >
                <SkipForward size={18} />
              </button>
            </div>
          </div>
        </motion.div>

        {/* Settings Modal */}
        {showSettings && (
          <PomodoroSettings
            customTimes={customTimes}
            onSave={saveSettings}
            onClose={() => setShowSettings(false)}
          />
        )}
      </motion.div>
    </AnimatePresence>
  );
}

// Settings Component
function PomodoroSettings({ customTimes, onSave, onClose }) {
  const [times, setTimes] = useState(customTimes);

  const handleSave = () => {
    onSave(times);
    onClose();
  };

  const updateTime = (phaseKey, minutes) => {
    const parsedMinutes = Number(minutes);
    const safeMinutes = Number.isFinite(parsedMinutes) && parsedMinutes >= 1 ? parsedMinutes : 1;
    setTimes((prev) => ({
      ...prev,
      [phaseKey]: safeMinutes * 60,
    }));
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4 z-10"
    >
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xl w-full max-w-sm overflow-hidden">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h3 className="font-semibold text-slate-900 dark:text-slate-100">Timer settings</h3>
          <button
            onClick={onClose}
            className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors"
          >
            <X size={16} className="text-slate-500 dark:text-slate-400" />
          </button>
        </div>
        
        <div className="px-5 pb-2 space-y-4">
          {[
            { key: 'work', label: 'Focus duration', max: 60 },
            { key: 'shortBreak', label: 'Short break', max: 30 },
            { key: 'longBreak', label: 'Long break', max: 60 },
          ].map(({ key, label, max }) => (
            <label key={key} className="block">
              <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
                {label}
              </span>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max={max}
                  value={times[key] / 60}
                  onChange={(e) => updateTime(key, parseInt(e.target.value) || 1)}
                  className="w-full h-11 px-3.5 pr-12 border border-slate-200 dark:border-slate-700 rounded-2xl bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-slate-400/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400">
                  min
                </span>
              </div>
            </label>
          ))}
        </div>
        
        <div className="flex gap-2.5 p-5">
          <button
            onClick={onClose}
            className="flex-1 h-10 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full transition-colors font-medium"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="flex-1 h-10 bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-full font-semibold hover:bg-slate-800 dark:hover:bg-white transition-colors"
          >
            Save
          </button>
        </div>
      </div>
    </motion.div>
  );
}
