# Caldo Database Schema (Current)

## Overview

We use a flat, query-first schema to support fast daily/weekly/monthly views and future portability (e.g., swapping Firestore for MongoDB behind repository interfaces).

## Collections

- Tasks: `users/{uid}/tasks/{taskId}`
  - One document per task (no arrays). Optimized for range/equality queries.
  - Security and queries scoped per-user.

- Day notes: `users/{uid}/dayNotes/{dateKey}`
  - One document per day note (at most one note per day).
  - Shown in the app only on the Tasks/todo day flow (and via search), not in the Notes tab.

- Notes (collection id still `snippets`): `users/{uid}/snippets/{snippetId}`
  - Freeform notes backing the Notes tab (UI name: Notes). Not date-bound. No collection rename.

- Moments: `users/{uid}/moments/{momentId}`
  - Micro-blog entries with mood and category. Chronological timeline.

- Journals: `users/{uid}/journals/{journalId}`
  - Simple daily journal entries with notes, mood, and energy level.
  - One entry per day per user (`dateKey` + `ownerUid` uniqueness enforced in repository).

- Meta: `users/{uid}/meta/streakInfo`
  - Single document for streak data.

- Meta: `users/{uid}/meta/journalReminder`
  - Synced daily journal reminder preference (enabled + local time-of-day).
  - Notifications themselves are delivered locally on each device.

- Meta: `users/{uid}/meta/momentCategories`
  - Configurable moment categories for organization.

## Task document
```json
{
  "ownerUid": "<uid>",
  "title": "Task title",
  "notes": "Optional notes",
  "done": false,
  "priority": "low|medium|high",
  "subtasks": [ { "id": "...", "title": "...", "done": false, "createdAt": <timestamp> } ],

  // Denormalized keys for fast filters
  "dateKey": "YYYY-MM-DD",
  "monthKey": "YYYY-MM",
  "dueDate": <timestamp>,

  "createdAt": <timestamp>,
  "updatedAt": <timestamp>
}
```

Notes:
- `dueDate` is used for range queries.
- `dateKey`/`monthKey` enable simple equality filters.
- `ownerUid` is stored for integrity and future collection-group use.
- `subtasks` are embedded for simplicity (not independently queried).

## Day note document
```json
{
  "ownerUid": "<uid>",
  "dateKey": "YYYY-MM-DD",
  "content": "Note content",
  "updatedAt": <timestamp>
}
```

## Note document (Firestore collection: `snippets`)
```json
{
  "ownerUid": "<uid>",
  "title": "Untitled note",
  "content": "Markdown/code content",
  "tags": ["api", "json"],
  "language": "js|null",
  "pinned": false,
  "archived": false,
  "copyCount": 0,
  "lastCopiedAt": <timestamp|null>,
  "createdAt": <timestamp>,
  "updatedAt": <timestamp>
}
```

## Moment document
```json
{
  "ownerUid": "<uid>",
  "content": "What's on your mind...",
  "mood": "happy|sad|tired|frustrated|excited|calm|anxious|motivated|thoughtful|grateful",
  "category": "personal|work|health|learning|social|creative",
  "editCount": 0,
  "createdAt": <timestamp>,
  "updatedAt": <timestamp>
}
```

## Journal document
```json
{
  "ownerUid": "<uid>",
  "title": "Journal title",
  "content": "Journal notes",
  "mood": "happy|calm|grateful|tired|anxious|frustrated|null",
  "energyLevel": 1-5,
  "dateKey": "YYYY-MM-DD",
  "createdAt": <timestamp>,
  "updatedAt": <timestamp>
}
```

## Moment Categories document
Path: `users/{uid}/meta/momentCategories`
```json
{
  "categories": [
    { "id": "personal", "name": "Personal" },
    { "id": "work", "name": "Work" },
    { "id": "health", "name": "Health" },
    { "id": "learning", "name": "Learning" },
    { "id": "social", "name": "Social" },
    { "id": "creative", "name": "Creative" }
  ],
  "ownerUid": "<uid>",
  "updatedAt": <timestamp>
}
```

## Meta (streak)
Path: `users/{uid}/meta/streakInfo`
```json
{
  "current": 0,
  "longest": 0,
  "lastEarnedDateKey": "YYYY-MM-DD|null",
  "updatedAt": <timestamp>
}
```

## Meta (journal reminder)
Path: `users/{uid}/meta/journalReminder`
```json
{
  "ownerUid": "<uid>",
  "enabled": true,
  "hour": 18,
  "minute": 0,
  "updatedAt": <timestamp>
}
```

Notes:
- `hour`/`minute` are interpreted in each device's local timezone.
- Delivery uses the browser Notification API on that device; config syncs via Firestore.

## Common queries

- Daily tasks:
```js
tasks.where('ownerUid','==',uid).where('dateKey','==',dateKey)
```

- Monthly tasks (preferred):
```js
tasks.where('ownerUid','==',uid)
     .where('dueDate','>=',monthStart)
     .where('dueDate','<',nextMonthStart)
```

- Monthly notes:
```js
dayNotes.where('ownerUid','==',uid)
        .where('dateKey','>=',"YYYY-MM-01")
        .where('dateKey','<',"YYYY-(MM+1)-01")
```

## Indexes

- Composite: `users/{uid}/tasks` on `(ownerUid ASC, dueDate ASC)`
- Composite: `users/{uid}/journals` on `(ownerUid ASC, updatedAt DESC)` for recent journal listing.
- Optionally, composite on `(ownerUid ASC, monthKey ASC)` if you prefer equality over range (not required).

## Security rules

The Firebase console is the live copy. Publishing the rules below is required for an edit link to save: a visitor who is not the owner is currently denied, so their changes never reach the shared note or the owner's notes. Merge this with the live rules rather than deleting matches that are not listed here (for example `habbits`).

```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {

    // Tasks
    match /users/{userId}/tasks/{taskId} {
      allow read: if request.auth != null && request.auth.uid == userId;

      // Create requires correct owner
      allow create: if request.auth != null
                    && request.auth.uid == userId
                    && request.resource.data.ownerUid == userId;

      // Update forbids changing ownerUid
      allow update: if request.auth != null
                    && request.auth.uid == userId
                    && resource.data.ownerUid == userId
                    && request.resource.data.ownerUid == userId;

      // Delete requires ownership
      allow delete: if request.auth != null
                    && request.auth.uid == userId
                    && resource.data.ownerUid == userId;
    }

    // Day notes
    match /users/{userId}/dayNotes/{dateKey} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow create, update: if request.auth != null
                            && request.auth.uid == userId
                            && (resource == null || resource.data.ownerUid == userId)
                            && request.resource.data.ownerUid == userId;
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    // Snippets (Notes). A public note can be read by its link.
    // When allowWrite is on, the edit link may change title and content only.
    match /users/{userId}/snippets/{snippetId} {
      allow get: if (request.auth != null && request.auth.uid == userId)
                 || resource.data.isPublic == true;
      allow list: if request.auth != null && request.auth.uid == userId;
      allow create: if request.auth != null
                    && request.auth.uid == userId
                    && request.resource.data.ownerUid == userId;
      allow update: if (request.auth != null
                        && request.auth.uid == userId
                        && resource.data.ownerUid == userId
                        && request.resource.data.ownerUid == userId)
                    || (resource.data.isPublic == true
                        && resource.data.allowWrite == true
                        && request.resource.data.editToken == resource.data.editToken
                        && request.resource.data.ownerUid == resource.data.ownerUid
                        && request.resource.data.allowWrite == resource.data.allowWrite
                        && request.resource.data.isPublic == resource.data.isPublic
                        && request.resource.data.publicSlug == resource.data.publicSlug
                        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['title', 'content', 'updatedAt']));
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    // Public note mirror. Anyone with the link can read.
    // The owner can create, update, and delete. An edit link can update the
    // text only while allowWrite is true, and cannot change who owns it.
    match /publicSnippets/{slug} {
      allow read: if true;
      allow create: if request.auth != null
                    && request.auth.uid == request.resource.data.ownerUid;
      allow update: if request.resource.data.ownerUid == resource.data.ownerUid
                    && request.resource.data.snippetId == resource.data.snippetId
                    && request.resource.data.editToken == resource.data.editToken
                    && (
                      (request.auth != null && request.auth.uid == resource.data.ownerUid)
                      || (resource.data.allowWrite == true
                          && request.resource.data.allowWrite == true)
                    );
      allow delete: if request.auth != null
                    && request.auth.uid == resource.data.ownerUid;
    }

    // Moments
    match /users/{userId}/moments/{momentId} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow create: if request.auth != null
                    && request.auth.uid == userId
                    && request.resource.data.ownerUid == userId;
      allow update: if request.auth != null
                    && request.auth.uid == userId
                    && resource.data.ownerUid == userId
                    && request.resource.data.ownerUid == userId;
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    // Journals
    match /users/{userId}/journals/{journalId} {
      allow read: if request.auth != null && request.auth.uid == userId;
      allow create: if request.auth != null
                    && request.auth.uid == userId
                    && request.resource.data.ownerUid == userId;
      allow update: if request.auth != null
                    && request.auth.uid == userId
                    && resource.data.ownerUid == userId
                    && request.resource.data.ownerUid == userId;
      allow delete: if request.auth != null && request.auth.uid == userId;
    }

    // Meta (streak)
    match /users/{userId}/meta/{docId} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }
  }
}
```

## App integration (current)

- Repositories
  - `TaskRepository` (flat tasks API)
  - `DayNoteRepository` (day notes API)
  - `JournalRepository` (daily journals with notes, mood, and energy)
- Month view: one tasks range query + one notes range query, merged client-side by `dateKey`.
- Day view: equality by `dateKey` + single note doc.

## Migration

No migration required (development phase). Old nested per-day schema is removed from the app code. New writes go only to `tasks` and `dayNotes`.

## Future enhancements

- Recurring tasks: add `recurrence` on task series, materialize instances with `dueDate`.
- Tags and filters: store `tags: string[]`, add composite indexes on `(ownerUid, tags)` if needed (or query client-side for small sets).
- External search: integrate Algolia/Meili for full-text across large datasets.

