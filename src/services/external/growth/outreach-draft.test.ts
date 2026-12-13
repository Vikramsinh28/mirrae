import { vertexPost } from '../vertex-client';

import { draftFirstEmail, frameBody } from './outreach-draft';

jest.mock('../vertex-client', () => ({ vertexPost: jest.fn(), vertexModelUrl: jest.fn(() => 'https://vertex.test') }));

const post = vertexPost as jest.MockedFunction<typeof vertexPost>;
const answer = (json: unknown) => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(json) }] } }] });

describe('draftFirstEmail', () => {
  beforeEach(() => post.mockReset());

  test('puts the fixed greeting and sign-off around the AI text, with minimal thinking', async () => {
    post.mockResolvedValue(answer({ subject: ' Try-on for Daydress ', body: 'I noticed your dresses. Would a free preview help?' }));

    const draft = await draftFirstEmail({ store: 'Daydress' });

    expect(draft).toEqual({ subject: 'Try-on for Daydress', body: 'Hello Daydress team,\n\nI noticed your dresses. Would a free preview help?\n\nVikram' });
    expect(post.mock.calls[0][1]).toMatchObject({ generationConfig: { thinkingConfig: { thinkingLevel: 'MINIMAL' } } });
  });

  test('returns null on a malformed answer or an outage, never throws', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    post.mockResolvedValueOnce(answer({ subject: 'x' }));
    expect(await draftFirstEmail({ store: 'A' })).toBeNull();
    post.mockRejectedValueOnce(new Error('timed out'));
    expect(await draftFirstEmail({ store: 'A' })).toBeNull();
  });

  test('frameBody trims the middle', () => {
    expect(frameBody('A', '  Hi  ')).toBe('Hello A team,\n\nHi\n\nVikram');
  });
});
