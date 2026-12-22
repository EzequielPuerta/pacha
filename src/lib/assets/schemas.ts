import { boolean, datetime, defineSchema, json, text } from '../collections/core/index.js';
import type { Infer } from '../collections/core/index.js';

/** What pacha keeps about assets: who embeds what, and the frozen copies. Names are the ones plugins ask for; the host may rename them. */
export const linkSchema = defineSchema({
	id: text(),
	ownerKind: text(),
	ownerId: text(),
	refKind: text(),
	refId: text(),
	createdAt: datetime()
});
export const snapshotSchema = defineSchema({
	id: text(),
	ownerKind: text(),
	ownerId: text(),
	version: text(),
	refKind: text(),
	refId: text(),
	data: json<unknown>(),
	/** `true` when it was taken after the version was created (nobody announced it), so it may be newer than the version. */
	late: boolean(),
	createdAt: datetime()
});
export type AssetLink = Infer<typeof linkSchema>;
export type AssetSnapshot = Infer<typeof snapshotSchema>;
