import type { Blob, BlobStore } from './interface.js';
import { assertKey, toBytes } from './misc.js';

/**
 * The base every blob store extends, so the rules of the contract are enforced in one place and an
 * adapter cannot forget them: keys are checked (`assertKey`, the same rule on every engine) and data
 * arrives as bytes, whether the caller gave a string or bytes. A store implements the `do*` methods with plain engine code.
 */
export abstract class BaseBlobStore implements BlobStore {
	/** `data` is already bytes and `key` is already valid. */
	protected abstract doPut(
		key: string,
		data: Uint8Array,
		options: { contentType?: string }
	): Promise<void>;
	protected abstract doGet(key: string): Promise<Blob | null>;
	protected abstract doDelete(key: string): Promise<void>;

	async put(key: string, data: Uint8Array | string, options: { contentType?: string } = {}) {
		await this.doPut(assertKey(key), toBytes(data), options);
	}
	async get(key: string) {
		return this.doGet(assertKey(key));
	}
	async delete(key: string) {
		await this.doDelete(assertKey(key));
	}
}
