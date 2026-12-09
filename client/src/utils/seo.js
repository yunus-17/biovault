import { siteConfig } from '../siteConfig.js';

export const PUBLIC_INDEXABLE_ROUTES = Object.freeze([
  '/',
  '/about',
  '/services',
  '/gallery',
  '/contact',
]);

const ROUTE_SEO_META = {
  '/': {
    title: 'BIOVAULT | Microbial Culture Banking & Research Solutions',
    description:
      'BIOVAULT provides microbial culture banking, identification, characterization, molecular analysis, and long-term preservation solutions for research and institutions.',
    robots: 'index, follow',
    indexable: true,
  },
  '/about': {
    title: 'About BIOVAULT — Microbial Culture Banking & Scientific Preservation',
    description:
      'Learn about BIOVAULT, our scientific mission, co-founders, expertise in microbial sourcing and identification, and institutional culture preservation.',
    robots: 'index, follow',
    indexable: true,
  },
  '/services': {
    title: 'Scientific Services Catalogue — BIOVAULT',
    description:
      'Browse BIOVAULT microbial identification, molecular analysis, microbial profiling, culture media, and long-term preservation services.',
    robots: 'index, follow',
    indexable: true,
  },
  '/gallery': {
    title: 'Laboratory Gallery — BIOVAULT Microbial Culture Banking & Research',
    description:
      'Explore BIOVAULT microbiology laboratories, equipment, research culture collections, and scientific activities.',
    robots: 'index, follow',
    indexable: true,
  },
  '/contact': {
    title: 'Contact BIOVAULT — Research Enquiries & Lab Collaboration',
    description:
      'Connect with BIOVAULT for microbial identification enquiries, institutional collaborations, culture preservation support, and project quotations.',
    robots: 'index, follow',
    indexable: true,
  },
  '/order': {
    title: 'Submit Service Enquiry & Booking — BIOVAULT',
    description:
      'Submit a scientific service booking enquiry or request a custom quotation from BIOVAULT.',
    robots: 'index, follow',
    indexable: false,
  },
};

function upsertMetaTag(attrName, attrValue, content) {
  let tag = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

function syncCanonicalTag(canonicalUrl) {
  const existing = document.head.querySelector('link[rel="canonical"]');
  if (!canonicalUrl) {
    if (existing) existing.remove();
    return;
  }
  if (existing) {
    existing.setAttribute('href', canonicalUrl);
    return;
  }
  const link = document.createElement('link');
  link.setAttribute('rel', 'canonical');
  link.setAttribute('href', canonicalUrl);
  document.head.appendChild(link);
}

export function resolveRouteSeo(pathname) {
  const cleanPath = String(pathname || '/').replace(/\/+$/, '') || '/';

  if (cleanPath.startsWith('/admin')) {
    return {
      title: 'BIOVAULT Admin Portal',
      description: 'Authorized BIOVAULT administrative portal.',
      robots: 'noindex, nofollow',
      canonicalPath: null,
    };
  }

  if (cleanPath.startsWith('/order/receipt')) {
    return {
      title: 'Booking Enquiry Receipt — BIOVAULT',
      description: 'Private BIOVAULT booking enquiry receipt.',
      robots: 'noindex, nofollow',
      canonicalPath: null,
    };
  }

  if (ROUTE_SEO_META[cleanPath]) {
    const entry = ROUTE_SEO_META[cleanPath];
    return {
      title: entry.title,
      description: entry.description,
      robots: entry.robots,
      canonicalPath: entry.indexable ? cleanPath : null,
    };
  }

  return {
    title: 'Page Not Found — BIOVAULT',
    description: 'The requested page could not be found on BIOVAULT.',
    robots: 'noindex, nofollow',
    canonicalPath: null,
  };
}

export function applyRouteSeo(pathname) {
  if (typeof document === 'undefined') return;
  const meta = resolveRouteSeo(pathname);
  const configuredSiteUrl = siteConfig?.seo?.siteUrl || '';
  const canonicalUrl =
    configuredSiteUrl && meta.canonicalPath
      ? `${configuredSiteUrl}${meta.canonicalPath === '/' ? '/' : meta.canonicalPath}`
      : '';

  document.title = meta.title;
  upsertMetaTag('name', 'description', meta.description);
  upsertMetaTag('name', 'robots', meta.robots);
  upsertMetaTag('property', 'og:type', 'website');
  upsertMetaTag('property', 'og:site_name', siteConfig?.seo?.siteName || 'BIOVAULT');
  upsertMetaTag('property', 'og:title', meta.title);
  upsertMetaTag('property', 'og:description', meta.description);
  upsertMetaTag('name', 'twitter:card', 'summary_large_image');
  upsertMetaTag('name', 'twitter:title', meta.title);
  upsertMetaTag('name', 'twitter:description', meta.description);

  if (canonicalUrl) {
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('property', 'og:image', `${configuredSiteUrl}/brand/biovault-logo.jpeg`);
  } else {
    document.head.querySelector('meta[property="og:url"]')?.remove();
    document.head.querySelector('meta[property="og:image"]')?.remove();
  }

  syncCanonicalTag(canonicalUrl);
}
