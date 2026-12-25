import crypto from 'crypto';
import { supabase } from '../utils/supabase';

// Profile photos are shown to other users, so this bucket is public. CVs are not: see cvStorage.ts.
export const PHOTO_BUCKET = 'profile-photos';

export const PHOTO_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export const savePhoto = async (userId: string, file: { buffer: Buffer; mimetype: string }): Promise<string> => {
  const filePath = `${userId}/${crypto.randomUUID()}.${PHOTO_TYPES[file.mimetype]}`;
  const bucket = supabase.storage.from(PHOTO_BUCKET);
  const { error } = await bucket.upload(filePath, file.buffer, { contentType: file.mimetype, upsert: false });
  if (error) throw error;
  return bucket.getPublicUrl(filePath).data.publicUrl;
};

// Deletes only a photo stored under this user's own folder. Photos from before the
// move to Supabase are left alone. A failure is logged and does not stop the request.
export const deletePhoto = async (userId: string, photoUrl?: string | null): Promise<void> => {
  const [, filePath] = (photoUrl || '').split(`/${PHOTO_BUCKET}/`);
  if (!filePath || !filePath.startsWith(`${userId}/`) || !/^[\w-]+\/[\w-]+\.\w+$/.test(filePath)) return;
  const { error } = await supabase.storage.from(PHOTO_BUCKET).remove([filePath]);
  if (error) console.error('Photo delete failed:', error instanceof Error ? error.name : 'unknown error');
};
