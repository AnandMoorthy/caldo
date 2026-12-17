import React from "react";
import Header from "./Header.jsx";

export default function FocusedContentView({
  user,
  headerTab = 'notes',
  headerTitle = '',
  headerBadge = null,
  onClose,
  // Title controls (optional)
  title = '',
  onChangeTitle = null,
  // Editor renderer: render function returning the editor element
  renderEditor,
  // Save controls
  saving = false,
  canSave = true,
  onSave,
  onEdit = null,
}) {
  return (
    <div className="h-dvh overflow-hidden flex flex-col bg-gradient-to-b from-slate-50 to-white dark:from-slate-950 dark:to-slate-900 px-4 sm:px-6 md:px-10 py-4 sm:py-6 md:py-8 safe-pt safe-pb font-sans text-slate-800 dark:text-slate-200">
      <div className="max-w-7xl mx-auto w-full shrink-0">
        <Header
          user={user}
          onSignInWithGoogle={() => {}}
          onSignOut={() => {}}
          onExportJSON={() => {}}
          onImportJSON={() => {}}
          onOpenHelp={() => {}}
          onOpenSearch={() => {}}
          onOpenPomodoro={() => {}}
          currentStreak={0}
          deleteAllTasksEnabled={false}
          onDeleteAllTasks={() => {}}
          currentView={'month'}
          onChangeView={() => {}}
          activeTab={headerTab}
          onChangeTab={(tab) => {
            try { localStorage.setItem('caldo_v2_active_tab', tab); } catch {}
            try { if (tab === 'notes') window.location.hash = ''; } catch {}
          }}
          pomodoroEnabled={false}
          showTabs={false}
          showSearch={false}
        />
      </div>
      <div className="flex-1 min-h-0 w-full mt-4 sm:mt-6 flex flex-col">
        <div className="max-w-3xl mx-auto w-full flex-1 min-h-0 flex flex-col">
          <div className="mb-3 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2 min-w-0 text-sm text-slate-500">
              <span className="truncate">{headerTitle}</span>
              {headerBadge}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 text-sm rounded bg-slate-100 dark:bg-slate-800"
            >
              Close
            </button>
          </div>
          {typeof onChangeTitle === 'function' ? (
            <div className="mb-3 shrink-0">
              <input
                type="text"
                value={title}
                onChange={(e) => onChangeTitle(e.target.value)}
                placeholder="Title"
                className="w-full px-3 py-2 rounded bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
              />
            </div>
          ) : title ? (
            <h1 className="mb-3 shrink-0 text-xl font-semibold break-words">{title}</h1>
          ) : null}
          <div className="flex-1 min-h-0 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            {renderEditor ? renderEditor() : null}
          </div>
          <div className="mt-4 flex items-center justify-end gap-3 shrink-0">
            {typeof onEdit === 'function' ? (
              <button
                type="button"
                onClick={onEdit}
                className="px-4 py-2 rounded text-white bg-indigo-600 hover:bg-indigo-500"
              >
                Edit
              </button>
            ) : (
              <button
                type="button"
                onClick={onSave}
                disabled={saving || !canSave}
                className={`px-4 py-2 rounded text-white ${saving ? 'bg-indigo-500' : canSave ? 'bg-indigo-600' : 'bg-indigo-400'}`}
              >
                {saving ? 'Saving…' : (canSave ? 'Save' : 'Saved')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
