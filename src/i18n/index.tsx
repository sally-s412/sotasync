import { local } from '../lib/storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { dict, type Lang } from './dict';
import figmaCopy from './figma-copy.json';

const figmaEn = figmaCopy as Record<string, string>;

type Ctx = { lang: Lang; setLang: (l: Lang) => void; t: (key: string) => string };
const I18nCtx = createContext<Ctx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (local.get('ss-lang') as Lang) || 'vi');
  useEffect(() => {
    document.documentElement.lang = lang;
    local.set('ss-lang', lang);
  }, [lang]);
  // key = dictionary key, or a Vietnamese string copied verbatim from Figma (EN comes from the Figma Copy EN mode)
  const t = useCallback(
    (key: string) => dict[lang][key] ?? (lang === 'en' ? figmaEn[key] : undefined) ?? dict.vi[key] ?? key,
    [lang],
  );
  const value = useMemo(() => ({ lang, setLang: setLangState, t }), [lang, t]);
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}

export function useI18n() {
  const c = useContext(I18nCtx);
  if (!c) throw new Error('I18nProvider missing');
  return c;
}
