import { describe, expect, expectTypeOf, it } from 'vitest';
import {
	boolean,
	datetime,
	defineSchema,
	integer,
	json,
	real,
	SchemaError,
	text,
	uuid,
	validateEntity
} from '../../src/lib/collections/core/index.js';
import type { Infer } from '../../src/lib/collections/core/index.js';

describe('text().oneOf', () => {
	const post = defineSchema({
		id: text(),
		status: text({ oneOf: ['draft', 'published'] }),
		kind: text({ oneOf: ['a', 'b'], nullable: true, optional: true })
	});

	it('narrows the inferred type to the union, and optional()/nullable() keep working in any order', () => {
		type Post = Infer<typeof post>;
		expectTypeOf<Post['status']>().toEqualTypeOf<'draft' | 'published'>();
		expectTypeOf<Post['kind']>().toEqualTypeOf<'a' | 'b' | null | undefined>();
	});

	it('checks the value on validation', () => {
		validateEntity(post, { id: '1', status: 'draft' }, 'posts');
		validateEntity(post, { id: '1', status: 'draft', kind: null }, 'posts');
		expect(() => validateEntity(post, { id: '1', status: 'nope' }, 'posts')).toThrow(
			'"posts": field "status" must be one of "draft", "published", got "nope"'
		);
		expect(() => validateEntity(post, { id: '1', status: 'draft', kind: 'z' }, 'posts')).toThrow(
			SchemaError
		);
	});

	it('keeps the list through optional() and nullable()', () => {
		expect(post.kind.values).toEqual(['a', 'b']);
		expect(text({ oneOf: ['x'], nullable: true, optional: true }).values).toEqual(['x']);
	});

	it('is only for text fields, and needs at least one value', () => {
		expect(() => integer({ oneOf: ['1'] } as never)).toThrow(/integer: unknown option "oneOf"/);
		expect(() => text({ oneOf: [] } as never)).toThrow(/text: "oneOf" needs at least one value/);
	});
});

describe('field options', () => {
	it('are optional and nullable, both off by default, on any builder', () => {
		const plain = text();
		expect([plain.isOptional, plain.isNullable]).toEqual([false, false]);
		for (const build of [text, integer, real, boolean, datetime, json]) {
			const both = (build as (o: object) => { isOptional: boolean; isNullable: boolean })({
				optional: true,
				nullable: true
			});
			expect([both.isOptional, both.isNullable]).toEqual([true, true]);
		}
		expect(json<string[]>({ nullable: true }).isNullable).toBe(true);
	});

	it('give the type the schema infers, and name the type of a json field without losing them', () => {
		const _schema = defineSchema({
			id: text(),
			a: integer({ optional: true }),
			b: text({ nullable: true }),
			c: json<string[]>({ optional: true, nullable: true }),
			d: datetime(),
			e: text({ oneOf: ['x', 'y'], optional: true })
		});
		type Row = Infer<typeof _schema>;
		expectTypeOf<Row['a']>().toEqualTypeOf<number | undefined>();
		expectTypeOf<Row['b']>().toEqualTypeOf<string | null>();
		expectTypeOf<Row['c']>().toEqualTypeOf<string[] | null | undefined>();
		expectTypeOf<Row['d']>().toEqualTypeOf<Date>();
		expectTypeOf<Row['e']>().toEqualTypeOf<'x' | 'y' | undefined>();
	});

	it('refuse an option that does not exist, suggesting the right one', () => {
		expect(() => text({ optionl: true } as never)).toThrow(
			/text: unknown option "optionl"\. Did you mean "optional"\?/
		);
		expect(() => json({ nullabel: true } as never)).toThrow(
			/json: unknown option "nullabel"\. Did you mean "nullable"\?/
		);
	});
});

describe('SchemaError', () => {
	it('names the collection', () => {
		const error = (() => {
			try {
				validateEntity(defineSchema({ id: text() }), { id: '1', extra: 1 }, 'posts');
			} catch (e) {
				return e as SchemaError;
			}
		})()!;
		expect(error.collection).toBe('posts');
	});
});

describe('uuid()', () => {
	const schema = defineSchema({ id: uuid(), ownerId: uuid({ nullable: true, optional: true }) });

	it('is a string of the right shape, in any case, and a schema may use it for its id', () => {
		type Row = Infer<typeof schema>;
		expectTypeOf<Row['id']>().toEqualTypeOf<string>();
		expectTypeOf<Row['ownerId']>().toEqualTypeOf<string | null | undefined>();
		const id = '3F2504E0-4F89-41D3-9A0C-0305E82C3301';
		expect(() => validateEntity(schema, { id }, 'c')).not.toThrow();
		for (const bad of [
			'',
			'abc',
			'3f2504e0-4f89-41d3-9a0c-0305e82c33011',
			'3f2504e04f8941d39a0c0305e82c3301',
			5
		]) {
			expect(() => validateEntity(schema, { id: bad }, 'c'), String(bad)).toThrow(SchemaError);
		}
	});
	it('takes the same options as text, and refuses unknown ones', () => {
		expect(() => uuid({ optional: true, nullable: true, sensitive: true })).not.toThrow();
		expect(() => uuid({ oneOf: ['x'] } as never)).toThrow(/unknown option "oneOf"/);
	});
});
