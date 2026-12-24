import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion } from 'framer-motion';
import { Loader2, Plus } from 'lucide-react';
import PageSectionHeader from './PageSectionHeader.jsx';
import { createMomentRepository } from '../services/repositories/momentRepository';
import { generateId } from '../utils/uid';
import {
  loadMomentCategories,
  saveMomentCategories,
} from '../utils/storage';
import MomentCard from './MomentCard';
import AddMoment from './AddMoment';

const DEFAULT_CATEGORIES = [
  { id: 'personal', name: 'Personal' },
  { id: 'work', name: 'Work' },
  { id: 'health', name: 'Health' },
  { id: 'learning', name: 'Learning' },
  { id: 'social', name: 'Social' },
  { id: 'creative', name: 'Creative' },
];

function readLocalCategories() {
  const stored = loadMomentCategories();
  return stored.length ? stored : DEFAULT_CATEGORIES;
}

export default function MomentsPage({ user, onMomentsChanged, initialMoments = [], wallPinnedIds = null, onToggleWallPin = null }) {
  const seeded = Array.isArray(initialMoments) ? initialMoments : [];
  const [moments, setMoments] = useState(seeded);
  const [categories, setCategories] = useState(readLocalCategories);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);

  const momentRepoRef = useRef(null);

  useEffect(() => {
    setMoments(Array.isArray(initialMoments) ? initialMoments : []);
  }, [initialMoments]);

  useEffect(() => {
    if (!user?.uid) {
      momentRepoRef.current = null;
      setCategories(readLocalCategories());
      setLoading(false);
      return;
    }

    momentRepoRef.current = createMomentRepository(user.uid);

    let mounted = true;
    (async () => {
      try {
        const categoriesData = await momentRepoRef.current.getCategories();
        if (!mounted) return;
        const next = Array.isArray(categoriesData) && categoriesData.length
          ? categoriesData
          : DEFAULT_CATEGORIES;
        setCategories(next);
        try { saveMomentCategories(next); } catch {}
      } catch (categoryErr) {
        console.warn('Error loading categories:', categoryErr);
        if (mounted) setCategories(readLocalCategories());
      }
    })();

    return () => {
      mounted = false;
    };
  }, [user?.uid]);

  const publishMoments = useCallback((next) => {
    setMoments(next);
    onMomentsChanged?.(next);
  }, [onMomentsChanged]);

  const handleSaveMoment = async (momentData) => {
    const now = new Date().toISOString();
    const newMoment = {
      id: generateId(),
      ...momentData,
      createdAt: now,
      updatedAt: now,
      editCount: 0,
    };

    const updatedMoments = [newMoment, ...moments];
    publishMoments(updatedMoments);

    if (!user?.uid || !momentRepoRef.current) return;

    try {
      setSaving(true);
      setError(null);
      await momentRepoRef.current.saveMoment(newMoment);
    } catch (err) {
      console.error('Error saving moment:', err);
      setError('Saved locally. Cloud sync failed — will retry when you are back online.');
    } finally {
      setSaving(false);
    }
  };

  const handleEditMoment = (momentId) => {
    setEditingId(momentId);
  };

  const handleSaveEdit = async (momentId, updates) => {
    const originalMoment = moments.find(m => m.id === momentId);
    if (!originalMoment) return;

    if ((originalMoment.editCount || 0) >= 1) {
      setError('This moment has already been edited and cannot be modified again.');
      return;
    }

    const updatedMoment = {
      ...originalMoment,
      ...updates,
      editCount: (originalMoment.editCount || 0) + 1,
      updatedAt: new Date().toISOString(),
    };

    const updatedMoments = moments.map(moment =>
      moment.id === momentId ? updatedMoment : moment
    );
    publishMoments(updatedMoments);
    setEditingId(null);

    if (!momentRepoRef.current || !user?.uid) return;

    try {
      setSaving(true);
      setError(null);
      await momentRepoRef.current.updateMoment(momentId, updates);
    } catch (err) {
      console.error('Error updating moment:', err);
      if (err.message.includes('already been edited')) {
        setError('This moment has already been edited and cannot be modified again.');
      } else {
        setError('Saved locally. Cloud sync failed — will retry when you are back online.');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
  };

  const handleDeleteMoment = async (momentId) => {
    const momentToDelete = moments.find(m => m.id === momentId);
    if (!momentToDelete) return;

    const updatedMoments = moments.filter(moment => moment.id !== momentId);
    publishMoments(updatedMoments);

    if (!momentRepoRef.current || !user?.uid) return;

    try {
      setSaving(true);
      setError(null);
      await momentRepoRef.current.deleteMoment(momentId);
    } catch (err) {
      console.error('Error deleting moment:', err);
      setError('Removed locally. Cloud sync failed — will retry when you are back online.');
    } finally {
      setSaving(false);
    }
  };

  const handleCategoriesChange = async (newCategories) => {
    setCategories(newCategories);
    try { saveMomentCategories(newCategories); } catch {}

    if (!momentRepoRef.current || !user?.uid) return;

    try {
      setSaving(true);
      setError(null);
      await momentRepoRef.current.saveCategories(newCategories);
    } catch (err) {
      console.error('Error saving categories:', err);
      setError('Categories saved locally. Cloud sync failed.');
    } finally {
      setSaving(false);
    }
  };

  const momentCountLabel = loading
    ? "Loading"
    : moments.length === 1
      ? "1 moment"
      : `${moments.length} moments`;

  return (
    <main className="grid grid-cols-1 gap-4 sm:gap-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl shadow p-4 border border-transparent dark:border-slate-800">
        <PageSectionHeader
          eyebrow={momentCountLabel}
          title="Moments"
          actions={
            <button
              type="button"
              onClick={() => setAdding(true)}
              disabled={loading}
              className="shrink-0 inline-flex items-center justify-center gap-1 h-9 px-3 text-xs rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-60 touch-manipulation"
            >
              {loading && moments.length === 0 ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
              <span>New</span>
            </button>
          }
        />

      {error && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg p-3"
        >
          <p className="text-red-800 dark:text-red-200 text-sm">{error}</p>
          <button
            type="button"
            onClick={() => setError(null)}
            className="mt-1.5 text-red-600 dark:text-red-400 hover:text-red-800 dark:hover:text-red-200 text-sm underline"
          >
            Dismiss
          </button>
        </motion.div>
      )}

      {loading && moments.length === 0 ? (
        <div className="p-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
          <Loader2 size={16} className="animate-spin" />
          Loading moments...
        </div>
      ) : (
        <div className="space-y-3">
          <AddMoment
            expanded={adding}
            onSave={(data) => {
              handleSaveMoment(data);
              setAdding(false);
            }}
            onCancel={() => setAdding(false)}
            categories={categories}
            onCategoriesChange={handleCategoriesChange}
            maxLength={280}
          />

          {moments.length === 0 && !adding ? (
            <div className="p-3 text-sm text-slate-500 dark:text-slate-400">
              No moments yet. Tap New to add your first moment.
              {!user ? " Moments stay on this device until you sign in." : ""}
            </div>
          ) : (
            moments.map((moment) => (
              <MomentCard
                key={moment.id}
                moment={moment}
                categories={categories}
                isEditing={editingId === moment.id}
                onEdit={handleEditMoment}
                onDelete={handleDeleteMoment}
                onSaveEdit={(updates) => handleSaveEdit(moment.id, updates)}
                onCancelEdit={handleCancelEdit}
                wallPinned={!!(wallPinnedIds && wallPinnedIds.has && wallPinnedIds.has(`moment:${moment.id}`))}
                onToggleWallPin={onToggleWallPin}
              />
            ))
          )}
        </div>
      )}
      </div>

      {saving && (
        <div className="fixed right-3 z-[55] bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 px-3 py-2 rounded-lg shadow-lg" style={{ bottom: 'calc(var(--content-pb) + 0.5rem)' }}>
          <div className="flex items-center gap-2">
            <Loader2 size={16} className="animate-spin" />
            <span className="text-sm">Saving...</span>
          </div>
        </div>
      )}
    </main>
  );
}
