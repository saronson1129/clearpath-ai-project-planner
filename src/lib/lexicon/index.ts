import type { Language } from "../types";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { de } from "./de";
import { pt } from "./pt";
import { it } from "./it";
import { BILLING_UI } from "./billing";

/** Bundled phrase dictionaries. English keys -> translated values. Keys are identical in every file. */
export const LEXICONS: Record<Language, Record<string, string>> = {
  en: { ...en, ...BILLING_UI.en },
  es: { ...es, ...BILLING_UI.es },
  fr: { ...fr, ...BILLING_UI.fr },
  de: { ...de, ...BILLING_UI.de },
  pt: { ...pt, ...BILLING_UI.pt },
  it: { ...it, ...BILLING_UI.it },
};

export const ALL_PHRASES = en;
