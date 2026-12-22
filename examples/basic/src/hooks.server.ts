import { pacha } from '$lib/server/pacha';

// Every plugin's hook, composed in the order the plugins were installed.
export const handle = pacha.handle;
