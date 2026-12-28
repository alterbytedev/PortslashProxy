import type { Locale } from "./index";

/** Every text of the translated pages. A language without one of these keys does not compile. */
const en = {
  "locale.label": "Language",
} as const;

export type MessageKey = keyof typeof en;

const id: Record<MessageKey, string> = {
  "locale.label": "Bahasa",
};

const dictionaries: Record<Locale, Record<MessageKey, string>> = { en, id };

/** The text in a language, with `{name}` parts filled in from `values`. */
export function translate(locale: Locale, key: MessageKey, values: Record<string, string> = {}): string {
  return dictionaries[locale][key].replace(/\{(\w+)\}/g, (_, name: string) => values[name] ?? `{${name}}`);
}
