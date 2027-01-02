import type { Language } from "../types";
import { en } from "./en";
import { es } from "./es";
import { fr } from "./fr";
import { de } from "./de";
import { pt } from "./pt";
import { it } from "./it";
import { BILLING_UI } from "./billing";
import { PLAN_UI } from "./plans";
import { TEAM_UI } from "./team";
import { ASANA_UI, JIRA_UI, MONDAY_UI, TRELLO_UI } from "./integrations";
import { BRAND_UI } from "./brand";

/** Bundled phrase dictionaries. English keys -> translated values. Keys are identical in every file. */
export const LEXICONS: Record<Language, Record<string, string>> = {
  en: { ...en, ...BILLING_UI.en, ...PLAN_UI.en, ...TEAM_UI.en, ...TRELLO_UI.en, ...MONDAY_UI.en, ...ASANA_UI.en, ...JIRA_UI.en, ...BRAND_UI.en },
  es: { ...es, ...BILLING_UI.es, ...PLAN_UI.es, ...TEAM_UI.es, ...TRELLO_UI.es, ...MONDAY_UI.es, ...ASANA_UI.es, ...JIRA_UI.es, ...BRAND_UI.es },
  fr: { ...fr, ...BILLING_UI.fr, ...PLAN_UI.fr, ...TEAM_UI.fr, ...TRELLO_UI.fr, ...MONDAY_UI.fr, ...ASANA_UI.fr, ...JIRA_UI.fr, ...BRAND_UI.fr },
  de: { ...de, ...BILLING_UI.de, ...PLAN_UI.de, ...TEAM_UI.de, ...TRELLO_UI.de, ...MONDAY_UI.de, ...ASANA_UI.de, ...JIRA_UI.de, ...BRAND_UI.de },
  pt: { ...pt, ...BILLING_UI.pt, ...PLAN_UI.pt, ...TEAM_UI.pt, ...TRELLO_UI.pt, ...MONDAY_UI.pt, ...ASANA_UI.pt, ...JIRA_UI.pt, ...BRAND_UI.pt },
  it: { ...it, ...BILLING_UI.it, ...PLAN_UI.it, ...TEAM_UI.it, ...TRELLO_UI.it, ...MONDAY_UI.it, ...ASANA_UI.it, ...JIRA_UI.it, ...BRAND_UI.it },
};

export const ALL_PHRASES = en;
