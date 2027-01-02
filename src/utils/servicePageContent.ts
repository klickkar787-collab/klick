import type { ServiceItem } from '../types';

type ServicePageContent = {
  description: string;
  features: string[];
  benefits: string[];
  included: string[];
  excluded: string[];
  process: string[];
  faqs: string[];
};

const CATEGORY_COPY: Record<string, Omit<ServicePageContent, 'description'>> = {
  'ac services': {
    features: ['Initial review of AC type, make/model and reported concern', 'Scope checked for window or split units and the number of units', 'Access, drainage, electrical point and outdoor-unit conditions considered where relevant', 'Work scope and any replacement parts discussed before approval'],
    benefits: ['A clearly scoped request based on the actual AC and site conditions', 'Better coordination for one unit or multiple-unit requirements', 'A written record of the agreed work and any separately chargeable items'],
    included: ['Requirement review and service-scope confirmation', 'Inspection or cleaning/repair tasks expressly listed in the accepted quotation', 'Basic completion update for the agreed work'],
    excluded: ['Refrigerant, spare parts, brackets, piping or electrical materials unless listed', 'Civil changes, concealed-line repairs or access equipment unless quoted', 'Any additional repair discovered during inspection without customer approval'],
    process: ['Share AC type, quantity, make/model and the issue or requested service.', 'The team reviews access, site details and whether an inspection is required.', 'A written scope and quotation are shared for approval.', 'The agreed work is scheduled and completion is reviewed with the customer.'],
    faqs: ['Can I enquire for multiple AC units? Yes. Mention the number and type of each unit so the scope can be reviewed.', 'Is gas filling included in every AC service? No. Refrigerant work is considered separately after the unit condition and leak-related concerns are reviewed.', 'Can the technician confirm the final work on site? Any change to the agreed scope should be explained and approved before proceeding.'],
  },
  maintenance: {
    features: ['Requirement-specific review for the appliance, room, fixture or property area', 'Scope and access requirements checked before scheduling', 'Material and consumable needs identified where applicable', 'Additional work kept subject to a separate quotation and approval'],
    benefits: ['One clear enquiry for a defined repair, cleaning or upkeep task', 'Scope visibility before a visit is confirmed', 'A record of requested areas, equipment and customer priorities'],
    included: ['Review of the submitted requirement and site information', 'Only the repair, cleaning or maintenance tasks listed in the approved quotation', 'Completion update for the agreed scope'],
    excluded: ['Replacement parts, consumables or specialist equipment unless specified', 'Unlisted rooms, assets, fixtures or additional faults', 'Structural, electrical or specialist work outside the approved scope'],
    process: ['Describe the issue or cleaning requirement and identify the affected area or equipment.', 'Share photos or model details where useful and safe to do so.', 'The team confirms inspection needs, scope and quotation.', 'Work is scheduled after approval; any extra task is discussed separately.'],
    faqs: ['Can multiple maintenance tasks be combined? Yes. List each task and area so the team can review whether they can be coordinated.', 'Are materials included? Only materials specifically listed in the accepted quotation are included.', 'Is every repair completed in one visit? It depends on diagnosis, parts availability, access and the approved scope.'],
  },
  renovation: {
    features: ['Area-wise requirement and existing-condition review', 'Finish, material and design preferences recorded before quotation', 'Work sequence and site access considered during planning', 'Changes to drawings, materials or scope require written approval'],
    benefits: ['A more organised brief for residential or commercial improvement work', 'Clearer understanding of finishes and work boundaries', 'A documented basis for coordinating trades and milestones'],
    included: ['Requirement review and scope definition', 'The preparation, material and execution items stated in the accepted quotation', 'Agreed milestone or completion review'],
    excluded: ['Design fees, approvals, structural consultancy or permissions unless stated', 'Unlisted fixtures, furniture, appliances or decorative items', 'Hidden-condition rectification or scope changes not included in the approved work order'],
    process: ['Share approximate area, current condition, photos and intended outcome.', 'The team reviews site-visit needs, materials and trade coordination.', 'A written scope, finish schedule, exclusions and quotation are shared.', 'Work proceeds after approval, with variations documented before execution.'],
    faqs: ['Can I request only one room or area? Yes. Identify the exact area and the outcome you want.', 'Can I choose the finish and materials? Preferences can be discussed and final selections recorded in the approved scope.', 'Will hidden damage be covered automatically? No. Any newly identified work is assessed and quoted separately.'],
  },
  construction: {
    features: ['Project brief and site-condition review', 'Area, drawings, specifications and intended use considered', 'Material and work-stage assumptions recorded in the proposal', 'Execution subject to required approvals and qualified technical review'],
    benefits: ['A structured starting point for civil or construction enquiries', 'Better visibility of scope, assumptions and project dependencies', 'A written reference for discussing milestones and variations'],
    included: ['Requirement review and scope clarification', 'Only the construction activities, materials and deliverables listed in the accepted work order', 'Agreed progress or handover documentation'],
    excluded: ['Architectural/structural design, statutory approvals or testing unless stated', 'Unlisted utilities, fixtures, external works or third-party charges', 'Unknown ground or concealed conditions and changes outside the approved drawings'],
    process: ['Share site location, approximate dimensions, intended use and available drawings.', 'A site review and technical clarification are arranged where required.', 'Specifications, inclusions, exclusions, milestones and quotation are documented.', 'Execution begins only after written approval and required site/authority prerequisites.'],
    faqs: ['Do I need drawings before enquiry? Share any available drawings; the team can clarify what additional professional inputs may be required.', 'Can the scope change after site inspection? Yes, but changes should be documented and approved before the changed work starts.', 'Are permissions included? Only if the accepted proposal expressly lists the relevant permission responsibility.'],
  },
  prefabrication: {
    features: ['Intended use, occupancy and required dimensions reviewed', 'Layout, insulation, ventilation, openings and utility needs considered', 'Frame, panel, floor and finish specifications recorded in the proposal', 'Delivery route, unloading and installation access checked'],
    benefits: ['A brief matched to the cabin or modular structure application', 'Clearer comparison of configuration and finish options', 'Delivery and site-readiness needs considered early'],
    included: ['Design/specification review for the requested unit', 'Only the structure, fixtures and finishes listed in the accepted quotation', 'Delivery or installation only where expressly included'],
    excluded: ['Site foundation, utility connections, crane/unloading or permissions unless listed', 'Furniture, appliances and accessories not specified', 'Changes to dimensions or materials after approval without a variation'],
    process: ['Select the unit type and share dimensions, intended use and location.', 'The team reviews layout, site access, utilities and specification options.', 'A written drawing/specification and quotation are shared for approval.', 'Manufacturing and delivery planning follow the approved scope and site readiness.'],
    faqs: ['Can a cabin be customised? Configuration can be discussed and confirmed in an approved drawing/specification.', 'Is transport included? It depends on the location and what the quotation states.', 'What should be ready at site? Access, support/foundation and utility requirements are confirmed for the selected unit.'],
  },
  fabrication: {
    features: ['Application, measurements and design reference reviewed', 'Material grade, section sizes, finish and hardware clarified', 'Fabrication and installation scope separated in the quotation', 'Approved drawings or measurements used as the production reference'],
    benefits: ['A defined brief for a gate, grill, railing, shed or custom metalwork', 'Better visibility of material and finish choices', 'Fewer avoidable revisions through recorded measurements and approvals'],
    included: ['Design/measurement review for the requested fabrication', 'Materials, fabrication, coating and installation only as itemised', 'Final scope check against the approved drawing or description'],
    excluded: ['Civil supports, electrical automation or access systems unless listed', 'Unapproved design revisions and additional site modifications', 'Special coatings, transport or lifting arrangements not included in the quotation'],
    process: ['Share photos, approximate dimensions, location and intended application.', 'The team confirms measurement, material, finish and installation needs.', 'A drawing or written specification and quotation are submitted for approval.', 'Fabrication and installation are planned against the approved details.'],
    faqs: ['Can I share a reference design? Yes. A reference image helps communicate style but does not replace an approved drawing or specification.', 'Can the material be selected later? Material and finish should be finalised before the quotation and fabrication approval.', 'Does fabrication include installation? Only when installation is explicitly included in the quotation.'],
  },
  automation: {
    features: ['Gate, shutter or access-system type and dimensions reviewed', 'Power supply, operating frequency and site conditions considered', 'Safety accessories and manual operation requirements discussed', 'Compatibility and commissioning scope confirmed before approval'],
    benefits: ['A solution brief matched to the opening and usage pattern', 'Safety and access requirements considered during selection', 'Clearer understanding of equipment and installation scope'],
    included: ['Requirement and compatibility review', 'Equipment, accessories, installation and commissioning only as itemised', 'Basic handover guidance for the approved system'],
    excluded: ['Civil modification, new power cabling or network work unless listed', 'Unspecified remotes, access cards, batteries or backup equipment', 'Third-party integrations or repairs outside the agreed scope'],
    process: ['Share gate/shutter type, approximate size, usage and site photos.', 'The team reviews compatibility, power, safety and access requirements.', 'The proposed equipment and installation scope are quoted for approval.', 'Installation, testing and handover are completed for the agreed setup.'],
    faqs: ['Can an existing gate be automated? Suitability depends on gate condition, movement, dimensions and available space.', 'Is power backup included? Backup equipment is considered only when included in the quotation.', 'Will the system work with my access control? Compatibility should be checked against the exact equipment and integration requirements.'],
  },
  security: {
    features: ['Site layout, coverage areas and intended use reviewed', 'Camera, recorder, sensor or access-control requirements identified', 'Power, cabling, storage and network dependencies considered', 'Privacy, permissions and authorised access responsibilities discussed'],
    benefits: ['A site-specific equipment and coverage discussion', 'Clearer understanding of recording, access and alert requirements', 'A documented installation and handover scope'],
    included: ['Requirement review and proposed coverage/equipment discussion', 'Equipment, cabling, installation and configuration only as listed', 'Basic handover for the approved system'],
    excluded: ['Internet service, long-term monitoring or response service unless stated', 'Unlisted civil work, electrical points, storage upgrades or subscriptions', 'Guarantees that a system prevents every incident or records every event'],
    process: ['Share the site type, areas to cover and the intended security outcome.', 'The team reviews placement, power, connectivity and equipment options.', 'A proposed layout, equipment list and quotation are shared for approval.', 'Installation and configuration are completed within the approved scope.'],
    faqs: ['Can cameras cover every area? Coverage depends on layout, lighting, camera placement and lawful privacy boundaries.', 'Is remote viewing included? It depends on network readiness and the equipment/configuration quoted.', 'Does installation include monitoring? Ongoing monitoring is separate unless expressly included in an agreement.'],
  },
};

// Service-specific prompts are enquiry guidance, not promised inclusions or technical specifications.
// Explicit CMS feature content always takes precedence over these unpublished draft defaults.
const SERVICE_SCOPE_BY_ID: Record<string, string> = {
  "srv-ac-clean-split": "Split-unit filter, coil, panel and drainage cleaning, with unit condition and indoor/outdoor access confirmed before the service scope is set.",
  "srv-ac-repair-split": "Split-unit diagnosis for the reported cooling, airflow, noise, leakage or control concern, with any parts identified separately for approval.",
  "srv-ac-foam-jet": "Foam-jet cleaning suitability for one to five window or split units, including surface condition, drainage, water protection and access.",
  "srv-ac-gas": "Refrigerant type and unit condition review, including assessment of leakage indicators before any refill is considered.",
  "srv-ac-install-service": "Window AC installation or removal requirements, including opening dimensions, mounting support, electrical point and access.",
  "srv-ac-install-uninstall": "Split AC installation or removal scope, including indoor/outdoor placement, piping route, drainage, power and mounting.",
  "srv-ac-repair": "Window AC diagnosis for cooling, airflow, controls and drainage concerns, with any replacement parts separately approved.",
  "srv-ac-service": "Window AC routine cleaning scope for filters, coils, casing and drainage, with faults outside cleaning quoted separately.",
  "srv-carpenter": "Carpentry requirements for doors, windows, cabinets or furniture, including measurements, hardware, material and finish.",
  "srv-minor-repairs": "A listed set of small repair tasks by room or area, with measurements, materials and access requirements confirmed.",
  "srv-electrical": "Electrical point, fixture or circuit requirements, including load, wiring condition, access and suitable safety arrangements.",
  "srv-plumber": "Plumbing issue review for leaks, blockage, low flow or fixture work, including pipe type, shut-off access and repair scope.",
  "srv-geyser-repair": "Geyser type and symptom review covering heating, controls and visible plumbing connections, with parts assessed separately.",
  "srv-inverter-repair": "Inverter make, capacity and backup/charging symptoms reviewed, with battery or wiring concerns referred for qualified inspection.",
  "srv-chimney-repair": "Kitchen chimney diagnosis for suction, noise, controls or lighting, with motor, switch and duct work separately scoped.",
  "srv-microwave-repair": "Microwave type and reported heating, control or door concern recorded for qualified assessment and parts review.",
  "srv-refrigerator-repair": "Refrigerator diagnosis for cooling, airflow, frost or noise symptoms, with component work scoped after inspection.",
  "srv-washing-machine-repair": "Washer type and reported water intake, drainage, spin or vibration issue reviewed with model and access details.",
  "srv-ro-repair": "RO or purifier configuration and flow/leakage concern reviewed, including filter stages, pump and replacement consumables.",
  "srv-cctv-repair": "Existing camera, recorder, power and network issue reviewed against affected areas, storage needs and authorised access.",
  "srv-civil-work": "Defined civil repair or construction area reviewed for dimensions, substrate, materials, access and adjacent-work coordination.",
  "srv-false-ceiling": "False-ceiling area, height, layout, access panels, finish and coordination with lights, fans and building services.",
  "srv-house-paint": "Residential paintable areas and surface condition reviewed, including preparation, primer, finish, shade and coat schedule.",
  "srv-office-paint": "Office painting scope reviewed by zone, surface, operating hours, access restrictions and agreed finish schedule.",
  "srv-cleaning-services": "Cleaning scope defined by property type, area, room count, occupancy, access window and requested tasks.",
  "srv-pest-control": "Pest concern and affected areas reviewed with property conditions, treatment suitability, preparation and provider safety guidance.",
  "srv-sanitization": "Sanitization area and objective reviewed alongside surface materials, ventilation, method suitability and product guidance.",
  "srv-sofa-cleaning": "Upholstery item count and covering type reviewed with stains, colour stability, cleaning method and drying needs.",
  "srv-mattress-cleaning": "Mattress size and material reviewed with visible stains, odour concerns, method compatibility and drying arrangements.",
  "srv-bathroom-cleaning": "Bathroom areas and fixtures scoped across tiles, grout, glass, taps and sanitaryware with surface-compatible methods.",
  "srv-kitchen-cleaning": "Kitchen surfaces scoped across counters, backsplash, sink and cabinet exteriors, with appliance/chimney work clarified separately.",
  "srv-floor-cleaning-polishing": "Floor material and area reviewed to determine whether deep cleaning, stain treatment or polishing is suitable.",
  "srv-carpet-cleaning": "Carpet or rug fibre, backing, size and stains reviewed to select an appropriate cleaning method and drying plan.",
  "srv-window-glass-cleaning": "Glass, windows, frames and tracks scoped with height, reach, access equipment and site-safety needs reviewed first.",
  "srv-move-in-out-cleaning": "Vacant-property rooms and storage areas listed for handover cleaning, including wardrobes, cabinets, bathrooms and floors.",
  "srv-office-deep-cleaning": "Office zones scoped across workspaces, conference rooms, partitions, pantry and washrooms around operating hours.",
  "srv-balcony-cleaning": "Balcony floor, railing, glass and drain areas reviewed with water access, drainage and safe reach requirements.",
  "srv-chimney-cleaning": "Chimney filters, oil collector, canopy and accessible blower areas scoped by appliance make/model and grease condition.",
  "srv-post-construction-cleaning": "Renovated area and handover stage reviewed for dust, paint marks, adhesive residue and surface-specific cleaning.",
  "srv-home-tank-cleaning": "Domestic rooftop tank type, capacity, number, access and water-supply arrangements reviewed before scheduling.",
  "srv-underground-tank-cleaning": "Underground tank construction, capacity, access and confined-space/site-safety requirements assessed before accepting the scope.",
  "srv-commercial-tank-cleaning": "Commercial tank count, capacity, shutdown window, operating constraints and requested service records defined.",
  "srv-industrial-tank-cleaning": "Industrial tank use, contents history, access controls, permits, isolation and specialist safety requirements reviewed.",
  "srv-hotel-tank-cleaning": "Hotel tank capacity, number, operating schedule, water-supply continuity and handover records considered in the service plan.",
  "srv-home-deep-clean": "Home size, room count, occupancy and priority areas reviewed across kitchen, bathrooms, bedrooms, balconies and floors.",
  "srv-masonry": "Masonry area and outcome reviewed across walls, floors or other surfaces, including dimensions, substrate and finish.",
  "srv-welding": "Metal type, component dimensions, joint location, preparation, access and finish reviewed for workshop or on-site welding.",
  "srv-home-office-remodel": "Home or office zones, existing layout, desired changes, measurements, finishes, utilities and trade sequencing reviewed.",
  "srv-kitchen-bath-renovation": "Kitchen/bath layout and condition reviewed with plumbing, drainage, waterproofing, electrical, tile and fixture coordination.",
  "srv-waterproofing": "Affected area and moisture symptoms assessed with likely source, substrate condition and suitable waterproofing system.",
  "srv-turnkey-construction": "Plot, intended use, available drawings, approvals, specifications, project stages and scope responsibilities reviewed.",
  "srv-civil-rcc": "Available structural drawings, site conditions, dimensions, engineering review and execution responsibilities clarified.",
  "srv-brick-plaster-foundation": "Foundation, brickwork or plaster area reviewed with drawings, measurements, ground/site conditions and material specification.",
  "srv-boundary-flooring": "Boundary dimensions or flooring area reviewed with base condition, levels, drainage, material and finish details.",
  "srv-pop-work": "POP or false-ceiling area reviewed with ceiling height, design, service openings, access panels and lighting coordination.",
};

function categoryKey(category: string): string {
  const value = category.trim().toLowerCase();
  if (value === 'ac services') return 'ac services';
  return value;
}

export function getServicePageContent(service: ServiceItem): ServicePageContent {
  const defaults = CATEGORY_COPY[categoryKey(service.category)] ?? CATEGORY_COPY.maintenance;
  const name = service.name.trim();
  const description = service.description.trim() ||
    `${name} is scoped around the actual property, equipment and work requirement. Share the relevant measurements, condition and preferred outcome so KlickKar can review the request and prepare a suitable quotation.`;
  const existingFeatures = service.features.filter(Boolean);
  return {
    description,
    features: existingFeatures.length
      ? existingFeatures
      : SERVICE_SCOPE_BY_ID[service.id]
        ? [
            `Service-specific scope: ${SERVICE_SCOPE_BY_ID[service.id]}`,
            defaults.features[1],
            defaults.excluded[0],
          ]
        : defaults.features,
    benefits: service.benefits?.length ? service.benefits : defaults.benefits,
    included: service.included?.length ? service.included : defaults.included,
    excluded: service.excluded?.length ? service.excluded : defaults.excluded,
    process: service.process?.length ? service.process : defaults.process,
    faqs: service.faqs?.length ? service.faqs : defaults.faqs,
  };
}
