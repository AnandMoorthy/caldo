/**
 * Cloud/local merge helpers.
 *
 * Union-by-id merges cannot represent deletions: a task deleted on device A
 * (and removed from Firestore) would still exist in device B's localStorage,
 * survive every refresh, and eventually get written back to the cloud.
 *
 * For months we successfully fetched, cloud is authoritative for membership.
 * Single-day refreshes must use `authoritativeDateKeys` — never mark the whole
 * month authoritative from one day's payload, or sibling days get wiped.
 *
 * Local-only rows are kept only when:
 * - they are materialized recurring instances (not always stored in Firestore), or
 * - their id is in `pendingLocalIds` (create/update that has not reached the cloud yet).
 */

const DAY_NOTE_ID = "day_note";

function monthKeyFromDateKey(dateKey) {
  return String(dateKey || "").slice(0, 7);
}

function isKeepLocalOnlyTask(task, pendingLocalIds) {
  if (!task || !task.id) return false;
  if (task.id === DAY_NOTE_ID) return false;
  if (task.isRecurringInstance) return true;
  if (pendingLocalIds && pendingLocalIds.has(task.id)) return true;
  return false;
}

function toSet(value) {
  if (!value) return null;
  return value instanceof Set ? value : new Set(value);
}

/** Compare UI/sync-relevant fields so unchanged cloud rows keep local object identity. */
export function tasksContentEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  if (a.id !== b.id) return false;

  const keys = [
    "title",
    "done",
    "priority",
    "notes",
    "due",
    "dateKey",
    "dayNote",
    "isRecurringInstance",
    "seriesId",
    "order",
    "pinned",
    "categoryId",
  ];
  for (const key of keys) {
    if ((a[key] ?? null) !== (b[key] ?? null)) return false;
  }

  const aSubs = Array.isArray(a.subtasks) ? a.subtasks : [];
  const bSubs = Array.isArray(b.subtasks) ? b.subtasks : [];
  if (aSubs.length !== bSubs.length) return false;
  for (let i = 0; i < aSubs.length; i += 1) {
    const as = aSubs[i] || {};
    const bs = bSubs[i] || {};
    if ((as.id ?? null) !== (bs.id ?? null)) return false;
    if ((as.title ?? null) !== (bs.title ?? null)) return false;
    if (!!as.done !== !!bs.done) return false;
  }
  return true;
}

export function taskListsEqual(a, b) {
  if (a === b) return true;
  const left = Array.isArray(a) ? a : [];
  const right = Array.isArray(b) ? b : [];
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] === right[i]) continue;
    if (!tasksContentEqual(left[i], right[i])) return false;
  }
  return true;
}

/**
 * Merge one day's task lists. When `cloudAuthoritative` is true, drop local-only
 * tasks that are neither recurring instances nor pending uploads.
 * Unchanged rows reuse the local object so React keys stay stable.
 */
export function mergeDayTasksFromCloud(localList, cloudList, { cloudAuthoritative = false, pendingLocalIds = null } = {}) {
  const local = Array.isArray(localList) ? localList : [];
  const cloud = Array.isArray(cloudList) ? cloudList : [];

  if (!cloudAuthoritative) {
    const byId = new Map();
    for (const t of local) {
      if (t?.id != null) byId.set(t.id, t);
    }
    for (const t of cloud) {
      if (t?.id == null) continue;
      const existing = byId.get(t.id);
      if (!existing) {
        byId.set(t.id, t);
      } else if (tasksContentEqual(existing, { ...existing, ...t })) {
        byId.set(t.id, existing);
      } else {
        byId.set(t.id, { ...existing, ...t });
      }
    }
    return Array.from(byId.values());
  }

  const localById = new Map();
  for (const t of local) {
    if (t?.id != null) localById.set(t.id, t);
  }

  const merged = [];
  const seen = new Set();

  for (const t of cloud) {
    if (t?.id == null) continue;
    const existing = localById.get(t.id);
    if (!existing) {
      merged.push(t);
    } else if (tasksContentEqual(existing, { ...existing, ...t })) {
      merged.push(existing);
    } else {
      merged.push({ ...existing, ...t });
    }
    seen.add(t.id);
  }

  for (const t of local) {
    if (t?.id == null || seen.has(t.id)) continue;
    if (isKeepLocalOnlyTask(t, pendingLocalIds)) {
      merged.push(t);
      seen.add(t.id);
    }
  }

  return merged;
}

/**
 * Merge task maps after a cloud fetch.
 *
 * @param {Record<string, any[]>} localMap
 * @param {Record<string, any[]>} cloudMap - days returned by the fetch (may omit empty days)
 * @param {{
 *   authoritativeMonthKeys?: Iterable<string>|Set<string>|null,
 *   authoritativeDateKeys?: Iterable<string>|Set<string>|null,
 *   pendingLocalIds?: Set<string>|null
 * }} [options]
 */
export function mergeTasksMaps(localMap, cloudMap, {
  authoritativeMonthKeys = null,
  authoritativeDateKeys = null,
  pendingLocalIds = null,
} = {}) {
  const authMonths = toSet(authoritativeMonthKeys);
  const authDates = toSet(authoritativeDateKeys);

  const local = localMap || {};
  const cloud = cloudMap || {};
  const result = { ...local };

  const touchedDates = new Set(Object.keys(cloud));
  if (authMonths && authMonths.size) {
    for (const dateKey of Object.keys(result)) {
      if (authMonths.has(monthKeyFromDateKey(dateKey))) touchedDates.add(dateKey);
    }
  }
  if (authDates && authDates.size) {
    for (const dateKey of authDates) touchedDates.add(dateKey);
  }

  let changed = false;
  for (const dateKey of touchedDates) {
    const cloudAuthoritative = !!(
      (authDates && authDates.has(dateKey)) ||
      (authMonths && authMonths.has(monthKeyFromDateKey(dateKey)))
    );
    const prevList = result[dateKey] || [];
    const mergedList = mergeDayTasksFromCloud(prevList, cloud[dateKey] || [], {
      cloudAuthoritative,
      pendingLocalIds,
    });

    if (taskListsEqual(prevList, mergedList)) {
      // Keep prior list identity (and prior map entry) when content is unchanged.
      if (prevList.length) result[dateKey] = prevList;
      else delete result[dateKey];
      continue;
    }

    changed = true;
    if (mergedList.length) result[dateKey] = mergedList;
    else delete result[dateKey];
  }

  return changed ? result : local;
}

/**
 * Merge habits. When `cloudAuthoritative` is true (signed-in cloud fetch),
 * cloud membership wins so deletes propagate; history maps are still unioned
 * for habits that exist on both sides.
 */
/** Milliseconds from Firestore Timestamp, Date, ISO string, or {seconds}. */
export function itemUpdatedAtMs(item) {
  const value = item?.updatedAt ?? item?.createdAt ?? null;
  if (value == null || value === "") return 0;
  try {
    if (typeof value?.toDate === "function") {
      const d = value.toDate();
      return Number.isFinite(d?.getTime?.()) ? d.getTime() : 0;
    }
    if (typeof value?.seconds === "number") return value.seconds * 1000;
    if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : 0;
    const t = new Date(value).getTime();
    return Number.isFinite(t) ? t : 0;
  } catch {
    return 0;
  }
}

/**
 * Union-merge list collections (notes/journals/moments) by id.
 * Newer updatedAt wins field-level; both sides keep unique ids.
 */
export function mergeItemsById(localItems, cloudItems, { preferNewer = true } = {}) {
  const byId = new Map();
  for (const item of Array.isArray(localItems) ? localItems : []) {
    if (!item?.id) continue;
    byId.set(item.id, item);
  }
  for (const item of Array.isArray(cloudItems) ? cloudItems : []) {
    if (!item?.id) continue;
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    if (!preferNewer) {
      byId.set(item.id, { ...existing, ...item });
      continue;
    }
    const cloudNewer = itemUpdatedAtMs(item) >= itemUpdatedAtMs(existing);
    byId.set(item.id, cloudNewer ? { ...existing, ...item } : { ...item, ...existing });
  }
  return Array.from(byId.values());
}

/** Local rows that are missing from cloud or newer than the cloud copy. */
export function localItemsNeedingUpload(localItems, cloudItems) {
  const cloudById = new Map();
  for (const item of Array.isArray(cloudItems) ? cloudItems : []) {
    if (item?.id) cloudById.set(item.id, item);
  }
  return (Array.isArray(localItems) ? localItems : []).filter((item) => {
    if (!item?.id) return false;
    const cloud = cloudById.get(item.id);
    if (!cloud) return true;
    return itemUpdatedAtMs(item) > itemUpdatedAtMs(cloud);
  });
}

export function mergeHabbits(localItems, cloudItems, { cloudAuthoritative = false } = {}) {
  const localList = Array.isArray(localItems) ? localItems : [];
  const cloudList = Array.isArray(cloudItems) ? cloudItems : [];

  if (cloudAuthoritative) {
    const localById = new Map();
    for (const item of localList) {
      if (!item?.id) continue;
      localById.set(item.id, item);
    }
    return cloudList
      .filter((item) => item?.id)
      .map((item) => {
        const existing = localById.get(item.id);
        if (!existing) return item;
        return {
          ...existing,
          ...item,
          history: {
            ...(existing?.history && typeof existing.history === "object" ? existing.history : {}),
            ...(item?.history && typeof item.history === "object" ? item.history : {}),
          },
        };
      });
  }

  const byId = new Map();
  for (const item of localList) {
    if (!item?.id) continue;
    byId.set(item.id, item);
  }
  for (const item of cloudList) {
    if (!item?.id) continue;
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }
    byId.set(item.id, {
      ...existing,
      ...item,
      history: {
        ...(existing?.history && typeof existing.history === "object" ? existing.history : {}),
        ...(item?.history && typeof item.history === "object" ? item.history : {}),
      },
    });
  }
  return Array.from(byId.values());
}
