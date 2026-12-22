import { describe, expect, it } from 'vitest';
import {
	boolean,
	CollectionError,
	datetime,
	defineSchema,
	integer,
	json,
	real,
	SchemaError,
	text
} from '../../collections/core/index.js';
import type { Open } from '../shared/items.js';

/** What the schema accepts and refuses, and the errors it raises. */
export function schemaCases(open: Open): void {
	describe('schema', () => {
		const strict = defineSchema({
			id: text(),
			name: text(),
			age: integer(),
			score: real({ optional: true }),
			note: text({ nullable: true }),
			nick: text({ optional: true }),
			ok: boolean(),
			when: datetime(),
			tags: json<string[]>(),
			config: json<{ type: string; size?: number }>({ optional: true })
		});
		const base = {
			id: '1',
			name: 'N',
			age: 3,
			note: null,
			ok: false,
			when: new Date('2026-12-05T10:00:00.123Z'),
			tags: ['x', 'y']
		};

		it('round-trips every kind exactly: false stays false, null stays null, absent stays absent, numbers stay numbers', async () => {
			const c = await open({ schema: strict });
			await c.put({ ...base, score: 0, config: { type: 'bar', size: 2 } });
			expect(await c.get('1')).toEqual({ ...base, score: 0, config: { type: 'bar', size: 2 } });
			await c.put({ ...base, id: '2', note: 'text', ok: true, age: 0 });
			const second = (await c.get('2'))!;
			expect(second).toEqual({ ...base, id: '2', note: 'text', ok: true, age: 0 });
			expect('nick' in second).toBe(false);
			expect('score' in second).toBe(false);
			expect((await c.get('1'))!.ok).toBe(false);
			expect((await c.get('1'))!.note).toBeNull();
		});

		it('refuses unknown fields, missing required fields, wrong kinds and null where it is not allowed', async () => {
			const c = await open({ schema: strict });
			await expect(c.put({ ...base, extra: 1 })).rejects.toBeInstanceOf(SchemaError);
			await expect(c.put({ ...base, name: undefined })).rejects.toThrow(
				/missing required field "name"/
			);
			await expect(c.put({ ...base, age: '3' })).rejects.toThrow(/must be integer/);
			await expect(c.put({ ...base, ok: 0 })).rejects.toThrow(/must be boolean/);
			await expect(c.put({ ...base, name: null })).rejects.toThrow(/cannot be null/);
			await expect(c.put({ ...base, when: 'yesterday' })).rejects.toThrow(/must be datetime/);
			await expect(c.put({ ...base, when: '2026-12-05T10:00:00.000Z' })).rejects.toThrow(
				/must be datetime/
			);
			await expect(c.put({ ...base, when: new Date('not a date') })).rejects.toThrow(
				/must be datetime/
			);
			await expect(c.put({ ...base, tags: undefined })).rejects.toThrow(
				/missing required field "tags"/
			);
			await expect(c.insert({ ...base, extra: 1 })).rejects.toBeInstanceOf(SchemaError);
			expect(await c.count()).toBe(0);
		});

		it('oneOf accepts only the listed values, and null/absent follow optional()/nullable()', async () => {
			const post = defineSchema({
				id: text(),
				status: text({ oneOf: ['draft', 'published'] }),
				kind: text({ oneOf: ['a', 'b'], nullable: true, optional: true })
			});
			const c = await open({ schema: post });
			await c.put({ id: '1', status: 'draft' });
			await c.put({ id: '2', status: 'published', kind: 'b' });
			await c.put({ id: '3', status: 'draft', kind: null });
			await expect(c.put({ id: '4', status: 'archived' })).rejects.toThrow(
				/field "status" must be one of "draft", "published", got "archived"/
			);
			await expect(c.insert({ id: '4', status: 'Draft' })).rejects.toBeInstanceOf(SchemaError);
			await expect(c.put({ id: '4', status: 'draft', kind: 'c' })).rejects.toBeInstanceOf(
				SchemaError
			);
			expect(await c.count()).toBe(3);
			expect((await c.find({ where: { status: 'published' } })).map((x) => x.id)).toEqual(['2']);
		});

		it('every error it raises is a CollectionError, so callers never depend on the engine', async () => {
			const c = await open({ schema: strict, indexes: [{ fields: ['name'], unique: true }] });
			await c.put({ ...base });
			const errors = await Promise.all([
				c.put({ ...base, extra: 1 }).catch((e) => e),
				c.insert({ ...base, id: '2' }).catch((e) => e),
				c.find({ where: { nope: 1 } }).catch((e) => e)
			]);
			expect(errors.map((e) => e.constructor.name)).toEqual([
				'SchemaError',
				'UniqueViolationError',
				'SchemaError'
			]);
			for (const error of errors) {
				expect(error).toBeInstanceOf(CollectionError);
				expect(error.collection).toBeTypeOf('string');
			}
		});

		it('a key set to undefined is a key that is absent, never null', async () => {
			const c = await open({ schema: strict });
			await c.put({ ...base, nick: undefined, score: undefined, config: undefined });
			const got = (await c.get('1'))!;
			for (const key of ['nick', 'score', 'config']) expect(key in got).toBe(false);
			expect(got.note).toBeNull();
			await c.put({ ...base, nick: 'n' });
			await c.put({ ...base, nick: undefined });
			expect('nick' in (await c.get('1'))!).toBe(false);
		});

		it('integer refuses fractions and real accepts them', async () => {
			const c = await open({ schema: strict });
			await expect(c.put({ ...base, age: 1.5 })).rejects.toThrow(/must be integer/);
			await c.put({ ...base, score: 1.5 });
			expect((await c.get('1'))!.score).toBe(1.5);
		});

		it('checks field paths in queries against the schema', async () => {
			const c = await open({ schema: strict });
			await expect(c.find({ where: { nope: 1 } })).rejects.toBeInstanceOf(SchemaError);
			await expect(c.count({ 'name.first': 'x' })).rejects.toThrow(/cannot reach inside/);
			await expect(c.find({ orderBy: { field: 'nope' } })).rejects.toBeInstanceOf(SchemaError);
			await expect(c.find({ where: { 'bad path': 1 } })).rejects.toThrow(/Invalid field path/);
		});

		it('filters and sorts on booleans, numbers, nulls and the inside of json fields', async () => {
			const c = await open({ schema: strict });
			await c.put({
				...base,
				id: 'a',
				age: 2,
				ok: true,
				note: 'n',
				config: { type: 'bar', size: 9 }
			});
			await c.put({ ...base, id: 'b', age: 1, ok: false, config: { type: 'line' } });
			await c.put({
				...base,
				id: 'c',
				age: 3,
				ok: true,
				note: 'n',
				config: { type: 'bar', size: 1 }
			});
			expect(
				(await c.find({ where: { ok: true }, orderBy: { field: 'age' } })).map((x) => x.id)
			).toEqual(['a', 'c']);
			expect((await c.find({ where: { note: null } })).map((x) => x.id)).toEqual(['b']);
			expect(
				(
					await c.find({
						where: { 'config.type': 'bar' },
						orderBy: { field: 'config.size', direction: 'desc' }
					})
				).map((x) => x.id)
			).toEqual(['a', 'c']);
			expect(await c.count({ ok: false })).toBe(1);
		});
	});
}
