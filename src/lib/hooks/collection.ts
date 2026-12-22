import { randomUUID } from 'node:crypto';
import { generateId } from '../collections/core/index.js';
import type { Collection, EntitySchema, Query } from '../collections/core/index.js';
import { currentRequest } from './request.js';
import type { CollectionEvent, CollectionOperation, Hook, HookErrorHandler } from './types.js';

const WRITES: CollectionOperation[] = ['insert', 'put', 'remove'];
const OPERATIONS = new Set<string>(['get', 'find', 'count', 'put', 'insert', 'remove']);

const matches = (selector: Hook['collections'], name: string, schema: EntitySchema) =>
	selector === undefined
		? true
		: typeof selector === 'string'
			? selector === name
			: selector instanceof RegExp
				? selector.test(name)
				: selector(name, schema);

/**
 * Wraps a collection so the hooks that apply to it see what is done to it. The collection keeps everything it had (its escape hatches
 * included); if no hook applies, it is returned as it is.
 */
export function hookCollection<T extends { id: string }>(
	target: Collection<T>,
	info: { name: string; system: string | null; schema: EntitySchema },
	hooks: Hook[],
	onError: HookErrorHandler
): Collection<T> {
	const applicable = hooks.filter(
		(hook) =>
			matches(hook.collections, info.name, info.schema) &&
			(hook.before || hook.after || hook.failed)
	);
	if (!applicable.length) return target;
	const raw = target as unknown as Record<string, (...args: unknown[]) => Promise<unknown>>;

	async function run(operation: CollectionOperation, args: unknown[]): Promise<unknown> {
		const interested = applicable.filter((hook) => (hook.operations ?? WRITES).includes(operation));
		if (!interested.length) return raw[operation](...args);

		const event: CollectionEvent = {
			operationId: randomUUID(),
			collection: info.name,
			system: info.system,
			operation,
			schema: info.schema,
			request: currentRequest()
		};
		if (operation === 'get' || operation === 'remove') event.id = args[0] as string;
		if (operation === 'put' || operation === 'insert') {
			event.entity = args[0] as Record<string, unknown>;
			event.id = (args[0] as { id: string }).id;
		}
		if (operation === 'find') event.query = (args[0] as Query | undefined) ?? {};
		if (operation === 'count') event.query = { where: args[0] as Query['where'] };
		if (
			(operation === 'put' || operation === 'remove') &&
			interested.some((hook) => hook.needsPrevious)
		) {
			event.previous = (await raw.get(event.id!)) as Record<string, unknown> | null;
		}

		for (const hook of interested) await hook.before?.(event);

		let result: unknown;
		try {
			result = await raw[operation](...args);
		} catch (error) {
			for (const hook of interested) {
				try {
					await hook.failed?.({ ...event, error });
				} catch (hookError) {
					onError(hookError, hook, 'failed');
				}
			}
			throw error;
		}
		for (const hook of interested) {
			try {
				await hook.after?.({ ...event, result });
			} catch (hookError) {
				onError(hookError, hook, 'after');
			}
		}
		return result;
	}

	return new Proxy(target, {
		get(object, property) {
			const value = Reflect.get(object, property);
			// `create` makes its id here, not inside the collection, so the hooks see it and `before` can already refuse it.
			if (property === 'create') {
				return async (data: Record<string, unknown>) => {
					const id = generateId(info.schema);
					if (id === null)
						return (target as unknown as { create(data: unknown): Promise<unknown> }).create(data);
					const entity = { ...data, id };
					await run('insert', [entity]);
					return entity;
				};
			}
			if (typeof property === 'string' && OPERATIONS.has(property))
				return (...args: unknown[]) => run(property as CollectionOperation, args);
			// Anything else (an adapter's `native`, `findNative`) is the adapter's own: leave it as it was.
			return typeof value === 'function' ? value.bind(object) : value;
		}
	});
}
