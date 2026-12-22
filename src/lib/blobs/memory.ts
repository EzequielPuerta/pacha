import { BaseBlobStore } from './core/index.js';
import type { Blob } from './core/index.js';

/** Blobs in a Map. Nothing survives a restart. */
export class MemoryBlobStore extends BaseBlobStore {
	readonly #blobs = new Map<string, Blob>();
	protected async doPut(key: string, data: Uint8Array, options: { contentType?: string }) {
		this.#blobs.set(key, { data: data.slice(), contentType: options.contentType });
	}
	protected async doGet(key: string) {
		const blob = this.#blobs.get(key);
		return blob ? { data: blob.data.slice(), contentType: blob.contentType } : null;
	}
	protected async doDelete(key: string) {
		this.#blobs.delete(key);
	}
}
