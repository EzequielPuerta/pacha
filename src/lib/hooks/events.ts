import { currentRequest } from './request.js';
import type { DomainEvent, Hook, HookErrorHandler } from './types.js';

/** Tells every hook that listens that a system did something worth knowing. It never throws: a hook that fails is reported, not obeyed. */
export async function emitEvent(
	hooks: Hook[],
	event: Omit<DomainEvent, 'request'>,
	onError: HookErrorHandler
): Promise<void> {
	const full: DomainEvent = { ...event, request: currentRequest() };
	for (const hook of hooks) {
		if (!hook.onEvent) continue;
		try {
			await hook.onEvent(full);
		} catch (error) {
			onError(error, hook, 'event');
		}
	}
}
