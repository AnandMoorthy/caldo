import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { format, parseISO } from "date-fns";
import { Calendar, Loader2, Pencil, Save, Trash2, X } from "lucide-react";
import { keyFor } from "../utils/date";

const MOOD_OPTIONS = [
  { id: "happy", label: "Happy", emoji: "😊" },
  { id: "calm", label: "Calm", emoji: "😌" },
  { id: "grateful", label: "Grateful", emoji: "😍" },
  { id: "tired", label: "Tired", emoji: "😴" },
  { id: "anxious", label: "Anxious", emoji: "😰" },
  { id: "frustrated", label: "Frustrated", emoji: "😤" },
];

const ENERGY_LABELS = {
  1: "Very low",
  2: "Low",
  3: "Medium",
  4: "High",
  5: "Very high",
};

function formatJournalDate(dateKey) {
  try {
    return format(parseISO(dateKey), "EEE, MMM d, yyyy");
  } catch {
    return dateKey || "";
  }
}

function findLocalJournal(journals, journalId, dateKey) {
  const list = Array.isArray(journals) ? journals : [];
  if (journalId && journalId !== "__new__") {
    const byId = list.find((entry) => entry?.id === journalId);
    if (byId) return byId;
  }
  if (dateKey) {
    return list.find((entry) => entry?.dateKey === dateKey) || null;
  }
  return null;
}

export default function JournalDrawer({
  open,
  onClose,
  repo,
  user,
  journals = [],
  journalId = null,
  initialDateKey = null,
  onSaveJournal,
  onDeleteJournal,
  onBindClose,
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedId, setSelectedId] = useState(journalId);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [mood, setMood] = useState("");
  const [energyLevel, setEnergyLevel] = useState(3);
  const [dateKey, setDateKey] = useState(() => initialDateKey || keyFor(new Date()));
  const [hasChanges, setHasChanges] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false);
  const [emptySaveOpen, setEmptySaveOpen] = useState(false);
  const [editing, setEditing] = useState(() => !(journalId && journalId !== "__new__"));
  const choseEditRef = useRef(false);
  const closeImplRef = useRef(() => {});

  const journalsRef = useRef(journals);
  useEffect(() => {
    journalsRef.current = journals;
  }, [journals]);

  // Existing entries open as a preview. A blank day goes straight to the editor.
  const journalModeKey = `${open ? "1" : "0"}:${journalId || ""}:${initialDateKey || ""}`;
  const [appliedJournalKey, setAppliedJournalKey] = useState(journalModeKey);
  if (journalModeKey !== appliedJournalKey) {
    setAppliedJournalKey(journalModeKey);
    if (open) {
      choseEditRef.current = false;
      setEditing(!(journalId && journalId !== "__new__"));
      setLoading(true);
    }
  }

  useEffect(() => {
    if (!open) return;
    setSelectedId(journalId || "__new__");
    let mounted = true;

    async function loadJournal() {
      setLoading(true);
      try {
        if (!journalId || journalId === "__new__") {
          const existing = findLocalJournal(journalsRef.current, null, initialDateKey || keyFor(new Date()));
          if (existing) {
            if (!mounted) return;
            if (!choseEditRef.current) setEditing(false);
            setSelectedId(existing.id || existing.dateKey);
            setTitle(existing.title || "Journal Entry");
            setContent(String(existing.content || ""));
            setMood(existing.mood || "");
            setEnergyLevel(Number(existing.energyLevel) || 3);
            setDateKey(existing.dateKey || initialDateKey || keyFor(new Date()));
            setHasChanges(false);
            return;
          }
          if (!mounted) return;
          setTitle("Journal Entry");
          setContent("");
          setMood("");
          setEnergyLevel(3);
          setDateKey(initialDateKey || keyFor(new Date()));
          setHasChanges(false);
          return;
        }

        let record = findLocalJournal(journalsRef.current, journalId, null);
        if (!record && repo && user) {
          record = await repo.getJournal(journalId);
        }
        if (!mounted) return;
        setTitle(record?.title || "Journal Entry");
        setContent(String(record?.content || ""));
        setMood(record?.mood || "");
        setEnergyLevel(Number(record?.energyLevel) || 3);
        setDateKey(record?.dateKey || initialDateKey || keyFor(new Date()));
        setHasChanges(false);
      } catch (error) {
        console.error("Failed to load journal", error);
      } finally {
        if (mounted) setLoading(false);
      }
    }

    loadJournal();
    return () => {
      mounted = false;
    };
  }, [open, repo, user, journalId, initialDateKey]);

  function markChanged(setter) {
    return (value) => {
      setHasChanges(true);
      setter(value);
    };
  }

  async function handleSave() {
    if (!String(content || "").trim()) {
      setEmptySaveOpen(true);
      return;
    }

    const normalizedDate = String(dateKey || keyFor(new Date()));
    const sourceId = selectedId && selectedId !== "__new__" ? selectedId : null;
    const now = new Date().toISOString();
    const payload = {
      id: normalizedDate,
      title: (title || "Journal Entry").trim(),
      content: String(content || "").trim(),
      mood: mood || null,
      energyLevel: Number(energyLevel) || 3,
      dateKey: normalizedDate,
      pinned: false,
      updatedAt: now,
      createdAt: findLocalJournal(journalsRef.current, sourceId, normalizedDate)?.createdAt || now,
    };

    setSaving(true);
    try {
      if (onSaveJournal) {
        await onSaveJournal(payload, sourceId);
      } else if (repo && user) {
        await repo.upsertJournalByDate(normalizedDate, payload, sourceId);
      } else {
        throw new Error("No journal save handler");
      }
      setSelectedId(payload.id);
      setHasChanges(false);
      onClose && onClose();
    } catch (error) {
      console.error("Failed to save journal", error);
      alert("Failed to save journal. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  function requestDelete() {
    if (!selectedId || selectedId === "__new__" || deleting || saving) return;
    setDeleteConfirmOpen(true);
  }

  async function confirmDelete() {
    if (!selectedId || selectedId === "__new__") return;
    setDeleting(true);
    try {
      if (onDeleteJournal) {
        await onDeleteJournal(selectedId);
      } else if (repo && user) {
        await repo.deleteJournal(selectedId);
      }
      setHasChanges(false);
      setDeleteConfirmOpen(false);
      onClose && onClose();
    } catch (error) {
      console.error("Failed to delete journal", error);
      alert("Failed to delete journal. Please try again.");
    } finally {
      setDeleting(false);
    }
  }

  function requestClose() {
    if (deleteConfirmOpen || discardConfirmOpen || emptySaveOpen) return;
    if (hasChanges) {
      setDiscardConfirmOpen(true);
      return;
    }
    onClose && onClose();
  }

  function confirmDiscard() {
    setDiscardConfirmOpen(false);
    setHasChanges(false);
    onClose && onClose();
  }

  closeImplRef.current = requestClose;

  useEffect(() => {
    onBindClose?.(() => closeImplRef.current());
    return () => onBindClose?.(null);
  }, [onBindClose]);

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.aside
            key="journal-drawer"
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 280, damping: 28 }}
            className="fixed right-0 top-0 h-dvh z-[70] w-full max-w-4xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-xl flex flex-col"
            aria-label="Journal editor"
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Journal</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {editing
                    ? (selectedId && selectedId !== "__new__" ? "Edit entry" : "New entry")
                    : "Journal entry"}
                </div>
              </div>
              <button
                type="button"
                onClick={requestClose}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 touch-manipulation"
                aria-label="Close journal editor"
              >
                <X size={18} />
              </button>
            </div>

            {loading ? (
              <div className="flex-1 flex items-center justify-center text-slate-500 dark:text-slate-400 gap-2">
                <Loader2 size={18} className="animate-spin" />
                Loading journal...
              </div>
            ) : !editing ? (
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Date</div>
                  <div className="mt-1 inline-flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-200">
                    <Calendar size={14} className="text-slate-400" />
                    {formatJournalDate(dateKey)}
                  </div>
                </div>
                <div>
                  <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100 break-words">
                    {title || "Journal Entry"}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {mood ? (
                    <span className="px-2 py-1 rounded-full bg-purple-100 dark:bg-purple-900/40 text-purple-700 dark:text-purple-300">
                      {MOOD_OPTIONS.find((option) => option.id === mood)?.emoji}{" "}
                      {MOOD_OPTIONS.find((option) => option.id === mood)?.label || mood}
                    </span>
                  ) : (
                    <span className="px-2 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                      No mood
                    </span>
                  )}
                  <span className="px-2 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300">
                    {ENERGY_LABELS[Math.max(1, Math.min(5, Number(energyLevel) || 3))]} energy
                  </span>
                </div>
                <div>
                  <div className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Notes</div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                    {String(content || "").trim() || "No notes yet"}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Date</label>
                    <div className="mt-1 relative">
                      <Calendar size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="date"
                        value={dateKey}
                        onChange={(e) => markChanged(setDateKey)(e.target.value)}
                        className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Title</label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => markChanged(setTitle)(e.target.value)}
                      placeholder="Journal Entry"
                      className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">How do you feel?</label>
                  <div className="mt-2 grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {MOOD_OPTIONS.map((option) => (
                      <button
                        key={option.id}
                        type="button"
                        onClick={() => markChanged(setMood)(option.id)}
                        className={`rounded-xl border px-2 py-2 text-sm transition-colors ${
                          mood === option.id
                            ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30"
                            : "border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                        }`}
                      >
                        <span className="mr-1">{option.emoji}</span>
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Energy level ({energyLevel}/5)
                  </label>
                  <div className="mt-2 flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => markChanged(setEnergyLevel)(value)}
                        className={`h-9 w-9 rounded-full border text-sm font-semibold ${
                          value <= energyLevel
                            ? "border-emerald-500 bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200"
                            : "border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                        }`}
                      >
                        {value}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">Notes</label>
                  <textarea
                    value={content}
                    onChange={(e) => markChanged(setContent)(e.target.value)}
                    placeholder="Write your journal notes..."
                    rows={12}
                    className="mt-1 w-full px-3 py-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 resize-y leading-relaxed"
                  />
                </div>
              </div>
            )}

            <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 drawer-safe-footer bg-white dark:bg-slate-900">
              <div>
                {selectedId && selectedId !== "__new__" ? (
                  <button
                    type="button"
                    onClick={requestDelete}
                    disabled={deleting || saving}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900/50 dark:text-red-300 dark:hover:bg-red-900/20"
                  >
                    {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                    Delete
                  </button>
                ) : null}
              </div>
              {editing ? (
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || loading}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-60"
                >
                  {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
                  Save journal
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    choseEditRef.current = true;
                    setEditing(true);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-500"
                >
                  <Pencil size={16} />
                  Edit
                </button>
              )}
            </div>
          </motion.aside>

          {emptySaveOpen && (
            <div className="fixed inset-0 z-[80] flex items-center justify-center">
              <div className="absolute inset-0 bg-black/40" onClick={() => setEmptySaveOpen(false)} />
              <div className="relative w-full max-w-md mx-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4">
                <div className="text-lg font-semibold mb-2 text-slate-900 dark:text-slate-100">Add notes first</div>
                <div className="text-sm text-slate-600 dark:text-slate-300 mb-4">
                  Please write some notes before saving your journal.
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setEmptySaveOpen(false)}
                    className="px-3 py-2 rounded bg-indigo-600 text-white hover:bg-indigo-500"
                  >
                    OK
                  </button>
                </div>
              </div>
            </div>
          )}

          {deleteConfirmOpen && (
            <div className="fixed inset-0 z-[80] flex items-center justify-center">
              <div className="absolute inset-0 bg-black/40" onClick={() => !deleting && setDeleteConfirmOpen(false)} />
              <div className="relative w-full max-w-md mx-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4">
                <div className="text-lg font-semibold mb-2 text-slate-900 dark:text-slate-100">Delete journal?</div>
                <div className="text-sm text-slate-600 dark:text-slate-300 mb-4">
                  Delete this journal entry? This cannot be undone.
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteConfirmOpen(false)}
                    disabled={deleting}
                    className="px-3 py-2 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 disabled:opacity-60"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmDelete}
                    disabled={deleting}
                    className="inline-flex items-center gap-2 px-3 py-2 rounded bg-red-600 text-white hover:bg-red-500 disabled:opacity-60"
                  >
                    {deleting ? <Loader2 size={14} className="animate-spin" /> : null}
                    Delete
                  </button>
                </div>
              </div>
            </div>
          )}

          {discardConfirmOpen && (
            <div className="fixed inset-0 z-[80] flex items-center justify-center">
              <div className="absolute inset-0 bg-black/40" onClick={() => setDiscardConfirmOpen(false)} />
              <div className="relative w-full max-w-md mx-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-4">
                <div className="text-lg font-semibold mb-2 text-slate-900 dark:text-slate-100">Discard changes?</div>
                <div className="text-sm text-slate-600 dark:text-slate-300 mb-4">
                  You have unsaved changes in this journal. Closing now will discard them.
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setDiscardConfirmOpen(false)}
                    className="px-3 py-2 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Keep editing
                  </button>
                  <button
                    type="button"
                    onClick={confirmDiscard}
                    className="px-3 py-2 rounded bg-indigo-600 text-white hover:bg-indigo-500"
                  >
                    Discard changes
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </AnimatePresence>
  );
}
