import { describe, expect, it } from 'vitest';
import type { BlobStore } from '../blobs/core/index.js';
import { opener } from './shared/fixtures.js';
import type { StoreFactory } from './shared/fixtures.js';

export function blobStoreConformance(label: string, factory: StoreFactory<BlobStore>): void {
	describe(`BlobStore conformance: ${label}`, () => {
		const open = opener(factory);
		const text = (b: { data: Uint8Array } | null) => (b ? new TextDecoder().decode(b.data) : null);

		it('stores text and binary data', async () => {
			const s = await open();
			await s.put('a.csv', 'x,y\n1,2', { contentType: 'text/csv' });
			const got = await s.get('a.csv');
			expect(text(got)).toBe('x,y\n1,2');
			expect(got?.contentType).toBe('text/csv');
			await s.put('bin', new Uint8Array([0, 255, 7]));
			expect([...(await s.get('bin'))!.data]).toEqual([0, 255, 7]);
		});

		it('returns null for a missing key and overwrites an existing one', async () => {
			const s = await open();
			expect(await s.get('nope')).toBeNull();
			await s.put('k', 'one', { contentType: 'text/plain' });
			await s.put('k', 'two');
			expect(text(await s.get('k'))).toBe('two');
			expect((await s.get('k'))?.contentType).toBeUndefined();
		});

		it('refuses keys that could escape or are empty', async () => {
			const s = await open();
			for (const key of ['', '/abs', '../up', 'a/../../b', 'a\0b']) {
				await expect(s.put(key, 'x')).rejects.toThrow(/Invalid blob key/);
				await expect(s.get(key)).rejects.toThrow(/Invalid blob key/);
				await expect(s.delete(key)).rejects.toThrow(/Invalid blob key/);
			}
		});

		it('supports keys with folders and deletes them', async () => {
			const s = await open();
			await s.put('datasets/u1/a.csv', 'data');
			expect(text(await s.get('datasets/u1/a.csv'))).toBe('data');
			await s.delete('datasets/u1/a.csv');
			expect(await s.get('datasets/u1/a.csv')).toBeNull();
			await s.delete('datasets/u1/a.csv');
		});
	});
}
