import en from './en.json';

// All UI strings live in a JSON table from day one (PRD §10). English only in v0.1;
// FR-21 adds a language picker that swaps the table.
export type StringKey = keyof typeof en;

const table: Record<string, string> = en;

/** Looks up a string and fills `{name}` placeholders. Unknown keys return the key itself. */
export function t(key: StringKey | (string & {}), vars: Record<string, string | number> = {}): string {
    const template = table[key] ?? key;
    return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}
