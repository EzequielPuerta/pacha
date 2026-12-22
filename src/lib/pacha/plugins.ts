import { closest } from '../plugins/options.js';
import type { PermissionDef, Plugin, RoleDef } from '../plugins/plugin.js';
import type { PachaOptions } from './types.js';

/**
 * Reads the plugins `createPacha` was given and checks them as a set: the order they require, duplicates, and that every permission and
 * role they declare is known. It returns what the rest is built from.
 */
export function gatherPlugins(options: Pick<PachaOptions, 'plugins' | 'permissions'>) {
	const plugins = options.plugins.map((installable) =>
		'plugin' in installable && typeof installable.plugin === 'object'
			? installable.plugin
			: (installable as Plugin)
	);
	const byName = new Map<string, Plugin>();
	for (const plugin of plugins) {
		for (const required of plugin.requires ?? []) {
			if (typeof required === 'string' && !byName.has(required)) {
				throw new Error(
					`Plugin "${plugin.name}" requires "${required}", which must be installed before it.`
				);
			}
		}
		if (byName.has(plugin.name)) throw new Error(`Plugin "${plugin.name}" is installed twice.`);
		byName.set(plugin.name, plugin);
	}

	const permissions: PermissionDef[] = [];
	const seen = new Set<string>();
	const declared: Array<[string, PermissionDef[]]> = [
		...plugins.map((plugin): [string, PermissionDef[]] => [plugin.name, plugin.permissions ?? []]),
		['createPacha', options.permissions ?? []]
	];
	for (const [owner, list] of declared) {
		for (const permission of list) {
			if (seen.has(permission.key)) {
				throw new Error(
					`Permission "${permission.key}" is declared more than once (the last time by ${owner === 'createPacha' ? 'createPacha({ permissions })' : `plugin "${owner}"`}).`
				);
			}
			seen.add(permission.key);
			permissions.push(permission);
		}
	}

	const roles: RoleDef[] = [];
	const roleKeys = new Set<string>();
	for (const plugin of plugins) {
		for (const role of plugin.roles ?? []) {
			if (roleKeys.has(role.key))
				throw new Error(`Role "${role.key}" is shipped by more than one plugin.`);
			roleKeys.add(role.key);
			for (const permission of role.permissions) {
				if (permission === '*' || seen.has(permission)) continue;
				const hint = closest(permission, [...seen]);
				throw new Error(
					`Role "${role.key}" of plugin "${plugin.name}" grants "${permission}", which no plugin declares.${hint ? ` Did you mean "${hint}"?` : ''}`
				);
			}
			roles.push(role);
		}
	}
	return { plugins, byName, permissions, roles };
}
