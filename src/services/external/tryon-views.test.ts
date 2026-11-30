import { generateExtraView, parseViewLocations } from './tryon-views';
import { TryOnProviderError } from './vertex-client';

const getAccessToken = jest.fn();
jest.mock('google-auth-library', () => ({
  GoogleAuth: jest.fn().mockImplementation(() => ({ getAccessToken })),
}));

const input = {
  frontImage: { bytes: new Uint8Array([1, 2, 3]), contentType: 'image/png' },
  garmentBase64: 'R0FSTUVOVA==',
  garmentContentType: 'image/jpeg',
};
const IMAGE_B64 = Buffer.from([5, 6, 7]).toString('base64');

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const withImage = () =>
  json({ candidates: [{ content: { parts: [{ text: 'ok' }, { inlineData: { data: IMAGE_B64, mimeType: 'image/png' } }] } }] });

describe('generateExtraView (Gemini image editing)', () => {
  const originalProject = process.env.GOOGLE_CLOUD_PROJECT;
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env.GOOGLE_CLOUD_PROJECT = 'test-project';
    getAccessToken.mockResolvedValue('test-token');
    fetchSpy = jest.spyOn(global, 'fetch');
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    getAccessToken.mockReset();
    if (originalProject === undefined) delete process.env.GOOGLE_CLOUD_PROJECT;
    else process.env.GOOGLE_CLOUD_PROJECT = originalProject;
  });

  test('sends the front result and the garment with a side-view prompt and returns the image bytes', async () => {
    fetchSpy.mockResolvedValue(withImage());

    const result = await generateExtraView({ ...input, view: 'side' });

    expect(result.contentType).toBe('image/png');
    expect(Array.from(result.bytes)).toEqual([5, 6, 7]);

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe(
      'https://aiplatform.googleapis.com/v1/projects/test-project/locations/global' +
        '/publishers/google/models/gemini-2.5-flash-image:generateContent'
    );
    expect(init.headers.Authorization).toBe('Bearer test-token');
    const [prompt, front, garment] = JSON.parse(init.body).contents[0].parts;
    expect(prompt.text).toMatch(/left side/);
    expect(front.inlineData).toEqual({ mimeType: 'image/png', data: Buffer.from([1, 2, 3]).toString('base64') });
    expect(garment.inlineData).toEqual({ mimeType: 'image/jpeg', data: input.garmentBase64 });
  });

  test('uses a different prompt for the back view', async () => {
    fetchSpy.mockResolvedValue(withImage());

    await generateExtraView({ ...input, view: 'back' });

    const prompt = JSON.parse(fetchSpy.mock.calls[0][1].body).contents[0].parts[0].text;
    expect(prompt).toMatch(/directly behind/);
  });

  test('throws TryOnProviderError when the model returns no image', async () => {
    fetchSpy.mockResolvedValue(json({ candidates: [{ content: { parts: [{ text: 'I cannot do that' }] } }] }));

    await expect(generateExtraView({ ...input, view: 'side' })).rejects.toBeInstanceOf(TryOnProviderError);
  });

  test('throws TryOnProviderError on a 429 rate limit without leaking the body', async () => {
    fetchSpy.mockResolvedValue(json({ error: { message: 'quota details' } }, 429));

    const error = await generateExtraView({ ...input, view: 'side' }, { retryDelaysMs: [] }).catch(e => e);

    expect(error).toBeInstanceOf(TryOnProviderError);
    expect(error.message).toBe('Try-on provider returned 429');
    expect(error.message).not.toContain('quota');
  });

  describe('retries when the provider says it is rate limited (new projects have a low Gemini quota)', () => {
    const rateLimited = () => json({ error: { message: 'quota details' } }, 429);

    test('succeeds when a retry gets through, waiting between attempts', async () => {
      const sleeps: number[] = [];
      fetchSpy.mockResolvedValueOnce(rateLimited()).mockResolvedValueOnce(rateLimited()).mockResolvedValueOnce(withImage());

      const result = await generateExtraView(
        { ...input, view: 'back' },
        { retryDelaysMs: [3000, 6000], sleep: async ms => void sleeps.push(ms) }
      );

      expect(Array.from(result.bytes)).toEqual([5, 6, 7]);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(sleeps).toEqual([3000, 6000]);
    });

    test('gives up after the last retry and reports the rate limit', async () => {
      fetchSpy.mockImplementation(async () => rateLimited());

      await expect(
        generateExtraView({ ...input, view: 'back' }, { retryDelaysMs: [1, 1], sleep: async () => undefined })
      ).rejects.toMatchObject({ status: 429 });
      expect(fetchSpy).toHaveBeenCalledTimes(3);
    });

    test.each([403, 500, 503])('does not retry a %i, only rate limits', async status => {
      fetchSpy.mockImplementation(async () => json({ error: {} }, status));

      await expect(
        generateExtraView({ ...input, view: 'back' }, { retryDelaysMs: [1, 1], sleep: async () => undefined })
      ).rejects.toMatchObject({ status });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    test('does not retry a response that simply has no image', async () => {
      fetchSpy.mockImplementation(async () => json({ candidates: [{ content: { parts: [{ text: 'no' }] } }] }));

      await expect(
        generateExtraView({ ...input, view: 'back' }, { retryDelaysMs: [1, 1], sleep: async () => undefined })
      ).rejects.toBeInstanceOf(TryOnProviderError);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe('reports every attempt so slow or rate-limited views can be diagnosed', () => {
    const rateLimited = () => json({ error: { message: 'quota details' } }, 429);

    test('reports one successful attempt with its duration', async () => {
      const attempts: unknown[] = [];
      fetchSpy.mockResolvedValue(withImage());

      await generateExtraView({ ...input, view: 'side' }, { onAttempt: attempt => void attempts.push(attempt) });

      expect(attempts).toEqual([{ attempt: 1, outcome: 'ok', location: 'global', durationMs: expect.any(Number) }]);
    });

    test('reports each rate-limited attempt, then the one that got through', async () => {
      const attempts: unknown[] = [];
      fetchSpy.mockResolvedValueOnce(rateLimited()).mockResolvedValueOnce(rateLimited()).mockResolvedValueOnce(withImage());

      await generateExtraView(
        { ...input, view: 'back' },
        { retryDelaysMs: [1, 1], sleep: async () => undefined, onAttempt: attempt => void attempts.push(attempt) }
      );

      expect(attempts).toEqual([
        { attempt: 1, outcome: 'rate_limited', status: 429, location: 'global', durationMs: expect.any(Number) },
        { attempt: 2, outcome: 'rate_limited', status: 429, location: 'global', durationMs: expect.any(Number) },
        { attempt: 3, outcome: 'ok', location: 'global', durationMs: expect.any(Number) },
      ]);
    });

    test('reports another provider error with its status and does not retry it', async () => {
      const attempts: unknown[] = [];
      fetchSpy.mockResolvedValue(json({ error: {} }, 503));

      await expect(
        generateExtraView({ ...input, view: 'side' }, { retryDelaysMs: [1], sleep: async () => undefined, onAttempt: attempt => void attempts.push(attempt) })
      ).rejects.toMatchObject({ status: 503 });

      expect(attempts).toEqual([{ attempt: 1, outcome: 'error', status: 503, location: 'global', durationMs: expect.any(Number) }]);
    });

    test('a failing observer never breaks the view', async () => {
      fetchSpy.mockResolvedValue(withImage());

      const result = await generateExtraView(
        { ...input, view: 'side' },
        {
          onAttempt: () => {
            throw new Error('logger down');
          },
        }
      );

      expect(Array.from(result.bytes)).toEqual([5, 6, 7]);
    });
  });

  describe('spreads calls over several locations (each location has its own image quota)', () => {
    const rateLimited = () => json({ error: { message: 'quota details' } }, 429);
    const hostOf = (call: number) => new URL(String(fetchSpy.mock.calls[call][0])).host;
    const pathOf = (call: number) => new URL(String(fetchSpy.mock.calls[call][0])).pathname;

    test('a 429 moves straight on to the next location, without waiting', async () => {
      const sleeps: number[] = [];
      fetchSpy.mockResolvedValueOnce(rateLimited()).mockResolvedValueOnce(withImage());
      const started: string[] = [];

      const result = await generateExtraView(
        { ...input, view: 'side' },
        { locations: ['us-central1', 'us-east1'], sleep: async ms => void sleeps.push(ms), onAttempt: a => void started.push(`${a.location}:${a.outcome}`) }
      );

      expect(Array.from(result.bytes)).toEqual([5, 6, 7]);
      expect(sleeps).toEqual([]);
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(new Set([hostOf(0), hostOf(1)]).size).toBe(2);
      expect(started).toHaveLength(2);
      expect(started.every(entry => /^(us-central1|us-east1):/.test(entry))).toBe(true);
    });

    test('waits only after every location said 429, then starts a new round', async () => {
      const sleeps: number[] = [];
      fetchSpy.mockImplementation(async () => rateLimited());

      await expect(
        generateExtraView({ ...input, view: 'back' }, { locations: ['us-central1', 'us-east1'], retryDelaysMs: [5], sleep: async ms => void sleeps.push(ms) })
      ).rejects.toMatchObject({ status: 429 });

      expect(fetchSpy).toHaveBeenCalledTimes(4);
      expect(sleeps).toEqual([5]);
    });

    test('successive views start on different locations', async () => {
      fetchSpy.mockImplementation(async () => withImage());
      const options = { locations: ['us-central1', 'us-east1', 'us-west1'] };

      await generateExtraView({ ...input, view: 'side' }, options);
      await generateExtraView({ ...input, view: 'back' }, options);
      await generateExtraView({ ...input, view: 'side' }, options);

      expect(new Set([hostOf(0), hostOf(1), hostOf(2)]).size).toBe(3);
    });

    test('calls the regional endpoint for a region and the global one for global', async () => {
      fetchSpy.mockImplementation(async () => withImage());

      await generateExtraView({ ...input, view: 'side' }, { locations: ['global'] });
      expect(hostOf(0)).toBe('aiplatform.googleapis.com');
      expect(pathOf(0)).toContain('/locations/global/');
    });

    test('does not move on to another location for an error that is not a rate limit', async () => {
      fetchSpy.mockImplementation(async () => json({ error: {} }, 500));

      await expect(
        generateExtraView({ ...input, view: 'side' }, { locations: ['us-central1', 'us-east1'], sleep: async () => undefined })
      ).rejects.toMatchObject({ status: 500 });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    test('with no setting it uses the global location only, as before', async () => {
      delete process.env.VERTEX_VIEWS_LOCATIONS;
      fetchSpy.mockImplementation(async () => rateLimited());

      await generateExtraView({ ...input, view: 'side' }, { retryDelaysMs: [1], sleep: async () => undefined }).catch(() => undefined);

      expect(new Set([hostOf(0), hostOf(1)])).toEqual(new Set(['aiplatform.googleapis.com']));
    });
  });

  describe('parseViewLocations (the VERTEX_VIEWS_LOCATIONS setting)', () => {
    test('reads a comma list and trims it', () => {
      expect(parseViewLocations(' global, us-central1 ,us-east4')).toEqual(['global', 'us-central1', 'us-east4']);
    });

    test('drops duplicates and anything that is not a location name', () => {
      expect(parseViewLocations('global,global,evil.com/x,US-CENTRAL1,us-east1,;rm')).toEqual(['global', 'us-east1']);
    });

    test('falls back to global when nothing usable is set', () => {
      expect(parseViewLocations(undefined)).toEqual(['global']);
      expect(parseViewLocations('')).toEqual(['global']);
      expect(parseViewLocations('nonsense!')).toEqual(['global']);
    });
  });

  test('maps a timeout to a timeout error', async () => {
    fetchSpy.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'TimeoutError' }));
    await expect(generateExtraView({ ...input, view: 'back' })).rejects.toThrow(/timed out/i);
  });
});
