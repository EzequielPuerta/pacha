import { describe, expect, it } from 'vitest';
import { UniqueViolationError } from '../../collections/core/index.js';
import type { Open } from '../shared/items.js';

/** Unique, compound and plain indexes. */
export function indexCases(open: Open): void {
	describe('indexes', () => {
		const unique = { indexes: [{ fields: ['title'], unique: true }] };

		it('a unique index rejects a second entity with the same value, on put and on insert', async () => {
			const c = await open(unique);
			await c.put({ id: 'a', title: 'same' });
			await expect(c.put({ id: 'b', title: 'same' })).rejects.toBeInstanceOf(UniqueViolationError);
			await expect(c.insert({ id: 'c', title: 'same' })).rejects.toBeInstanceOf(
				UniqueViolationError
			);
			expect(await c.count()).toBe(1);
			expect(await c.get('a')).toEqual({ id: 'a', title: 'same' });
		});

		it('a unique index lets an entity keep its own value, change it, and frees the old one', async () => {
			const c = await open(unique);
			await c.put({ id: 'a', title: 'one' });
			await c.put({ id: 'a', title: 'one', n: 2 });
			await c.put({ id: 'a', title: 'two' });
			await c.put({ id: 'b', title: 'one' });
			await c.remove('b');
			await c.put({ id: 'c', title: 'one' });
			expect((await c.find({ orderBy: { field: 'id' } })).map((x) => x.id)).toEqual(['a', 'c']);
		});

		it('entities that lack an indexed field do not clash with each other', async () => {
			const c = await open(unique);
			await c.put({ id: 'a' });
			await c.put({ id: 'b' });
			await c.put({ id: 'c', title: undefined });
			expect(await c.count()).toBe(3);
		});

		it('a compound unique index clashes only when every field matches', async () => {
			const c = await open({ indexes: [{ fields: ['owner', 'title'], unique: true }] });
			await c.put({ id: 'a', owner: 'u1', title: 't' });
			await c.put({ id: 'b', owner: 'u2', title: 't' });
			await c.put({ id: 'c', owner: 'u1', title: 'other' });
			await expect(c.put({ id: 'd', owner: 'u1', title: 't' })).rejects.toBeInstanceOf(
				UniqueViolationError
			);
		});

		it('a unique index can be on a nested field', async () => {
			const c = await open({ indexes: [{ fields: ['meta.a'], unique: true }] });
			await c.put({ id: 'a', meta: { a: 1 } });
			await expect(c.put({ id: 'b', meta: { a: 1 } })).rejects.toBeInstanceOf(UniqueViolationError);
			await c.put({ id: 'c', meta: { a: 2 } });
		});

		it('a plain index changes nothing about results', async () => {
			const c = await open({ indexes: [{ fields: ['owner'] }, { fields: ['owner', 'n'] }] });
			await c.put({ id: 'a', owner: 'u1', n: 2 });
			await c.put({ id: 'b', owner: 'u1', n: 1 });
			await c.put({ id: 'c', owner: 'u2', n: 3 });
			expect(
				(await c.find({ where: { owner: 'u1' }, orderBy: { field: 'n' } })).map((x) => x.id)
			).toEqual(['b', 'a']);
			await c.put({ id: 'd', owner: 'u1', n: 1 });
		});

		it('rejects an index on an invalid field path', async () => {
			await expect(
				Promise.resolve().then(() => open({ indexes: [{ fields: ['a; drop'] }] }))
			).rejects.toThrow(/Invalid field path/);
		});
	});
}
