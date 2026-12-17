import React from "react";
import { createSnippetRepository } from "../services/repositories/snippetRepository";
import { auth } from "../firebase";
import RichTextEditor from "./RichTextEditor";
import FocusedContentView from "./FocusedContentView.jsx";
import SharedNoteBadge from "./SharedNoteBadge.jsx";
import { loadSnippetsCache, saveSnippetsCache } from "../utils/storage";

function upsertLocalSnippet(id, partial) {
  const list = loadSnippetsCache();
  const idx = list.findIndex((item) => item?.id === id);
  const now = new Date().toISOString();
  if (idx >= 0) {
    list[idx] = { ...list[idx], ...partial, id, updatedAt: now };
  } else {
    list.unshift({
      id,
      title: partial.title || "Untitled note",
      content: partial.content || "",
      pinned: false,
      archived: false,
      createdAt: now,
      updatedAt: now,
      ...partial,
    });
  }
  saveSnippetsCache(list);
  try {
    window.dispatchEvent(new CustomEvent("snippets:updated", { detail: { items: list } }));
  } catch {}
}

export default function FocusedSnippetView({ id }) {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);
  const [title, setTitle] = React.useState("");
  const [content, setContent] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [hasUserModified, setHasUserModified] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  const [isPublic, setIsPublic] = React.useState(false);
  const saveTimerRef = React.useRef(null);
  const [user, setUser] = React.useState(null);
  const [authReady, setAuthReady] = React.useState(false);

  const repoRef = React.useRef(null);

  React.useEffect(() => {
    const unsub = auth.onAuthStateChanged((u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  React.useEffect(() => {
    let mounted = true;
    (async () => {
      if (!authReady) return;
      try {
        setLoading(true);
        const local = loadSnippetsCache().find((item) => item?.id === String(id)) || null;
        if (user) {
          if (!repoRef.current) repoRef.current = createSnippetRepository(user.uid);
          const sn = await repoRef.current.getSnippet(String(id));
          if (!mounted) return;
          const record = sn || local;
          if (!record) {
            setError("Not found");
            return;
          }
          setError(null);
          setTitle(record.title || "Untitled note");
          setContent(String(record.content || ""));
          setIsPublic(!!record.isPublic);
          setHasUserModified(false);
          return;
        }
        if (!mounted) return;
        if (!local) {
          setError("Not found");
          return;
        }
        setError(null);
        setTitle(local.title || "Untitled note");
        setContent(String(local.content || ""));
        setIsPublic(!!local.isPublic);
        setHasUserModified(false);
      } catch (e) {
        if (!mounted) return;
        setError("Failed to load");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [id, user, authReady]);

  // Debounced autosave when user modifies title/content
  React.useEffect(() => {
    if (!hasUserModified) return;
    if (!id) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(async () => {
      try {
        setSaving(true);
        const payload = { title: (title || "Untitled note").trim(), content: String(content || "") };
        upsertLocalSnippet(String(id), payload);
        if (user && repoRef.current) {
          try {
            await repoRef.current.updateSnippet(String(id), payload);
          } catch {}
        }
        setHasUserModified(false);
      } catch (e) {
        // ignore
      } finally {
        setSaving(false);
      }
    }, 1200);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [title, content, user, id, hasUserModified]);

  if (!authReady || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500">
        Loading…
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center text-slate-500">
        {error}
      </div>
    );
  }

  return (
    <FocusedContentView
      user={user}
      headerTab={'notes'}
      headerTitle={'Note'}
      headerBadge={isPublic ? <SharedNoteBadge /> : null}
      onClose={() => { try { localStorage.setItem('caldo_v2_active_tab', 'notes'); } catch {}; try { window.location.hash = ''; } catch {}; }}
      title={title}
      onChangeTitle={editing ? ((t) => { setTitle(t); setHasUserModified(true); }) : null}
      renderEditor={() => (
        <RichTextEditor
          key={editing ? 'edit' : 'preview'}
          content={content}
          onChange={(v) => { setContent(v); setHasUserModified(true); }}
          readOnly={!editing}
          showToolbar={editing}
          borderless={true}
        />
      )}
      saving={saving}
      canSave={hasUserModified}
      onEdit={editing ? null : (() => setEditing(true))}
      onSave={async () => {
        if (!repoRef.current || saving) return;
        try {
          setSaving(true);
          await repoRef.current.updateSnippet(String(id), { title: (title || 'Untitled note').trim(), content: String(content || '') });
          setHasUserModified(false);
        } catch (e) {
        } finally {
          setSaving(false);
        }
      }}
    />
  );
}

