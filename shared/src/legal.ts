// The Privacy, House rules and Credits pages: which addresses open them, and how their Markdown
// texts are filled in. {NAME}, {EMAIL} and {DATE} come from client/src/legal/release-info.json
// (filled in by hand before launch); {STUN} from VOICE_STUN_URLS, which the voice chat really uses.

export const LEGAL_PAGES = ['privacy', 'rules', 'credits'] as const;
export type LegalPageName = (typeof LEGAL_PAGES)[number];

/** The page a direct address opens (`/privacy`, `/rules`, `/credits`, with or without a trailing /). */
export function legalPageFromPath(pathname: string): LegalPageName | null {
  const m = /\/(privacy|rules|credits)\/?$/.exec(pathname);
  return m ? (m[1] as LegalPageName) : null;
}

/** The values {NAME}, {EMAIL} and {DATE}, as typed into release-info.json. */
export interface ReleaseInfo {
  NAME: string;
  EMAIL: string;
  DATE: string;
}
export const RELEASE_INFO_KEYS = ['NAME', 'EMAIL', 'DATE'] as const satisfies readonly (keyof ReleaseInfo)[];

/**
 * STUN servers whose operator the Privacy page can name, by host. The value is the key of the
 * operator's name (with its country) in the client's string tables. A host that isn't here has no
 * known name, and a release build stops (client/scripts/release-check.ts).
 */
export const STUN_PROVIDERS: readonly { host: RegExp; nameKey: string }[] = [
  { host: /^stun[1-4]?\.l\.google\.com$/, nameKey: 'legal.stunGoogle' },
];

/** The host of a `stun:` / `stuns:` URL (`stun:stun.l.google.com:19302` → `stun.l.google.com`). */
export function stunHost(url: string): string | null {
  const m = /^stuns?:([^:?/]+)/i.exec(url.trim());
  return m ? m[1]!.toLowerCase() : null;
}

/** Each STUN URL's host and the key of its operator's name (null: unknown operator). */
export function stunOperators(urls: readonly string[]): { host: string; nameKey: string | null }[] {
  return urls.map((u) => {
    const host = stunHost(u) ?? u;
    return { host, nameKey: STUN_PROVIDERS.find((p) => p.host.test(host))?.nameKey ?? null };
  });
}

/** The release-info values that are still empty. */
export function missingReleaseInfo(info: Partial<Record<string, unknown>>): (keyof ReleaseInfo)[] {
  return RELEASE_INFO_KEYS.filter((k) => typeof info[k] !== 'string' || !(info[k] as string).trim());
}

/** Drops `<!-- … -->` comments (in the kit: lines that are only for a later version, e.g. TURN). */
export function stripComments(md: string): string {
  return md.replace(/<!--[\s\S]*?-->\n?/g, '');
}

/** `{KEY}` placeholders left in a text. */
export const placeholdersIn = (md: string): string[] => [...md.matchAll(/\{([A-Z_]+)\}/g)].map((m) => m[1]!);

/**
 * A page's text ready to show: comments dropped, each {KEY} replaced by its value, or by
 * `fallback` (e.g. "coming soon") while that value is empty.
 */
export function fillLegal(md: string, values: Readonly<Record<string, string | undefined>>, fallback: string): string {
  return stripComments(md).replace(/\{([A-Z_]+)\}/g, (all, key: string) => {
    if (!(key in values)) return all;
    const v = values[key]?.trim();
    return v ? v : fallback;
  });
}
