import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FsBlobStore } from '../../src/lib/blobs/filesystem.js';
import { blobStoreConformance } from '../../src/lib/testing/index.js';

blobStoreConformance('fs', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'pacha-blobs-'));
	return { store: new FsBlobStore(dir), cleanup: () => rm(dir, { recursive: true, force: true }) };
});

describe('FsBlobStore specifics', () => {
	it('refuses keys that escape the root', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'pacha-blobs-'));
		const store = new FsBlobStore(dir);
		for (const key of ['../x', 'a/../../x', '/etc/passwd', '', 'a\0b', 'x.meta']) {
			await expect(store.put(key, 'x')).rejects.toThrow(/Invalid blob key/);
			await expect(store.get(key)).rejects.toThrow(/Invalid blob key/);
		}
		await rm(dir, { recursive: true, force: true });
	});

	it('writes real files under the root and keeps the content type beside them', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'pacha-blobs-'));
		await new FsBlobStore(dir).put('datasets/u1/a.csv', 'x', { contentType: 'text/csv' });
		expect((await readdir(join(dir, 'datasets/u1'))).sort()).toEqual(['a.csv', 'a.csv.meta']);
		await rm(dir, { recursive: true, force: true });
	});

	it('survives a new instance over the same directory', async () => {
		const dir = await mkdtemp(join(tmpdir(), 'pacha-blobs-'));
		await new FsBlobStore(dir).put('k', 'persisted', { contentType: 'text/plain' });
		const blob = await new FsBlobStore(dir).get('k');
		expect(new TextDecoder().decode(blob!.data)).toBe('persisted');
		expect(blob!.contentType).toBe('text/plain');
		await rm(dir, { recursive: true, force: true });
	});
});
