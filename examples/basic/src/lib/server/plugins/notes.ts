import {
	datetime,
	defineSchema,
	definePlugin,
	defineSystem,
	provide,
	text,
	uuid
} from './types.js';
import type { Collection, Infer } from './types.js';

/** The shape of a note, declared once: the `Note` type is inferred from it, and SQL databases get real columns from it. */
export const noteSchema = defineSchema({
	id: uuid(),
	title: text(),
	body: text(),
	createdAt: datetime()
});
export type Note = Infer<typeof noteSchema>;

/** What the notes system promises: the rest of the app gets it with `pacha.system(EntrySystem)`. This is the contract. */
export interface EntrySystem {
	list(): Promise<Note[]>;
	create(input: { title: string; body: string }): Promise<Note>;
	remove(id: string): Promise<boolean>;
}

/** The token, named like the contract: what other code asks for. It is `<plugin>.<system>`, and it is what lets someone replace the system with their own. */
export const EntrySystem = defineSystem<EntrySystem>('notes.entries');

/** How this plugin keeps notes: in a `Collection`, whichever database the host chose. */
export class EntrySystemImplementation implements EntrySystem {
	constructor(private readonly notes: Collection<Note>) {}

	list() {
		return this.notes.find({ orderBy: { field: 'createdAt', direction: 'desc' } });
	}

	async create({ title, body }: { title: string; body: string }) {
		if (!title.trim()) throw new Error('A note needs a title.');
		return this.notes.create({ title: title.trim(), body: body.trim(), createdAt: new Date() });
	}

	remove(id: string) {
		return this.notes.remove(id);
	}
}

/**
 * A plugin of our own, end to end. Its data lives in a `Collection`, but the plugin never says which database: it receives the
 * collection factory in `provide`, from `createPacha({ collections })`, so whoever installs it chooses. It also declares its
 * permission and its menu entry, and provides one system.
 */
export const notesPlugin = definePlugin({
	name: 'notes',
	requires: ['demo-auth'],
	permissions: [{ key: 'notes.entries.write', label: 'Write notes' }],
	adminNav: [
		{ label: 'Notes', href: '/admin/notes', permission: 'notes.entries.write', order: 10 }
	],
	systems: [
		provide(
			EntrySystem,
			({ collections }) =>
				new EntrySystemImplementation(
					collections('notes_entries', { schema: noteSchema, indexes: [{ fields: ['createdAt'] }] })
				)
		)
	]
});
