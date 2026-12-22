import type { BlobStore } from '../blobs/core/index.js';
import type { CollectionFactory } from '../collections/core/index.js';
import type { Resolved } from '../i18n/index.js';
import type { PermissionDef, RoleDef } from '../plugins/plugin.js';
import type { SystemToken } from './token.js';

/** What a system needs to be built. Everything is resolved for this system: the storage it must use, and the other systems it depends on. */
export interface SystemContext {
	/** The collection factory this system must use. Throws, explaining where to set it, if nobody gave one. */
	readonly collections: CollectionFactory;
	/** The blob store this system must use. Throws, explaining where to set it, if nobody gave one. */
	readonly blobs: BlobStore;
	/** Another system, built on demand (a dependency cycle is an error). */
	system<T>(token: SystemToken<T>): T;
	/** Every permission the installed plugins and the host declare. */
	permissions(): Resolved<PermissionDef>[];
	/** Every role the installed plugins ship. */
	roles(): Resolved<RoleDef>[];
	/** Says that something worth knowing happened (a login failed), to every hook that listens. Never throws. Name it `<plugin>.<what>`. */
	emit(type: string, data?: Record<string, unknown>): Promise<void>;
}

/** How to build one system. Created with `provide`. */
export interface SystemProvider<T = unknown> {
	readonly token: SystemToken<T>;
	build(context: SystemContext): T;
}

/** Declares that a plugin provides a system, and how to build it once pacha knows where the data lives. */
export function provide<T>(
	token: SystemToken<T>,
	build: (context: SystemContext) => T
): SystemProvider<T> {
	return { token, build };
}
