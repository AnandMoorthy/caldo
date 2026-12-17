import { db, firebase } from '../../firebase';
import { foldPublicEdits, preferNewerNote, publicEditShouldReplace } from '../../utils/sharedNoteSync';

export class SnippetRepository {
  constructor(userId) {
    this.userId = userId;
  }

  snippetsRef() {
    return db.collection('users').doc(this.userId).collection('snippets');
  }

  publicSnippetsRef() {
    return db.collection('publicSnippets');
  }

  // Simple helpers to generate public slug and edit token
  generateSlug(length = 8) {
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let out = '';
    for (let i = 0; i < length; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return out;
  }

  generateToken(length = 24) {
    const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let out = '';
    for (let i = 0; i < length; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
    return out;
  }

  async listSnippets({ includeArchived = false, tag = null, limit = 200 } = {}) {
    // Fetch and filter client-side; used for initial cache or small lists
    const q = this.snippetsRef().where('ownerUid', '==', this.userId).limit(limit);
    const snap = await q.get();
    const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    return items.filter(s => (includeArchived ? true : !s.archived) && (tag ? Array.isArray(s.tags) && s.tags.includes(tag) : true));
  }

  // Paginate through every note/snippet (including archived) for full data export.
  // Equality-only query (no orderBy) so we only need the automatic single-field index.
  async listAllSnippets({ pageSize = 200 } = {}) {
    const items = [];
    let lastDoc = null;
    while (true) {
      let q = this.snippetsRef().where('ownerUid', '==', this.userId).limit(pageSize);
      if (lastDoc) q = q.startAfter(lastDoc);
      const snap = await q.get();
      if (snap.empty) break;
      items.push(...snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      lastDoc = snap.docs[snap.docs.length - 1];
      if (snap.docs.length < pageSize) break;
    }
    return items;
  }

  async createSnippet({ id = null, title, content = '', tags = [], language = null, pinned = false, archived = false, createdAt = null } = {}) {
    const docRef = id ? this.snippetsRef().doc(String(id)) : this.snippetsRef().doc();
    const payload = {
      ownerUid: this.userId,
      title: (title || 'Untitled note').trim(),
      content: String(content || ''),
      tags: Array.isArray(tags) ? tags : [],
      language: language || null,
      pinned: !!pinned,
      archived: !!archived,
      copyCount: 0,
      lastCopiedAt: null,
      createdAt: createdAt || firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    };
    const sanitized = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
    await docRef.set(sanitized, { merge: true });
    return { id: docRef.id, ...sanitized };
  }

  // Upsert a full note document (used when uploading local-first notes after sign-in).
  async upsertSnippet(snippet) {
    if (!snippet?.id) throw new Error('snippet.id is required');
    const payload = {
      ownerUid: this.userId,
      title: (snippet.title || 'Untitled note').trim(),
      content: String(snippet.content || ''),
      tags: Array.isArray(snippet.tags) ? snippet.tags : [],
      language: snippet.language || null,
      pinned: !!snippet.pinned,
      archived: !!snippet.archived,
      copyCount: Number(snippet.copyCount) || 0,
      lastCopiedAt: snippet.lastCopiedAt || null,
      isPublic: !!snippet.isPublic,
      publicSlug: snippet.publicSlug || null,
      allowWrite: !!snippet.allowWrite,
      editToken: snippet.editToken || null,
      createdAt: snippet.createdAt || firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    };
    const sanitized = Object.fromEntries(Object.entries(payload).filter(([, v]) => v !== undefined));
    await this.snippetsRef().doc(String(snippet.id)).set(sanitized, { merge: true });
    try {
      await this.writePublicMirror(snippet.id, { ...snippet, ...sanitized, ownerUid: this.userId });
    } catch (err) {
      console.error('Failed to update shared note', snippet.id, err);
    }
    return { id: snippet.id, ...sanitized };
  }

  async updateSnippet(snippetId, partial) {
    const touchesBody = Object.prototype.hasOwnProperty.call(partial || {}, 'title')
      || Object.prototype.hasOwnProperty.call(partial || {}, 'content');
    const sanitized = { ...partial, updatedAt: firebase.firestore.FieldValue.serverTimestamp() };
    await this.snippetsRef().doc(snippetId).set(sanitized, { merge: true });

    // Mirror to public doc if snippet is public and we changed public fields
    try {
      const snap = await this.snippetsRef().doc(snippetId).get();
      const data = snap.exists ? snap.data() : null;
      if (data && data.isPublic && data.publicSlug) {
        if (!touchesBody) {
          const pub = await this.getPublicSnippet(data.publicSlug);
          if (pub && publicEditShouldReplace(data, pub)) {
            data.title = pub.title || data.title;
            data.content = String(pub.content || '');
            await this.applyPublicContent({ id: snippetId, title: data.title, content: data.content });
          }
        }
        await this.writePublicMirror(snippetId, data);
      }
    } catch {}
  }

  async writePublicMirror(snippetId, data) {
    if (!data?.isPublic || !data?.publicSlug) return;
    const cu = firebase.auth && firebase.auth().currentUser;
    const mirror = {
      ownerUid: data.ownerUid || this.userId,
      snippetId,
      title: data.title || 'Untitled note',
      content: String(data.content || ''),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      allowWrite: !!data.allowWrite,
      ownerName: cu?.displayName || data.ownerName || null,
      ownerPhotoURL: cu?.photoURL || data.ownerPhotoURL || null,
    };
    if (data.editToken) mirror.editToken = data.editToken;
    await this.publicSnippetsRef().doc(String(data.publicSlug)).set(mirror, { merge: true });
  }

  // Copy a newer shared edit into the owner's private note without writing the public doc again.
  async applyPublicContent(snippet) {
    if (!snippet?.id) return;
    await this.snippetsRef().doc(String(snippet.id)).set({
      title: snippet.title || 'Untitled note',
      content: String(snippet.content || ''),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  /**
   * Save from an edit link. The public doc is the shared copy. The private note
   * is updated too when the rules allow it (the owner, or a shared editor).
   */
  async saveSharedEdit({ slug, ownerUid, snippetId, editToken, title, content }) {
    const nextTitle = (title || 'Untitled note').trim();
    const nextContent = String(content || '');
    await this.publicSnippetsRef().doc(String(slug)).set({
      ownerUid,
      snippetId,
      allowWrite: true,
      editToken: editToken || null,
      title: nextTitle,
      content: nextContent,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    if (!ownerUid || !snippetId) return { privateSaved: false };
    try {
      await db.collection('users').doc(String(ownerUid)).collection('snippets').doc(String(snippetId)).set({
        title: nextTitle,
        content: nextContent,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      return { privateSaved: true };
    } catch (err) {
      console.warn('Shared edit saved publicly; owner note will catch up on next open', err);
      return { privateSaved: false };
    }
  }

  async overlayPublicEdits(snippets) {
    let edits = [];
    try {
      const snap = await this.publicSnippetsRef().where('ownerUid', '==', this.userId).get();
      edits = snap.docs.map((d) => ({ ...(d.data() || {}), publicSlug: d.id, snippetId: d.data()?.snippetId }));
    } catch (err) {
      console.error('Failed to read shared notes', err);
      return Array.isArray(snippets) ? snippets : [];
    }
    const folded = foldPublicEdits(snippets, edits);
    await Promise.all(folded.adopted.map((item) => this.applyPublicContent(item).catch((err) => {
      console.error('Failed to store shared edit', item?.id, err);
    })));
    return folded.items;
  }

  subscribeOwnerPublicEdits(onEdits) {
    return this.publicSnippetsRef().where('ownerUid', '==', this.userId).onSnapshot((snap) => {
      const edits = snap.docs.map((d) => {
        const data = d.data() || {};
        return {
          snippetId: data.snippetId,
          title: data.title,
          content: data.content,
          updatedAt: data.updatedAt,
          allowWrite: data.allowWrite,
          editToken: data.editToken,
          publicSlug: d.id,
        };
      });
      onEdits(edits);
    }, (err) => {
      console.error('Shared note listener failed', err);
    });
  }

  watchPublicSnippet(slug, onChange) {
    if (!slug) return () => {};
    return this.publicSnippetsRef().doc(String(slug)).onSnapshot((snap) => {
      if (!snap.exists) {
        onChange(null);
        return;
      }
      onChange({ id: snap.id, publicSlug: snap.id, ...(snap.data() || {}) });
    }, (err) => {
      console.error('Shared note watch failed', err);
      onChange(null);
    });
  }

  async resolveSnippet(local) {
    let current = local || null;
    if (local?.id && this.userId && this.userId !== '__public__') {
      try {
        const cloud = await this.getSnippet(local.id);
        current = preferNewerNote(current, cloud);
      } catch {}
    }
    if (current?.isPublic && current.publicSlug) {
      try {
        const pub = await this.getPublicSnippet(current.publicSlug);
        if (pub && publicEditShouldReplace(current, pub)) {
          current = {
            ...current,
            title: pub.title || current.title,
            content: String(pub.content || ''),
            updatedAt: pub.updatedAt || current.updatedAt,
          };
          if (this.userId && this.userId !== '__public__') {
            this.applyPublicContent(current).catch((err) => {
              console.error('Failed to store shared edit', current?.id, err);
            });
          }
        }
      } catch {}
    }
    return current;
  }

  async deleteSnippet(snippetId) {
    console.log('Repository: Deleting snippet', snippetId);
    try {
      await this.snippetsRef().doc(snippetId).delete();
      console.log('Repository: Snippet deleted successfully', snippetId);
    } catch (error) {
      console.error('Repository: Failed to delete snippet', snippetId, error);
      throw error;
    }
  }

  async incrementCopyCount(snippetId) {
    const ref = this.snippetsRef().doc(snippetId);
    await ref.set({
      copyCount: firebase.firestore.FieldValue.increment(1),
      lastCopiedAt: firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  }

  async getSnippet(snippetId) {
    const doc = await this.snippetsRef().doc(snippetId).get();
    return doc.exists ? { id: doc.id, ...doc.data() } : null;
  }

  async getPublicSnippet(publicSlug) {
    const doc = await this.publicSnippetsRef().doc(String(publicSlug)).get();
    return doc.exists ? { id: doc.id, ...doc.data() } : null;
  }

  async publishSnippet(snippetId) {
    const snap = await this.snippetsRef().doc(snippetId).get();
    if (!snap.exists) throw new Error('Snippet not found');
    const data = snap.data();
    const slug = data.publicSlug || this.generateSlug(8);
    const ownerUid = this.userId;
    const cu = firebase.auth && firebase.auth().currentUser;
    const ownerName = cu?.displayName || null;
    const ownerPhotoURL = cu?.photoURL || null;

    // Update private doc
    await this.snippetsRef().doc(snippetId).set({
      isPublic: true,
      publicSlug: slug,
      publicAt: firebase.firestore.FieldValue.serverTimestamp(),
      allowWrite: !!data.allowWrite || false,
      editToken: data.editToken || null,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    // Create/Update mirror
    const mirror = {
      ownerUid,
      snippetId,
      title: data.title || 'Untitled note',
      content: String(data.content || ''),
      createdAt: data.createdAt || firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      allowWrite: !!data.allowWrite || false,
      editToken: data.editToken || null,
      ownerName,
      ownerPhotoURL,
    };
    await this.publicSnippetsRef().doc(String(slug)).set(mirror, { merge: true });

    return { publicSlug: slug };
  }

  async unpublishSnippet(snippetId) {
    const snap = await this.snippetsRef().doc(snippetId).get();
    if (!snap.exists) return;
    const data = snap.data();
    const slug = data.publicSlug;
    // Update private
    await this.snippetsRef().doc(snippetId).set({
      isPublic: false,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    // Delete mirror if present
    if (slug) {
      try { await this.publicSnippetsRef().doc(String(slug)).delete(); } catch {}
    }
  }

  async enablePublicWrite(snippetId) {
    const snap = await this.snippetsRef().doc(snippetId).get();
    if (!snap.exists) throw new Error('Snippet not found');
    const data = snap.data();
    const slug = data.publicSlug || this.generateSlug(8);
    const token = data.editToken || this.generateToken(24);
    const cu = firebase.auth && firebase.auth().currentUser;
    const ownerName = cu?.displayName || data.ownerName || null;
    const ownerPhotoURL = cu?.photoURL || data.ownerPhotoURL || null;

    // Ensure snippet is public
    await this.snippetsRef().doc(snippetId).set({
      isPublic: true,
      publicSlug: slug,
      allowWrite: true,
      editToken: token,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });

    // Mirror update
    const mirror = {
      ownerUid: this.userId,
      snippetId,
      title: data.title || 'Untitled note',
      content: String(data.content || ''),
      createdAt: data.createdAt || firebase.firestore.FieldValue.serverTimestamp(),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      allowWrite: true,
      editToken: token,
      ownerName,
      ownerPhotoURL,
    };
    await this.publicSnippetsRef().doc(String(slug)).set(mirror, { merge: true });

    return { publicSlug: slug, editToken: token };
  }

  async disablePublicWrite(snippetId) {
    const snap = await this.snippetsRef().doc(snippetId).get();
    if (!snap.exists) return;
    const data = snap.data();
    const slug = data.publicSlug;
    await this.snippetsRef().doc(snippetId).set({
      allowWrite: false,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
    if (slug) {
      await this.publicSnippetsRef().doc(String(slug)).set({ allowWrite: false, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
    }
  }

  // Paginated listing with pinned-first ordering: we execute two queries for pinned/unpinned
  async listSnippetsPage({ limit = 20, startAfterPinnedCursor = null, startAfterUnpinnedCursor = null } = {}) {
    const pinnedQBase = this.snippetsRef()
      .where('ownerUid', '==', this.userId)
      .where('archived', '==', false)
      .where('pinned', '==', true)
      .orderBy('updatedAt', 'desc')
      .orderBy(firebase.firestore.FieldPath.documentId())
      .limit(limit);
    const unpinnedQBase = this.snippetsRef()
      .where('ownerUid', '==', this.userId)
      .where('archived', '==', false)
      .where('pinned', '==', false)
      .orderBy('updatedAt', 'desc')
      .orderBy(firebase.firestore.FieldPath.documentId())
      .limit(limit);

    const pinnedQ = startAfterPinnedCursor && startAfterPinnedCursor.updatedAt && startAfterPinnedCursor.id
      ? pinnedQBase.startAfter(startAfterPinnedCursor.updatedAt, startAfterPinnedCursor.id)
      : pinnedQBase;
    const unpinnedQ = startAfterUnpinnedCursor && startAfterUnpinnedCursor.updatedAt && startAfterUnpinnedCursor.id
      ? unpinnedQBase.startAfter(startAfterUnpinnedCursor.updatedAt, startAfterUnpinnedCursor.id)
      : unpinnedQBase;

    const [pSnap, uSnap] = await Promise.all([pinnedQ.get(), unpinnedQ.get()]);

    const pinnedItems = pSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const unpinnedItems = uSnap.docs.map(d => ({ id: d.id, ...d.data() }));

    const nextPinned = pSnap.docs.length ? { updatedAt: pSnap.docs[pSnap.docs.length - 1].get('updatedAt') || null, id: pSnap.docs[pSnap.docs.length - 1].id } : null;
    const nextUnpinned = uSnap.docs.length ? { updatedAt: uSnap.docs[uSnap.docs.length - 1].get('updatedAt') || null, id: uSnap.docs[uSnap.docs.length - 1].id } : null;

    // Merge maintaining pinned first ordering
    const items = [...pinnedItems, ...unpinnedItems];
    return { items, nextPinnedCursor: nextPinned, nextUnpinnedCursor: nextUnpinned };
  }
}

export const createSnippetRepository = (userId) => new SnippetRepository(userId);


