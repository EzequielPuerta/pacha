const CODE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

export const isLocaleCode = (value: unknown): value is string =>
	typeof value === 'string' && CODE.test(value);

/** The supported language that `wanted` means: `pt-BR` finds `pt-BR`, then `pt`; `pt` finds `pt-BR` when there is no plain `pt`. */
export function matchLocale(
	wanted: string | null | undefined,
	supported: string[]
): string | undefined {
	if (!wanted || !isLocaleCode(wanted)) return undefined;
	const lower = wanted.toLowerCase();
	const exact = supported.find((candidate) => candidate.toLowerCase() === lower);
	if (exact) return exact;
	const base = lower.split('-')[0];
	return (
		supported.find((candidate) => candidate.toLowerCase() === base) ??
		supported.find((candidate) => candidate.toLowerCase().startsWith(`${base}-`))
	);
}

/** The languages of an `Accept-Language` header, most wanted first. */
export function acceptedLocales(header: string | null | undefined): string[] {
	if (!header) return [];
	return header
		.split(',')
		.map((part) => {
			const [code, ...params] = part.trim().split(';');
			const q = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
			return { code: code.trim(), q: q ? Number(q.slice(2)) : 1 };
		})
		.filter((entry) => entry.code && entry.code !== '*' && entry.q > 0)
		.sort((a, b) => b.q - a.q)
		.map((entry) => entry.code);
}

/** `pt-BR` looks in `pt-BR`, then `pt`, then the default language. */
export function fallbackChain(locale: string, fallback: string): string[] {
	const chain = [locale];
	const base = locale.split('-')[0];
	if (base !== locale) chain.push(base);
	if (!chain.includes(fallback)) chain.push(fallback);
	return chain;
}
