import type { CollectionOptions, IndexDef } from './interface.js';
import { resolvePath } from './schema.js';

/** Validates the field paths of the indexes a collection was asked to keep, against its schema. */
export function normalizeIndexes(options: CollectionOptions): IndexDef[] {
	return (options.indexes ?? []).map((index) => {
		if (!index.fields.length) throw new Error('An index needs at least one field');
		for (const field of index.fields) resolvePath(options.schema, field);
		return { fields: [...index.fields], unique: index.unique === true };
	});
}
