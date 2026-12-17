import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Trash2, Copy, Pin, PinOff, Loader2, Share2, ExternalLink, Pencil } from "lucide-react";
import RichTextEditor from "./RichTextEditor";
import { generateId } from "../utils/uid";
import { itemUpdatedAtMs } from "../utils/syncMerge";

function findLocalSnippet(list, id) {
  if (!id || id === "__new__") return null;
  return (Array.isArray(list) ? list : []).find((item) => item?.id === id) || null;
}

export default function SnippetsDrawer({
  open,
  onClose,
  repo,
  user,
  snippetId = null,
  localSnippets = [],
  onUpsertSnippet,
  onDeleteSnippet,
  onSnippetsChanged,
  type = 'snippet',
  dateLabel = '',
  onGoToDay,
  onNotesChanged,
}) {
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [selectedId, setSelectedId] = useState(snippetId);
  const [pinned, setPinned] = useState(false);
  const [originalTitle, setOriginalTitle] = useState(""); // Track original title to detect changes
  const [originalContent, setOriginalContent] = useState(""); // Track original content to detect changes
  const [hasUserModified, setHasUserModified] = useState(false); // Track if user has actually modified content
  const [isInitialized, setIsInitialized] = useState(false); // Track if component has fully initialized
  const [autoSavedId, setAutoSavedId] = useState(null); // Track if auto-save already created a snippet
  const [userHasInteracted, setUserHasInteracted] = useState(false); // Track if user has actually interacted with the editor
  const [isPublic, setIsPublic] = useState(false);
  const [allowWrite, setAllowWrite] = useState(false);
  const [publicSlug, setPublicSlug] = useState(null);
  const [editToken, setEditToken] = useState(null);
  const [shareSaving, setShareSaving] = useState(false);
  const [copiedView, setCopiedView] = useState(false);
  const [copiedEdit, setCopiedEdit] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const [editing, setEditing] = useState(
    () => !(type === 'snippet' && snippetId && snippetId !== '__new__')
  );
  const shareBtnRef = useRef(null);
  const sharePanelRef = useRef(null);
  const viewedRevisionRef = useRef(0);

  useEffect(() => {
    function onDocClick(e) {
      if (!showShare) return;
      const panel = sharePanelRef.current;
      const btn = shareBtnRef.current;
      if (panel && panel.contains(e.target)) return;
      if (btn && btn.contains(e.target)) return;
      setShowShare(false);
    }
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [showShare]);

  // Debug content changes
  useEffect(() => {
    console.log('SnippetsDrawer: Content state changed to:', content);
    console.log('SnippetsDrawer: Current props:', { open, snippetId, type, selectedId });
  }, [content, open, snippetId, type, selectedId]);

  const localSnippetsRef = useRef(localSnippets);
  useEffect(() => {
    localSnippetsRef.current = localSnippets;
  }, [localSnippets]);

  // Existing notes open as a preview. New notes go straight to the editor.
  const noteModeKey = `${open ? '1' : '0'}:${type}:${snippetId || ''}`;
  const [appliedNoteModeKey, setAppliedNoteModeKey] = useState(noteModeKey);
  if (noteModeKey !== appliedNoteModeKey) {
    setAppliedNoteModeKey(noteModeKey);
    if (open) {
      const existingNote = type === 'snippet' && snippetId && snippetId !== '__new__';
      setEditing(!existingNote);
      setShowShare(false);
    }
  }

  // Consolidated effect to handle both selectedId changes and content loading
  useEffect(() => {
    if (!open) return;

    // Set selectedId immediately
    setSelectedId(snippetId);

    // Reset auto-saved ID when opening a new snippet
    if (snippetId === '__new__' || !snippetId) {
      setAutoSavedId(null);
    }

    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        if (!snippetId || snippetId === '__new__') {
          if (!mounted) return;
          const defaultTitle = type === 'note' ? 'Day Note' : 'Untitled note';
          setTitle(defaultTitle);
          setContent('');
          setPinned(false);
          setIsPublic(false);
          setAllowWrite(false);
          setPublicSlug(null);
          setEditToken(null);
          setOriginalTitle(defaultTitle);
          setOriginalContent('');
          setHasUserModified(false);
          setIsInitialized(false);
          setUserHasInteracted(false);
          setTimeout(() => {
            if (mounted) setIsInitialized(true);
          }, 100);
        } else if (type === 'note') {
          let note = null;
          if (repo && user) {
            try { note = await repo.getDayNote(snippetId); } catch {}
          }
          if (!mounted) return;
          setTitle('Day Note');
          setContent(note?.content || '');
          setPinned(false);
          setOriginalTitle('Day Note');
          setOriginalContent(note?.content || '');
          setHasUserModified(false);
          setIsInitialized(false);
          setUserHasInteracted(false);
          setTimeout(() => {
            if (mounted) setIsInitialized(true);
          }, 100);
        } else {
          let sn = findLocalSnippet(localSnippetsRef.current, snippetId);
          if (repo && typeof repo.resolveSnippet === 'function') {
            try { sn = await repo.resolveSnippet(sn || { id: snippetId }); } catch {}
          } else if (!sn && repo && user) {
            try { sn = await repo.getSnippet(snippetId); } catch {}
          }
          if (!mounted) return;
          viewedRevisionRef.current = itemUpdatedAtMs(sn);
          setTitle(sn?.title || '');
          setContent(sn?.content || '');
          setPinned(!!sn?.pinned);
          setIsPublic(!!sn?.isPublic);
          setAllowWrite(!!sn?.allowWrite);
          setPublicSlug(sn?.publicSlug || null);
          setEditToken(sn?.editToken || null);
          setOriginalTitle(sn?.title || '');
          setOriginalContent(sn?.content || '');
          if (sn?.id && (sn.title != null || sn.content != null || sn.createdAt)) {
            try { onUpsertSnippet && onUpsertSnippet({ ...sn, id: sn.id }); } catch {}
          }
          setHasUserModified(false);
          setIsInitialized(false);
          setUserHasInteracted(false);
          setTimeout(() => {
            if (mounted) setIsInitialized(true);
          }, 100);
        }
      } catch (e) {
        console.error('Failed to load content', e);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [open, repo, user, snippetId, type, onUpsertSnippet]);

  // Pick up a shared edit that landed while this note is open.
  useEffect(() => {
    if (!open || type !== 'snippet' || hasUserModified) return;
    const id = selectedId && selectedId !== '__new__' ? selectedId : null;
    if (!id) return;
    const sn = findLocalSnippet(localSnippets, id);
    if (!sn) return;
    const revision = itemUpdatedAtMs(sn);
    if (revision < viewedRevisionRef.current) return;
    const nextTitle = sn.title || '';
    const nextContent = String(sn.content || '');
    if (nextTitle === title && nextContent === String(content || '')) {
      viewedRevisionRef.current = Math.max(viewedRevisionRef.current, revision);
      return;
    }
    viewedRevisionRef.current = revision;
    setTitle(nextTitle);
    setContent(nextContent);
    setOriginalTitle(nextTitle);
    setOriginalContent(nextContent);
    setIsPublic(!!sn.isPublic);
    setAllowWrite(!!sn.allowWrite);
    setPublicSlug(sn.publicSlug || null);
    setEditToken(sn.editToken || null);
  }, [localSnippets, open, type, selectedId, hasUserModified, title, content]);

  function buildSnippetPayload(id) {
    const now = new Date().toISOString();
    const existing = findLocalSnippet(localSnippetsRef.current, id) || findLocalSnippet(localSnippetsRef.current, autoSavedId);
    return {
      id,
      title: (title || 'Untitled note').trim(),
      content: String(content || ''),
      tags: Array.isArray(existing?.tags) ? existing.tags : [],
      language: existing?.language || null,
      pinned: !!pinned,
      archived: false,
      copyCount: Number(existing?.copyCount) || 0,
      lastCopiedAt: existing?.lastCopiedAt || null,
      isPublic: !!isPublic,
      publicSlug: publicSlug || null,
      allowWrite: !!allowWrite,
      editToken: editToken || null,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
  }

  async function persistSnippetLocalAndCloud(id) {
    const payload = buildSnippetPayload(id);
    try { onUpsertSnippet && onUpsertSnippet(payload); } catch {}
    try { onSnippetsChanged && onSnippetsChanged(payload); } catch {}

    if (!repo || !user) return payload;

    try {
      if (typeof repo.upsertSnippet === 'function') {
        await repo.upsertSnippet(payload);
      } else {
        await repo.updateSnippet(payload.id, {
          title: payload.title,
          content: payload.content,
          pinned: payload.pinned,
        });
      }
    } catch (err) {
      console.error('Failed to sync note to cloud', err);
    }
    return payload;
  }

  // Auto-save content: debounce when user has modified content
  useEffect(() => {
    if (!open) return;
    if (!hasUserModified) return;
    if (type === 'note' && (!repo || !user)) return;

    const handle = setTimeout(() => {
      try {
        if (type === 'note') {
          if (!repo || !user || !selectedId) return;
          repo.saveDayNote(selectedId, String(content || ''))
            .then(() => {
              setHasUserModified(false);
              setOriginalTitle(title);
              setOriginalContent(content);
              try { onNotesChanged && onNotesChanged(selectedId, String(content || '')); } catch {}
            })
            .catch((err) => {
              console.error('Failed to auto-save day note to cloud', err);
            });
          return;
        }

        const existingId = (!selectedId || selectedId === '__new__')
          ? (autoSavedId || null)
          : selectedId;

        if (!existingId) {
          const newId = generateId();
          setAutoSavedId(newId);
          setSelectedId(newId);
          persistSnippetLocalAndCloud(newId)
            .then(() => {
              setHasUserModified(false);
              setOriginalTitle(title);
              setOriginalContent(content);
            })
            .catch((err) => console.error('Failed to auto-save note', err));
        } else {
          persistSnippetLocalAndCloud(existingId)
            .then(() => {
              setHasUserModified(false);
              setOriginalTitle(title);
              setOriginalContent(content);
            })
            .catch((err) => console.error('Failed to auto-save note', err));
        }
      } catch (e) {
        console.error('❌ Snippet auto-save failed:', e);
      }
    }, 5000);

    return () => clearTimeout(handle);
  }, [title, content, open, hasUserModified, repo, user, selectedId, onSnippetsChanged, onUpsertSnippet, autoSavedId, pinned, type]);

  // Track title changes - only after user has actually interacted
  useEffect(() => {
    if (!isInitialized || !userHasInteracted) return;
    
    if (title !== originalTitle) {
      setHasUserModified(true);
    }
  }, [title, originalTitle, isInitialized, userHasInteracted]);

  // Track content changes - only after user has actually interacted
  useEffect(() => {
    if (!isInitialized || !userHasInteracted) return;
    
    if (content !== originalContent) {
      setHasUserModified(true);
    }
  }, [content, originalContent, isInitialized, userHasInteracted]);

  // Helper functions for consistent modification tracking
  function updateTitle(newTitle) {
    setUserHasInteracted(true);
    setTitle(newTitle);
  }

  function updateContent(newContent) {
    console.log('updateContent called with:', newContent);
    setUserHasInteracted(true);
    setContent(newContent);
  }

  async function onSave() {
    if (saving) return;
    if (type === 'note' && (!repo || !user)) return;

    setSaving(true);
    try {
      if (type === 'note') {
        await repo.saveDayNote(selectedId, String(content || ''));
        try { onNotesChanged && onNotesChanged(selectedId, String(content || '')); } catch {}
      } else {
        const existingId = (!selectedId || selectedId === '__new__')
          ? (autoSavedId || null)
          : selectedId;
        if (!existingId) {
          const newId = generateId();
          setAutoSavedId(newId);
          setSelectedId(newId);
          await persistSnippetLocalAndCloud(newId);
        } else {
          await persistSnippetLocalAndCloud(existingId);
        }
      }

      setHasUserModified(false);
      setOriginalTitle(title);
      setOriginalContent(content);

      setTimeout(() => {
        setTitle('');
        setContent('');
        setSelectedId(null);
        setAutoSavedId(null);
        onClose && onClose();
      }, 950);
    } catch (e) {
      console.error('Save snippet failed', e);
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (type === 'note') {
      if (!repo || !user) return;
      if (!selectedId || selectedId === '__new__') { onClose && onClose(); return; }
      const ok = confirm('Delete this day note?');
      if (!ok) return;
      onClose && onClose();
      repo.deleteDayNote?.(selectedId)?.catch?.(() => {});
      try { onNotesChanged && onNotesChanged(selectedId, ''); } catch {}
      return;
    }

    const targetId = (selectedId && selectedId !== '__new__') ? selectedId : autoSavedId;
    if (!targetId) { onClose && onClose(); return; }
    const ok = confirm('Delete this note?');
    if (!ok) return;

    onClose && onClose();
    try { onDeleteSnippet && onDeleteSnippet(targetId); } catch {}
    try { onSnippetsChanged && onSnippetsChanged(null); } catch {}
    if (repo && user) {
      repo.deleteSnippet(targetId).catch((err) => {
        console.error('Delete snippet failed', err);
      });
    }
  }

  // Handle close with unsaved changes warning
  function handleClose() {
    if (hasUserModified) {
      const ok = confirm('You have unsaved changes. Are you sure you want to close?');
      if (!ok) return;
    }
    // Reset modification flags when closing
    setHasUserModified(false);
    setOriginalTitle('');
    setOriginalContent('');
    setAutoSavedId(null); // Reset auto-saved ID when closing
    setUserHasInteracted(false);
    onClose && onClose();
  }

  async function onCopy() {
    try {
      // Strip HTML tags for copying
      const doc = new DOMParser().parseFromString(content || '', 'text/html');
      const plainText = doc.body.textContent || '';
      await navigator.clipboard.writeText(plainText);
      if (repo && user && selectedId && selectedId !== '__new__') {
        repo.incrementCopyCount(selectedId).catch(() => {});
      }
    } catch (e) {
      console.error('Copy failed', e);
    }
  }

  async function onTogglePin() {
    const targetId = (selectedId && selectedId !== '__new__') ? selectedId : autoSavedId;
    if (!targetId) return;
    const next = !pinned;
    setPinned(next);

    const existing = findLocalSnippet(localSnippets, targetId);
    const payload = {
      ...(existing || { id: targetId, title: (title || 'Untitled note').trim(), content: String(content || '') }),
      id: targetId,
      pinned: next,
      updatedAt: new Date().toISOString(),
    };
    try { onUpsertSnippet && onUpsertSnippet(payload); } catch {}
    try { onSnippetsChanged && onSnippetsChanged(payload); } catch {}

    if (repo && user) {
      repo.updateSnippet(targetId, { pinned: next }).catch((err) => {
        console.error('Toggle pin failed', err);
      });
    }
  }

  async function onTogglePublic() {
    if (!repo || !user) {
      alert('Sign in to share notes with a public link.');
      return;
    }
    try {
      setShareSaving(true);
      let ensureId = selectedId;
      if (!ensureId || ensureId === '__new__') {
        const created = await repo.createSnippet({ title: (title || 'Untitled note').trim(), content: String(content || '') });
        ensureId = created?.id;
        setSelectedId(ensureId);
        setAutoSavedId(ensureId);
      }
      if (isPublic) {
        await repo.unpublishSnippet(ensureId);
        setIsPublic(false);
        setPublicSlug(null);
      } else {
        const { publicSlug: slug } = await repo.publishSnippet(ensureId);
        setIsPublic(true);
        setPublicSlug(slug);
      }
    } catch (e) {
      console.error('Toggle public failed', e);
    } finally {
      setShareSaving(false);
    }
  }

  async function onToggleAllowWrite() {
    if (!repo || !user) {
      alert('Sign in to enable shared editing.');
      return;
    }
    try {
      setShareSaving(true);
      let ensureId = selectedId;
      if (!ensureId || ensureId === '__new__') {
        const created = await repo.createSnippet({ title: (title || 'Untitled note').trim(), content: String(content || '') });
        ensureId = created?.id;
        setSelectedId(ensureId);
        setAutoSavedId(ensureId);
      }
      if (!isPublic) {
        const { publicSlug: slug } = await repo.publishSnippet(ensureId);
        setIsPublic(true);
        setPublicSlug(slug);
      }
      if (allowWrite) {
        await repo.disablePublicWrite(ensureId);
        setAllowWrite(false);
      } else {
        const { publicSlug: slug, editToken: tok } = await repo.enablePublicWrite(ensureId);
        setAllowWrite(true);
        setPublicSlug(slug);
        setEditToken(tok);
      }
    } catch (e) {
      console.error('Toggle allow write failed', e);
    } finally {
      setShareSaving(false);
    }
  }

  const isExistingSnippet = type === 'snippet' && !!snippetId && snippetId !== '__new__';
  const previewing = isExistingSnippet && !editing;

  const headerTitle = useMemo(() => {
    if (type === 'note') return 'Edit Day Note';
    if (previewing) return 'Note';
    if (isExistingSnippet || (selectedId && selectedId !== '__new__')) return 'Edit Note';
    return 'New Note';
  }, [selectedId, type, editing, previewing, isExistingSnippet]);

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          initial={{ x: "100%", opacity: 0.96 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: "100%", opacity: 0.96 }}
          transition={{ type: "spring", stiffness: 280, damping: 28 }}
          className="fixed right-0 top-0 h-dvh z-[70] w-full max-w-4xl bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-xl flex flex-col"
          aria-label={type === 'note' ? 'Day notes panel' : 'Notes panel'}
        >
          <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">{headerTitle}</div>
            <div className="flex items-center gap-3">
              {/* Auto-save indicator */}
              {hasUserModified && (
                <div className="inline-flex items-center gap-2 px-2 py-1 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 rounded">
                  <div className="w-2 h-2 bg-amber-500 rounded-full animate-pulse"></div>
                  {autoSavedId ? 'Auto-saved' : 'Auto-saving...'}
                </div>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 touch-manipulation"
                aria-label="Close notes"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          <div className="p-4 flex-1 min-h-0 flex flex-col">
            {type === 'snippet' && (
              previewing ? (
                <h2 className="mb-2 text-lg font-semibold text-slate-900 dark:text-slate-100 break-words">
                  {title || 'Untitled note'}
                </h2>
              ) : (
                <div className="flex items-center gap-2 mb-2">
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => updateTitle(e.target.value)}
                    placeholder="Title"
                    className="flex-1 px-3 py-2 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              )
            )}
            {type === 'note' && (
              <div className="mb-2">
                <div className="text-sm font-medium text-slate-700 dark:text-slate-300">{dateLabel}</div>
              </div>
            )}
            <div className="relative mb-3">
              <div className="inline-flex items-center gap-0.5 p-1 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 shadow-sm backdrop-blur-sm">
                <button
                  type="button"
                  onClick={onCopy}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 hover:shadow-sm transition-all"
                  data-tip="Copy note"
                  aria-label="Copy note"
                >
                  <Copy size={14} />
                  <span className="hidden sm:inline">Copy</span>
                </button>
                {type === 'snippet' && selectedId && selectedId !== '__new__' && (
                  <button
                    type="button"
                    onClick={onTogglePin}
                    className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-all ${
                      pinned
                        ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 hover:shadow-sm'
                    }`}
                    data-tip={pinned ? 'Unpin note' : 'Pin note'}
                    aria-label={pinned ? 'Unpin note' : 'Pin note'}
                  >
                    {pinned ? <Pin size={14} /> : <PinOff size={14} />}
                    <span className="hidden sm:inline">{pinned ? 'Pinned' : 'Pin'}</span>
                  </button>
                )}
                {type === 'snippet' && user && (
                  <button
                    ref={shareBtnRef}
                    type="button"
                    onClick={() => setShowShare((v) => !v)}
                    className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium transition-all ${
                      showShare
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 hover:shadow-sm'
                    }`}
                    data-tip={showShare ? undefined : "Share note"}
                    aria-label="Share note"
                  >
                    <Share2 size={14} />
                    <span className="hidden sm:inline">Share</span>
                  </button>
                )}
                {type === 'snippet' && selectedId && selectedId !== '__new__' && (
                  <a
                    href={`#/x/sn/${selectedId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-slate-100 hover:shadow-sm transition-all"
                    data-tip="Open in new tab"
                    aria-label="Open in new tab"
                  >
                    <ExternalLink size={14} />
                    <span className="hidden sm:inline">Open</span>
                  </a>
                )}
              </div>

              {type === 'snippet' && showShare && (
                <div
                  ref={sharePanelRef}
                  className="absolute left-0 top-full z-[80] mt-2 w-full max-w-md max-h-[min(24rem,70dvh)] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg p-3"
                >
                  <div className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2 flex items-center gap-2">
                    <span>Share note</span>
                    {shareSaving && <Loader2 size={14} className="animate-spin text-slate-500" />}
                  </div>
                  <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200 mb-2">
                    <input type="checkbox" checked={isPublic} onChange={onTogglePublic} disabled={shareSaving} />
                    Make public (read-only)
                  </label>
                  {isPublic && (
                    <div className="mb-3 rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                      <div className="text-[12px] text-slate-600 dark:text-slate-300 break-all">
                        {`${window.location.origin}${window.location.pathname}#/s/${publicSlug || ''}`}
                      </div>
                      <button
                        type="button"
                        className="mt-2 px-2 py-1 text-[11px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        onClick={() => {
                          const url = `${window.location.origin}${window.location.pathname}#/s/${publicSlug}`;
                          navigator.clipboard.writeText(url).then(() => {
                            setCopiedView(true);
                            setTimeout(() => setCopiedView(false), 1200);
                          }).catch(() => {});
                        }}
                      >
                        {copiedView ? 'Copied!' : 'Copy view link'}
                      </button>
                    </div>
                  )}
                  <label className="flex items-center gap-2 text-sm text-slate-800 dark:text-slate-200">
                    <input type="checkbox" checked={allowWrite} onChange={onToggleAllowWrite} disabled={shareSaving} />
                    Allow edits via link
                  </label>
                  {isPublic && allowWrite && (
                    <div className="mt-3 rounded-lg bg-slate-50 dark:bg-slate-800 p-2">
                      <div className="text-[12px] text-slate-600 dark:text-slate-300 break-all">
                        {`${window.location.origin}${window.location.pathname}#/s/${publicSlug || ''}${editToken ? `?t=${encodeURIComponent(editToken)}` : ''}`}
                      </div>
                      <button
                        type="button"
                        className="mt-2 px-2 py-1 text-[11px] rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                        onClick={() => {
                          const params = editToken ? `?t=${encodeURIComponent(editToken)}` : '';
                          const url = `${window.location.origin}${window.location.pathname}#/s/${publicSlug}${params}`;
                          navigator.clipboard.writeText(url).then(() => {
                            setCopiedEdit(true);
                            setTimeout(() => setCopiedEdit(false), 1200);
                          }).catch(() => {});
                        }}
                      >
                        {copiedEdit ? 'Copied!' : 'Copy edit link'}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
            <div className="flex-1 min-h-0">
              {loading ? (
                <div className="flex items-center justify-center h-full text-slate-500">
                  <div className="text-sm">Loading...</div>
                </div>
              ) : (
                <RichTextEditor
                  key={`${type}-${selectedId || 'new'}-${editing ? 'edit' : 'preview'}`}
                  content={content}
                  onChange={updateContent}
                  readOnly={!editing}
                  showToolbar={editing}
                  borderless={previewing}
                  placeholder={previewing ? "" : (type === 'note' ? "Start typing your day note…" : "Start typing your note…")}
                />
              )}
            </div>
            {/* Share panel moved to the toolbar popover above */}
          </div>

          <div className="shrink-0 px-4 py-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 drawer-safe-footer bg-white dark:bg-slate-900">
            <div>
              {((selectedId && selectedId !== '__new__') || autoSavedId) ? (
                <button
                  type="button"
                  onClick={onDelete}
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-900/50 dark:text-red-300 dark:hover:bg-red-900/20"
                >
                  <Trash2 size={14} />
                  Delete
                </button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-3 py-2 text-sm rounded-lg bg-slate-50 dark:bg-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                Close
              </button>
              {previewing ? (
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="px-4 py-2 text-sm rounded-lg text-white inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-500"
                >
                  <Pencil size={14} />
                  Edit
                </button>
              ) : (
                <motion.button
                  type="button"
                  onClick={onSave}
                  className={`px-4 py-2 text-sm rounded-lg text-white inline-flex items-center gap-2 ${saving ? 'bg-indigo-500' : 'bg-indigo-600 hover:bg-indigo-500'}`}
                  animate={saving ? { scale: [1, 0.98, 1], opacity: [1, 0.8, 1] } : {}}
                  transition={{ duration: 0.6, type: 'spring', stiffness: 250, damping: 20 }}
                  disabled={saving}
                >
                  {saving ? 'Saving…' : 'Save'}
                </motion.button>
              )}
            </div>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}


