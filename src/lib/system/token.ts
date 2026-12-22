/**
 * A system is a plugin's public capability, behind a typed name: "the thing that manages users", "the thing
 * that stores datasets". Plugins and the host ask for it through its token, never through a class, so whoever
 * installs pacha can replace one with their own implementation and every plugin that uses it keeps working.
 *
 *   export interface UserSystem { findById(id: string): Promise<User | null>; }   // the contract
 *   export const UserSystem = defineSystem<UserSystem>('chakana.users');
 *   const users = pacha.system(UserSystem);
 *
 * The name is `<plugin>.<system>`: lowercase letters, digits and dashes.
 */
export interface SystemToken<T> {
	readonly name: string;
	/** Phantom: carries the TypeScript type; does not exist at runtime. */
	readonly _type?: T;
}

const TOKEN_NAME = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/;

export function defineSystem<T>(name: string): SystemToken<T> {
	if (!TOKEN_NAME.test(name))
		throw new Error(
			`Invalid system name "${name}": use "<plugin>.<system>", with lowercase letters, digits and dashes.`
		);
	return Object.freeze({ name });
}
