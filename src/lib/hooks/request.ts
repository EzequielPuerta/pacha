import { AsyncLocalStorage } from 'node:async_hooks';
import type { RequestEvent } from '@sveltejs/kit';

const requests = new AsyncLocalStorage<RequestEvent>();

/** Runs something as part of serving a request, so whatever it does can be traced back to it (who asked, from where). */
export function runInRequest<R>(event: RequestEvent, run: () => R): R {
	return requests.run(event, run);
}

/** The request being served, or `undefined` in a script or a job. Its `locals.user` is whoever the users plugin identified. */
export function currentRequest(): RequestEvent | undefined {
	return requests.getStore();
}
