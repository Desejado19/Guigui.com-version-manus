import React from 'react';
import { Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { Language, UserRole } from '../types';
import { getTranslation } from '../utils/i18n';
import { SiteLogo } from './SiteLogo';
import { useInstitutionalPublic } from '../hooks/useInstitutionalPublic';

interface FooterProps {
  currentLang: Language;
  currentRole?: UserRole;
  onTabChange: (tab: any) => void;
  sidebarOffset?: number;
  /** Abre o directório já filtrado pela zona escolhida no rodapé. */
  onZoneSelect?: (zone: string) => void;
}

/**
 * Zonas reais do directório (os nomes usados no cadastro das empresas).
 * Clicar numa zona filtra o directório; sem `onZoneSelect` ficam como etiquetas.
 */
const BISSAU_ZONES = [
  'Bissau Velho',
  'Bandim',
  'Bairro de Belém',
  'Bairro do Minadouro',
  'Bairro de Antula',
  'Bairro da Várzea',
];

const COLUMN_TITLE = 'text-[10px] font-black uppercase tracking-[0.16em] text-slate-500';
const LINK = 'inline-flex items-center gap-1.5 rounded text-[11.5px] text-slate-400 transition-colors hover:text-blue-300 focus-visible:text-blue-300 focus-visible:underline focus-visible:outline-none';
const LIST = 'space-y-2';

export const Footer: React.FC<FooterProps> = ({ currentLang, currentRole = 'user', onTabChange, sidebarOffset = 0, onZoneSelect }) => {
  const t = (key: string) => getTranslation(currentLang, key);
  // Os contactos e canais oficiais vêm da última publicação institucional.
  const { data: institutional } = useInstitutionalPublic();
  const primaryContact = institutional?.contacts.find((contact) => contact.purpose === 'institutional') || institutional?.contacts[0];

  const contactLines = [
    primaryContact?.email ? { icon: Mail, label: primaryContact.email, href: `mailto:${primaryContact.email}` } : null,
    primaryContact?.phone ? { icon: Phone, label: primaryContact.phone, href: `tel:${primaryContact.phone.replace(/\s+/g, '')}` } : null,
    primaryContact?.whatsapp
      ? { icon: MessageCircle, label: `WhatsApp ${primaryContact.whatsapp}`, href: `https://wa.me/${primaryContact.whatsapp.replace(/[^0-9]/g, '')}` }
      : null,
    primaryContact?.address ? { icon: MapPin, label: primaryContact.address, href: null } : null,
    primaryContact?.hours ? { icon: Clock, label: primaryContact.hours, href: null } : null,
  ].filter(Boolean) as Array<{ icon: typeof Mail; label: string; href: string | null }>;

  const socialLinks = (institutional?.socialLinks ?? []).filter((link) => link.url);
  const policies = (institutional?.documents ?? []).filter((document) => document.name).slice(0, 3);

  const exploreLinks: Array<{ key: string; tab: string }> = [
    { key: 'navFeed', tab: 'feed' },
    { key: 'navDirectory', tab: 'directory' },
    { key: 'footerMap', tab: 'map' },
    { key: 'navPromotions', tab: 'promotions' },
    { key: 'navEvents', tab: 'events' },
  ];

  const zoneClassName =
    'rounded-full border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-[11px] font-semibold text-slate-300 transition-colors' +
    (onZoneSelect
      ? ' hover:border-blue-500 hover:bg-slate-800 hover:text-white focus-visible:border-blue-400 focus-visible:text-white focus-visible:outline-none'
      : '');

  return (
    <footer
      style={{ '--sidebar-offset': `${sidebarOffset}px` } as React.CSSProperties}
      className="guigui-profile-footer bg-slate-900 text-slate-300 border-t border-slate-800 text-xs mt-16"
    >
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-12">

          {/* Marca */}
          <div className="space-y-3 lg:col-span-4">
            <button
              type="button"
              onClick={() => onTabChange('feed')}
              className="flex items-center gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600">
                <SiteLogo className="h-5 w-5" fill="#ffffff" stroke="#ffffff" title="Guigui.com" />
              </span>
              <span className="text-lg font-extrabold text-white">
                Guigui<span className="text-blue-400">.com</span>
              </span>
            </button>
            <p className="max-w-sm text-[11.5px] leading-relaxed text-slate-400">
              {institutional?.profile.short_description || t('platformDescription')}
            </p>
            {institutional?.profile.slogan ? (
              <p className="text-[11.5px] font-bold text-slate-300">{institutional.profile.slogan}</p>
            ) : null}
            {socialLinks.length > 0 ? (
              <ul className="flex flex-wrap gap-2 pt-1" aria-label={t('followUs')}>
                {socialLinks.map((link) => (
                  <li key={link.id}>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-9 items-center rounded-lg border border-slate-700 px-2.5 text-[10.5px] font-bold text-slate-300 transition-colors hover:border-blue-500 hover:text-blue-300 focus-visible:border-blue-400 focus-visible:text-white focus-visible:outline-none"
                    >
                      {link.label || link.network}
                    </a>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          {/* Navegação */}
          <nav className="lg:col-span-2" aria-labelledby="footer-explore">
            <h2 id="footer-explore" className={COLUMN_TITLE}>{t('navigation')}</h2>
            <ul className={`mt-3 ${LIST}`}>
              {exploreLinks.map((item) => (
                <li key={item.key}>
                  <button type="button" onClick={() => onTabChange(item.tab)} className={LINK}>
                    {t(item.key)}
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          {/* Guigui: institucional, políticas publicadas e acessos por papel */}
          <nav className="space-y-5 lg:col-span-3" aria-labelledby="footer-institutional">
            <div>
              <h2 id="footer-institutional" className={COLUMN_TITLE}>{t('footerInstitutional')}</h2>
              <ul className={`mt-3 ${LIST}`}>
                <li>
                  <button type="button" onClick={() => onTabChange('institutional')} className={LINK}>
                    {t('aboutGuigui')}
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onTabChange('institutional')} className={LINK}>
                    {t('advertiseYourBusiness')}
                  </button>
                </li>
              </ul>
            </div>

            <div>
              <h2 className={COLUMN_TITLE}>{t('footerPolicies')}</h2>
              <ul className={`mt-3 ${LIST}`}>
                {policies.map((document) => (
                  <li key={document.id}>
                    <a href={`/politicas/${encodeURIComponent(document.slug || String(document.id))}`} className={LINK}>
                      {document.name}
                    </a>
                  </li>
                ))}
                <li>
                  <a href="/politicas" className={`${LINK} font-bold text-blue-400 hover:text-blue-300`}>
                    {t('footerViewAllPolicies')}
                  </a>
                </li>
              </ul>
            </div>

            {currentRole === 'business' && (
              <div>
                <h2 className={COLUMN_TITLE}>{t('profileAccess')}</h2>
                <ul className={`mt-3 ${LIST}`}>
                  <li>
                    <button type="button" onClick={() => onTabChange('client')} className={LINK}>
                      {t('myBusinessArea')}
                    </button>
                  </li>
                  <li>
                    <button type="button" onClick={() => onTabChange('scanner')} className={LINK}>
                      {t('myBusinessScanner')}
                    </button>
                  </li>
                </ul>
              </div>
            )}
            {currentRole === 'admin' && (
              <div>
                <h2 className={COLUMN_TITLE}>{t('profileAccess')}</h2>
                <ul className={`mt-3 ${LIST}`}>
                  <li>
                    <button type="button" onClick={() => onTabChange('admin')} className={LINK}>
                      {t('adminPanel')}
                    </button>
                  </li>
                </ul>
              </div>
            )}
          </nav>

          {/* Contactos oficiais */}
          {contactLines.length > 0 && (
            <div className="lg:col-span-3">
              <h2 className={COLUMN_TITLE}>{t('footerContacts')}</h2>
              <ul className={`mt-3 ${LIST}`}>
                {contactLines.map((line) => {
                  const Icon = line.icon;
                  const content = (
                    <>
                      <Icon className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
                      <span className="break-words">{line.label}</span>
                    </>
                  );
                  return (
                    <li key={line.label} className="flex">
                      {line.href ? (
                        <a
                          href={line.href}
                          className={LINK}
                          target={line.href.startsWith('http') ? '_blank' : undefined}
                          rel={line.href.startsWith('http') ? 'noopener noreferrer' : undefined}
                        >
                          {content}
                        </a>
                      ) : (
                        <span className="inline-flex items-start gap-1.5 text-[11.5px] leading-relaxed text-slate-400">{content}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {/* Zonas reais do directório */}
        <div className="mt-10 border-t border-slate-800 pt-6">
          <h2 className={COLUMN_TITLE}>{t('bissauZones')}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {BISSAU_ZONES.map((zone) => (
              <li key={zone}>
                {onZoneSelect ? (
                  <button type="button" onClick={() => onZoneSelect(zone)} className={zoneClassName} aria-label={`${t('navDirectory')}: ${zone}`}>
                    {zone}
                  </button>
                ) : (
                  <span className={zoneClassName}>{zone}</span>
                )}
              </li>
            ))}
          </ul>
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-slate-800 pt-5 text-[11px] text-slate-500 sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Guigui.com. {t('allRightsReserved')}</p>
          <p>Bissau · Guiné-Bissau</p>
        </div>
      </div>
    </footer>
  );
};
