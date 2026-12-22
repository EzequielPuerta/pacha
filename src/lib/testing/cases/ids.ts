import { describe, expect, it } from 'vitest';
import {
	defineSchema,
	integer,
	SchemaError,
	text,
	UniqueViolationError,
	uuid
} from '../../collections/core/index.js';
import type { CollectionOptions } from '../../collections/core/index.js';
import type { Open } from '../shared/items.js';

/** The id: a key the database names differently, and uuid ids. */
export function idCases(open: Open): void {
	describe('a key the database calls something else', () => {
		// Entities keep saying `id`; only the database says `code`. Every adapter must make that invisible.
		const legacy = defineSchema({ id: uuid(), title: text(), n: integer({ optional: true }) });
		const openKeyed = (extra: Partial<CollectionOptions> = {}) =>
			open({ schema: legacy, key: 'code', ...extra });

		it('stores, reads, replaces and removes by id, and entities never show the other name', async () => {
			const c = await openKeyed();
			const a = await c.create({ title: 'A' });
			expect(Object.keys(a).sort()).toEqual(['id', 'title']);
			expect(await c.get(a.id)).toEqual(a);
			await c.put({ ...a, title: 'A2', n: 1 });
			expect(await c.get(a.id)).toEqual({ id: a.id, title: 'A2', n: 1 });
			expect(await c.count()).toBe(1);
			expect(await c.remove(a.id)).toBe(true);
			expect(await c.get(a.id)).toBeNull();
			expect(await c.remove(a.id)).toBe(false);
		});
		it('insert refuses an id that exists, and put keeps one entity per id', async () => {
			const c = await openKeyed();
			const id = crypto.randomUUID();
			await c.insert({ id, title: 'A' });
			await expect(c.insert({ id, title: 'again' })).rejects.toBeInstanceOf(UniqueViolationError);
			await c.put({ id, title: 'B' });
			expect((await c.find()).map((e) => e.title)).toEqual(['B']);
		});
		it('finds, filters, orders and counts by id as if nothing were different', async () => {
			const c = await openKeyed();
			const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()].sort();
			for (const [i, id] of ids.entries()) await c.insert({ id, title: `T${i}`, n: i });
			expect((await c.find({ where: { id: ids[1] } })).map((e) => e.title)).toEqual(['T1']);
			expect(
				(
					await c.find({
						where: { id: { in: [ids[0], ids[2]] } },
						orderBy: { field: 'id', direction: 'desc' }
					})
				).map((e) => e.id)
			).toEqual([ids[2], ids[0]]);
			expect(await c.count({ id: { gte: ids[1] } })).toBe(2);
			expect((await c.find({ orderBy: { field: 'id' } })).map((e) => e.id)).toEqual(ids);
		});
		it('does not let a query name the database’s key: the schema says id', async () => {
			const c = await openKeyed();
			await expect(c.find({ where: { code: 'x' } })).rejects.toBeInstanceOf(SchemaError);
			await expect(c.find({ orderBy: { field: 'code' } })).rejects.toBeInstanceOf(SchemaError);
		});
		it('keeps unique indexes and an index on the key working', async () => {
			const c = await openKeyed({
				indexes: [{ fields: ['id'] }, { fields: ['title'], unique: true }]
			});
			await c.create({ title: 'A' });
			await expect(c.create({ title: 'A' })).rejects.toBeInstanceOf(UniqueViolationError);
		});
		it('refuses a name that is another field or not an identifier', async () => {
			await expect(Promise.resolve().then(() => openKeyed({ key: 'title' }))).rejects.toThrow(
				/already has a field/
			);
			await expect(Promise.resolve().then(() => openKeyed({ key: 'a b' }))).rejects.toThrow(
				/invalid key name/
			);
		});
	});

	describe('uuid ids', () => {
		const ours = defineSchema({ id: uuid(), title: text(), ownerId: uuid({ nullable: true }) });
		const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

		it('create makes the id, stores the entity and gives it back', async () => {
			const c = await open({ schema: ours });
			const made = await c.create({ title: 'A', ownerId: null });
			expect(made.id).toMatch(UUID);
			expect(await c.get(made.id)).toEqual(made);
			const other = await c.create({ title: 'B', ownerId: null });
			expect(other.id).not.toBe(made.id);
			expect(await c.count()).toBe(2);
		});
		it('a uuid field refuses anything that is not one, and keeps the same string it was given', async () => {
			const c = await open({ schema: ours });
			const id = crypto.randomUUID();
			await c.put({ id, title: 'A', ownerId: id });
			expect(await c.get(id)).toEqual({ id, title: 'A', ownerId: id });
			await expect(c.put({ id: 'not-a-uuid', title: 'A', ownerId: null })).rejects.toBeInstanceOf(
				SchemaError
			);
			await expect(c.put({ id, title: 'A', ownerId: 'x' })).rejects.toBeInstanceOf(SchemaError);
			await expect(c.insert({ id: 7, title: 'A', ownerId: null } as never)).rejects.toBeInstanceOf(
				SchemaError
			);
		});
		it('finds by a uuid like by any text', async () => {
			const c = await open({ schema: ours });
			const a = await c.create({ title: 'A', ownerId: null });
			expect((await c.find({ where: { id: a.id } })).map((e) => e.title)).toEqual(['A']);
		});
		it('create needs `id: uuid()`: with a plain text id there is nothing to make it from', async () => {
			const c = await open();
			await expect(c.create({ title: 'A' })).rejects.toBeInstanceOf(SchemaError);
			expect(await c.count()).toBe(0);
		});
	});
}
