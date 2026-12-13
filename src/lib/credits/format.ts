/** Whole credits read "22"; a part credit (for example an admin adjustment) keeps its decimals, up to two. */
export function formatCredits(credits: number): string {
  return new Intl.NumberFormat('en', { maximumFractionDigits: 2 }).format(credits);
}
