// Made-up settings for tests only. No real service is contacted.
Object.assign(process.env, {
  NODE_ENV: 'test',
  MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
  JWT_SECRET: 'test-only-signing-secret-test-only-signing-secret',
  SUPABASE_URL: 'https://example-project.supabase.co',
  SUPABASE_SECRET_KEY: 'test-only',
  EMAIL_USER: '', // email is optional and stays off in tests
  EMAIL_PASS: '',
});
