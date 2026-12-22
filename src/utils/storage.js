export const STORAGE_KEY = "caldo_v2_tasks";
export const STREAK_KEY = "caldo_v2_streak";
export const THEME_KEY = "caldo_v2_theme"; // 'light' | 'dark'
export const PALETTE_KEY = "caldo_v2_palette"; // palette id, defaults to 'ocean'
export const DENSITY_KEY = "caldo_v2_density"; // 'normal' | 'compact' | 'minified'
export const RECURRENCE_KEY = "caldo_v2_recurring_series";
export const NOTES_MODE_KEY = "caldo_v2_notes_mode"; // 'edit' | 'preview'
export const NOTES_LAYOUT_KEY = "caldo_v2_notes_layout"; // 'grid' | 'list'
export const SNIPPETS_CACHE_KEY = "caldo_v2_snippets_cache";
export const NOTES_FEED_CACHE_KEY = "caldo_v2_notes_feed_cache"; // merged notes+snippets feed
export const HABBITS_KEY = "caldo_v2_habbits";
export const JOURNALS_KEY = "caldo_v2_journals";
export const MOMENTS_KEY = "caldo_v2_moments";
export const MOMENT_CATEGORIES_KEY = "caldo_v2_moment_categories";
export const WALL_PINS_KEY = "caldo_v2_wall_pins";
export const WALL_PINS_SYNCED_KEY = "caldo_v2_wall_pins_synced";

/** Normalize Firestore Timestamp / Date / ISO into an ISO string for localStorage. */
export function toStorageTimestamp(value) {
  if (value == null || value === "") return null;
  try {
    if (typeof value?.toDate === "function") {
      const d = value.toDate();
      return Number.isFinite(d?.getTime?.()) ? d.toISOString() : null;
    }
    if (typeof value?.seconds === "number") {
      return new Date(value.seconds * 1000).toISOString();
    }
    if (value instanceof Date) {
      return Number.isFinite(value.getTime()) ? value.toISOString() : null;
    }
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toISOString() : null;
  } catch {
    return null;
  }
}

function serializeCollectionItem(item) {
  if (!item || typeof item !== "object") return item;
  const createdAt = toStorageTimestamp(item.createdAt) || item.createdAt || null;
  const updatedAt = toStorageTimestamp(item.updatedAt) || toStorageTimestamp(item.createdAt) || new Date().toISOString();
  return { ...item, createdAt, updatedAt };
}

function loadJsonArray(key) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveJsonArray(key, items) {
  try {
    const safe = (Array.isArray(items) ? items : []).map(serializeCollectionItem);
    localStorage.setItem(key, JSON.stringify(safe));
  } catch {}
}

export function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function saveTasks(tasksMap) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(tasksMap));
}

export function loadStreak() {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (!raw) return { current: 0, longest: 0, lastEarnedDateKey: null };
    const parsed = JSON.parse(raw);
    return {
      current: Number(parsed.current) || 0,
      longest: Number(parsed.longest) || 0,
      lastEarnedDateKey: parsed.lastEarnedDateKey || null,
    };
  } catch {
    return { current: 0, longest: 0, lastEarnedDateKey: null };
  }
}

export function saveStreak(streak) {
  const safe = {
    current: Number(streak?.current) || 0,
    longest: Number(streak?.longest) || 0,
    lastEarnedDateKey: streak?.lastEarnedDateKey || null,
  };
  localStorage.setItem(STREAK_KEY, JSON.stringify(safe));
}

export function saveViewPreference(view) {
  try { localStorage.setItem('caldo_v2_view', String(view || 'month')); } catch {}
}

export function loadViewPreference() {
  try { return localStorage.getItem('caldo_v2_view') || 'month'; } catch { return 'month'; }
}

export function loadSidebarCollapsed() {
  try { return localStorage.getItem('caldo_v2_sidebar_collapsed') === '1'; } catch { return false; }
}

export function saveSidebarCollapsed(collapsed) {
  try { localStorage.setItem('caldo_v2_sidebar_collapsed', collapsed ? '1' : '0'); } catch {}
}

export function loadThemePreference() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {}
  // Default to light for first-time visitors (ignore OS dark preference).
  return 'light';
}

export function saveThemePreference(theme) {
  try {
    if (theme === 'light' || theme === 'dark') localStorage.setItem(THEME_KEY, theme);
  } catch {}
}

export function loadPalettePreference() {
  try {
    return localStorage.getItem(PALETTE_KEY) || "ocean";
  } catch {
    return "ocean";
  }
}

export function savePalettePreference(palette) {
  try {
    if (typeof palette === "string" && palette) localStorage.setItem(PALETTE_KEY, palette);
  } catch {}
}

export function loadDensityPreference() {
  try {
    const stored = localStorage.getItem(DENSITY_KEY);
    if (stored === 'normal' || stored === 'compact' || stored === 'minified') return stored;
  } catch {}
  return 'normal';
}

export function saveDensityPreference(density) {
  try {
    if (density === 'normal' || density === 'compact' || density === 'minified') {
      localStorage.setItem(DENSITY_KEY, density);
    }
  } catch {}
}


export function loadRecurringSeries() {
  try {
    const raw = localStorage.getItem(RECURRENCE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecurringSeries(seriesList) {
  try {
    const safe = Array.isArray(seriesList) ? seriesList : [];
    localStorage.setItem(RECURRENCE_KEY, JSON.stringify(safe));
  } catch {}
}


export function loadNotesModePreference() {
  try {
    const stored = localStorage.getItem(NOTES_MODE_KEY);
    if (stored === 'edit' || stored === 'preview') return stored;
  } catch {}
  return 'edit';
}

export function saveNotesModePreference(mode) {
  try {
    if (mode === 'edit' || mode === 'preview') localStorage.setItem(NOTES_MODE_KEY, mode);
  } catch {}
}

export function loadNotesLayoutPreference() {
  try {
    const stored = localStorage.getItem(NOTES_LAYOUT_KEY);
    if (stored === 'grid' || stored === 'list') return stored;
  } catch {}
  return 'grid';
}

export function saveNotesLayoutPreference(layout) {
  try {
    if (layout === 'grid' || layout === 'list') localStorage.setItem(NOTES_LAYOUT_KEY, layout);
  } catch {}
}


export function loadSnippetsCache() {
  return loadJsonArray(SNIPPETS_CACHE_KEY);
}

export function saveSnippetsCache(items) {
  saveJsonArray(SNIPPETS_CACHE_KEY, items);
}

export function loadJournals() {
  return loadJsonArray(JOURNALS_KEY);
}

export function saveJournals(items) {
  saveJsonArray(JOURNALS_KEY, items);
}

export function loadMoments() {
  return loadJsonArray(MOMENTS_KEY);
}

export function saveMoments(items) {
  saveJsonArray(MOMENTS_KEY, items);
}

export function loadMomentCategories() {
  return loadJsonArray(MOMENT_CATEGORIES_KEY);
}

export function saveMomentCategories(items) {
  try {
    const safe = Array.isArray(items) ? items : [];
    localStorage.setItem(MOMENT_CATEGORIES_KEY, JSON.stringify(safe));
  } catch {}
}

export function loadNotesFeedCache() {
  try {
    const raw = localStorage.getItem(NOTES_FEED_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveNotesFeedCache(items) {
  try {
    const safe = Array.isArray(items) ? items : [];
    localStorage.setItem(NOTES_FEED_CACHE_KEY, JSON.stringify(safe));
  } catch {}
}

export function loadHabbits() {
  try {
    const raw = localStorage.getItem(HABBITS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveHabbits(items) {
  try {
    const safe = Array.isArray(items) ? items : [];
    localStorage.setItem(HABBITS_KEY, JSON.stringify(safe));
  } catch {}
}

export function loadWallPins() {
  return loadJsonArray(WALL_PINS_KEY);
}

export function saveWallPins(items) {
  saveJsonArray(WALL_PINS_KEY, items);
}

export function loadWallPinSyncedIds() {
  return loadJsonArray(WALL_PINS_SYNCED_KEY).map((id) => String(id));
}

export function saveWallPinSyncedIds(ids) {
  try {
    const safe = Array.isArray(ids) ? ids.map((id) => String(id)) : [];
    localStorage.setItem(WALL_PINS_SYNCED_KEY, JSON.stringify(safe));
  } catch {}
}

