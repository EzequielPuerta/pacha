import { describe, expect, it } from 'vitest';
import {
	AssetSystem,
	AuthorizerSystem,
	composition,
	createPacha,
	defineSystem,
	definePlugin,
	provide
} from '../src/lib/index.js';
import type { CollectionFactory } from '../src/lib/collections/core/index.js';
import { defineSchema, text } from '../src/lib/collections/core/index.js';
import { memoryCollections } from '../src/lib/collections/memory.js';
import { MemoryBlobStore } from '../src/lib/blobs/memory.js';

const Greeter = defineSystem<{ hello(): string }>('greet.greeter');
const Shouter = defineSystem<{ shout(): string }>('greet.shouter');
const noteSchema = defineSchema({ id: text(), body: text() });

describe('defineSystem', () => {
	it('wants "<plugin>.<system>" names', () => {
		for (const bad of [
			'greeter',
			'Greet.greeter',
			'greet.',
			'.greeter',
			'greet.a.b',
			'greet greeter'
		]) {
			expect(() => defineSystem(bad)).toThrow(/Invalid system name/);
		}
		expect(Greeter.name).toBe('greet.greeter');
	});
});

describe('systems', () => {
	it('are provided by plugins and found through their token', () => {
		const pacha = createPacha({
			plugins: [
				definePlugin({ name: 'greet', systems: [provide(Greeter, () => ({ hello: () => 'hi' }))] })
			]
		});
		expect(pacha.system(Greeter).hello()).toBe('hi');
		expect(pacha.systems().filter((s) => s.plugin !== null)).toEqual([
			{ name: 'greet.greeter', plugin: 'greet', replaced: false }
		]);
		expect(pacha.systems().map((s) => s.name)).toContain('pacha.assets'); // always there
	});

	it('are built once, and can depend on each other whatever the order', () => {
		let built = 0;
		const pacha = createPacha({
			plugins: [
				definePlugin({
					name: 'greet',
					systems: [
						provide(Shouter, ({ system }) => ({
							shout: () => system(Greeter).hello().toUpperCase()
						})),
						provide(Greeter, () => (built++, { hello: () => 'hi' }))
					]
				})
			]
		});
		expect(pacha.system(Shouter).shout()).toBe('HI');
		pacha.system(Greeter);
		expect(built).toBe(1);
	});

	it('are built when pacha is created, so a mistake fails at startup', () => {
		const needy = definePlugin({
			name: 'needy',
			systems: [provide(defineSystem('needy.thing'), ({ collections }) => collections)]
		});
		expect(() => createPacha({ plugins: [needy] })).toThrow(
			/System "needy.thing" needs collections and none were given/
		);
	});

	it('refuse dependency cycles, naming them', () => {
		const A = defineSystem<unknown>('loop.a');
		const B = defineSystem<unknown>('loop.b');
		const loop = definePlugin({
			name: 'loop',
			systems: [provide(A, ({ system }) => system(B)), provide(B, ({ system }) => system(A))]
		});
		expect(() => createPacha({ plugins: [loop] })).toThrow(/circle: loop.a -> loop.b -> loop.a/);
	});

	it('a plugin may only provide its own names', () => {
		expect(() =>
			definePlugin({ name: 'other', systems: [provide(Greeter, () => ({ hello: () => '' }))] })
		).toThrow(/only provides systems named "other\./);
	});

	it('refuse duplicates and unknown tokens, listing what exists', () => {
		const make = () =>
			definePlugin({ name: 'greet', systems: [provide(Greeter, () => ({ hello: () => '' }))] });
		expect(() => createPacha({ plugins: [make(), { ...make(), name: 'greet2' }] })).toThrow(
			/provided twice/
		);
		const pacha = createPacha({ plugins: [make()] });
		expect(() => pacha.system(Shouter)).toThrow(/does not exist.*systems: greet.greeter/);
	});

	it('can be required by token, in any order, with a clear error', () => {
		const user = definePlugin({ name: 'user', requires: [Greeter] });
		const provider = definePlugin({
			name: 'greet',
			systems: [provide(Greeter, () => ({ hello: () => '' }))]
		});
		expect(() => createPacha({ plugins: [user] })).toThrow(
			/Plugin "user" needs the system "greet.greeter"/
		);
		expect(() => createPacha({ plugins: [user, provider] })).not.toThrow();
		expect(() => createPacha({ plugins: [provider, user] })).not.toThrow();
		expect(() =>
			createPacha({ plugins: [user], systems: [provide(Greeter, () => ({ hello: () => '' }))] })
		).not.toThrow();
	});

	it("can be replaced by the host, which is the host's own responsibility", () => {
		const pacha = createPacha({
			plugins: [
				definePlugin({
					name: 'greet',
					systems: [
						provide(Greeter, () => ({ hello: () => 'plugin' })),
						provide(Shouter, ({ system }) => ({ shout: () => system(Greeter).hello() }))
					]
				})
			],
			systems: [provide(Greeter, () => ({ hello: () => 'host' }))]
		});
		expect(pacha.system(Greeter).hello()).toBe('host');
		expect(pacha.system(Shouter).shout()).toBe('host');
		expect(pacha.systems().find((s) => s.name === 'greet.greeter')).toEqual({
			name: 'greet.greeter',
			plugin: 'greet',
			replaced: true
		});
	});

	it('can come from the host alone', () => {
		const Extra = defineSystem<number>('host.extra');
		expect(createPacha({ plugins: [], systems: [provide(Extra, () => 7)] }).system(Extra)).toBe(7);
	});

	it('see the permissions and roles of the whole installation', () => {
		const Seen = defineSystem<string[]>('greet.seen');
		const pacha = createPacha({
			plugins: [
				definePlugin({
					name: 'a',
					permissions: [{ key: 'a.do', label: 'Do' }],
					roles: [{ key: 'doer', label: 'Doer', permissions: ['a.do'] }]
				}),
				definePlugin({
					name: 'greet',
					systems: [
						provide(Seen, ({ permissions, roles }) => [
							...permissions().map((p) => p.key),
							...roles().map((r) => r.key)
						])
					]
				})
			],
			permissions: [{ key: 'host.x', label: 'X' }]
		});
		expect(pacha.system(Seen)).toEqual(['a.do', 'host.x', 'doer']);
	});

	it('see the asset kinds every plugin declares', () => {
		const Kinds = defineSystem<string[]>('greet.kinds');
		const pacha = createPacha({
			plugins: [
				definePlugin({
					name: 'a',
					assets: [{ key: 'chart', label: 'Chart', resolve: () => ({}) }]
				}),
				definePlugin({
					name: 'greet',
					systems: [
						provide(Kinds, ({ system }) =>
							system(AssetSystem)
								.kinds()
								.map((k) => k.key)
						)
					]
				})
			]
		});
		expect(pacha.system(Kinds)).toEqual(['chart']);
		expect(pacha.assetKinds().map((k) => k.key)).toEqual(['chart']);
	});
});

describe('where a system keeps its data', () => {
	const Notes = defineSystem<{ where: CollectionFactory; blobs: unknown }>('notes.notes');
	const Pins = defineSystem<{ where: CollectionFactory }>('notes.pins');
	const pluginWith = (storage?: Parameters<typeof definePlugin>[0]['storage']) =>
		definePlugin({
			name: 'notes',
			storage,
			systems: [
				provide(Notes, ({ collections, blobs }) => ({ where: collections, blobs })),
				provide(Pins, ({ collections }) => ({ where: collections }))
			]
		});
	const [fromPacha, fromPlugin, fromSystem] = [
		memoryCollections(),
		memoryCollections(),
		memoryCollections()
	];
	const [blobsPacha, blobsPlugin] = [new MemoryBlobStore(), new MemoryBlobStore()];

	it("is pacha's default for every system", () => {
		const pacha = createPacha({
			plugins: [pluginWith()],
			collections: fromPacha,
			blobs: blobsPacha
		});
		expect(pacha.system(Notes).where).toBe(fromPacha);
		expect(pacha.system(Pins).where).toBe(fromPacha);
		expect(pacha.system(Notes).blobs).toBe(blobsPacha);
	});

	it('the plugin may choose its own for all its systems', () => {
		const pacha = createPacha({
			plugins: [pluginWith({ collections: fromPlugin, blobs: blobsPlugin })],
			collections: fromPacha,
			blobs: blobsPacha
		});
		expect(pacha.system(Notes).where).toBe(fromPlugin);
		expect(pacha.system(Pins).where).toBe(fromPlugin);
		expect(pacha.system(Notes).blobs).toBe(blobsPlugin);
	});

	it('and one of its systems may choose another, while the rest follow the plugin', () => {
		const pacha = createPacha({
			plugins: [
				pluginWith({ collections: fromPlugin, systems: { pins: { collections: fromSystem } } })
			],
			collections: fromPacha,
			blobs: blobsPacha
		});
		expect(pacha.system(Notes).where).toBe(fromPlugin);
		expect(pacha.system(Pins).where).toBe(fromSystem);
		expect(pacha.system(Notes).blobs).toBe(blobsPacha);
	});

	it('works with real collections: two systems can share a database or not', async () => {
		const shared = memoryCollections();
		const pacha = createPacha({
			plugins: [
				definePlugin({
					name: 'notes',
					systems: [provide(Notes, ({ collections }) => ({ where: collections, blobs: null }))]
				})
			],
			collections: shared
		});
		await pacha
			.system(Notes)
			.where('notes_all', { schema: noteSchema })
			.put({ id: '1', body: 'x' });
		expect(await shared('notes_all', { schema: noteSchema }).get('1')).toEqual({
			id: '1',
			body: 'x'
		});
	});
});

describe('the authorizer', () => {
	const people = { ana: ['read'] } as Record<string, string[]>;
	const knowsPeople = definePlugin({
		name: 'people',
		systems: [
			provide(AuthorizerSystem, () => ({
				can: async (user, permission) => (people[user.email] ?? []).includes(permission)
			}))
		]
	});
	const protects = definePlugin({ name: 'guard', requires: [AuthorizerSystem] });

	it("is provided by whichever plugin knows about people, under a name that is pacha's own", async () => {
		const pacha = createPacha({ plugins: [knowsPeople, protects] });
		expect(AuthorizerSystem.name).toBe('pacha.authorizer');
		expect(await pacha.system(AuthorizerSystem).can({ email: 'ana' }, 'read')).toBe(true);
		expect(await pacha.system(AuthorizerSystem).can({ email: 'ana' }, 'write')).toBe(false);
		expect(pacha.systems().find((s) => s.name === 'pacha.authorizer')).toEqual({
			name: 'pacha.authorizer',
			plugin: 'people',
			replaced: false
		});
	});

	it('is required by a plugin that protects something, and pacha refuses to start without it', () => {
		expect(() => createPacha({ plugins: [protects] })).toThrow(
			/Plugin "guard" needs the system "pacha.authorizer"/
		);
		expect(() => createPacha({ plugins: [protects, knowsPeople] })).not.toThrow();
	});

	it('can be replaced by the host like any other system, and no other contract name is free to use', () => {
		const pacha = createPacha({
			plugins: [knowsPeople],
			systems: [provide(AuthorizerSystem, () => ({ can: async () => true }))]
		});
		expect(pacha.systems().find((s) => s.name === 'pacha.authorizer')?.replaced).toBe(true);
		expect(() =>
			definePlugin({ name: 'x', systems: [provide(defineSystem<number>('other.thing'), () => 1)] })
		).toThrow(/pacha's own contracts/);
	});
});

describe('collection names', () => {
	const Notes = defineSystem<string[]>('notes.notes');
	const Pins = defineSystem<string[]>('notes.pins');
	/** A system that records the names it asked for, after the host's renaming. */
	const plugin = (storage?: Parameters<typeof definePlugin>[0]['storage']) =>
		definePlugin({
			name: 'notes',
			storage,
			systems: [
				provide(
					Notes,
					({ collections }) => (collections('notes_all', { schema: noteSchema }), [...asked])
				),
				provide(
					Pins,
					({ collections }) => (collections('notes_pins', { schema: noteSchema }), [...asked])
				)
			]
		});
	let asked: string[] = [];
	const spy = () => {
		asked = [];
		const inner = memoryCollections();
		return ((name: string, options: never) => (
			asked.push(name),
			inner(name, options)
		)) as ReturnType<typeof memoryCollections>;
	};

	it('can be an exact map, where what is not listed keeps its name', () => {
		createPacha({ plugins: [plugin()], collections: spy(), names: { notes_all: 'notes' } });
		expect(asked).toEqual(['notes', 'notes_pins']);
	});

	it('can be a function, such as one that drops the plugin prefix', () => {
		createPacha({
			plugins: [plugin()],
			collections: spy(),
			names: (name) => name.replace(/^notes_/, '')
		});
		expect(asked).toEqual(['all', 'pins']);
	});

	it('follows the same levels as the collections: the system, the plugin, pacha', () => {
		createPacha({
			plugins: [
				plugin({
					names: (n) => `plugin_${n}`,
					systems: { pins: { names: { notes_pins: 'pinned' } } }
				})
			],
			collections: spy(),
			names: (n) => `pacha_${n}`
		});
		expect(asked).toEqual(['plugin_notes_all', 'pinned']);
	});

	it('applies to whichever factory a level chose, and refuses a name that is not an identifier', () => {
		const own = spy();
		createPacha({
			plugins: [plugin({ collections: own, names: { notes_all: 'a', notes_pins: 'b' } })],
			collections: memoryCollections()
		});
		expect(asked).toEqual(['a', 'b']);
		expect(() =>
			createPacha({ plugins: [plugin()], collections: spy(), names: { notes_all: 'not valid!' } })
		).toThrow(/Invalid collection name "not valid!", mapped from "notes_all"/);
	});
});

describe('composition', () => {
	it('explains itself until the plugin has been composed, then reads through the tokens', () => {
		const host = composition('demo');
		const plugin = definePlugin({
			name: 'demo',
			systems: [provide(defineSystem<number>('demo.answer'), () => 42)],
			onCompose: host.bind
		});
		expect(() => host.pacha).toThrow(/demo: it has not been composed yet.*createPacha/);
		const pacha = createPacha({ plugins: [plugin] });
		expect(host.pacha).toBe(pacha);
		expect(host.pacha.system(defineSystem<number>('demo.answer'))).toBe(42);
	});

	it('is called after every system exists, and sees a system the host replaced', () => {
		const Answer = defineSystem<number>('demo.answer');
		let seen: number | undefined;
		const plugin = definePlugin({
			name: 'demo',
			systems: [provide(Answer, () => 1)],
			onCompose: (p) => void (seen = p.system(Answer))
		});
		createPacha({ plugins: [plugin], systems: [provide(Answer, () => 2)] });
		expect(seen).toBe(2);
	});
});

describe('keys the database calls something else', () => {
	const Notes = defineSystem<{ asked: Array<{ name: string; key?: string }> }>('notes.notes');
	const spy = () => {
		const asked: Array<{ name: string; key?: string }> = [];
		const factory = ((name: string, options: { key?: string }) => (
			asked.push({ name, key: options.key }),
			memoryCollections()(name, options as never)
		)) as unknown as CollectionFactory;
		return { asked, factory };
	};
	const plugin = (storage?: Parameters<typeof definePlugin>[0]['storage']) =>
		definePlugin({
			name: 'notes',
			storage,
			systems: [
				provide(
					Notes,
					({ collections }) => (
						collections('notes_a', { schema: defineSchema({ id: text() }) }),
						collections('notes_b', { schema: defineSchema({ id: text() }) }),
						{ asked: [] }
					)
				)
			]
		});

	it('are handed to the collection by the name the plugin asked for, only for the ones the host chose', () => {
		const { asked, factory } = spy();
		createPacha({
			plugins: [plugin()],
			collections: factory,
			names: { notes_a: 'a' },
			keys: { notes_a: 'codigo' }
		});
		expect(asked).toEqual([
			{ name: 'a', key: 'codigo' },
			{ name: 'notes_b', key: undefined }
		]);
	});
	it('may be a function, and the most specific level wins like names do', () => {
		const first = spy();
		createPacha({
			plugins: [plugin()],
			collections: first.factory,
			keys: (name) => (name === 'notes_b' ? 'pk' : undefined)
		});
		expect(first.asked).toEqual([
			{ name: 'notes_a', key: undefined },
			{ name: 'notes_b', key: 'pk' }
		]);

		const second = spy();
		createPacha({
			plugins: [plugin({ keys: { notes_a: 'mine' } })],
			collections: second.factory,
			keys: { notes_a: 'theirs', notes_b: 'theirs' }
		});
		expect(second.asked).toEqual([
			{ name: 'notes_a', key: 'mine' },
			{ name: 'notes_b', key: undefined }
		]);
	});
	it('are refused when they clash with a field or are not identifiers, when the collection is built', () => {
		expect(() =>
			createPacha({
				plugins: [
					definePlugin({
						name: 'notes',
						systems: [
							provide(
								Notes,
								({ collections }) => (
									collections('c', { schema: defineSchema({ id: text(), title: text() }) }),
									{ asked: [] }
								)
							)
						]
					})
				],
				collections: memoryCollections(),
				keys: { c: 'title' }
			})
		).toThrow(/already has a field/);
	});
});

describe('composition().lazy', () => {
	it('builds once from the composed pacha, keeps it, and builds again for another pacha', () => {
		const host = composition('x');
		let built = 0;
		const routes = host.lazy((pacha) => ({ pacha, n: ++built }));
		expect(() => routes()).toThrow(/has not been composed yet/);
		const first = createPacha({ plugins: [] });
		host.bind(first);
		expect(routes()).toBe(routes());
		expect(routes().pacha).toBe(first);
		expect(built).toBe(1);
		const second = createPacha({ plugins: [] });
		host.bind(second);
		expect(routes().pacha).toBe(second);
		expect(built).toBe(2);
	});
});
