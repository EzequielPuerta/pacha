import { boolean, defineSchema, json, real, text } from '../../collections/core/index.js';
import type { Collection, CollectionOptions } from '../../collections/core/index.js';

export const itemSchema = defineSchema({
	id: text(),
	owner: text({ optional: true }),
	title: text({ optional: true }),
	n: real({ optional: true }),
	done: boolean({ optional: true }),
	tags: json<string[]>({ optional: true }),
	meta: json<{ a: number; deep?: { b: string } }>({ optional: true })
});
export type Item = {
	id: string;
	owner?: string;
	title?: string;
	n?: number;
	done?: boolean;
	tags?: string[];
	meta?: { a: number; deep?: { b: string } };
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
} & Record<string, any>;

/** Opens an empty collection of the test items; a case may pass its own schema, indexes or key. */
export type Open = (options?: Partial<CollectionOptions>) => Promise<Collection<Item>>;
