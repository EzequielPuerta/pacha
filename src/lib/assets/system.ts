import { defineSystem } from '../system/index.js';
import type { AssetItem, AssetKind, AssetRef, AssetVersion, AssetWithin } from './types.js';

export interface ResolveOptions {
	/** A version of the asset itself (see `AssetKind.versions`). Without it: the latest. */
	version?: string;
	/** The version being read (of whatever embeds the asset). For a `snapshot` kind it gets the copy frozen with that version. */
	within?: AssetWithin;
	/** Handed to `resolve`. */
	context?: unknown;
}

/**
 * The reusable things of the CMS, as every plugin sees them. pacha installs it always; replace it (`createPacha({ systems })`) only if
 * you know what you are doing.
 */
export interface AssetSystem {
	kinds(): AssetKind[];
	kind(key: string): AssetKind | undefined;
	/** What an asset's renderer needs. `null` if the kind or the asset does not exist. */
	resolve(ref: AssetRef, options?: ResolveOptions): Promise<unknown | null>;
	/** The versions of an asset that keeps them, newest first; empty for a kind that has none. */
	versions(ref: AssetRef): Promise<AssetVersion[]>;
	/** What each kind offers `user` to pick from, keyed by kind. A kind that fails to list is left out. */
	options(
		user: { id?: string; email: string } | undefined,
		options?: { query?: string; limit?: number }
	): Promise<Record<string, AssetItem[]>>;
	/** Everything that embeds this asset. */
	usedBy(ref: AssetRef): Promise<AssetRef[]>;
	/** Throws `AssetInUseError` when something embeds it. Pacha calls it before an asset is removed. */
	guard(ref: AssetRef): Promise<void>;
	/** Records what `owner` embeds now (`null` entity: it is gone). Pacha calls it after a composer is written. */
	track(owner: AssetRef, entity: Record<string, unknown> | null): Promise<void>;
	/** Keeps a copy of every `snapshot` asset in `refs`, for this version. Pacha calls it when a version is announced. */
	freeze(within: AssetWithin, refs: AssetRef[]): Promise<void>;
}

/** The token for `AssetSystem`. */
export const AssetSystem = defineSystem<AssetSystem>('pacha.assets');
