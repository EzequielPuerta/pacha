import { describe, expect, it } from 'vitest';
import {
	BaseCollection,
	CollectionError,
	defineSchema,
	SchemaError,
	StorageError,
	text,
	UniqueViolationError
} from '../../src/lib/collections/core/index.js';
import type { Query } from '../../src/lib/collections/core/index.js';

const schema = defineSchema({ id: text(), title: text() });
type Row = { id: string; title: string };

/** An engine whose operations all fail with `failure`, and which counts what reaches it. */
class Broken extends BaseCollection<Row> {
	reached: string[] = [];
	constructor(
		private readonly failure: unknown,
		ready?: () => Promise<unknown>
	) {
		super('broken', schema, ready);
	}
	private fail(op: string): never {
		this.reached.push(op);
		throw this.failure;
	}
	protected async doGet(): Promise<Row | null> {
		return this.fail('get');
	}
	protected async doPut(): Promise<void> {
		this.fail('put');
	}
	protected async doInsert(): Promise<void> {
		this.fail('insert');
	}
	protected async doRemove(): Promise<boolean> {
		return this.fail('remove');
	}
	protected async doFind(_query: Query): Promise<Row[]> {
		return this.fail('find');
	}
	protected async doCount(): Promise<number> {
		return this.fail('count');
	}
}

describe('BaseCollection', () => {
	it('validates writes before the engine sees them, whoever implements the engine', async () => {
		const c = new Broken(new Error('boom'));
		await expect(c.put({ id: '1' } as Row)).rejects.toBeInstanceOf(SchemaError);
		await expect(c.insert({ id: '1', title: 'x', extra: 1 } as Row)).rejects.toBeInstanceOf(
			SchemaError
		);
		expect(c.reached).toEqual([]);
	});

	it('wraps whatever the engine throws in a StorageError that keeps the original as cause', async () => {
		const original = Object.assign(new Error('connection lost'), { code: 'ECONNRESET' });
		const c = new Broken(original);
		const row = { id: '1', title: 't' };
		const calls = [
			() => c.get('1'),
			() => c.put(row),
			() => c.insert(row),
			() => c.remove('1'),
			() => c.find(),
			() => c.count()
		];
		for (const call of calls) {
			const error = await call().catch((e) => e);
			expect(error).toBeInstanceOf(StorageError);
			expect(error).toBeInstanceOf(CollectionError);
			expect(error.collection).toBe('broken');
			expect(error.message).toBe('Collection "broken" failed: connection lost');
			expect(error.cause).toBe(original);
		}
	});

	it('wraps things that are not Errors too', async () => {
		const error = await new Broken('just a string').get('1').catch((e) => e);
		expect(error).toBeInstanceOf(StorageError);
		expect(error.cause).toBe('just a string');
	});

	it('lets a CollectionError through untouched', async () => {
		const unique = new UniqueViolationError('broken');
		await expect(new Broken(unique).insert({ id: '1', title: 't' })).rejects.toBe(unique);
	});
});

describe('BaseCollection ready', () => {
	it('waits for the database before every operation, and a failing connection is a StorageError', async () => {
		const events: string[] = [];
		const c = new Broken(new Error('boom'), async () => void events.push('ready'));
		await c.get('1').catch(() => events.push('get failed'));
		expect(events).toEqual(['ready', 'get failed']);
		const down = new Broken(new Error('unused'), async () => {
			throw new Error('cannot connect');
		});
		const error = await down.get('1').catch((e) => e);
		expect(error).toBeInstanceOf(StorageError);
		expect(error.message).toBe('Collection "broken" failed: cannot connect');
		expect(down.reached).toEqual([]);
	});
});

describe('errors', () => {
	it('all share CollectionError and keep their own names', () => {
		const errors = [
			new SchemaError('x', 'c'),
			new UniqueViolationError('c'),
			new StorageError('c', new Error('y'))
		];
		expect(errors.map((e) => e.name)).toEqual([
			'SchemaError',
			'UniqueViolationError',
			'StorageError'
		]);
		for (const error of errors) {
			expect(error).toBeInstanceOf(CollectionError);
			expect(error).toBeInstanceOf(Error);
			expect(error.collection).toBe('c');
		}
	});
});
