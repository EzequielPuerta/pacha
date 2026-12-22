import { CollectionError, StorageError } from './errors.js';
import type { Collection, CollectionOptions, IndexDef, Query } from './interface.js';
import { SchemaError } from './errors.js';
import { normalizeIndexes } from './indexes.js';
import {
	checkKeyName,
	entityFromStored,
	entityToStored,
	generateId,
	storedSchema,
	validateEntity
} from './schema.js';
import type { EntitySchema } from './schema.js';
import { parseWhere } from './where.js';

/**
 * The base every adapter's collection extends, so the rules of the contract are enforced in one place and
 * an adapter cannot forget them:
 *
 * - writes are checked against the schema (`validateEntity`) before the engine sees them;
 * - an error that is not already a `CollectionError` (a dropped connection, a full disk...) is wrapped in a
 *   `StorageError` with the driver's error as `cause`, so callers never depend on a driver's error types.
 *
 * - the key is called `id` in every entity, and `key` in storage when the host chose another name. The base translates entities,
 *   filters, orderings and indexes both ways, so an adapter works with **stored** entities only: it builds its columns or documents
 *   from `this.schema` (the stored schema) and reads the key from `this.keyField`. When no custom key was chosen both are what you
 *   expect (`this.schema` is the schema, `this.keyField` is `'id'`) and nothing is translated.
 *
 * An adapter implements the `do*` methods with plain engine code and throws `UniqueViolationError` when the engine
 * reports a unique violation (it knows its own error codes). Escape hatches (`native`, `findNative`) live on the
 * subclass, outside the base: what they return goes through `fromStored`. `doFind` and `doCount` must reject unknown fields with `resolvePath`.
 */
export abstract class BaseCollection<T extends { id: string }> implements Collection<T> {
	/** The schema as storage sees it: `id` is called `keyField`. Build columns and documents from this one. */
	protected readonly schema: EntitySchema;
	/** What storage calls the key: `'id'` unless the host chose another name. */
	protected readonly keyField: string;
	/** The schema entities have: the key is `id`. */
	readonly #entitySchema: EntitySchema;

	constructor(
		/** The name used in error messages. */
		protected readonly name: string,
		schema: EntitySchema,
		/** Awaited before every operation, for databases that connect lazily. It does not cover an adapter's own escape hatches. */
		private readonly ready?: () => Promise<unknown>,
		/** What storage calls the key (`CollectionOptions.key`). */
		key = 'id'
	) {
		checkKeyName(schema, key, name);
		this.#entitySchema = schema;
		this.keyField = key;
		this.schema = storedSchema(schema, key);
	}

	/** An entity as storage holds it (`id` under the name of the key). For what an adapter hands to its engine. */
	protected toStored(entity: T): T {
		return entityToStored(entity, this.keyField) as T;
	}
	/** An entity as the rest of pacha sees it. An adapter's escape hatches return entities through this. */
	protected fromStored(stored: T): T {
		return entityFromStored<T>(stored as Record<string, unknown>, this.keyField);
	}
	/** The indexes asked for, checked against the schema, with `id` called what storage calls it. */
	protected storedIndexes(options: CollectionOptions): IndexDef[] {
		return normalizeIndexes(options).map((index) => ({
			...index,
			fields: index.fields.map((field) => this.#storedPath(field))
		}));
	}
	/** A field path as storage calls it: only `id` changes. */
	#storedPath(path: string) {
		return path === 'id' ? this.keyField : path;
	}
	/** Refuses what `where` may not say, as an entity sees it, and says it as storage does. */
	#storedWhere(where: Query['where']): Query['where'] {
		parseWhere(this.#entitySchema, where, this.name);
		return (
			where &&
			Object.fromEntries(
				Object.entries(where).map(([path, condition]) => [this.#storedPath(path), condition])
			)
		);
	}

	protected abstract doGet(id: string): Promise<T | null>;
	/** Insert or replace by id. The entity is already validated. */
	protected abstract doPut(entity: T): Promise<void>;
	/** Insert only if the id is free, atomically. The entity is already validated. */
	protected abstract doInsert(entity: T): Promise<void>;
	protected abstract doRemove(id: string): Promise<boolean>;
	protected abstract doFind(query: Query): Promise<T[]>;
	protected abstract doCount(where?: Query['where']): Promise<number>;

	get(id: string) {
		return this.#run(async () => {
			const found = await this.doGet(id);
			return found && this.fromStored(found);
		});
	}
	put(entity: T) {
		return this.#run(() => {
			validateEntity(this.#entitySchema, entity, this.name);
			return this.doPut(this.toStored(entity));
		});
	}
	insert(entity: T) {
		return this.#run(() => {
			validateEntity(this.#entitySchema, entity, this.name);
			return this.doInsert(this.toStored(entity));
		});
	}
	async create(data: Omit<T, 'id'>): Promise<T> {
		const id = generateId(this.#entitySchema);
		if (id === null)
			throw new SchemaError(
				`"${this.name}": cannot create without an id: declare \`id: uuid()\` in its schema to have one generated, or use insert with an id of your own`,
				this.name
			);
		const entity = { ...data, id } as T;
		await this.insert(entity);
		return entity;
	}
	remove(id: string) {
		return this.#run(() => this.doRemove(id));
	}
	find(query: Query = {}) {
		return this.#run(async () => {
			const where = this.#storedWhere(query.where);
			if (query.orderBy) parseWhere(this.#entitySchema, { [query.orderBy.field]: null }, this.name);
			const orderBy = query.orderBy && {
				...query.orderBy,
				field: this.#storedPath(query.orderBy.field)
			};
			return (await this.doFind({ ...query, where, orderBy })).map((stored) =>
				this.fromStored(stored)
			);
		});
	}
	count(where?: Query['where']) {
		return this.#run(() => this.doCount(this.#storedWhere(where)));
	}

	async #run<R>(operation: () => Promise<R>): Promise<R> {
		try {
			await this.ready?.();
			return await operation();
		} catch (error) {
			throw error instanceof CollectionError ? error : new StorageError(this.name, error);
		}
	}
}
