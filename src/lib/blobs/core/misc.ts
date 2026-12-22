/** Helpers shared by the blob stores. */

/** Blobs accept bytes or a string; stores keep bytes. */
export function toBytes(data: Uint8Array | string): Uint8Array {
	if (typeof data === 'string') return new TextEncoder().encode(data);
	return data;
}

/**
 * The key rule every store shares: a non-empty path that may contain `/` but is never absolute,
 * never has a `..` segment and never contains a NUL. Returns the key so it can be used inline.
 */
export function assertKey(key: string): string {
	if (
		typeof key !== 'string' ||
		!key ||
		key.startsWith('/') ||
		key.split('/').includes('..') ||
		key.includes('\0')
	) {
		throw new Error(`Invalid blob key: ${key}`);
	}
	return key;
}
