import { z } from 'zod';

/**
 * UK Companies House public data API: is the store's company registered and active, and what kind is it.
 * Needs COMPANIES_HOUSE_API_KEY (free); without it the lookup is skipped. A name search only counts on an exact
 * name match, so we never attach the wrong company to a lead.
 */

const API = 'https://api.company-information.service.gov.uk';
const TIMEOUT_MS = 10_000;

export interface CompanyFacts {
  number: string;
  name: string;
  status: string;
  type: string;
}

export type CompanyLookup = { found: true; company: CompanyFacts } | { found: false; reason: 'NOT_CONFIGURED' | 'NOT_FOUND' | 'NO_EXACT_MATCH' | 'ERROR' };

const profileSchema = z.object({ company_number: z.string(), company_name: z.string(), company_status: z.string(), type: z.string() });
const searchSchema = z.object({
  items: z.array(z.object({ company_number: z.string(), title: z.string(), company_status: z.string().optional(), company_type: z.string().optional() })).default([]),
});

/** "Daydress Ltd." and "DAYDRESS LIMITED" are the same company name. */
export const comparableName = (name: string) =>
  name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/\b(limited|ltd|llp|plc|the|uk)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

async function get(path: string, key: string): Promise<unknown | null> {
  const response = await fetch(`${API}${path}`, {
    headers: { authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Companies House answered ${response.status}`);
  return response.json();
}

export async function lookUpCompany(input: { number: string | null; name: string | null }, key = process.env.COMPANIES_HOUSE_API_KEY): Promise<CompanyLookup> {
  if (!key) return { found: false, reason: 'NOT_CONFIGURED' };
  try {
    if (input.number) {
      const number = input.number.trim().toUpperCase().padStart(8, '0');
      if (!/^[A-Z0-9]{8}$/.test(number)) return { found: false, reason: 'NOT_FOUND' };
      const profile = profileSchema.safeParse(await get(`/company/${number}`, key));
      if (!profile.success) return { found: false, reason: 'NOT_FOUND' };
      const { company_number, company_name, company_status, type } = profile.data;
      return { found: true, company: { number: company_number, name: company_name, status: company_status, type } };
    }
    if (!input.name || !comparableName(input.name)) return { found: false, reason: 'NOT_FOUND' };

    const search = searchSchema.safeParse(await get(`/search/companies?q=${encodeURIComponent(input.name)}&items_per_page=5`, key));
    const target = comparableName(input.name);
    const match = search.success ? search.data.items.filter(item => comparableName(item.title) === target) : [];
    // Two companies with the same name: we cannot tell which, so we claim neither
    if (match.length !== 1) return { found: false, reason: 'NO_EXACT_MATCH' };
    const item = match[0];
    return { found: true, company: { number: item.company_number, name: item.title, status: item.company_status ?? 'unknown', type: item.company_type ?? 'unknown' } };
  } catch (error) {
    console.error('Companies House lookup failed:', error instanceof Error ? error.message : error);
    return { found: false, reason: 'ERROR' };
  }
}
