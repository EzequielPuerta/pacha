import { describe } from 'vitest';
import type { Collection, CollectionOptions } from '../collections/core/index.js';
import { opener } from './shared/fixtures.js';
import type { Fixture } from './shared/fixtures.js';
import { basicCases } from './cases/basics.js';
import { idCases } from './cases/ids.js';
import { indexCases } from './cases/indexes.js';
import { queryCases } from './cases/queries.js';
import { schemaCases } from './cases/schema.js';
import { itemSchema } from './shared/items.js';
import type { Item, Open } from './shared/items.js';

/** Builds a collection with the schema and indexes it is given. Called once per test, so it must return an EMPTY collection each time. */
export type CollectionFactoryFixture = (
	options: CollectionOptions
) => Promise<Fixture<Collection<Item>>> | Fixture<Collection<Item>>;

/** Run from an adapter's test file. `factory` must return an EMPTY collection each time. Every case of `./cases` runs. */
export function collectionConformance(label: string, factory: CollectionFactoryFixture): void {
	describe(`Collection conformance: ${label}`, () => {
		const openWith = opener(factory);
		// By default a collection of the test items; a test may pass its own schema and indexes.
		const open: Open = (options = {}) =>
			openWith({ schema: itemSchema, ...options } as CollectionOptions);

		basicCases(open);
		queryCases(open);
		idCases(open);
		schemaCases(open);
		indexCases(open);
	});
}
