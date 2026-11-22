import { describe, expect, it } from 'vitest';
import { billDisplayReference, billReferenceDescription } from '../billReference';

describe('resident bill display reference', () => {
  it('matches the React Admin reference vectors', () => {
    expect(billDisplayReference(`monthly_v2_${'a'.repeat(64)}`)).toBe('B-3S76BQD6Q1G8G');
    expect(billDisplayReference(`additional_${'b'.repeat(64)}`)).toBe('B-3VQ2DNBCV49FD');
  });

  it('preserves legacy and short IDs', () => {
    expect(billDisplayReference('recurring_P015_202611')).toBe('recurring_P015_202611');
    expect(billDisplayReference('bill-123')).toBe('bill-123');
  });

  it('discloses that the display reference is not unique', () => {
    expect(billDisplayReference('')).toBe('Reference unavailable');
    expect(billReferenceDescription).toContain('not guaranteed unique');
  });
});
