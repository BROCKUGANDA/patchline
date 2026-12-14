"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Lightweight i18n framework (T-064): typed dictionaries, persisted locale,
 * `t(key)` lookup with English fallback. Add locales by extending `dictionaries`.
 */
export const LOCALES = ["en", "es"] as const;
export type Locale = (typeof LOCALES)[number];

const en = {
  "nav.overview": "Overview",
  "nav.incidents": "Incidents",
  "nav.dispatch": "Dispatch",
  "nav.calls": "Call centre",
  "nav.assets": "Assets",
  "nav.analytics": "Analytics",
  "nav.integrations": "Integrations",
  "nav.settings": "Settings",
  "auth.signIn": "Sign in",
  "auth.signOut": "Sign out",
  "auth.email": "Email",
  "auth.password": "Password",
  "auth.mfaCode": "Authenticator or backup code",
  "auth.verify": "Verify",
  "auth.forgot": "Forgot password?",
  "auth.reset": "Reset password",
  "auth.backToSignIn": "Back to sign in",
  "common.loading": "Loading",
  "common.skipToContent": "Skip to content",
} as const;

export type DictionaryKey = keyof typeof en;
type Dictionary = Record<DictionaryKey, string>;

const es: Dictionary = {
  "nav.overview": "Resumen",
  "nav.incidents": "Incidentes",
  "nav.dispatch": "Despacho",
  "nav.calls": "Centro de llamadas",
  "nav.assets": "Activos",
  "nav.analytics": "Analíticas",
  "nav.integrations": "Integraciones",
  "nav.settings": "Ajustes",
  "auth.signIn": "Iniciar sesión",
  "auth.signOut": "Cerrar sesión",
  "auth.email": "Correo electrónico",
  "auth.password": "Contraseña",
  "auth.mfaCode": "Código del autenticador o de respaldo",
  "auth.verify": "Verificar",
  "auth.forgot": "¿Olvidaste tu contraseña?",
  "auth.reset": "Restablecer contraseña",
  "auth.backToSignIn": "Volver a iniciar sesión",
  "common.loading": "Cargando",
  "common.skipToContent": "Saltar al contenido",
};

export const dictionaries: Record<Locale, Dictionary> = { en, es };

const STORAGE_KEY = "patchline-locale";

interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: DictionaryKey) => string;
}

const I18nContext = createContext<I18nContextValue>({
  locale: "en",
  setLocale: () => undefined,
  t: (key) => en[key],
});

export function I18nProvider({ children, initialLocale = "en" }: { children: ReactNode; initialLocale?: Locale }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "en" || stored === "es") setLocaleState(stored);
    else if (typeof navigator !== "undefined" && navigator.language?.toLowerCase().startsWith("es")) setLocaleState("es");
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // storage unavailable (private mode) — locale still applies in-memory
    }
    document.documentElement.lang = next;
  }, []);

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key) => dictionaries[locale][key] ?? en[key] ?? key,
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

/** Resolves a key against a locale for non-React callers/tests. */
export function translate(locale: Locale, key: DictionaryKey): string {
  return dictionaries[locale][key] ?? en[key] ?? key;
}
