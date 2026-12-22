import {
	BaseCollection,
	cloneEntity,
	parseWhere,
	resolvePath,
	UniqueViolationError
} from './core/index.js';
import type {
	Collection,
	CollectionFactory,
	CollectionOptions,
	EntitySchema,
	IndexDef,
	Infer,
	Query
} from './core/index.js';

/** A `Date` compares by its moment; everything else as it is. */
const comparable = (value: unknown) => (value instanceof Date ? value.getTime() : value);

function valueAtPath(entity: unknown, root: string, inside: string[]): unknown {
	let current = (entity as Record<string, unknown> | undefined)?.[root];
	for (const key of inside) {
		if (current === null || current === undefined || typeof current !== 'object') return undefined;
		current = (current as Record<string, unknown>)[key];
	}
	return current;
}

/** Entities in a Map. Nothing survives a restart. */
export class MemoryCollection<T extends { id: string }> extends BaseCollection<T> {
	readonly #items = new Map<string, T>();
	readonly #unique: IndexDef[];

	constructor(options: CollectionOptions & { name?: string }) {
		super(options.name ?? 'memory', options.schema, undefined, options.key);
		this.#unique = this.storedIndexes(options).filter((index) => index.unique);
	}

	/** The key of a stored entity, whatever storage calls it. */
	#keyOf(entity: T) {
		return (entity as Record<string, unknown>)[this.keyField] as string;
	}
	protected async doGet(id: string) {
		const item = this.#items.get(id);
		return item ? cloneEntity(this.schema, item) : null;
	}
	protected async doPut(entity: T) {
		this.#assertUnique(entity);
		this.#items.set(this.#keyOf(entity), cloneEntity(this.schema, entity));
	}
	protected async doInsert(entity: T) {
		if (this.#items.has(this.#keyOf(entity))) throw new UniqueViolationError(this.name);
		await this.doPut(entity);
	}
	protected async doRemove(id: string) {
		return this.#items.delete(id);
	}
	protected async doFind(query: Query) {
		const test = this.#matcher(query.where);
		let items = [...this.#items.values()].filter(test);
		if (query.orderBy) {
			const { field, direction = 'asc' } = query.orderBy;
			const { root, inside } = resolvePath(this.schema, field, this.name);
			const sign = direction === 'desc' ? -1 : 1;
			items.sort((a, b) => {
				const x = valueAtPath(a, root, inside) as never;
				const y = valueAtPath(b, root, inside) as never;
				return (x < y ? -1 : x > y ? 1 : 0) * sign;
			});
		}
		if (query.limit !== undefined) items = items.slice(0, query.limit);
		return items.map((item) => cloneEntity(this.schema, item));
	}
	protected async doCount(where?: Query['where']) {
		const test = this.#matcher(where);
		return [...this.#items.values()].filter(test).length;
	}
	/** Escape hatch: the entities a plain JavaScript predicate accepts. */
	async findNative(predicate: (entity: T) => boolean) {
		return [...this.#items.values()]
			.map((item) => this.fromStored(cloneEntity(this.schema, item)))
			.filter(predicate);
	}

	#matcher(where: Query['where']) {
		const checks = parseWhere(this.schema, where, this.name).map((clause) => {
			const { root, inside } = clause.ref;
			if ('equals' in clause) {
				const expected = comparable(clause.equals);
				return (entity: T) => comparable(valueAtPath(entity, root, inside) ?? null) === expected;
			}
			const { lt, lte, gt, gte, in: list } = clause.range;
			return (entity: T) => {
				const raw = valueAtPath(entity, root, inside);
				if (raw === null || raw === undefined) return false;
				const value = comparable(raw) as string | number;
				// Only a value of the operand's own type is comparable: that is what every engine does with a typed column.
				const ok = (
					operand: string | number | Date | undefined,
					test: (a: string, b: string) => boolean
				) => {
					if (operand === undefined) return true;
					const other = comparable(operand) as string | number;
					return typeof value === typeof other && test(value as string, other as string);
				};
				return (
					ok(lt, (a, b) => a < b) &&
					ok(lte, (a, b) => a <= b) &&
					ok(gt, (a, b) => a > b) &&
					ok(gte, (a, b) => a >= b) &&
					(list === undefined || list.some((item) => comparable(item) === value))
				);
			};
		});
		return (entity: T) => checks.every((check) => check(entity));
	}
	#assertUnique(entity: T) {
		for (const { fields } of this.#unique) {
			const refs = fields.map((field) => resolvePath(this.schema, field, this.name));
			const values = refs.map(({ root, inside }) => valueAtPath(entity, root, inside));
			if (values.some((value) => value === null || value === undefined)) continue;
			const key = JSON.stringify(values);
			for (const other of this.#items.values()) {
				if (this.#keyOf(other) === this.#keyOf(entity)) continue;
				if (
					JSON.stringify(refs.map(({ root, inside }) => valueAtPath(other, root, inside))) === key
				)
					throw new UniqueViolationError(this.name);
			}
		}
	}
}

/** One MemoryCollection per name, created on first use (the first call decides its schema and indexes). */
export function memoryCollections(): CollectionFactory {
	const made = new Map<string, MemoryCollection<never>>();
	return <S extends EntitySchema>(name: string, options: CollectionOptions<S>) => {
		if (!made.has(name)) made.set(name, new MemoryCollection<never>({ ...options, name }));
		return made.get(name) as unknown as Collection<Infer<S>>;
	};
}
