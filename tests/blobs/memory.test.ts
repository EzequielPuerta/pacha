import { MemoryBlobStore } from '../../src/lib/blobs/memory.js';
import { blobStoreConformance } from '../../src/lib/testing/index.js';

blobStoreConformance('memory', () => ({ store: new MemoryBlobStore() }));
