import type {
	Collection,
	CollectionFactory,
	EntitySchema,
	Infer
} from '../collections/core/index.js';
import { currentRequest } from '../hooks/index.js';
import { AssetInUseError } from './errors.js';
import { linkSchema, snapshotSchema } from './schemas.js';
import type { AssetLink, AssetSnapshot } from './schemas.js';
import type { AssetSystem } from './system.js';
import type { AssetItem, AssetKind, AssetRef, AssetWithin } from './types.js';

/** Builds the system pacha installs. `collections` is asked for only when there are kinds that need it. */
export function createAssets(
	kinds: AssetKind[],
	factory: () => CollectionFactory,
	names = { links: 'pacha_asset_links', snapshots: 'pacha_asset_snapshots' }
): AssetSystem {
	const byKey = new Map(kinds.map((kind) => [kind.key, kind]));
	let stores: { links: Collection<AssetLink>; snapshots: Collection<AssetSnapshot> } | undefined;
	const open = () => {
		if (!stores) {
			const collections = factory();
			stores = {
				links: collections(names.links, {
					schema: linkSchema,
					indexes: [{ fields: ['refKind', 'refId'] }, { fields: ['ownerKind', 'ownerId'] }]
				}),
				snapshots: collections(names.snapshots, {
					schema: snapshotSchema,
					indexes: [
						{ fields: ['ownerKind', 'ownerId', 'version', 'refKind', 'refId'], unique: true }
					]
				})
			};
		}
		return stores;
	};
	// Fail at startup, where the host can read the message, not the first time somebody embeds a chart.
	if (kinds.some((kind) => kind.schema || kind.freeze === 'snapshot')) open();

	const linkId = (owner: AssetRef, ref: AssetRef) =>
		`${owner.kind}:${owner.id}:${ref.kind}:${ref.id}`;
	const snapshotId = (within: AssetWithin, ref: AssetRef) =>
		`${within.kind}:${within.id}:${within.version}:${ref.kind}:${ref.id}`;
	const unique = (refs: AssetRef[]) => [
		...new Map(
			refs
				.filter((r) => typeof r.kind === 'string' && typeof r.id === 'string' && r.id)
				.map((r) => [`${r.kind}:${r.id}`, r])
		).values()
	];

	async function keep(within: AssetWithin, ref: AssetRef, late: boolean, context?: unknown) {
		const kind = byKey.get(ref.kind);
		if (kind?.freeze !== 'snapshot' || !kind.resolve) return undefined;
		const data = await kind.resolve(ref.id, { context });
		if (data === null || data === undefined) return null;
		await open().snapshots.put({
			id: snapshotId(within, ref),
			ownerKind: within.kind,
			ownerId: within.id,
			version: within.version,
			refKind: ref.kind,
			refId: ref.id,
			data,
			late,
			createdAt: new Date()
		});
		return data;
	}

	return {
		kinds: () => [...kinds],
		kind: (key) => byKey.get(key),

		async resolve(ref, options = {}) {
			const kind = byKey.get(ref.kind);
			if (!kind?.resolve) return null;
			const context = options.context ?? currentRequest();
			if (options.within && kind.freeze === 'snapshot') {
				const saved = await open().snapshots.get(snapshotId(options.within, ref));
				if (saved) return saved.data;
				// The announcement never arrived (a version made before this existed, a hook that failed): keep what is there now, and say so.
				try {
					const data = await keep(options.within, ref, true, context);
					if (data !== undefined) return data;
				} catch {
					// Showing the current one is better than showing nothing.
				}
			}
			return kind.resolve(ref.id, { context, version: options.version });
		},

		async versions(ref) {
			return (await byKey.get(ref.kind)?.versions?.(ref.id)) ?? [];
		},

		async options(user, query = {}) {
			const out: Record<string, AssetItem[]> = {};
			await Promise.all(
				kinds.map(async (kind) => {
					if (!kind.list) return;
					try {
						out[kind.key] = await kind.list(user, query);
					} catch {
						// One kind that cannot list must not hide the others.
					}
				})
			);
			return out;
		},

		async usedBy(ref) {
			const links = await open().links.find({ where: { refKind: ref.kind, refId: ref.id } });
			return links.map((link) => ({ kind: link.ownerKind, id: link.ownerId }));
		},

		async guard(ref) {
			const users = await this.usedBy(ref);
			if (users.length) throw new AssetInUseError(ref, users);
		},

		async track(owner, entity) {
			const kind = byKey.get(owner.kind);
			if (!kind?.embeds) return;
			const wanted = entity ? unique(kind.embeds.refs(entity as Infer<EntitySchema>)) : [];
			const { links } = open();
			const existing = await links.find({ where: { ownerKind: owner.kind, ownerId: owner.id } });
			const keepIds = new Set(wanted.map((ref) => linkId(owner, ref)));
			for (const link of existing) if (!keepIds.has(link.id)) await links.remove(link.id);
			const have = new Set(existing.map((link) => link.id));
			for (const ref of wanted) {
				const id = linkId(owner, ref);
				if (!have.has(id))
					await links.put({
						id,
						ownerKind: owner.kind,
						ownerId: owner.id,
						refKind: ref.kind,
						refId: ref.id,
						createdAt: new Date()
					});
			}
		},

		async freeze(within, refs) {
			for (const ref of unique(refs)) {
				if (await open().snapshots.get(snapshotId(within, ref))) continue;
				await keep(within, ref, false);
			}
		}
	};
}
