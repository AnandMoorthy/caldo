import React from "react";
import { Loader2 } from "lucide-react";
import RichTextEditor from "./RichTextEditor";
import { createSnippetRepository } from "../services/repositories/snippetRepository";

export default function PublicSnippetView({ slug, token = null }) {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);
  const [doc, setDoc] = React.useState(null);
  const [content, setContent] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState(null);
  const [hasUserModified, setHasUserModified] = React.useState(false);
  const [isInitialized, setIsInitialized] = React.useState(false);
  const hasUserModifiedRef = React.useRef(false);
  const viewedRef = React.useRef({ title: "", content: "" });

  // No user context needed for public repo methods; use a dummy uid for constructor
  const repoRef = React.useRef(createSnippetRepository("__public__"));

  React.useEffect(() => {
    hasUserModifiedRef.current = hasUserModified;
  }, [hasUserModified]);

  React.useEffect(() => {
    setLoading(true);
    setError(null);
    setIsInitialized(false);
    setHasUserModified(false);
    hasUserModifiedRef.current = false;
    let initTimer = 0;
    const unsub = repoRef.current.watchPublicSnippet(slug, (d) => {
      if (!d) {
        setError("Not found");
        setDoc(null);
        setLoading(false);
        return;
      }
      setDoc(d);
      setError(null);
      if (!hasUserModifiedRef.current) {
        const nextTitle = d.title || "Untitled note";
        const nextContent = String(d.content || "");
        const seen = viewedRef.current;
        if (seen.title !== nextTitle || seen.content !== nextContent) {
          viewedRef.current = { title: nextTitle, content: nextContent, updatedAt: d.updatedAt };
          setTitle(nextTitle);
          setContent(nextContent);
        }
      }
      setLoading(false);
      window.clearTimeout(initTimer);
      initTimer = window.setTimeout(() => setIsInitialized(true), 100);
    });
    return () => {
      window.clearTimeout(initTimer);
      unsub();
    };
  }, [slug]);

  const canEdit = Boolean(doc?.allowWrite && token && token === doc?.editToken);

  async function persistEdit() {
    await repoRef.current.saveSharedEdit({
      slug,
      ownerUid: doc?.ownerUid,
      snippetId: doc?.snippetId,
      editToken: doc?.editToken,
      title,
      content,
    });
    viewedRef.current = {
      title: (title || "Untitled note").trim(),
      content: String(content || ""),
      updatedAt: new Date().toISOString(),
    };
    setHasUserModified(false);
    setSaveError(null);
  }

  // Debounced auto-save similar to SnippetsDrawer
  React.useEffect(() => {
    if (!canEdit) return;
    if (!isInitialized) return;
    if (!hasUserModified) return;
    const handle = setTimeout(async () => {
      try {
        setSaving(true);
        await persistEdit();
      } catch (e) {
        console.error('Public auto-save failed', e);
        setSaveError("Couldn't save these changes.");
      } finally {
        setSaving(false);
      }
    }, 1500);
    return () => clearTimeout(handle);
  }, [title, content, canEdit, isInitialized, hasUserModified, slug, doc]);

  async function onSaveEdit() {
    if (!canEdit) return;
    try {
      setSaving(true);
      await persistEdit();
    } catch (e) {
      console.error("Failed to save public edit", e);
      setSaveError("Couldn't save these changes.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500">
        Loading…
      </div>
    );
  }

  if (error || !doc) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500">
        {error || "Not found"}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 p-4 sm:p-6 md:p-10">
      <div className="max-w-3xl mx-auto">
        {canEdit ? (
          <>
            <div className="mb-3 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
              {doc?.ownerPhotoURL ? (
                <img src={doc.ownerPhotoURL} alt="" className="w-7 h-7 rounded-full" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-800" />
              )}
              <div>
                <div className="font-medium">{doc?.ownerName || 'Anonymous'}</div>
                <div className="text-[11px] opacity-80">Owner</div>
              </div>
            </div>
            <div className="mb-4">
              <input
                className="w-full px-3 py-2 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
                value={title}
                onChange={(e) => {
                  if (!isInitialized) return;
                  setTitle(e.target.value);
                  setHasUserModified(true);
                  setSaveError(null);
                }}
                placeholder="Title"
              />
            </div>
          </>
        ) : (
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-semibold truncate">{title || "Untitled note"}</h1>
            </div>
            <div className="shrink-0 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              {doc?.ownerPhotoURL ? (
                <img src={doc.ownerPhotoURL} alt="" className="w-7 h-7 rounded-full" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-slate-200 dark:bg-slate-800" />
              )}
              <div className="text-right">
                <div className="font-medium leading-4">{doc?.ownerName || 'Anonymous'}</div>
                <div className="text-[11px] opacity-80 leading-3">Owner</div>
              </div>
            </div>
          </div>
        )}
        <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 min-h-[300px]">
          {canEdit ? (
            <RichTextEditor content={content} onChange={(v) => {
              if (!isInitialized) return;
              setContent(v);
              setHasUserModified(true);
              setSaveError(null);
            }} borderless={true} />
          ) : (
            <RichTextEditor content={content} onChange={() => {}} readOnly={true} showToolbar={false} borderless={true} />
          )}
        </div>
        {canEdit ? (
          <div className="mt-4 flex items-center justify-end gap-3">
            {saveError ? (
              <div className="mr-auto text-xs text-rose-600 dark:text-rose-400">{saveError}</div>
            ) : null}
            {saving || hasUserModified ? (
              <div className="inline-flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                {saving ? <Loader2 size={14} className="animate-spin" /> : <div className="w-2 h-2 bg-amber-500 rounded-full animate-pulse"></div>}
                {saving ? 'Saving…' : 'Unsaved changes'}
              </div>
            ) : null}
            <button
              type="button"
              onClick={onSaveEdit}
              disabled={saving}
              className={`px-4 py-2 rounded text-white ${saving ? 'bg-indigo-500' : 'bg-indigo-600'}`}
            >
              Save
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}


