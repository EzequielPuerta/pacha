/**
 * The shape of a collection's entities, declared once. Types are inferred from it (`Infer`), so there is a single source of
 * truth: SQL adapters turn it into real columns, every adapter validates against it, and nobody writes the type twice.
 *
 *   const post = defineSchema({ id: text(), title: text(), views: integer(), tags: json<string[]>(), note: text({ optional: true }) });
 *   type Post = Infer<typeof post>;
 */
import { checkOptions } from '../../plugins/options.js';
import { SchemaError } from './errors.js';

export type FieldKind = 'text' | 'integer' | 'real' | 'boolean' | 'datetime' | 'json';

export class FieldDef<T, Optional extends boolean = false, Nullable extends boolean = false> {
	/** Phantom: carries the TypeScript type; does not exist at runtime. */
	declare readonly _type?: T;
	constructor(
		readonly kind: FieldKind,
		readonly isOptional: Optional,
		readonly isNullable: Nullable,
		/** The only values a `text` field accepts, when it was narrowed with `oneOf`. */
		readonly values?: readonly string[],
		/** `true` for a field that must never be shown or recorded as it is (a password hash). See `redactEntity`. */
		readonly isSensitive = false,
		/** The shape a `text` field must have, when it was built with `uuid()`. */
		readonly format?: 'uuid'
	) {}
}

/**
 * What every field builder accepts. All of them are off unless you turn them on:
 * - `optional`: the key may be absent from the entity.
 * - `nullable`: the value may be `null`. It is not the same as absent: a null stays null and an absent key stays absent, in every engine.
 * - `sensitive`: the value must not appear in logs, audit trails or screens that show entities (a password hash, a token). Storage is
 *   not affected; whoever shows or records an entity passes it through `redactEntity` first.
 */
export interface FieldOptions<O extends boolean = false, N extends boolean = false> {
	optional?: O;
	nullable?: N;
	sensitive?: boolean;
}

const FIELD_OPTIONS = { optional: {}, nullable: {}, sensitive: {} };

function field<T, O extends boolean, N extends boolean>(
	kind: FieldKind,
	options: (FieldOptions<O, N> & { oneOf?: readonly string[] }) | undefined,
	allowed: Record<string, object>,
	format?: 'uuid'
): FieldDef<T, O, N> {
	checkOptions(kind, options ?? {}, allowed);
	return new FieldDef<T, O, N>(
		kind,
		(options?.optional ?? false) as O,
		(options?.nullable ?? false) as N,
		options?.oneOf ? [...options.oneOf] : undefined,
		options?.sensitive === true,
		format
	);
}

/**
 * A string. `oneOf` restricts it to a fixed list and narrows its type to the union: `text({ oneOf: ['draft', 'published'] })` is
 * `'draft' | 'published'`. Checked on every write, the same on every engine; SQL columns stay plain TEXT.
 */
export function text<
	const T extends string = string,
	O extends boolean = false,
	N extends boolean = false
>(
	options: FieldOptions<O, N> & { oneOf?: readonly [T, ...T[]] } = {}
): FieldDef<NoInfer<T>, NoInfer<O>, NoInfer<N>> {
	if (options.oneOf && !options.oneOf.length)
		throw new Error('text: "oneOf" needs at least one value');
	return field<T, O, N>('text', options, { ...FIELD_OPTIONS, oneOf: {} });
}
/**
 * A UUID (8-4-4-4-12 hex digits), checked on every write. For an `id` it is also generated: `collection.create(data)` fills it in, so no
 * system has to call `randomUUID()` itself. It is stored as text in every engine (the same string you see in code, in the shell and over
 * HTTP); an engine with a native type may use it one day without any schema changing.
 *
 *   const note = defineSchema({ id: uuid(), title: text(), ownerId: uuid({ nullable: true }) });
 */
export function uuid<O extends boolean = false, N extends boolean = false>(
	options: FieldOptions<O, N> = {}
): FieldDef<string, NoInfer<O>, NoInfer<N>> {
	return field<string, O, N>('text', options, FIELD_OPTIONS, 'uuid');
}
/** A whole number (JavaScript safe integer). */
export function integer<O extends boolean = false, N extends boolean = false>(
	options: FieldOptions<O, N> = {}
): FieldDef<number, NoInfer<O>, NoInfer<N>> {
	return field('integer', options, FIELD_OPTIONS);
}
/** Any finite number. */
export function real<O extends boolean = false, N extends boolean = false>(
	options: FieldOptions<O, N> = {}
): FieldDef<number, NoInfer<O>, NoInfer<N>> {
	return field('real', options, FIELD_OPTIONS);
}
export function boolean<O extends boolean = false, N extends boolean = false>(
	options: FieldOptions<O, N> = {}
): FieldDef<boolean, NoInfer<O>, NoInfer<N>> {
	return field('boolean', options, FIELD_OPTIONS);
}
/** A moment in time, a real `Date`. Each engine stores it the way it does best (a native date in Mongo, ISO 8601 text in SQL) and gives a `Date` back. */
export function datetime<O extends boolean = false, N extends boolean = false>(
	options: FieldOptions<O, N> = {}
): FieldDef<Date, NoInfer<O>, NoInfer<N>> {
	return field('datetime', options, FIELD_OPTIONS);
}
/**
 * Anything JSON can hold: objects, lists, nested data. Stored in one column; its inside is reachable with dotted paths (`config.type`).
 * The overloads let you name the type and still turn the options on: `json<string[]>({ optional: true })`.
 */
export function json<T = unknown>(): FieldDef<NoInfer<T>, false, false>;
export function json<T = unknown>(options: {
	optional: true;
	nullable: true;
	sensitive?: boolean;
}): FieldDef<NoInfer<T>, true, true>;
export function json<T = unknown>(options: {
	optional: true;
	nullable?: false;
	sensitive?: boolean;
}): FieldDef<NoInfer<T>, true, false>;
export function json<T = unknown>(options: {
	optional?: false;
	nullable: true;
	sensitive?: boolean;
}): FieldDef<NoInfer<T>, false, true>;
export function json<T = unknown>(options: {
	optional?: false;
	nullable?: false;
	sensitive?: boolean;
}): FieldDef<NoInfer<T>, false, false>;
export function json<T = unknown>(
	options: FieldOptions<boolean, boolean> = {}
): FieldDef<T, boolean, boolean> {
	return field('json', options, FIELD_OPTIONS);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyField = FieldDef<any, boolean, boolean>;
export type EntitySchema = { id: FieldDef<string, false, false> } & Record<string, AnyField>;

type ValueOf<F> =
	F extends FieldDef<infer T, boolean, infer N> ? (N extends true ? T | null : T) : never;
type OptionalKeys<S> = {
	[K in keyof S]: S[K] extends FieldDef<unknown, true, boolean> ? K : never;
}[keyof S];
type Simplify<T> = { [K in keyof T]: T[K] } & {};

/** The entity type a schema describes. */
export type Infer<S extends EntitySchema> = Simplify<
	{ [K in Exclude<keyof S, OptionalKeys<S>>]: ValueOf<S[K]> } & {
		[K in OptionalKeys<S>]?: ValueOf<S[K]>;
	}
> & { id: string };

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function defineSchema<S extends EntitySchema>(fields: S): Readonly<S> {
	for (const [name, field] of Object.entries(fields)) {
		if (!NAME.test(name)) throw new Error(`Invalid field name: ${name}`);
		if (!(field instanceof FieldDef))
			throw new Error(
				`Field "${name}" must be built with text(), integer(), real(), boolean(), datetime() or json()`
			);
	}
	const id = (fields as Record<string, AnyField>).id;
	if (!id || id.kind !== 'text' || id.isOptional || id.isNullable)
		throw new Error('A schema needs `id: text()` (required, not null)');
	return Object.freeze({ ...fields });
}

const FIELD_PATH = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/;

export interface FieldRef {
	field: AnyField;
	/** The top-level field (a column in SQL). */
	root: string;
	/** Path inside a `json` field; empty for the field itself. */
	inside: string[];
}

/** Resolves `title` or `config.type` against the schema; a dotted path is only valid inside a `json` field. */
export function resolvePath(schema: EntitySchema, path: string, collection?: string): FieldRef {
	if (!FIELD_PATH.test(path)) throw new SchemaError(`Invalid field path: ${path}`, collection);
	const [root, ...inside] = path.split('.');
	const field = (schema as Record<string, AnyField>)[root];
	if (!field)
		throw new SchemaError(
			`Unknown field "${root}" (the schema declares: ${Object.keys(schema).join(', ')})`,
			collection
		);
	if (inside.length && field.kind !== 'json')
		throw new SchemaError(
			`Field "${root}" is ${field.kind}, so "${path}" cannot reach inside it (only json fields can)`,
			collection
		);
	return { field, root, inside };
}

function matches(kind: FieldKind, value: unknown): boolean {
	switch (kind) {
		case 'text':
			return typeof value === 'string';
		case 'integer':
			return Number.isSafeInteger(value);
		case 'real':
			return typeof value === 'number' && Number.isFinite(value);
		case 'boolean':
			return typeof value === 'boolean';
		case 'datetime':
			return value instanceof Date && !Number.isNaN(value.getTime());
		case 'json':
			try {
				return JSON.stringify(value) !== undefined;
			} catch {
				return false;
			}
	}
}

const KEY_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Checks the name a collection's key will have in storage. In entities the key is always `id`; this is only what the database calls it
 * (`codigo`, `_id`...). It must be a plain identifier and must not be the name of another field.
 */
export function checkKeyName(schema: EntitySchema, key: string, collection: string): void {
	if (!KEY_NAME.test(key))
		throw new SchemaError(
			`"${collection}": invalid key name ${JSON.stringify(key)}: use letters, digits and underscores, not starting with a digit`,
			collection
		);
	if (key !== 'id' && key in schema)
		throw new SchemaError(
			`"${collection}": the key cannot be called "${key}": the schema already has a field of that name`,
			collection
		);
}

/** The schema as storage sees it: the same fields, with `id` called `key`. Adapters build columns and documents from this one. */
export function storedSchema(schema: EntitySchema, key: string): EntitySchema {
	if (key === 'id') return schema;
	return Object.fromEntries(
		Object.entries(schema).map(([name, field]) => [name === 'id' ? key : name, field])
	) as EntitySchema;
}

/** An entity as storage sees it: `id` under the name of the key. */
export function entityToStored<T extends object>(entity: T, key: string): Record<string, unknown> {
	if (key === 'id') return entity as Record<string, unknown>;
	const { id, ...rest } = entity as Record<string, unknown>;
	return { [key]: id, ...rest };
}

/** An entity as the rest of pacha sees it: the key of storage called `id` again. */
export function entityFromStored<T>(stored: Record<string, unknown>, key: string): T {
	if (key === 'id') return stored as T;
	const { [key]: id, ...rest } = stored;
	return { id, ...rest } as T;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A new id for an entity of this schema, or `null` when its `id` is plain `text()`: pacha cannot invent what it does not know the shape
 * of, so declare `id: uuid()` to have ids made for you.
 */
export function generateId(schema: EntitySchema): string | null {
	return schema.id.format === 'uuid' ? crypto.randomUUID() : null;
}

/** Throws `SchemaError` unless the entity fits: no unknown fields, required ones present, every value of its declared kind (and of its `oneOf` list). */
export function validateEntity(schema: EntitySchema, entity: object, collection: string): void {
	const record = entity as Record<string, unknown>;
	for (const key of Object.keys(record)) {
		if (record[key] !== undefined && !(key in schema)) {
			throw new SchemaError(
				`"${collection}": unknown field "${key}" (the schema declares: ${Object.keys(schema).join(', ')})`,
				collection
			);
		}
	}
	for (const [key, field] of Object.entries(schema as Record<string, AnyField>)) {
		const value = record[key];
		if (value === undefined) {
			if (!field.isOptional)
				throw new SchemaError(`"${collection}": missing required field "${key}"`, collection);
			continue;
		}
		if (value === null) {
			if (!field.isNullable)
				throw new SchemaError(`"${collection}": field "${key}" cannot be null`, collection);
			continue;
		}
		if (field.values && !field.values.includes(value as string)) {
			throw new SchemaError(
				`"${collection}": field "${key}" must be one of ${field.values.map((v) => JSON.stringify(v)).join(', ')}, got ${JSON.stringify(value)}`,
				collection
			);
		}
		if (field.format === 'uuid' && !(typeof value === 'string' && UUID.test(value))) {
			throw new SchemaError(
				`"${collection}": field "${key}" must be a UUID, got ${JSON.stringify(value)}`,
				collection
			);
		}
		if (!matches(field.kind, value))
			throw new SchemaError(
				`"${collection}": field "${key}" must be ${field.kind}, got ${typeof value === 'object' ? 'an object' : JSON.stringify(value)}`,
				collection
			);
	}
}

/**
 * A copy of an entity that is safe to hand out and to store, made from what the schema says each field is: a `Date` stays a `Date`
 * (copied), a `json` field is cut down to plain JSON (so a key set to `undefined` is a key that is not there, in every engine),
 * and keys set to `undefined` are dropped. Adapters that keep entities as they are (memory) or as documents (Mongo) use it.
 */
export function cloneEntity<T extends object>(schema: EntitySchema, entity: T): T {
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(entity as Record<string, unknown>)) {
		if (value === undefined) continue;
		const kind = (schema as Record<string, AnyField | undefined>)[key]?.kind;
		out[key] =
			value instanceof Date
				? new Date(value.getTime())
				: kind === 'json' && value !== null
					? JSON.parse(JSON.stringify(value))
					: value;
	}
	return out as T;
}

/** The text that stands for a value that must not be shown. */
export const REDACTED = '[redacted]';

/** A copy of an entity with the values of its `sensitive` fields hidden, for logs, audit trails and screens. A `null` or absent value stays as it is. */
export function redactEntity<T extends object>(schema: EntitySchema, entity: T): T {
	const out: Record<string, unknown> = { ...(entity as Record<string, unknown>) };
	for (const [key, field] of Object.entries(schema as Record<string, AnyField>)) {
		if (field.isSensitive && out[key] !== undefined && out[key] !== null) out[key] = REDACTED;
	}
	return out as T;
}
