// Made-up settings for tests only. No real service is contacted.
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
  JWT_SECRET: 'test-only-signing-secret-test-only-signing-secret',
  SUPABASE_URL: 'https://example-project.supabase.co',
  SUPABASE_SECRET_KEY: 'test-only',
  CLOUDINARY_CLOUD_NAME: 'test-only',
  CLOUDINARY_API_KEY: 'test-only',
  CLOUDINARY_API_SECRET: 'test-only',
  EMAIL_USER: 'test@example.com',
  EMAIL_PASS: 'test-only',
});
