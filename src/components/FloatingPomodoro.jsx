import React, { useState, useEffect, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Play, Pause, RotateCcw, X, Settings, Coffee, Focus, SkipForward } from "lucide-react";
import { parseISO, isAfter, startOfDay, isBefore, endOfDay } from "date-fns";
import { recordPomodoroFocusSession } from "../utils/pomodoroStats.js";
import {
  DEFAULT_POMODORO_TIMES as DEFAULT_TIMES,
  normalizePomodoroTimes,
  resolvePhaseDuration,
} from "../utils/pomodoroTimes.js";

const SNOOZE_SECONDS = 5 * 60;
const GENTLE_CUE_SECONDS = 15;

const POMODORO_PHASES = {
  WORK: 'work',
  SHORT_BREAK: 'shortBreak',
  LONG_BREAK: 'longBreak'
};

const PHASE_THEME = {
  [POMODORO_PHASES.WORK]: {
    label: 'Focus',
    accent: 'text-rose-600 dark:text-rose-400',
    ring: 'stroke-rose-500 dark:stroke-rose-400',
    ringTrack: 'stroke-rose-500/15 dark:stroke-rose-400/20',
    soft: 'from-rose-500/10 via-transparent to-transparent dark:from-rose-500/15',
    dot: 'bg-rose-500 dark:bg-rose-400',
    button: 'bg-rose-600 hover:bg-rose-500 dark:bg-rose-500 dark:hover:bg-rose-400 text-white',
    icon: Focus,
  },
  [POMODORO_PHASES.SHORT_BREAK]: {
    label: 'Break',
    accent: 'text-emerald-600 dark:text-emerald-400',
    ring: 'stroke-emerald-500 dark:stroke-emerald-400',
    ringTrack: 'stroke-emerald-500/15 dark:stroke-emerald-400/20',
    soft: 'from-emerald-500/10 via-transparent to-transparent dark:from-emerald-500/15',
    dot: 'bg-emerald-500 dark:bg-emerald-400',
    button: 'bg-emerald-600 hover:bg-emerald-500 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white',
    icon: Coffee,
  },
  [POMODORO_PHASES.LONG_BREAK]: {
    label: 'Long Break',
    accent: 'text-sky-600 dark:text-sky-400',
    ring: 'stroke-sky-500 dark:stroke-sky-400',
    ringTrack: 'stroke-sky-500/15 dark:stroke-sky-400/20',
    soft: 'from-sky-500/10 via-transparent to-transparent dark:from-sky-500/15',
    dot: 'bg-sky-500 dark:bg-sky-400',
    button: 'bg-sky-600 hover:bg-sky-500 dark:bg-sky-500 dark:hover:bg-sky-400 text-white',
    icon: Coffee,
  },
};

export default function FloatingPomodoro({ 
  isVisible, 
  onClose, 
  currentTask = null,
  onTaskComplete = null,
  onRunningStateChange = null,
  onDailyStatsChange = null,
  autoStart = false,
  onAutoStartHandled = null,
}) {
  const [phase, setPhase] = useState(POMODORO_PHASES.WORK);
  const [timeLeft, setTimeLeft] = useState(DEFAULT_TIMES.work);
  const [phaseDuration, setPhaseDuration] = useState(DEFAULT_TIMES.work);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionsCompleted, setSessionsCompleted] = useState(0);
  const [customTimes, setCustomTimes] = useState(DEFAULT_TIMES);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [currentTaskId, setCurrentTaskId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState(customTimes);
  const gentleCuePlayedRef = useRef(false);
  
  // Check if Pomodoro should be disabled based on task date
  const isPomodoroDisabled = () => {
    if (!currentTask) return false;
    
    const taskDate = currentTask.due || currentTask.dateKey;
    if (!taskDate) return false;
    
    const today = new Date();
    const taskDateObj = parseISO(taskDate);
    
    // Disable if task is for past or future dates (only allow today)
    return isBefore(taskDateObj, startOfDay(today)) || isAfter(taskDateObj, endOfDay(today));
  };
  
  const intervalRef = useRef(null);
  const widgetRef = useRef(null);

  // Load settings once on mount (do not reset the active phase timer)
  useEffect(() => {
    const saved = localStorage.getItem('pomodoro_settings');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const times = normalizePomodoroTimes(parsed.times || {});
        setCustomTimes(times);
        setSettings(times);
        setTimeLeft(times.work);
        setPhaseDuration(times.work);
      } catch (e) {
        console.warn('Failed to load Pomodoro settings');
      }
    }
  }, []);

  // Get widget dimensions based on screen size
  const getWidgetDimensions = () => {
    const isMobile = window.innerWidth < 640; // sm breakpoint
    return {
      width: isMobile ? Math.min(340, window.innerWidth - 24) : 320,
      height: showSettings ? (isMobile ? 268 : 248) : (isMobile ? 156 : 148)
    };
  };

  // Keep the widget above the bottom nav (and view island on desktop tasks)
  const getMaxY = (dimensions = getWidgetDimensions()) => {
    const isMobile = window.innerWidth < 640;
    const bottomReserve = isMobile ? 96 : 72; // floating island / desktop island clearance
    return Math.max(0, window.innerHeight - dimensions.height - bottomReserve);
  };

  // Get default position based on screen size
  const getDefaultPosition = () => {
    const isMobile = window.innerWidth < 640;
    const dimensions = getWidgetDimensions();
    
    if (isMobile) {
      // Center horizontally, sit above the bottom nav so task actions stay clickable
      return {
        x: (window.innerWidth - dimensions.width) / 2,
        y: getMaxY(dimensions)
      };
    } else {
      // Bottom-right above the view island / chrome
      return {
        x: window.innerWidth - dimensions.width - 20,
        y: getMaxY(dimensions)
      };
    }
  };

  // Load position from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('pomodoro_position');
    const dimensions = getWidgetDimensions();
    
    if (saved) {
      try {
        const pos = JSON.parse(saved);
        // Validate position is within viewport
        const maxX = window.innerWidth - dimensions.width;
        const maxY = getMaxY(dimensions);
        
        // If position is invalid (e.g., from desktop to mobile switch), use default
        if (pos.x < 0 || pos.x > maxX || pos.y < 0 || pos.y > maxY) {
          setPosition(getDefaultPosition());
        } else {
          setPosition(pos);
        }
      } catch (e) {
        setPosition(getDefaultPosition());
      }
    } else {
      setPosition(getDefaultPosition());
    }
  }, []);

  // Reset timer when task changes
  useEffect(() => {
    if (currentTask && currentTask.id !== currentTaskId) {
      setCurrentTaskId(currentTask.id);
      // Reset timer state for new task
      setIsRunning(false);
      setPhase(POMODORO_PHASES.WORK);
      setTimeLeft(customTimes.work);
      setPhaseDuration(customTimes.work);
      setSessionsCompleted(0);
      gentleCuePlayedRef.current = false;
    }
  }, [currentTask, currentTaskId, customTimes.work]);

  // Notify parent component when running state changes (shared with task list UI)
  useEffect(() => {
    if (onRunningStateChange) {
      onRunningStateChange({
        isRunning,
        currentTask: isRunning ? currentTask : null,
        timeLeft: isRunning ? timeLeft : null,
        phase: isRunning ? phase : null,
        totalTime: isRunning ? phaseDuration : null,
        endingSoon: isRunning && timeLeft > 0 && timeLeft <= GENTLE_CUE_SECONDS,
      });
    }
  }, [isRunning, currentTask, timeLeft, phase, phaseDuration, onRunningStateChange]);

  // Save position to localStorage
  const savePosition = (newPosition) => {
    localStorage.setItem('pomodoro_position', JSON.stringify(newPosition));
  };

  // Save settings to localStorage
  const saveSettings = (newTimes) => {
    const normalized = normalizePomodoroTimes(newTimes);
    const payload = { times: normalized };
    localStorage.setItem('pomodoro_settings', JSON.stringify(payload));
    setCustomTimes(normalized);
    setSettings(normalized);
    // Update current timer if it's not running
    if (!isRunning) {
      setTimeLeft(normalized[phase]);
      setPhaseDuration(normalized[phase]);
      gentleCuePlayedRef.current = false;
    }
  };

  const updateSetting = (phaseKey, minutes) => {
    const parsedMinutes = Number(minutes);
    const safeMinutes = Number.isFinite(parsedMinutes) && parsedMinutes >= 1 ? parsedMinutes : 1;
    const newSettings = {
      ...settings,
      [phaseKey]: safeMinutes * 60
    };
    setSettings(newSettings);
  };

  const handleSaveSettings = () => {
    saveSettings(settings);
    setShowSettings(false);
  };

  // Keep the latest completion handler without re-creating the interval.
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

  // Soft cue in the final seconds before the phase ends
  useEffect(() => {
    if (!isRunning || timeLeft <= 0 || timeLeft > GENTLE_CUE_SECONDS) {
      if (!isRunning || timeLeft > GENTLE_CUE_SECONDS) {
        gentleCuePlayedRef.current = false;
      }
      return;
    }
    if (!gentleCuePlayedRef.current) {
      gentleCuePlayedRef.current = true;
      playGentleCueSound();
    }
  }, [isRunning, timeLeft]);

  // Auto-start when launched from a task (same shared timer instance)
  useEffect(() => {
    if (!isVisible || !autoStart) return;
    if (isPomodoroDisabled()) {
      if (onAutoStartHandled) onAutoStartHandled();
      return;
    }
    setIsRunning(true);
    if (onAutoStartHandled) onAutoStartHandled();
  }, [isVisible, autoStart]);

  const playTone = ({ frequency = 800, duration = 0.5, volume = 0.3, glideTo = null }) => {
    try {
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
      if (glideTo != null) {
        oscillator.frequency.exponentialRampToValueAtTime(glideTo, audioContext.currentTime + duration * 0.85);
      }

      gainNode.gain.setValueAtTime(volume, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + duration);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      console.warn('Could not play notification sound:', error);
    }
  };

  const playNotificationSound = () => {
    playTone({ frequency: 800, duration: 0.5, volume: 0.3, glideTo: 600 });
  };

  const playGentleCueSound = () => {
    // Soft low chime before the final alarm
    playTone({ frequency: 440, duration: 0.35, volume: 0.08, glideTo: 330 });
  };

  const showNotification = (title, body) => {
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body, icon: `${import.meta.env.BASE_URL}icons/icon-192.png` });
    }
    // Play sound notification
    playNotificationSound();
  };

  const getNotificationMessage = (phase) => {
    const workMinutes = Math.floor(customTimes.work / 60);
    const shortBreakMinutes = Math.floor(customTimes.shortBreak / 60);
    const longBreakMinutes = Math.floor(customTimes.longBreak / 60);
    
    switch (phase) {
      case POMODORO_PHASES.WORK:
        return `Work Time! Focus for ${workMinutes} minutes.`;
      case POMODORO_PHASES.SHORT_BREAK:
        return `Break Time! Take a ${shortBreakMinutes}-minute break.`;
      case POMODORO_PHASES.LONG_BREAK:
        return `Long Break Time! Take a ${longBreakMinutes}-minute break. You've completed 4 Pomodoros!`;
      default:
        return 'Work Time!';
    }
  };

  const beginPhase = (nextPhase, seconds) => {
    const duration = resolvePhaseDuration(nextPhase, { [nextPhase]: seconds }, customTimes);
    setPhase(nextPhase);
    setTimeLeft(duration);
    setPhaseDuration(duration);
    gentleCuePlayedRef.current = false;
  };

  const handlePhaseComplete = () => {
    setIsRunning(false);
    gentleCuePlayedRef.current = false;
    
    if (phase === POMODORO_PHASES.WORK) {
      const newSessions = sessionsCompleted + 1;
      setSessionsCompleted(newSessions);

      // Persist daily focus stats for Home (works for header + task-list starts)
      const stats = recordPomodoroFocusSession(phaseDuration);
      if (onDailyStatsChange) onDailyStatsChange(stats);
      
      if (newSessions % 4 === 0) {
        beginPhase(POMODORO_PHASES.LONG_BREAK, customTimes.longBreak);
        showNotification('Long Break Time!', getNotificationMessage(POMODORO_PHASES.LONG_BREAK));
      } else {
        beginPhase(POMODORO_PHASES.SHORT_BREAK, customTimes.shortBreak);
        showNotification('Break Time!', getNotificationMessage(POMODORO_PHASES.SHORT_BREAK));
      }
      
      // Mark current task as completed if provided
      if (currentTask && onTaskComplete) {
        onTaskComplete(currentTask);
      }
    } else {
      beginPhase(POMODORO_PHASES.WORK, customTimes.work);
      showNotification('Work Time!', getNotificationMessage(POMODORO_PHASES.WORK));
    }
  };

  handlePhaseCompleteRef.current = handlePhaseComplete;

  const startTimer = () => {
    if (isPomodoroDisabled()) return;
    setIsRunning(true);
  };

  const pauseTimer = () => {
    setIsRunning(false);
  };

  const resetTimer = () => {
    setIsRunning(false);
    const duration = resolvePhaseDuration(phase, customTimes);
    setTimeLeft(duration);
    setPhaseDuration(duration);
    gentleCuePlayedRef.current = false;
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

  const snoozeFiveMinutes = () => {
    setTimeLeft((prev) => prev + SNOOZE_SECONDS);
    setPhaseDuration((prev) => prev + SNOOZE_SECONDS);
    gentleCuePlayedRef.current = false;
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Drag handling
  const handleMouseDown = (e) => {
    if (e.target.closest('button') || e.target.closest('input')) return;
    
    setIsDragging(true);
    const rect = widgetRef.current.getBoundingClientRect();
    setDragOffset({
      x: e.clientX - rect.left,
      y: e.clientY - rect.top
    });
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    
    const newPosition = {
      x: e.clientX - dragOffset.x,
      y: e.clientY - dragOffset.y
    };
    
    // Keep widget within viewport with responsive constraints
    const dimensions = getWidgetDimensions();
    const maxX = window.innerWidth - dimensions.width;
    const maxY = getMaxY(dimensions);
    
    newPosition.x = Math.max(0, Math.min(newPosition.x, maxX));
    newPosition.y = Math.max(0, Math.min(newPosition.y, maxY));
    
    setPosition(newPosition);
  };

  const handleMouseUp = () => {
    if (isDragging) {
      setIsDragging(false);
      savePosition(position);
    }
  };

  const handleTouchMove = useCallback((e) => {
    if (!isDragging) return;
    e.preventDefault();
    e.stopPropagation();
    
    if (!e.touches || e.touches.length === 0) return;
    const touch = e.touches[0];
    const newPosition = {
      x: touch.clientX - dragOffset.x,
      y: touch.clientY - dragOffset.y
    };
    
    const dimensions = getWidgetDimensions();
    const maxX = window.innerWidth - dimensions.width;
    const maxY = getMaxY(dimensions);
    
    newPosition.x = Math.max(0, Math.min(newPosition.x, maxX));
    newPosition.y = Math.max(0, Math.min(newPosition.y, maxY));
    
    setPosition(newPosition);
  }, [isDragging, dragOffset, showSettings]);

  const handleTouchEnd = useCallback((e) => {
    if (isDragging) {
      setIsDragging(false);
      setPosition(prev => {
        savePosition(prev);
        return prev;
      });
    }
  }, [isDragging]);

  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.addEventListener('touchmove', handleTouchMove, { passive: false });
      document.addEventListener('touchend', handleTouchEnd, { passive: false });
      document.addEventListener('touchcancel', handleTouchEnd, { passive: false });
      return () => {
        document.removeEventListener('mousemove', handleMouseMove);
        document.removeEventListener('mouseup', handleMouseUp);
        document.removeEventListener('touchmove', handleTouchMove);
        document.removeEventListener('touchend', handleTouchEnd);
        document.removeEventListener('touchcancel', handleTouchEnd);
      };
    }
  }, [isDragging, dragOffset, handleMouseMove, handleMouseUp, handleTouchMove, handleTouchEnd]);

  // Handle window resize to keep widget in bounds
  useEffect(() => {
    const handleResize = () => {
      const dimensions = getWidgetDimensions();
      const maxX = window.innerWidth - dimensions.width;
      const maxY = getMaxY(dimensions);
      
      setPosition(prev => {
        // If position is now invalid (e.g., switched from desktop to mobile), reset to default
        if (prev.x < 0 || prev.x > maxX || prev.y < 0 || prev.y > maxY) {
          return getDefaultPosition();
        }
        return {
          x: Math.max(0, Math.min(prev.x, maxX)),
          y: Math.max(0, Math.min(prev.y, maxY))
        };
      });
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [showSettings]);

  // Validate and fix position when widget becomes visible or settings expand
  useEffect(() => {
    if (isVisible) {
      const dimensions = getWidgetDimensions();
      const maxX = window.innerWidth - dimensions.width;
      const maxY = getMaxY(dimensions);
      
      setPosition(prev => {
        // If position is invalid, reset to default
        if (prev.x < 0 || prev.x > maxX || prev.y < 0 || prev.y > maxY) {
          return {
            x: Math.max(0, Math.min(prev.x, maxX)),
            y: Math.max(0, Math.min(prev.y, maxY))
          };
        }
        return {
          x: Math.max(0, Math.min(prev.x, maxX)),
          y: Math.max(0, Math.min(prev.y, maxY))
        };
      });
    }
  }, [isVisible, showSettings]);

  if (!isVisible) return null;

  const dimensions = getWidgetDimensions();
  const isMobile = typeof window !== 'undefined' && window.innerWidth < 640;
  const theme = PHASE_THEME[phase] || PHASE_THEME[POMODORO_PHASES.WORK];
  const PhaseIcon = theme.icon;
  const total = phaseDuration || customTimes[phase] || 1;
  const progress = Math.min(100, Math.max(0, ((total - timeLeft) / total) * 100));
  const circumference = 2 * Math.PI * 28;
  const strokeDashoffset = circumference * (1 - progress / 100);
  // When long break starts after 4 sessions, show all 4 filled
  const filledDots = phase === POMODORO_PHASES.LONG_BREAK && sessionsCompleted > 0 && sessionsCompleted % 4 === 0
    ? 4
    : sessionsCompleted % 4;
  const disabled = isPomodoroDisabled();
  const endingSoon = isRunning && timeLeft > 0 && timeLeft <= GENTLE_CUE_SECONDS;

  return (
    <motion.div
      ref={widgetRef}
      initial={{ opacity: 0, scale: 0.92, y: 8 }}
      animate={
        endingSoon
          ? { opacity: [1, 0.82, 1], scale: [1, 1.02, 1], y: 0 }
          : { opacity: 1, scale: 1, y: 0 }
      }
      exit={{ opacity: 0, scale: 0.92, y: 8 }}
      transition={
        endingSoon
          ? { duration: 1.4, repeat: Infinity, ease: 'easeInOut' }
          : { type: 'spring', stiffness: 420, damping: 28 }
      }
      style={{
        position: 'fixed',
        left: position.x,
        top: position.y,
        width: dimensions.width,
        zIndex: 60,
        ...(isMobile && { touchAction: 'none' }),
      }}
      className={`${isMobile ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'} select-none`}
      onMouseDown={isMobile ? undefined : handleMouseDown}
      onTouchStart={isMobile ? (e) => {
        // Allow dragging on mobile with touch
        if (e.target.closest('button') || e.target.closest('input')) return;
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
        const touch = e.touches[0];
        const rect = widgetRef.current.getBoundingClientRect();
        setDragOffset({
          x: touch.clientX - rect.left,
          y: touch.clientY - rect.top
        });
      } : undefined}
    >
      <div
        className={`relative overflow-hidden rounded-2xl border bg-white/90 dark:bg-slate-900/90 backdrop-blur-xl shadow-[0_12px_40px_-12px_rgba(15,23,42,0.35)] dark:shadow-[0_12px_40px_-12px_rgba(0,0,0,0.65)] transition-[border-color,box-shadow] duration-300 ${
          endingSoon
            ? 'border-amber-300/90 dark:border-amber-400/50 shadow-[0_0_0_4px_rgba(251,191,36,0.18)]'
            : 'border-slate-200/80 dark:border-slate-700/80'
        }`}
      >
        {/* Soft phase wash */}
        <div className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${theme.soft}`} />
        {endingSoon && (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-amber-400/10 via-transparent to-transparent" />
        )}

        {/* Top chrome */}
        <div className="relative flex items-center justify-between gap-2 px-3.5 pt-3 pb-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold tracking-wide ${theme.accent} bg-white/70 dark:bg-slate-950/40 border border-slate-200/70 dark:border-slate-700/70`}>
              <PhaseIcon size={12} strokeWidth={2.5} />
              {theme.label}
            </span>
            {disabled && (
              <span className="text-[10px] font-medium text-amber-600 dark:text-amber-400 whitespace-nowrap">
                Today only
              </span>
            )}
            {currentTask && (
              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
                {currentTask.title}
              </span>
            )}
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 sm:p-1.5 inline-flex items-center justify-center rounded-full transition-colors touch-manipulation ${
                showSettings
                  ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                  : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/80 text-slate-500 dark:text-slate-400'
              }`}
              aria-label="Settings"
            >
              <Settings size={14} />
            </button>
            <button
              onClick={onClose}
              className="min-h-[36px] min-w-[36px] sm:min-h-0 sm:min-w-0 sm:p-1.5 inline-flex items-center justify-center rounded-full hover:bg-slate-100/80 dark:hover:bg-slate-800/80 text-slate-500 dark:text-slate-400 transition-colors touch-manipulation"
              aria-label="Close"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Main content */}
        <div className="relative flex items-center gap-3 px-3.5 pb-3 pt-1">
          {/* Progress ring + time */}
          <div className="relative w-[76px] h-[76px] shrink-0">
            <svg className="w-full h-full -rotate-90" viewBox="0 0 64 64" aria-hidden="true">
              <circle
                cx="32"
                cy="32"
                r="28"
                fill="none"
                strokeWidth="4"
                className={endingSoon ? 'stroke-amber-400/25 dark:stroke-amber-300/20' : theme.ringTrack}
              />
              <motion.circle
                cx="32"
                cy="32"
                r="28"
                fill="none"
                strokeWidth="4"
                strokeLinecap="round"
                className={endingSoon ? 'stroke-amber-500 dark:stroke-amber-400' : theme.ring}
                strokeDasharray={circumference}
                animate={{ strokeDashoffset }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`text-lg font-semibold tabular-nums tracking-tight leading-none ${endingSoon ? 'text-amber-600 dark:text-amber-400' : theme.accent}`}>
                {formatTime(timeLeft)}
              </span>
              {isRunning && (
                <motion.span
                  className={`mt-1 h-1 w-1 rounded-full ${theme.dot}`}
                  animate={{ opacity: [1, 0.25, 1], scale: [1, 0.85, 1] }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: 'easeInOut' }}
                />
              )}
            </div>
          </div>

          <div className="flex-1 min-w-0 flex flex-col gap-2.5">
            {/* Session dots + snooze */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5" aria-label={`${sessionsCompleted} sessions completed`}>
                {Array.from({ length: 4 }).map((_, i) => (
                  <span
                    key={i}
                    className={`h-1.5 w-1.5 rounded-full transition-colors ${
                      i < filledDots
                        ? theme.dot
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  />
                ))}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {sessionsCompleted} done
              </span>
              {endingSoon && (
                <span className="text-[10px] font-semibold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                  Ending
                </span>
              )}
              <button
                type="button"
                onClick={snoozeFiveMinutes}
                disabled={disabled}
                className={`ml-auto h-6 px-2 rounded-full text-[11px] font-semibold tabular-nums transition-colors ${
                  disabled
                    ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed'
                    : 'bg-slate-100/90 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
                aria-label="Add five minutes"
                title="Add 5 minutes"
              >
                +5
              </button>
            </div>

            {/* Controls */}
            <div className="flex items-center gap-1.5">
              {!isRunning ? (
                <button
                  onClick={startTimer}
                  disabled={disabled}
                  className={`inline-flex items-center justify-center gap-1.5 h-9 w-[5.75rem] px-3 rounded-full text-sm font-semibold transition-all active:scale-[0.97] ${
                    disabled
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500 cursor-not-allowed'
                      : theme.button
                  }`}
                >
                  <Play size={14} fill="currentColor" />
                  Start
                </button>
              ) : (
                <button
                  onClick={pauseTimer}
                  className="inline-flex items-center justify-center gap-1.5 h-9 w-[5.75rem] px-3 rounded-full text-sm font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-white transition-all active:scale-[0.97]"
                >
                  <Pause size={14} fill="currentColor" />
                  Pause
                </button>
              )}

              <button
                onClick={resetTimer}
                className="h-9 w-9 inline-flex items-center justify-center rounded-full bg-slate-100/90 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                aria-label="Reset"
              >
                <RotateCcw size={14} />
              </button>

              <button
                onClick={skipPhase}
                className="h-9 w-9 inline-flex items-center justify-center rounded-full bg-slate-100/90 dark:bg-slate-800/90 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
                aria-label="Skip phase"
              >
                <SkipForward size={14} />
              </button>
            </div>
          </div>
        </div>

        {/* Inline Settings */}
        <AnimatePresence>
          {showSettings && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="relative overflow-hidden border-t border-slate-200/80 dark:border-slate-700/80"
            >
              <div className="p-3.5 space-y-3 bg-slate-50/70 dark:bg-slate-950/40">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Durations
                  </h4>
                </div>
                
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { key: 'work', label: 'Focus', max: 60 },
                    { key: 'shortBreak', label: 'Short', max: 30 },
                    { key: 'longBreak', label: 'Long', max: 60 },
                  ].map(({ key, label, max }) => (
                    <label key={key} className="block">
                      <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                        {label}
                      </span>
                      <div className="relative">
                        <input
                          type="number"
                          min="1"
                          max={max}
                          value={Math.floor(settings[key] / 60)}
                          onChange={(e) => updateSetting(key, parseInt(e.target.value) || 1)}
                          className="w-full h-9 px-2.5 pr-8 text-sm tabular-nums border border-slate-200 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-slate-400/40 dark:focus:ring-slate-500/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                        <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">
                          min
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
                
                <div className="flex gap-2 pt-0.5">
                  <button
                    onClick={() => {
                      setSettings(customTimes);
                      setShowSettings(false);
                    }}
                    className="flex-1 h-8 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 rounded-full transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleSaveSettings}
                    className="flex-1 h-8 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-full hover:bg-slate-800 dark:hover:bg-white transition-colors"
                  >
                    Save
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}
