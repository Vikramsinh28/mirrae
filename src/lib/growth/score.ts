import type { CatalogueSummary } from './catalogue';

/** How good a fit a store is for Mirrae, 0-100, with the reason for every point. Pure, so the rules are easy to read and test. */

export const QUALIFIED_SCORE = 60;

export interface ScoreFacts {
  isShopify: boolean | null;
  hasBusinessEmail: boolean;
  hasAnyEmail: boolean;
  catalogue: CatalogueSummary | null;
  company: { status: string; type: string } | null;
  country: string | null;
}

export interface ScoreItem {
  reason: string;
  points: number;
}

const CLOTHING_SHARE = 0.5;
const NOT_CLOTHING_SHARE = 0.2;
const PHOTO_SHARE = 0.9;
const EMAILABLE_COUNTRIES = new Set(['GB']);
// Companies House types we may email under UK PECR (corporate subscribers); a sole trader is never on the register
const CORPORATE_TYPE = /ltd|llp|plc|private-limited|limited-partnership/;

export function scoreLead(facts: ScoreFacts): { score: number; breakdown: ScoreItem[] } {
  const { catalogue, company } = facts;
  const sellsClothing = !!catalogue && catalogue.clothingShare >= CLOTHING_SHARE;
  const items: (ScoreItem | false)[] = [
    sellsClothing && { reason: 'Sells clothing', points: 30 },
    !!catalogue && catalogue.clothingShare < NOT_CLOTHING_SHARE && { reason: 'Does not sell clothing', points: -50 },
    facts.isShopify === true && { reason: 'On Shopify', points: 20 },
    facts.hasBusinessEmail && { reason: 'Business address found', points: 15 },
    !facts.hasAnyEmail && { reason: 'No address found', points: -20 },
    !!company && company.status === 'active' && CORPORATE_TYPE.test(company.type) && { reason: 'Active UK company', points: 15 },
    !!company && company.status !== 'active' && { reason: 'Company not active', points: -40 },
    sellsClothing && catalogue.withImages / catalogue.productCount >= PHOTO_SHARE && { reason: 'Products have photos', points: 10 },
    !!facts.country && EMAILABLE_COUNTRIES.has(facts.country) && { reason: 'Country we can email', points: 10 },
  ];
  const breakdown = items.filter((item): item is ScoreItem => item !== false);
  const total = breakdown.reduce((sum, item) => sum + item.points, 0);
  return { score: Math.max(0, Math.min(100, total)), breakdown };
}
