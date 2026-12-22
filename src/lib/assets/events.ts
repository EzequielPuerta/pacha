import type { AssetRef, AssetWithin } from './types.js';

/** The message an embedded creation page sends to the editor that opened it, with the `kind` and `id` it created. */
export const ASSET_CREATED = 'pacha:asset-created';

/** Tells that a version of something exists, so its `snapshot` assets are kept. Emit it with `announceVersion`. */
export const VERSION_CREATED = 'pacha.version-created';

/** Says a version was created: `within` is the thing versioned, `refs` what it embeds. Call it where revisions are made. */
export function announceVersion(
	emit: (type: string, data?: Record<string, unknown>) => Promise<void>,
	within: AssetWithin,
	refs: AssetRef[]
): Promise<void> {
	return emit(VERSION_CREATED, { kind: within.kind, id: within.id, version: within.version, refs });
}
