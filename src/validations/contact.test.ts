import { contactFormSchema } from './contact';

const valid = { name: 'Asha', email: 'asha@example.com', purpose: 'GENERAL_INQUIRY', message: 'Hello, I would like a demo.' } as const;

describe('contactFormSchema', () => {
  test('accepts a normal message', () => {
    expect(contactFormSchema.safeParse(valid).success).toBe(true);
  });

  test('refuses a name made only of spaces', () => {
    const result = contactFormSchema.safeParse({ ...valid, name: '   ' });

    expect(result.success).toBe(false);
  });

  test('refuses a message that is long only because of spaces', () => {
    expect(contactFormSchema.safeParse({ ...valid, message: 'hi' + ' '.repeat(20) }).success).toBe(false);
  });

  test('trims the name and the message it keeps', () => {
    const result = contactFormSchema.parse({ ...valid, name: '  Asha  ', message: '  Hello, I would like a demo.  ' });

    expect(result.name).toBe('Asha');
    expect(result.message).toBe('Hello, I would like a demo.');
  });
});
