import type { Hook } from '../hooks/index.js';
import { VERSION_CREATED } from './events.js';
import type { AssetSystem } from './system.js';
import type { AssetKind, AssetRef } from './types.js';

/** The hook that makes assets work everywhere: tracks composers, protects what is embedded, freezes versions. Added by `createPacha` when there are kinds. */
export function assetsHook(kinds: AssetKind[], assets: () => AssetSystem): Hook {
	const bySchema = new Map(kinds.filter((kind) => kind.schema).map((kind) => [kind.schema!, kind]));
	return {
		collections: (_name, schema) => bySchema.has(schema),
		async before(event) {
			if (event.operation === 'remove' && event.id)
				await assets().guard({ kind: bySchema.get(event.schema)!.key, id: event.id });
		},
		async after(event) {
			const kind = bySchema.get(event.schema);
			if (!kind?.embeds || !event.id) return;
			const owner = { kind: kind.key, id: event.id };
			if (event.operation === 'remove') await assets().track(owner, null);
			else if (event.entity) await assets().track(owner, event.entity);
		},
		async onEvent(event) {
			if (event.type !== VERSION_CREATED) return;
			const { kind, id, version, refs } = event.data as {
				kind: string;
				id: string;
				version: string;
				refs: AssetRef[];
			};
			await assets().freeze({ kind, id, version }, refs ?? []);
		}
	};
}
