import type { EntitySchema } from '../collections/core/index.js';
import type { AssetKind } from './types.js';

const KEY = /^[a-z][a-z0-9-]*$/;

/** Checks the kinds installed together: keys, references to kinds that are not there, kinds that embed each other in a circle. */
export function validateKinds(kinds: AssetKind[]): void {
	const byKey = new Map<string, AssetKind>();
	const bySchema = new Map<EntitySchema, AssetKind>();
	for (const kind of kinds) {
		if (!KEY.test(kind.key))
			throw new Error(
				`Invalid asset kind "${kind.key}": use lowercase letters, digits and dashes.`
			);
		if (byKey.has(kind.key)) throw new Error(`Asset kind "${kind.key}" is declared twice.`);
		byKey.set(kind.key, kind);
		if (kind.schema) {
			const other = bySchema.get(kind.schema);
			if (other)
				throw new Error(
					`Asset kinds "${other.key}" and "${kind.key}" have the same \`schema\`: a schema describes one kind.`
				);
			bySchema.set(kind.schema, kind);
		}
		if (kind.embeds && !kind.schema)
			throw new Error(
				`Asset kind "${kind.key}" embeds other kinds, so it must say which \`schema\` describes it: that is how pacha learns what it embeds.`
			);
	}
	const embeddable = (key: string) => typeof byKey.get(key)?.resolve === 'function';
	// `kinds` omitted means every other kind that can be resolved: a kind does not embed itself unless it says so.
	const edges = (kind: AssetKind): string[] =>
		kind.embeds
			? (kind.embeds.kinds ??
				kinds.filter((k) => k.key !== kind.key && embeddable(k.key)).map((k) => k.key))
			: [];
	for (const kind of kinds) {
		for (const target of kind.embeds?.kinds ?? []) {
			if (!byKey.has(target))
				throw new Error(
					`Asset kind "${kind.key}" embeds "${target}", which no installed plugin declares.`
				);
		}
	}
	const state = new Map<string, 1 | 2>();
	const visit = (key: string, path: string[]) => {
		if (state.get(key) === 2) return;
		if (state.get(key) === 1)
			throw new Error(
				`Asset kinds embed each other in a circle: ${[...path.slice(path.indexOf(key)), key].join(' -> ')}.`
			);
		state.set(key, 1);
		for (const next of edges(byKey.get(key)!)) visit(next, [...path, key]);
		state.set(key, 2);
	};
	for (const kind of kinds) visit(kind.key, []);
}
