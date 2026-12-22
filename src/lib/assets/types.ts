import type { EntitySchema, Infer } from '../collections/core/index.js';
import type { Text } from '../i18n/index.js';

/** Points at one asset: a chart, a table, a quote... `kind` is the key of an `AssetKind`. */
export interface AssetRef {
	kind: string;
	id: string;
}

/** One version of something that embeds assets (a published revision of a document). Freezing is done per version. */
export interface AssetWithin extends AssetRef {
	version: string;
}

/** One version of an asset that keeps versions (a document's published revisions), as a person chooses between them. */
export interface AssetVersion {
	/** What `resolve` takes as `version` to get this one. */
	id: string;
	/** Short, for a list: `#3`, `v2`. */
	label: string;
	createdAt: Date;
	note?: string;
}

/** What a kind's `resolve` is given besides the id. */
export interface KindResolveOptions {
	/** A version of this very asset, from `versions`. Without it: the latest one. A kind with no versions ignores it. */
	version?: string;
	/** What the caller handed over, by default the request being served. */
	context?: unknown;
}

/** What a picker shows for one asset. */
export interface AssetItem {
	id: string;
	title: string;
	description?: string;
}

/**
 * A kind of reusable thing: a chart, a table, a quote. A plugin that owns one declares it in `definePlugin({ assets })`; documents
 * (and anything else that composes content) refer to it by `{ kind, id }` and never know what is behind it.
 *
 * The three roles are declared by what the kind says: it **produces** if it has `resolve` (the thing others embed), it **composes** if it
 * has `embeds` (it holds references to other kinds). Both is fine (an infographic that embeds charts and can itself be embedded); pacha
 * refuses to start if the kinds embed each other in a circle.
 *
 * Nothing here knows about Svelte: how a kind is drawn is `AssetUI`, which lives in the part of the plugin the browser loads.
 */
export interface AssetKind<T = unknown, S extends EntitySchema = EntitySchema> {
	/** Lowercase letters, digits and dashes, e.g. `chart`. It is stored in documents: do not rename it once in use. */
	key: string;
	/** Shown to people, in the insert menu. A string, or `msg(messages, 'kinds.chart')` to be translated. */
	label: Text;
	/**
	 * The schema of what this kind is, the same one the plugin gives to `collections(name, { schema })`: every collection opened with it holds
	 * assets of this kind, whatever the host called it. With it, pacha refuses to remove an asset that is still embedded somewhere
	 * (`AssetInUseError`), and, for a composer, keeps track of what it embeds.
	 */
	schema?: S;
	/**
	 * What renders needs, fetched on the server. `null` when the asset no longer exists. The result must be serializable: it reaches the
	 * renderer as `data`. A kind without it cannot be embedded by others (it may still embed them): it is a choice of what that kind is for today, not a rule of the model.
	 */
	resolve?(id: string, options?: KindResolveOptions): T | null | Promise<T | null>;
	/**
	 * For a kind that keeps versions (a document's revisions; a chart does not): the ones that can be served, newest first. `resolve`
	 * with no `version` serves the latest, and with one of these, that one. Creating versions is the job of the plugin that owns the kind.
	 */
	versions?(id: string): AssetVersion[] | Promise<AssetVersion[]>;
	/** What a picker offers `user`: their own, or everyone's if they may. Without it the kind cannot be picked from a list. */
	list?(
		user: { id?: string; email: string } | undefined,
		options: { query?: string; limit?: number }
	): AssetItem[] | Promise<AssetItem[]>;
	/**
	 * What happens to a published version when the asset changes afterwards. `'live'` (default): readers always see the current one.
	 * `'snapshot'`: what `resolve` returned when the version was created is kept, and that version always shows it.
	 */
	freeze?: 'live' | 'snapshot';
	/** For kinds that hold references to others. `refs` is pure: given a stored entity of the `schema`, the assets it embeds. */
	embeds?: {
		/** Which kinds it can embed. Omitted: every other kind that can be resolved. */
		kinds?: string[];
		refs(entity: Infer<S>): AssetRef[];
	};
	/** Plain-text stand-in, for search and previews. */
	text?: string;
}

/**
 * How a kind looks in the browser. The components are typed `unknown` so this package never depends on Svelte; a plugin ships it from the
 * part of its package the browser loads (never from the server entry), and the editor (@pacha-cms/harawi) mounts them.
 */
export interface AssetUI {
	/** The `key` of the `AssetKind` it draws. */
	key: string;
	label: string;
	/**
	 * Draws it for readers. Props: `{ data, ref, params, assets }`, `data` being what `resolve` returned on the server (`null` if it is gone) and
	 * `assets` every `AssetUI` the page knows, for a kind that draws others inside itself (a document with charts).
	 */
	Renderer: unknown;
	/** Draws it inside the editor, where `Renderer` would be too heavy or needs the page's context. Props: `{ ref, item, context }`. Default: a title. */
	Preview?: unknown;
	/**
	 * Makes a new one without leaving the document: the page where this kind is created (the one in the admin menu). The editor opens it
	 * in a dialog with `?embed=1` added; with that, the page hides its chrome, and when it has created something it tells its parent with
	 * `window.parent.postMessage({ type: ASSET_CREATED, kind, id }, location.origin)`. Without it, assets of this kind can only be picked.
	 */
	create?: { href: string };
}
