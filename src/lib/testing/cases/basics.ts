import { expect, it } from 'vitest';
import { UniqueViolationError } from '../../collections/core/index.js';
import type { Open } from '../shared/items.js';

/** Storing, reading, replacing, removing and inserting one entity at a time. */
export function basicCases(open: Open): void {
	it('stores and gets an entity, and returns null for a missing id', async () => {
		const c = await open();
		await c.put({ id: 'a', title: 'A' });
		expect(await c.get('a')).toEqual({ id: 'a', title: 'A' });
		expect(await c.get('nope')).toBeNull();
	});

	it('round-trips nested JSON exactly', async () => {
		const c = await open();
		const item = { id: 'a', tags: ['x', 'y'], meta: { a: 1, deep: { b: 'z' } }, done: false, n: 0 };
		await c.put(item);
		expect(await c.get('a')).toEqual(item);
	});

	it('put replaces the whole entity instead of merging', async () => {
		const c = await open();
		await c.put({ id: 'a', title: 'A', n: 1 });
		await c.put({ id: 'a', title: 'B' });
		expect(await c.get('a')).toEqual({ id: 'a', title: 'B' });
		expect(await c.count()).toBe(1);
	});

	it('removes entities and says whether it did', async () => {
		const c = await open();
		await c.put({ id: 'a' });
		expect(await c.remove('a')).toBe(true);
		expect(await c.remove('a')).toBe(false);
		expect(await c.get('a')).toBeNull();
	});

	it('insert stores a new entity and refuses an id that exists, leaving it untouched', async () => {
		const c = await open();
		await c.insert({ id: 'a', title: 'A' });
		expect(await c.get('a')).toEqual({ id: 'a', title: 'A' });
		await expect(c.insert({ id: 'a', title: 'other' })).rejects.toBeInstanceOf(
			UniqueViolationError
		);
		expect(await c.get('a')).toEqual({ id: 'a', title: 'A' });
	});

	it('insert lets only one of two concurrent attempts win', async () => {
		const c = await open();
		const results = await Promise.allSettled([
			c.insert({ id: 'a', n: 1 }),
			c.insert({ id: 'a', n: 2 })
		]);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		expect(await c.count()).toBe(1);
	});
}
