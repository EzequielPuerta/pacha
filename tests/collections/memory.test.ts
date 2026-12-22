import { describe, expect, it } from 'vitest';
import {
	boolean,
	defineSchema,
	json,
	real,
	SchemaError,
	text
} from '../../src/lib/collections/core/index.js';
import { MemoryCollection, memoryCollections } from '../../src/lib/collections/memory.js';
import { collectionConformance } from '../../src/lib/testing/index.js';

collectionConformance('memory', (options) => ({ store: new MemoryCollection(options) }));

const schema = defineSchema({
	id: text(),
	n: real({ optional: true }),
	k: text({ optional: true }),
	tags: json<string[]>({ optional: true }),
	done: boolean({ optional: true })
});

describe('MemoryCollection specifics', () => {
	it('hands out copies: changing what you got never changes what is stored', async () => {
		const c = new MemoryCollection<{ id: string; tags: string[] }>({
			schema: defineSchema({ id: text(), tags: json<string[]>() })
		});
		const original = { id: 'a', tags: ['x'] };
		await c.put(original);
		original.tags.push('mutated after put');
		const got = (await c.get('a'))!;
		got.tags.push('mutated after get');
		expect((await c.get('a'))!.tags).toEqual(['x']);
		expect((await c.find())[0].tags).toEqual(['x']);
	});

	it('validates field paths against the schema even when the collection is empty', async () => {
		const c = new MemoryCollection({ schema });
		await expect(c.find({ where: { 'bad path': 1 } })).rejects.toThrow(/Invalid field path/);
		await expect(c.count({ 'a; b': 1 })).rejects.toThrow(/Invalid field path/);
		await expect(c.find({ where: { missing: 1 } })).rejects.toBeInstanceOf(SchemaError);
	});

	it('findNative filters with a plain predicate', async () => {
		const c = new MemoryCollection<{ id: string; n: number }>({
			schema: defineSchema({ id: text(), n: real() })
		});
		for (const n of [1, 5, 9]) await c.put({ id: String(n), n });
		expect((await c.findNative((e) => e.n > 3)).map((e) => e.id)).toEqual(['5', '9']);
	});

	it('memoryCollections gives the same collection for a name, and the first call decides its schema and indexes', async () => {
		const collections = memoryCollections();
		const a = collections('things', { schema, indexes: [{ fields: ['k'], unique: true }] });
		expect(collections('things', { schema })).toBe(a);
		expect(collections('other', { schema })).not.toBe(a);
		await a.put({ id: '1', k: 'x' });
		await expect(collections('things', { schema }).put({ id: '2', k: 'x' })).rejects.toThrow(
			/Unique constraint/
		);
	});

	it('a collection of one name does not see another one', async () => {
		const collections = memoryCollections();
		await collections('a', { schema }).put({ id: '1' });
		expect(await collections('b', { schema }).get('1')).toBeNull();
	});

	it('the types are inferred from the schema', async () => {
		const c = memoryCollections()('typed', { schema });
		await c.put({ id: '1', n: 2, tags: ['t'] });
		const got = await c.get('1');
		const n: number | undefined = got?.n; // would not compile if Infer were wrong
		expect(n).toBe(2);
	});
});
