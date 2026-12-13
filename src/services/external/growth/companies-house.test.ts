import { comparableName, lookUpCompany } from './companies-house';

const KEY = 'test-key';
const respond = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;

describe('lookUpCompany', () => {
  const fetchMock = jest.spyOn(global, 'fetch');
  beforeEach(() => fetchMock.mockReset());
  afterAll(() => fetchMock.mockRestore());

  test('is skipped without an API key', async () => {
    expect(await lookUpCompany({ number: '11200030', name: null }, '')).toEqual({ found: false, reason: 'NOT_CONFIGURED' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test('reads a company by its number, padded to eight characters, with the key as the user name', async () => {
    fetchMock.mockResolvedValue(respond(200, { company_number: '01200030', company_name: 'DAYDRESS LIMITED', company_status: 'active', type: 'ltd' }));

    expect(await lookUpCompany({ number: '1200030', name: null }, KEY)).toEqual({ found: true, company: { number: '01200030', name: 'DAYDRESS LIMITED', status: 'active', type: 'ltd' } });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.company-information.service.gov.uk/company/01200030');
    expect((init?.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from(`${KEY}:`).toString('base64')}`);
  });

  test('a name search only counts when exactly one result has the same name', async () => {
    fetchMock.mockResolvedValueOnce(respond(200, { items: [{ company_number: '1', title: 'DAYDRESS LTD', company_status: 'active', company_type: 'ltd' }, { company_number: '2', title: 'DAYDRESS HOLDINGS LTD' }] }));
    expect(await lookUpCompany({ number: null, name: 'Daydress' }, KEY)).toMatchObject({ found: true, company: { number: '1' } });

    fetchMock.mockResolvedValueOnce(respond(200, { items: [{ company_number: '3', title: 'DAYDRESS HOLDINGS LTD' }] }));
    expect(await lookUpCompany({ number: null, name: 'Daydress' }, KEY)).toEqual({ found: false, reason: 'NO_EXACT_MATCH' });

    fetchMock.mockResolvedValueOnce(respond(200, { items: [{ company_number: '4', title: 'Daydress Ltd' }, { company_number: '5', title: 'DAYDRESS LIMITED' }] }));
    expect(await lookUpCompany({ number: null, name: 'Daydress' }, KEY)).toEqual({ found: false, reason: 'NO_EXACT_MATCH' });
  });

  test('an unknown number is not found and an outage is an error, never a crash', async () => {
    fetchMock.mockResolvedValueOnce(respond(404, {}));
    expect(await lookUpCompany({ number: '99999999', name: null }, KEY)).toEqual({ found: false, reason: 'NOT_FOUND' });

    fetchMock.mockRejectedValueOnce(new Error('network down'));
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(await lookUpCompany({ number: '11200030', name: null }, KEY)).toEqual({ found: false, reason: 'ERROR' });
  });

  test('names compare without case, punctuation or the company suffix', () => {
    expect(comparableName('Daydress Ltd.')).toBe(comparableName('DAYDRESS LIMITED'));
    expect(comparableName('Bryony & Co')).toBe('bryony and co');
  });
});
