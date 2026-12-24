import { describe, it, expect, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
import { validatePhotoFile } from '@/lib/photoValidation';

describe('validatePhotoFile', () => {
  it('accepts a .heic file whose browser-reported type is empty', () => {
    expect(validatePhotoFile(new File([new Uint8Array(10)], 'IMG_0001.HEIC', { type: '' }))).toBe(true);
  });
  it('still rejects an empty-type file that is not HEIC/HEIF', () => {
    expect(validatePhotoFile(new File([new Uint8Array(10)], 'notes.txt', { type: '' }))).toBe(false);
  });
  it('still rejects a non-image type', () => {
    expect(validatePhotoFile(new File([new Uint8Array(10)], 'a.heic', { type: 'text/plain' }))).toBe(false);
  });
});
