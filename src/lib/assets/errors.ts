import type { AssetRef } from './types.js';

/** Raised when an asset is removed while something still embeds it. */
export class AssetInUseError extends Error {
	constructor(
		readonly asset: AssetRef,
		readonly usedBy: AssetRef[]
	) {
		super(
			`Cannot remove ${asset.kind} "${asset.id}": it is embedded in ${usedBy.length} other ${usedBy.length === 1 ? 'thing' : 'things'} (${usedBy
				.slice(0, 3)
				.map((u) => `${u.kind} "${u.id}"`)
				.join(', ')}${usedBy.length > 3 ? ', …' : ''}). Take it out of there first.`
		);
		this.name = 'AssetInUseError';
	}
}
