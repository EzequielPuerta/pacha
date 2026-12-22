export interface Blob {
	data: Uint8Array;
	contentType?: string;
}

/**
 * Where files live (datasets, images): the interface plugins ask for. Implement it for S3, GCS... and every plugin that
 * stores files follows. Extend `BaseBlobStore` to get the shared rules (key checks, bytes) for free.
 */
export interface BlobStore {
	put(key: string, data: Uint8Array | string, options?: { contentType?: string }): Promise<void>;
	get(key: string): Promise<Blob | null>;
	delete(key: string): Promise<void>;
}
