import { execFileSync, spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { loadConfig } from '../src/Config/env';

const repoRoot = path.resolve(__dirname, '../..');
const valid = { ...process.env };

describe('TM-04-01 secrets stay out of the code and are required at start-up', () => {
  const required = [
    'MONGODB_URI', 'JWT_SECRET', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY',
  ];

  it.each(required)('refuses to start when %s is missing', (name) => {
    expect(() => loadConfig({ ...valid, [name]: '' })).toThrow(name);
  });

  it('refuses a short signing secret without showing it (TM-04-08)', () => {
    expect.assertions(2);
    try {
      loadConfig({ ...valid, JWT_SECRET: 'short-secret' });
    } catch (err) {
      expect((err as Error).message).toContain('JWT_SECRET');
      expect((err as Error).message).not.toContain('short-secret');
    }
  });

  it('starts without email, but not with half of the email settings', () => {
    expect(loadConfig({ ...valid, EMAIL_USER: '', EMAIL_PASS: '' }).email).toBeUndefined();
    expect(() => loadConfig({ ...valid, EMAIL_USER: 'a@example.com', EMAIL_PASS: '' })).toThrow('EMAIL_PASS');
  });

  it('refuses a publishable Supabase key', () => {
    expect(() => loadConfig({ ...valid, SUPABASE_SECRET_KEY: 'sb_publishable_example' })).toThrow('Use the secret key');
  });

  it('refuses to run in production without TLS', () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: 'production' })).toThrow('TLS');
    expect(loadConfig({ ...valid, NODE_ENV: 'production', TRUST_PROXY: 'true' }).isProduction).toBe(true);
  });

  it('stops the real server process and names the setting but shows no values (TM-04-08)', () => {
    const result = spawnSync(process.execPath, ['-r', 'ts-node/register/transpile-only', 'src/index.ts'], {
      cwd: path.resolve(__dirname, '..'),
      env: { ...valid, JWT_SECRET: '', SUPABASE_SECRET_KEY: 'value-that-must-not-print' },
      encoding: 'utf8',
    });
    const output = result.stdout + result.stderr;
    expect(result.status).toBe(1);
    expect(output).toContain('Missing required settings: JWT_SECRET');
    expect(output).not.toContain('value-that-must-not-print');
  });

  it('finds no credentials, .env files or user uploads in the tracked files', () => {
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: repoRoot, encoding: 'utf8' })
      .split('\n').filter(Boolean);
    const patterns = [
      /(mongodb(\+srv)?|postgres(ql)?):\/\/[^:\s/"'`]+:[^@\s"'`]+@/, // connection string with a password
      /eyJ[\w-]{15,}\.[\w-]{15,}\.[\w-]{15,}/, // JWT-format API key
      /api_?secret['"]?\s*[:=][^\n]*['"](?=[\w-]*\d)[\w-]{20,}['"]/i, // long value with a digit, not a setting name
      /(JWT_SECRET|jwtSecret)\s*\|\|\s*['"]/, // fallback signing secret
    ];
    const leaks = files
      .filter((file) => /\.(ts|tsx|js|json|html|ya?ml|md|example)$/.test(file) && !file.endsWith('package-lock.json'))
      .filter((file) => fs.existsSync(path.join(repoRoot, file)))
      .filter((file) => patterns.some((p) => p.test(fs.readFileSync(path.join(repoRoot, file), 'utf8'))));

    expect(leaks).toEqual([]);
    expect(files.filter((file) => /(^|\/)\.env($|\.(?!example))/.test(file))).toEqual([]);
    expect(files.filter((file) => file.startsWith('Backend/uploads/'))).toEqual([]);
  });
});
