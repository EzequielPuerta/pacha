import { describe, expect, it } from 'vitest';
import { createPacha, provide } from '@pacha-cms/core';
import { memoryCollections } from '@pacha-cms/core/collections/memory';
import { demoAuth } from '../src/lib/server/plugins/demo-auth.js';
import { notesPlugin, EntrySystem } from '../src/lib/server/plugins/notes.js';

const setup = () =>
	createPacha({ plugins: [demoAuth, notesPlugin], collections: memoryCollections() });

describe('notes plugin', () => {
	it('requires demo-auth to be installed first', () => {
		expect(() => createPacha({ plugins: [notesPlugin], collections: memoryCollections() })).toThrow(
			/requires "demo-auth"/
		);
	});

	it('declares its permission and its menu entry', () => {
		const pacha = setup();
		expect(pacha.permissions().map((p) => p.key)).toEqual(['notes.entries.write']);
		expect(pacha.adminNav(() => false)).toEqual([]);
		expect(pacha.adminNav(() => true).map((i) => i.href)).toEqual(['/admin/notes']);
	});

	it('says where to pass the database when nobody did', () => {
		expect(() => createPacha({ plugins: [demoAuth, notesPlugin] })).toThrow(
			/System "notes.entries" needs collections and none were given/
		);
	});

	it("can be replaced with the host's own implementation of the same system", async () => {
		const mine = {
			list: async () => [],
			create: async () => {
				throw new Error('read only');
			},
			remove: async () => false
		};
		const pacha = createPacha({
			plugins: [demoAuth, notesPlugin],
			systems: [provide(EntrySystem, () => mine)]
		});
		expect(pacha.system(EntrySystem)).toBe(mine);
	});

	it('creates, lists (newest first) and removes', async () => {
		const notes = setup().system(EntrySystem);
		const first = await notes.create({ title: ' Primera ', body: 'a' });
		await new Promise((r) => setTimeout(r, 5));
		await notes.create({ title: 'Segunda', body: 'b' });
		expect((await notes.list()).map((n) => n.title)).toEqual(['Segunda', 'Primera']);
		expect(await notes.remove(first.id)).toBe(true);
		expect(await notes.remove(first.id)).toBe(false);
	});

	it('rejects a note without a title', async () => {
		await expect(setup().system(EntrySystem).create({ title: '  ', body: 'x' })).rejects.toThrow(
			/title/
		);
	});
});
