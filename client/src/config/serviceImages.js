import { getServiceImagePath } from '../data/serviceImages.js';

export const CATEGORY_VISUAL_META = {
  'Microbial Identification Services': {
    badge: 'Identification',
    accent: '#768340',
  },
  'Molecular & Genetic Analysis': {
    badge: 'Molecular',
    accent: '#AE9ABB',
  },
  'Microbial Characterization & Profiling': {
    badge: 'Characterization',
    accent: '#768340',
  },
  'Culture Media & Laboratory Supplies': {
    badge: 'Lab Supplies',
    accent: '#AE9ABB',
  },
  'Culture Preservation Services': {
    badge: 'Preservation',
    accent: '#768340',
  },
};

export function getServiceVisualMeta(service) {
  const categoryMeta =
    CATEGORY_VISUAL_META[service?.category] || {
      badge: 'Service',
      accent: '#768340',
    };

  return {
    imageUrl: getServiceImagePath(service),
    imageAlt: service?.imageAlt || `${service?.name || 'BIOVAULT Service'} illustrative visual`,
    ...categoryMeta,
  };
}
