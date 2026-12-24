import { toast } from 'sonner';

// Phone photos are big, but uploads are downscaled to a ~1600 px JPEG first
// (shrinkPhoto in momentPhotos.ts), so the original size doesn't drive storage
// egress. 25 MB covers full-resolution iPhone shots.
export const MAX_PHOTO_PICK_BYTES = 25 * 1024 * 1024;
const MAX_FILE_SIZE = MAX_PHOTO_PICK_BYTES;
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/jpg', 'image/gif', 'image/webp', 'image/heic', 'image/heif'];
export const MAX_PHOTOS = 10;

// Some desktop browsers report an empty type for .heic/.heif files; trust the extension then.
const HEIF_NAME = /\.(heic|heif)$/i;

export function validatePhotoFile(file: File): boolean {
  const typeOk = ALLOWED_TYPES.includes(file.type) || (!file.type && HEIF_NAME.test(file.name));
  if (!typeOk) {
    toast.error(`Invalid file type: ${file.type}. Only PNG, JPEG, GIF, WebP, HEIC allowed.`);
    return false;
  }
  if (file.size > MAX_FILE_SIZE) {
    toast.error(`File too large (${(file.size / 1024 / 1024).toFixed(1)}MB). Max ${MAX_FILE_SIZE / 1024 / 1024}MB.`);
    return false;
  }
  return true;
}

export function canAddMorePhotos(currentCount: number, adding: number): boolean {
  if (currentCount + adding > MAX_PHOTOS) {
    toast.error(`Max ${MAX_PHOTOS} photos per moment.`);
    return false;
  }
  return true;
}
