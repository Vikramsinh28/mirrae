/** Reads a lead list exported from a spreadsheet or a lead database. Columns are matched by header name. */

export const MAX_IMPORT_ROWS = 500;

export interface LeadCsvRow {
  line: number;
  website: string;
  name?: string;
  country?: string;
  category?: string;
  companyNumber?: string;
  email?: string;
}

export interface LeadCsvResult {
  rows: LeadCsvRow[];
  errors: { line: number; message: string }[];
}

type Field = Exclude<keyof LeadCsvRow, 'line'>;

const HEADERS: Record<string, Field> = {
  website: 'website', url: 'website', domain: 'website', site: 'website', store: 'website',
  name: 'name', storename: 'name', company: 'name', companyname: 'name', brand: 'name',
  country: 'country', countrycode: 'country',
  category: 'category', niche: 'category',
  companynumber: 'companyNumber', companyno: 'companyNumber', registrationnumber: 'companyNumber',
  email: 'email', emailaddress: 'email', contactemail: 'email',
};

/** Splits CSV text into records of fields (RFC 4180 quoting; \n or \r\n line ends). */
function readRecords(text: string): string[][] {
  const records: string[][] = [];
  let record: string[] = [];
  let field = '';
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      record = [...record, field];
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      records.push([...record, field]);
      record = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (field !== '' || record.length > 0) records.push([...record, field]);
  return records;
}

const headerKey = (header: string) => header.toLowerCase().replace(/[^a-z]/g, '');

export function parseLeadCsv(text: string): LeadCsvResult {
  const [header = [], ...body] = readRecords(text.replace(/^﻿/, ''));
  const fields = header.map(column => HEADERS[headerKey(column)]);
  if (!fields.includes('website')) return { rows: [], errors: [{ line: 1, message: 'Needs a "website", "url" or "domain" column' }] };

  const records = body.map((values, index) => ({ line: index + 2, values })).filter(({ values }) => values.some(value => value.trim() !== ''));
  if (records.length > MAX_IMPORT_ROWS) return { rows: [], errors: [{ line: 1, message: `At most ${MAX_IMPORT_ROWS} rows at a time` }] };

  return records.reduce<LeadCsvResult>(
    (result, { line, values }) => {
      // The first column of a kind wins when a file has two (e.g. "url" and "domain")
      const entries = fields.flatMap((field, i) => (field && values[i]?.trim() ? [[field, values[i].trim()] as const] : []));
      const row = Object.fromEntries([...entries].reverse()) as Partial<Record<Field, string>>;
      if (!row.website) return { ...result, errors: [...result.errors, { line, message: 'No website' }] };
      return { ...result, rows: [...result.rows, { line, ...row, website: row.website }] };
    },
    { rows: [], errors: [] }
  );
}
