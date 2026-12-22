import { createPacha } from '@pacha-cms/core';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { demoAuth } from './plugins/demo-auth.js';
import { inspector } from './plugins/inspector.js';
import { notesPlugin, EntrySystem } from './plugins/notes.js';

/**
 * Where the data lives. Changing this line is enough to move it to another database:
 *   import { sqliteCollections } from '@pacha-cms/adapter-sqlite';     const collections = sqliteCollections(db);
 *   import { mongooseCollections } from '@pacha-cms/adapter-mongoose'; const collections = mongooseCollections(mongoose);
 */
const collections = memoryCollections();

export const pacha = createPacha({
	// Order matters: `demo-auth` goes first because `notes` needs it.
	plugins: [demoAuth, notesPlugin, inspector],
	collections
});

export const notes = pacha.system(EntrySystem);
