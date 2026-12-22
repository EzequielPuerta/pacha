import { describe, expect, it, vi } from 'vitest';
import type { Handle, RequestEvent } from '@sveltejs/kit';
import {
	createPacha,
	currentRequest,
	defineSystem,
	definePlugin,
	provide
} from '../src/lib/index.js';
import type { CollectionEvent, DomainEvent, Hook } from '../src/lib/index.js';
import {
	defineSchema,
	integer,
	redactEntity,
	text,
	REDACTED,
	UniqueViolationError,
	uuid
} from '../src/lib/collections/core/index.js';
import { memoryCollections } from '../src/lib/collections/memory.js';

// Kit's real `sequence` needs the server's request store; a plain composition is enough here.
vi.mock('@sveltejs/kit/hooks', () => ({
	sequence:
		(...handles: Handle[]): Handle =>
		({ event, resolve }) => {
			const run = (i: number, ev: RequestEvent): Promise<Response> =>
				i === handles.length
					? Promise.resolve(resolve(ev))
					: Promise.resolve(handles[i]({ event: ev, resolve: (e) => run(i + 1, e ?? ev) }));
			return run(0, event);
		}
}));

const noteSchema = defineSchema({
	id: text(),
	body: text(),
	secret: text({ optional: true, sensitive: true }),
	n: integer({ optional: true })
});
const Notes = defineSystem<{
	put(entity: Record<string, unknown>): Promise<void>;
	insert(entity: Record<string, unknown>): Promise<void>;
	remove(id: string): Promise<boolean>;
	get(id: string): Promise<unknown>;
	find(): Promise<unknown[]>;
	count(): Promise<number>;
	emit(type: string, data?: Record<string, unknown>): Promise<void>;
	raw: unknown;
}>('notes.notes');

function setup(hooks: Hook[], extra: Record<string, unknown> = {}) {
	const plugin = definePlugin({
		name: 'notes',
		systems: [
			provide(Notes, ({ collections, emit }) => {
				const notes = collections('notes_all', { schema: noteSchema }) as never as {
					put(e: object): Promise<void>;
					insert(e: object): Promise<void>;
					remove(id: string): Promise<boolean>;
					get(id: string): Promise<unknown>;
					find(): Promise<unknown[]>;
					count(): Promise<number>;
					findNative?: unknown;
				};
				return {
					put: (e) => notes.put(e),
					insert: (e) => notes.insert(e),
					remove: (id) => notes.remove(id),
					get: (id) => notes.get(id),
					find: () => notes.find(),
					count: () => notes.count(),
					emit,
					raw: notes
				};
			})
		]
	});
	const pacha = createPacha({
		plugins: [plugin],
		collections: memoryCollections(),
		hooks,
		...extra
	});
	return { pacha, notes: pacha.system(Notes) };
}

describe('hooks on collections', () => {
	it('see what the systems write, once per operation, with a matching id before and after', async () => {
		const seen: string[] = [];
		const { notes } = setup([
			{
				before: (e) => void seen.push(`before ${e.operation} ${e.id} ${e.operationId.length}`),
				after: (e) => void seen.push(`after ${e.operation} ${JSON.stringify(e.result)}`)
			}
		]);
		await notes.insert({ id: 'a', body: 'one' });
		await notes.put({ id: 'a', body: 'two' });
		expect(await notes.remove('a')).toBe(true);
		expect(seen).toEqual([
			'before insert a 36',
			'after insert undefined',
			'before put a 36',
			'after put undefined',
			'before remove a 36',
			'after remove true'
		]);
	});

	it('say which system and which collection, by the name the plugin asked for even when the host renamed it', async () => {
		const events: CollectionEvent[] = [];
		const { notes } = setup([{ before: (e) => void events.push(e) }], {
			names: { notes_all: 'renamed_in_the_database' }
		});
		await notes.insert({ id: 'a', body: 'x' });
		expect(events[0]).toMatchObject({
			collection: 'notes_all',
			system: 'notes.notes',
			operation: 'insert',
			id: 'a',
			entity: { id: 'a', body: 'x' }
		});
	});

	it('can refuse an operation by throwing in before, and then nothing is written', async () => {
		const { notes } = setup([
			{
				before: (e) => {
					if ((e.entity?.body as string) === 'forbidden') throw new Error('No tan rápido');
				}
			}
		]);
		await expect(notes.put({ id: 'a', body: 'forbidden' })).rejects.toThrow('No tan rápido');
		expect(await notes.get('a')).toBeNull();
		await notes.put({ id: 'a', body: 'fine' });
		expect(await notes.get('a')).toMatchObject({ body: 'fine' });
	});

	it('run before hooks in order, and stop at the first that refuses', async () => {
		const order: string[] = [];
		const { notes } = setup([
			{ before: () => void order.push('one') },
			{
				before: () => {
					order.push('two');
					throw new Error('stop');
				}
			},
			{ before: () => void order.push('three') }
		]);
		await expect(notes.put({ id: 'a', body: 'x' })).rejects.toThrow('stop');
		expect(order).toEqual(['one', 'two']);
	});

	it('never undo the change when an after hook fails: the failure is reported instead', async () => {
		const errors: Array<[unknown, string]> = [];
		const { notes } = setup(
			[
				{
					after: () => {
						throw new Error('the log is down');
					}
				}
			],
			{
				onHookError: (error: unknown, _hook: Hook, phase: string) =>
					void errors.push([(error as Error).message, phase])
			}
		);
		await notes.put({ id: 'a', body: 'x' });
		expect(await notes.get('a')).toMatchObject({ body: 'x' });
		expect(errors).toEqual([['the log is down', 'after']]);
	});

	it('tell failed (not after) when the operation itself throws, and the error still reaches the caller', async () => {
		const seen: string[] = [];
		const { notes } = setup([
			{
				before: () => void seen.push('before'),
				after: () => void seen.push('after'),
				failed: (e) => void seen.push(`failed ${(e.error as Error).name}`)
			}
		]);
		await notes.insert({ id: 'a', body: 'x' });
		await expect(notes.insert({ id: 'a', body: 'again' })).rejects.toBeInstanceOf(
			UniqueViolationError
		);
		expect(seen).toEqual(['before', 'after', 'before', 'failed UniqueViolationError']);
	});

	it('give a write what was there before, only to hooks that ask for it', async () => {
		const got: Array<unknown> = [];
		const { notes } = setup([{ needsPrevious: true, before: (e) => void got.push(e.previous) }]);
		await notes.put({ id: 'a', body: 'one' });
		await notes.put({ id: 'a', body: 'two' });
		await notes.remove('a');
		expect(got).toEqual([null, { id: 'a', body: 'one' }, { id: 'a', body: 'two' }]);
		const plain: Array<unknown> = [];
		const other = setup([{ before: (e) => void plain.push(e.previous) }]);
		await other.notes.put({ id: 'a', body: 'one' });
		expect(plain).toEqual([undefined]);
	});

	it('are told about reads only when they list them', async () => {
		const writesOnly: string[] = [];
		const withReads: string[] = [];
		const { notes } = setup([
			{ after: (e) => void writesOnly.push(e.operation) },
			{ operations: ['get', 'find', 'count'], after: (e) => void withReads.push(e.operation) }
		]);
		await notes.put({ id: 'a', body: 'x' });
		await notes.get('a');
		await notes.find();
		await notes.count();
		expect(writesOnly).toEqual(['put']);
		expect(withReads).toEqual(['get', 'find', 'count']);
	});

	it('choose their collections by name, pattern or predicate', async () => {
		const names: string[] = [];
		const record = (e: CollectionEvent) => void names.push(e.collection);
		const { notes } = setup([
			{
				collections: 'notes_all',
				before: (e) => record({ ...e, collection: `exact:${e.collection}` })
			},
			{
				collections: /^notes_/,
				before: (e) => record({ ...e, collection: `pattern:${e.collection}` })
			},
			{ collections: (n) => n === 'other', before: (e) => record(e) },
			{
				collections: 'nope',
				before: () => {
					throw new Error('must not run');
				}
			}
		]);
		await notes.put({ id: 'a', body: 'x' });
		expect(names).toEqual(['exact:notes_all', 'pattern:notes_all']);
	});

	it('can choose their collections by the schema they hold, whatever they are called', async () => {
		const names: string[] = [];
		const other = defineSchema({ id: text() });
		const { notes } = setup([
			{
				collections: (_name, schema) => schema === noteSchema,
				before: (e) => void names.push(`schema:${e.collection}`)
			},
			{
				collections: (_name, schema) => schema === other,
				before: () => {
					throw new Error('must not run');
				}
			}
		]);
		await notes.put({ id: 'a', body: 'x' });
		expect(names).toEqual(['schema:notes_all']);
	});

	it('hand out the schema, so what is recorded can be redacted, and redaction hides only sensitive values', async () => {
		const recorded: unknown[] = [];
		const { notes } = setup([
			{ after: (e) => void recorded.push(redactEntity(e.schema, e.entity!)) }
		]);
		await notes.put({ id: 'a', body: 'visible', secret: 'hunter2' });
		await notes.put({ id: 'b', body: 'no secret here' });
		expect(recorded).toEqual([
			{ id: 'a', body: 'visible', secret: REDACTED },
			{ id: 'b', body: 'no secret here' }
		]);
	});

	it('come from plugins and from the host alike, plugins first', async () => {
		const order: string[] = [];
		const plugin = definePlugin({
			name: 'watcher',
			hooks: [{ before: () => void order.push('plugin') }]
		});
		const notesPlugin = definePlugin({
			name: 'notes',
			systems: [
				provide(
					Notes,
					({ collections }) =>
						({
							put: (e: Record<string, unknown>) =>
								(
									collections('notes_all', { schema: noteSchema }) as never as {
										put(e: object): Promise<void>;
									}
								).put(e)
						}) as never
				)
			]
		});
		const pacha = createPacha({
			plugins: [plugin, notesPlugin],
			collections: memoryCollections(),
			hooks: [{ before: () => void order.push('host') }]
		});
		await pacha.system(Notes).put({ id: 'a', body: 'x' });
		expect(order).toEqual(['plugin', 'host']);
	});

	it("keep the adapter's own members on the collection they wrap", async () => {
		const { notes } = setup([{ before: () => {} }]);
		const raw = notes.raw as {
			findNative: (predicate: (e: object) => boolean) => Promise<unknown[]>;
		};
		await notes.put({ id: 'a', body: 'x' });
		expect(await raw.findNative((e) => (e as { body: string }).body === 'x')).toHaveLength(1);
	});
});

describe('who did it', () => {
	it('is the request being served, which the hooks can read even deep inside a system', async () => {
		const actors: Array<string | undefined> = [];
		const { pacha, notes } = setup([
			{
				before: (e) =>
					void actors.push(
						(e.request?.locals as { user?: { email: string } } | undefined)?.user?.email
					)
			}
		]);
		const event = { locals: {} as Record<string, unknown> } as unknown as RequestEvent;
		await pacha.handle({
			event,
			resolve: async () => {
				(event.locals as Record<string, unknown>).user = { email: 'ana@example.com' }; // the users plugin sets this later in the request
				await notes.put({ id: 'a', body: 'x' });
				expect(currentRequest()).toBe(event);
				return new Response('ok');
			}
		});
		await notes.put({ id: 'b', body: 'outside any request' });
		expect(actors).toEqual(['ana@example.com', undefined]);
		expect(currentRequest()).toBeUndefined();
	});
});

describe('domain events', () => {
	it('are what a system says happened, delivered to every hook that listens, in a request or not', async () => {
		const heard: DomainEvent[] = [];
		const { notes } = setup([{ onEvent: (e) => void heard.push(e) }, { before: () => {} }]);
		await notes.emit('notes.exported', { count: 3 });
		expect(heard).toMatchObject([
			{ type: 'notes.exported', system: 'notes.notes', data: { count: 3 } }
		]);
	});

	it('never break the system that emits them', async () => {
		const errors: string[] = [];
		const { notes } = setup(
			[
				{
					onEvent: () => {
						throw new Error('listener down');
					}
				}
			],
			{
				onHookError: (error: unknown, _h: Hook, phase: string) =>
					void errors.push(`${phase}:${(error as Error).message}`)
			}
		);
		await expect(notes.emit('notes.x')).resolves.toBeUndefined();
		expect(errors).toEqual(['event:listener down']);
	});
});

describe('sensitive fields', () => {
	it('are marked in the schema, with a typo caught like any other option', () => {
		expect((noteSchema.secret as unknown as { isSensitive: boolean }).isSensitive).toBe(true);
		expect((noteSchema.body as unknown as { isSensitive: boolean }).isSensitive).toBe(false);
		expect(() => text({ sensitve: true } as never)).toThrow(/Did you mean "sensitive"\?/);
	});

	it('leave storage alone: the value is stored and read as ever', async () => {
		const { notes } = setup([]);
		await notes.put({ id: 'a', body: 'x', secret: 'hunter2' });
		expect(await notes.get('a')).toMatchObject({ secret: 'hunter2' });
	});
});

describe('hooks on create', () => {
	const schema = defineSchema({ id: uuid(), body: text() });
	const Docs = defineSystem<{
		create(data: { body: string }): Promise<{ id: string; body: string }>;
		get(id: string): Promise<unknown>;
	}>('docs.docs');
	const setupDocs = (hooks: Hook[]) => {
		const plugin = definePlugin({
			name: 'docs',
			systems: [provide(Docs, ({ collections }) => collections('docs_all', { schema }) as never)]
		});
		return createPacha({ plugins: [plugin], collections: memoryCollections(), hooks }).system(Docs);
	};

	it('are told about the insert with the id already made, so a `before` can refuse it by that id', async () => {
		const seen: string[] = [];
		const docs = setupDocs([
			{
				before: (e) =>
					void seen.push(`${e.operation} ${e.id} ${(e.entity as { body: string }).body}`),
				after: (e) => void seen.push(`after ${e.id}`)
			}
		]);
		const made = await docs.create({ body: 'hola' });
		expect(seen).toEqual([`insert ${made.id} hola`, `after ${made.id}`]);
		expect(await docs.get(made.id)).toEqual(made);
	});
	it('can refuse the creation, and then nothing is stored', async () => {
		const docs = setupDocs([
			{
				before: () => {
					throw new Error('no');
				}
			}
		]);
		await expect(docs.create({ body: 'x' })).rejects.toThrow('no');
	});
});

describe('pacha.emit', () => {
	it('tells the hooks that something happened, for code that is not a system, saying who says it', async () => {
		const heard: DomainEvent[] = [];
		const pacha = createPacha({ plugins: [], hooks: [{ onEvent: (e) => void heard.push(e) }] });
		await pacha.emit('web.visited', { page: '/a' }, 'web.routes');
		await pacha.emit('web.left');
		expect(heard.map((e) => [e.type, e.system, e.data])).toEqual([
			['web.visited', 'web.routes', { page: '/a' }],
			['web.left', 'pacha', {}]
		]);
	});
	it('never throws because a hook did', async () => {
		const errors: unknown[] = [];
		const pacha = createPacha({
			plugins: [],
			hooks: [
				{
					onEvent: () => {
						throw new Error('boom');
					}
				}
			],
			onHookError: (e) => void errors.push(e)
		});
		await expect(pacha.emit('x.y')).resolves.toBeUndefined();
		expect(errors).toHaveLength(1);
	});
});
