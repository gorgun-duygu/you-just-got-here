import { describe, expect, it } from 'vitest';
import { pickLanguage } from '../src/language';

describe('pickLanguage (FR-21: the first visit follows the browser)', () => {
  it('takes the first supported language in the browser order', () => {
    expect(pickLanguage(['en-US', 'tr'])).toBe('en');
    expect(pickLanguage(['tr-TR', 'en'])).toBe('tr');
    expect(pickLanguage(['de-DE', 'tr', 'en'])).toBe('tr');
  });
  it('falls back to English', () => {
    expect(pickLanguage(['de'])).toBe('en');
    expect(pickLanguage([])).toBe('en');
    expect(pickLanguage(undefined)).toBe('en');
  });
  it('reads base tags in any case and with _ or -', () => {
    expect(pickLanguage(['TR'])).toBe('tr');
    expect(pickLanguage(['tr_TR'])).toBe('tr');
    expect(pickLanguage(['en-GB'])).toBe('en');
  });
  it("doesn't match a tag that only starts with the same letters", () => {
    expect(pickLanguage(['trv', 'en'])).toBe('en'); // Taroko, not Turkish
  });
});
