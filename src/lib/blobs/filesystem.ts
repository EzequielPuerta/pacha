import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import { BaseBlobStore } from './core/index.js';

/** Files under a directory. Keys may contain `/` but never `..`; `.meta` is reserved for content types. */
export class FsBlobStore extends BaseBlobStore {
	readonly #root: string;
	constructor(root: string) {
		super();
		this.#root = normalize(root);
	}
	protected async doPut(key: string, data: Uint8Array, options: { contentType?: string }) {
		const file = this.#path(key);
		await mkdir(dirname(file), { recursive: true });
		await writeFile(file, data);
		if (options.contentType) await writeFile(`${file}.meta`, options.contentType);
		else await rm(`${file}.meta`, { force: true });
	}
	protected async doGet(key: string) {
		const file = this.#path(key);
		try {
			const data = new Uint8Array(await readFile(file));
			const contentType = await readFile(`${file}.meta`, 'utf8').catch(() => undefined);
			return { data, contentType };
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
			throw error;
		}
	}
	protected async doDelete(key: string) {
		const file = this.#path(key);
		await rm(file, { force: true });
		await rm(`${file}.meta`, { force: true });
	}
	#path(key: string) {
		if (key.endsWith('.meta'))
			throw new Error(`Invalid blob key: ${key} (".meta" is reserved for content types)`);
		const full = normalize(join(this.#root, key));
		if (!full.startsWith(this.#root + sep)) throw new Error(`Invalid blob key: ${key}`);
		return full;
	}
}
