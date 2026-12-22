import { describe, expect, it } from 'vitest';
import type { Handle } from '@sveltejs/kit';
import { vi } from 'vitest';
import {
	AssetInUseError,
	AssetSystem,
	announceVersion,
	createPacha,
	defineSystem,
	definePlugin,
	provide
} from '../src/lib/index.js';
import type { AssetKind, AssetRef } from '../src/lib/index.js';
import { defineSchema, json, text } from '../src/lib/collections/core/index.js';
import type { Collection } from '../src/lib/collections/core/index.js';
import { memoryCollections } from '../src/lib/collections/memory.js';

vi.mock('@sveltejs/kit/hooks', () => ({ sequence: (...handles: Handle[]) => handles[0] }));

const chartSchema = defineSchema({ id: text(), title: text() });
const pageSchema = defineSchema({ id: text(), refs: json<AssetRef[]>() });
/** A schema of its own each time: a kind is recognised by its schema, so two kinds cannot share one. */
const schemaOfKind = () => defineSchema({ id: text(), refs: json<AssetRef[]>() });
type Chart = { id: string; title: string };
type Page = { id: string; refs: AssetRef[] };

const Stores = defineSystem<{
	charts: Collection<Chart>;
	pages: Collection<Page>;
	announce(version: string, refs: AssetRef[]): Promise<void>;
}>('demo.stores');

function setup(options: { freeze?: 'live' | 'snapshot'; extra?: AssetKind[] } = {}) {
	let titleOf = (chart: Chart) => chart.title;
	const chart: AssetKind<{ title: string }, typeof chartSchema> = {
		key: 'chart',
		label: 'Chart',
		schema: chartSchema,
		freeze: options.freeze,
		resolve: async (id) => {
			const found = await pacha.system(Stores).charts.get(id);
			return found ? { title: titleOf(found) } : null;
		},
		list: async (user) =>
			(await pacha.system(Stores).charts.find()).map((c) => ({
				id: c.id,
				title: user ? c.title : ''
			}))
	};
	const page: AssetKind<unknown, typeof pageSchema> = {
		key: 'page',
		label: 'Page',
		schema: pageSchema,
		embeds: { refs: (entity) => entity.refs }
	};
	const plugin = definePlugin({
		name: 'demo',
		assets: [chart as AssetKind, page, ...(options.extra ?? [])],
		systems: [
			provide(Stores, ({ collections, emit }) => ({
				charts: collections('demo_charts', { schema: chartSchema }),
				pages: collections('demo_pages', { schema: pageSchema }),
				announce: (version, refs) =>
					announceVersion(emit, { kind: 'page', id: 'p1', version }, refs)
			}))
		]
	});
	const pacha = createPacha({
		plugins: [plugin],
		collections: memoryCollections(),
		onHookError: (error) => {
			throw error;
		}
	});
	return {
		pacha,
		assets: pacha.system(AssetSystem),
		stores: pacha.system(Stores),
		rename: (fn: typeof titleOf) => (titleOf = fn)
	};
}

describe('assets', () => {
	it('resolve what a kind produces, and null for anything unknown', async () => {
		const { assets, stores } = setup();
		await stores.charts.put({ id: 'c1', title: 'Wages' });
		expect(await assets.resolve({ kind: 'chart', id: 'c1' })).toEqual({ title: 'Wages' });
		expect(await assets.resolve({ kind: 'chart', id: 'nope' })).toBeNull();
		expect(await assets.resolve({ kind: 'table', id: 'c1' })).toBeNull();
		expect(await assets.resolve({ kind: 'page', id: 'p1' })).toBeNull(); // composes only: nothing to embed
	});

	it('offers what each kind can list, to pick from', async () => {
		const { assets, stores } = setup();
		await stores.charts.put({ id: 'c1', title: 'Wages' });
		expect(await assets.options({ email: 'a@b.c' })).toEqual({
			chart: [{ id: 'c1', title: 'Wages' }]
		});
	});

	it('know who embeds what, kept by the writes to the composer', async () => {
		const { assets, stores } = setup();
		await stores.charts.put({ id: 'c1', title: 'A' });
		await stores.pages.put({
			id: 'p1',
			refs: [
				{ kind: 'chart', id: 'c1' },
				{ kind: 'chart', id: 'c1' }
			]
		});
		expect(await assets.usedBy({ kind: 'chart', id: 'c1' })).toEqual([{ kind: 'page', id: 'p1' }]);
		await stores.pages.put({ id: 'p1', refs: [] });
		expect(await assets.usedBy({ kind: 'chart', id: 'c1' })).toEqual([]);
	});

	it('refuse to remove an asset that is embedded, and allow it once it is not', async () => {
		const { stores } = setup();
		await stores.charts.put({ id: 'c1', title: 'A' });
		await stores.pages.put({ id: 'p1', refs: [{ kind: 'chart', id: 'c1' }] });
		await expect(stores.charts.remove('c1')).rejects.toBeInstanceOf(AssetInUseError);
		expect(await stores.charts.get('c1')).not.toBeNull();
		await stores.pages.remove('p1'); // a removed composer lets go of what it embedded
		expect(await stores.charts.remove('c1')).toBe(true);
	});

	describe('freezing', () => {
		it('a live kind always shows the current one', async () => {
			const { assets, stores, rename } = setup();
			await stores.charts.put({ id: 'c1', title: 'A' });
			await stores.announce('v1', [{ kind: 'chart', id: 'c1' }]);
			rename(() => 'B');
			expect(
				await assets.resolve(
					{ kind: 'chart', id: 'c1' },
					{ within: { kind: 'page', id: 'p1', version: 'v1' } }
				)
			).toEqual({ title: 'B' });
		});

		it('a snapshot kind keeps what it was when the version was announced', async () => {
			const { assets, stores, rename } = setup({ freeze: 'snapshot' });
			await stores.charts.put({ id: 'c1', title: 'A' });
			await stores.announce('v1', [{ kind: 'chart', id: 'c1' }]);
			rename(() => 'B');
			const within = { kind: 'page', id: 'p1', version: 'v1' };
			expect(await assets.resolve({ kind: 'chart', id: 'c1' }, { within })).toEqual({ title: 'A' });
			expect(await assets.resolve({ kind: 'chart', id: 'c1' })).toEqual({ title: 'B' }); // the draft is live
		});

		it('freezing twice keeps the first copy', async () => {
			const { assets, stores, rename } = setup({ freeze: 'snapshot' });
			await stores.charts.put({ id: 'c1', title: 'A' });
			await stores.announce('v1', [{ kind: 'chart', id: 'c1' }]);
			rename(() => 'B');
			await stores.announce('v1', [{ kind: 'chart', id: 'c1' }]);
			expect(
				await assets.resolve(
					{ kind: 'chart', id: 'c1' },
					{ within: { kind: 'page', id: 'p1', version: 'v1' } }
				)
			).toEqual({ title: 'A' });
		});

		it('a version nobody announced is frozen the first time it is read', async () => {
			const { assets, stores, rename } = setup({ freeze: 'snapshot' });
			await stores.charts.put({ id: 'c1', title: 'A' });
			const within = { kind: 'page', id: 'p1', version: 'old' };
			expect(await assets.resolve({ kind: 'chart', id: 'c1' }, { within })).toEqual({ title: 'A' });
			rename(() => 'B');
			expect(await assets.resolve({ kind: 'chart', id: 'c1' }, { within })).toEqual({ title: 'A' });
		});

		it('different versions keep different copies', async () => {
			const { assets, stores, rename } = setup({ freeze: 'snapshot' });
			await stores.charts.put({ id: 'c1', title: 'A' });
			await stores.announce('v1', [{ kind: 'chart', id: 'c1' }]);
			rename(() => 'B');
			await stores.announce('v2', [{ kind: 'chart', id: 'c1' }]);
			const at = (version: string) =>
				assets.resolve(
					{ kind: 'chart', id: 'c1' },
					{ within: { kind: 'page', id: 'p1', version } }
				);
			expect(await at('v1')).toEqual({ title: 'A' });
			expect(await at('v2')).toEqual({ title: 'B' });
		});
	});

	it('lets a kind both be embedded and embed others, keeping the chain of who uses whom', async () => {
		const infographic: AssetKind<unknown, ReturnType<typeof schemaOfKind>> = {
			key: 'infographic',
			label: 'Infographic',
			schema: schemaOfKind(),
			embeds: { kinds: ['chart'], refs: (entity) => entity.refs },
			resolve: async (id) => ({ id })
		};
		const { assets, stores } = setup({ extra: [infographic] });
		await stores.charts.put({ id: 'c1', title: 'A' });
		await assets.track({ kind: 'infographic', id: 'i1' }, { refs: [{ kind: 'chart', id: 'c1' }] });
		await assets.track({ kind: 'page', id: 'p1' }, { refs: [{ kind: 'infographic', id: 'i1' }] });
		expect(await assets.usedBy({ kind: 'chart', id: 'c1' })).toEqual([
			{ kind: 'infographic', id: 'i1' }
		]);
		expect(await assets.usedBy({ kind: 'infographic', id: 'i1' })).toEqual([
			{ kind: 'page', id: 'p1' }
		]);
		await expect(assets.guard({ kind: 'infographic', id: 'i1' })).rejects.toBeInstanceOf(
			AssetInUseError
		);
	});

	it('serves a version of an asset that keeps them, the latest by default', async () => {
		const history = ['v1', 'v2', 'v3'];
		const doc: AssetKind = {
			key: 'doc',
			label: 'Doc',
			resolve: (id, options) => ({ id, body: options?.version ?? history.at(-1) }),
			versions: () =>
				history
					.map((id, i) => ({ id, label: `#${i + 1}`, createdAt: new Date(2026, 0, i + 1) }))
					.reverse()
		};
		const { assets } = setup({ extra: [doc] });
		expect(await assets.resolve({ kind: 'doc', id: 'd1' })).toEqual({ id: 'd1', body: 'v3' });
		expect(await assets.resolve({ kind: 'doc', id: 'd1' }, { version: 'v1' })).toEqual({
			id: 'd1',
			body: 'v1'
		});
		expect((await assets.versions({ kind: 'doc', id: 'd1' })).map((v) => v.id)).toEqual([
			'v3',
			'v2',
			'v1'
		]);
		expect(await assets.versions({ kind: 'chart', id: 'c1' })).toEqual([]); // a kind without versions has none
		expect(await assets.versions({ kind: 'nope', id: 'x' })).toEqual([]);
	});

	describe('at startup', () => {
		const kind = (key: string, extra: Partial<AssetKind> = {}): AssetKind => ({
			key,
			label: key,
			resolve: () => ({}),
			...extra
		});
		const startBare = (...kinds: AssetKind[]) =>
			createPacha({ plugins: [definePlugin({ name: 'k', assets: kinds })] });
		const start = (...kinds: AssetKind[]) =>
			createPacha({
				plugins: [definePlugin({ name: 'k', assets: kinds })],
				collections: memoryCollections()
			});

		it('refuses bad or repeated keys', () => {
			expect(() => start(kind('Bad Key'))).toThrow(/Invalid asset kind/);
			expect(() => start(kind('a'), kind('a'))).toThrow(/declared twice/);
		});

		it('refuses a kind that embeds one nobody declares', () => {
			expect(() =>
				start(kind('doc', { schema: schemaOfKind(), embeds: { kinds: ['ghost'], refs: () => [] } }))
			).toThrow(/"ghost", which no installed plugin declares/);
		});

		it('refuses kinds that embed each other in a circle, even through a third', () => {
			const embeds = (kinds: string[]) => ({ kinds, refs: () => [] });
			expect(() =>
				start(
					kind('a', { schema: schemaOfKind(), embeds: embeds(['b']) }),
					kind('b', { schema: schemaOfKind(), embeds: embeds(['c']) }),
					kind('c', { schema: schemaOfKind(), embeds: embeds(['a']) })
				)
			).toThrow(/circle: a -> b -> c -> a/);
			expect(() =>
				start(kind('a', { schema: schemaOfKind(), embeds: { refs: () => [] } }))
			).not.toThrow(); // omitting `kinds` means every OTHER kind
			expect(() =>
				start(kind('a', { schema: schemaOfKind(), embeds: { kinds: ['a'], refs: () => [] } }))
			).toThrow(/circle: a -> a/); // unless it says so
			expect(() =>
				start(
					kind('a', { schema: schemaOfKind(), embeds: { refs: () => [] } }),
					kind('b', { schema: schemaOfKind(), embeds: { refs: () => [] } })
				)
			).toThrow(/circle: a -> b -> a/);
		});

		it('allows a composer that cannot itself be embedded to embed anything', () => {
			expect(() =>
				createPacha({
					plugins: [
						definePlugin({
							name: 'k',
							assets: [
								kind('chart'),
								{ key: 'doc', label: 'Doc', schema: schemaOfKind(), embeds: { refs: () => [] } }
							]
						})
					],
					collections: memoryCollections()
				})
			).not.toThrow();
		});

		it('needs collections when a kind keeps anything, and says where to give them', () => {
			expect(() => startBare(kind('chart', { schema: schemaOfKind() }))).toThrow(
				/needs collections/
			);
			expect(() => startBare(kind('chart'))).not.toThrow();
		});

		it('refuses two kinds with the same schema', () => {
			const shared = schemaOfKind();
			expect(() =>
				createPacha({
					plugins: [
						definePlugin({
							name: 'k',
							assets: [kind('a', { schema: shared }), kind('b', { schema: shared })]
						})
					],
					collections: memoryCollections()
				})
			).toThrow(/have the same `schema`/);
		});
	});

	it('can be replaced by the host like any system', () => {
		const mine: AssetSystem = {
			kinds: () => [],
			kind: () => undefined,
			resolve: async () => 'mine',
			versions: async () => [],
			options: async () => ({}),
			usedBy: async () => [],
			guard: async () => {},
			track: async () => {},
			freeze: async () => {}
		};
		const pacha = createPacha({ plugins: [], systems: [provide(AssetSystem, () => mine)] });
		expect(pacha.system(AssetSystem)).toBe(mine);
	});
});
