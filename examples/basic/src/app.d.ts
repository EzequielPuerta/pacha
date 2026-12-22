declare global {
	namespace App {
		interface Locals {
			/** Who is browsing; filled in by the `demo-auth` plugin. */
			user: { name: string; permissions: string[] } | null;
			can(permission: string): boolean;
		}
	}
}

export {};
