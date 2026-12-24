import React, { useEffect, useLayoutEffect, useMemo, useState, useRef, useCallback } from "react";
import { format, addMonths, subMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek, addDays, parseISO, isAfter, startOfDay, isToday } from "date-fns";
import { motion, useReducedMotion } from "framer-motion";
import { Plus, Check, StickyNote, List, Grip, Minimize2, CheckSquare, Sparkles, Target, BookOpenText, Loader2, Home, LayoutGrid } from "lucide-react";
import usePullToRefresh from "./hooks/usePullToRefresh";
import { useJournalReminder } from "./hooks/useJournalReminder";
import { auth, db, googleProvider, firebase } from "./firebase";
import { clearExtensionGoogleToken, isChromeExtensionPage, signInWithGoogleInExtension } from "./utils/extensionAuth";
import Header from "./components/Header.jsx";
import Sidebar from "./components/Sidebar.jsx";
import Calendar from "./components/Calendar.jsx";
import WeekView from "./components/WeekView.jsx";
import YearView from "./components/YearView.jsx";
import DayView from "./components/DayView.jsx";
import TaskList from "./components/TaskList.jsx";
import AddTaskDrawer from "./components/AddTaskDrawer.jsx";
import EditTaskDrawer from "./components/EditTaskDrawer.jsx";
import CelebrationCanvas from "./components/CelebrationCanvas.jsx";
import MissedTasksDrawer from "./components/MissedTasksDrawer.jsx";
// import DayNotesDrawer from "./components/DayNotesDrawer.jsx"; // Replaced with unified SnippetsDrawer
import HelpPage from "./components/HelpPage.jsx";
import SearchModal from "./components/SearchModal.jsx";
import ScopeDialog from "./components/ScopeDialog.jsx";
import TooltipProvider from "./components/Tooltip.jsx";
import NotesPage from "./components/NotesPage.jsx";
import SnippetsDrawer from "./components/SnippetsDrawer.jsx";
import JournalPage from "./components/JournalPage.jsx";
import JournalDrawer from "./components/JournalDrawer.jsx";
import MomentsPage from "./components/MomentsPage.jsx";
import HabitTracker from "./components/HabitTracker.jsx";
import WallPage from "./components/WallPage.jsx";
import PublicSnippetView from "./components/PublicSnippetView.jsx";
import FocusedSnippetView from "./components/FocusedSnippetView.jsx";
import FocusedDayNoteView from "./components/FocusedDayNoteView.jsx";
import FloatingPomodoro from "./components/FloatingPomodoro.jsx";
import SettingsPage from "./components/settings/SettingsPage.jsx";
import HomePage, { HomeMeshBackground } from "./components/HomePage.jsx";
import OverviewPage from "./components/OverviewPage.jsx";
import { loadTasks, saveTasks, loadStreak, saveStreak, loadDensityPreference, saveDensityPreference, loadRecurringSeries, saveRecurringSeries, loadViewPreference, saveViewPreference, loadSidebarCollapsed, saveSidebarCollapsed, loadSnippetsCache, saveSnippetsCache, loadHabbits, saveHabbits, loadJournals, saveJournals, loadMoments, saveMoments, loadWallPins, saveWallPins, loadWallPinSyncedIds, saveWallPinSyncedIds } from "./utils/storage";
import { loadPomodoroDailyStats } from "./utils/pomodoroStats.js";
import { generateId } from "./utils/uid";
import { keyFor, monthKeyFromDate, monthKeyFromDateKey, getMonthMapFor } from "./utils/date";
import { buildSearchIndex, searchTasks } from "./utils/search.js";
import { getMotivationalMessageForCount } from "./utils/motivation.js";
import { DRAG_MIME } from "./constants";
import { createTaskRepository } from "./services/repositories/taskRepository";
import { createDayNoteRepository } from "./services/repositories/noteRepository";
import { createSnippetRepository } from "./services/repositories/snippetRepository";
import { createMomentRepository } from "./services/repositories/momentRepository";
import { createJournalRepository } from "./services/repositories/journalRepository";
import { createHabitRepository } from "./services/repositories/habitRepository";
import { createWallPinRepository } from "./services/repositories/wallPinRepository";
import { buildWallPin, findWallPin, moveWallPin, nextWallOrder, normalizeWallPins, pruneWallPins, reconcileWallPins, reorderWallPin, resolveWallPin, setWallPinColor, wallPinsNeedingUpload } from "./utils/wallPins";
import { materializeSeries, mergeDayWithRecurring, occurrenceDateKeyForTask, omitExcludedRecurringTasks, unionSeriesExceptions, withOccurrenceException } from "./utils/recurrence";
import { exportAllCaldoData } from "./utils/exportData";
import { sortTasksForDay, withCompletionStamp } from "./utils/taskSort";
import { mergeTasksMaps, mergeHabbits, mergeItemsById, localItemsNeedingUpload, itemUpdatedAtMs } from "./utils/syncMerge";

const MOBILE_TABS = [
  { id: 'home', label: 'Home', Icon: Home },
  { id: 'tasks', label: 'Tasks', Icon: CheckSquare },
  { id: 'notes', label: 'Notes', Icon: StickyNote },
  { id: 'journal', label: 'Journal', Icon: BookOpenText },
  { id: 'moments', label: 'Moments', Icon: Sparkles },
  { id: 'wall', label: 'Wall', Icon: LayoutGrid },
  { id: 'habits', label: 'Habits', Icon: Target },
];

// Keep a page mounted after its first visit so switching sidebar tabs
// does not remount it, replay entrance motion, or flash a loading state.
function LazyTab({ show, className, children }) {
  const mountedRef = useRef(false);
  if (show) mountedRef.current = true;
  if (!mountedRef.current) return null;
  return (
    <div className={show ? className : "hidden"} aria-hidden={show ? undefined : true}>
      {children}
    </div>
  );
}


// Single-file Caldo app
// Tailwind styling expected. NPM deps: date-fns, framer-motion, lucide-react

// Storage helpers moved to utils/storage.js

export default function App() {
  const [currentView, setCurrentView] = useState(() => (typeof window === 'undefined' ? 'month' : loadViewPreference()));
  const [isPhone, setIsPhone] = useState(() => (typeof window === 'undefined' ? true : window.matchMedia('(max-width: 639px)').matches));
  const contentScrollRef = useRef(null);
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window === 'undefined') return 'home';
    try {
      const stored = localStorage.getItem('caldo_v2_active_tab') || 'home';
      return ['home', 'overview', 'tasks', 'notes', 'journal', 'moments', 'wall', 'habits', 'settings'].includes(stored) ? stored : 'home';
    } catch { return 'home'; }
  }); // 'home' | 'overview' | 'tasks' | 'notes' | 'journal' | 'moments' | 'wall' | 'habits' | 'settings'
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => (typeof window === 'undefined' ? false : loadSidebarCollapsed()));
  // Phones always use Day for Tasks; desktop keeps the saved preference.
  const effectiveView = isPhone ? 'day' : currentView;
  const [cursor, setCursor] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [tasksMap, setTasksMap] = useState(() => loadTasks());
  const [tasksLoading, setTasksLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ title: "", notes: "", priority: "medium", subtasks: [] });
  const [showEdit, setShowEdit] = useState(false);
  const [editTask, setEditTask] = useState(null);
  const [editForm, setEditForm] = useState({ title: "", notes: "", priority: "medium" });
  const [user, setUser] = useState(null);
  const {
    reminder: journalReminder,
    loading: journalReminderLoading,
    saving: journalReminderSaving,
    saveReminder: saveJournalReminder,
  } = useJournalReminder(user);
  const userRef = useRef(null);
  const hasLoadedCloud = useRef(false);
  const loadedMonthsRef = useRef(new Set());
  const refreshInFlightRef = useRef(false);
  const refreshCloudDataRef = useRef(async () => {});
  const [recurringSeries, setRecurringSeries] = useState(() => loadRecurringSeries());
  const recurringSeriesRef = useRef(recurringSeries);
  recurringSeriesRef.current = recurringSeries;
  const [recurringEnabled, setRecurringEnabled] = useState(true);
  const [pomodoroEnabled, setPomodoroEnabled] = useState(true);
  const [deleteAllTasksEnabled, setDeleteAllTasksEnabled] = useState(false);
  
  // Repositories
  const taskRepoRef = useRef(null);
  const noteRepoRef = useRef(null);
  const snippetRepoRef = useRef(null);
  const momentRepoRef = useRef(null);
  const journalRepoRef = useRef(null);
  const habitRepoRef = useRef(null);
  const wallPinRepoRef = useRef(null);
  const wallPinsRef = useRef([]);
  const habitsSyncReadyRef = useRef(false);
  // Task ids created/updated locally that have not yet reached Firestore.
  // Kept across cloud merges so offline creates are not pruned as "deleted".
  const pendingLocalTaskIdsRef = useRef(new Set());
  // Skip one habits cloud write after applying a cloud fetch (avoids re-uploading deleted habits).
  const skipHabitsCloudSaveRef = useRef(false);
  const [snippetsCache, setSnippetsCache] = useState(() => loadSnippetsCache());
  const [notesCache, setNotesCache] = useState(new Map()); // Cache for day notes
  const [momentsCache, setMomentsCache] = useState(() => loadMoments());
  const [journalsCache, setJournalsCache] = useState(() => loadJournals());
  const [habbits, setHabbits] = useState(() => loadHabbits());
  const [wallPins, setWallPins] = useState(() => normalizeWallPins(loadWallPins()));
  const [loadedMonthKeys, setLoadedMonthKeys] = useState(() => new Set());
  wallPinsRef.current = wallPins;
  // profile menu moved into Header component
  const monthStart = startOfMonth(cursor);
  const monthEnd = endOfMonth(monthStart);
  const [dragOverDayKey, setDragOverDayKey] = useState(null);
  const [showMissed, setShowMissed] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [draftDayNote, setDraftDayNote] = useState("");
  const [showNotes, setShowNotes] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [snippetsDrawerOpen, setSnippetsDrawerOpen] = useState(false);
  const [snippetsDrawerId, setSnippetsDrawerId] = useState(null);
  const [journalDrawerOpen, setJournalDrawerOpen] = useState(false);
  const [journalDrawerId, setJournalDrawerId] = useState(null);
  const [journalInitialDateKey, setJournalInitialDateKey] = useState(() => keyFor(new Date()));
  const journalRequestCloseRef = useRef(() => setJournalDrawerOpen(false));
  const bindJournalClose = useCallback((handler) => {
    journalRequestCloseRef.current = typeof handler === "function" ? handler : () => setJournalDrawerOpen(false);
  }, []);
  const [scopeDialogOpen, setScopeDialogOpen] = useState(false);
  const [iconAnimation, setIconAnimation] = useState({ tab: null, key: 0 });
  const reduceMotion = useReducedMotion();

  const sortJournals = useCallback((items) => {
    return [...(Array.isArray(items) ? items : [])].sort(
      (a, b) => itemUpdatedAtMs(b) - itemUpdatedAtMs(a)
    );
  }, []);

  const wallPinnedIds = useMemo(() => new Set((wallPins || []).map((pin) => pin.id)), [wallPins]);

  const persistWallPins = useCallback((nextPins) => {
    const normalized = normalizeWallPins(nextPins);
    wallPinsRef.current = normalized;
    setWallPins(normalized);
    try { saveWallPins(normalized); } catch {}
    return normalized;
  }, []);

  const syncWallPinToCloud = useCallback(async (pin) => {
    if (!userRef.current || !wallPinRepoRef.current || !pin) return;
    try {
      await wallPinRepoRef.current.savePin(pin);
      const synced = new Set(loadWallPinSyncedIds());
      synced.add(pin.id);
      saveWallPinSyncedIds(Array.from(synced));
    } catch (err) {
      console.error("Failed to sync wall pin", pin?.id, err);
    }
  }, []);

  const deleteWallPinFromCloud = useCallback(async (pinId) => {
    if (!pinId) return;
    const synced = new Set(loadWallPinSyncedIds());
    synced.delete(pinId);
    saveWallPinSyncedIds(Array.from(synced));
    if (!userRef.current || !wallPinRepoRef.current) return;
    try {
      await wallPinRepoRef.current.deletePin(pinId);
    } catch (err) {
      console.error("Failed to delete wall pin", pinId, err);
    }
  }, []);

  const toggleWallPin = useCallback((itemType, item) => {
    if (!itemType || !item?.id) return;
    const existing = findWallPin(wallPinsRef.current, itemType, item.id);
    if (existing) {
      persistWallPins(wallPinsRef.current.filter((pin) => pin.id !== existing.id));
      deleteWallPinFromCloud(existing.id);
      return;
    }
    const pin = buildWallPin(itemType, item, { order: nextWallOrder(wallPinsRef.current) });
    if (!pin) return;
    persistWallPins([...wallPinsRef.current, pin]);
    syncWallPinToCloud(pin);
  }, [deleteWallPinFromCloud, persistWallPins, syncWallPinToCloud]);

  const moveWallPinBy = useCallback((pinId, direction) => {
    const next = moveWallPin(wallPinsRef.current, pinId, direction);
    persistWallPins(next);
    next.forEach((pin) => syncWallPinToCloud(pin));
  }, [persistWallPins, syncWallPinToCloud]);

  const reorderWallPinTo = useCallback((pinId, targetId) => {
    const next = reorderWallPin(wallPinsRef.current, pinId, targetId);
    persistWallPins(next);
    next.forEach((pin) => syncWallPinToCloud(pin));
  }, [persistWallPins, syncWallPinToCloud]);

  const changeWallPinColor = useCallback((pinId, color) => {
    const next = setWallPinColor(wallPinsRef.current, pinId, color);
    persistWallPins(next);
    const changed = next.find((pin) => pin.id === pinId);
    if (changed) syncWallPinToCloud(changed);
  }, [persistWallPins, syncWallPinToCloud]);

  const handleJournalsChanged = useCallback((items) => {
    setJournalsCache(sortJournals(items));
  }, [sortJournals]);

  const upsertJournalLocalAndCloud = useCallback(async (entry, sourceId = null) => {
    if (!entry?.id && !entry?.dateKey) return;
    const id = String(entry.id || entry.dateKey);
    const normalized = { ...entry, id, dateKey: String(entry.dateKey || id) };
    setJournalsCache((prev) => {
      const filtered = (Array.isArray(prev) ? prev : []).filter(
        (item) => item?.id !== id && item?.id !== sourceId && item?.dateKey !== normalized.dateKey
      );
      return sortJournals([normalized, ...filtered]);
    });
    if (user && journalRepoRef.current) {
      try {
        await journalRepoRef.current.upsertJournalByDate(normalized.dateKey, normalized, sourceId);
      } catch (err) {
        console.error("Failed to sync journal to cloud", err);
      }
    }
  }, [user, sortJournals]);

  const deleteJournalLocalAndCloud = useCallback(async (journalId) => {
    if (!journalId) return;
    setJournalsCache((prev) => (Array.isArray(prev) ? prev : []).filter((item) => item?.id !== journalId));
    if (user && journalRepoRef.current) {
      try {
        await journalRepoRef.current.deleteJournal(journalId);
      } catch (err) {
        console.error("Failed to delete journal from cloud", err);
      }
    }
  }, [user]);

  const upsertSnippetLocal = useCallback((snippet) => {
    if (!snippet?.id) return;
    setSnippetsCache((prev) => {
      const list = Array.isArray(prev) ? prev : [];
      const idx = list.findIndex((item) => item?.id === snippet.id);
      if (idx >= 0) {
        const next = list.slice();
        next[idx] = { ...list[idx], ...snippet };
        return next;
      }
      return [snippet, ...list];
    });
  }, []);

  const deleteSnippetLocal = useCallback((snippetId) => {
    if (!snippetId) return;
    setSnippetsCache((prev) => (Array.isArray(prev) ? prev : []).filter((item) => item?.id !== snippetId));
  }, []);

  const syncLocalCollectionsToCloud = useCallback(async ({
    localSnippets,
    localJournals,
    localMoments,
    cloudSnippets,
    cloudJournals,
    cloudMoments,
  }) => {
    const jobs = [];
    if (snippetRepoRef.current) {
      for (const item of localItemsNeedingUpload(localSnippets, cloudSnippets)) {
        jobs.push(
          snippetRepoRef.current.upsertSnippet(item).catch((err) => {
            console.error("Failed to upload local note", item?.id, err);
          })
        );
      }
    }
    if (journalRepoRef.current) {
      for (const item of localItemsNeedingUpload(localJournals, cloudJournals)) {
        jobs.push(
          journalRepoRef.current
            .upsertJournalByDate(item.dateKey || item.id, item, null)
            .catch((err) => {
              console.error("Failed to upload local journal", item?.id, err);
            })
        );
      }
    }
    if (momentRepoRef.current) {
      for (const item of localItemsNeedingUpload(localMoments, cloudMoments)) {
        jobs.push(
          momentRepoRef.current.saveMoment(item).catch((err) => {
            console.error("Failed to upload local moment", item?.id, err);
          })
        );
      }
    }
    if (jobs.length) await Promise.all(jobs);
  }, []);
  
  // Pomodoro timer state
  const [showFloatingPomodoro, setShowFloatingPomodoro] = useState(false);
  const [currentPomodoroTask, setCurrentPomodoroTask] = useState(null);
  const [pomodoroAutoStart, setPomodoroAutoStart] = useState(false);
  const [pomodoroRunningState, setPomodoroRunningState] = useState({ 
    isRunning: false, 
    currentTask: null, 
    timeLeft: null, 
    phase: null, 
    totalTime: null,
    endingSoon: false,
  });
  const [pomodoroDailyStats, setPomodoroDailyStats] = useState(() => loadPomodoroDailyStats());
  const scopeActionRef = useRef(null); // { type: 'delete'|'edit', task }
  const [density, setDensity] = useState(() => (typeof window === 'undefined' ? 'normal' : loadDensityPreference()));
  const [showDensityMenu, setShowDensityMenu] = useState(false);
  const densityMenuRef = useRef(null);
  const navRepeatRef = useRef({ dir: null, timeoutId: null, intervalId: null, active: false });

  // Public snippet hash route state
  const [publicRoute, setPublicRoute] = useState(() => {
    if (typeof window === 'undefined') return null;
    const hash = window.location.hash || '';
    if (hash.startsWith('#/s/')) {
      const queryIndex = hash.indexOf('?');
      const path = queryIndex >= 0 ? hash.slice(0, queryIndex) : hash;
      const slug = path.replace('#/s/', '').trim();
      const params = new URLSearchParams(queryIndex >= 0 ? hash.slice(queryIndex + 1) : '');
      const token = params.get('t');
      return { slug, token };
    }
    return null;
  });

  useEffect(() => {
    function onHashChange() {
      const hash = window.location.hash || '';
      if (hash.startsWith('#/s/')) {
        const queryIndex = hash.indexOf('?');
        const path = queryIndex >= 0 ? hash.slice(0, queryIndex) : hash;
        const slug = path.replace('#/s/', '').trim();
        const params = new URLSearchParams(queryIndex >= 0 ? hash.slice(queryIndex + 1) : '');
        const token = params.get('t');
        setPublicRoute({ slug, token });
      } else {
        setPublicRoute(null);
      }
    }
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Focused local views via hash: #/x/sn/:id and #/x/n/:dateKey
  const [focusedRoute, setFocusedRoute] = useState(() => {
    if (typeof window === 'undefined') return null;
    const hash = window.location.hash || '';
    if (hash.startsWith('#/x/sn/')) {
      const id = hash.replace('#/x/sn/', '').trim();
      return { type: 'snippet', id };
    }
    if (hash.startsWith('#/x/n/')) {
      const dateKey = hash.replace('#/x/n/', '').trim();
      return { type: 'note', dateKey };
    }
    return null;
  });

  useEffect(() => {
    function onHashChange2() {
      const hash = window.location.hash || '';
      if (hash.startsWith('#/x/sn/')) {
        const id = hash.replace('#/x/sn/', '').trim();
        setFocusedRoute({ type: 'snippet', id });
        return;
      }
      if (hash.startsWith('#/x/n/')) {
        const dateKey = hash.replace('#/x/n/', '').trim();
        setFocusedRoute({ type: 'note', dateKey });
        return;
      }
      setFocusedRoute(null);
    }
    window.addEventListener('hashchange', onHashChange2);
    return () => window.removeEventListener('hashchange', onHashChange2);
  }, []);

  // Search state
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchIndex, setSearchIndex] = useState([]);

  // Streak state: current, longest, lastEarnedDateKey
  const [streak, setStreak] = useState(() => loadStreak());
  // no-op ref removed; we use interval-based checker

  // Celebration state and bookkeeping
  const [showCelebration, setShowCelebration] = useState(false);
  const [celebrationDateKey, setCelebrationDateKey] = useState(null);
  const celebrationTimerRef = useRef(null);
  const [confettiSeed, setConfettiSeed] = useState(0);
  const isDev = Boolean(import.meta?.env?.DEV);
  const debugCloud = (...args) => {
    try {
      if (isDev) console.debug('[cloud]', ...args);
    } catch {}
  };

  function triggerCelebration(dateKey) {
    setCelebrationDateKey(dateKey);
    setShowCelebration(true);
    setConfettiSeed((s) => s + 1);
    if (celebrationTimerRef.current) clearTimeout(celebrationTimerRef.current);
    celebrationTimerRef.current = setTimeout(() => {
      setShowCelebration(false);
    }, 2800);
  }

  useEffect(() => {
    saveTasks(tasksMap);
  }, [tasksMap]);
  useEffect(() => {
    try { saveViewPreference(currentView); } catch {}
  }, [currentView]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsPhone(!!mq.matches);
    sync();
    if (mq.addEventListener) mq.addEventListener('change', sync);
    else if (mq.addListener) mq.addListener(sync);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', sync);
      else if (mq.removeListener) mq.removeListener(sync);
    };
  }, []);

  // Keep localStorage aligned with in-memory series, including occurrence
  // exceptions. A signed-in refresh reads this before cloud data returns, and a
  // stale copy rebuilds a deleted occurrence.
  useEffect(() => {
    try { saveRecurringSeries(recurringSeries); } catch {}
  }, [recurringSeries]);

  // Build search index when tasks, snippets, journals, or moments change
  useEffect(() => {
    const newIndex = buildSearchIndex(tasksMap, snippetsCache, momentsCache, journalsCache);
    for (const pin of wallPins) {
      const resolved = resolveWallPin(pin, {
        notes: snippetsCache,
        moments: momentsCache,
        journals: journalsCache,
        tasksMap,
        loadedMonthKeys,
        requireLoadedTaskMonths: !!user,
      });
      if (!resolved || resolved.missing) continue;
      newIndex.push({
        id: pin.id,
        type: "wall",
        title: resolved.title,
        content: resolved.preview || "",
        dateKey: resolved.dateKey,
        itemType: pin.itemType,
        itemId: pin.itemId,
        searchableText: `${resolved.title} ${resolved.preview || ""} wall`.toLowerCase(),
      });
    }
    setSearchIndex(newIndex);
  }, [tasksMap, snippetsCache, momentsCache, journalsCache, wallPins, loadedMonthKeys, user]);

  // Persist snippets / journals / moments cache to localStorage
  useEffect(() => {
    try { saveSnippetsCache(snippetsCache); } catch {}
  }, [snippetsCache]);

  useEffect(() => {
    try { saveJournals(journalsCache); } catch {}
  }, [journalsCache]);

  useEffect(() => {
    try { saveMoments(momentsCache); } catch {}
  }, [momentsCache]);

  useEffect(() => {
    const { kept, removed } = pruneWallPins(wallPinsRef.current, {
      notes: snippetsCache,
      moments: momentsCache,
      journals: journalsCache,
      tasksMap,
      loadedMonthKeys,
      requireLoadedTaskMonths: !!user,
    });
    if (!removed.length) return;
    persistWallPins(kept);
    removed.forEach((pin) => deleteWallPinFromCloud(pin.id));
  }, [snippetsCache, momentsCache, journalsCache, tasksMap, loadedMonthKeys, user, persistWallPins, deleteWallPinFromCloud]);

  useEffect(() => {
    try { saveHabbits(habbits); } catch {}
    if (skipHabitsCloudSaveRef.current) {
      skipHabitsCloudSaveRef.current = false;
      return;
    }
    if (user && habitRepoRef.current && habitsSyncReadyRef.current) {
      habitRepoRef.current.saveHabbits(habbits).catch((err) => {
        console.error('Failed to sync habits to cloud', err);
      });
    }
  }, [habbits, user]);

  // Notify other views (e.g., NotesPage) when snippets cache changes
  useEffect(() => {
    try {
      const event = new CustomEvent('snippets:updated', { detail: { items: snippetsCache } });
      window.dispatchEvent(event);
    } catch {}
  }, [snippetsCache]);

  // Update search results when query changes
  useEffect(() => {
    if (searchQuery.trim()) {
      const results = searchTasks(searchQuery, searchIndex);
      setSearchResults(results);
    } else {
      setSearchResults([]);
    }
  }, [searchQuery, searchIndex]);

  // Keep draft note in sync when tasksMap changes for the selected day (e.g., remote refresh)
  useEffect(() => {
    try {
      setDraftDayNote(getDayNoteByKey(keyFor(selectedDate)));
    } catch {}
  }, [tasksMap, selectedDate]);

  // Global keyboard shortcuts: T add task, N day notes, O missed tasks, P pomodoro,
  // D/W/M/Y or 1/2/3/4 switch views, arrows step by day, 0 today, ? help, CMD+K/Ctrl+K search, Esc close
  useEffect(() => {
    function stopNavRepeat() {
      const r = navRepeatRef.current;
      if (r.timeoutId) { try { clearTimeout(r.timeoutId); } catch {} r.timeoutId = null; }
      if (r.intervalId) { try { clearInterval(r.intervalId); } catch {} r.intervalId = null; }
      r.active = false;
      r.dir = null;
    }

    function startNavRepeat(direction) {
      const r = navRepeatRef.current;
      // If changing direction, stop first
      if (r.active && r.dir !== direction) stopNavRepeat();
      if (r.active) return;
      r.active = true;
      r.dir = direction;
      r.timeoutId = setTimeout(() => {
        r.intervalId = setInterval(() => {
          if (r.dir === 'prev') prevDay(); else nextDay();
        }, 120);
      }, 350);
    }

    function onKeyDown(e) {
      // Allow Esc even inside inputs; ignore other keys while typing or with modifiers
      const tag = (e.target && e.target.tagName) || '';
      const key = (e.key || '').toLowerCase();
      if (key === 'escape') {
        if (showAdd) setShowAdd(false);
        if (showEdit) setShowEdit(false);
        if (showNotes) setShowNotes(false);
        if (journalDrawerOpen) setJournalDrawerOpen(false);
        if (showMissed) setShowMissed(false);
        if (showHelp) setShowHelp(false);
        if (showSearch) setShowSearch(false);
        stopNavRepeat();
        return;
      }
      if (/(INPUT|TEXTAREA|SELECT)/.test(tag)) return;
      
      // Handle CMD+K/Ctrl+K for search (allow this everywhere)
      if ((e.metaKey || e.ctrlKey) && key === 'k') {
        e.preventDefault();
        setShowSearch(true);
        setSearchQuery("");
        return;
      }
      
      // Disable other shortcuts when in snippets or notes sections
      if (activeTab === 'snippets' || activeTab === 'notes' || activeTab === 'journal' || activeTab === 'settings' || snippetsDrawerOpen || showNotes || journalDrawerOpen) {
        return;
      }

      
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (key === 't') {
        e.preventDefault();
        openAddModal(selectedDate);
      } else if (key === 'n') {
        e.preventDefault();
        // Close snippets drawer if open to avoid conflicts
        setJournalDrawerOpen(false);
        setSnippetsDrawerOpen(false);
        setShowNotes(true);
      } else if (key === 'm') {
        if (isPhone) return;
        e.preventDefault();
        setCurrentView('month');
      } else if (key === 'w') {
        if (isPhone) return;
        e.preventDefault();
        setCurrentView('week');
      } else if (key === 'd') {
        e.preventDefault();
        setCurrentView('day');
      } else if (key === 'y') {
        if (isPhone) return;
        e.preventDefault();
        setCurrentView('year');
      } else if (key === 'o') {
        e.preventDefault();
        setShowMissed(true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prevDay();
        if (!e.repeat) startNavRepeat('prev');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nextDay();
        if (!e.repeat) startNavRepeat('next');
      } else if (key === '0') {
        e.preventDefault();
        const today = new Date();
        setSelectedDate(today);
        setCursor(today);
        try {
          setDraftDayNote(getDayNoteByKey(keyFor(today)));
        } catch {}
        if (user) {
          const dk = keyFor(today);
          refreshDayFromCloud(user.uid, dk);
        }
      } else if (key === '1') {
        e.preventDefault();
        setCurrentView('day');
      } else if (key === '2') {
        if (isPhone) return;
        e.preventDefault();
        setCurrentView('week');
      } else if (key === '3') {
        if (isPhone) return;
        e.preventDefault();
        setCurrentView('month');
      } else if (key === '4') {
        if (isPhone) return;
        e.preventDefault();
        setCurrentView('year');
      } else if (e.key === '?') {
        e.preventDefault();
        setShowHelp(true);
      } else if (key === 'p' && pomodoroEnabled) {
        e.preventDefault();
        setShowFloatingPomodoro(true);
      }
    }
    function onKeyUp(e) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        stopNavRepeat();
      }
    }
    function onBlurWindow() {
      stopNavRepeat();
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlurWindow);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlurWindow);
    };
  }, [selectedDate, showAdd, showEdit, showNotes, showMissed, showHelp, showSearch, currentView, activeTab, snippetsDrawerOpen, journalDrawerOpen, isPhone]);

  useEffect(() => {
    saveStreak(streak);
  }, [streak]);

  useEffect(() => {
    try { localStorage.setItem('caldo_v2_active_tab', activeTab); } catch {}
  }, [activeTab]);

  useEffect(() => {
    saveSidebarCollapsed(sidebarCollapsed);
  }, [sidebarCollapsed]);

  useEffect(() => {
    try { saveDensityPreference(density); } catch {}
  }, [density]);

  useEffect(() => {
    function onDocClick(e) {
      if (!densityMenuRef.current) return;
      if (!densityMenuRef.current.contains(e.target)) setShowDensityMenu(false);
    }
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  // celebration canvas moved to component

  // date helpers moved to utils/date.js

  async function saveMonthToCloud(userId, monthKey, monthMap) {
    const docRef = db.collection('users').doc(userId).collection('todos').doc(monthKey);
    debugCloud('saveMonth', { userId, monthKey, days: Object.keys(monthMap || {}).length });
    // Merge the provided days into the 'todos' map without overwriting other days
    await docRef.set({ updatedAt: new Date(), todos: monthMap || {} }, { merge: true });
  }

  async function saveDayToCloud(userId, dateKey, listForDay) {
    const monthKey = monthKeyFromDateKey(dateKey);
    const docRef = db.collection('users').doc(userId).collection('todos').doc(monthKey);
    debugCloud('saveDay', { userId, dateKey, monthKey, count: (listForDay || []).length });
    // Merge only this day under the 'todos' map
    await docRef.set({ updatedAt: new Date(), todos: { [dateKey]: listForDay || [] } }, { merge: true });
  }

  async function deleteDayFromCloud(userId, dateKey) {
    const monthKey = monthKeyFromDateKey(dateKey);
    const docRef = db.collection('users').doc(userId).collection('todos').doc(monthKey);
    try {
      debugCloud('deleteDay', { userId, dateKey, monthKey });
      // Use set with merge and FieldValue.delete to reliably remove nested day key
      await docRef.set(
        { updatedAt: new Date(), todos: { [dateKey]: firebase.firestore.FieldValue.delete() } },
        { merge: true }
      );
    } catch (err) {
      // If doc doesn't exist or update fails, ignore silently
      // A subsequent save will create the doc as needed
      console.warn('Cloud deleteDay failed (non-fatal)', err);
    }
  }

  async function loadMonthFromCloud(userId, monthKey) {
    const docRef = db.collection('users').doc(userId).collection('todos').doc(monthKey);
    const snap = await docRef.get();
    if (!snap.exists) return {};
    const data = snap.data() || {};
    return data.todos || data.tasksMap || data.dates || {};
  }

  async function ensureMonthLoaded(userId, monthKey) {
    if (loadedMonthsRef.current.has(monthKey)) return;
    loadedMonthsRef.current.add(monthKey);
    try {
      // New schema: read tasks and notes for month via repositories
      if (!taskRepoRef.current || !noteRepoRef.current) {
        loadedMonthsRef.current.delete(monthKey);
        setLoadedMonthKeys(new Set(loadedMonthsRef.current));
        return;
      }
      const tasks = await taskRepoRef.current.fetchTasksForMonth(monthKey);
      const notes = await noteRepoRef.current.fetchMonthNotes(monthKey);
      const byDate = {};
      tasks.forEach(t => {
        const dk = t.dateKey;
        if (!dk) return;
        if (!byDate[dk]) byDate[dk] = [];
        // Ensure UI expects 'due' to be present
        byDate[dk].push({ ...t, due: dk });
      });
      notes.forEach(n => {
        const dk = n.dateKey;
        const existing = byDate[dk] || [];
        const list = existing.slice();
        if (n.content) list.push({ id: 'day_note', due: dk, dayNote: n.content, createdAt: n.updatedAt || new Date().toISOString() });
        byDate[dk] = list;
        // Also update notesCache
        setNotesCache(prev => new Map(prev).set(dk, n));
      });
      setTasksMap((prev) =>
        mergeTasksMaps(prev, withoutExcludedOccurrences(byDate), {
          authoritativeMonthKeys: new Set([monthKey]),
          pendingLocalIds: pendingLocalTaskIdsRef.current,
        })
      );
      setLoadedMonthKeys(new Set(loadedMonthsRef.current));
    } catch (e) {
      loadedMonthsRef.current.delete(monthKey);
      setLoadedMonthKeys(new Set(loadedMonthsRef.current));
      console.error('Failed to load month from cloud', e);
    }
  }

  function persistTaskToCloud(dateKey, task) {
    if (!user || !taskRepoRef.current || !task?.id) return;
    pendingLocalTaskIdsRef.current.add(task.id);
    taskRepoRef.current
      .saveTask(dateKey, task)
      .then(() => {
        pendingLocalTaskIdsRef.current.delete(task.id);
      })
      .catch((err) => {
        console.error('Cloud saveTask failed', err);
      });
  }

  async function refreshDayFromCloud(userId, dateKey) {
    try {
      if (!taskRepoRef.current || !noteRepoRef.current) return;
      const tasks = await taskRepoRef.current.fetchTasksForDate(dateKey);
      const tasksWithDue = (tasks || []).map(t => ({ ...t, due: dateKey }));
      const note = await noteRepoRef.current.getDayNote(dateKey);
      const cloudList = [...tasksWithDue];
      if (note?.content) {
        cloudList.push({
          id: 'day_note',
          due: dateKey,
          dayNote: note.content,
          createdAt: note.updatedAt || new Date().toISOString(),
        });
      }
      // Cloud is source of truth for THIS day only. Do not mark the whole month
      // authoritative — that would clear sibling days that were not in this fetch
      // (month dots disappear; switching days makes tasks vanish and remount).
      setTasksMap((prev) =>
        mergeTasksMaps(prev, withoutExcludedOccurrences({ [dateKey]: cloudList }), {
          authoritativeDateKeys: new Set([dateKey]),
          pendingLocalIds: pendingLocalTaskIdsRef.current,
        })
      );
      // Also update notesCache
      if (note) {
        setNotesCache(prev => new Map(prev).set(dateKey, note));
      } else {
        setNotesCache(prev => {
          const newMap = new Map(prev);
          newMap.delete(dateKey);
          return newMap;
        });
      }
    } catch (e) {
      console.error('Failed to refresh day from cloud', e);
    }
  }

  async function fetchMonthByDate(monthKey) {
    if (!taskRepoRef.current || !noteRepoRef.current) return {};
    const tasks = await taskRepoRef.current.fetchTasksForMonth(monthKey);
    const notes = await noteRepoRef.current.fetchMonthNotes(monthKey);
    const byDate = {};
    const noteUpdates = [];
    tasks.forEach((t) => {
      const dk = t.dateKey;
      if (!dk) return;
      if (!byDate[dk]) byDate[dk] = [];
      byDate[dk].push({ ...t, due: dk });
    });
    notes.forEach((n) => {
      const dk = n.dateKey;
      const existing = byDate[dk] || [];
      const list = existing.slice();
      if (n.content) {
        list.push({
          id: 'day_note',
          due: dk,
          dayNote: n.content,
          createdAt: n.updatedAt || new Date().toISOString(),
        });
      }
      byDate[dk] = list;
      noteUpdates.push(n);
    });
    if (noteUpdates.length) {
      setNotesCache((prev) => {
        const next = new Map(prev);
        noteUpdates.forEach((n) => next.set(n.dateKey, n));
        return next;
      });
    }
    return byDate;
  }

  // Soft refresh when the app returns from background / another tab.
  // No realtime listeners — just re-fetch tasks, notes, habits, moments, journals, snippets.
  async function refreshCloudData() {
    const u = userRef.current;
    if (!u || !taskRepoRef.current || !noteRepoRef.current) return;
    if (refreshInFlightRef.current) return;
    refreshInFlightRef.current = true;
    try {
      const months = new Set(loadedMonthsRef.current);
      try {
        months.add(monthKeyFromDate(monthStart));
      } catch {}
      try {
        months.add(monthKeyFromDate(selectedDate));
      } catch {}
      if (!months.size) months.add(monthKeyFromDate(new Date()));

      const combined = {};
      const fetchedMonths = new Set();
      for (const mk of months) {
        try {
          const byDate = await fetchMonthByDate(mk);
          Object.assign(combined, byDate);
          loadedMonthsRef.current.add(mk);
          setLoadedMonthKeys(new Set(loadedMonthsRef.current));
          fetchedMonths.add(mk);
        } catch (err) {
          console.error('Failed to refresh month from cloud', mk, err);
        }
      }
      if (fetchedMonths.size) {
        setTasksMap((prev) =>
          mergeTasksMaps(prev, withoutExcludedOccurrences(combined), {
            authoritativeMonthKeys: fetchedMonths,
            pendingLocalIds: pendingLocalTaskIdsRef.current,
          })
        );
      }

      const jobs = [];
      if (snippetRepoRef.current) {
        jobs.push(
          snippetRepoRef.current
            .listSnippets({ includeArchived: false, limit: 500 })
            .then((items) => {
              setSnippetsCache((prev) => mergeItemsById(prev, items));
            })
            .catch((err) => console.error('Failed to refresh snippets', err))
        );
      }
      if (momentRepoRef.current) {
        jobs.push(
          momentRepoRef.current
            .fetchMoments({ limit: 500 })
            .then((items) => {
              setMomentsCache((prev) => mergeItemsById(prev, items));
            })
            .catch((err) => console.error('Failed to refresh moments', err))
        );
      }
      if (journalRepoRef.current) {
        jobs.push(
          journalRepoRef.current
            .listJournals({ limit: 500 })
            .then((items) => {
              setJournalsCache((prev) => sortJournals(mergeItemsById(prev, items)));
            })
            .catch((err) => console.error('Failed to refresh journals', err))
        );
      }
      if (wallPinRepoRef.current) {
        jobs.push(
          wallPinRepoRef.current
            .listPins()
            .then(async (cloudPins) => {
              const mergedPins = reconcileWallPins(wallPinsRef.current, cloudPins, loadWallPinSyncedIds());
              persistWallPins(mergedPins);
              const cloudIds = new Set(cloudPins.map((pin) => pin.id));
              const synced = [];
              for (const pin of mergedPins) {
                if (cloudIds.has(pin.id)) {
                  synced.push(pin.id);
                  continue;
                }
                try {
                  await wallPinRepoRef.current.savePin(pin);
                  synced.push(pin.id);
                } catch (err) {
                  console.error("Failed to upload wall pin", pin?.id, err);
                }
              }
              saveWallPinSyncedIds(synced);
            })
            .catch((err) => console.error("Failed to refresh wall pins", err))
        );
      }
      if (habitRepoRef.current) {
        jobs.push(
          habitRepoRef.current
            .loadHabbits()
            .then((cloudHabbits) => {
              skipHabitsCloudSaveRef.current = true;
              setHabbits((prev) => {
                const merged = mergeHabbits(prev, cloudHabbits, { cloudAuthoritative: true });
                try { saveHabbits(merged); } catch {}
                return merged;
              });
            })
            .catch((err) => console.error('Failed to refresh habits', err))
        );
      }
      await Promise.all(jobs);
    } finally {
      refreshInFlightRef.current = false;
    }
  }
  refreshCloudDataRef.current = refreshCloudData;

  async function saveStreakToCloud(userId, s) {
    const docRef = db.collection('users').doc(userId).collection('meta').doc('streakInfo');
    await docRef.set({
      current: Number(s?.current) || 0,
      longest: Number(s?.longest) || 0,
      lastEarnedDateKey: s?.lastEarnedDateKey || null,
      updatedAt: new Date(),
    }, { merge: true });
  }

  function todayKey() {
    return keyFor(new Date());
  }

  function yesterdayKey() {
    return keyFor(addDays(new Date(), -1));
  }

  function ensureStreakUpToDate(s) {
    try {
      const t = todayKey();
      const y = yesterdayKey();
      if (s?.lastEarnedDateKey === t || s?.lastEarnedDateKey === y) return s;
      return { current: 0, longest: Number(s?.longest) || 0, lastEarnedDateKey: null };
    } catch {
      return { current: 0, longest: Number(s?.longest) || 0, lastEarnedDateKey: null };
    }
  }

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Refresh cloud data when the app returns from inactive/background.
  useEffect(() => {
    let wasHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

    function onVisibilityChange() {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        wasHidden = true;
        return;
      }
      if (document.visibilityState !== 'visible' || !wasHidden) return;
      wasHidden = false;
      if (!userRef.current) return;
      refreshCloudDataRef.current?.().catch((err) => console.error('Resume refresh failed', err));
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  // Auth listener
  useEffect(() => {
    const unsub = auth.onAuthStateChanged(async (u) => {
      setUser(u);
      if (u) {
        setTasksLoading(true);
        habitsSyncReadyRef.current = false;
        // Initialize repositories for the new user
        taskRepoRef.current = createTaskRepository(u.uid);
        noteRepoRef.current = createDayNoteRepository(u.uid);
        snippetRepoRef.current = createSnippetRepository(u.uid);
        momentRepoRef.current = createMomentRepository(u.uid);
        journalRepoRef.current = createJournalRepository(u.uid);
        habitRepoRef.current = createHabitRepository(u.uid);
        wallPinRepoRef.current = createWallPinRepository(u.uid);
        // Merge notes / journals / moments with cloud, then upload local-only or newer rows.
        try {
          const localSnippets = loadSnippetsCache();
          const localJournals = loadJournals();
          const localMoments = loadMoments();
          const [cloudSnippets, cloudJournals, cloudMoments] = await Promise.all([
            snippetRepoRef.current.listSnippets({ includeArchived: false, limit: 500 }).catch(() => []),
            journalRepoRef.current.listJournals({ limit: 500 }).catch(() => []),
            momentRepoRef.current.fetchMoments({ limit: 500 }).catch(() => []),
          ]);
          const mergedSnippets = mergeItemsById(localSnippets, cloudSnippets);
          const mergedJournals = sortJournals(mergeItemsById(localJournals, cloudJournals));
          const mergedMoments = mergeItemsById(localMoments, cloudMoments);
          setSnippetsCache(mergedSnippets);
          setJournalsCache(mergedJournals);
          setMomentsCache(mergedMoments);
          try { saveSnippetsCache(mergedSnippets); } catch {}
          try { saveJournals(mergedJournals); } catch {}
          try { saveMoments(mergedMoments); } catch {}
          try {
            const localPins = normalizeWallPins(loadWallPins());
            const cloudPins = await wallPinRepoRef.current.listPins();
            const mergedPins = reconcileWallPins(localPins, cloudPins, loadWallPinSyncedIds());
            persistWallPins(mergedPins);
            const cloudIds = new Set(cloudPins.map((pin) => pin.id));
            const synced = [];
            for (const pin of wallPinsNeedingUpload(mergedPins, cloudPins)) {
              try {
                await wallPinRepoRef.current.savePin(pin);
                cloudIds.add(pin.id);
              } catch (err) {
                console.error("Failed to upload wall pin", pin?.id, err);
              }
            }
            for (const pin of mergedPins) {
              if (cloudIds.has(pin.id)) synced.push(pin.id);
            }
            saveWallPinSyncedIds(synced);
          } catch (err) {
            console.error("Failed to merge wall pins", err);
          }
          await syncLocalCollectionsToCloud({
            localSnippets: mergedSnippets,
            localJournals: mergedJournals,
            localMoments: mergedMoments,
            cloudSnippets,
            cloudJournals,
            cloudMoments,
          });
        } catch (err) {
          console.error('Failed to merge/upload notes, journals, or moments', err);
        }

        // Load habits from cloud (authoritative) without pushing local deletes back up
        try {
          const cloudHabbits = await habitRepoRef.current.loadHabbits();
          skipHabitsCloudSaveRef.current = true;
          setHabbits((prev) => {
            const merged = mergeHabbits(prev, cloudHabbits, { cloudAuthoritative: true });
            try { saveHabbits(merged); } catch {}
            return merged;
          });
        } catch (err) {
          console.error('Failed to load habits from cloud', err);
        } finally {
          habitsSyncReadyRef.current = true;
        }
        
                // Load current month from Firestore; cloud membership wins for this month.
        // Use monthKey equality (not local dueDate bounds) so early-month days are not
        // dropped for users west of UTC, where local midnight ≠ stored UTC dueDate.
        try {
          const currentMonthKey = monthKeyFromDate(new Date());
          let monthMap = {};
          if (taskRepoRef.current && noteRepoRef.current) {
            const tasks = await taskRepoRef.current.fetchTasksForMonth(currentMonthKey);
            const notes = await noteRepoRef.current.fetchMonthNotes(currentMonthKey);
            const byDate = {};
            tasks.forEach(t => {
              const dk = t.dateKey;
              if (!dk) return;
              if (!byDate[dk]) byDate[dk] = [];
              byDate[dk].push({ ...t, due: dk });
            });
            notes.forEach(n => {
              const dk = n.dateKey;
              const existing = byDate[dk] || [];
              const list = existing.slice();
              if (n.content) list.push({ id: 'day_note', due: dk, dayNote: n.content, createdAt: n.updatedAt || new Date().toISOString() });
              byDate[dk] = list;
            });
            monthMap = byDate;
          }
          
          hasLoadedCloud.current = true;
          loadedMonthsRef.current.add(currentMonthKey);
          setLoadedMonthKeys(new Set(loadedMonthsRef.current));
          setTasksMap((prev) =>
            mergeTasksMaps(prev, withoutExcludedOccurrences(monthMap), {
              authoritativeMonthKeys: new Set([currentMonthKey]),
              pendingLocalIds: pendingLocalTaskIdsRef.current,
            })
          );

          // Feature flag: recurring tasks (default enabled). Stored at
          // /users/{uid}/meta/featureFlag { recurringTasks: boolean }
          try {
            const flagRef = db.collection('users').doc(u.uid).collection('meta').doc('featureFlag');
            const flagDoc = await flagRef.get();
            let enabled = true;
            if (flagDoc.exists) enabled = !!(flagDoc.data()?.recurringTasks ?? true);
            setRecurringEnabled(enabled);
            if (!flagDoc.exists) await flagRef.set({ recurringTasks: true }, { merge: true });
          } catch (err) {
            console.warn('Feature flag fetch failed; defaulting to enabled', err);
            setRecurringEnabled(true);
          }

          // Feature flag: pomodoro timer (default enabled). Stored at
          // /users/{uid}/meta/featureFlag { pomodoroTimer: boolean }
          try {
            const flagRef = db.collection('users').doc(u.uid).collection('meta').doc('featureFlag');
            const flagDoc = await flagRef.get();
            let enabled = true;
            if (flagDoc.exists) enabled = !!(flagDoc.data()?.pomodoroTimer ?? true);
            setPomodoroEnabled(enabled);
            if (!flagDoc.exists) await flagRef.set({ pomodoroTimer: true }, { merge: true });
          } catch (err) {
            console.warn('Pomodoro feature flag fetch failed; defaulting to enabled', err);
            setPomodoroEnabled(true);
          }

          // Feature flag: delete all tasks (default disabled). Stored at
          // /users/{uid}/meta/featureFlag { deleteAllTasks: boolean }
          try {
            const delFlagRef = db.collection('users').doc(u.uid).collection('meta').doc('featureFlag');
            const delFlagDoc = await delFlagRef.get();
            let enabled = false;
            if (delFlagDoc.exists) enabled = !!(delFlagDoc.data()?.deleteAllTasks ?? false);
            setDeleteAllTasksEnabled(enabled);
            if (!delFlagDoc.exists) await delFlagRef.set({ deleteAllTasks: false }, { merge: true });
          } catch (err) {
            console.warn('Delete-all flag fetch failed; defaulting to disabled', err);
            setDeleteAllTasksEnabled(false);
          }

          // Load recurring series from cloud '/users/{uid}/meta/recurringTasks' collection.
          // Keep local occurrence exceptions the cloud write has not caught up with,
          // or a refresh brings a just-deleted occurrence back.
          try {
            const cloudRecurringSeries = await taskRepoRef.current.loadRecurringSeries();
            const mergedSeries = unionSeriesExceptions(recurringSeriesRef.current, cloudRecurringSeries);
            recurringSeriesRef.current = mergedSeries;
            setRecurringSeries(mergedSeries);
            try { saveRecurringSeries(mergedSeries); } catch {}
            mergedSeries.forEach((series, index) => {
              if (series === cloudRecurringSeries[index]) return;
              taskRepoRef.current.saveRecurringSeries(series).catch((saveErr) => {
                console.error('Failed to save updated recurring series to cloud', saveErr);
              });
            });
          } catch (err) {
            console.error('Failed to load recurring series from cloud', err);
            // Fallback to local storage if cloud load fails
            const localSeries = loadRecurringSeries();
            setRecurringSeries(localSeries);
          }

          // Load streak from cloud '/users/{uid}/meta/streakInfo' doc and merge
          try {
            const streakDoc = await db.collection('users').doc(u.uid).collection('meta').doc('streakInfo').get();
            const si = streakDoc.exists ? (streakDoc.data() || {}) : {};
            const cloudStreak = {
              current: Number(si.current) || 0,
              longest: Number(si.longest) || 0,
              lastEarnedDateKey: si.lastEarnedDateKey || null,
            };
            const localStreak = loadStreak();
            const mergedStreak = ensureStreakUpToDate({
              current: cloudStreak.current ?? localStreak.current ?? 0,
              longest: Math.max(Number(localStreak.longest) || 0, Number(cloudStreak.longest) || 0),
              lastEarnedDateKey: cloudStreak.lastEarnedDateKey || localStreak.lastEarnedDateKey || null,
            });
            setStreak(mergedStreak);
          } catch (err) {
            console.error('Failed to load streak from cloud', err);
            setStreak((s) => ensureStreakUpToDate(s));
          }
        } catch (e) {
          console.error('Failed to load current month from cloud', e);
        } finally {
          setTasksLoading(false);
        }
      } else {
        hasLoadedCloud.current = false;
        loadedMonthsRef.current = new Set();
        taskRepoRef.current = null;
        noteRepoRef.current = null;
        snippetRepoRef.current = null;
        momentRepoRef.current = null;
        journalRepoRef.current = null;
        habitRepoRef.current = null;
        wallPinRepoRef.current = null;
        setLoadedMonthKeys(new Set());
        habitsSyncReadyRef.current = false;
        // Keep notes/journals/moments local caches so offline data survives sign-out.
        setSnippetsCache(loadSnippetsCache());
        setJournalsCache(loadJournals());
        setMomentsCache(loadMoments());
        persistWallPins(loadWallPins());
        setRecurringEnabled(false); // Disable recurring tasks when not logged in
        setDeleteAllTasksEnabled(false);
        setStreak((s) => ensureStreakUpToDate(s));
        setTasksLoading(false);
        pendingLocalTaskIdsRef.current = new Set();
        skipHabitsCloudSaveRef.current = false;
        
        // Clear recurring tasks when user is not logged in
        setRecurringSeries([]);
        try { saveRecurringSeries([]); } catch {}
      }
    });
    return () => unsub();
  }, [sortJournals, syncLocalCollectionsToCloud]);

  // No effect-based triggers; we trigger celebration directly from user actions when a day becomes fully complete.

  async function signInWithGoogle() {
    if (isChromeExtensionPage()) {
      try {
        await signInWithGoogleInExtension();
      } catch (e) {
        console.error(e);
        const message = e?.message || "Sign-in failed";
        if (/oauth2|client id|bad client/i.test(message)) {
          alert("Google sign-in needs a Chrome OAuth client. Set VITE_CHROME_OAUTH_CLIENT_ID and rebuild the extension.");
        } else {
          alert(message);
        }
      }
      return;
    }
    try {
      await auth.signInWithPopup(googleProvider);
    } catch (e) {
      // Some environments with COOP/COEP block popup cleanup; fall back to redirect
      console.warn('Popup sign-in failed, falling back to redirect', e);
      try {
        await auth.signInWithRedirect(googleProvider);
      } catch (err) {
        alert('Sign-in failed');
        console.error(err);
      }
    }
  }

  async function signOut() {
    try {
      await auth.signOut();
      clearExtensionGoogleToken();
    } catch (e) {
      console.error(e);
    }
  }

  // header avatar moved to Header

  const monthDays = useMemo(() => {
    const start = startOfWeek(monthStart, { weekStartsOn: 1 }); // Monday
    const end = endOfWeek(monthEnd, { weekStartsOn: 1 });
    const days = [];
    let day = start;
    while (day <= end) {
      days.push(day);
      day = addDays(day, 1);
    }
    return days;
  }, [cursor]);

  // Lazy-load every month visible in the calendar grid (current + adjacent padding days)
  useEffect(() => {
    if (!user) return;
    const monthsToLoad = new Set([monthKeyFromDate(monthStart)]);
    for (const day of monthDays) {
      monthsToLoad.add(monthKeyFromDate(day));
    }
    monthsToLoad.forEach((mk) => {
      if (!loadedMonthsRef.current.has(mk)) {
        ensureMonthLoaded(user.uid, mk);
      }
    });
  }, [user, monthStart, monthDays]);

  function nextMonth() {
    setCursor((prev) => addMonths(prev, 1));
  }
  function prevMonth() {
    setCursor((prev) => subMonths(prev, 1));
  }

  function nextWeek() {
    setCursor((prev) => addDays(prev, 7));
    setSelectedDate((prev) => addDays(prev, 7));
  }
  function prevWeek() {
    setCursor((prev) => addDays(prev, -7));
    setSelectedDate((prev) => addDays(prev, -7));
  }
  function nextYear() {
    setCursor((prev) => addMonths(prev, 12));
    setSelectedDate((prev) => addMonths(prev, 12));
  }
  function prevYear() {
    setCursor((prev) => addMonths(prev, -12));
    setSelectedDate((prev) => addMonths(prev, -12));
  }
  function nextDay() {
    setCursor((prev) => addDays(prev, 1));
    setSelectedDate((prev) => addDays(prev, 1));
  }
  function prevDay() {
    setCursor((prev) => addDays(prev, -1));
    setSelectedDate((prev) => addDays(prev, -1));
  }

  function isNoteItem(item) {
    return item && item.id === 'day_note';
  }

  function splitDayList(list) {
    const noteItem = (list || []).find((t) => isNoteItem(t)) || null;
    const taskList = (list || []).filter((t) => !isNoteItem(t));
    return { taskList, noteItem };
  }

  function mergeDayList(taskList, noteItem) {
    return noteItem ? [...(taskList || []), noteItem] : [...(taskList || [])];
  }

  function tasksFor(date) {
    const list = tasksMap[keyFor(date)] || [];
    const { taskList } = splitDayList(list);
    return sortTasksForDay(taskList);
  }

  // Get incomplete tasks for a date
  function getIncompleteTasksFor(date) {
    const tasks = tasksFor(date);
    return tasks.filter(t => !t.done);
  }

  // Feature flag to enable/disable motivational messages
  const ENABLE_MOTIVATIONAL_MESSAGES = false;

  // Motivational message component - memoizes message to prevent changing on re-renders
  function MotivationalMessage({ date, incompleteTasks }) {
    // Disabled via feature flag - can be re-enabled by setting ENABLE_MOTIVATIONAL_MESSAGES to true
    if (!ENABLE_MOTIVATIONAL_MESSAGES) return null;
    
    const dateKey = keyFor(date);
    const today = new Date();
    const todayStart = startOfDay(today);
    const dateStart = startOfDay(date);
    const isDateTodayOrPast = !isAfter(dateStart, todayStart);
    const shouldShowMessage = incompleteTasks.length > 0 && isDateTodayOrPast;
    
    // Memoize the message so it doesn't change on every re-render
    // Only changes when dateKey or incompleteTasks.length changes
    const motivationalMessage = useMemo(() => {
      if (!shouldShowMessage) return null;
      return getMotivationalMessageForCount(incompleteTasks.length);
    }, [dateKey, incompleteTasks.length, shouldShowMessage]);
    
    if (!shouldShowMessage || !motivationalMessage) return null;
    
    return (
      <div className="mb-4 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50">
        <p className="text-sm font-medium text-amber-900 dark:text-amber-200">
          {motivationalMessage}
        </p>
      </div>
    );
  }

  // Recurrence materialization
  function getMaterializationWindow() {
    const start = startOfMonth(addMonths(monthStart, -1));
    const end = endOfMonth(addMonths(monthStart, 1));
    return { start, end };
  }

  function withoutExcludedOccurrences(byDate) {
    return omitExcludedRecurringTasks(byDate, recurringSeriesRef.current);
  }

  function mergeWithRecurringInstances(baseMap, recMap, options = {}) {
    const output = { ...baseMap };
    const seriesIds = options.seriesIds
      ? (options.seriesIds instanceof Set ? options.seriesIds : new Set(options.seriesIds))
      : null;
    const dates = new Set(Object.keys(recMap || {}));
    if (seriesIds && seriesIds.size && options.rangeStart && options.rangeEnd) {
      const startKey = format(startOfDay(options.rangeStart), 'yyyy-MM-dd');
      const endKey = format(startOfDay(options.rangeEnd), 'yyyy-MM-dd');
      for (const dateKey of Object.keys(output)) {
        if (dateKey < startKey || dateKey > endKey) continue;
        const list = output[dateKey] || [];
        const hasSeriesInstance = list.some((task) =>
          task && task.isRecurringInstance && task.seriesId && seriesIds.has(task.seriesId)
        );
        if (hasSeriesInstance) dates.add(dateKey);
      }
    }
    for (const dateKey of dates) {
      const prevList = output[dateKey] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const generated = (recMap && recMap[dateKey]) || [];
      const mergedTasks = sortTasksForDay(mergeDayWithRecurring(taskList, generated, seriesIds));
      const full = mergeDayList(mergedTasks, noteItem);
      if (full.length) output[dateKey] = full; else delete output[dateKey];
    }
    return output;
  }

  useEffect(() => {
    if (!recurringEnabled) return;
    try {
      const { start, end } = getMaterializationWindow();
      const recMap = materializeSeries(recurringSeries, start, end);
      setTasksMap((prev) => mergeWithRecurringInstances(prev, recMap, {
        seriesIds: recurringSeries.map((series) => series.id),
        rangeStart: start,
        rangeEnd: end,
      }));
    } catch (e) {
      console.error('Failed to materialize recurring series', e);
    }
  }, [cursor, recurringSeries, recurringEnabled]);
  


  function getDayNoteByKey(dateKey) {
    const list = tasksMap[dateKey] || [];
    const noteItem = list.find((t) => isNoteItem(t));
    return noteItem?.dayNote || "";
  }

  async function saveDayNoteForKey(dateKey, noteText) {
    const text = (noteText || "").trim();
    // Build the new full list from current state
    const prevList = tasksMap[dateKey] || [];
    const { taskList, noteItem } = splitDayList(prevList);
    const newNoteItem = text
      ? {
          id: 'day_note',
          due: dateKey,
          dayNote: text,
          createdAt: noteItem?.createdAt || new Date().toISOString(),
        }
      : null;
    const sortedTasks = sortTasksForDay(taskList);
    const fullList = mergeDayList(sortedTasks, newNoteItem);
    // Update local state immediately
    setTasksMap((prev) => {
      const updated = { ...prev };
      if (fullList.length) updated[dateKey] = fullList; else delete updated[dateKey];
      return updated;
    });
    // Inform NotesPage feed immediately
    try {
      const event = new CustomEvent('daynote:saved', { detail: { dateKey, content: text } });
      window.dispatchEvent(event);
    } catch {}
    // Persist to cloud using flat schema
    try {
      if (user && noteRepoRef.current) {
        if (text) {
          await noteRepoRef.current.saveDayNote(dateKey, text);
        } else {
          await noteRepoRef.current.deleteDayNote(dateKey);
        }
      }
    } catch (err) {
      console.error('Cloud saveDayNote failed', err);
    }
  }

  function hasNoteForDay(date) {
    try {
      const dk = keyFor(date);
      // Check tasksMap for legacy notes
      const list = tasksMap[dk] || [];
      const hasLegacyNote = list.some((t) => isNoteItem(t) && (t.dayNote || "").trim().length > 0);
      // Check notesCache for new notes
      const hasNewNote = notesCache.has(dk) && notesCache.get(dk)?.content?.trim().length > 0;
      return hasLegacyNote || hasNewNote;
    } catch { return false; }
  }

  function addHabit(title) {
    const trimmed = String(title || "").trim();
    if (!trimmed) return;
    setHabbits((prev) => [
      {
        id: generateId(),
        title: trimmed,
        history: {},
        createdAt: new Date().toISOString(),
      },
      ...prev,
    ]);
  }

  function toggleHabitForDay(habitId, dateKey) {
    if (!habitId || !dateKey) return;
    setHabbits((prev) =>
      prev.map((habit) => {
        if (habit.id !== habitId) return habit;
        const history = habit.history && typeof habit.history === "object" ? habit.history : {};
        const done = !!history[dateKey];
        if (done) {
          const { [dateKey]: _removed, ...rest } = history;
          return { ...habit, history: rest };
        }
        return { ...habit, history: { ...history, [dateKey]: true } };
      })
    );
  }

  function deleteHabit(habitId) {
    if (!habitId) return;
    setHabbits((prev) => prev.filter((habit) => habit.id !== habitId));
  }

  // Navigate to search result item
  function navigateToSearchResult(result) {
    try {
      // Snippet: open snippets modal focused on that snippet
      if (result.type === 'snippet') {
        setShowSearch(false);
        setSearchQuery("");
        // Close day notes drawer if open to avoid conflicts
        setShowNotes(false);
        setJournalDrawerOpen(false);
        setSnippetsDrawerId(result.id);
        setSnippetsDrawerOpen(true);
        return;
      }

      // Journal: open journal editor for the selected entry
      if (result.type === 'journal') {
        setShowSearch(false);
        setSearchQuery("");
        setShowNotes(false);
        setSnippetsDrawerOpen(false);
        setShowAdd(false);
        setShowEdit(false);
        setShowMissed(false);
        setActiveTab('journal');
        setJournalInitialDateKey(result.dateKey || keyFor(new Date()));
        setJournalDrawerId(result.id || '__new__');
        setJournalDrawerOpen(true);
        return;
      }

      // Moment: switch to moments tab and scroll to moment
      if (result.type === 'wall') {
        setShowSearch(false);
        setSearchQuery("");
        setActiveTab('wall');
        setTimeout(() => {
          const pinElement = document.getElementById(`wall-pin-${result.id}`);
          if (pinElement) {
            pinElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
            pinElement.classList.add('ring-4', 'ring-violet-400', 'ring-opacity-60');
            setTimeout(() => {
              pinElement.classList.remove('ring-4', 'ring-violet-400', 'ring-opacity-60');
            }, 2000);
          }
        }, 100);
        return;
      }

      if (result.type === 'moment') {
        setShowSearch(false);
        setSearchQuery("");
        setJournalDrawerOpen(false);
        setActiveTab('moments');
        
        // Scroll to the specific moment after a short delay to allow tab switch
        setTimeout(() => {
          const momentElement = document.getElementById(`moment-${result.id}`);
          if (momentElement) {
            momentElement.scrollIntoView({ 
              behavior: 'smooth', 
              block: 'center' 
            });
            // Add a temporary highlight effect using CSS class
            momentElement.classList.add('ring-4', 'ring-blue-500', 'ring-opacity-50');
            setTimeout(() => {
              momentElement.classList.remove('ring-4', 'ring-blue-500', 'ring-opacity-50');
            }, 2000);
          }
        }, 100);
        return;
      }

      const dateKey = result.dateKey;
      const date = parseISO(dateKey);

      setSelectedDate(date);
      setCursor(date);

      setShowSearch(false);
      setSearchQuery("");

      if (result.type === 'note') {
        // Close snippets drawer if open to avoid conflicts
        setJournalDrawerOpen(false);
        setSnippetsDrawerOpen(false);
        setShowNotes(true);
      }
      
      // TODO: In future phases, we can add highlighting and scrolling to specific tasks
    } catch (error) {
      console.error('Failed to navigate to search result:', error);
    }
  }

  // Build a flattened list of this month's incomplete tasks from past days only
  const missedTasksThisMonth = useMemo(() => {
    const today = new Date();
    const currentMonthKey = monthKeyFromDate(monthStart);
    const items = [];
    for (const [dateKey, list] of Object.entries(tasksMap || {})) {
      if (!dateKey.startsWith(currentMonthKey + "-")) continue;
      const dateObj = parseISO(dateKey);
      // only past dates strictly before today
      if (dateObj >= new Date(today.getFullYear(), today.getMonth(), today.getDate())) continue;
      for (const t of list) {
        if (isNoteItem(t)) continue;
        if (!t.done) items.push(t);
      }
    }
    // newest first like the rest of the app
    return sortTasksForDay(items);
  }, [tasksMap, monthStart]);

  // Build missed tasks for the current week window (Mon-Sun) for Week view aside
  const missedTasksThisWeek = useMemo(() => {
    const start = startOfWeek(cursor, { weekStartsOn: 1 });
    const end = endOfWeek(cursor, { weekStartsOn: 1 });
    const items = [];
    for (const [dateKey, list] of Object.entries(tasksMap || {})) {
      const dateObj = parseISO(dateKey);
      if (dateObj < start || dateObj > end) continue;
      // only past dates strictly before today
      const todayStart = new Date();
      const clampToday = new Date(todayStart.getFullYear(), todayStart.getMonth(), todayStart.getDate());
      if (dateObj >= clampToday) continue;
      for (const t of list) {
        if (isNoteItem(t)) continue;
        if (!t.done) items.push(t);
      }
    }
    return sortTasksForDay(items);
  }, [tasksMap, cursor]);

  function openAddModal(date) {
    setSelectedDate(date);
    setForm({ title: "", notes: "", priority: "medium", subtasks: [] });
    setShowAdd(true);
  }

  async function addTask(e, options = {}) {
    e.preventDefault();
    const key = keyFor(selectedDate);
    const subtasks = (Array.isArray(form.subtasks) ? form.subtasks : [])
      .map((st) => ({ id: st.id || generateId(), title: (st.title || '').trim(), done: !!st.done, createdAt: new Date().toISOString() }))
      .filter((st) => !!st.title);
    const wantsRecurrence = recurringEnabled && form?.recurrence && form.recurrence.frequency && form.recurrence.frequency !== 'none';
    if (wantsRecurrence) {
      const seriesId = `rec_${generateId()}`;
      const series = {
        id: seriesId,
        title: form.title || 'Untitled',
        notes: form.notes || '',
        priority: form.priority || 'medium',
        subtasks: subtasks.length ? subtasks : [],
        startDateKey: key,
        recurrence: {
          frequency: form.recurrence.frequency,
          interval: Math.max(1, Number(form.recurrence.interval) || 1),
          ...(form.recurrence.frequency === 'weekly' ? { byWeekday: Array.isArray(form.recurrence.byWeekday) ? form.recurrence.byWeekday.map(Number) : [] } : {}),
          ...(form.recurrence.frequency === 'monthly' ? { byMonthday: Array.isArray(form.recurrence.byMonthday) ? form.recurrence.byMonthday.map(Number) : [] } : {}),
          ends: form.recurrence.ends?.type ? form.recurrence.ends : { type: 'never' },
        },
        exceptions: [],
        overrides: {},
      };
      setRecurringSeries((prev) => [...prev, series]);
      
      // Save to Firestore if user is logged in
      if (user && taskRepoRef.current) {
        try {
          await taskRepoRef.current.saveRecurringSeries(series);
        } catch (err) {
          console.error('Failed to save recurring series to cloud', err);
        }
      }
      
      // Materialize immediately (effect will also run)
      try {
        const { start, end } = getMaterializationWindow();
        const recMap = materializeSeries([series], start, end);
        setTasksMap((prev) => mergeWithRecurringInstances(prev, recMap, {
          seriesIds: [series.id],
          rangeStart: start,
          rangeEnd: end,
        }));
      } catch {}
      if (options?.addAnother) {
        setForm({ title: "", notes: "", priority: "medium", subtasks: [], recurrence: { frequency: 'none', interval: 1 } });
        setShowAdd(true);
      } else {
        setShowAdd(false);
      }
      return;
    }
    const newTask = {
      id: generateId(),
      title: form.title || "Untitled",
      notes: form.notes || "",
      done: false,
      priority: form.priority || "medium",
      due: key,
      createdAt: new Date().toISOString(),
      ...(subtasks.length ? { subtasks } : {}),
    };
    setTasksMap((prev) => {
      const prevList = prev[key] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const updatedTasks = sortTasksForDay([newTask, ...taskList]);
      // Adding a new incomplete task should not trigger; guard by checking prev->new transition
      const fullList = mergeDayList(updatedTasks, noteItem);
      const updated = { ...prev, [key]: fullList };
      if (user && taskRepoRef.current) {
        persistTaskToCloud(key, newTask);
      }
      return updated;
    });
    if (options?.addAnother) {
      setForm({ title: "", notes: "", priority: "medium", subtasks: [] });
      setShowAdd(true);
    } else {
      setShowAdd(false);
    }
  }

  function openEditModal(task) {
    // For recurring tasks, show scope dialog first
    if (task?.isRecurringInstance && task.seriesId) {
      scopeActionRef.current = { type: 'edit', task };
      setScopeDialogOpen(true);
      return;
    }
    
    setEditTask(task);
    setEditForm({
      title: task.title,
      notes: task.notes,
      priority: task.priority || 'medium',
      subtasks: Array.isArray(task.subtasks)
        ? task.subtasks.map((st) => ({
            id: st.id || generateId(),
            title: st.title || '',
            done: !!st.done,
            createdAt: st.createdAt || new Date().toISOString(),
          }))
        : [],
    });
    setShowEdit(true);
  }

  function saveEdit(e) {
    e.preventDefault();
    if (!editTask) return;
    
    // Handle series-wide edit
    if (editTask.isEditingSeries && editTask.series) {
      const sanitizedSubs = Array.isArray(editForm.subtasks)
        ? editForm.subtasks
            .map((st) => ({
              id: st.id || generateId(),
              title: (st.title || '').trim(),
              done: !!st.done,
              createdAt: st.createdAt || new Date().toISOString(),
            }))
            .filter((st) => !!st.title)
        : [];
      
      // Update the series - the materialization effect will handle updating all instances
      setRecurringSeries((prevSeries) => {
        const updated = prevSeries.map((s) => {
          if (s.id !== editTask.series.id) return s;
          const newSeries = {
            ...s,
            title: editForm.title || 'Untitled',
            notes: editForm.notes || '',
            priority: editForm.priority || 'medium',
            subtasks: sanitizedSubs,
          };
          return newSeries;
        });
        // Force a new array reference to ensure React detects the change
        const result = [...updated];
        
        // Save updated series to Firestore if user is logged in
        if (user && taskRepoRef.current) {
          const updatedSeries = result.find(s => s.id === editTask.series.id);
          if (updatedSeries) {
            taskRepoRef.current.saveRecurringSeries(updatedSeries).catch(err => {
              console.error('Failed to save updated recurring series to cloud', err);
            });
          }
        }
        
        return result;
      });
      
      setShowEdit(false);
      setEditTask(null);
      return;
    }
    
    // Handle single occurrence edit (existing logic)
    setTasksMap((prev) => {
      const prevList = prev[editTask.due] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const list = taskList.map((t) => {
        if (t.id !== editTask.id) return t;
        const sanitizedSubs = Array.isArray(editForm.subtasks)
          ? editForm.subtasks
              .map((st) => ({
                id: st.id || generateId(),
                title: (st.title || '').trim(),
                done: !!st.done,
                createdAt: st.createdAt || new Date().toISOString(),
              }))
              .filter((st) => !!st.title)
          : [];
        const parentDone = sanitizedSubs.length > 0 ? sanitizedSubs.every((st) => st.done) : t.done;
        const updated = {
          ...withCompletionStamp(t, parentDone),
          title: editForm.title || 'Untitled',
          notes: editForm.notes || '',
          priority: editForm.priority || 'medium',
          ...(sanitizedSubs.length ? { subtasks: sanitizedSubs } : { subtasks: [] }),
        };
        if (t.isRecurringInstance && t.seriesId) {
          setRecurringSeries((prevSeries) => prevSeries.map((s) => {
            if (s.id !== t.seriesId) return s;
            const ov = { ...(s.overrides || {}) };
            ov[t.due] = {
              title: updated.title,
              notes: updated.notes,
              priority: updated.priority,
              done: updated.done,
              completedAt: updated.completedAt,
              subtasks: updated.subtasks || [],
            };
            return { ...s, overrides: ov };
          }));
        }
        return updated;
      });
      const sortedTasks = sortTasksForDay(list);
      const fullList = mergeDayList(sortedTasks, noteItem);
      const updated = { ...prev, [editTask.due]: fullList };
      if (user && taskRepoRef.current) {
        const updatedTask = list.find(t => t.id === editTask.id);
        if (updatedTask) {
          const safeTaskBase = {
            ...updatedTask,
            subtasks: Array.isArray(updatedTask.subtasks) ? updatedTask.subtasks : [],
            isRecurringInstance: !!updatedTask.isRecurringInstance,
          };
          const safeTask = updatedTask.isRecurringInstance
            ? { ...safeTaskBase, seriesId: updatedTask.seriesId || null }
            : { ...safeTaskBase };
          persistTaskToCloud(editTask.due, safeTask);
        }
      }
      return updated;
    });
    setShowEdit(false);
    setEditTask(null);
  }

  function toggleDone(task) {
    setTasksMap((prev) => {
      const prevList = prev[task.due] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const list = taskList.map((t) => {
        if (t.id !== task.id) return t;
        const nextDone = !t.done;
        // If marking parent task done, also mark all subtasks done for coherence
        const nextSubtasks = Array.isArray(t.subtasks)
          ? t.subtasks.map((st) => ({ ...st, done: nextDone ? true : st.done }))
          : [];
        const updated = {
          ...withCompletionStamp(t, nextDone),
          subtasks: nextSubtasks,
        };
        // For recurring instances, persist override to series
        if (t.isRecurringInstance && t.seriesId) {
          setRecurringSeries((prevSeries) => {
            const next = prevSeries.map((s) => {
              if (s.id !== t.seriesId) return s;
              const ov = { ...(s.overrides || {}) };
              ov[t.due] = {
                ...(ov[t.due] || {}),
                done: updated.done,
                completedAt: updated.completedAt,
                subtasks: Array.isArray(updated.subtasks) ? updated.subtasks : [],
              };
              const updatedSeries = { ...s, overrides: ov };
              
              // Save updated series to Firestore if user is logged in
              if (user && taskRepoRef.current) {
                taskRepoRef.current.saveRecurringSeries(updatedSeries).catch(err => {
                  console.error('Failed to save updated recurring series to cloud', err);
                });
              }
              
              return updatedSeries;
            });
            return next;
          });
        }
        return updated;
      });
      const prevAllDone = taskList.length > 0 && taskList.every((t) => t.done);
      const newAllDone = list.length > 0 && list.every((t) => t.done);
      if (!prevAllDone && newAllDone) {
        triggerCelebration(task.due);
        // Streak can only be earned for today
        if (task.due === todayKey()) {
          setStreak((s) => {
            const y = yesterdayKey();
            const nextCurrent = s?.lastEarnedDateKey === y ? (Number(s?.current) || 0) + 1 : 1;
            const nextLongest = Math.max(Number(s?.longest) || 0, nextCurrent);
            const next = { current: nextCurrent, longest: nextLongest, lastEarnedDateKey: todayKey() };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      if (prevAllDone && !newAllDone) {
        // If undoing completion for today after earning, revert streak
        if (task.due === todayKey()) {
          setStreak((s) => {
            if (s?.lastEarnedDateKey !== todayKey()) return s;
            const decreased = Math.max(0, (Number(s?.current) || 0) - 1);
            const newLast = decreased > 0 ? yesterdayKey() : null;
            const next = { current: decreased, longest: Number(s?.longest) || 0, lastEarnedDateKey: newLast };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      const sortedTasks = sortTasksForDay(list);
      const fullList = mergeDayList(sortedTasks, noteItem);
      const updated = { ...prev, [task.due]: fullList };
      if (user && taskRepoRef.current) {
        const updatedTask = list.find(t => t.id === task.id);
        if (updatedTask) {
          // Ensure no undefined fields before saving
          const safeTaskBase = {
            ...updatedTask,
            subtasks: Array.isArray(updatedTask.subtasks) ? updatedTask.subtasks : [],
            isRecurringInstance: !!updatedTask.isRecurringInstance,
          };
          const safeTask = updatedTask.isRecurringInstance
            ? { ...safeTaskBase, seriesId: updatedTask.seriesId || null }
            : { ...safeTaskBase };
          persistTaskToCloud(task.due, safeTask);
        }
      }
      return updated;
    });
  }

  function deleteTask(task) {
    // For recurring instance, ask for scope
    if (task?.isRecurringInstance && task.seriesId) {
      scopeActionRef.current = { type: 'delete', task };
      setScopeDialogOpen(true);
      return;
    }
    setTasksMap((prev) => {
      const prevList = prev[task.due] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const list = taskList.filter((t) => t.id !== task.id);
      const prevAllDone = taskList.length > 0 && taskList.every((t) => t.done);
      const newAllDone = list.length > 0 && list.every((t) => t.done);
      if (!prevAllDone && newAllDone) {
        // Deleting the only incomplete task could complete the day, so trigger
        triggerCelebration(task.due);
        if (task.due === todayKey()) {
          setStreak((s) => {
            const y = yesterdayKey();
            const nextCurrent = s?.lastEarnedDateKey === y ? (Number(s?.current) || 0) + 1 : 1;
            const nextLongest = Math.max(Number(s?.longest) || 0, nextCurrent);
            const next = { current: nextCurrent, longest: nextLongest, lastEarnedDateKey: todayKey() };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      if (prevAllDone && !newAllDone) {
        if (task.due === todayKey()) {
          setStreak((s) => {
            if (s?.lastEarnedDateKey !== todayKey()) return s;
            const decreased = Math.max(0, (Number(s?.current) || 0) - 1);
            const newLast = decreased > 0 ? yesterdayKey() : null;
            const next = { current: decreased, longest: Number(s?.longest) || 0, lastEarnedDateKey: newLast };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      const copy = { ...prev };
      const sortedTasks = sortTasksForDay(list);
      const fullList = mergeDayList(sortedTasks, noteItem);
      if (fullList.length) copy[task.due] = fullList;
      else delete copy[task.due];
      if (task?.id) pendingLocalTaskIdsRef.current.delete(task.id);
      if (user && taskRepoRef.current) {
        (async () => {
          try {
            await taskRepoRef.current.deleteTask(task.id);
          } catch (err) {
            console.error('Cloud deleteTask failed', err);
          }
        })();
      }
      return copy;
    });
  }

  // Scope handlers for recurring actions
  function handleScopeOnlyThis() {
    const payload = scopeActionRef.current;
    setScopeDialogOpen(false);
    if (!payload) return;
    const task = payload.task;
    if (payload.type === 'delete') {
      // Instances are rebuilt from the series on refresh. Record the date on
      // the series (local and cloud) or this occurrence comes back.
      const dateKey = occurrenceDateKeyForTask(task);
      setRecurringSeries((prev) => {
        if (!dateKey) return prev;
        const next = prev.map((s) => (
          s.id === task.seriesId ? withOccurrenceException(s, dateKey) : s
        ));
        recurringSeriesRef.current = next;
        try { saveRecurringSeries(next); } catch {}
        const updated = next.find((s) => s.id === task.seriesId);
        if (updated && user && taskRepoRef.current) {
          taskRepoRef.current.saveRecurringSeries(updated).catch((err) => {
            console.error('Failed to save updated recurring series to cloud', err);
          });
        }
        return next;
      });
      if (user && taskRepoRef.current && task?.id) {
        pendingLocalTaskIdsRef.current.delete(task.id);
        taskRepoRef.current.deleteTask(task.id).catch((err) => {
          console.error('Failed to delete recurring occurrence from cloud', err);
        });
      }
      // Remove this instance from local state
      setTasksMap((prev) => {
        const next = { ...prev };
        const buckets = new Set(
          [task.due, dateKey].filter((key) => typeof key === 'string' && key)
        );
        for (const bucket of buckets) {
          const prevList = next[bucket] || [];
          const { taskList, noteItem } = splitDayList(prevList);
          const list = taskList.filter((t) => t.id !== task.id);
          const full = mergeDayList(sortTasksForDay(list), noteItem);
          if (full.length) next[bucket] = full;
          else delete next[bucket];
        }
        return next;
      });
    } else if (payload.type === 'edit') {
      // Only this occurrence: open edit modal for current task
      setEditTask(task);
      setEditForm({
        title: task.title,
        notes: task.notes,
        priority: task.priority || 'medium',
        subtasks: Array.isArray(task.subtasks)
          ? task.subtasks.map((st) => ({
              id: st.id || generateId(),
              title: st.title || '',
              done: !!st.done,
              createdAt: st.createdAt || new Date().toISOString(),
            }))
          : [],
      });
      setShowEdit(true);
    }
    scopeActionRef.current = null;
  }

  // Removed 'This and future' flow per product decision

  function handleScopeEntireSeries() {
    const payload = scopeActionRef.current;
    setScopeDialogOpen(false);
    if (!payload) return;
    const task = payload.task;
    if (payload.type === 'delete') {
      // Remove entire series
      setRecurringSeries((prev) => prev.filter((s) => s.id !== task.seriesId));
      
      // Delete from Firestore if user is logged in
      if (user && taskRepoRef.current) {
        taskRepoRef.current.deleteRecurringSeries(task.seriesId).catch(err => {
          console.error('Failed to delete recurring series from cloud', err);
        });
      }
      
      // Remove all materialized instances from local tasks
      setTasksMap((prev) => {
        const next = { ...prev };
        for (const [dateKey, list] of Object.entries(prev)) {
          const { taskList, noteItem } = splitDayList(list);
          const filtered = taskList.filter((t) => t.seriesId !== task.seriesId);
          const merged = mergeDayList(sortTasksForDay(filtered), noteItem);
          if (merged.length) next[dateKey] = merged; else delete next[dateKey];
        }
        return next;
      });
    } else if (payload.type === 'edit') {
      // Edit entire series: find the series and open edit modal
      const series = recurringSeries.find(s => s.id === task.seriesId);
      if (series) {
        const editTaskWithSeries = { ...task, isEditingSeries: true, series };
        setEditTask(editTaskWithSeries);
        setEditForm({
          title: series.title,
          notes: series.notes,
          priority: series.priority || 'medium',
          subtasks: Array.isArray(series.subtasks)
            ? series.subtasks.map((st) => ({
                id: st.id || generateId(),
                title: st.title || '',
                done: !!st.done,
                createdAt: st.createdAt || new Date().toISOString(),
              }))
            : [],
        });
        setShowEdit(true);
      } else {
        // Fallback: if series not found, edit just this occurrence
        setEditTask(task);
        setEditForm({
          title: task.title,
          notes: task.notes,
          priority: task.priority || 'medium',
          subtasks: Array.isArray(task.subtasks)
            ? task.subtasks.map((st) => ({
                id: st.id || generateId(),
                title: st.title || '',
                done: !!st.done,
                createdAt: st.createdAt || new Date().toISOString(),
              }))
            : [],
        });
        setShowEdit(true);
      }
    }
    scopeActionRef.current = null;
  }

  // Subtasks: add, toggle, delete
  function addSubtask(parentTask, title) {
    const trimmed = (title || '').trim();
    if (!trimmed) return;
    const dueKey = parentTask.due;
    setTasksMap((prev) => {
      const prevList = prev[dueKey] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const list = taskList.map((t) => {
        if (t.id !== parentTask.id) return t;
        const currentSubtasks = Array.isArray(t.subtasks) ? t.subtasks : [];
        const newSubtasks = [
          ...currentSubtasks,
          { id: generateId(), title: trimmed, done: false, createdAt: new Date().toISOString() },
        ];
        // Parent is considered done only if all subtasks are done
        const parentDone = newSubtasks.length > 0 ? newSubtasks.every((st) => st.done) : t.done;
        const updated = { ...t, subtasks: newSubtasks, done: parentDone && t.done };
        if (t.isRecurringInstance && t.seriesId) {
          setRecurringSeries((prevSeries) => prevSeries.map((s) => {
            if (s.id !== t.seriesId) return s;
            const ov = { ...(s.overrides || {}) };
            ov[t.due] = {
              ...(ov[t.due] || {}),
              subtasks: updated.subtasks,
              done: updated.done,
            };
            const updatedSeries = { ...s, overrides: ov };
            
            // Save updated series to Firestore if user is logged in
            if (user && taskRepoRef.current) {
              taskRepoRef.current.saveRecurringSeries(updatedSeries).catch(err => {
                console.error('Failed to save updated recurring series to cloud', err);
              });
            }
            
            return updatedSeries;
          }));
        }
        return updated;
      });

      const prevAllDone = taskList.length > 0 && taskList.every((t) => t.done);
      const newAllDone = list.length > 0 && list.every((t) => t.done);
      if (!prevAllDone && newAllDone) {
        triggerCelebration(dueKey);
        if (dueKey === todayKey()) {
          setStreak((s) => {
            const y = yesterdayKey();
            const nextCurrent = s?.lastEarnedDateKey === y ? (Number(s?.current) || 0) + 1 : 1;
            const nextLongest = Math.max(Number(s?.longest) || 0, nextCurrent);
            const next = { current: nextCurrent, longest: nextLongest, lastEarnedDateKey: todayKey() };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      if (prevAllDone && !newAllDone) {
        if (dueKey === todayKey()) {
          setStreak((s) => {
            if (s?.lastEarnedDateKey !== todayKey()) return s;
            const decreased = Math.max(0, (Number(s?.current) || 0) - 1);
            const newLast = decreased > 0 ? yesterdayKey() : null;
            const next = { current: decreased, longest: Number(s?.longest) || 0, lastEarnedDateKey: newLast };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }

      const sortedTasks = sortTasksForDay(list);
      const fullList = mergeDayList(sortedTasks, noteItem);
      const updated = { ...prev, [dueKey]: fullList };
      if (user && taskRepoRef.current) {
        const updatedTask = list.find(t => t.id === parentTask.id);
        if (updatedTask) persistTaskToCloud(dueKey, updatedTask);
      }
      return updated;
    });
  }
  // Skip a recurring occurrence (add to exceptions and remove locally)
  function skipOccurrence(task) {
    if (!task?.isRecurringInstance || !task.seriesId) return;
    setRecurringSeries((prev) => prev.map((s) => {
      if (s.id !== task.seriesId) return s;
      const ex = Array.isArray(s.exceptions) ? s.exceptions.slice() : [];
      if (!ex.includes(task.due)) ex.push(task.due);
      const updatedSeries = { ...s, exceptions: ex };
      
      // Save updated series to Firestore if user is logged in
      if (user && taskRepoRef.current) {
        taskRepoRef.current.saveRecurringSeries(updatedSeries).catch(err => {
          console.error('Failed to save updated recurring series to cloud', err);
        });
      }
      
      return updatedSeries;
    }));
    setTasksMap((prev) => {
      const prevList = prev[task.due] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const list = taskList.filter((t) => t.id !== task.id);
      const sorted = sortTasksForDay(list);
      const full = mergeDayList(sorted, noteItem);
      const next = { ...prev };
      if (full.length) next[task.due] = full; else delete next[task.due];
      return next;
    });
  }

  function toggleSubtask(parentTask, subtaskId) {
    if (!parentTask || !subtaskId) return;
    const dueKey = parentTask.due;
    setTasksMap((prev) => {
      const prevList = prev[dueKey] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const list = taskList.map((t) => {
        if (t.id !== parentTask.id) return t;
        const currentSubtasks = Array.isArray(t.subtasks) ? t.subtasks : [];
        const newSubtasks = currentSubtasks.map((st) =>
          st.id === subtaskId ? { ...st, done: !st.done } : st
        );
        // Parent is done if and only if all subtasks are done (when any subtasks exist)
        const hasSubtasks = newSubtasks.length > 0;
        const allSubsDone = hasSubtasks ? newSubtasks.every((st) => st.done) : true;
        const parentDone = hasSubtasks ? allSubsDone : t.done;
        const updated = { ...withCompletionStamp(t, parentDone), subtasks: newSubtasks };
        if (t.isRecurringInstance && t.seriesId) {
          setRecurringSeries((prevSeries) => prevSeries.map((s) => {
            if (s.id !== t.seriesId) return s;
            const ov = { ...(s.overrides || {}) };
            ov[t.due] = {
              ...(ov[t.due] || {}),
              subtasks: updated.subtasks,
              done: updated.done,
              completedAt: updated.completedAt,
            };
            const updatedSeries = { ...s, overrides: ov };
            
            // Save updated series to Firestore if user is logged in
            if (user && taskRepoRef.current) {
              taskRepoRef.current.saveRecurringSeries(updatedSeries).catch(err => {
                console.error('Failed to save updated recurring series to cloud', err);
              });
            }
            
            return updatedSeries;
          }));
        }
        return updated;
      });

      const prevAllDone = taskList.length > 0 && taskList.every((t) => t.done);
      const newAllDone = list.length > 0 && list.every((t) => t.done);
      if (!prevAllDone && newAllDone) {
        triggerCelebration(dueKey);
        if (dueKey === todayKey()) {
          setStreak((s) => {
            const y = yesterdayKey();
            const nextCurrent = s?.lastEarnedDateKey === y ? (Number(s?.current) || 0) + 1 : 1;
            const nextLongest = Math.max(Number(s?.longest) || 0, nextCurrent);
            const next = { current: nextCurrent, longest: nextLongest, lastEarnedDateKey: todayKey() };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      if (prevAllDone && !newAllDone) {
        if (dueKey === todayKey()) {
          setStreak((s) => {
            if (s?.lastEarnedDateKey !== todayKey()) return s;
            const decreased = Math.max(0, (Number(s?.current) || 0) - 1);
            const newLast = decreased > 0 ? yesterdayKey() : null;
            const next = { current: decreased, longest: Number(s?.longest) || 0, lastEarnedDateKey: newLast };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }

      const sortedTasks = sortTasksForDay(list);
      const fullList = mergeDayList(sortedTasks, noteItem);
      const updated = { ...prev, [dueKey]: fullList };
      if (user && taskRepoRef.current) {
        const updatedTask = list.find(t => t.id === parentTask.id);
        if (updatedTask) persistTaskToCloud(dueKey, updatedTask);
      }
      return updated;
    });
  }

  function deleteSubtask(parentTask, subtaskId) {
    if (!parentTask || !subtaskId) return;
    const dueKey = parentTask.due;
    setTasksMap((prev) => {
      const prevList = prev[dueKey] || [];
      const { taskList, noteItem } = splitDayList(prevList);
      const list = taskList.map((t) => {
        if (t.id !== parentTask.id) return t;
        const currentSubtasks = Array.isArray(t.subtasks) ? t.subtasks : [];
        const newSubtasks = currentSubtasks.filter((st) => st.id !== subtaskId);
        const hasSubtasks = newSubtasks.length > 0;
        const allSubsDone = hasSubtasks ? newSubtasks.every((st) => st.done) : true;
        const parentDone = hasSubtasks ? allSubsDone : t.done;
        const updated = { ...withCompletionStamp(t, parentDone), subtasks: newSubtasks };
        if (t.isRecurringInstance && t.seriesId) {
          setRecurringSeries((prevSeries) => prevSeries.map((s) => {
            if (s.id !== t.seriesId) return s;
            const ov = { ...(s.overrides || {}) };
            ov[t.due] = {
              ...(ov[t.due] || {}),
              subtasks: updated.subtasks,
              done: updated.done,
              completedAt: updated.completedAt,
            };
            const updatedSeries = { ...s, overrides: ov };
            
            // Save updated series to Firestore if user is logged in
            if (user && taskRepoRef.current) {
              taskRepoRef.current.saveRecurringSeries(updatedSeries).catch(err => {
                console.error('Failed to save updated recurring series to cloud', err);
              });
            }
            
            return updatedSeries;
          }));
        }
        return updated;
      });

      const prevAllDone = taskList.length > 0 && taskList.every((t) => t.done);
      const newAllDone = list.length > 0 && list.every((t) => t.done);
      if (!prevAllDone && newAllDone) {
        triggerCelebration(dueKey);
        if (dueKey === todayKey()) {
          setStreak((s) => {
            const y = yesterdayKey();
            const nextCurrent = s?.lastEarnedDateKey === y ? (Number(s?.current) || 0) + 1 : 1;
            const nextLongest = Math.max(Number(s?.longest) || 0, nextCurrent);
            const next = { current: nextCurrent, longest: nextLongest, lastEarnedDateKey: todayKey() };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      if (prevAllDone && !newAllDone) {
        if (dueKey === todayKey()) {
          setStreak((s) => {
            if (s?.lastEarnedDateKey !== todayKey()) return s;
            const decreased = Math.max(0, (Number(s?.current) || 0) - 1);
            const newLast = decreased > 0 ? yesterdayKey() : null;
            const next = { current: decreased, longest: Number(s?.longest) || 0, lastEarnedDateKey: newLast };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }

      const sortedTasks = sortTasksForDay(list);
      const fullList = mergeDayList(sortedTasks, noteItem);
      const updated = { ...prev, [dueKey]: fullList };
      if (user && taskRepoRef.current) {
        const updatedTask = list.find(t => t.id === parentTask.id);
        if (updatedTask) persistTaskToCloud(dueKey, updatedTask);
      }
      return updated;
    });
  }

  // Drag and drop: move task between days
  // drag mime moved to constants

  function moveTask(fromKey, taskId, toKey) {
    if (!fromKey || !taskId || !toKey || fromKey === toKey) return;
    setTasksMap((prev) => {
      const fromList = prev[fromKey] || [];
      const { taskList: fromTasks, noteItem: fromNote } = splitDayList(fromList);
      const task = fromTasks.find((t) => t.id === taskId);
      if (!task) return prev;
      
      // Prevent moving recurring tasks
      if (task.isRecurringInstance) return prev;
      
      const updatedFromTasks = fromTasks.filter((t) => t.id !== taskId);
      const sortedFromTasks = sortTasksForDay(updatedFromTasks);
      const fullFromList = mergeDayList(sortedFromTasks, fromNote);
      const toList = prev[toKey] || [];
      const { taskList: toTasks, noteItem: toNote } = splitDayList(toList);
      let movedTask = { ...task, due: toKey };
      // If moving a recurring instance, convert to a normal one-off task to avoid series conflicts
      if (movedTask.isRecurringInstance) {
        const { seriesId, occurrenceDateKey, ...rest } = movedTask;
        movedTask = { ...rest, isRecurringInstance: false, id: generateId() };
      }
      const newToTasks = sortTasksForDay([movedTask, ...toTasks]);
      const fullToList = mergeDayList(newToTasks, toNote);
      const updated = { ...prev, [toKey]: fullToList };
      if (fullFromList.length) updated[fromKey] = fullFromList; else delete updated[fromKey];

      // Handle completion transitions for streak if today is affected
      const prevFromAllDone = fromTasks.length > 0 && fromTasks.every((t) => t.done);
      const newFromAllDone = updatedFromTasks.length > 0 && updatedFromTasks.every((t) => t.done);
      const prevToAllDone = toTasks.length > 0 && toTasks.every((t) => t.done);
      const newToAllDone = ([movedTask, ...toTasks]).length > 0 && [movedTask, ...toTasks].every((t) => t.done);
      const tKey = todayKey();
      if (fromKey === tKey) {
        if (!prevFromAllDone && newFromAllDone) {
          triggerCelebration(fromKey);
          setStreak((s) => {
            const y = yesterdayKey();
            const nextCurrent = s?.lastEarnedDateKey === y ? (Number(s?.current) || 0) + 1 : 1;
            const nextLongest = Math.max(Number(s?.longest) || 0, nextCurrent);
            const next = { current: nextCurrent, longest: nextLongest, lastEarnedDateKey: tKey };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
        if (prevFromAllDone && !newFromAllDone) {
          setStreak((s) => {
            if (s?.lastEarnedDateKey !== tKey) return s;
            const decreased = Math.max(0, (Number(s?.current) || 0) - 1);
            const newLast = decreased > 0 ? yesterdayKey() : null;
            const next = { current: decreased, longest: Number(s?.longest) || 0, lastEarnedDateKey: newLast };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      if (toKey === tKey) {
        if (!prevToAllDone && newToAllDone) {
          triggerCelebration(toKey);
          setStreak((s) => {
            const y = yesterdayKey();
            const nextCurrent = s?.lastEarnedDateKey === y ? (Number(s?.current) || 0) + 1 : 1;
            const nextLongest = Math.max(Number(s?.longest) || 0, nextCurrent);
            const next = { current: nextCurrent, longest: nextLongest, lastEarnedDateKey: tKey };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
        if (prevToAllDone && !newToAllDone) {
          setStreak((s) => {
            if (s?.lastEarnedDateKey !== tKey) return s;
            const decreased = Math.max(0, (Number(s?.current) || 0) - 1);
            const newLast = decreased > 0 ? yesterdayKey() : null;
            const next = { current: decreased, longest: Number(s?.longest) || 0, lastEarnedDateKey: newLast };
            if (user) saveStreakToCloud(user.uid, next).catch(() => {});
            return next;
          });
        }
      }
      if (user && taskRepoRef.current) {
        try {
          // Persist changes: delete from original day and upsert to new day
          taskRepoRef.current.updateTaskDueDate(taskId, toKey).catch((err) => console.error('Cloud moveTask failed', err));
        } catch (err) {
          console.error('Cloud moveTask error', err);
        }
      }
      return updated;
    });
  }

  function onDragStartTask(e, task) {
    // Prevent dragging recurring tasks
    if (task.isRecurringInstance) {
      e.preventDefault();
      return;
    }
    
    try {
      e.dataTransfer.effectAllowed = 'move';
      const payload = JSON.stringify({ taskId: task.id, fromKey: task.due });
      e.dataTransfer.setData(DRAG_MIME, payload);
      // Fallback for some browsers/tools
      e.dataTransfer.setData('text/plain', payload);
    } catch {}
  }

  function onDropTaskOnDay(e, day) {
    e.preventDefault();
    try {
      const raw = e.dataTransfer.getData(DRAG_MIME) || e.dataTransfer.getData('text/plain');
      if (!raw) return;
      const { taskId, fromKey } = JSON.parse(raw || '{}');
      
      // Get the task to check if it's recurring
      const fromList = tasksMap[fromKey] || [];
      const { taskList: fromTasks } = splitDayList(fromList);
      const task = fromTasks.find((t) => t.id === taskId);
      
      // Prevent dropping recurring tasks
      if (task && task.isRecurringInstance) return;
      
      const toKey = keyFor(day);
      moveTask(fromKey, taskId, toKey);
      setDragOverDayKey(null);
    } catch {}
  }

  // Pomodoro timer functions
  function openPomodoroTimer(task = null) {
    setCurrentPomodoroTask(task);
    setPomodoroAutoStart(!!task);
    setShowFloatingPomodoro(true);
  }

  function closePomodoroTimer() {
    setShowFloatingPomodoro(false);
    setCurrentPomodoroTask(null);
    setPomodoroAutoStart(false);
    setPomodoroRunningState({ 
      isRunning: false, 
      currentTask: null, 
      timeLeft: null, 
      phase: null, 
      totalTime: null,
      endingSoon: false,
    });
  }

  const handlePomodoroRunningStateChange = useCallback((state) => {
    setPomodoroRunningState(state);
  }, []);

  const handlePomodoroDailyStatsChange = useCallback((stats) => {
    setPomodoroDailyStats(stats || loadPomodoroDailyStats());
  }, []);

  function handlePomodoroTaskComplete(task) {
    if (task && task.id) {
      if (task.parentTask) {
        // This is a subtask - toggle the subtask
        toggleSubtask(task.parentTask, task.id);
      } else {
        // This is a main task - mark as completed
        toggleDone(task);
      }
    }
  }

  function exportJSON() {
    const blob = new Blob([JSON.stringify(tasksMap, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "caldo-tasks.json";
    a.click();
    URL.revokeObjectURL(url);
  }

  async function exportAllData() {
    await exportAllCaldoData({
      signedIn: !!user,
      repos: {
        taskRepo: taskRepoRef.current,
        noteRepo: noteRepoRef.current,
        snippetRepo: snippetRepoRef.current,
        journalRepo: journalRepoRef.current,
        momentRepo: momentRepoRef.current,
        habitRepo: habitRepoRef.current,
        wallPinRepo: wallPinRepoRef.current,
      },
      local: {
        tasksMap,
        snippets: snippetsCache,
        journals: journalsCache,
        moments: momentsCache,
        habits: habbits,
        recurringSeries,
        wallPins,
      },
    });
  }

  function importJSON(file) {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(e.target.result);
        // shallow merge
        setTasksMap((prev) => {
          const merged = { ...prev, ...parsed };
          // Bulk sync all months to cloud if signed in
          if (user && taskRepoRef.current && noteRepoRef.current) {
            const months = new Set(Object.keys(merged).map((k) => monthKeyFromDateKey(k)));
            months.forEach((m) => {
              const monthMap = getMonthMapFor(merged, m);
              Object.entries(monthMap).forEach(([dateKey, dayList]) => {
                if (Array.isArray(dayList)) {
                  const { taskList, noteItem } = splitDayList(dayList);
                  taskList.forEach((t) => persistTaskToCloud(dateKey, t));
                  if (noteItem?.dayNote) noteRepoRef.current.saveDayNote(dateKey, noteItem.dayNote).catch(() => {});
                }
              });
            });
          }
          return merged;
        });
      } catch (err) {
        alert("Invalid JSON file");
      }
    };
    reader.readAsText(file);
  }

  function clearAll() {
    if (!confirm("Clear all tasks?")) return;
    const prevSnapshot = tasksMap;
    setTasksMap(() => ({}));
    // Fire and forget cloud cleanup
    if (user && taskRepoRef.current) {
      (async () => {
        try {
          const years = Array.from(new Set(Object.keys(prevSnapshot).map(k => k.slice(0, 4))));
          await Promise.all(
            years.map((year) => {
              const start = new Date(Number(year), 0, 1);
              const end = new Date(Number(year) + 1, 0, 1);
              return taskRepoRef.current.deleteTasksInRange(start, end);
            })
          );
        } catch (e) {
          console.error('Cloud clear failed', e);
        }
      })();
    }
    setStreak({ current: 0, longest: Number(streak?.longest) || 0, lastEarnedDateKey: null });
    if (user) saveStreakToCloud(user.uid, { current: 0, longest: Number(streak?.longest) || 0, lastEarnedDateKey: null }).catch(() => {});
  }

  async function deleteAllTasksFromCloud() {
    if (!user || !taskRepoRef.current) return;
    const ok = confirm('This will permanently delete all your tasks from the cloud. This cannot be undone. Continue?');
    if (!ok) return;
    try {
      // Broad range - delete from cloud
      const start = new Date(1970, 0, 1);
      const end = new Date(3000, 0, 1);
      console.log('Deleting tasks from cloud with range:', start, 'to', end);
      await taskRepoRef.current.deleteTasksInRange(start, end);
      console.log('Cloud deletion completed');
      
      // Also clear any notes that might contain task-related data
      try {
        if (noteRepoRef.current) {
          // Clear notes for the same broad range
          const notes = await noteRepoRef.current.fetchMonthNotes('1970-01');
          for (const note of notes) {
            await noteRepoRef.current.deleteDayNote(note.dateKey);
          }
        }
      } catch (e) {
        console.error('Failed to clear notes:', e);
      }
      
      // Clear local tasks state
      setTasksMap({});
      
      // Clear all task-related localStorage data
      try { 
        saveTasks({}); 
        console.log('Cleared tasks from localStorage');
      } catch (e) {
        console.error('Failed to clear tasks from localStorage:', e);
      }
      
      // Also clear recurring series so they don't rematerialize
      setRecurringSeries([]);
      try { 
        saveRecurringSeries([]); 
        console.log('Cleared recurring series from localStorage');
      } catch (e) {
        console.error('Failed to clear recurring series from localStorage:', e);
      }
      
      // Clear any other task-related localStorage keys
      try {
        // Clear all caldo_v2 related keys
        const keysToRemove = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith('caldo_v2_')) {
            keysToRemove.push(key);
          }
        }
        keysToRemove.forEach(key => {
          localStorage.removeItem(key);
          console.log('Removed localStorage key:', key);
        });
      } catch (e) {
        console.error('Failed to clear additional localStorage keys:', e);
      }
      
      // Reset streak as well since tasks are gone
      setStreak({ current: 0, longest: 0, lastEarnedDateKey: null });
      try {
        saveStreak({ current: 0, longest: 0, lastEarnedDateKey: null });
        console.log('Reset streak data');
      } catch (e) {
        console.error('Failed to reset streak:', e);
      }
      
      // Clear cloud streak data
      try {
        await saveStreakToCloud(user.uid, { current: 0, longest: 0, lastEarnedDateKey: null });
        console.log('Cleared cloud streak data');
      } catch (e) {
        console.error('Failed to clear cloud streak:', e);
      }
      
      console.log('All task data cleared successfully');
      alert('All tasks have been deleted from both cloud and local storage.');
      
    } catch (e) {
      console.error('Failed to delete all tasks from cloud', e);
      alert('Failed to delete all tasks. Please try again.');
    }
  }



  // Keep streak valid across day changes: if last earned day is neither today nor yesterday, reset current to 0
  useEffect(() => {
    function checkAndResetIfBroken() {
      setStreak((s) => ensureStreakUpToDate(s));
    }
    // Run on mount
    checkAndResetIfBroken();
    // Check periodically and at approximate midnight
    const intervalId = setInterval(checkAndResetIfBroken, 60 * 1000);
    return () => clearInterval(intervalId);
  }, []);

  // Open journal from reminder notification clicks
  useEffect(() => {
    function openJournalFromReminder() {
      setActiveTab('journal');
      setShowHelp(false);
      setShowSearch(false);
      setShowAdd(false);
      setShowEdit(false);
      setShowMissed(false);
      setShowNotes(false);
      setSnippetsDrawerOpen(false);
    }
    window.addEventListener('caldo:open-journal', openJournalFromReminder);
    return () => window.removeEventListener('caldo:open-journal', openJournalFromReminder);
  }, []);

  useEffect(() => {
    if (activeTab !== "wall" || !user?.uid) return;
    const months = new Set(
      (wallPins || [])
        .filter((pin) => pin?.itemType === "task" && pin.dateKey)
        .map((pin) => String(pin.dateKey).slice(0, 7))
    );
    months.forEach((monthKey) => {
      ensureMonthLoaded(user.uid, monthKey);
    });
  }, [activeTab, wallPins, user]);

  // Close drawers when switching tabs to prevent conflicts
  useEffect(() => {
    if (activeTab === 'home' || activeTab === 'overview') {
      setShowAdd(false);
      setShowEdit(false);
      setShowMissed(false);
      setSnippetsDrawerOpen(false);
      setJournalDrawerOpen(false);
      setShowNotes(false);
    } else if (activeTab === 'tasks') {
      setSnippetsDrawerOpen(false);
      setJournalDrawerOpen(false);
    } else if (activeTab === 'notes') {
      setShowAdd(false);
      setShowEdit(false);
      setShowMissed(false);
      setJournalDrawerOpen(false);
    } else if (activeTab === 'journal') {
      setShowAdd(false);
      setShowEdit(false);
      setShowMissed(false);
      setShowNotes(false);
      setSnippetsDrawerOpen(false);
    } else if (activeTab === 'moments') {
      setShowAdd(false);
      setShowEdit(false);
      setShowMissed(false);
      setSnippetsDrawerOpen(false);
      setJournalDrawerOpen(false);
    } else if (activeTab === 'wall') {
      setShowAdd(false);
      setShowEdit(false);
      setShowMissed(false);
      setSnippetsDrawerOpen(false);
      setJournalDrawerOpen(false);
      setShowNotes(false);
    } else if (activeTab === 'habits') {
      setShowAdd(false);
      setShowEdit(false);
      setShowMissed(false);
      setSnippetsDrawerOpen(false);
      setJournalDrawerOpen(false);
      setShowNotes(false);
    } else if (activeTab === 'settings') {
      setShowAdd(false);
      setShowEdit(false);
      setShowMissed(false);
      setSnippetsDrawerOpen(false);
      setJournalDrawerOpen(false);
      setShowNotes(false);
    }
  }, [activeTab]);

  // Shared scroller: drop the previous page's scroll offset before paint.
  useLayoutEffect(() => {
    const el = contentScrollRef.current;
    if (el) el.scrollTop = 0;
  }, [activeTab]);

  // Reset icon animation after it completes
  useEffect(() => {
    if (iconAnimation.tab) {
      const timer = setTimeout(() => {
        setIconAnimation({ tab: null, key: 0 });
      }, 300); // Match animation duration
      return () => clearTimeout(timer);
    }
  }, [iconAnimation]);

  const needsIslandPad = !isPhone && activeTab === 'tasks';
  const pinAboveIsland = needsIslandPad && (effectiveView === 'month' || effectiveView === 'week');
  const contentScrollClass = pinAboveIsland
    ? (effectiveView === 'week'
        ? 'overflow-y-auto overflow-x-hidden sm:overflow-hidden'
        : 'overflow-y-auto overflow-x-hidden md:overflow-hidden')
    : needsIslandPad
      ? 'overflow-y-auto overflow-x-hidden'
      : 'overflow-y-auto overflow-x-hidden content-pb';

  const { pull: pullDistance, refreshing: pullRefreshing, threshold: pullThreshold } = usePullToRefresh(contentScrollRef, {
    onRefresh: async () => {
      if (!userRef.current) {
        window.location.reload();
        return;
      }
      try {
        await refreshCloudDataRef.current?.();
      } catch (err) {
        console.error('Pull-to-refresh failed', err);
      }
    },
  });

  return (
    publicRoute ? (
      <PublicSnippetView slug={publicRoute.slug} token={publicRoute.token} />
    ) : focusedRoute ? (
      focusedRoute.type === 'snippet' ? (
        <FocusedSnippetView id={focusedRoute.id} />
      ) : (
        <FocusedDayNoteView dateKey={focusedRoute.dateKey} />
      )
    ) : (
    <div className="relative h-dvh overflow-hidden flex flex-row bg-transparent dark:bg-transparent font-sans text-slate-800 dark:text-slate-200">
      <HomeMeshBackground />
      <Sidebar activeTab={activeTab} onChangeTab={setActiveTab} collapsed={sidebarCollapsed} onToggleCollapse={() => setSidebarCollapsed((v) => !v)} />
      <div className={`relative ${(snippetsDrawerOpen || showNotes || journalDrawerOpen || showAdd || showEdit || showMissed) ? 'z-[60]' : 'z-10'} flex-1 min-w-0 min-h-0 flex flex-col safe-pt ${activeTab === 'home' || activeTab === 'overview' || activeTab === 'wall' ? 'px-0' : 'px-4 sm:px-6 md:px-10'} ${needsIslandPad ? 'sm:pb-[var(--island-pb)]' : ''}`}>
      <div className={`${activeTab === 'home' || activeTab === 'overview' || activeTab === 'wall' ? 'max-w-none' : 'max-w-7xl'} mx-auto w-full flex-1 flex flex-col min-h-0 ${activeTab === 'home' || activeTab === 'overview' || activeTab === 'wall' ? 'gap-0' : 'gap-4 sm:gap-6'}`}>
        <div className={`flex-shrink-0 w-full sticky top-0 z-40 bg-transparent ${activeTab === 'home' || activeTab === 'overview' || activeTab === 'wall' ? 'px-3 sm:px-5 md:px-8' : ''}`}>
          <Header
            user={user}
          onSignInWithGoogle={signInWithGoogle}
          onSignOut={signOut}
          onExportJSON={exportJSON}
          onImportJSON={importJSON}
          onOpenHelp={() => setShowHelp(true)}
          onOpenSettings={() => setActiveTab('settings')}
          onOpenSearch={() => setShowSearch(true)}
          onOpenPomodoro={() => openPomodoroTimer()}
          currentStreak={streak?.current || 0}
          deleteAllTasksEnabled={!!deleteAllTasksEnabled}
          onDeleteAllTasks={deleteAllTasksFromCloud}
          currentView={effectiveView}
          onChangeView={(v) => { if (!isPhone) setCurrentView(v); }}
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          pomodoroEnabled={pomodoroEnabled}
          showTabs={false}
          hideBrand
          scrollContainerRef={contentScrollRef}
          />
        </div>
        
        
        <div ref={contentScrollRef} className={`relative flex-1 flex flex-col min-h-0 ${contentScrollClass}`}>
        {(pullDistance > 0 || pullRefreshing) && (
          <div
            className="pointer-events-none absolute left-0 right-0 z-30 flex items-center justify-center text-slate-500 dark:text-slate-400"
            style={{ top: Math.max(8, pullDistance - 28), opacity: Math.min(1, pullDistance / pullThreshold) }}
            aria-hidden
          >
            <div className="inline-flex items-center gap-2 rounded-full bg-white/90 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 px-3 py-1.5 shadow-sm text-xs font-medium">
              <Loader2 size={14} className={pullRefreshing || pullDistance >= pullThreshold ? 'animate-spin' : ''} />
              {pullRefreshing ? 'Refreshing…' : pullDistance >= pullThreshold ? 'Release to refresh' : 'Pull to refresh'}
            </div>
          </div>
        )}
        <div className={activeTab === 'tasks' ? 'flex-1 flex flex-col min-h-0' : 'hidden'} aria-hidden={activeTab === 'tasks' ? undefined : true}>
        {effectiveView === 'month' ? (
          <main className={`grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6 ${pinAboveIsland ? 'max-md:shrink-0 md:h-full md:min-h-0 md:grid-rows-1' : ''}`}>
            <Calendar
              monthStart={monthStart}
              monthDays={monthDays}
              selectedDate={selectedDate}
              onSelectDate={(d) => {
                setCursor(d);
                setSelectedDate(d);
                if (user) {
                  const dk = keyFor(d);
                  refreshDayFromCloud(user.uid, dk);
                }
                try {
                  setDraftDayNote(getDayNoteByKey(keyFor(d)));
                } catch {}
              }}
              onPrevMonth={prevMonth}
              onNextMonth={nextMonth}
              tasksFor={tasksFor}
              hasNoteFor={hasNoteForDay}
              onOpenAddModal={openAddModal}
              dragOverDayKey={dragOverDayKey}
              setDragOverDayKey={setDragOverDayKey}
              onDropTaskOnDay={onDropTaskOnDay}
              snippets={snippetsCache}
            />

            <aside className="bg-white dark:bg-slate-900 rounded-2xl shadow p-4 border border-transparent dark:border-slate-800 flex flex-col md:min-h-0 md:h-full md:overflow-hidden">
              <div className="flex items-center justify-between mb-4 shrink-0">
                <div>
                  <div className="text-sm text-slate-500 dark:text-slate-400">Tasks for</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{format(selectedDate, 'EEEE, MMM d')}</div>
                </div>
                <div className="flex items-center gap-2">
                  <div className="relative" ref={densityMenuRef}>
                    <button
                      type="button"
                      onClick={() => setShowDensityMenu((v) => !v)}
                      className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 p-2 rounded-lg inline-flex items-center justify-center"
                      aria-label="Task card density"
                      data-tip="Task card density"
                    >
                      {density === 'minified' ? <Minimize2 size={16} /> : density === 'compact' ? <Grip size={16} /> : <List size={16} />}
                    </button>
                    {showDensityMenu && (
                      <div className="absolute right-0 z-10 mt-2 w-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg p-1">
                        <button
                          type="button"
                          onClick={() => { setDensity('normal'); setShowDensityMenu(false); }}
                          className={`w-full flex items-center justify-start gap-2 p-2 rounded ${density === 'normal' ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                          aria-label="Normal density"
                        >
                          <List size={16} />
                          <span className="text-sm">Normal</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setDensity('compact'); setShowDensityMenu(false); }}
                          className={`w-full flex items-center justify-start gap-2 p-2 rounded ${density === 'compact' ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                          aria-label="Compact density"
                        >
                          <Grip size={16} />
                          <span className="text-sm">Compact</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => { setDensity('minified'); setShowDensityMenu(false); }}
                          className={`w-full flex items-center justify-start gap-2 p-2 rounded ${density === 'minified' ? 'bg-slate-100 dark:bg-slate-800' : 'hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                          aria-label="Minified density"
                        >
                          <Minimize2 size={16} />
                          <span className="text-sm">Minified</span>
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      // Close snippets drawer if open to avoid conflicts
                      setJournalDrawerOpen(false);
                      setSnippetsDrawerOpen(false);
                      setShowNotes(true);
                    }}
                    className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 p-2 rounded-lg inline-flex items-center justify-center"
                    aria-label="Open notes (N)"
                    data-tip="Open notes (N)"
                  >
                    <StickyNote size={16} />
                  </button>
                  <button
                    onClick={() => openAddModal(selectedDate)}
                    className="bg-indigo-600 text-white p-2 rounded-lg inline-flex items-center justify-center"
                    aria-label="Add task (T)"
                    data-tip="Add task (T)"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </div>

              <div className="shrink-0">
                <MotivationalMessage 
                  date={selectedDate}
                  incompleteTasks={getIncompleteTasksFor(selectedDate)}
                />
              </div>

              <div className="flex-1 min-h-0 md:overflow-hidden">
                <TaskList
                  tasks={tasksFor(selectedDate)}
                  onDragStartTask={onDragStartTask}
                  onToggleDone={toggleDone}
                  onOpenEditModal={openEditModal}
                  onDeleteTask={deleteTask}
                  onAddSubtask={addSubtask}
                  onToggleSubtask={toggleSubtask}
                  onDeleteSubtask={deleteSubtask}
                  onStartPomodoro={pomodoroEnabled ? openPomodoroTimer : null}
                  onToggleWallPin={(task) => toggleWallPin('task', task)}
                  wallPinnedIds={wallPinnedIds}
                  density={density}
                  fullHeight
                  emptyMessage="No tasks. Add a new task to view."
                  recurringSeries={recurringSeries}
                  pomodoroRunningState={pomodoroEnabled ? pomodoroRunningState : { isRunning: false, currentTask: null, timeLeft: null, phase: null, totalTime: null }}
                  hidePriorityLabel
                  wrapTitle
                  loading={tasksLoading}
                />
              </div>
            </aside>
          </main>
        ) : activeTab === 'tasks' && effectiveView === 'week' ? (
          <main className={`grid grid-cols-1 gap-4 sm:gap-6 ${pinAboveIsland ? 'max-sm:shrink-0 sm:h-full sm:min-h-0' : ''}`}>
            <WeekView
              anchorDate={cursor}
              onPrevWeek={prevWeek}
              onNextWeek={nextWeek}
              onToday={() => { const today = new Date(); setCursor(today); setSelectedDate(today); }}
              tasksFor={tasksFor}
              selectedDate={selectedDate}
              onOpenAddForDate={(d) => openAddModal(d)}
              hasNoteFor={hasNoteForDay}
              onOpenNotes={(day) => {
                // Set the selected date to the clicked day
                if (day) {
                  setSelectedDate(day);
                  setCursor(day);
                }
                // Close snippets drawer if open to avoid conflicts
                setJournalDrawerOpen(false);
                setSnippetsDrawerOpen(false);
                setShowNotes(true);
              }}
              snippets={snippetsCache}
              dragOverDayKey={dragOverDayKey}
              setDragOverDayKey={setDragOverDayKey}
              onDropTaskOnDay={onDropTaskOnDay}
              onDragStartTask={onDragStartTask}
              onToggleDone={toggleDone}
              onOpenEditModal={openEditModal}
              onDeleteTask={deleteTask}
              onAddSubtask={addSubtask}
              onToggleSubtask={toggleSubtask}
              onDeleteSubtask={deleteSubtask}
              onStartPomodoro={pomodoroEnabled ? openPomodoroTimer : null}
              onToggleWallPin={(task) => toggleWallPin('task', task)}
              wallPinnedIds={wallPinnedIds}
              recurringSeries={recurringSeries}
              pomodoroRunningState={pomodoroEnabled ? pomodoroRunningState : { isRunning: false, currentTask: null, timeLeft: null, phase: null, totalTime: null }}
            />
          </main>
        ) : activeTab === 'tasks' && effectiveView === 'year' ? (
          <main className="grid grid-cols-1 gap-4 sm:gap-6">
            <YearView
              anchorDate={cursor}
              onPrevYear={prevYear}
              onNextYear={nextYear}
              onToday={() => { const today = new Date(); setCursor(today); setSelectedDate(today); }}
              tasksFor={tasksFor}
              hasNoteFor={hasNoteForDay}
              snippets={snippetsCache}
              onSelectMonth={(monthDate) => {
                setCursor(monthDate);
                setCurrentView('month');
              }}
            />
          </main>
        ) : activeTab === 'tasks' ? (
          <main className="flex flex-col gap-4 sm:gap-6 flex-1 min-h-0">
            <DayView
              date={selectedDate}
              onPrevDay={() => prevDay()}
              onNextDay={() => nextDay()}
              onToday={() => { const today = new Date(); setCursor(today); setSelectedDate(today); }}
              tasks={tasksFor(selectedDate)}
              onDragStartTask={onDragStartTask}
              onToggleDone={toggleDone}
              onOpenEditModal={openEditModal}
              onDeleteTask={deleteTask}
              onAddSubtask={addSubtask}
              onToggleSubtask={toggleSubtask}
              onDeleteSubtask={deleteSubtask}
              onStartPomodoro={pomodoroEnabled ? openPomodoroTimer : null}
              onToggleWallPin={(task) => toggleWallPin('task', task)}
              wallPinnedIds={wallPinnedIds}
              density={density}
              onAddTask={() => openAddModal(selectedDate)}
              onOpenNotes={() => {
                // Close snippets drawer if open to avoid conflicts
                setJournalDrawerOpen(false);
                setSnippetsDrawerOpen(false);
                setShowNotes(true);
              }}
              showDensityMenu={showDensityMenu}
              setShowDensityMenu={setShowDensityMenu}
              onChangeDensity={(d) => setDensity(d)}
              densityMenuRef={densityMenuRef}
              recurringSeries={recurringSeries}
              pomodoroRunningState={pomodoroEnabled ? pomodoroRunningState : { isRunning: false, currentTask: null, timeLeft: null, phase: null, totalTime: null }}
              tasksLoading={tasksLoading}
            />
          </main>
        ) : null}
        </div>

        <LazyTab show={activeTab === 'home'} className="w-full flex flex-col">
          <HomePage
            user={user}
            todayTasks={tasksFor(new Date())}
            streak={streak}
            habits={habbits}
            journalToday={(journalsCache || []).find((entry) => entry?.dateKey === keyFor(new Date())) || null}
            tasksMap={tasksMap}
            journals={journalsCache}
            moments={momentsCache}
            hasAnyData={
              Object.keys(tasksMap || {}).some((dk) => {
                const list = tasksMap[dk] || [];
                return list.some((item) => item && item.id !== 'day_note');
              }) ||
              (Array.isArray(habbits) && habbits.length > 0) ||
              (Array.isArray(snippetsCache) && snippetsCache.length > 0) ||
              (Array.isArray(journalsCache) && journalsCache.length > 0) ||
              (Array.isArray(momentsCache) && momentsCache.length > 0)
            }
            pomodoroEnabled={pomodoroEnabled}
            pomodoroDailyStats={pomodoroDailyStats}
            onChangeTab={setActiveTab}
            onSignIn={signInWithGoogle}
            onOpenToday={() => {
              const today = new Date();
              setSelectedDate(today);
              setCursor(today);
              setActiveTab('tasks');
            }}
            onStartToday={() => {
              const today = new Date();
              setSelectedDate(today);
              setCursor(today);
              setActiveTab('tasks');
              setShowAdd(true);
            }}
            onOpenJournal={() => {
              const todayKey = keyFor(new Date());
              setActiveTab('journal');
              setJournalInitialDateKey(todayKey);
              const existingForDate = (journalsCache || []).find((entry) => entry?.dateKey === todayKey);
              setJournalDrawerId(existingForDate?.id || '__new__');
              setJournalDrawerOpen(true);
            }}
            onOpenOverview={() => setActiveTab('overview')}
            onOpenPomodoro={pomodoroEnabled ? () => openPomodoroTimer() : null}
            onSelectTask={() => {
              const today = new Date();
              setSelectedDate(today);
              setCursor(today);
              setActiveTab('tasks');
            }}
            onToggleDone={toggleDone}
          />
        </LazyTab>

        <LazyTab show={activeTab === 'overview'} className="w-full flex flex-col">
          <OverviewPage
            tasksMap={tasksMap}
            habits={habbits}
            journals={journalsCache}
            moments={momentsCache}
            streak={streak}
            onChangeTab={setActiveTab}
            onMonthChange={(date) => setCursor(date)}
            onOpenToday={() => {
              const today = new Date();
              setSelectedDate(today);
              setCursor(today);
              setActiveTab('tasks');
            }}
            onOpenJournal={() => {
              const todayKey = keyFor(new Date());
              setActiveTab('journal');
              setJournalInitialDateKey(todayKey);
              const existingForDate = (journalsCache || []).find((entry) => entry?.dateKey === todayKey);
              setJournalDrawerId(existingForDate?.id || '__new__');
              setJournalDrawerOpen(true);
            }}
          />
        </LazyTab>

        <LazyTab show={activeTab === 'notes'} className="w-full flex flex-col">
          <NotesPage
            user={user}
            snippetRepo={snippetRepoRef.current}
            onTogglePinLocal={(id, pinned) => {
              upsertSnippetLocal({
                id,
                pinned: !!pinned,
                updatedAt: new Date().toISOString(),
              });
            }}
            wallPinnedIds={wallPinnedIds}
            onToggleWallPin={(note) => toggleWallPin('note', note)}
            onOpenSnippetEditor={(id) => { 
              // Close other drawers to avoid conflicts
              setJournalDrawerOpen(false);
              setShowNotes(false);
              setShowMissed(false);
              setShowHelp(false);
              setSnippetsDrawerId(id || '__new__'); 
              setSnippetsDrawerOpen(true); 
            }}
          />
        </LazyTab>

        <LazyTab show={activeTab === 'journal'} className="w-full flex flex-col">
          <JournalPage
            repo={journalRepoRef.current}
            user={user}
            journals={journalsCache}
            onJournalsChanged={handleJournalsChanged}
            reminder={journalReminder}
            reminderLoading={journalReminderLoading}
            reminderSaving={journalReminderSaving}
            onSaveReminder={saveJournalReminder}
            wallPinnedIds={wallPinnedIds}
            onToggleWallPin={(entry) => toggleWallPin('journal', entry)}
            onOpenJournalEditor={(id, targetDateKey = keyFor(new Date())) => {
              setShowNotes(false);
              setSnippetsDrawerOpen(false);
              setShowMissed(false);
              setShowHelp(false);
              setJournalInitialDateKey(targetDateKey || keyFor(new Date()));
              if (!id || id === '__new__') {
                const existingForDate = (journalsCache || []).find((entry) => entry?.dateKey === targetDateKey);
                setJournalDrawerId(existingForDate?.id || '__new__');
              } else {
                setJournalDrawerId(id);
              }
              setJournalDrawerOpen(true);
            }}
          />
        </LazyTab>

        <LazyTab show={activeTab === 'moments'} className="w-full flex flex-col">
          <MomentsPage 
            user={user} 
            initialMoments={momentsCache}
            onMomentsChanged={(moments) => setMomentsCache(moments)}
            wallPinnedIds={wallPinnedIds}
            onToggleWallPin={(moment) => toggleWallPin('moment', moment)}
          />
        </LazyTab>

        <LazyTab show={activeTab === 'wall'} className="w-full flex flex-1 flex-col">
          <WallPage
            pins={wallPins}
            notes={snippetsCache}
            moments={momentsCache}
            journals={journalsCache}
            tasksMap={tasksMap}
            loadedMonthKeys={loadedMonthKeys}
            requireLoadedTaskMonths={!!user}
            onTogglePin={toggleWallPin}
            onMovePin={moveWallPinBy}
            onReorderPin={reorderWallPinTo}
            onChangeColor={changeWallPinColor}
            onToggleTask={toggleDone}
            onOpenPin={(card) => {
              if (!card?.pin) return;
              if (card.pin.itemType === 'note') {
                setActiveTab('notes');
                setSnippetsDrawerId(card.pin.itemId);
                setSnippetsDrawerOpen(true);
                return;
              }
              if (card.pin.itemType === 'journal') {
                setActiveTab('journal');
                setJournalInitialDateKey(card.dateKey || card.pin.dateKey || keyFor(new Date()));
                setJournalDrawerId(card.pin.itemId);
                setJournalDrawerOpen(true);
                return;
              }
              if (card.pin.itemType === 'moment') {
                setActiveTab('moments');
                setTimeout(() => {
                  const momentElement = document.getElementById(`moment-${card.pin.itemId}`);
                  if (momentElement) momentElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 100);
                return;
              }
              if (card.pin.itemType === 'task' && card.dateKey) {
                const date = parseISO(card.dateKey);
                setSelectedDate(date);
                setCursor(date);
                setActiveTab('tasks');
                if (card.item) openEditModal(card.item);
              }
            }}
          />
        </LazyTab>

        <LazyTab show={activeTab === 'habits'} className="w-full flex flex-col">
          <HabitTracker
            habits={habbits}
            onAddHabit={addHabit}
            onToggleHabitForDay={toggleHabitForDay}
            onDeleteHabit={deleteHabit}
          />
        </LazyTab>

        <LazyTab show={activeTab === 'settings'} className="w-full flex flex-col">
          <SettingsPage onExportAllData={exportAllData} />
        </LazyTab>
        </div>

        {(snippetsDrawerOpen || showNotes || journalDrawerOpen || showAdd || showEdit || showMissed) && (
          <div
            className="fixed inset-0 z-[65] bg-slate-900/20 backdrop-blur-sm"
            onClick={() => {
              if (journalDrawerOpen) {
                journalRequestCloseRef.current?.();
                return;
              }
              if (showAdd) { setShowAdd(false); return; }
              if (showEdit) { setShowEdit(false); return; }
              if (showMissed) { setShowMissed(false); return; }
              setSnippetsDrawerOpen(false);
              setShowNotes(false);
            }}
          />
        )}

        {showCelebration && (
          <div className="pointer-events-none fixed inset-0 z-[60]">
            <CelebrationCanvas seed={confettiSeed} />
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="pointer-events-auto fixed top-4 right-4 z-[61]">
              <div className="px-3 sm:px-4 py-2 rounded-lg sm:rounded-full bg-white/90 dark:bg-slate-900/90 backdrop-blur shadow-lg text-[12px] sm:text-sm font-semibold text-green-700 dark:text-green-300 border border-green-100 dark:border-green-900/40 inline-flex items-center gap-2">
                <Check size={16} className="text-green-600" />
                <span>All tasks done for {celebrationDateKey ? format(parseISO(celebrationDateKey), 'EEE, MMM d') : ''}</span>
              </div>
            </motion.div>
          </div>
        )}

        <AddTaskDrawer open={showAdd} selectedDate={selectedDate} form={form} setForm={setForm} onSubmit={addTask} onClose={() => setShowAdd(false)} recurringEnabled={recurringEnabled} />
        <EditTaskDrawer open={showEdit} editForm={editForm} setEditForm={setEditForm} onSubmit={saveEdit} onClose={() => setShowEdit(false)} editTask={editTask} />
        <MissedTasksDrawer
          open={showMissed}
          count={currentView === 'week' || currentView === 'weeknew' ? missedTasksThisWeek.length : missedTasksThisMonth.length}
          tasks={currentView === 'week' || currentView === 'weeknew' ? missedTasksThisWeek : missedTasksThisMonth}
          onClose={() => setShowMissed(false)}
          onDragStartTask={onDragStartTask}
          onToggleDone={toggleDone}
          onOpenEditModal={openEditModal}
          onDeleteTask={deleteTask}
          onAddSubtask={addSubtask}
          onToggleSubtask={toggleSubtask}
          onDeleteSubtask={deleteSubtask}
          onToggleWallPin={(task) => toggleWallPin('task', task)}
          wallPinnedIds={wallPinnedIds}
          density={density}
          scope={currentView === 'week' || currentView === 'weeknew' ? 'week' : 'month'}
          recurringSeries={recurringSeries}
        />

        <SnippetsDrawer
          open={showNotes}
          onClose={() => {
            setShowNotes(false);
          }}
          repo={noteRepoRef.current}
          user={user}
          snippetId={keyFor(selectedDate)}
          type="note"
          dateLabel={format(selectedDate, 'PPP')}
          onGoToDay={() => {
            setActiveTab('tasks');
            setCurrentView('day');
          }}
          onNotesChanged={(dateKey, content) => {
            // Update notes cache when note is saved
            if (content && content.trim()) {
              setNotesCache(prev => new Map(prev).set(dateKey, { dateKey, content, updatedAt: new Date() }));
            } else {
              setNotesCache(prev => {
                const newMap = new Map(prev);
                newMap.delete(dateKey);
                return newMap;
              });
            }
          }}
        />

        <HelpPage 
          open={showHelp || (typeof window !== 'undefined' && window.location.hash === '#help')} 
          onClose={() => { 
            console.log('App: HelpPage onClose called');
            setShowHelp(false); 
            try { 
              if (window.location.hash === '#help') {
                history.replaceState(null, '', location.pathname + location.search);
              }
            } catch (e) {
              console.error('App: Error updating history:', e);
            }
          }}
          pomodoroEnabled={pomodoroEnabled}
        />

        <SearchModal
          isOpen={showSearch}
          onClose={() => setShowSearch(false)}
          searchResults={searchResults}
          onNavigateToItem={navigateToSearchResult}
          query={searchQuery}
          onQueryChange={setSearchQuery}
        />


        <SnippetsDrawer
          open={snippetsDrawerOpen}
          onClose={() => setSnippetsDrawerOpen(false)}
          repo={snippetRepoRef.current}
          user={user}
          snippetId={snippetsDrawerId}
          localSnippets={snippetsCache}
          onUpsertSnippet={upsertSnippetLocal}
          onDeleteSnippet={deleteSnippetLocal}
          onSnippetsChanged={() => {}}
          wallPinned={!!(snippetsDrawerId && wallPinnedIds.has(`note:${snippetsDrawerId}`))}
          onToggleWallPin={(note) => toggleWallPin('note', note)}
        />

        <JournalDrawer
          open={journalDrawerOpen}
          onClose={() => setJournalDrawerOpen(false)}
          onBindClose={bindJournalClose}
          repo={journalRepoRef.current}
          user={user}
          journals={journalsCache}
          journalId={journalDrawerId}
          initialDateKey={journalInitialDateKey}
          onSaveJournal={upsertJournalLocalAndCloud}
          onDeleteJournal={deleteJournalLocalAndCloud}
        />

        <ScopeDialog
          open={scopeDialogOpen}
          onClose={() => { setScopeDialogOpen(false); scopeActionRef.current = null; }}
          onOnlyThis={handleScopeOnlyThis}
          onEntireSeries={handleScopeEntireSeries}
          actionType={scopeActionRef.current?.type || 'delete'}
        />

        {/* Floating Pomodoro Widget */}
        {pomodoroEnabled && (
          <FloatingPomodoro
            isVisible={showFloatingPomodoro}
            onClose={closePomodoroTimer}
            currentTask={currentPomodoroTask}
            onTaskComplete={handlePomodoroTaskComplete}
            onRunningStateChange={handlePomodoroRunningStateChange}
            onDailyStatsChange={handlePomodoroDailyStatsChange}
            autoStart={pomodoroAutoStart}
            onAutoStartHandled={() => setPomodoroAutoStart(false)}
          />
        )}

        <TooltipProvider />
      </div>
      </div>
      
      {/* Task View Switcher — desktop only; phones stay on Day */}
      {activeTab === 'tasks' && (
        <div className={`hidden sm:flex fixed bottom-4 left-0 right-0 z-40 justify-center pointer-events-none transition-[left] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${sidebarCollapsed ? 'sm:left-[4.5rem]' : 'sm:left-56'}`}>
          <div className="max-w-7xl mx-auto w-full px-4 sm:px-6">
            <div className="flex justify-center py-2 sm:py-3">
              <div className="inline-flex items-center gap-1 bg-white dark:bg-slate-800 backdrop-blur-md sm:backdrop-blur-xl rounded-2xl border border-slate-200 dark:border-slate-700 shadow-lg dark:shadow-xl sm:shadow-[0_8px_30px_rgb(0,0,0,0.12)] dark:sm:shadow-[0_8px_30px_rgb(0,0,0,0.3)] px-2 py-1.5 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => setCurrentView('day')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-200 min-h-[44px] min-w-[52px] touch-manipulation ${
                    effectiveView === 'day'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 active:text-slate-900 dark:active:text-slate-200 active:bg-slate-100 dark:active:bg-slate-700/60'
                  }`}
                >
                  Day
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentView('week')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-200 min-h-[44px] min-w-[52px] touch-manipulation ${
                    effectiveView === 'week'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 active:text-slate-900 dark:active:text-slate-200 active:bg-slate-100 dark:active:bg-slate-700/60'
                  }`}
                >
                  Week
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentView('month')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-200 min-h-[44px] min-w-[52px] touch-manipulation ${
                    effectiveView === 'month'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 active:text-slate-900 dark:active:text-slate-200 active:bg-slate-100 dark:active:bg-slate-700/60'
                  }`}
                >
                  Month
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentView('year')}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-200 min-h-[44px] min-w-[52px] touch-manipulation ${
                    effectiveView === 'year'
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 active:text-slate-900 dark:active:text-slate-200 active:bg-slate-100 dark:active:bg-slate-700/60'
                  }`}
                >
                  Year
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* Mobile Bottom Navigation — floating island; hide while full-screen drawers are open so save footers stay reachable.
          Drawers live inside a z-10 stacking context, so the z-50 nav would otherwise cover them. */}
      {(snippetsDrawerOpen || showNotes || journalDrawerOpen || showAdd || showEdit || showMissed) ? null : (
      <nav
        className="fixed bottom-0 left-0 right-0 z-50 sm:hidden pointer-events-none safe-pb"
        aria-label="Primary"
      >
        <div className="px-3 pb-2 pt-1">
          <div className="pointer-events-auto mx-auto max-w-lg rounded-[1.35rem] border border-slate-200/80 dark:border-slate-700/80 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl shadow-[0_10px_40px_rgba(15,23,42,0.14)] dark:shadow-[0_10px_40px_rgba(0,0,0,0.45)] px-1.5 py-1.5">
            {(() => {
              const tabCount = MOBILE_TABS.length;
              const activeIndex = MOBILE_TABS.findIndex((tab) => tab.id === activeTab);
              const clipLeft = activeIndex < 0 ? 0 : (activeIndex / tabCount) * 100;
              const clipRight = activeIndex < 0 ? 100 : ((tabCount - activeIndex - 1) / tabCount) * 100;
              const islandEase = [0.4, 0, 0.2, 1];
              return (
                <div
                  className="relative grid"
                  style={{ gridTemplateColumns: `repeat(${tabCount}, minmax(0, 1fr))` }}
                >
                  {MOBILE_TABS.map(({ id, label, Icon }) => {
                    const pulsing = iconAnimation.tab === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-current={activeTab === id ? "page" : undefined}
                        onClick={() => {
                          setIconAnimation({ tab: id, key: Date.now() });
                          setActiveTab(id);
                        }}
                        className="relative z-10 flex flex-col items-center justify-center gap-0.5 min-w-0 h-12 rounded-2xl touch-manipulation text-slate-500 dark:text-slate-400"
                      >
                        <Icon
                          size={18}
                          strokeWidth={2}
                          className={pulsing ? "animate-[iconPulse_0.3s_ease-out]" : ""}
                        />
                        <span className="text-[9px] font-semibold leading-none max-w-full px-0.5">{label}</span>
                      </button>
                    );
                  })}
                  {activeIndex >= 0 && (
                    <motion.div
                      aria-hidden
                      className="pointer-events-none absolute inset-0 z-20 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                      initial={false}
                      animate={{ clipPath: `inset(0 ${clipRight}% 0 ${clipLeft}% round 1rem)` }}
                      transition={
                        reduceMotion
                          ? { duration: 0 }
                          : { duration: 0.55, ease: islandEase }
                      }
                    >
                      <div
                        className="grid h-full"
                        style={{ gridTemplateColumns: `repeat(${tabCount}, minmax(0, 1fr))` }}
                      >
                        {MOBILE_TABS.map(({ id, label, Icon }) => (
                          <div
                            key={id}
                            className="flex flex-col items-center justify-center gap-0.5 min-w-0 h-12"
                          >
                            <Icon
                              size={18}
                              strokeWidth={2}
                              className={iconAnimation.tab === id ? "animate-[iconPulse_0.3s_ease-out]" : ""}
                            />
                            <span className="text-[9px] font-semibold leading-none max-w-full px-0.5">{label}</span>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      </nav>
      )}
    </div>
    )
  );
}
