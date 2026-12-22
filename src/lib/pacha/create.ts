import { sequence } from '@sveltejs/kit/hooks';
import type { Handle } from '@sveltejs/kit';
import { AssetSystem, assetsHook, createAssets, validateKinds } from '../assets/index.js';
import type { CollectionFactory } from '../collections/core/index.js';
import { emitEvent, hookCollection, runInRequest } from '../hooks/index.js';
import type { Hook, HookErrorHandler } from '../hooks/index.js';
import type { Text } from '../i18n/index.js';
import type { Plugin } from '../plugins/plugin.js';
import { provide, renameCollections } from '../system/index.js';
import type {
	StorageOverride,
	SystemContext,
	SystemProvider,
	SystemToken
} from '../system/index.js';
import { setupLocales } from './locales.js';
import { gatherPlugins } from './plugins.js';
import type { Pacha, PachaOptions } from './types.js';

interface Entry {
	provider: SystemProvider<unknown>;
	plugin: Plugin | null;
	replaced: boolean;
}

/** Composes plugins into one CMS: validates the set, merges hooks, permissions and navigation, and builds every system. */
export function createPacha(options: PachaOptions): Pacha {
	const { plugins, byName, permissions, roles } = gatherPlugins(options);
	const i18n = setupLocales(plugins, options);
	// Labels are asked of `t` when they are read, in the language of the request that reads them.
	const shown = <T extends { label: Text }>(items: T[]) =>
		items.map((item) => ({ ...item, label: i18n.text(item.label) }));

	const registry = new Map<string, Entry>();
	for (const plugin of plugins) {
		for (const provider of plugin.systems ?? []) {
			if (registry.has(provider.token.name))
				throw new Error(`System "${provider.token.name}" is provided twice.`);
			registry.set(provider.token.name, { provider, plugin, replaced: false });
		}
	}
	for (const provider of options.systems ?? []) {
		const existing = registry.get(provider.token.name);
		registry.set(provider.token.name, {
			provider,
			plugin: existing?.plugin ?? null,
			replaced: existing !== undefined
		});
	}
	for (const plugin of plugins) {
		for (const required of plugin.requires ?? []) {
			if (typeof required !== 'string' && !registry.has(required.name)) {
				throw new Error(
					`Plugin "${plugin.name}" needs the system "${required.name}", and no installed plugin provides it. Install the plugin that does, or provide it with createPacha({ systems }).`
				);
			}
		}
	}

	const assetKinds = plugins.flatMap((plugin) => plugin.assets ?? []);
	validateKinds(assetKinds);
	// Reusable assets are part of pacha, not of any plugin: there is always a system for them. A host may replace it like any other.
	if (!registry.has(AssetSystem.name)) {
		registry.set(AssetSystem.name, {
			provider: provide(AssetSystem, (context) =>
				createAssets(assetKinds, () => context.collections, options.assetNames)
			),
			plugin: null,
			replaced: false
		});
	}

	const hooks: Hook[] = [
		...plugins.flatMap((plugin) => plugin.hooks ?? []),
		...(options.hooks ?? [])
	];
	// Tracking what documents embed, protecting what is embedded and freezing versions are done by a hook, so no plugin can forget them.
	if (assetKinds.length) hooks.push(assetsHook(assetKinds, () => resolve(AssetSystem, [])));
	const onHookError: HookErrorHandler =
		options.onHookError ??
		((error, hook, phase) =>
			console.error(`A hook failed in "${phase}" (the operation went ahead):`, error, hook));
	const instances = new Map<string, unknown>();

	/** Most specific wins: the system's own entry, the plugin's, then pacha's. A replacement system uses pacha's. */
	function storageFor(entry: Entry): StorageOverride {
		const name = entry.provider.token.name;
		const storage = entry.replaced ? undefined : entry.plugin?.storage;
		// A contract of pacha's ("pacha.authorizer") has no name of the plugin's own to look up.
		const own =
			entry.plugin && name.startsWith(`${entry.plugin.name}.`)
				? storage?.systems?.[name.slice(entry.plugin.name.length + 1)]
				: undefined;
		const collections = own?.collections ?? storage?.collections ?? options.collections;
		const names = own?.names ?? storage?.names ?? options.names;
		const keys = own?.keys ?? storage?.keys ?? options.keys;
		const renamed =
			collections && (names || keys) ? renameCollections(collections, names, keys) : collections;
		// Hooks see the name the plugin asked for, so what they are told does not change when the host renames the database's collections.
		const hooked: CollectionFactory | undefined =
			renamed && hooks.length
				? (asked, collectionOptions) =>
						hookCollection(
							renamed(asked, collectionOptions),
							{ name: asked, system: name, schema: collectionOptions.schema },
							hooks,
							onHookError
						)
				: renamed;
		return { collections: hooked, blobs: own?.blobs ?? storage?.blobs ?? options.blobs };
	}

	function resolve<T>(token: SystemToken<T>, chain: string[]): T {
		const entry = registry.get(token.name);
		if (!entry) {
			const known = [...registry.keys()].join(', ') || 'none';
			throw new Error(
				`System "${token.name}" does not exist: no installed plugin provides it (systems: ${known}).`
			);
		}
		if (instances.has(token.name)) return instances.get(token.name) as T;
		if (chain.includes(token.name))
			throw new Error(
				`Systems depend on each other in a circle: ${[...chain, token.name].join(' -> ')}.`
			);

		const next = [...chain, token.name];
		const storage = storageFor(entry);
		const context: SystemContext = {
			get collections() {
				if (!storage.collections) {
					throw new Error(
						`System "${token.name}" needs collections and none were given. Pass \`collections\` to createPacha({ collections }), to the plugin${entry.plugin ? ` ("${entry.plugin.name}")` : ''}, or to this system.`
					);
				}
				return storage.collections;
			},
			get blobs() {
				if (!storage.blobs) {
					throw new Error(
						`System "${token.name}" needs a blob store and none was given. Pass \`blobs\` to createPacha({ blobs }), to the plugin${entry.plugin ? ` ("${entry.plugin.name}")` : ''}, or to this system.`
					);
				}
				return storage.blobs;
			},
			system: (other) => resolve(other, next),
			permissions: () => shown(permissions),
			roles: () => shown(roles),
			emit: (type, data = {}) => pacha.emit(type, data, token.name)
		};
		const value = entry.provider.build(context) as T;
		instances.set(token.name, value);
		return value;
	}

	const handlers = plugins.flatMap((plugin) => (plugin.handle ? [plugin.handle] : []));
	const composed: Handle =
		handlers.length === 0 ? ({ event, resolve }) => resolve(event) : sequence(...handlers);
	// Everything a request does can be traced back to it (who asked), even deep inside a system.
	const handle: Handle = ({ event, resolve }) =>
		runInRequest(event, () => {
			// Before any plugin's handler, so all of them (and every load and action) know the language.
			(event.locals as { locale?: string }).locale = i18n.resolve(event);
			return composed({ event, resolve });
		});

	const pacha: Pacha = {
		handle,
		plugins,
		permissions: () => shown(permissions),
		roles: () => shown(roles),
		adminNav: (can) =>
			shown(
				plugins
					.flatMap((plugin) => plugin.adminNav ?? [])
					.filter((item) => !item.permission || !can || can(item.permission))
					.sort((a, b) => (a.order ?? 100) - (b.order ?? 100))
			),
		assetKinds: () => [...assetKinds],
		system: (token) => resolve(token, []),
		systems: () =>
			[...registry.values()].map(({ provider, plugin, replaced }) => ({
				name: provider.token.name,
				plugin: plugin?.name ?? null,
				replaced
			})),
		locale: i18n.locale,
		locales: i18n.locales,
		t: i18n.t,
		scoped: i18n.scoped,
		translator: i18n.translator,
		text: i18n.text,
		setLocale: i18n.setLocale,
		missingMessages: i18n.missingMessages,
		has: (name) => byName.has(name),
		emit: (type, data = {}, source = 'pacha') =>
			emitEvent(hooks, { type, system: source, data }, onHookError)
	};
	// Built now, not on first use: a missing database or a dependency cycle fails at startup, not in the first request.
	for (const entry of registry.values()) resolve(entry.provider.token, []);
	for (const plugin of plugins) plugin.onCompose?.(pacha);
	return pacha;
}
