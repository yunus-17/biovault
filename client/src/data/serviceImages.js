/**
 * Centralized BIOVAULT service image configuration.
 *
 * HOW TO REPLACE IMAGES:
 * 1. Place your new image file (recommended: WebP, 800x500px, <150 KB) inside:
 *    client/public/images/services/
 * 2. Update the path for the corresponding service slug below.
 * 3. Add a new key/path entry here when adding a new service in the future.
 */
export const DEFAULT_SERVICE_IMAGE = '/images/services/fallback.svg';

export const serviceImages = {
  // Category 1: Microbial Identification Services
  'mixed-culture-identification-service': '/images/services/mixed-culture.svg',
  'fungal-identification-service': '/images/services/fungal.svg',
  'bacterial-species-identification-service': '/images/services/bacterial.svg',
  'yeast-identification-service': '/images/services/yeast.svg',
  'actinobacteria-species-identification-service': '/images/services/actinobacteria.svg',
  'cyanobacteria-identification-service': '/images/services/cyanobacteria.svg',
  'species-identification-service': '/images/services/species.svg',
  'archaea-identification-service': '/images/services/archaea.svg',

  // Category 2: Molecular & Genetic Analysis
  'dna-sequencing': '/images/services/dna-sequencing.svg',
  'sequence-analysis-service': '/images/services/sequence-analysis.svg',
  'antibiotic-resistance-gene-identification': '/images/services/amr-gene.svg',

  // Category 3: Microbial Characterization & Profiling
  'probiotic-characterization-service': '/images/services/probiotic.svg',
  'complete-microbial-profiling': '/images/services/microbial-profiling.svg',

  // Category 4: Culture Media & Laboratory Supplies
  'readydiff-plates': '/images/services/readydiff-plates.svg',
  'fungal-agar-button-supply': '/images/services/fungal-agar-button.svg',

  // Category 5: Culture Preservation Services
  'glycerol-stocking-service': '/images/services/glycerol-stocking.svg',
};

export function getServiceImagePath(service) {
  if (service?.image) return service.image;
  if (Array.isArray(service?.images) && service.images[0]) return service.images[0];
  if (service?.slug && serviceImages[service.slug]) {
    return serviceImages[service.slug];
  }
  return DEFAULT_SERVICE_IMAGE;
}
