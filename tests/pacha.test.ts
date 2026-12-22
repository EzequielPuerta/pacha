import { describe, it, expect, vi } from 'vitest';
import type { Handle, RequestEvent } from '@sveltejs/kit';
import { createPacha, definePlugin } from '../src/lib/index.js';

// Kit's real `sequence` needs the server's request store; a plain composition is enough to check order here.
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

const event = { locals: {} as Record<string, unknown> } as unknown as RequestEvent;

describe('definePlugin', () => {
	it('rejects names that are not lowercase slugs', () => {
		expect(() => definePlugin({ name: 'Bad Name' })).toThrow(/Invalid plugin name/);
	});
});

describe('createPacha', () => {
	it('composes plugin hooks in plugin order', async () => {
		const order: string[] = [];
		const make = (name: string) =>
			definePlugin({
				name,
				handle: async ({ event, resolve }) => {
					order.push(name);
					return resolve(event);
				}
			});
		const pacha = createPacha({ plugins: [make('first'), make('second')] });
		await pacha.handle({ event, resolve: vi.fn().mockResolvedValue(new Response('ok')) });
		expect(order).toEqual(['first', 'second']);
	});

	it('works without any hook', async () => {
		const pacha = createPacha({ plugins: [definePlugin({ name: 'quiet' })] });
		const res = await pacha.handle({ event, resolve: async () => new Response('ok') });
		expect(await res.text()).toBe('ok');
	});

	it('refuses a plugin whose dependency is missing or comes later', () => {
		const needy = definePlugin({ name: 'needy', requires: ['base'] });
		expect(() => createPacha({ plugins: [needy] })).toThrow(/requires "base"/);
		expect(() => createPacha({ plugins: [needy, definePlugin({ name: 'base' })] })).toThrow(
			/requires "base"/
		);
		expect(() => createPacha({ plugins: [definePlugin({ name: 'base' }), needy] })).not.toThrow();
	});

	it('refuses duplicated plugins and permissions', () => {
		const a = definePlugin({ name: 'a', permissions: [{ key: 'x.do', label: 'X' }] });
		expect(() => createPacha({ plugins: [a, a] })).toThrow(/twice/);
		const b = definePlugin({ name: 'b', permissions: [{ key: 'x.do', label: 'X again' }] });
		expect(() => createPacha({ plugins: [a, b] })).toThrow(
			/Permission "x.do" is declared more than once \(the last time by plugin "b"\)/
		);
	});

	it('merges permissions and filters the admin menu by what the user can do', () => {
		const pacha = createPacha({
			plugins: [
				definePlugin({
					name: 'a',
					permissions: [{ key: 'a.read', label: 'Leer' }],
					adminNav: [
						{ label: 'Secret', href: '/admin/secret', permission: 'a.secret', order: 1 },
						{ label: 'Home', href: '/admin', order: 0 }
					]
				}),
				definePlugin({ name: 'b', adminNav: [{ label: 'B', href: '/admin/b' }] })
			]
		});
		expect(pacha.permissions().map((p) => p.key)).toEqual(['a.read']);
		expect(pacha.adminNav().map((n) => n.label)).toEqual(['Home', 'Secret', 'B']);
		expect(pacha.adminNav(() => false).map((n) => n.label)).toEqual(['Home', 'B']);
	});

	it('installs what a plugin factory returns, as it is, next to plain plugins', () => {
		const factoryResult = {
			plugin: definePlugin({ name: 'made', permissions: [{ key: 'made.do', label: 'Do' }] }),
			helper: () => 1
		};
		const pacha = createPacha({ plugins: [factoryResult, definePlugin({ name: 'plain' })] });
		expect(pacha.plugins.map((p) => p.name)).toEqual(['made', 'plain']);
		expect(pacha.has('made')).toBe(true);
		expect(pacha.permissions().map((p) => p.key)).toEqual(['made.do']);
	});

	it('takes permissions that belong to no plugin from the host, refusing duplicates', () => {
		const a = definePlugin({ name: 'a', permissions: [{ key: 'a.read', label: 'A' }] });
		const pacha = createPacha({
			plugins: [a],
			permissions: [{ key: 'api.run', label: 'Run pipelines' }]
		});
		expect(pacha.permissions().map((p) => p.key)).toEqual(['a.read', 'api.run']);
		expect(() =>
			createPacha({ plugins: [a], permissions: [{ key: 'a.read', label: 'Again' }] })
		).toThrow(/declared more than once \(the last time by createPacha\(\{ permissions \}\)\)/);
	});

	it('gathers the roles plugins ship, and checks their permissions exist', () => {
		const a = definePlugin({
			name: 'a',
			permissions: [
				{ key: 'a.read', label: 'A' },
				{ key: 'a.write', label: 'W' }
			],
			roles: [{ key: 'reader', label: 'Reader', permissions: ['a.read'] }]
		});
		const b = definePlugin({
			name: 'b',
			roles: [
				{ key: 'author', label: 'Author', permissions: ['a.read', 'a.write', 'api.run'] },
				{ key: 'boss', label: 'Boss', permissions: ['*'] }
			]
		});
		const pacha = createPacha({ plugins: [a, b], permissions: [{ key: 'api.run', label: 'Run' }] });
		expect(pacha.roles().map((r) => r.key)).toEqual(['reader', 'author', 'boss']);

		const typo = definePlugin({
			name: 'c',
			roles: [{ key: 'oops', label: 'Oops', permissions: ['a.writ'] }]
		});
		expect(() => createPacha({ plugins: [a, typo] })).toThrow(
			/Role "oops" of plugin "c" grants "a.writ", which no plugin declares\. Did you mean "a.write"\?/
		);
		expect(() =>
			createPacha({
				plugins: [
					a,
					definePlugin({ name: 'd', roles: [{ key: 'reader', label: 'Again', permissions: [] }] })
				]
			})
		).toThrow(/Role "reader" is shipped by more than one plugin/);
	});

	it('tells whether a plugin is installed', () => {
		const pacha = createPacha({ plugins: [definePlugin({ name: 'a' })] });
		expect(pacha.has('a')).toBe(true);
		expect(pacha.has('b')).toBe(false);
	});
});
