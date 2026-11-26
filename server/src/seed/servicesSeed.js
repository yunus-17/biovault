import Service, { slugifyServiceName } from '../models/Service.js';

/**
 * Exact 16 client-provided services.
 * Pricing verified from client catalogue where available; marked indicative or quote_only otherwise.
 * Turnaround times are ESTIMATES, not guarantees.
 * Fields not yet confirmed by client are left empty — do NOT invent values.
 */
export const INITIAL_SERVICES = [
  // ─── Category 1: Microbial Identification Services ───────────────────────
  {
    name: 'Mixed culture Identification service',
    category: 'Microbial Identification Services',
    sortOrder: 1,
    shortDescription:
      'Identification of mixed microbial cultures using culture-based and molecular techniques.',
    methodology:
      'Morphological analysis, differential media plating and 16S rRNA / ITS gene sequencing of isolated colonies.',
    sampleRequirements: 'Mixed culture sample in sterile transport medium or on agar slant.',
    deliverables: 'Species-level identification report for each isolated organism.',
    price: null,
    priceUnit: '',
    priceStatus: 'quote_only',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 4–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Fungal Identification service',
    category: 'Microbial Identification Services',
    sortOrder: 2,
    shortDescription:
      'Morphological and molecular identification of fungal isolates including moulds and dermatophytes.',
    methodology: 'Macroscopic and microscopic morphology assessment with ITS region sequencing.',
    sampleRequirements: 'Pure fungal culture on SDA/PDA or fresh isolate in sterile container.',
    deliverables: 'Genus and species-level identification report with sequence data.',
    price: null,
    priceUnit: '',
    priceStatus: 'quote_only',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 4–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Bacterial species Identification service',
    category: 'Microbial Identification Services',
    sortOrder: 3,
    shortDescription:
      'Species-level identification of bacterial isolates using 16S rRNA gene sequencing.',
    methodology: '16S rRNA gene PCR amplification, Sanger sequencing and NCBI BLAST alignment.',
    sampleRequirements: 'Pure bacterial culture on nutrient agar or broth isolate.',
    deliverables: 'Species identification certificate with sequence similarity report.',
    price: 1850,
    priceUnit: 'per sample',
    priceStatus: 'confirmed',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 4–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Yeast Identification service',
    category: 'Microbial Identification Services',
    sortOrder: 4,
    shortDescription:
      'Accurate identification of yeast species from fermentation, clinical, food and environmental sources.',
    methodology:
      'Morphological characterisation and ITS1-5.8S-ITS2 sequencing for genus/species resolution.',
    sampleRequirements: 'Pure yeast culture on YEPD agar or broth, or lyophilised stock.',
    deliverables: 'Identification report with phylogenetic placement and sequence data.',
    price: 1850,
    priceUnit: 'per sample',
    priceStatus: 'confirmed',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 4–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Actinobacteria species Identification service',
    category: 'Microbial Identification Services',
    sortOrder: 5,
    shortDescription:
      'Specialised identification of Actinobacteria including Streptomyces and related genera.',
    methodology:
      '16S rRNA gene sequencing with Actinobacteria-specific phylogenetic tree construction.',
    sampleRequirements: 'Pure actinobacterial culture on ISP2 or nutrient agar.',
    deliverables: 'Species-level identification report with sequence similarity and lineage data.',
    price: 1850,
    priceUnit: 'per species',
    priceStatus: 'confirmed',
    turnaroundDays: 3,
    turnaroundLabel: '~3 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Cyanobacteria Identification service',
    category: 'Microbial Identification Services',
    sortOrder: 6,
    shortDescription:
      'Morphological and molecular identification of cyanobacterial isolates from aquatic and terrestrial habitats.',
    methodology:
      '16S rRNA gene sequencing and microscopic morphology analysis against standard cyanobacterial databases.',
    sampleRequirements:
      'Fresh or preserved cyanobacterial culture; specify collection environment.',
    deliverables: 'Genus and species identification report with microscopy images where available.',
    price: 1850,
    priceUnit: 'per sample',
    priceStatus: 'confirmed',
    turnaroundDays: 3,
    turnaroundLabel: '~3 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Species Identification service',
    category: 'Microbial Identification Services',
    sortOrder: 7,
    shortDescription:
      'General-purpose species identification service for microbial isolates not covered by a specialist service.',
    methodology:
      'Standard molecular identification using 16S rRNA or ITS gene sequencing matched to curated databases.',
    sampleRequirements: 'Pure culture; specify organism type and growth conditions.',
    deliverables: 'Species identification report with sequence alignment summary.',
    price: null,
    priceUnit: '',
    priceStatus: 'quote_only',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 4–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Archaea Identification service',
    category: 'Microbial Identification Services',
    sortOrder: 8,
    shortDescription:
      'Specialised identification of archaeal isolates from extreme and non-extreme environments.',
    methodology:
      '16S rRNA gene sequencing with archaeal-specific primers and phylogenetic tree construction.',
    sampleRequirements:
      'Culture or environmental sample maintained under appropriate anaerobic/halophilic conditions.',
    deliverables: 'Genus and species-level identification report with phylogenetic placement.',
    price: 1850,
    priceUnit: 'per strain',
    priceStatus: 'confirmed',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 4–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },

  // ─── Category 2: Molecular & Genetic Analysis ────────────────────────────
  {
    name: 'DNA sequencing',
    category: 'Molecular & Genetic Analysis',
    sortOrder: 9,
    shortDescription:
      'Sanger DNA sequencing service for microbial gene targets, plasmids and PCR amplicons.',
    methodology:
      'Dye-terminator Sanger sequencing of supplied template or PCR product, cleaned up and analysed using Chromas/Geneious.',
    sampleRequirements:
      'Purified PCR product or plasmid DNA (min. 20 ng/µL); specify primer sequences.',
    deliverables: 'Chromatogram (.ab1) file, consensus FASTA sequence and quality score summary.',
    price: null,
    priceUnit: '',
    priceStatus: 'quote_only',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 4–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Sequence analysis service',
    category: 'Molecular & Genetic Analysis',
    sortOrder: 10,
    shortDescription:
      'Bioinformatic analysis of DNA sequences including BLAST, alignment and phylogenetic tree construction.',
    methodology:
      'NCBI BLAST homology search, multiple sequence alignment (MUSCLE/CLUSTAL) and neighbour-joining phylogenetic analysis.',
    sampleRequirements: 'Sequence data in FASTA format; specify target gene and analysis scope.',
    deliverables: 'Annotated alignment file, BLAST report and phylogenetic tree image (Newick).',
    price: 555,
    priceUnit: 'per sequence',
    priceStatus: 'confirmed',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 2–3 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Antibiotic Resistance Gene Identification',
    category: 'Molecular & Genetic Analysis',
    sortOrder: 11,
    shortDescription:
      'Detection and identification of antibiotic resistance genes in bacterial isolates or environmental samples.',
    methodology:
      'PCR-based screening for common ARGs followed by Sanger sequencing and CARD/ResFinder database annotation.',
    sampleRequirements: 'Pure bacterial culture or extracted genomic DNA (min. 50 ng/µL).',
    deliverables: 'ARG identification report with resistance class, gene name and database match.',
    price: 3700,
    // NOTE: price unit (per sequence vs per gene) PENDING client clarification — marked indicative
    priceUnit: 'per gene (indicative)',
    priceStatus: 'indicative',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 4–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },

  // ─── Category 3: Microbial Characterization & Profiling ──────────────────
  {
    name: 'Probiotic Characterization service',
    category: 'Microbial Characterization & Profiling',
    sortOrder: 12,
    shortDescription:
      'Comprehensive characterisation of probiotic strains including safety, functional and technological properties.',
    methodology:
      'Standard probiotic profiling assays: acid/bile tolerance, antimicrobial activity, haemolysis, antibiotic susceptibility, enzyme activity and survival under simulated GIT conditions.',
    sampleRequirements:
      'Pure probiotic culture with strain name and storage history; specify assays required.',
    deliverables:
      'Probiotic characterisation report with tabulated assay results and interpretation.',
    price: 1850,
    priceUnit: 'per sample',
    priceStatus: 'confirmed',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 5–7 working days (estimate)',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Complete Microbial Profiling',
    category: 'Microbial Characterization & Profiling',
    sortOrder: 13,
    shortDescription:
      'End-to-end microbial profiling combining isolation, identification and characterisation into a single package.',
    methodology:
      'Isolation on selective/differential media, 16S rRNA/ITS identification and characterisation assays tailored to organism type.',
    sampleRequirements:
      'Sample type may be soil, water, food, clinical or environmental; specify source and goals.',
    deliverables:
      'Comprehensive profiling report covering identity, morphology, biochemistry and relevant functional attributes.',
    price: 1850,
    priceUnit: 'per sample (isolation) + ₹1,850 per species (sequencing)',
    priceStatus: 'indicative',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 7–10 working days (estimate)',
    turnaroundIsEstimate: true,
  },

  // ─── Category 4: Culture Media & Laboratory Supplies ─────────────────────
  {
    name: 'ReadyDiff Plates',
    category: 'Culture Media & Laboratory Supplies',
    sortOrder: 14,
    shortDescription:
      'Pre-poured, quality-checked differential agar plates ready for immediate use in microbial detection and enumeration.',
    methodology:
      'Plates prepared under sterile conditions with validated differential formulations for target organism groups.',
    sampleRequirements: 'Order specifying plate type, volume and delivery date required.',
    deliverables: 'Ready-to-use agar plates with QC certificate; shelf-life and storage details included.',
    price: null,
    priceUnit: '',
    priceStatus: 'quote_only',
    turnaroundDays: null,
    turnaroundLabel: 'Contact BIOVAULT for lead time',
    turnaroundIsEstimate: true,
  },
  {
    name: 'Fungal agar button supply',
    category: 'Culture Media & Laboratory Supplies',
    sortOrder: 15,
    shortDescription:
      'Sterile fungal agar buttons for laboratory culture preservation and working stock maintenance.',
    methodology:
      'Prepared from verified fungal cultures on suitable agar base; supplied in sealed sterile vials.',
    sampleRequirements: 'Specify fungal species, quantity and intended application.',
    deliverables: 'Sterile agar buttons with species label and viability guarantee.',
    price: 555,
    priceUnit: 'per species',
    priceStatus: 'confirmed',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 3–5 working days (estimate)',
    turnaroundIsEstimate: true,
  },

  // ─── Category 5: Culture Preservation Services ───────────────────────────
  {
    name: 'Glycerol Stocking Service',
    category: 'Culture Preservation Services',
    sortOrder: 16,
    shortDescription:
      'Long-term cryopreservation of microbial cultures in glycerol stocks stored at −80 °C for future recovery.',
    methodology:
      'Cultures grown to mid-log phase, mixed with sterile glycerol (20–25 % v/v) and stored in cryovials at −80 °C.',
    sampleRequirements:
      'Active pure culture; specify organism, growth medium and any special handling requirements.',
    deliverables:
      'Labelled cryovials (minimum 2 replicates), storage confirmation and revival protocol sheet.',
    price: 555,
    priceUnit: 'per stock',
    priceStatus: 'confirmed',
    turnaroundDays: null,
    turnaroundLabel: 'Approx. 2–3 working days (estimate)',
    turnaroundIsEstimate: true,
  },
];

/**
 * Idempotently seeds missing services without overwriting manually edited records.
 * On re-seed: existing records that already have shortDescription are preserved untouched;
 * legacy records missing shortDescription are backfilled once.
 */
export async function ensureSeededServices() {
  let inserted = 0;
  let updatedLegacy = 0;
  let skipped = 0;

  for (const item of INITIAL_SERVICES) {
    const slug = slugifyServiceName(item.name);
    const existing = await Service.findOne({ slug });

    if (existing) {
      if (!existing.shortDescription && item.shortDescription) {
        existing.shortDescription = item.shortDescription;
        existing.methodology = existing.methodology || item.methodology || '';
        existing.sampleRequirements = existing.sampleRequirements || item.sampleRequirements || '';
        existing.deliverables = existing.deliverables || item.deliverables || '';
        existing.description = existing.description || item.shortDescription;
        existing.price = existing.price ?? item.price ?? null;
        existing.priceUnit = existing.priceUnit || item.priceUnit || '';
        existing.priceStatus = item.priceStatus || existing.priceStatus || 'quote_only';
        existing.turnaroundDays = existing.turnaroundDays ?? item.turnaroundDays ?? null;
        existing.turnaroundLabel = existing.turnaroundLabel || item.turnaroundLabel || '';
        existing.turnaroundIsEstimate = item.turnaroundIsEstimate !== false;
        await existing.save();
        updatedLegacy += 1;
      } else {
        skipped += 1;
      }
      continue;
    }

    await Service.create({
      name: item.name,
      slug,
      category: item.category,
      sortOrder: item.sortOrder,
      shortDescription: item.shortDescription || '',
      fullDescription: '',
      methodology: item.methodology || '',
      workflow: '',
      sampleRequirements: item.sampleRequirements || '',
      deliverables: item.deliverables || '',
      // Legacy fields
      description: item.shortDescription || '',
      descriptionStatus: 'pending',
      // Pricing
      price: item.price ?? null,
      currency: 'INR',
      priceUnit: item.priceUnit || '',
      priceStatus: item.priceStatus || 'quote_only',
      // Turnaround
      turnaroundDays: item.turnaroundDays ?? null,
      turnaroundLabel: item.turnaroundLabel || '',
      turnaroundIsEstimate: item.turnaroundIsEstimate !== false,
      // Media
      images: [],
      image: '',
      imageAlt: `${item.name} — BIOVAULT service`,
      isActive: true,
    });
    inserted += 1;
  }

  console.log(
    `[seed] Inserted: ${inserted}, Backfilled: ${updatedLegacy}, Preserved: ${skipped}, Total defined: ${INITIAL_SERVICES.length}`,
  );
  return { inserted, updatedLegacy, skipped, totalDefined: INITIAL_SERVICES.length };
}
