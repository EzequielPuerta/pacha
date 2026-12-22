import { afterEach } from 'vitest';

export interface Fixture<S> {
	store: S;
	cleanup?: () => Promise<void> | void;
}
export type StoreFactory<S> = () => Promise<Fixture<S>> | Fixture<S>;

/** Opens a store per test and cleans every one up after it. */
export function opener<S, A extends unknown[] = []>(
	factory: (...args: A) => Promise<Fixture<S>> | Fixture<S>
) {
	const cleanups: Array<() => Promise<void> | void> = [];
	afterEach(async () => {
		while (cleanups.length) await cleanups.pop()!();
	});
	return async (...args: A) => {
		const { store, cleanup } = await factory(...args);
		if (cleanup) cleanups.push(cleanup);
		return store;
	};
}
