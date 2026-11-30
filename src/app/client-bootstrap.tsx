'use client';

import '../lib/pascalBootstrap';
import { createI18n, defaultI18n, PascalI18nProvider } from '@pascal-app/core';
import { type ReactNode, useEffect, useMemo } from 'react';

export function ClientBootstrap({ children }: { children: ReactNode }) {
  const i18n = useMemo(() => createI18n({ locale: 'en' }), []);

  useEffect(() => {
    const syncLocale = () => {
      document.documentElement.lang = i18n.getLocale();
    };
    syncLocale();
    return i18n.subscribe(syncLocale);
  }, [i18n]);

  useEffect(() => {
    return defaultI18n.subscribeLocale((nextLocale) => i18n.setLocale(nextLocale));
  }, [i18n]);

  return <PascalI18nProvider i18n={i18n}>{children}</PascalI18nProvider>;
}
