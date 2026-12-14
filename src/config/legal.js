// Single source of truth for company details shown on legal pages, contact page and footers.
// Do NOT put PAN, TAN, bank details or a home address here: this file ships to every visitor's browser.
//
// Dec 2026: MediTrust is operated by Shaik Afriz as an individual (sole proprietorship), trading as MediTrust.
// If this ever moves to a company or LLP, change legalName / operatorLine here and the pages follow.
export const COMPANY = {
  legalName: 'Shaik Afriz',
  product: 'MediTrust',
  operatorLine: 'Shaik Afriz (operating as MediTrust)',
  // Left empty on purpose: the pages hide these lines when they are empty.
  registrationNumber: '',
  registeredOffice: '',
  operatingCity: 'Tirupati, Andhra Pradesh, India',
  email: 'medynexsolutions26@gmail.com',
  phone: '+91 8328620294',
  phoneHref: '+918328620294',
  grievanceOfficer: 'Shaik Afriz',
  // Bump this whenever any legal page text changes.
  lastUpdated: '12 December 2026',
};

export default COMPANY;
