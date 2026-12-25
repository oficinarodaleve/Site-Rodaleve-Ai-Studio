import { useEffect } from 'react';
import { FaqItem, MotoModel, PanelPageSeoConfig, SeoSettings } from '../types';
import {
  buildJsonLdGraph,
  isBase64DataImage,
  resolveAbsoluteMediaUrl,
  resolveCanonicalBaseUrl,
} from '../utils/seoSchema';

export function buildJsonLd(
  seo: SeoSettings,
  faqs: FaqItem[] = [],
  models: MotoModel[] = []
) {
  const currentOrigin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : undefined;
  return buildJsonLdGraph(seo, faqs, models, currentOrigin);
}

function upsertMeta(attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function removeMeta(attr: 'name' | 'property', key: string) {
  const el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (el) el.remove();
}

export function SeoHeadSync({
  seo,
  faqs = [],
  models = [],
}: {
  seo: SeoSettings | null;
  faqs?: FaqItem[];
  models?: MotoModel[];
}) {
  useEffect(() => {
    if (!seo) return;

    // Espelhar no localStorage para consistência imediata
    try {
      window.localStorage?.setItem('rodaleve_seo_cache', JSON.stringify(seo));
    } catch {
      // Ignora bloqueio em sandbox/iframe
    }

    try {
      document.title = seo.meta_title || 'Rodaleve Honda – Tabela de Manutenção e Revisões';
      upsertMeta('name', 'description', seo.meta_description || '');
      upsertMeta('name', 'keywords', seo.meta_keywords || '');
      upsertMeta('name', 'author', seo.author_brand || seo.company_name || 'Rodaleve Honda');
      upsertMeta('name', 'robots', seo.robots_policy || 'index, follow');

      const currentOrigin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : undefined;
      const baseOrigin = resolveCanonicalBaseUrl(seo, currentOrigin);
      const canonicalUrl = seo.domain_config?.enabled
        ? `${baseOrigin}${window.location.pathname === '/' ? '/' : window.location.pathname}`
        : seo.canonical_url?.trim() || `${baseOrigin}${window.location.pathname}`;
      const ogTitle = seo.og_same_title ? seo.meta_title : seo.og_title || seo.meta_title;
      const ogDesc = seo.og_same_description
        ? seo.meta_description
        : seo.og_description || seo.meta_description;
      const safeOgSource = isBase64DataImage(seo.og_image) ? '' : seo.og_image;
      const resolvedOgImage = resolveAbsoluteMediaUrl(safeOgSource, canonicalUrl, currentOrigin);

      upsertMeta('property', 'og:type', seo.og_type || 'website');
      upsertMeta('property', 'og:url', canonicalUrl);
      upsertMeta('property', 'og:title', ogTitle || '');
      upsertMeta('property', 'og:description', ogDesc || '');
      upsertMeta('property', 'og:site_name', seo.company_name || seo.short_name || 'Rodaleve Honda');
      if (resolvedOgImage) {
        upsertMeta('property', 'og:image', resolvedOgImage);
        upsertMeta('property', 'og:image:secure_url', resolvedOgImage);
        const cleanImgPath = resolvedOgImage.split('?')[0].toLowerCase();
        const ogMime = cleanImgPath.endsWith('.webp')
          ? 'image/webp'
          : cleanImgPath.endsWith('.png')
            ? 'image/png'
            : cleanImgPath.endsWith('.svg')
              ? 'image/svg+xml'
              : 'image/jpeg';
        upsertMeta('property', 'og:image:type', ogMime);
        if (cleanImgPath.includes('open-graph_0af5280d.webp')) {
          upsertMeta('property', 'og:image:width', '1678');
          upsertMeta('property', 'og:image:height', '937');
        } else if (cleanImgPath.endsWith('/og-image.jpg')) {
          upsertMeta('property', 'og:image:width', '1200');
          upsertMeta('property', 'og:image:height', '670');
        } else {
          removeMeta('property', 'og:image:width');
          removeMeta('property', 'og:image:height');
        }
      } else {
        removeMeta('property', 'og:image');
      }

      upsertMeta('name', 'twitter:card', seo.twitter_card || 'summary_large_image');
      upsertMeta('name', 'twitter:title', ogTitle || '');
      upsertMeta('name', 'twitter:description', ogDesc || '');
      if (resolvedOgImage) {
        upsertMeta('name', 'twitter:image', resolvedOgImage);
      } else {
        removeMeta('name', 'twitter:image');
      }

      // Canonical
      let canonicalLink = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!canonicalLink) {
        canonicalLink = document.createElement('link');
        canonicalLink.rel = 'canonical';
        document.head.appendChild(canonicalLink);
      }
      canonicalLink.href = canonicalUrl;

      // Favicon & Apple Touch Icon
      let iconLink = document.head.querySelector('link[rel="icon"]') as HTMLLinkElement | null;
      let appleIconLink = document.head.querySelector(
        'link[rel="apple-touch-icon"]'
      ) as HTMLLinkElement | null;
      const resolvedFavicon = seo.favicon_url?.trim()
        ? seo.favicon_url.trim().startsWith('uploads/')
          ? `/${seo.favicon_url.trim()}`
          : seo.favicon_url.trim()
        : '';
      if (resolvedFavicon) {
        if (!iconLink) {
          iconLink = document.createElement('link');
          iconLink.rel = 'icon';
          document.head.appendChild(iconLink);
        }
        iconLink.href = resolvedFavicon;

        if (!appleIconLink) {
          appleIconLink = document.createElement('link');
          appleIconLink.rel = 'apple-touch-icon';
          document.head.appendChild(appleIconLink);
        }
        appleIconLink.href = resolvedFavicon;
      } else {
        if (iconLink) iconLink.remove();
        if (appleIconLink) appleIconLink.remove();
      }

      // JSON-LD Schema.org (@graph: Organization + MotorcycleDealer multi-unidades + Service/OfferCatalog + FAQPage)
      let ldScript = document.head.querySelector('script[data-rodaleve-jsonld="true"]') as HTMLScriptElement | null;
      if (!ldScript) {
        ldScript = document.createElement('script');
        ldScript.type = 'application/ld+json';
        ldScript.setAttribute('data-rodaleve-jsonld', 'true');
        document.head.appendChild(ldScript);
      }
      ldScript.textContent = JSON.stringify(buildJsonLd(seo, faqs, models));
    } catch {
      // Ignore transient DOM head update issues
    }
  }, [seo, faqs, models]);

  return null;
}

const RESTRICTED_ROUTE_SEO_DEFAULTS: Record<string, { title: string; description: string }> = {
  '/gestor': {
    title: 'Gestor | Rodaleve',
    description: 'Acesso restrito à equipe autorizada da Rodaleve.',
  },
  '/login': {
    title: 'Acesso Restrito | Rodaleve',
    description: 'Área de autenticação exclusiva da equipe autorizada da Rodaleve.',
  },
  '/relatorio': {
    title: 'Relatório Interno | Rodaleve',
    description: 'Acesso restrito — Relatórios internos da oficina Rodaleve.',
  },
  '/seguradoras': {
    title: 'Seguradoras & Associações | Rodaleve',
    description: 'Acesso restrito — Controle interno de seguradoras e associações Rodaleve.',
  },
  '/box': {
    title: 'BOX | Rodaleve',
    description: 'Acesso restrito — Acompanhamento interno de oficina Rodaleve.',
  },
};

export function PanelSeoHeadSync({
  pageSeo,
  seo,
  routePath,
}: {
  pageSeo: PanelPageSeoConfig | null;
  seo?: SeoSettings | null;
  routePath: string;
}) {
  useEffect(() => {
    try {
      const normalizedPath = (routePath || '/gestor').replace(/\/+$/, '') || '/gestor';
      const fallbackKey = normalizedPath.startsWith('/gestor') ? '/gestor' : normalizedPath;
      const fallback = RESTRICTED_ROUTE_SEO_DEFAULTS[fallbackKey] || {
        title: 'Acesso Restrito | Rodaleve',
        description: 'Acesso restrito à equipe autorizada da Rodaleve.',
      };

      const currentOrigin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin
          : undefined;
      const baseOrigin = seo ? resolveCanonicalBaseUrl(seo, currentOrigin) : currentOrigin || '';
      const canonicalUrl =
        pageSeo?.canonical_url?.trim() || (baseOrigin ? `${baseOrigin}${normalizedPath}` : '');

      const title = pageSeo?.meta_title?.trim() || fallback.title;
      const desc = pageSeo?.meta_description?.trim() || fallback.description;
      const ogTitle = title;
      const ogDesc = desc;

      document.title = title;
      upsertMeta('name', 'description', desc);
      upsertMeta('name', 'robots', 'noindex, nofollow');
      removeMeta('name', 'keywords');

      upsertMeta('property', 'og:type', 'website');
      upsertMeta('property', 'og:site_name', 'Rodaleve Honda');
      if (canonicalUrl) upsertMeta('property', 'og:url', canonicalUrl);
      upsertMeta('property', 'og:title', ogTitle);
      upsertMeta('property', 'og:description', ogDesc);

      // Remove public/internal OG and Twitter images from restricted routes
      removeMeta('property', 'og:image');
      removeMeta('property', 'og:image:secure_url');
      removeMeta('property', 'og:image:type');
      removeMeta('property', 'og:image:width');
      removeMeta('property', 'og:image:height');
      removeMeta('property', 'og:image:alt');
      removeMeta('name', 'twitter:image');

      upsertMeta('name', 'twitter:card', 'summary');
      upsertMeta('name', 'twitter:title', ogTitle);
      upsertMeta('name', 'twitter:description', ogDesc);

      let canonicalLink = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (canonicalUrl) {
        if (!canonicalLink) {
          canonicalLink = document.createElement('link');
          canonicalLink.rel = 'canonical';
          document.head.appendChild(canonicalLink);
        }
        canonicalLink.href = canonicalUrl;
      } else if (canonicalLink) {
        canonicalLink.remove();
      }

      // Remove any public JSON-LD scripts on restricted routes
      document.head
        .querySelectorAll('script[type="application/ld+json"]')
        .forEach((el) => el.remove());
    } catch {
      // Ignora erros transitórios ao atualizar head
    }
  }, [pageSeo, routePath, seo]);

  return null;
}

