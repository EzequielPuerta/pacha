import type { EntitySchema, Infer } from './schema.js';

/** Values a collection can filter on. A `Date` is for `datetime` fields. */
export type Scalar = string | number | boolean | Date | null;

/**
 * A comparison instead of a plain value, to filter by range or by a list: `{ gte: 5, lt: 10 }`, `{ in: ['a', 'b'] }`.
 * All the operators given must hold. The field and the operands must be of the same kind (text compares with strings, integers
 * and reals with numbers, datetimes with `Date`s), and an entity whose field is `null` or absent never matches. Booleans have no
 * order, so they take `in` only. Strings compare by their characters. Inside a `json` field only strings and numbers compare.
 */
export interface Range {
	lt?: string | number | Date;
	lte?: string | number | Date;
	gt?: string | number | Date;
	gte?: string | number | Date;
	in?: Array<string | number | boolean | Date>;
}

/** What a `where` entry accepts: a value (equality, `null` meaning "no value") or a `Range`. */
export type Condition = Scalar | Range;

export interface Query {
	/** All the filters must hold. Keys may be dotted paths into nested objects (`owner.id`); a value means equality, a `Range` a comparison. */
	where?: Record<string, Condition>;
	orderBy?: { field: string; direction?: 'asc' | 'desc' };
	limit?: number;
}

/**
 * An index the host asks the database to keep. Plugins declare the ones they need when they ask for a
 * collection; adapters create them where the database supports it.
 *
 * - A **unique** index is a constraint, so every adapter must enforce it (`put` and `insert` throw
 *   `UniqueViolationError`). An entity takes part in a unique index only when every indexed field has a
 *   non-null value, so entities that lack the field never clash with each other.
 * - A plain index is a performance hint: an adapter that cannot build one may ignore it.
 */
export interface IndexDef {
	/** Dotted paths, as in `Query.where`. More than one field makes a compound index. */
	fields: string[];
	unique?: boolean;
}

export interface CollectionOptions<S extends EntitySchema = EntitySchema> {
	/** The shape of the entities. Required: SQL adapters build real columns from it and every adapter validates against it. */
	schema: S;
	indexes?: IndexDef[];
	/**
	 * What the database calls the key, when it must not be `id` (a legacy table whose primary key is `codigo`). Entities keep calling it
	 * `id`: the translation happens once, in `BaseCollection`, and an adapter only says where its key lives. Chosen by the host
	 * (`createPacha({ keys })`), never by the plugin that asks for the collection.
	 */
	key?: string;
}

/**
 * The one storage shape the content plugins (khipu, harawi...) are written against: entities
 * identified by `id`, described by a schema, found by equality and by range. Implement it for any database and every
 * plugin built on it works there. Entities hold what the schema's fields say: text, numbers, booleans, `Date`s and JSON.
 */
export interface Collection<T extends { id: string }> {
	get(id: string): Promise<T | null>;
	/** Inserts, or replaces the entity that has the same id. @throws UniqueViolationError when a unique index is violated by another entity */
	put(entity: T): Promise<void>;
	/** Inserts only if the id is free; the check and the write are one atomic step. @throws UniqueViolationError */
	insert(entity: T): Promise<void>;
	/**
	 * Stores a new entity and gives it an id: the data is everything but the `id`, and what comes back is the entity as stored. Only for
	 * schemas that declare `id: uuid()`; with `id: text()` there is nothing to generate it from, so it throws `SchemaError` and you use
	 * `insert` with an id of your own.
	 */
	create(data: Omit<T, 'id'>): Promise<T>;
	/** `false` when there was nothing to remove. */
	remove(id: string): Promise<boolean>;
	find(query?: Query): Promise<T[]>;
	count(where?: Query['where']): Promise<number>;
}

/** Creates the collection for a name. Plugins ask for the names they need; the host decides where they live. */
export type CollectionFactory = <S extends EntitySchema>(
	name: string,
	options: CollectionOptions<S>
) => Collection<Infer<S>>;
