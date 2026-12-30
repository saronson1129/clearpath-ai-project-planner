import type { Language } from "../types";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { de } from "./de";
import { pt } from "./pt";
import { it } from "./it";

/** Bundled phrase dictionaries. English keys -> translated values. Keys are identical in every file. */
export const LEXICONS: Record<Language, Record<string, string>> = { en, es, fr, de, pt, it };

export const ALL_PHRASES = en;
