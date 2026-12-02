import React from 'react';
import { useInstitutionalPublic } from '../hooks/useInstitutionalPublic';
import { GuiguiStar } from './GuiguiStar';

interface SiteLogoProps {
  className?: string;
  /** Estilo da estrela de recurso, usado quando ainda não há logótipo publicado. */
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  title?: string;
}

/**
 * Logótipo público da plataforma. Lê o `logo_url` publicado em
 * Administração → Identidade Institucional → Identidade & Marca e usa a
 * estrela oficial apenas como recurso enquanto não existir um logótipo.
 */
export const SiteLogo: React.FC<SiteLogoProps> = ({
  className = 'h-full w-full',
  fill,
  stroke,
  strokeWidth,
  title = 'Guigui.com',
}) => {
  const { data } = useInstitutionalPublic();
  const logoUrl = data?.profile?.logo_url?.trim();

  if (logoUrl) {
    return (
      <img
        src={logoUrl}
        alt={title}
        className={`${className} object-contain`}
        loading="eager"
        decoding="async"
      />
    );
  }

  return <GuiguiStar className={className} fill={fill} stroke={stroke} strokeWidth={strokeWidth} title={title} />;
};

export default SiteLogo;
