import crypto from 'crypto';
import { getConfig } from '../Config/env';
import { supabase, extractFilePathFromUrl } from '../utils/supabase';

const BUCKET = 'cvdata';

// medical_cvs/<owner id>/<random name>.pdf, or medical_cvs/<name>.pdf for CVs
// uploaded before C-04.
const CV_PATH = /^medical_cvs\/(?:([0-9a-f]{24})\/)?[\w-]+\.pdf$/i;

export const saveCv = async (ownerId: string, content: Buffer): Promise<string> => {
  const filePath = `medical_cvs/${ownerId}/${crypto.randomUUID()}.pdf`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(filePath, content, { contentType: 'application/pdf', upsert: false });
  if (error) throw error;
  // A reference to the object, not a public link. It opens nothing while the bucket is private.
  return `${getConfig().supabase.url}/storage/v1/object/${BUCKET}/${filePath}`;
};

// Returns null unless the stored link points to a CV that belongs to this owner.
// The link is sent by the client, so it cannot be trusted on its own.
export const cvPathForOwner = (storedUrl: string, ownerId: string): string | null => {
  const filePath = extractFilePathFromUrl(storedUrl);
  const match = filePath ? CV_PATH.exec(filePath) : null;
  if (!filePath || !match) return null;
  if (match[1] && match[1] !== ownerId) return null;
  return filePath;
};

export const readCv = async (filePath: string): Promise<Buffer | null> => {
  const { data, error } = await supabase.storage.from(BUCKET).download(filePath);
  if (error || !data) {
    console.error('CV storage read failed:', error instanceof Error ? error.name : 'unknown error');
    return null;
  }
  return Buffer.from(await data.arrayBuffer());
};

export const removeCv = async (storedUrl: string, ownerId: string): Promise<void> => {
  const filePath = cvPathForOwner(storedUrl, ownerId);
  if (!filePath) throw new Error('Stored CV path is not owned by the user');
  const { error } = await supabase.storage.from(BUCKET).remove([filePath]);
  if (error) throw error;
};
