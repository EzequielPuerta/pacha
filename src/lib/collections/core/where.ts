import { SchemaError } from './errors.js';
import type { Condition, Range, Scalar } from './interface.js';
import { resolvePath } from './schema.js';
import type { EntitySchema, FieldRef } from './schema.js';

const OPERATORS = ['lt', 'lte', 'gt', 'gte', 'in'] as const;

/** One checked filter, ready for an adapter to translate. */
export type Clause = { path: string; ref: FieldRef } & ({ equals: Scalar } | { range: Range });

const describe = (value: unknown) =>
	value instanceof Date
		? 'an invalid date'
		: typeof value === 'object' && value !== null
			? 'an object'
			: JSON.stringify(value);
const isDate = (value: unknown): value is Date => value instanceof Date;
const validDate = (value: unknown): value is Date =>
	isDate(value) && !Number.isNaN(value.getTime());

/** What a comparison operand must be for a field: a `Date` for datetimes, a number for numbers, a string for text, a string or number inside json. */
function expectation(kind: string | undefined): 'date' | 'number' | 'string' | 'string or number' {
	if (kind === 'datetime') return 'date';
	if (kind === 'integer' || kind === 'real') return 'number';
	if (kind === 'text') return 'string';
	return 'string or number';
}
const fits = (wanted: ReturnType<typeof expectation>, value: unknown) =>
	wanted === 'date'
		? validDate(value)
		: wanted === 'number'
			? typeof value === 'number' && Number.isFinite(value)
			: wanted === 'string'
				? typeof value === 'string'
				: typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value));

/**
 * Checks a `where` against the schema and returns its clauses, so every adapter refuses the same mistakes the same way:
 * an unknown field, an unknown operator, an operand of the wrong kind, an order on a boolean, a date where there is none.
 */
export function parseWhere(
	schema: EntitySchema,
	where: Record<string, Condition> | undefined,
	collection: string
): Clause[] {
	const fail = (message: string): never => {
		throw new SchemaError(`"${collection}": ${message}`, collection);
	};
	return Object.entries(where ?? {}).map(([path, condition]) => {
		const ref = resolvePath(schema, path, collection);
		const kind = ref.inside.length ? undefined : ref.field.kind;
		if (
			condition === null ||
			['string', 'number', 'boolean'].includes(typeof condition) ||
			isDate(condition)
		) {
			if (isDate(condition) && !validDate(condition))
				fail(`the filter on "${path}" is an invalid date`);
			if (kind === 'datetime' && condition !== null && !isDate(condition))
				fail(`"${path}" is datetime, so it is compared with a Date, got ${describe(condition)}`);
			if (isDate(condition) && kind !== 'datetime')
				fail(`"${path}" is not a datetime field, so a Date cannot be compared with it`);
			return { path, ref, equals: condition as Scalar };
		}
		if (typeof condition !== 'object' || Array.isArray(condition)) {
			fail(
				`the filter on "${path}" must be a value or a comparison such as { gte: 5 }, got ${describe(condition)}`
			);
		}
		const range = condition as Record<string, unknown>;
		const given = Object.keys(range).filter((key) => range[key] !== undefined);
		for (const key of given) {
			if (!(OPERATORS as readonly string[]).includes(key))
				fail(`unknown comparison "${key}" on "${path}" (use ${OPERATORS.join(', ')})`);
		}
		if (!given.length)
			fail(`the comparison on "${path}" needs at least one of ${OPERATORS.join(', ')}`);
		const wanted = expectation(kind);
		for (const key of given) {
			const operand = range[key];
			if (key === 'in') {
				const items = Array.isArray(operand) ? operand : null;
				const allowed =
					kind === 'boolean'
						? (item: unknown) => typeof item === 'boolean'
						: (item: unknown) =>
								fits(wanted, item) || (kind === undefined && typeof item === 'boolean');
				if (!items || items.some((item) => !allowed(item)))
					fail(
						`"in" on "${path}" needs a list of ${kind === 'boolean' ? 'booleans' : kind === 'datetime' ? 'dates' : kind === undefined ? 'strings, numbers or booleans' : `${wanted}s`}`
					);
				continue;
			}
			if (kind === 'boolean')
				fail(`"${path}" is boolean, which has no order: filter it with a value or "in"`);
			if (!fits(wanted, operand))
				fail(
					`"${path}" is ${kind ?? 'inside a json field'}, so "${key}" needs ${wanted === 'date' ? 'a Date' : wanted === 'number' ? 'a number' : wanted === 'string' ? 'a string' : 'a string or a number'}, got ${describe(operand)}`
				);
		}
		return { path, ref, range: Object.fromEntries(given.map((key) => [key, range[key]])) as Range };
	});
}
