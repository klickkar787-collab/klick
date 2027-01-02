import assert from 'node:assert/strict';
import test from 'node:test';
import { getProviderQuotationTerms } from '../src/utils/providerQuotationTerms.ts';
import { isValidProviderQuotationAmount, MAX_PROVIDER_QUOTATION_AMOUNT } from '../src/utils/quotationLimits.ts';
import { normalizeCapturedLead } from '../src/server/leadCapture.ts';
import { getPublicBookableServices, resolveBookableServiceId } from '../src/utils/publicServices.ts';

test('lead capture rejects a phone number without verified customer details', () => {
  assert.equal(normalizeCapturedLead({ phone: '9876543210' }), null);
  assert.equal(normalizeCapturedLead({
    name: ' ',
    phone: '9876543210',
    serviceRequired: 'Fabrication',
    location: 'Noida',
    budget: '',
  }), null);
});

test('lead capture accepts complete details and normalizes the phone number', () => {
  assert.deepEqual(normalizeCapturedLead({
    name: ' Customer ',
    phone: '+91 98765-43210',
    serviceRequired: ' Fabrication ',
    location: ' Noida ',
    budget: ' ',
  }), {
    name: 'Customer',
    phone: '+919876543210',
    serviceRequired: 'Fabrication',
    location: 'Noida',
    budget: '',
  });
});

test('lead capture rejects invalid phone numbers and non-object values', () => {
  assert.equal(normalizeCapturedLead(null), null);
  assert.equal(normalizeCapturedLead('9876543210'), null);
  assert.equal(normalizeCapturedLead({
    name: 'Customer',
    phone: '12345',
    serviceRequired: 'Fabrication',
    location: 'Noida',
  }), null);
});

test('lead capture trims and bounds optional and descriptive fields', () => {
  const normalized = normalizeCapturedLead({
    name: `  ${'N'.repeat(130)}  `,
    phone: '+91 (98765) 43210',
    serviceRequired: ` ${'S'.repeat(230)} `,
    location: ` ${'L'.repeat(250)} `,
    budget: ` ${'B'.repeat(90)} `,
  });
  assert.deepEqual(normalized, {
    name: 'N'.repeat(120),
    phone: '+919876543210',
    serviceRequired: 'S'.repeat(220),
    location: 'L'.repeat(240),
    budget: 'B'.repeat(80),
  });
});

test('lead capture treats non-string optional budget as empty and requires descriptive strings', () => {
  assert.deepEqual(normalizeCapturedLead({
    name: 'Customer',
    phone: '9876543210',
    serviceRequired: 'Repair',
    location: 'Delhi',
    budget: 5000,
  }), {
    name: 'Customer',
    phone: '9876543210',
    serviceRequired: 'Repair',
    location: 'Delhi',
    budget: '',
  });
  assert.equal(normalizeCapturedLead({
    name: 'Customer',
    phone: '9876543210',
    serviceRequired: ['Repair'],
    location: 'Delhi',
  }), null);
});




test('public contact form applies the same field limits as server lead validation', async () => {
  const { readFile } = await import('node:fs/promises');
  const contactSection = await readFile(new URL('../src/components/public/ContactSection.tsx', import.meta.url), 'utf8');

  assert.match(contactSection, /placeholder="e\.g\. Sunil Narang"\s+maxLength=\{120\}/);
  assert.match(contactSection, /<textarea[\s\S]*?maxLength=\{2000\}/);
  assert.ok(contactSection.includes('if (submitting || submissionInFlightRef.current) return;'));
  assert.ok(contactSection.includes('const normalizedName = name.trim();'));
  assert.ok(contactSection.includes('const normalizedLocation = location.trim();'));
  assert.match(contactSection, /if \(!normalizedName\) \{\s*setSubmitError\('Enter your name\.'\);\s*return;\s*\}/);
  assert.match(contactSection, /if \(!normalizedLocation\) \{\s*setSubmitError\('Enter your project or site location\.'\);\s*return;\s*\}/);
  assert.ok(contactSection.includes('name: normalizedName,'));
  assert.ok(contactSection.includes('location: normalizedLocation,'));
});


test('contact form locks repeat submissions and clears previous contact details for a new enquiry', async () => {
  const { readFile } = await import('node:fs/promises');
  const contactSection = await readFile(new URL('../src/components/public/ContactSection.tsx', import.meta.url), 'utf8');

  assert.match(contactSection, /const submissionInFlightRef = useRef\(false\);/);
  assert.match(contactSection, /if \(submitting \|\| submissionInFlightRef\.current\) return;/);
  assert.match(contactSection, /submissionInFlightRef\.current = true;\s*setSubmitting\(true\);/);
  assert.match(contactSection, /finally \{\s*submissionInFlightRef\.current = false;\s*setSubmitting\(false\);/);
  assert.match(contactSection, /const resetContactForm = \(\) => \{[\s\S]*?setName\(''\);[\s\S]*?setPhone\('\+91 '\);[\s\S]*?setLocation\(''\);[\s\S]*?setMessage\(''\);[\s\S]*?setSubmitted\(false\);[\s\S]*?\};/);
  assert.ok(contactSection.includes('onClick={resetContactForm}'));
});
test('AI lead submission deduplication is scoped to a chat session, not permanently to a phone', async () => {
  const { readFile } = await import('node:fs/promises');
  const appContext = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');

  assert.ok(appContext.includes('const submissionKey = `${session.id}:${normalizedLeadPhone}`;'));
  assert.ok(appContext.includes('aiLeadSubmissionRef.current.has(submissionKey)'));
  assert.ok(appContext.includes('aiLeadSubmissionRef.current.add(submissionKey)'));
  assert.ok(appContext.includes('aiLeadSubmissionRef.current.delete(submissionKey)'));
  assert.ok(!appContext.includes('aiLeadSubmissionRef.current.has(normalizedLeadPhone)'));
});


test('public booking excludes unpublished CMS drafts and resolves only bookable service selections', () => {
  const serviceCatalog = [
    { id: 'draft-first', published: false },
    { id: 'published-first', published: true },
    { id: 'legacy-published' },
    { id: 'draft-second', published: false },
  ];

  assert.deepEqual(
    getPublicBookableServices(serviceCatalog).map((service) => service.id),
    ['published-first', 'legacy-published'],
  );
  assert.equal(resolveBookableServiceId(serviceCatalog, 'draft-first', 'general'), 'published-first');
  assert.equal(resolveBookableServiceId(serviceCatalog, 'published-first', 'legacy-published'), 'published-first');
  assert.equal(resolveBookableServiceId(serviceCatalog, 'unknown-service', 'legacy-published'), 'legacy-published');
  assert.equal(resolveBookableServiceId(serviceCatalog, null, 'draft-first'), 'published-first');
  assert.equal(resolveBookableServiceId([{ id: 'only-draft', published: false }], null, 'only-draft'), 'general');
});

test('booking modal synchronously locks duplicate enquiry submissions before React rerenders', async () => {
  const { readFile } = await import('node:fs/promises');
  const bookingModal = await readFile(new URL('../src/components/public/BookingModal.tsx', import.meta.url), 'utf8');

  assert.match(bookingModal, /const submissionInFlightRef = useRef\(false\);/);
  assert.match(bookingModal, /if \(submissionInFlightRef\.current \|\| isSubmitting\) return;/);
  assert.match(bookingModal, /submissionInFlightRef\.current = true;\s*setIsSubmitting\(true\);/);
  assert.match(bookingModal, /finally \{\s*submissionInFlightRef\.current = false;\s*setIsSubmitting\(false\);/);
});

test('booking modal preserves manual service changes and uses only public service entries', async () => {
  const { readFile } = await import('node:fs/promises');
  const bookingModal = await readFile(new URL('../src/components/public/BookingModal.tsx', import.meta.url), 'utf8');

  assert.ok(bookingModal.includes('getPublicBookableServices(services)'));
  assert.ok(bookingModal.includes('publicServices.map((s) => ('));
  assert.ok(bookingModal.includes('publicServices.find((s) => s.id === serviceId)'));
  assert.match(
    bookingModal,
    /setServiceId\(\(currentServiceId\) => resolveBookableServiceId\(services, preselectedServiceId, currentServiceId\)\);\s*\}, \[services, preselectedServiceId\]\);/,
  );
});


test('provider quotations use neutral written-confirmation terms instead of unapproved fixed payment promises', () => {
  const terms = getProviderQuotationTerms();
  assert.ok(terms.length >= 3);
  assert.ok(terms.every((term) => typeof term === 'string' && term.trim().length > 0));
  assert.ok(terms.some((term) => /payment schedule.*confirmed in writing/i.test(term)));
  assert.ok(terms.some((term) => /scope.*follow this quotation/i.test(term)));
  assert.ok(terms.every((term) => !/50%|40%|20%|100% genuine/i.test(term)));
});


test('provider quotation quantity and rate follow the server maximum', () => {
  assert.equal(isValidProviderQuotationAmount(0.01), true);
  assert.equal(isValidProviderQuotationAmount(MAX_PROVIDER_QUOTATION_AMOUNT), true);
  assert.equal(isValidProviderQuotationAmount(0), false);
  assert.equal(isValidProviderQuotationAmount(-1), false);
  assert.equal(isValidProviderQuotationAmount(MAX_PROVIDER_QUOTATION_AMOUNT + 0.01), false);
  assert.equal(isValidProviderQuotationAmount(Number.POSITIVE_INFINITY), false);
  assert.equal(isValidProviderQuotationAmount(Number.NaN), false);
});

test('duplicate public contact submissions do not overwrite the canonical lead in client state', async () => {
  const { readFile } = await import('node:fs/promises');
  const appContext = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');

  assert.match(
    appContext,
    /if \(payload\.duplicate !== true\) \{\s*setLeads\(\(previous\) => \[newLead, \.\.\.previous\.filter\(\(lead\) => lead\.id !== newLead\.id\)\]\);\s*\}/,
  );
});

test('booking enquiry rejects whitespace-only name and site address before creating a lead', async () => {
  const { readFile } = await import('node:fs/promises');
  const bookingModal = await readFile(new URL('../src/components/public/BookingModal.tsx', import.meta.url), 'utf8');

  assert.ok(bookingModal.includes('const normalizedName = customerName.trim();'));
  assert.ok(bookingModal.includes('const normalizedAddress = customerAddress.trim();'));
  assert.match(bookingModal, /if \(!normalizedName\) \{\s*setSubmitError\('Enter your full name or company name\.'\);\s*return;\s*\}/);
  assert.match(bookingModal, /if \(!normalizedAddress\) \{\s*setSubmitError\('Enter a valid site or delivery address\.'\);\s*return;\s*\}/);
  assert.ok(bookingModal.includes('name: normalizedName,'));
  assert.ok(bookingModal.includes('location: `${normalizedAddress}, ${serviceArea}`,'));
});

test('property enquiry synchronously locks duplicate submissions before React rerenders', async () => {
  const { readFile } = await import('node:fs/promises');
  const propertyPage = await readFile(new URL('../src/components/public/PropertyPage.tsx', import.meta.url), 'utf8');

  assert.match(propertyPage, /const enquirySubmissionInFlightRef = useRef\(false\);/);
  assert.match(propertyPage, /if \(!enquiry \|\| enquirySubmissionInFlightRef\.current \|\| submitting\) return;/);
  assert.ok(propertyPage.includes('const normalizedName = name.trim();'));
  assert.match(propertyPage, /if \(!normalizedName\) \{\s*setError\('Name enter karein\.'\);\s*return;\s*\}/);
  assert.ok(propertyPage.includes('name: normalizedName,'));
  assert.match(propertyPage, /enquirySubmissionInFlightRef\.current = true;\s*setSubmitting\(true\);/);
  assert.match(propertyPage, /finally \{\s*enquirySubmissionInFlightRef\.current = false;\s*setSubmitting\(false\);/);
});

test('closing a service-specific booking clears its preselected service for the next general booking', async () => {
  const { readFile } = await import('node:fs/promises');
  const appContext = await readFile(new URL('../src/context/AppContext.tsx', import.meta.url), 'utf8');
  const bookingModal = await readFile(new URL('../src/components/public/BookingModal.tsx', import.meta.url), 'utf8');

  assert.match(appContext, /const closeBookingModal = \(\) => \{\s*setIsBookingModalOpen\(false\);\s*setPreselectedServiceId\(null\);\s*\};/);
  assert.ok(appContext.includes('        closeBookingModal,'));
  assert.match(bookingModal, /const handleClose = \(\) => \{\s*closeBookingModal\(\);/);
});

test('admin property save, publish and delete share a synchronous mutation lock', async () => {
  const { readFile } = await import('node:fs/promises');
  const propertyAdmin = await readFile(new URL('../src/components/admin/PropertyAdminPanel.tsx', import.meta.url), 'utf8');

  assert.match(propertyAdmin, /const mutationInFlightRef = useRef\(false\);/);
  assert.match(propertyAdmin, /if \(mutationInFlightRef\.current \|\| saving \|\| deletingId \|\| visibilityChangeId\) return;/);
  assert.match(propertyAdmin, /mutationInFlightRef\.current = true;\s*savingRef\.current = true;\s*setSaving\(true\);/);
  assert.match(propertyAdmin, /finally \{\s*mutationInFlightRef\.current = false;\s*savingRef\.current = false;\s*setSaving\(false\);/);
  assert.match(propertyAdmin, /mutationInFlightRef\.current = true;\s*setDeletingId\(property\.id\);/);
  assert.match(propertyAdmin, /finally \{\s*mutationInFlightRef\.current = false;\s*setDeletingId\(null\);/);
  assert.match(propertyAdmin, /mutationInFlightRef\.current = true;\s*setVisibilityChangeId\(property\.id\);/);
  assert.match(propertyAdmin, /finally \{\s*mutationInFlightRef\.current = false;\s*setVisibilityChangeId\(null\);/);
});
