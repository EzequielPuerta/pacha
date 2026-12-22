import type { Handle } from '@sveltejs/kit';
import type { AssetKind } from '../assets/index.js';
import type { Hook } from '../hooks/index.js';
import type { MessageSet, Text } from '../i18n/index.js';
import type { Pacha } from '../pacha/index.js';
import type { PluginStorage, SystemProvider, SystemToken } from '../system/index.js';

/** A permission a plugin introduces, e.g. `{ key: 'posts.publish', label: 'Publicar posts' }`. */
export interface PermissionDef {
	key: string;
	/** Shown to people. A plain string, or `msg(messages, 'permissions.write')` to be translated. */
	label: Text;
	description?: string;
}

/**
 * A role a plugin (or the host) ships: a name for a bundle of permissions, ready to assign to people. The permissions must exist: declared
 * by some plugin, or by the host. `'*'` stands for all of them. The users plugin turns these into the roles people can have; it may let an
 * administrator create more, which are data and not code.
 */
export interface RoleDef {
	/** Lowercase letters, digits, dashes and underscores. */
	key: string;
	label: Text;
	permissions: string[];
}

/** One entry of the admin sidebar/menu. `permission` hides it from users who lack that permission. */
export interface NavItem {
	label: Text;
	href: string;
	permission?: string;
	icon?: unknown;
	/** Lower numbers come first. */
	order?: number;
}

/**
 * What a plugin gives to the CMS. Everything is optional: a plugin only declares what it contributes.
 * Its public API is its `systems`, reachable through `pacha.system(token)`.
 */
export interface Plugin {
	name: string;
	/** SvelteKit `handle`, composed with the other plugins' handlers in plugin order. */
	handle?: Handle;
	permissions?: PermissionDef[];
	/** Roles this plugin ships, built from its own permissions and anyone else's. */
	roles?: RoleDef[];
	adminNav?: NavItem[];
	/**
	 * What must be installed. A plugin name (a string) must come earlier in the list; a system token must be provided by
	 * some installed plugin or by `createPacha({ systems })`, wherever it appears.
	 */
	requires?: Array<string | SystemToken<unknown>>;
	/** The kinds of reusable things this plugin owns (a chart, a table, a quote) that other assets, such as documents, can embed. See `AssetKind`. */
	assets?: AssetKind[];
	/** The systems this plugin provides. Their tokens are named `<plugin name>.<system>`. */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	systems?: SystemProvider<any>[];
	/** Ways this plugin takes part in what every system does: refusing, recording, reacting. See `Hook`. */
	hooks?: Hook[];
	/** What this plugin says to people, in every language it ships (see `defineMessages`). Asked for as `<plugin name>.<key>`. */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	messages?: MessageSet<any> | MessageSet<any>[];
	/** Where this plugin's data lives when it must not use pacha's default (see `PluginStorage`). */
	storage?: PluginStorage;
	/** Called once `createPacha` has built every system, with the finished `pacha`. Factories that return getters bind it with `composition`. */
	onCompose?: (pacha: Pacha) => void;
}

export function definePlugin(plugin: Plugin): Plugin {
	if (!plugin.name || !/^[a-z][a-z0-9-]*$/.test(plugin.name)) {
		throw new Error(
			`Invalid plugin name "${plugin.name}": use lowercase letters, digits and dashes.`
		);
	}
	for (const { token } of plugin.systems ?? []) {
		if (!token.name.startsWith(`${plugin.name}.`) && !token.name.startsWith('pacha.')) {
			throw new Error(
				`Plugin "${plugin.name}" provides "${token.name}", but a plugin only provides systems named "${plugin.name}.<system>" (or one of pacha's own contracts, "pacha.<contract>", such as the authorizer). To replace a system of another plugin, pass it to createPacha({ systems }).`
			);
		}
	}
	return plugin;
}
