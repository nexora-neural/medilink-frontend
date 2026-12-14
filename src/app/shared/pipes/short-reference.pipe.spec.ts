import { ShortReferencePipe } from './short-reference.pipe';

describe('ShortReferencePipe', () => {
  const pipe = new ShortReferencePipe();

  it('formats UUIDs as short readable references', () => {
    expect(pipe.transform('a4be00df-1234-4abc-8def-1234567890ab', 'REQ')).toBe('#REQ-A4BE00DF');
  });

  it('keeps existing human-readable references unchanged', () => {
    expect(pipe.transform('REQ-2048', 'REQ')).toBe('REQ-2048');
    expect(pipe.transform(null)).toBe('—');
  });
});
