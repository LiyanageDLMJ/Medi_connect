import { supabase } from '../src/utils/supabase';
import { PHOTO_BUCKET, PHOTO_TYPES } from '../src/services/photoStorage';

// Creates the two storage buckets, or corrects their settings. Safe to run again.
const buckets = [
  { name: 'cvdata', public: false, allowedMimeTypes: ['application/pdf'] },
  { name: PHOTO_BUCKET, public: true, allowedMimeTypes: Object.keys(PHOTO_TYPES) },
];

const setup = async () => {
  for (const { name, ...settings } of buckets) {
    const options = { ...settings, fileSizeLimit: 5 * 1024 * 1024 };
    const exists = !(await supabase.storage.getBucket(name)).error;
    const { error } = exists
      ? await supabase.storage.updateBucket(name, options)
      : await supabase.storage.createBucket(name, options);
    if (error) throw new Error(`${name}: ${error.message}`);
    console.log(`${name}: ${exists ? 'updated' : 'created'}, ${settings.public ? 'public' : 'private'}`);
  }
};

setup().catch((err) => {
  console.error('Storage setup failed:', err.message);
  process.exit(1);
});
