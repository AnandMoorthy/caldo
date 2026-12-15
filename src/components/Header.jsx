import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { FileUp as ImportIcon, FileDown as ExportIcon, User as UserIcon, Download as InstallIcon, Flame as StreakIcon, Moon, Sun, HelpCircle, Search, Timer, Settings } from "lucide-react";
import { useTheme } from "../theme.jsx";
import TabSwitcher from "./TabSwitcher";
import Logo from "./Logo.jsx";

function useCurrentTime(tickMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), tickMs);
    return () => clearInterval(id);
  }, [tickMs]);
  return now;
}

function CurrentTimeChip({ className = "" }) {
  const now = useCurrentTime(1000);
  const label = format(now, "h:mm a");
  const fullLabel = format(now, "EEEE, MMM d · h:mm:ss a");
  return (
    <time
      dateTime={now.toISOString()}
      title={fullLabel}
      aria-label={`Current time ${label}`}
      className={`inline-flex items-center h-8 px-2.5 rounded-full text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 ${className}`}
    >
      {label}
    </time>
  );
}

function Avatar({ user }) {
  function getInitials() {
    const name = user?.displayName?.trim();
    if (name) {
      const parts = name.split(/\s+/).filter(Boolean);
      if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
      if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    }
    const email = user?.email || "";
    const local = email.split("@")[0] || "";
    if (local.length >= 2) return local.slice(0, 2).toUpperCase();
    if (local.length === 1) return (local[0] + local[0]).toUpperCase();
    return "?";
  }

  return <div className="w-7 h-7 rounded-full bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200 flex items-center justify-center text-xs font-semibold">{getInitials()}</div>;
}

export default function Header({ user, onSignInWithGoogle, onSignOut, onExportJSON, onImportJSON, onOpenHelp, onOpenSettings, onOpenSearch, onOpenPomodoro, currentStreak = 0, deleteAllTasksEnabled = false, onDeleteAllTasks, currentView = 'month', onChangeView, activeTab = 'tasks', onChangeTab, pomodoroEnabled = true, showTabs = true, showSearch = true, hideBrand = false, scrollContainerRef = null }) {
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const profileMenuRef = useRef(null);
  const mobileProfileMenuRef = useRef(null);
  const [canInstall, setCanInstall] = useState(false);
  const deferredPromptRef = useRef(null);
  const [isStandalone, setIsStandalone] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const { mode, toggleMode } = useTheme();
  const [isScrolled, setIsScrolled] = useState(false);
  const [streakGlow, setStreakGlow] = useState(false);
  const prevStreakRef = useRef(Number(currentStreak) || 0);

  // Detect OS for keyboard shortcut display
  const [isMac, setIsMac] = useState(false);
  
  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsMac(navigator.platform.toUpperCase().indexOf('MAC') >= 0);
    }
  }, []);

  useEffect(() => {
    function onDocClick(e) {
      if (!profileMenuRef.current && !mobileProfileMenuRef.current) return;
      if (profileMenuRef.current && profileMenuRef.current.contains(e.target)) return;
      if (mobileProfileMenuRef.current && mobileProfileMenuRef.current.contains(e.target)) return;
      setShowProfileMenu(false);
    }
    document.addEventListener("click", onDocClick);
    return () => document.removeEventListener("click", onDocClick);
  }, []);

  // Header scroll divider — follow the app content scroller, not the window
  useEffect(() => {
    const el = scrollContainerRef?.current;
    function onScroll() {
      try {
        const top = el ? el.scrollTop : (window.scrollY || 0);
        setIsScrolled(top > 2);
      } catch {}
    }
    onScroll();
    if (el) {
      el.addEventListener('scroll', onScroll, { passive: true });
      return () => el.removeEventListener('scroll', onScroll);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [scrollContainerRef]);

  // Gentle glow on streak increment
  useEffect(() => {
    const prev = Number(prevStreakRef.current) || 0;
    const curr = Number(currentStreak) || 0;
    if (curr > prev) {
      setStreakGlow(true);
      const t = setTimeout(() => setStreakGlow(false), 800);
      return () => clearTimeout(t);
    }
    prevStreakRef.current = curr;
  }, [currentStreak]);

  useEffect(() => {
    // Pick up any deferred prompt captured before React mounted
    if (window.__deferredPWAInstallPrompt) {
      deferredPromptRef.current = window.__deferredPWAInstallPrompt;
      setCanInstall(true);
    }

    function handleBeforeInstallPrompt(e) {
      e.preventDefault();
      deferredPromptRef.current = e;
      setCanInstall(true);
    }

    function handleAppInstalled() {
      deferredPromptRef.current = null;
      setCanInstall(false);
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    // Also listen to custom relayed events from early-capture script
    window.addEventListener('pwa:beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('pwa:appinstalled', handleAppInstalled);

    const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)')
      : { matches: false, addEventListener: undefined, removeEventListener: undefined };
    const alreadyStandalone = !!(media && media.matches) || window.navigator.standalone === true;
    setIsStandalone(alreadyStandalone);
    function onChange(e) { setIsStandalone(!!(e && e.matches)); }
    media && media.addEventListener?.('change', onChange);

    // Detect iOS devices (no programmatic install prompt)
    try {
      const ua = (navigator.userAgent || navigator.vendor || window.opera || '').toLowerCase();
      setIsIOS(/iphone|ipad|ipod/.test(ua));
    } catch {}

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('pwa:beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('pwa:appinstalled', handleAppInstalled);
      media && media.removeEventListener?.('change', onChange);
    };
  }, []);

  async function onClickInstall() {
    const dp = deferredPromptRef.current;
    if (!dp) {
      // iOS/Safari: guide to Add to Home Screen
      if (isIOS && !isStandalone) {
        alert('To install CalDo on iPhone/iPad: tap the Share button, then choose "Add to Home Screen".');
      }
      return;
    }
    try {
      dp.prompt();
      const choice = await dp.userChoice;
      if (choice && choice.outcome === 'accepted') {
        setCanInstall(false);
        deferredPromptRef.current = null;
      }
    } catch {}
  }

  return (
    <header className={`pb-2 sm:pb-0 header-top-spacing flex-shrink-0 w-full ${isScrolled ? 'border-b border-slate-200/70 dark:border-slate-800/80' : 'border-b border-transparent'} transition-colors`}>
      {/* Mobile Layout: Stack vertically on small screens */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 sm:gap-4">
        {/* Mobile: Top row with title and essential actions */}
        <div className="flex items-center justify-between sm:hidden">
          <div className="flex items-center gap-2 min-w-0">
            <Logo className="h-8 w-8" />
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">CalDo</h1>
              <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5 leading-tight">Plan. Note. Remember.</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {showSearch && (
              <button 
                onClick={onOpenSearch} 
                className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 p-2.5 rounded-full transition-all min-w-[44px] min-h-[44px] flex items-center justify-center active:scale-95"
                data-tip={`Search tasks, notes, snippets (${isMac ? '⌘K' : 'Ctrl+K'})`}
                aria-label="Search"
              >
                <Search size={20} />
              </button>
            )}
            {pomodoroEnabled && (
              <button 
                onClick={onOpenPomodoro} 
                className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 p-2.5 rounded-full transition-all min-w-[44px] min-h-[44px] flex items-center justify-center active:scale-95"
                data-tip={`Start Pomodoro timer (P)`}
                aria-label="Pomodoro timer"
              >
                <Timer size={20} />
              </button>
            )}
            <CurrentTimeChip />
            <motion.div
              key={Number(currentStreak) || 0}
              initial={{ scale: 0.9, opacity: 0.8 }}
              animate={{ scale: [1, 1.08, 1], opacity: 1 }}
              transition={{ duration: 0.6, type: 'spring', stiffness: 250, damping: 18 }}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-900/50 ${streakGlow ? 'ring-2 ring-orange-300/50 dark:ring-orange-400/40 shadow-[0_0_0_6px_rgba(251,146,60,0.15)] transition-shadow' : ''}`}
              data-tip="Current streak"
              aria-live="polite"
            >
              <motion.span
                initial={{ rotate: 0 }}
                animate={{ rotate: [0, -12, 12, -6, 0] }}
                transition={{ duration: 0.6 }}
                className="inline-flex"
              >
                <StreakIcon size={16} className="text-orange-600 dark:text-orange-400" />
              </motion.span>
              <span className="font-semibold tabular-nums">{Number(currentStreak) || 0}</span>
            </motion.div>
            <div className="relative" ref={mobileProfileMenuRef}>
              <button
                onClick={() => setShowProfileMenu((v) => !v)}
                className="inline-flex items-center justify-center rounded-full focus:outline-none focus:ring-2 focus:ring-slate-400/50 dark:focus:ring-slate-500/40 hover:ring-2 hover:ring-slate-200 dark:hover:ring-slate-700 transition-all min-w-[44px] min-h-[44px] active:scale-95"
                aria-haspopup="menu"
                aria-expanded={showProfileMenu}
                aria-label="Profile menu"
              >
                <Avatar user={user} />
              </button>
              {showProfileMenu && (
                <div className="absolute right-0 mt-2 w-56 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg rounded-lg p-2 z-50">
                  <div className="px-2 py-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {user ? (
                      <span>
                        Signed in as <span className="font-medium text-slate-700 dark:text-slate-200">{user.displayName || user.email}</span>
                      </span>
                    ) : (
                      <span>Not signed in</span>
                    )}
                  </div>
                  <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      onOpenSettings && onOpenSettings();
                      setShowProfileMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
                  >
                    <Settings size={16} /> Settings
                  </button>
                  <button type="button" onClick={toggleMode} className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2">
                    {mode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                    {mode === 'dark' ? 'Light' : 'Dark'} Mode
                  </button>
                  <button
                    onClick={() => {
                      try { window.location.hash = '#help'; } catch {}
                      onOpenHelp && onOpenHelp();
                      setShowProfileMenu(false);
                    }}
                    className="w-full text-center px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
                  >
                    <HelpCircle size={16} /> Help & Shortcuts
                  </button>
                  {canInstall && (
                    <button
                      onClick={() => {
                        onClickInstall();
                        setShowProfileMenu(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
                    >
                      <InstallIcon size={16} /> Install App
                    </button>
                  )}
                  {!user && (
                    <button onClick={onSignInWithGoogle} className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2">
                      <UserIcon size={16} /> Sign in with Google
                    </button>
                  )}
                  {user && (
                    <button onClick={onSignOut} className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2">
                      <UserIcon size={16} /> Sign out
                    </button>
                  )}
                  {user && deleteAllTasksEnabled && (
                    <>
                      <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
                      <button
                        onClick={() => { onDeleteAllTasks && onDeleteAllTasks(); setShowProfileMenu(false); }}
                        className="w-full text-left px-3 py-2 rounded bg-red-50 hover:bg-red-100 dark:bg-red-950/30 dark:hover:bg-red-900/40 text-red-700 dark:text-red-300 inline-flex items-center gap-2"
                      >
                        Delete ALL tasks (cloud)
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {(!hideBrand || showTabs) && (
          <div className="hidden sm:flex items-center gap-3">
            {!hideBrand && (
              <div className="flex items-center gap-2.5 flex-shrink-0">
                <Logo className="h-8 w-8" />
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-none">CalDo</h1>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-tight">Plan. Note. Remember.</p>
                </div>
              </div>
            )}
            {showTabs && (
              <TabSwitcher activeTab={activeTab} onChangeTab={onChangeTab} />
            )}
          </div>
        )}

        {/* Desktop: Right side actions */}
        <div className="hidden sm:flex items-center gap-2 sm:ml-auto">
          {showSearch && (
            <button 
              onClick={onOpenSearch} 
              className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 p-2.5 rounded-full transition-all min-w-[44px] min-h-[44px] flex items-center justify-center active:scale-95"
              data-tip={`Search tasks, notes, snippets (${isMac ? '⌘K' : 'Ctrl+K'})`}
              aria-label="Search"
            >
              <Search size={20} />
            </button>
          )}
          {pomodoroEnabled && (
            <button 
              onClick={onOpenPomodoro} 
              className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 p-2.5 rounded-full transition-all min-w-[44px] min-h-[44px] flex items-center justify-center active:scale-95"
              data-tip={`Start Pomodoro timer (P)`}
              aria-label="Pomodoro timer"
            >
              <Timer size={20} />
            </button>
          )}
          {canInstall && (
            <button 
              onClick={onClickInstall} 
              className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 p-2.5 rounded-full transition-all min-w-[44px] min-h-[44px] flex items-center justify-center active:scale-95"
              data-tip="Install app"
              aria-label="Install app"
            >
              <InstallIcon size={20} />
            </button>
          )}
          <CurrentTimeChip />
          <motion.div
            key={Number(currentStreak) || 0}
            initial={{ scale: 0.9, opacity: 0.8 }}
            animate={{ scale: [1, 1.08, 1], opacity: 1 }}
            transition={{ duration: 0.6, type: 'spring', stiffness: 250, damping: 18 }}
            className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full text-xs bg-orange-50 text-orange-700 border border-orange-200 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-900/50 ${streakGlow ? 'ring-2 ring-orange-300/50 dark:ring-orange-400/40 shadow-[0_0_0_6px_rgba(251,146,60,0.15)] transition-shadow' : ''}`}
            data-tip="Current streak"
            aria-live="polite"
          >
            <motion.span
              initial={{ rotate: 0 }}
              animate={{ rotate: [0, -12, 12, -6, 0] }}
              transition={{ duration: 0.6 }}
              className="inline-flex"
            >
              <StreakIcon size={16} className="text-orange-600 dark:text-orange-400" />
            </motion.span>
            <span className="font-semibold tabular-nums">{Number(currentStreak) || 0}</span>
          </motion.div>
          <div className="relative" ref={profileMenuRef}>
            <button
              onClick={() => setShowProfileMenu((v) => !v)}
              className="inline-flex items-center justify-center rounded-full focus:outline-none focus:ring-2 focus:ring-slate-400/50 dark:focus:ring-slate-500/40 hover:ring-2 hover:ring-slate-200 dark:hover:ring-slate-700 transition-all min-w-[44px] min-h-[44px] active:scale-95"
              aria-haspopup="menu"
              aria-expanded={showProfileMenu}
              aria-label="Profile menu"
            >
              <Avatar user={user} />
            </button>
            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-56 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg rounded-lg p-2 z-50">
                <div className="px-2 py-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {user ? (
                    <span>
                      Signed in as <span className="font-medium text-slate-700 dark:text-slate-200">{user.displayName || user.email}</span>
                    </span>
                  ) : (
                    <span>Not signed in</span>
                  )}
                </div>
                <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    onOpenSettings && onOpenSettings();
                    setShowProfileMenu(false);
                  }}
                  className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
                >
                  <Settings size={16} /> Settings
                </button>
                <button type="button" onClick={toggleMode} className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2">
                  {mode === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                  {mode === 'dark' ? 'Light' : 'Dark'} Mode
                </button>
                <button
                  onClick={() => {
                    try { window.location.hash = '#help'; } catch {}
                    onOpenHelp && onOpenHelp();
                    setShowProfileMenu(false);
                  }}
                  className="w-full text-center px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
                >
                  <HelpCircle size={16} /> Help & Shortcuts
                </button>
                {canInstall && (
                  <button
                    onClick={() => {
                      onClickInstall();
                      setShowProfileMenu(false);
                    }}
                    className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
                  >
                    <InstallIcon size={16} /> Install App
                  </button>
                )}
                {!user && (
                  <button onClick={onSignInWithGoogle} className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2">
                    <UserIcon size={16} /> Sign in with Google
                  </button>
                )}
                {user && (
                  <button onClick={onSignOut} className="w-full text-left px-3 py-2 rounded hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2">
                    <UserIcon size={16} /> Sign out
                  </button>
                )}
                {user && deleteAllTasksEnabled && (
                  <>
                    <div className="h-px bg-slate-100 dark:bg-slate-800 my-1" />
                    <button
                      onClick={() => { onDeleteAllTasks && onDeleteAllTasks(); setShowProfileMenu(false); }}
                      className="w-full text-left px-3 py-2 rounded bg-red-50 hover:bg-red-100 dark:bg-red-950/30 dark:hover:bg-red-900/40 text-red-700 dark:text-red-300 inline-flex items-center gap-2"
                    >
                      Delete ALL tasks (cloud)
                    </button>
                  </>
                )}
              </div>
            )}
            </div>
          </div>
        </div>
    </header>
  );
}


