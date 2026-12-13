import { MAX_IMPORT_ROWS, parseLeadCsv } from './csv';

describe('parseLeadCsv', () => {
  test('maps columns by header name, in any order and case', () => {
    const csv = 'Email,Website,Store Name,Country,Category,Company Number\ninfo@daydress.co.uk,https://daydress.co.uk,Daydress,gb,Dresses,11200030\n';

    expect(parseLeadCsv(csv)).toEqual({
      rows: [{ line: 2, website: 'https://daydress.co.uk', name: 'Daydress', country: 'gb', category: 'Dresses', companyNumber: '11200030', email: 'info@daydress.co.uk' }],
      errors: [],
    });
  });

  test('accepts url or domain as the website column and leaves missing columns out', () => {
    expect(parseLeadCsv('domain\nsirplus.co.uk').rows).toEqual([{ line: 2, website: 'sirplus.co.uk' }]);
    expect(parseLeadCsv('URL\r\npalava.co\r\n').rows).toEqual([{ line: 2, website: 'palava.co' }]);
  });

  test('handles quoted fields with commas, quotes and a leading byte-order mark', () => {
    const csv = '﻿website,name\n"palava.co","Palava, ""London"""\n';

    expect(parseLeadCsv(csv).rows).toEqual([{ line: 2, website: 'palava.co', name: 'Palava, "London"' }]);
  });

  test('skips blank lines and reports rows without a website', () => {
    const result = parseLeadCsv('website,name\n\n,No site\na.co.uk,A\n');

    expect(result.rows).toEqual([{ line: 4, website: 'a.co.uk', name: 'A' }]);
    expect(result.errors).toEqual([{ line: 3, message: 'No website' }]);
  });

  test('refuses a file with no website column', () => {
    expect(parseLeadCsv('name,email\nA,a@b.com')).toEqual({ rows: [], errors: [{ line: 1, message: 'Needs a "website", "url" or "domain" column' }] });
  });

  test('refuses a file that is too long', () => {
    const csv = ['website', ...Array.from({ length: MAX_IMPORT_ROWS + 1 }, (_, i) => `s${i}.com`)].join('\n');

    expect(parseLeadCsv(csv)).toEqual({ rows: [], errors: [{ line: 1, message: `At most ${MAX_IMPORT_ROWS} rows at a time` }] });
  });
});
