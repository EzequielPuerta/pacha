import type { Cookies, Handle } from '@sveltejs/kit';
import type { BlobStore } from '../blobs/core/index.js';
import type { AssetKind } from '../assets/index.js';
import type { CollectionFactory } from '../collections/core/index.js';
import type { Hook, HookErrorHandler } from '../hooks/index.js';
import type {
	Catalog,
	LocaleOptions,
	MessageSet,
	Resolved,
	ScopedTranslate,
	Text,
	Translate
} from '../i18n/index.js';
import type { NavItem, PermissionDef, Plugin, RoleDef } from '../plugins/plugin.js';
import type {
	CollectionKeys,
	CollectionNames,
	SystemProvider,
	SystemToken
} from '../system/index.js';

/** What `createPacha` installs: a plugin, or what a plugin's factory returns (`createChakana(...)`), which carries its plugin in `plugin`. */
export type Installable = Plugin | { plugin: Plugin };

export interface PachaOptions {
	/** In the order they run. A plugin factory's result can go in as it is: `[chakana, khipu, harawi]`. */
	plugins: Installable[];
	/** Where every system keeps its collections, unless its plugin (or the system itself) says otherwise. */
	collections?: CollectionFactory;
	/** Where every system keeps its files, unless its plugin (or the system itself) says otherwise. */
	blobs?: BlobStore;
	/** Permissions that belong to no plugin, such as those of a service beside the app. They can be assigned to roles like any other. */
	permissions?: PermissionDef[];
	/** Hooks of the host: its own validations, its own recording. Plugins ship theirs too (`definePlugin({ hooks })`). */
	hooks?: Hook[];
	/** Told when a hook that must not break anything (`after`, `failed`, an event) throws. @default console.error */
	onHookError?: HookErrorHandler;
	/** The languages the app offers and how one is picked for each request. By default `es` and `en`, from the cookie, then the browser. */
	locales?: LocaleOptions;
	/**
	 * What the app says itself, by language and full key (`{ en: { 'khipu.nav.datasets': 'Data' } }`). It wins over what the plugins ship, and it is how
	 * an app adds a language the plugins do not have (`pt`): whatever it leaves out falls back to the default language.
	 */
	messages?: Record<string, Catalog>;
	/** The real names of the collections, for every system that does not choose its own: `(name) => 'cms_' + name`, or `{ chakana_users: 'users' }`. */
	names?: CollectionNames;
	/** What the key of a collection is called in the database, for those where it is not `id` (`{ chakana_users: 'codigo' }`). Entities keep calling it `id`. */
	keys?: CollectionKeys;
	/** The real names of the two collections assets keep (who embeds what, frozen copies), when not `pacha_asset_links` and `pacha_asset_snapshots`. */
	assetNames?: { links: string; snapshots: string };
	/**
	 * Systems that replace the ones plugins provide, or add new ones. Replacing is your responsibility: the system
	 * must honour what the plugin expects of that token (plugins ship a conformance suite for it).
	 */
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	systems?: SystemProvider<any>[];
}

export interface SystemInfo {
	name: string;
	/** The plugin that provides it; `null` when it comes from `createPacha({ systems })` alone. */
	plugin: string | null;
	/** `true` when `createPacha({ systems })` replaced the plugin's own. */
	replaced: boolean;
}

export interface Pacha {
	/** All plugin handlers, composed with `sequence`, in plugin order. */
	handle: Handle;
	plugins: readonly Plugin[];
	/** Every permission declared by any plugin, and by the host. */
	permissions(): Resolved<PermissionDef>[];
	/** Every role shipped by any plugin. */
	roles(): Resolved<RoleDef>[];
	/** The admin menu, sorted, keeping only what `can` allows (everything when `can` is omitted). */
	adminNav(can?: (permission: string) => boolean): Resolved<NavItem>[];
	/** Every kind of asset declared by any plugin. The assets themselves are `pacha.system(AssetSystem)`. */
	assetKinds(): AssetKind[];
	/** The system behind a token, built from the plugin that provides it (or from the host's replacement). */
	system<T>(token: SystemToken<T>): T;
	/** Every system that exists. */
	systems(): SystemInfo[];
	/** The language of the request being served; the default one outside a request. Also `event.locals.locale`. */
	locale(): string;
	/** Every language the app offers. */
	locales(): string[];
	/** Translates into the language of the request being served. Keys are `<plugin>.<key>`; a missing one comes back as itself. */
	t: Translate;
	/** `t` for one plugin's messages, without its name in the key (`pacha.scoped(khipuMessages)('nav.datasets')`), in the language of the request being served. */
	scoped<C extends Catalog>(set: MessageSet<C>): ScopedTranslate<C>;
	/** `t` for a given language, for code that is not serving a request (an email, a job). */
	translator(locale: string): Translate;
	/** Shows a `Text` (a label) in the language of the request being served. */
	text(value: Text): string;
	/** Remembers the person's language in a cookie, so the next requests use it. Throws if the app does not offer it. */
	setLocale(cookies: Cookies, locale: string): void;
	/** The keys the plugins ship in the default language that `locale` does not have yet, for whoever is adding a language. */
	missingMessages(locale: string): string[];
	/** Whether a plugin is installed. */
	has(name: string): boolean;
	/**
	 * Says that something worth knowing happened, to every hook that listens, for code that is not a system (a plugin's routes). A system
	 * says it with the `emit` of its context. `source` is who is saying it, as a hook will see it. Never throws.
	 */
	emit(type: string, data?: Record<string, unknown>, source?: string): Promise<void>;
}
