import path from 'path';
import dotenv from 'dotenv';

// C-04 / MC-TSP-04 statement 1: every secret comes from the environment, and
// the server must not start when one is missing.
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const REQUIRED = [
  'MONGODB_URI',
  'JWT_SECRET',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'EMAIL_USER',
  'EMAIL_PASS',
] as const;

const MIN_JWT_SECRET_LENGTH = 32;

export interface AppConfig {
  isProduction: boolean;
  port: number;
  frontendUrl: string;
  trustProxy: boolean;
  tls?: { certFile: string; keyFile: string };
  mongoUri: string;
  jwtSecret: string;
  supabase: { url: string; secretKey: string };
  cloudinary: { cloudName: string; apiKey: string; apiSecret: string };
  email: { user: string; pass: string };
}

// Messages name the setting only. They must never include its value.
export class ConfigError extends Error {}

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const read = (name: string) => (source[name] || '').trim();

  const missing = REQUIRED.filter((name) => !read(name));
  if (missing.length > 0) {
    throw new ConfigError(
      `Missing required settings: ${missing.join(', ')}. Copy .env.example to .env and fill them in.`
    );
  }
  if (read('JWT_SECRET').length < MIN_JWT_SECRET_LENGTH) {
    throw new ConfigError(`JWT_SECRET must be at least ${MIN_JWT_SECRET_LENGTH} characters long.`);
  }
  if (!read('SUPABASE_URL').startsWith('https://')) {
    throw new ConfigError('SUPABASE_URL must start with https://.');
  }
  if (read('SUPABASE_SECRET_KEY').startsWith('sb_publishable_')) {
    throw new ConfigError('SUPABASE_SECRET_KEY holds a publishable key. Use the secret key (sb_secret_...).');
  }

  const isProduction = read('NODE_ENV') === 'production';
  const trustProxy = read('TRUST_PROXY') === 'true';
  const certFile = read('TLS_CERT_FILE');
  const keyFile = read('TLS_KEY_FILE');
  if (Boolean(certFile) !== Boolean(keyFile)) {
    throw new ConfigError('TLS_CERT_FILE and TLS_KEY_FILE must be set together.');
  }
  if (isProduction && !certFile && !trustProxy) {
    throw new ConfigError(
      'Production needs TLS. Set TLS_CERT_FILE and TLS_KEY_FILE, or TRUST_PROXY=true behind an HTTPS proxy.'
    );
  }

  return {
    isProduction,
    port: Number(read('PORT')) || 3000,
    frontendUrl: read('FRONTEND_URL') || 'http://localhost:5173',
    trustProxy,
    tls: certFile ? { certFile, keyFile } : undefined,
    mongoUri: read('MONGODB_URI'),
    jwtSecret: read('JWT_SECRET'),
    supabase: {
      url: read('SUPABASE_URL').replace(/\/+$/, ''),
      secretKey: read('SUPABASE_SECRET_KEY'),
    },
    cloudinary: {
      cloudName: read('CLOUDINARY_CLOUD_NAME'),
      apiKey: read('CLOUDINARY_API_KEY'),
      apiSecret: read('CLOUDINARY_API_SECRET'),
    },
    email: { user: read('EMAIL_USER'), pass: read('EMAIL_PASS') },
  };
}

let cached: AppConfig | undefined;

export function getConfig(): AppConfig {
  if (!cached) cached = loadConfig();
  return cached;
}
