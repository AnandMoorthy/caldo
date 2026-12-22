import { mergeItemsById, itemUpdatedAtMs } from "./syncMerge.js";

export const WALL_ITEM_TYPES = ["note", "moment", "task", "journal"];
export const WALL_SYNC_KEY = "caldo_v2_wall_pins_synced";

const DAY_NOTE_ID = "day_note";

export function wallPinId(itemType, itemId) {
  return `${itemType}:${itemId}`;
}

export function isWallItemType(value) {
  return WALL_ITEM_TYPES.includes(value);
}

export function stripPreviewText(value) {
  return String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeWallPin(pin) {
  if (!pin || typeof pin !== "object") return null;
  const itemType = String(pin.itemType || "");
  const itemId = String(pin.itemId || "");
  if (!isWallItemType(itemType) || !itemId) return null;
  const order = Number(pin.order);
  return {
    id: String(pin.id || wallPinId(itemType, itemId)),
    itemType,
    itemId,
    dateKey: pin.dateKey ? String(pin.dateKey) : null,
    order: Number.isFinite(order) ? order : 0,
    previewTitle: String(pin.previewTitle || ""),
    previewText: String(pin.previewText || ""),
    createdAt: pin.createdAt || null,
    updatedAt: pin.updatedAt || pin.createdAt || null,
  };
}

export function normalizeWallPins(pins) {
  const byId = new Map();
  for (const raw of Array.isArray(pins) ? pins : []) {
    const pin = normalizeWallPin(raw);
    if (!pin) continue;
    const existing = byId.get(pin.id);
    if (!existing || itemUpdatedAtMs(pin) >= itemUpdatedAtMs(existing)) {
      byId.set(pin.id, pin);
    }
  }
  return sortWallPins(Array.from(byId.values()));
}

export function sortWallPins(pins) {
  return [...(Array.isArray(pins) ? pins : [])].sort((a, b) => {
    const orderDiff = (Number(a?.order) || 0) - (Number(b?.order) || 0);
    if (orderDiff !== 0) return orderDiff;
    return itemUpdatedAtMs(a) - itemUpdatedAtMs(b);
  });
}

export function nextWallOrder(pins) {
  let max = 0;
  for (const pin of Array.isArray(pins) ? pins : []) {
    max = Math.max(max, Number(pin?.order) || 0);
  }
  return max + 1;
}

export function findWallPin(pins, itemType, itemId) {
  const id = wallPinId(itemType, itemId);
  return (Array.isArray(pins) ? pins : []).find((pin) => pin?.id === id) || null;
}

export function findTaskInMap(tasksMap, itemId, dateKey = null) {
  if (!itemId || !tasksMap || typeof tasksMap !== "object") return null;
  const readDay = (key) => {
    const list = Array.isArray(tasksMap[key]) ? tasksMap[key] : [];
    const task = list.find((item) => item && item.id === itemId && item.id !== DAY_NOTE_ID);
    if (!task) return null;
    return { ...task, due: task.due || task.dateKey || key, dateKey: task.dateKey || key };
  };
  if (dateKey) {
    const direct = readDay(dateKey);
    if (direct) return direct;
  }
  for (const key of Object.keys(tasksMap)) {
    const found = readDay(key);
    if (found) return found;
  }
  return null;
}

export function listTasksForWall(tasksMap) {
  const tasks = [];
  for (const [dateKey, list] of Object.entries(tasksMap || {})) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || item.id === DAY_NOTE_ID || item.id === "__day_note__") continue;
      tasks.push({ ...item, due: item.due || item.dateKey || dateKey, dateKey: item.dateKey || dateKey });
    }
  }
  return tasks.sort((a, b) => String(b.dateKey || "").localeCompare(String(a.dateKey || "")));
}

function previewFromNote(note) {
  return {
    previewTitle: String(note?.title || "Untitled note"),
    previewText: stripPreviewText(note?.content),
    dateKey: null,
  };
}

function previewFromMoment(moment) {
  return {
    previewTitle: stripPreviewText(moment?.content) || "Moment",
    previewText: stripPreviewText(moment?.content),
    dateKey: null,
  };
}

function previewFromJournal(journal) {
  return {
    previewTitle: String(journal?.title || "Journal Entry"),
    previewText: stripPreviewText(journal?.content),
    dateKey: journal?.dateKey ? String(journal.dateKey) : String(journal?.id || ""),
  };
}

function previewFromTask(task) {
  return {
    previewTitle: String(task?.title || "Untitled"),
    previewText: stripPreviewText(task?.notes),
    dateKey: task?.dateKey || task?.due || null,
  };
}

export function buildWallPin(itemType, item, { order = 1, now = new Date().toISOString() } = {}) {
  if (!isWallItemType(itemType) || !item?.id) return null;
  const preview =
    itemType === "note"
      ? previewFromNote(item)
      : itemType === "moment"
        ? previewFromMoment(item)
        : itemType === "journal"
          ? previewFromJournal(item)
          : previewFromTask(item);
  return normalizeWallPin({
    id: wallPinId(itemType, item.id),
    itemType,
    itemId: String(item.id),
    dateKey: preview.dateKey,
    order,
    previewTitle: preview.previewTitle,
    previewText: preview.previewText,
    createdAt: now,
    updatedAt: now,
  });
}

function monthKeyFromDateKey(dateKey) {
  return String(dateKey || "").slice(0, 7);
}

export function resolveWallPin(pin, sources = {}) {
  const normalized = normalizeWallPin(pin);
  if (!normalized) return null;
  const notes = Array.isArray(sources.notes) ? sources.notes : [];
  const moments = Array.isArray(sources.moments) ? sources.moments : [];
  const journals = Array.isArray(sources.journals) ? sources.journals : [];

  if (normalized.itemType === "note") {
    const note = notes.find((item) => item?.id === normalized.itemId && !item.archived) || null;
    return {
      pin: normalized,
      item: note,
      missing: !note,
      title: note ? previewFromNote(note).previewTitle : normalized.previewTitle || "Note",
      preview: note ? previewFromNote(note).previewText : normalized.previewText,
      dateKey: null,
      done: false,
    };
  }

  if (normalized.itemType === "moment") {
    const moment = moments.find((item) => item?.id === normalized.itemId) || null;
    return {
      pin: normalized,
      item: moment,
      missing: !moment,
      title: (moment ? previewFromMoment(moment).previewText : normalized.previewText) || "Moment",
      preview: moment ? previewFromMoment(moment).previewText : normalized.previewText,
      dateKey: null,
      done: false,
      mood: moment?.mood || null,
    };
  }

  if (normalized.itemType === "journal") {
    const journal =
      journals.find((item) => item?.id === normalized.itemId || item?.dateKey === normalized.itemId) || null;
    return {
      pin: normalized,
      item: journal,
      missing: !journal,
      title: journal ? previewFromJournal(journal).previewTitle : normalized.previewTitle || "Journal Entry",
      preview: journal ? previewFromJournal(journal).previewText : normalized.previewText,
      dateKey: journal?.dateKey || normalized.dateKey,
      done: false,
    };
  }

  const task = findTaskInMap(sources.tasksMap, normalized.itemId, normalized.dateKey);
  const monthLoaded =
    !sources.requireLoadedTaskMonths ||
    (sources.loadedMonthKeys && sources.loadedMonthKeys.has(monthKeyFromDateKey(normalized.dateKey)));
  return {
    pin: normalized,
    item: task,
    missing: !task && !!monthLoaded && !!normalized.dateKey,
    title: task ? previewFromTask(task).previewTitle : normalized.previewTitle || "Task",
    preview: task ? previewFromTask(task).previewText : normalized.previewText,
    dateKey: task?.dateKey || task?.due || normalized.dateKey,
    done: !!task?.done,
    priority: task?.priority || null,
  };
}

export function pruneWallPins(pins, sources = {}) {
  const kept = [];
  const removed = [];
  for (const pin of normalizeWallPins(pins)) {
    const resolved = resolveWallPin(pin, sources);
    if (resolved?.missing) removed.push(pin);
    else kept.push(pin);
  }
  return { kept: sortWallPins(kept), removed };
}

export function reorderWallPin(pins, pinId, targetId) {
  const list = sortWallPins(normalizeWallPins(pins));
  const from = list.findIndex((pin) => pin.id === pinId);
  const target = list.findIndex((pin) => pin.id === targetId);
  if (from < 0 || target < 0 || from === target) return list;
  const next = list.slice();
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  const now = new Date().toISOString();
  return next.map((pin, index) => {
    const order = index + 1;
    if (pin.order === order) return pin;
    return { ...pin, order, updatedAt: now };
  });
}

export function moveWallPin(pins, pinId, direction) {
  const list = sortWallPins(normalizeWallPins(pins));
  const index = list.findIndex((pin) => pin.id === pinId);
  if (index < 0) return list;
  const target = direction < 0 ? index - 1 : index + 1;
  if (target < 0 || target >= list.length) return list;
  const next = list.slice();
  const current = next[index];
  next[index] = next[target];
  next[target] = current;
  const now = new Date().toISOString();
  const movedIds = new Set([next[index].id, next[target].id]);
  return next.map((pin, order) => ({
    ...pin,
    order: order + 1,
    updatedAt: movedIds.has(pin.id) ? now : pin.updatedAt,
  }));
}

/**
 * Reconcile local and cloud pins.
 * A local-only pin is kept when it was never confirmed on the cloud.
 * A local pin missing from the cloud is dropped when its id is in lastSyncedIds,
 * because another device removed it.
 */
export function reconcileWallPins(localPins, cloudPins, lastSyncedIds = []) {
  const local = normalizeWallPins(localPins);
  const cloud = normalizeWallPins(cloudPins);
  const synced = new Set(Array.isArray(lastSyncedIds) ? lastSyncedIds : []);
  const cloudById = new Map(cloud.map((pin) => [pin.id, pin]));
  const keptLocal = [];

  for (const pin of local) {
    if (cloudById.has(pin.id)) {
      keptLocal.push(pin);
      continue;
    }
    if (synced.has(pin.id)) continue;
    keptLocal.push(pin);
  }

  return sortWallPins(mergeItemsById(keptLocal, cloud));
}

export function wallPinsNeedingUpload(localPins, cloudPins) {
  const cloudById = new Map(normalizeWallPins(cloudPins).map((pin) => [pin.id, pin]));
  return normalizeWallPins(localPins).filter((pin) => {
    const cloud = cloudById.get(pin.id);
    if (!cloud) return true;
    return itemUpdatedAtMs(pin) > itemUpdatedAtMs(cloud);
  });
}
