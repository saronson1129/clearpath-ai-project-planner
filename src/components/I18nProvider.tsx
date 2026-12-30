"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { LOCALES, translate, type Locale, type MessageKey } from "@/lib/i18n";

type I18nValue = {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: (key: MessageKey | string) => string;
};

const I18nContext = createContext<I18nValue>({
  locale: "en",
  setLocale: () => {},
  t: (k) => translate("en", k),
});

const STORAGE_KEY = "clearpath.locale";

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("en");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as Locale | null;
      if (saved && (LOCALES as readonly string[]).includes(saved)) {
        setLocaleState(saved);
        document.documentElement.lang = saved;
      } else {
        const nav = navigator.language.slice(0, 2) as Locale;
        if ((LOCALES as readonly string[]).includes(nav)) {
          setLocaleState(nav);
          document.documentElement.lang = nav;
        }
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    document.documentElement.lang = l;
    try {
      window.localStorage.setItem(STORAGE_KEY, l);
    } catch {
      // ignore storage errors
    }
  }, []);

  const t = useCallback((key: MessageKey | string) => translate(locale, key), [locale]);

  return <I18nContext.Provider value={{ locale, setLocale, t }}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
