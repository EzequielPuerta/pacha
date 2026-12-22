import type { BlobStore } from '../blobs/core/index.js';
import type { CollectionFactory } from '../collections/core/index.js';

/**
 * The names a plugin asks its collections for are its own (`chakana_users`). `CollectionNames` lets the host choose the real ones:
 * an exact map (`{ chakana_users: 'users' }`, anything not listed keeps its name) or a function (`(name) => name.replace(/^chakana_/, '')`).
 */
export type CollectionNames = Record<string, string> | ((name: string) => string);

/**
 * What the database calls the key of a collection, when it is not `id` (a legacy table whose primary key is `codigo`). The same shape as
 * `CollectionNames`, keyed by the name the plugin asks for: `{ chakana_users: 'codigo' }`, or a function that returns `undefined` for the
 * collections that keep `id`. Entities keep calling it `id`: it is the adapter's business and nobody else notices.
 */
export type CollectionKeys = Record<string, string> | ((name: string) => string | undefined);

/** Where one system, or a whole plugin, keeps its data when it must not use pacha's default. */
export interface StorageOverride {
	collections?: CollectionFactory;
	blobs?: BlobStore;
	/** The real names of the collections. The most specific level that gives them wins, and they apply to whichever factory is in use. */
	names?: CollectionNames;
	/** What the key of a collection is called in the database, for those where it is not `id`. Resolved like `names`. */
	keys?: CollectionKeys;
}

/**
 * A plugin's own storage choice. Resolution, from most to least specific: the system's entry in `systems`,
 * then the plugin's `collections`/`blobs`, then the ones given to `createPacha`.
 */
export interface PluginStorage extends StorageOverride {
	/** Keyed by the system's own name: for the token `khipu.datasets`, `datasets`. */
	systems?: Record<string, StorageOverride>;
}

/**
 * Wraps a collection factory so every name a system asks for goes through `names` first, and so a collection whose key the host called
 * something else (`keys`) is told so. It is the one place where either is decided: adapters only provide them.
 */
export function renameCollections(
	factory: CollectionFactory,
	names?: CollectionNames,
	keys?: CollectionKeys
): CollectionFactory {
	const rename = !names
		? (name: string) => name
		: typeof names === 'function'
			? names
			: (name: string) => names[name] ?? name;
	const keyOf = !keys
		? () => undefined
		: typeof keys === 'function'
			? keys
			: (name: string) => keys[name];
	return (name, options) => {
		const actual = rename(name);
		if (typeof actual !== 'string' || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(actual)) {
			throw new Error(
				`Invalid collection name ${JSON.stringify(actual)}, mapped from "${name}": use letters, digits and underscores, not starting with a digit.`
			);
		}
		const key = keyOf(name);
		return factory(actual, key === undefined ? options : { ...options, key });
	};
}
