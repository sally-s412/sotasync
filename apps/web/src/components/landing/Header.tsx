import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Icon, type IconName } from '../../design-system/Icon';
import { Logo } from '../../design-system/Logo';
import { useI18n } from '../../i18n';
import { useTheme } from '../../design-system/theme';

type MenuId = 'solutions' | 'products' | null;

/** Figma: Header 371:11803 + dropdown 371:11914 (Products mega menu, 5 modules). */
export function Header({ onContact }: { onContact: () => void }) {
  const { t, lang, setLang } = useI18n();
  const { theme, toggle } = useTheme();
  const nav = useNavigate();
  const [open, setOpen] = useState<MenuId>(null);
  const [mobile, setMobile] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const closeTimer = useRef<number>();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Outside click + Escape close the menu
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        const id = open;
        setOpen(null);
        document.getElementById(`nav-trigger-${id}`)?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const hoverOpen = (id: MenuId) => {
    window.clearTimeout(closeTimer.current);
    if (window.matchMedia('(hover: hover)').matches) setOpen(id);
  };
  const hoverClose = () => {
    if (!window.matchMedia('(hover: hover)').matches) return;
    closeTimer.current = window.setTimeout(() => setOpen(null), 160);
  };

  const onTriggerKey = (e: KeyboardEvent, id: MenuId) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(id);
      requestAnimationFrame(() => (document.querySelector(`#menu-${id} a, #menu-${id} button`) as HTMLElement | null)?.focus());
    }
  };
  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('a, button'));
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  const go = (id: string) => {
    setOpen(null);
    setMobile(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };
  const toDemo = (q = '') => {
    setOpen(null);
    nav('/demo' + q);
  };

  const trigger = (id: Exclude<MenuId, null>, label: string) => (
    <div className="lh-navitem" onMouseEnter={() => hoverOpen(id)} onMouseLeave={hoverClose}>
      <button
        id={`nav-trigger-${id}`}
        className="lh-link"
        aria-expanded={open === id}
        aria-controls={`menu-${id}`}
        aria-haspopup="true"
        onClick={() => setOpen(open === id ? null : id)}
        onKeyDown={(e) => onTriggerKey(e, id)}
      >
        {label}
        <Icon name="chevron-down" size={14} className={open === id ? 'lh-chev up' : 'lh-chev'} />
      </button>
    </div>
  );

  return (
    <header ref={rootRef} className={`lh ${scrolled ? 'is-scrolled' : ''} ${open ? 'has-menu' : ''}`}>
      <div className="lh-bar">
        <a href="#top" className="lh-logo" aria-label="SotaSync" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
          <Logo variant="horizontal" tone="dark" />
        </a>
        <nav className="lh-nav" aria-label="Chính">
          {trigger('solutions', t('nav.solutions'))}
          {trigger('products', t('nav.products'))}
          <button className="lh-link" onClick={() => go('ai')}>{t('nav.ai')}</button>
          <button className="lh-link lh-demo" onClick={() => go('demo')}>{t('nav.demo')}</button>
        </nav>
        <div className="lh-spacer" />
        <div className="lh-lang" role="group" aria-label={t('nav.lang')}>
          <Icon name="globe" size={14} />
          <button aria-pressed={lang === 'vi'} className={lang === 'vi' ? 'on' : ''} onClick={() => setLang('vi')}>VI</button>
          <span aria-hidden>·</span>
          <button aria-pressed={lang === 'en'} className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
        </div>
        <button className="lh-theme" onClick={toggle} aria-label={theme === 'light' ? t('nav.theme.dark') : t('nav.theme.light')} title={theme === 'light' ? t('nav.theme.dark') : t('nav.theme.light')}>
          {theme === 'light' ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
          )}
        </button>
        <button className="lh-link lh-contact" onClick={onContact}>{t('nav.contact')}</button>
        <button className="lh-cta" onClick={() => toDemo()}>
          {t('nav.tryDemo')} <Icon name="arrow-right" size={16} />
        </button>
        <button className="lh-burger" aria-label={t('nav.menu')} aria-expanded={mobile} onClick={() => setMobile((m) => !m)}>
          <span /><span /><span />
        </button>
      </div>

      {open === 'products' && (
        <div id="menu-products" className="mm" role="region" aria-label={t('nav.products')} onMouseEnter={() => hoverOpen('products')} onMouseLeave={hoverClose} onKeyDown={onMenuKey}>
          <div className="mm-col mm-col1">
            <MenuHead icon="layers" title={t('mm.title')} sub={t('mm.sub')} />
            <MenuItem icon="users" title={t('mm.crm')} desc={t('mm.crm.d')} status="demo" label={t('mm.status.demo')} onClick={() => toDemo('?go=crm')} />
            <MenuItem icon="file" title={t('mm.erp')} desc={t('mm.erp.d')} status="demo" label={t('mm.status.demo')} onClick={() => toDemo('?go=erp')} />
            <MenuItem icon="building" title={t('mm.hrm')} desc={t('mm.hrm.d')} status="preview" label={t('mm.status.preview')} onClick={() => toDemo('?go=hrm')} />
            <MenuItem icon="chart" title={t('mm.dash')} desc={t('mm.dash.d')} status="demo" label={t('mm.status.demo')} onClick={() => toDemo('?go=home')} />
            <MenuItem icon="sparkles" title={t('mm.ai')} desc={t('mm.ai.d')} status="demo" label={t('mm.status.aiReview')} onClick={() => toDemo('?go=ai')} />
            <div className="mm-foot"><span className="mm-chip">{t('mm.foot')}</span></div>
          </div>
          <div className="mm-div" />
          <IndustryCol t={t} toDemo={toDemo} />
          <div className="mm-col mm-col3">
            <p className="mm-label">{t('mm.aiCol')}</p>
            {(['mm.ai1', 'mm.ai2', 'mm.ai3', 'mm.ai4'] as const).map((k, i) => (
              <button key={k} className="mm-ai" onClick={() => go('ai')}>
                <Icon name={(['mail', 'users', 'sparkles', 'shield'] as IconName[])[i]} size={17} /> {t(k)}
              </button>
            ))}
            <p className="mm-roadmap">{t('mm.roadmap')}</p>
          </div>
        </div>
      )}
      {open === 'solutions' && (
        <div id="menu-solutions" className="mm mm-sm" role="region" aria-label={t('nav.solutions')} onMouseEnter={() => hoverOpen('solutions')} onMouseLeave={hoverClose} onKeyDown={onMenuKey}>
          <IndustryCol t={t} toDemo={toDemo} />
        </div>
      )}

      {mobile && (
        <div className="lh-mobile">
          <button onClick={() => go('explorer')}>{t('nav.solutions')}</button>
          <button onClick={() => go('explorer')}>{t('nav.products')}</button>
          <button onClick={() => go('ai')}>{t('nav.ai')}</button>
          <button onClick={() => go('demo')}>{t('nav.demo')}</button>
          <button onClick={() => { setMobile(false); onContact(); }}>{t('nav.contact')}</button>
          <div className="lh-mobile-row">
            <button className={lang === 'vi' ? 'on' : ''} onClick={() => setLang('vi')}>VI</button>
            <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
            <button onClick={toggle}>{theme === 'light' ? 'Dark' : 'Light'}</button>
          </div>
          <button className="lh-cta" onClick={() => toDemo()}>{t('nav.tryDemo')} <Icon name="arrow-right" size={16} /></button>
        </div>
      )}
    </header>
  );
}

function MenuHead({ icon, title, sub }: { icon: IconName; title: string; sub: string }) {
  return (
    <div className="mm-head">
      <span className="mm-headic"><Icon name={icon} size={20} /></span>
      <div>
        <p className="mm-title">{title}</p>
        <p className="mm-sub">{sub}</p>
      </div>
    </div>
  );
}

function MenuItem({ icon, title, desc, status, label, onClick }: { icon: IconName; title: string; desc: string; status: 'demo' | 'preview'; label: string; onClick: () => void }) {
  return (
    <button className="mm-item" onClick={onClick}>
      <Icon name={icon} size={18} className="mm-itic" />
      <span className="mm-itx">
        <span className="mm-ittitle">{title}<Icon name="arrow-right" size={16} className="mm-arrow" /></span>
        <span className="mm-itdesc">{desc}</span>
      </span>
      <span className={`mm-status ${status}`}><i />{label}</span>
    </button>
  );
}

function IndustryCol({ t, toDemo }: { t: (k: string) => string; toDemo: (q?: string) => void }) {
  return (
    <div className="mm-col mm-col2">
      <MenuHead icon="building" title={t('mm.industry')} sub={t('mm.sol.title')} />
      <button className="mm-item" onClick={() => toDemo('?go=business')}>
        <Icon name="building" size={18} className="mm-itic" />
        <span className="mm-itx"><span className="mm-ittitle">{t('mm.biz')}</span><span className="mm-itdesc">{t('mm.biz.d')}</span></span>
      </button>
      <button className="mm-item" onClick={() => toDemo('?go=education')}>
        <Icon name="graduation" size={18} className="mm-itic" />
        <span className="mm-itx"><span className="mm-ittitle">{t('mm.edu')}</span><span className="mm-itdesc">{t('mm.edu.d')}</span></span>
      </button>
      <button className="mm-item" onClick={() => toDemo('?go=home')}>
        <Icon name="chart" size={18} className="mm-itic" />
        <span className="mm-itx"><span className="mm-ittitle">{t('mm.role')}</span><span className="mm-itdesc">{t('mm.role.d')}</span></span>
      </button>
      <button className="mm-item" onClick={() => toDemo('?go=ai')}>
        <Icon name="sparkles" size={18} className="mm-itic" />
        <span className="mm-itx"><span className="mm-ittitle">{t('mm.aiOps')}</span><span className="mm-itdesc">{t('mm.aiOps.d')}</span></span>
      </button>
      <div className="mm-foot">
        <button className="mm-link" onClick={() => toDemo()}>{t('mm.seeDemo')} <Icon name="arrow-right" size={16} /></button>
        <span className="mm-chip">{t('mm.fixture')}</span>
      </div>
    </div>
  );
}
