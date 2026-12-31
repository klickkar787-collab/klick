import React from 'react';
import { useApp } from '../../context/AppContext';
import { ASSETS } from '../../data/companyDetails';
import type { InfoPageKey, InfoPageEditorContent, InfoPageSubscriptionPlan } from '../../types';

const FAQS = [
  {
    question: 'How do I request a service or project quotation?',
    answer: 'Choose the relevant service, use Book Now, or send an enquiry through Contact Us. Share a clear description, site location, preferred timing and any useful measurements or photographs. The team will review the information and confirm whether more details or a site visit are required.',
  },
  {
    question: 'Does submitting an enquiry confirm my booking?',
    answer: 'No. An enquiry is a request for review, not a confirmed booking or work order. A booking becomes confirmed only after the scope, availability, schedule, price and applicable terms have been communicated and accepted in writing.',
  },
  {
    question: 'Which services can I enquire about?',
    answer: 'The catalogue may include prefabricated cabins and structures, fabrication, gate and access automation, security systems, AC services, cleaning and maintenance, renovation and construction. Only services currently marked as published on the website are available for public enquiry.',
  },
  {
    question: 'Do you provide services at every location?',
    answer: 'Service availability depends on the service category, site location, team capacity and project requirements. Share your complete location with the enquiry so the team can confirm whether the request can be supported.',
  },
  {
    question: 'How is the quotation prepared?',
    answer: 'A quotation is prepared after reviewing the information available about the scope, measurements, material or product specifications, site conditions, quantities, access, labour and logistics. The written quotation should identify the agreed inclusions, exclusions, taxes where applicable, validity and payment milestones.',
  },
  {
    question: 'Are website prices final?',
    answer: 'No. Any reference shown on the website is informational unless a written quotation expressly confirms it for your project. Final pricing can depend on the verified scope, site conditions, selected materials, quantities, transport, installation and applicable taxes.',
  },
  {
    question: 'Can I request a site visit before accepting a quotation?',
    answer: 'You can request one in your enquiry. Whether a visit is needed, available and chargeable will be confirmed before it is scheduled. Please do not assume that a visit is booked until you receive confirmation.',
  },
  {
    question: 'How can I check the status of an enquiry or booking?',
    answer: 'Use the account or enquiry details provided to you, or contact the team using the official contact details on this website. Keep your enquiry, quotation or invoice reference available so the request can be identified.',
  },
  {
    question: 'What payment methods should I use?',
    answer: 'Use only the payment methods and beneficiary details shown in an official KlickKar quotation, invoice or checkout. Check the amount and recipient before paying, and keep the receipt or transaction reference. Never share your card PIN, CVV, password or one-time passcode with anyone.',
  },
  {
    question: 'What if I need to change or cancel a confirmed job?',
    answer: 'Contact the team as early as possible and quote your booking or order reference. Any cancellation, rescheduling, refund, restocking or work-already-completed adjustment will be handled under the written terms accepted for that specific order.',
  },
  {
    question: 'Are warranties included with every service?',
    answer: 'Warranty coverage is not the same for every product or service. Any applicable manufacturer warranty, workmanship coverage, duration, exclusions and claim process must be stated in the relevant quotation, invoice, warranty document or service agreement.',
  },
  {
    question: 'How can a technician, supplier or service company become a partner?',
    answer: 'Send a partner enquiry with your business details, service area, experience, relevant registrations and references. Submission does not guarantee onboarding. Verification, service categories, responsibilities and commercial terms are discussed separately before any work is assigned.',
  },
  {
    question: 'Are Subscription Plans active and available at fixed prices?',
    answer: 'The Subscription Plans page explains service-plan formats that may be discussed for residential, commercial and industrial requirements. Availability, visit frequency, scope, response targets and price are confirmed only in a written proposal. No automatic subscription or charge is created by viewing the page or submitting an enquiry.',
  },
  {
    question: 'How is my personal information handled?',
    answer: 'Information is used to respond to enquiries, assess requirements, coordinate requested services, maintain records and meet applicable obligations. Read the Privacy Policy for more detail or contact the company using the official details shown on this website.',
  },
];

const BLOG_POSTS = [
  {
    category: 'Project Planning',
    readTime: '4 min read',
    title: 'Planning a gate automation project: what to check first',
    summary: 'A useful starting point for residential communities, commercial sites and individual property owners considering an automated gate.',
    paragraphs: [
      'Start with the way the entrance is used. The gate type, opening width, approximate weight, daily operating frequency and available space all affect which automation approach may be suitable. A sliding gate and a swing gate have different site and clearance requirements.',
      'Record the site location, photographs from both sides, approximate dimensions and the available power arrangement. Also note the condition of the track, hinges, posts and surrounding civil work. These observations help a technical team identify questions that need a site check.',
      'Ask the quotation to state the proposed equipment, safety accessories, electrical and civil work, installation scope, exclusions, warranty documents and handover process. Final compatibility and specifications should be confirmed by a qualified professional after reviewing the actual site.',
    ],
  },
  {
    category: 'Prefabrication',
    readTime: '4 min read',
    title: 'Choosing a porta cabin for an office or site facility',
    summary: 'Compare intended use, layout, insulation, ventilation and delivery access before finalising a cabin requirement.',
    paragraphs: [
      'Define the purpose before selecting a cabin. A guard cabin, portable office, site accommodation unit and portable toilet have different layout, plumbing, privacy and service needs. List the number of users, working hours, furniture, storage and equipment expected inside.',
      'Consider the climate, ventilation, natural light, insulation needs, electrical points, flooring, doors and windows. The specification should also account for the site foundation or support, vehicle access, unloading space and the route from the road to the installation point.',
      'A useful written proposal describes the dimensions, frame and panel specifications, finishes, included fixtures, transport, unloading, installation, utility connections and exclusions. Any drawings and approved changes should be attached to the order record.',
    ],
  },
  {
    category: 'Fabrication',
    readTime: '3 min read',
    title: 'What to include in a fabrication enquiry',
    summary: 'A clear brief can reduce avoidable revisions when requesting gates, grills, railings, sheds or metal structures.',
    paragraphs: [
      'Share the intended application and approximate dimensions. Photos of the installation area, a sketch or drawing, preferred design references and the site address are useful starting points. Mention whether the work is new fabrication, replacement or repair.',
      'Material grade, section sizes, sheet thickness, finish, coating, hardware, anchoring and installation conditions can materially affect the result. Do not rely on an image alone as a technical specification; ask for a drawing or written description to be approved before fabrication.',
      'The final quotation should make clear what is measured, supplied, fabricated, finished, transported and installed. It should also record the approved design revision, site readiness requirements, payment milestones and any work excluded from the quoted scope.',
    ],
  },
  {
    category: 'Home Maintenance',
    readTime: '3 min read',
    title: 'Making a practical home maintenance checklist',
    summary: 'Organise routine cleaning and repair requests so priorities, access and service scope are easier to coordinate.',
    paragraphs: [
      'Group tasks by area and urgency: plumbing, electrical, carpentry, AC, water tanks, kitchens, bathrooms and common areas. Note visible symptoms and when they were first noticed. For urgent electrical, gas, structural or water-related hazards, keep people away from the affected area and contact an appropriately qualified professional.',
      'Before a visit, list the rooms or assets to be serviced, access instructions, preferred time window and any building or society requirements. Mention pets, fragile items or areas that need special access arrangements.',
      'Ask the service provider to confirm the tasks included, materials or consumables, any extra work that requires approval, the visit schedule and the applicable service or warranty terms. A checklist is a planning aid, not a substitute for a technical inspection.',
    ],
  },
  {
    category: 'Property',
    readTime: '4 min read',
    title: 'Preparing a clear property enquiry',
    summary: 'Help the property team understand the type of property, location and documents you want to discuss.',
    paragraphs: [
      'Identify whether the requirement is residential, commercial, industrial, a farmhouse or agricultural land. Share the preferred locality, approximate area, intended use, budget range if you have one and whether you are enquiring to buy, sell, lease or seek information.',
      'For a specific listing, note the listing reference and ask which details are current. Availability, ownership, title, approvals, permitted use, boundaries, access and encumbrances should be independently checked through appropriate records and qualified professionals before a transaction.',
      'Do not send original identity, banking or title documents through an unverified channel. Share sensitive documents only when there is a clear need and a verified recipient and process.',
    ],
  },
  {
    category: 'Facility Care',
    readTime: '3 min read',
    title: 'When a maintenance plan may help a business facility',
    summary: 'A planned service schedule can make recurring requirements easier to scope and review.',
    paragraphs: [
      'Start with an asset list and a record of recurring issues. Offices, residential societies, shops, warehouses and industrial facilities have different operating hours, access restrictions and service priorities.',
      'A plan proposal can describe the assets or areas covered, service frequency, inspection checklist, response arrangements, consumables, exclusions, escalation contact and reporting format. The service level should reflect actual site needs and available capacity.',
      'Compare proposals by their written scope rather than by a plan name alone. Confirm the number of visits, additional-work approval process, taxes, payment schedule, renewal or cancellation terms and how changes in site requirements will be handled.',
    ],
  },
];

type PolicyPageKey = Exclude<InfoPageKey, 'faq' | 'blog' | 'subscription-plans'>;
type PolicySection = { heading: string; paragraphs: string[] };
type PolicyContent = { title: string; eyebrow: string; introduction: string; sections: PolicySection[] };

const POLICY_CONTENT: Record<PolicyPageKey, PolicyContent> = {
  terms: {
    title: 'Terms & Conditions',
    eyebrow: 'Website Terms',
    introduction: 'These terms explain the basic rules for using KlickKar.com and submitting service or property enquiries. A project-specific quotation, work order or signed agreement may contain additional terms and will govern the work it expressly covers.',
    sections: [
      { heading: '1. About the website', paragraphs: ['KlickKar.com is the customer-facing website of the legal entity identified in the company details displayed on this site. The website provides information about service categories, property enquiries and ways to contact the team.', 'Website access and the submission of an enquiry do not by themselves create a contract for services, supply, employment, agency, brokerage or a property transaction.'] },
      { heading: '2. Enquiries and account information', paragraphs: ['You agree to provide information that is accurate, current and sufficient for the purpose of your enquiry. Please update the team if your contact details, site address, requirements or authorised representative changes.', 'Keep account credentials confidential and notify the company if you suspect unauthorised account access. Do not use another person’s account or submit information that you are not authorised to share.'] },
      { heading: '3. Quotations and scope approval', paragraphs: ['A quotation is specific to the scope and assumptions written in it. Review the description, quantity, specifications, inclusions, exclusions, taxes, validity, schedule and payment milestones before accepting it.', 'Work should begin only after the required written approval and other stated prerequisites have been completed. Verbal discussions, indicative website information and unapproved drawings do not change an accepted written scope.'] },
      { heading: '4. Site access and customer responsibilities', paragraphs: ['The customer is responsible for providing accurate site information, lawful access and any permissions that are expressly allocated to the customer in the quotation or work order. Identify known access restrictions, building rules, concealed services and relevant site conditions before work begins.', 'Keep the work area reasonably accessible and follow safety instructions given by the responsible site team. Any additional work or variation should be described and approved in writing before it is undertaken.'] },
      { heading: '5. Materials, scheduling and changes', paragraphs: ['Material selection, product make, model, finish, delivery arrangements, installation and expected milestones are those confirmed in the accepted project documents. Timing may depend on site readiness, supplier availability, approvals, weather, transport and other matters outside the team’s reasonable control.', 'If a requested change affects price, specifications or timing, the change should be recorded in a revised quotation or written variation accepted by the relevant parties.'] },
      { heading: '6. Payments, cancellations and refunds', paragraphs: ['Use only payment instructions shown on an official quotation, invoice or checkout. Payment milestones, cancellation charges, refunds and adjustments for completed work, ordered materials or third-party costs are governed by the specific written terms accepted for that order.', 'A payment receipt should be retained as proof of the transaction. Contact the company promptly if a payment appears incorrect or cannot be matched to your order.'] },
      { heading: '7. Product and workmanship coverage', paragraphs: ['Any manufacturer warranty, service warranty or workmanship coverage applies only to the extent stated in the relevant written warranty or project document. Coverage, duration, exclusions, maintenance requirements and claim procedure may differ by product and service.', 'Do not assume a general website description changes the terms issued by a manufacturer or agreed for a particular project.'] },
      { heading: '8. Website content and acceptable use', paragraphs: ['Website text, graphics, branding and original materials are provided for information and may not be copied, republished or used commercially without permission, except where applicable law allows otherwise.', 'Do not attempt to disrupt the website, bypass access controls, upload malicious code, impersonate another person or misuse contact forms, accounts or enquiry information.'] },
      { heading: '9. Third-party products and links', paragraphs: ['A project may refer to products, manufacturers, payment providers, map services or other third parties. Their products and services may be subject to separate terms and warranties. External links are provided for convenience and do not mean that every third-party statement is endorsed by KlickKar.'] },
      { heading: '10. Events outside reasonable control', paragraphs: ['A party may be affected by events that it could not reasonably prevent, such as severe weather, public restrictions, transport disruption, supplier interruption or other force-majeure events. The affected party should communicate the impact and reasonable next steps as soon as practicable.'] },
      { heading: '11. Governing law and contact', paragraphs: ['These website terms are intended to be read under the laws of India, subject to mandatory applicable law and any valid dispute-resolution or jurisdiction clause in the accepted project agreement.', 'For questions about these terms, contact ' + 'the company using the official email or phone number displayed in the Contact section of this website.'] },
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    eyebrow: 'Your Information',
    introduction: 'This policy describes the categories of information that may be handled when you browse KlickKar.com, send an enquiry, create an account or coordinate a requested service. The information actually collected depends on the features you use.',
    sections: [
      { heading: '1. Information you provide', paragraphs: ['Depending on your request, information may include your name, phone number, email address, company name, site or property location, service description, preferred schedule, photographs, drawings, billing details and messages you choose to send.', 'If you create an account or place an order, additional account, quotation, booking, invoice and transaction-reference information may be processed to provide that feature. Do not send passwords, card PINs, CVVs or one-time passcodes in an enquiry.'] },
      { heading: '2. Information collected through use', paragraphs: ['The website and its hosting or security systems may process technical information such as browser type, device information, approximate network information, access logs, error reports and security events. This information can help operate, protect and troubleshoot the website.'] },
      { heading: '3. How information is used', paragraphs: ['Information may be used to respond to enquiries; understand project requirements; prepare quotations; coordinate site visits, service delivery and customer support; manage accounts; issue business records; process or reconcile payments through the selected payment channel; prevent misuse; improve the website; and meet applicable legal or regulatory obligations.', 'Messages or contact details may be used for updates directly related to an enquiry or order. Any other use should have an appropriate legal basis or permission where required.'] },
      { heading: '4. Sharing and service providers', paragraphs: ['Information may be shared with personnel, assigned service partners, suppliers, logistics providers, payment processors, hosting or security providers and professional advisers when reasonably needed for the stated purpose, under appropriate access and confidentiality controls.', 'Information may also be disclosed where required by law, a valid legal process or to protect the rights, safety and security of users, the company or the public. The company does not offer personal information for sale as a data-broker product.'] },
      { heading: '5. Storage, security and retention', paragraphs: ['Reasonable administrative, technical and organisational safeguards should be used to protect information against unauthorised access, alteration, loss or disclosure. No internet transmission or storage system can be represented as completely secure.', 'Information is retained for as long as needed for the enquiry, account, service, business record, dispute or legal purpose for which it was collected, and then handled or deleted in accordance with applicable requirements and operational processes.'] },
      { heading: '6. Your choices and requests', paragraphs: ['You may contact the company to request access, correction or deletion of personal information, or to raise a privacy concern. Some records may need to be retained where required for contracts, tax, accounting, security, dispute handling or other lawful purposes.', 'To help the team locate the relevant information, include the email or phone number used for the enquiry and any available reference. The company may need to verify your identity or authority before acting on a request.'] },
      { heading: '7. Cookies and similar technologies', paragraphs: ['The website or its service providers may use essential browser storage, session technologies or similar tools to support site functionality, security and user preferences. If optional analytics or marketing technologies are introduced, the relevant notice and consent controls should be provided where required.'] },
      { heading: '8. External websites and children', paragraphs: ['External websites follow their own privacy notices and practices. Review those notices before sharing information with them.', 'The website is not designed to invite children to enter service or commercial contracts. A parent or legal guardian should make enquiries and handle any transaction where the person concerned is not legally able to do so.'] },
      { heading: '9. Policy updates and contact', paragraphs: ['This policy may be updated as website features, business processes or applicable requirements change. The version displayed on this page is the version intended to apply from the time it is published.', 'For a privacy question or request, contact ' + 'the company using the official email or phone number displayed in the Contact section of this website.'] },
    ],
  },
  'partner-agreement': {
    title: 'Partner Agreement',
    eyebrow: 'Partner Standards & Working Framework',
    introduction: 'This page explains the working principles for service professionals, suppliers and business partners who wish to work with KlickKar. It is an overview only and is not a substitute for a signed partner contract, work order or commercial schedule.',
    sections: [
      { heading: '1. Application and verification', paragraphs: ['Prospective partners may be asked for identity and business details, service categories, operating locations, relevant registrations, experience, references and capability information. Additional documents may be requested where appropriate for the proposed work.', 'Submitting an application does not guarantee approval, account activation, work allocation, a minimum volume of leads or any particular commercial outcome.'] },
      { heading: '2. Scope and work allocation', paragraphs: ['A partner should accept only work that matches its verified skills, capacity, service area and any applicable licence or registration. Each assignment should be supported by a written work order or other approved record identifying the customer request, scope, location, deliverables and expected milestones.', 'Do not begin extra work, substitute specified materials or change the approved scope without documented approval from the authorised contact.'] },
      { heading: '3. Quality and professional conduct', paragraphs: ['Partners are expected to communicate respectfully, attend only confirmed appointments, provide accurate updates, protect customer property and maintain appropriate workmanship and service records.', 'Partners must comply with applicable laws, safety requirements, building rules, product instructions and professional standards relevant to the work. Unsafe or unlawful instructions should be escalated rather than followed.'] },
      { heading: '4. Pricing, invoices and payment', paragraphs: ['Partner rates, customer pricing, taxes, commission if any, payment milestones, deductions, invoice requirements and settlement timelines must be stated in a separate written commercial schedule or assignment document agreed by the relevant parties.', 'This overview does not promise a rate, commission, minimum earnings, customer allocation or payment date. Partners should not collect money from a customer unless the assignment documents expressly authorise the collection method and require a corresponding receipt.'] },
      { heading: '5. Customer information and confidentiality', paragraphs: ['Customer contact details, site photographs, access instructions, drawings, quotations and business information must be used only for the assigned purpose and shared only with authorised persons who need the information to perform that work.', 'Partners must not copy, sell, publish, reuse or independently market to customers using information obtained through an assignment unless the relevant customer and company have given the required permission. Protect devices, documents and account credentials and report suspected loss or disclosure promptly.'] },
      { heading: '6. Tools, staff and subcontracting', paragraphs: ['Unless a written assignment states otherwise, partners remain responsible for their own tools, equipment, staff, supervision, travel and operating arrangements. A partner must not delegate or subcontract assigned work without prior written approval where approval is required by the assignment.', 'Any approved personnel must be suitably qualified, briefed and supervised for the tasks they perform.'] },
      { heading: '7. Safety, property and incident reporting', paragraphs: ['Partners must assess task-specific risks, use suitable protective equipment, secure the work area and stop work where conditions are unsafe. Damage, injury, near misses, customer complaints or suspected legal violations should be reported promptly through the agreed contact channel.', 'Partners should leave the work area in the condition agreed for the assignment and return keys, access cards, drawings or other customer property when no longer required.'] },
      { heading: '8. Independence and authority', paragraphs: ['Unless a separate written contract expressly says otherwise, a partner is an independent service provider and is not authorised to bind the company, make promises on its behalf, vary a customer quotation, collect unauthorised payments or represent itself as an employee, director or legal agent of the company.'] },
      { heading: '9. Records, complaints and resolution', paragraphs: ['Keep assignment records, approvals, delivery evidence, invoices and relevant warranty or handover documents in the manner agreed for the work. Cooperate in good-faith review of service concerns and provide reasonable information needed to resolve a complaint.'] },
      { heading: '10. Suspension, closure and governing documents', paragraphs: ['Access to assignments or partner facilities may be paused or withdrawn where verification expires, quality or safety concerns arise, information is misused, or contractual requirements are not met. Any notice period, termination right, outstanding payment, liability, dispute process and governing law will be set out in the signed agreement or assignment terms.', 'The signed partner agreement and accepted work order take precedence over this summary where they cover the same subject. Contact the company through the official details displayed on this website to begin a partner discussion.'] },
    ],
  },
  disclaimers: {
    title: 'Disclaimers',
    eyebrow: 'Important Website Information',
    introduction: 'Please read these notes when using KlickKar.com. They explain the limits of general website information and the need to confirm important decisions through current written project documents.',
    sections: [
      { heading: '1. General information only', paragraphs: ['Website descriptions, articles, photographs, illustrations and examples are provided for general information. They are not a site inspection, engineering design, structural certification, legal opinion, tax advice, valuation or other professional advice for a particular situation.'] },
      { heading: '2. Scope, suitability and site conditions', paragraphs: ['Service suitability, dimensions, load requirements, material selection, equipment compatibility, installation method and timelines depend on the actual site and confirmed project scope. A preliminary discussion or photograph cannot replace measurements, technical review or inspection where these are needed.'] },
      { heading: '3. Images, examples and availability', paragraphs: ['Some images or descriptions may be illustrative, representative or from earlier work. Actual appearance, finish, specification and availability may differ. Product makes, models, colours, materials and delivery dates are confirmed only in the accepted quotation or order documents.'] },
      { heading: '4. Prices, estimates and market references', paragraphs: ['Any indicative range, example or market reference is not a final offer and may not include all labour, material, transport, access, installation or tax costs. A project-specific written quotation is required to establish the applicable price and scope.'] },
      { heading: '5. Property information', paragraphs: ['Property details, photographs, location, availability and descriptions may be supplied or updated by third parties and can change. A website listing is not a representation or guarantee of ownership, title, encumbrance status, approvals, permitted use, physical boundaries, market value or continued availability. Interested parties should independently verify records and obtain advice from qualified legal, financial and property professionals before making a decision or payment.'] },
      { heading: '6. Third-party products and services', paragraphs: ['Manufacturer specifications, product warranties, payment services, external links and third-party services are subject to the relevant provider’s current terms. KlickKar does not replace the manufacturer’s instructions or warranty documents.'] },
      { heading: '7. Website availability and security', paragraphs: ['The company aims to keep the website useful and accessible but does not guarantee uninterrupted, error-free availability or that every external link will remain active. Users should keep their devices and credentials secure and avoid sending confidential information through channels that have not been verified.'] },
      { heading: '8. No automatic commitment', paragraphs: ['Submitting an enquiry, requesting a quotation, viewing a plan or contacting a partner does not itself create a confirmed booking, subscription, partnership, brokerage arrangement or project contract. The relevant parties must accept the applicable written terms before a commitment is formed.'] },
      { heading: '9. Questions', paragraphs: ['For clarification about a listing, quotation, service description or website statement, contact ' + 'the company using the official email or phone number displayed in the Contact section of this website.'] },
    ],
  },
};

const PLANS: InfoPageSubscriptionPlan[] = [
  {
    id: 'home-care',
    name: 'Home Care',
    audience: 'Residential homes and apartments',
    description: 'A proposed format for organising recurring household maintenance and cleaning requirements.',
    examples: ['AC and appliance service coordination', 'Plumbing, electrical and carpentry requests', 'Kitchen, bathroom and periodic deep-cleaning needs'],
    active: true,
  },
  {
    id: 'property-care',
    name: 'Property Care',
    audience: 'Societies, offices and commercial premises',
    description: 'A proposed format for planned upkeep across shared areas, workspaces and building facilities.',
    examples: ['Recurring inspection and maintenance requests', 'Cleaning and common-area service coordination', 'Repair follow-up and service history'],
    active: true,
  },
  {
    id: 'facility-support',
    name: 'Facility Support',
    audience: 'Industrial sites and multi-location operations',
    description: 'A proposed format for discussing maintenance support against an agreed asset list and site schedule.',
    examples: ['Civil, fabrication and facility maintenance enquiries', 'Site-specific preventive service schedules', 'Named scope, reporting and escalation arrangements'],
    active: true,
  },
];


const INFO_PAGE_VISUALS: Record<InfoPageKey, { src: string; alt: string }> = {
  faq: { src: ASSETS.mascotTools, alt: 'KlickKar service assistant mascot' },
  blog: { src: 'https://images.unsplash.com/photo-1504917599217-d4dc5ebe6122?q=80&w=1000&auto=format&fit=crop', alt: 'Metal fabrication and project planning' },
  terms: { src: ASSETS.stampSeal, alt: 'KlickKar company seal' },
  privacy: { src: ASSETS.stampSeal, alt: 'KlickKar company seal' },
  'partner-agreement': { src: ASSETS.stampSeal, alt: 'KlickKar company seal' },
  disclaimers: { src: ASSETS.stampSeal, alt: 'KlickKar company seal' },
  'subscription-plans': { src: 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?q=80&w=1000&auto=format&fit=crop', alt: 'Property and facility maintenance planning' },
};

export const INFO_PAGE_EDITOR_DEFAULTS: Record<InfoPageKey, InfoPageEditorContent> = {
  faq: {
    eyebrow: 'Help Centre', title: 'Frequently Asked Questions',
    introduction: 'Find answers about service enquiries, quotations, bookings, property requests, partner onboarding and service-plan proposals. If your question is project-specific, contact the team with your reference details.',
    heroImageUrl: INFO_PAGE_VISUALS.faq.src,
    contentText: FAQS.map((item, index) => '## ' + String(index + 1).padStart(2, '0') + '. ' + item.question + '\n' + item.answer).join('\n\n'),
    faqItems: FAQS.map((item) => ({ ...item })),
  },
  blog: {
    eyebrow: 'KlickKar Insights', title: 'Ideas, Checklists & Project Guides',
    introduction: 'Practical reading for people planning property improvements, fabrication, automation and everyday maintenance. Each article is general information; site-specific decisions should be checked with a qualified professional.',
    heroImageUrl: INFO_PAGE_VISUALS.blog.src,
    contentText: BLOG_POSTS.map((post) => '## ' + post.title + '\nCategory: ' + post.category + ' | ' + post.readTime + '\n' + post.summary + '\n\n' + post.paragraphs.join('\n\n')).join('\n\n---\n\n'),
    blogPosts: BLOG_POSTS.map((post) => ({ category: post.category, readTime: post.readTime, title: post.title, summary: post.summary, imageUrl: INFO_PAGE_VISUALS.blog.src, content: post.paragraphs.join('\n\n') })),
  },
  'subscription-plans': {
    eyebrow: 'Service Programmes', title: 'Subscription Plans',
    introduction: 'Explore service-plan formats that can be tailored to a home, managed property or business facility. These are planning categories, not fixed-price or automatically active subscriptions.',
    heroImageUrl: INFO_PAGE_VISUALS['subscription-plans'].src,
    contentText: '## What a written plan proposal should confirm\n- Covered property, equipment or assets and the exact service scope.\n- Visit frequency, service windows and the process for requesting support.\n- Included materials, consumables, exclusions and extra-work approvals.\n- Price, applicable taxes, payment schedule, duration, renewal and cancellation terms.',
    subscriptionPlans: PLANS.map((plan) => ({ ...plan, examples: [...plan.examples] })),
  },
  terms: { eyebrow: POLICY_CONTENT.terms.eyebrow, title: POLICY_CONTENT.terms.title, introduction: POLICY_CONTENT.terms.introduction, heroImageUrl: INFO_PAGE_VISUALS.terms.src, contentText: POLICY_CONTENT.terms.sections.map((s) => '## ' + s.heading + '\n' + s.paragraphs.join('\n\n')).join('\n\n') },
  privacy: { eyebrow: POLICY_CONTENT.privacy.eyebrow, title: POLICY_CONTENT.privacy.title, introduction: POLICY_CONTENT.privacy.introduction, heroImageUrl: INFO_PAGE_VISUALS.privacy.src, contentText: POLICY_CONTENT.privacy.sections.map((s) => '## ' + s.heading + '\n' + s.paragraphs.join('\n\n')).join('\n\n') },
  'partner-agreement': { eyebrow: POLICY_CONTENT['partner-agreement'].eyebrow, title: POLICY_CONTENT['partner-agreement'].title, introduction: POLICY_CONTENT['partner-agreement'].introduction, heroImageUrl: INFO_PAGE_VISUALS['partner-agreement'].src, contentText: POLICY_CONTENT['partner-agreement'].sections.map((s) => '## ' + s.heading + '\n' + s.paragraphs.join('\n\n')).join('\n\n') },
  disclaimers: { eyebrow: POLICY_CONTENT.disclaimers.eyebrow, title: POLICY_CONTENT.disclaimers.title, introduction: POLICY_CONTENT.disclaimers.introduction, heroImageUrl: INFO_PAGE_VISUALS.disclaimers.src, contentText: POLICY_CONTENT.disclaimers.sections.map((s) => '## ' + s.heading + '\n' + s.paragraphs.join('\n\n')).join('\n\n') },
};

const BLOG_CATEGORY_VISUALS: Record<string, string> = {
  'Project Planning': 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?q=80&w=900&auto=format&fit=crop',
  Prefabrication: 'https://images.unsplash.com/photo-1587293852726-70cdb56c2866?q=80&w=900&auto=format&fit=crop',
  Fabrication: 'https://images.unsplash.com/photo-1504917599217-d4dc5ebe6122?q=80&w=900&auto=format&fit=crop',
  'Home Maintenance': 'https://images.unsplash.com/photo-1581578731548-c64695cc6952?q=80&w=900&auto=format&fit=crop',
  Property: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?q=80&w=900&auto=format&fit=crop',
  'Facility Care': 'https://images.unsplash.com/photo-1621905251189-08b45d6a269e?q=80&w=900&auto=format&fit=crop',
};

function PageShell({
  eyebrow,
  title,
  introduction,
  children,
  visual,
}: {
  eyebrow: string;
  title: string;
  introduction: string;
  children: React.ReactNode;
  visual?: { src: string; alt: string };
}) {
  const { setActiveNav } = useApp();

  return (
    <div className="min-h-[55vh] bg-slate-50">
      <section className="bg-slate-950 px-4 py-14 text-white sm:px-6 lg:px-8 lg:py-16">
        <div className={`mx-auto grid max-w-5xl items-center gap-8 ${visual ? 'lg:grid-cols-[minmax(0,1fr)_16rem]' : ''}`}>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-sky-300">{eyebrow}</p>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{title}</h1>
            <p className="mt-4 max-w-3xl text-sm leading-7 text-slate-300 sm:text-base">{introduction}</p>
          </div>
          {visual && <img src={visual.src} alt={visual.alt} loading="lazy" className="h-44 w-full rounded-2xl border border-white/10 bg-white/5 object-contain p-2 sm:h-56 lg:h-52" />}
        </div>
      </section>
      <section className="px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
        <div className="mx-auto max-w-5xl">{children}</div>
        <div className="mx-auto mt-10 max-w-5xl rounded-2xl border border-blue-100 bg-white p-6 shadow-sm sm:flex sm:items-center sm:justify-between sm:gap-6">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Need help with a requirement?</h2>
            <p className="mt-1 text-sm leading-6 text-slate-600">Share the details with the KlickKar team so the next steps and availability can be reviewed.</p>
          </div>
          <button
            type="button"
            onClick={() => { setActiveNav('contact'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}
            className="mt-4 inline-flex min-h-11 items-center justify-center rounded-xl bg-blue-700 px-5 py-3 text-sm font-bold text-white transition hover:bg-blue-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 sm:mt-0"
          >
            Contact KlickKar
          </button>
        </div>
      </section>
    </div>
  );
}

const getSafeInfoPageImageUrl = (value: string): string => {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.toString() : '';
  } catch { return ''; }
};

export const InfoPage: React.FC<{ page: InfoPageKey }> = ({ page }) => {
  const { siteContent } = useApp();
  const override = siteContent.infoPages?.[page];
  if (page === 'faq' && override?.faqItems) {
    return (
      <PageShell eyebrow={override.eyebrow} title={override.title} introduction={override.introduction} visual={getSafeInfoPageImageUrl(override.heroImageUrl) ? { src: getSafeInfoPageImageUrl(override.heroImageUrl), alt: override.title } : INFO_PAGE_VISUALS.faq}>
        <div className="space-y-3">
          {override.faqItems.filter((item) => item.question.trim() && item.answer.trim()).map((item, index) => (
            <details key={index} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm open:border-blue-200">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-left text-sm font-bold text-slate-900 marker:hidden">
                <span><span className="mr-2 text-blue-700">{String(index + 1).padStart(2, '0')}.</span>{item.question}</span>
                <span aria-hidden="true" className="text-xl leading-none text-blue-700 transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-4 border-t border-slate-100 pt-4 text-sm leading-7 text-slate-600">{item.answer}</p>
            </details>
          ))}
        </div>
      </PageShell>
    );
  }
  if (page === 'blog' && override?.blogPosts) {
    return (
      <PageShell eyebrow={override.eyebrow} title={override.title} introduction={override.introduction} visual={getSafeInfoPageImageUrl(override.heroImageUrl) ? { src: getSafeInfoPageImageUrl(override.heroImageUrl), alt: override.title } : INFO_PAGE_VISUALS.blog}>
        <div className="grid gap-5 md:grid-cols-2">
          {override.blogPosts.filter((post) => post.title.trim() && post.summary.trim()).map((post, index) => {
            let imageUrl = '';
            try { const parsed = new URL(post.imageUrl); if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) imageUrl = parsed.toString(); } catch { imageUrl = ''; }
            return (
              <article key={index} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                {imageUrl ? <img src={imageUrl} alt={post.title} loading="lazy" decoding="async" className="h-44 w-full object-cover" /> : <div role="img" aria-label="Article image unavailable" className="flex h-44 items-center justify-center bg-slate-100 text-xs text-slate-500">Article image unavailable</div>}
                <div className="p-6">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-blue-700"><span>{post.category}</span><span aria-hidden="true">•</span><span className="text-slate-500">{post.readTime}</span></div>
                  <h2 className="mt-3 text-xl font-black leading-snug text-slate-900">{post.title}</h2>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{post.summary}</p>
                  <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">{post.content.split(/\n\s*\n/).map((paragraph, paragraphIndex) => paragraph.trim() && <p key={paragraphIndex} className="text-sm leading-7 text-slate-600">{paragraph.trim()}</p>)}</div>
                  <p className="mt-4 text-xs font-semibold text-slate-400">KlickKar Guide {String(index + 1).padStart(2, '0')}</p>
                </div>
              </article>
            );
          })}
        </div>
      </PageShell>
    );
  }
  if (override) {
    let imageUrl = '';
    try {
      const parsed = new URL(override.heroImageUrl);
      if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) imageUrl = parsed.toString();
    } catch { imageUrl = ''; }
    const blocks = override.contentText.split(/\n\s*\n/).map((block) => block.trim()).filter(Boolean);
    return (
      <PageShell eyebrow={override.eyebrow} title={override.title} introduction={override.introduction}
        visual={imageUrl ? { src: imageUrl, alt: override.title } : undefined}>
        <div className="space-y-4">
          {blocks.map((block, index) => {
            const lines = block.split('\n');
            const heading = lines[0].startsWith('## ') ? lines.shift()?.replace(/^##\s*/, '') : '';
            const body = lines.join('\n').trim();
            return (
              <section key={index} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                {heading && <h2 className="mb-3 text-base font-bold text-slate-900">{heading}</h2>}
                {body.split('\n').filter(Boolean).map((paragraph, paragraphIndex) => (
                  <p key={paragraphIndex} className="mb-2 whitespace-pre-wrap text-sm leading-7 text-slate-600">{paragraph.replace(/^- /, '• ')}</p>
                ))}
              </section>
            );
          })}
        </div>
      </PageShell>
    );
  }
  if (page === 'faq') {
    return (
      <PageShell
        eyebrow="Help Centre"
        title="Frequently Asked Questions"
        introduction="Find answers about service enquiries, quotations, bookings, property requests, partner onboarding and service-plan proposals. If your question is project-specific, contact the team with your reference details."
        visual={INFO_PAGE_VISUALS.faq}
      >
        <div className="space-y-3">
          {FAQS.map((item, index) => (
            <details key={item.question} className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-sm open:border-blue-200">
              <summary className="flex cursor-pointer list-none items-start justify-between gap-4 text-left text-sm font-bold text-slate-900 marker:hidden">
                <span><span className="mr-2 text-blue-700">{String(index + 1).padStart(2, '0')}.</span>{item.question}</span>
                <span aria-hidden="true" className="text-xl leading-none text-blue-700 transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="mt-4 border-t border-slate-100 pt-4 text-sm leading-7 text-slate-600">{item.answer}</p>
            </details>
          ))}
        </div>
      </PageShell>
    );
  }

  if (page === 'blog') {
    return (
      <PageShell
        eyebrow="KlickKar Insights"
        title="Ideas, Checklists & Project Guides"
        introduction="Practical reading for people planning property improvements, fabrication, automation and everyday maintenance. Each article is general information; site-specific decisions should be checked with a qualified professional."
        visual={INFO_PAGE_VISUALS.blog}
      >
        <div className="grid gap-5 md:grid-cols-2">
          {BLOG_POSTS.map((post, index) => (
            <article key={post.title} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <img src={BLOG_CATEGORY_VISUALS[post.category] || INFO_PAGE_VISUALS.blog.src} alt={`${post.category} project guide`} loading="lazy" className="h-44 w-full object-cover" />
              <div className="p-6">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-blue-700">
                <span>{post.category}</span><span aria-hidden="true">•</span><span className="text-slate-500">{post.readTime}</span>
              </div>
              <h2 className="mt-3 text-xl font-black leading-snug text-slate-900">{post.title}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">{post.summary}</p>
              <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
                {post.paragraphs.map((paragraph) => <p key={paragraph} className="text-sm leading-7 text-slate-600">{paragraph}</p>)}
              </div>
              <p className="mt-4 text-xs font-semibold text-slate-400">KlickKar Guide {String(index + 1).padStart(2, '0')}</p>
              </div>
            </article>
          ))}
        </div>
      </PageShell>
    );
  }

  if (page === 'subscription-plans') {
    const planPage = override ?? INFO_PAGE_EDITOR_DEFAULTS['subscription-plans'];
    const plans = (planPage.subscriptionPlans ?? PLANS).filter((plan) => plan.active !== false);
    const proposalBlocks = planPage.contentText.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
    const heroImageUrl = getSafeInfoPageImageUrl(planPage.heroImageUrl);
    return (
      <PageShell
        eyebrow={planPage.eyebrow}
        title={planPage.title}
        introduction={planPage.introduction}
        visual={heroImageUrl ? { src: heroImageUrl, alt: planPage.title } : INFO_PAGE_VISUALS['subscription-plans']}
      >
        <div className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-7 text-amber-950">
          <strong>Important:</strong> Plan availability, covered assets, visit frequency, response arrangements, exclusions, price, taxes, renewal and cancellation terms must be confirmed in a written proposal. Viewing this page or submitting an enquiry does not start a subscription or create a charge.
        </div>
        {plans.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
            Subscription plan details are being updated. Contact the KlickKar team for current availability.
          </div>
        ) : (
          <div className="grid gap-5 lg:grid-cols-3">
            {plans.map((plan) => (
              <article key={plan.id} className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <p className="text-xs font-bold uppercase tracking-wide text-blue-700">{plan.audience}</p>
                <h2 className="mt-2 text-2xl font-black text-slate-900">{plan.name}</h2>
                <p className="mt-3 min-h-20 text-sm leading-6 text-slate-600">{plan.description}</p>
                <h3 className="mt-5 text-xs font-bold uppercase tracking-wide text-slate-500">Possible service areas</h3>
                <ul className="mt-3 flex-1 space-y-3">
                  {plan.examples.map((example) => (
                    <li key={example} className="flex gap-2 text-sm leading-6 text-slate-700">
                      <span aria-hidden="true" className="mt-0.5 text-emerald-600">✓</span><span>{example}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-5 border-t border-slate-100 pt-4 text-xs leading-5 text-slate-500">Illustrative scope only. Final services and schedule depend on site review and written acceptance.</p>
              </article>
            ))}
          </div>
        )}
        {proposalBlocks.length > 0 && (
          <div className="mt-6 space-y-4">
            {proposalBlocks.map((part, index) => {
              const lines = part.split('\n');
              const heading = lines[0].startsWith('## ') ? lines.shift()?.replace(/^##\s*/, '') : '';
              return (
                <section key={index} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  {heading && <h2 className="mb-3 text-base font-bold text-slate-900">{heading}</h2>}
                  {lines.filter(Boolean).map((line, lineIndex) => (
                    <p key={lineIndex} className="mb-2 whitespace-pre-wrap text-sm leading-7 text-slate-600">{line.replace(/^- /, '• ')}</p>
                  ))}
                </section>
              );
            })}
          </div>
        )}
      </PageShell>
    );
  }

  const policy = POLICY_CONTENT[page];
  return (
    <PageShell eyebrow={policy.eyebrow} title={policy.title} introduction={policy.introduction} visual={INFO_PAGE_VISUALS[page]}>
      <div className="mb-6 rounded-2xl border border-blue-100 bg-blue-50 p-5 text-sm leading-7 text-blue-950">
        This page provides general website information. The accepted quotation, work order, warranty document or signed agreement for a particular project controls where it contains project-specific terms. For legal interpretation, obtain independent professional advice.
      </div>
      <div className="space-y-5">
        {policy.sections.map((section, index) => (
          <section key={section.heading} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <h2 className="text-base font-bold text-slate-900">{section.heading}</h2>
            <div className="mt-3 space-y-3">
              {section.paragraphs.map((paragraph) => <p key={paragraph} className="text-sm leading-7 text-slate-600">{paragraph}</p>)}
            </div>
          </section>
        ))}
      </div>
    </PageShell>
  );
};
