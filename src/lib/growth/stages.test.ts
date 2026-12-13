import { LEAD_STAGES, canMoveToStage } from './stages';

describe('canMoveToStage', () => {
  test('any ordinary stage can move to any other ordinary stage (the admin corrects mistakes by hand)', () => {
    expect(canMoveToStage('NEW', 'CONTACTED')).toBe(true);
    expect(canMoveToStage('INTERESTED', 'LOST')).toBe(true);
    expect(canMoveToStage('LOST', 'NEW')).toBe(true);
  });

  test('do-not-contact is only reached through its own action, which records a reason and suppresses the lead', () => {
    expect(canMoveToStage('NEW', 'DO_NOT_CONTACT')).toBe(false);
  });

  test('a do-not-contact lead never moves again', () => {
    expect(canMoveToStage('DO_NOT_CONTACT', 'NEW')).toBe(false);
    expect(canMoveToStage('DO_NOT_CONTACT', 'INTERESTED')).toBe(false);
  });

  test('moving to the same stage is not a change', () => {
    expect(canMoveToStage('NEW', 'NEW')).toBe(false);
  });

  test('lists every stage once, do-not-contact last', () => {
    expect(new Set(LEAD_STAGES).size).toBe(LEAD_STAGES.length);
    expect(LEAD_STAGES.at(-1)).toBe('DO_NOT_CONTACT');
  });
});
