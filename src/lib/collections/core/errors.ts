/**
 * Everything a collection can throw is a `CollectionError`, whatever engine is behind it, so code that uses a
 * collection never has to know about drivers: catch the subclass you care about, or this base for "the storage failed".
 *
 * - `SchemaError`: the entity or the query does not fit the schema (a programming mistake, found on every engine alike).
 * - `UniqueViolationError`: a unique index would hold two entities with the same values.
 * - `StorageError`: the engine itself failed (connection lost, disk full, timeout...); the driver's error is in `cause`.
 */
export class CollectionError extends Error {
	constructor(
		message: string,
		/** The collection the error came from, when known. */
		readonly collection?: string,
		options?: { cause?: unknown }
	) {
		super(message, options);
		this.name = 'CollectionError';
	}
}

/** Raised when an entity or a query does not fit the schema. */
export class SchemaError extends CollectionError {
	constructor(message: string, collection?: string) {
		super(message, collection);
		this.name = 'SchemaError';
	}
}

/** Raised by `insert` (the id exists) and by `put`/`insert` (a unique index would hold two entities with the same values). */
export class UniqueViolationError extends CollectionError {
	constructor(collection: string) {
		super(`Unique constraint violated in collection "${collection}"`, collection);
		this.name = 'UniqueViolationError';
	}
}

/** The engine failed for a reason that is not about the data. The original error is `cause`. */
export class StorageError extends CollectionError {
	constructor(collection: string, cause: unknown) {
		super(
			`Collection "${collection}" failed: ${cause instanceof Error ? cause.message : String(cause)}`,
			collection,
			{ cause }
		);
		this.name = 'StorageError';
	}
}
