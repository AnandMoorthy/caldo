import React from "react";
import RichTextEditor from "./RichTextEditor";
import { createSnippetRepository } from "../services/repositories/snippetRepository";

export default function PublicSnippetView({ slug }) {
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(null);
  const [doc, setDoc] = React.useState(null);
  const [content, setContent] = React.useState("");
  const [title, setTitle] = React.useState("");

  const repoRef = React.useRef(createSnippetRepository("__public__"));

  React.useEffect(() => {
    let mounted = true;
    (async () => {
      setLoading(true);
      try {
        const d = await repoRef.current.getPublicSnippet(slug);
        if (!mounted) return;
        if (!d) {
          setError("Not found");
          setDoc(null);
        } else {
          setDoc(d);
          setTitle(d.title || "Untitled note");
          setContent(String(d.content || ""));
        }
      } catch (e) {
        if (!mounted) return;
        setError("Failed to load");
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => { mounted = false; };
  }, [slug]);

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
        <div className="rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 min-h-[300px]">
          <RichTextEditor content={content} onChange={() => {}} readOnly={true} showToolbar={false} borderless={true} />
        </div>
      </div>
    </div>
  );
}
