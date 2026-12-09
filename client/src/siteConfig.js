/**
 * Centralized BIOVAULT site configuration.
 * Replace temporary placeholder contact details, social URLs, and asset paths
 * here once verified company information and files are supplied.
 */
export const siteConfig = {
  brand: {
    name: 'BIOVAULT',
    tagline: 'Microbial Solutions for a Healthier Tomorrow',
    statement: 'Culture · Preserve · Innovate',
    logoSrc: '/brand/biovault-logo.jpeg',
    logoWebpSrc: '/brand/biovault-logo.webp',
    logoAlt: 'BIOVAULT logo',
  },

  seo: {
    siteName: 'BIOVAULT',
    siteUrl: (import.meta.env?.VITE_PUBLIC_SITE_URL || '').trim().replace(/\/+$/, ''),
    defaultTitle: 'BIOVAULT | Microbial Culture Banking & Research Solutions',
    defaultDescription:
      'BIOVAULT provides microbial culture banking, identification, characterization, molecular analysis, and long-term preservation solutions for research and institutions.',
  },

  // Configurable future-page routes. Set `implemented: true` when each module is built.
  routes: {
    about: {
      path: '/about',
      label: 'About BIOVAULT',
      implemented: true,
      comingSoonTitle: 'About Page Coming Soon',
      comingSoonMessage:
        'The dedicated About BIOVAULT page (/about) is scheduled for a future module and is not routed in this homepage-only stage.',
    },
    services: {
      path: '/services',
      label: 'Services Catalogue',
      implemented: true,
      comingSoonTitle: 'Full Services Catalogue Coming Soon',
      comingSoonMessage:
        'The dynamic Services page (/services) will be connected in an upcoming module once the verified catalogue and backend APIs are integrated.',
    },
    gallery: {
      path: '/gallery',
      label: 'Laboratory Gallery',
      implemented: true,
      comingSoonTitle: 'Full Gallery Coming Soon',
      comingSoonMessage:
        'The complete Gallery page (/gallery) will be built in a future module using verified BIOVAULT laboratory photographs.',
    },
    order: {
      path: '/order',
      label: 'Order Now',
      implemented: true,
      comingSoonTitle: 'Order Page Coming Soon',
      comingSoonMessage:
        'The dedicated Order & Service Booking workflow (/order) is prepared for a later module and is not yet active on this homepage preview.',
    },
    contact: {
      path: '/contact',
      label: 'Contact',
      implemented: true,
      comingSoonTitle: 'Contact BIOVAULT',
      comingSoonMessage:
        'Connect with BIOVAULT for research enquiries, microbial identification, or preservation projects.',
    },
  },

  // Verified BIOVAULT business contact details
  contact: {
    email: 'biovault26@gmail.com',
    phone: '+91 91802 51502',
    address: '',
    linkedinUrl: '',
    isPlaceholder: false,
  },

  trust: {
    msmeNotice:
      'MSME registration/certification status stated per company brief, subject to verification against the official supplied certificate.',
    hasOfficialCertificate: false,
  },
};

export const LINKEDIN_URL = siteConfig.contact.linkedinUrl;
export const EMAIL = siteConfig.contact.email;
export const PHONE = siteConfig.contact.phone;
export const ADDRESS = siteConfig.contact.address;
