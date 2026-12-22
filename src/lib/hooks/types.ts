import type { RequestEvent } from '@sveltejs/kit';
import type { EntitySchema, Query } from '../collections/core/index.js';

/** What can be done to a collection. Only the writes reach a hook unless it asks for reads. */
export type CollectionOperation = 'get' | 'find' | 'count' | 'put' | 'insert' | 'remove';

/** One thing being done to a collection. The same `operationId` reaches `before`, `after` and `failed`, so they can be matched. */
export interface CollectionEvent {
	operationId: string;
	/** The name the plugin asked for (`chakana_users`), not the one the host chose for the database. */
	collection: string;
	/** The system that owns the collection (`chakana.users`), or `null` when it was not asked from a system. */
	system: string | null;
	operation: CollectionOperation;
	/** The shape of the entities. Hand an entity to `redactEntity(schema, …)` before you store or show it: `sensitive` fields are hidden. */
	schema: EntitySchema;
	/** For `get`, `put`, `insert` and `remove`. */
	id?: string;
	/** For `put` and `insert`: what is about to be written. Not redacted. */
	entity?: Record<string, unknown>;
	/** For `put` and `remove`, when a hook asked for it (`needsPrevious`): what was there before, or `null`. */
	previous?: Record<string, unknown> | null;
	/** For `find` and `count`. */
	query?: Query;
	/** The request being served, if there is one. */
	request?: RequestEvent;
}

export interface CollectionResult extends CollectionEvent {
	/** What the operation returned: the entity, a list, a count, whether something was removed. */
	result: unknown;
}

export interface CollectionFailure extends CollectionEvent {
	error: unknown;
}

/** Something meaningful that a system says happened ("a login failed"), as opposed to a write it did to a collection. */
export interface DomainEvent {
	/** Named `<plugin>.<what>`, for example `chakana.login-failed`. */
	type: string;
	/** The system that emitted it. */
	system: string;
	data: Record<string, unknown>;
	request?: RequestEvent;
}

/**
 * A way to take part in what the systems do, without changing them: to refuse an operation, to record it, to react to it. A host
 * passes them to `createPacha({ hooks })`, a plugin ships them in `definePlugin({ hooks })`.
 *
 * - `before` runs first, one hook after another, and **throwing refuses the operation**: that is how a validation of your own works. It
 *   cannot change what is written, only stop it.
 * - `after` observes what happened. If it throws, the operation still stands: the person's change is not undone because a log failed.
 * - `failed` runs instead of `after` when the operation itself threw.
 *
 * Something that must never be missing, an audit trail say, writes its record in `before` and completes it in `after`: if it cannot be
 * written, `before` throws and nothing changes. (Collections have no transactions across them, so this is the only way to guarantee it.)
 */
export interface Hook {
	/**
	 * Which collections: by the name the plugin asked for (exactly or by pattern), or by a predicate that also receives the collection's
	 * schema, so a hook can pick them by what they hold (`(name, schema) => schema === chartSchema`). @default all
	 */
	collections?: string | RegExp | ((name: string, schema: EntitySchema) => boolean);
	/** @default ['insert', 'put', 'remove']. Reads (`get`, `find`, `count`) are delivered only when listed here. */
	operations?: CollectionOperation[];
	/** For `put` and `remove`: fetch what is stored before the write, so `previous` is there (one extra read per write). */
	needsPrevious?: boolean;
	before?(event: CollectionEvent): void | Promise<void>;
	after?(event: CollectionResult): void | Promise<void>;
	failed?(event: CollectionFailure): void | Promise<void>;
	/** Called for every domain event a system emits. */
	onEvent?(event: DomainEvent): void | Promise<void>;
}

export type HookErrorHandler = (
	error: unknown,
	hook: Hook,
	phase: 'after' | 'failed' | 'event'
) => void;
