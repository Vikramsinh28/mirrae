import { findPersonProblem, findPhotoProblem, guessSize } from './tryon-check';

const getAccessToken = jest.fn();
jest.mock('google-auth-library', () => ({
  GoogleAuth: jest.fn().mockImplementation(() => ({ getAccessToken })),
}));

const input = {
  personBase64: 'UEVSU09O',
  personContentType: 'image/jpeg',
  garmentBase64: 'R0FSTUVOVA==',
  garmentContentType: 'image/jpeg',
};

const reply = (payload: unknown) =>
  new Response(
    JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] }),
    { status: 200, headers: { 'content-type': 'application/json' } }
  );

const goodPerson = { personCount: 1, torsoVisible: true, isPhotoOfRealPerson: true };
const goodGarment = { showsClothingItem: true };

/** The person check and the garment check are two separate calls, told apart by the response schema they ask for. */
function mockChecks(fetchSpy: jest.SpyInstance, person: unknown, garment: unknown) {
  fetchSpy.mockImplementation(async (_url: string, init: { body: string }) => {
    const { responseSchema } = JSON.parse(init.body).generationConfig;
    return 'personCount' in responseSchema.properties ? reply(person) : reply(garment);
  });
}

describe('findPhotoProblem', () => {
  const originalProject = process.env.GOOGLE_CLOUD_PROJECT;
  let fetchSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env.GOOGLE_CLOUD_PROJECT = 'test-project';
    getAccessToken.mockResolvedValue('test-token');
    fetchSpy = jest.spyOn(global, 'fetch');
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    getAccessToken.mockReset();
    if (originalProject === undefined) delete process.env.GOOGLE_CLOUD_PROJECT;
    else process.env.GOOGLE_CLOUD_PROJECT = originalProject;
  });

  test('returns null when both photos are fine', async () => {
    mockChecks(fetchSpy, goodPerson, goodGarment);
    await expect(findPhotoProblem(input)).resolves.toBeNull();
  });

  test('runs both checks against the global Vertex endpoint with structured JSON output', async () => {
    mockChecks(fetchSpy, goodPerson, goodGarment);

    await findPhotoProblem(input);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toContain('https://aiplatform.googleapis.com/v1/projects/test-project/locations/global/');
    expect(url).toContain(':generateContent');
    const body = JSON.parse(init.body);
    expect(body.generationConfig).toMatchObject({ temperature: 0, responseMimeType: 'application/json' });
    expect(body.generationConfig.responseSchema).toBeDefined();
  });

  test.each([
    ['no person is visible', { personCount: 0, torsoVisible: false, isPhotoOfRealPerson: false }, 'NO_PERSON'],
    ['it is not a photo of a real person', { personCount: 1, torsoVisible: true, isPhotoOfRealPerson: false }, 'NO_PERSON'],
    ['several people are in it', { personCount: 3, torsoVisible: true, isPhotoOfRealPerson: true }, 'MULTIPLE_PEOPLE'],
    ['the torso is not visible', { personCount: 1, torsoVisible: false, isPhotoOfRealPerson: true }, 'PERSON_TOO_SMALL'],
  ])('flags the person photo when %s', async (_name, person, expected) => {
    mockChecks(fetchSpy, person, goodGarment);
    await expect(findPhotoProblem(input)).resolves.toBe(expected);
  });

  test('flags a product photo that is not clothing', async () => {
    mockChecks(fetchSpy, goodPerson, { showsClothingItem: false });
    await expect(findPhotoProblem(input)).resolves.toBe('NOT_CLOTHING');
  });

  describe('footwear (the try-on model only swaps shoes that are already worn)', () => {
    const footwear = { showsClothingItem: true, isFootwear: true };

    test('flags a shopper photo with no worn shoes, so the unchanged picture is never charged', async () => {
      mockChecks(fetchSpy, { ...goodPerson, shoesOnVisible: false }, footwear);
      await expect(findPhotoProblem(input)).resolves.toBe('NO_SHOES_ON');
    });

    test('accepts a shopper photo with shoes on', async () => {
      mockChecks(fetchSpy, { ...goodPerson, shoesOnVisible: true }, footwear);
      await expect(findPhotoProblem(input)).resolves.toBeNull();
    });

    test('does not ask for shoes when the item is not footwear', async () => {
      mockChecks(fetchSpy, { ...goodPerson, shoesOnVisible: false }, { showsClothingItem: true, isFootwear: false });
      await expect(findPhotoProblem(input)).resolves.toBeNull();
    });

    test('lets the try-on run when the checker does not say whether shoes are worn', async () => {
      mockChecks(fetchSpy, goodPerson, footwear);
      await expect(findPhotoProblem(input)).resolves.toBeNull();
    });
  });

  test('reports the person problem first when both photos are bad', async () => {
    mockChecks(fetchSpy, { personCount: 0, torsoVisible: false, isPhotoOfRealPerson: false }, { showsClothingItem: false });
    await expect(findPhotoProblem(input)).resolves.toBe('NO_PERSON');
  });

  test('fails open (null) and warns when the checker is down, so an outage never blocks try-ons', async () => {
    fetchSpy.mockResolvedValue(new Response('boom', { status: 503 }));

    await expect(findPhotoProblem(input)).resolves.toBeNull();
    expect(warnSpy).toHaveBeenCalled();
  });

  test('fails open when the checker answers with something that is not the expected JSON', async () => {
    fetchSpy.mockImplementation(async () => reply({ unexpected: true }));
    await expect(findPhotoProblem(input)).resolves.toBeNull();
  });

  test('fails open when the access token cannot be obtained', async () => {
    getAccessToken.mockRejectedValue(new Error('no credentials'));
    await expect(findPhotoProblem(input)).resolves.toBeNull();
  });
});

describe('findPersonProblem (checks only the shopper photo, used right after upload)', () => {
  const originalProject = process.env.GOOGLE_CLOUD_PROJECT;
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env.GOOGLE_CLOUD_PROJECT = 'test-project';
    getAccessToken.mockResolvedValue('test-token');
    fetchSpy = jest.spyOn(global, 'fetch');
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    getAccessToken.mockReset();
    if (originalProject === undefined) delete process.env.GOOGLE_CLOUD_PROJECT;
    else process.env.GOOGLE_CLOUD_PROJECT = originalProject;
  });

  const photo = { base64: 'UEVSU09O', contentType: 'image/jpeg' };

  test('makes exactly one call and returns null for a good photo', async () => {
    fetchSpy.mockImplementation(async () => reply(goodPerson));

    await expect(findPersonProblem(photo)).resolves.toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  test.each([
    [{ personCount: 0, torsoVisible: false, isPhotoOfRealPerson: false }, 'NO_PERSON'],
    [{ personCount: 2, torsoVisible: true, isPhotoOfRealPerson: true }, 'MULTIPLE_PEOPLE'],
    [{ personCount: 1, torsoVisible: false, isPhotoOfRealPerson: true }, 'PERSON_TOO_SMALL'],
  ])('flags %j as %s', async (person, expected) => {
    fetchSpy.mockImplementation(async () => reply(person));
    await expect(findPersonProblem(photo)).resolves.toBe(expected);
  });

  test('fails open when the checker is down', async () => {
    fetchSpy.mockResolvedValue(new Response('boom', { status: 503 }));
    await expect(findPersonProblem(photo)).resolves.toBeNull();
  });
});

describe('guessSize', () => {
  const chart = { unit: 'in' as const, rows: [{ size: 'S', chest: 36, waist: null, weight: null }, { size: 'M', chest: 38, waist: null, weight: null }] };
  const photo = { base64: 'UEVSU09O', contentType: 'image/jpeg' };
  const originalProject = process.env.GOOGLE_CLOUD_PROJECT;
  let fetchSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env.GOOGLE_CLOUD_PROJECT = 'test-project';
    getAccessToken.mockResolvedValue('test-token');
    fetchSpy = jest.spyOn(global, 'fetch');
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalProject === undefined) delete process.env.GOOGLE_CLOUD_PROJECT;
    else process.env.GOOGLE_CLOUD_PROJECT = originalProject;
  });

  test('answers with one of the shop sizes', async () => {
    fetchSpy.mockResolvedValue(reply({ size: 'M' }));

    await expect(guessSize(photo, chart)).resolves.toBe('M');
    const { responseSchema } = JSON.parse(fetchSpy.mock.calls[0][1].body).generationConfig;
    expect(responseSchema.properties.size.enum).toEqual(['S', 'M', 'UNSURE']);
  });

  test.each(['UNSURE', 'XXL', ''])('says nothing for the answer %p', async size => {
    fetchSpy.mockResolvedValue(reply({ size }));

    await expect(guessSize(photo, chart)).resolves.toBeNull();
  });

  test('says nothing when the model cannot be reached', async () => {
    fetchSpy.mockRejectedValue(new Error('down'));

    await expect(guessSize(photo, chart)).resolves.toBeNull();
  });
});
