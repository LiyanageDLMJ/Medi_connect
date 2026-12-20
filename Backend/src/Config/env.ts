import path from 'path';
import { isIP } from 'net';
import dotenv from 'dotenv';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const REQUIRED = [
  'MONGODB_URI',
  'JWT_SECRET',
  'SUPABASE_URL',
  'SUPABASE_SECRET_KEY',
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
  email?: { user: string; pass: string }; // optional: password reset is off without it
  dnsServers: string[];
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

  const emailUser = read('EMAIL_USER');
  const emailPass = read('EMAIL_PASS');
  if (Boolean(emailUser) !== Boolean(emailPass)) {
    throw new ConfigError('EMAIL_USER and EMAIL_PASS must be set together.');
  }

  const dnsServers = read('DNS_SERVERS').split(',').map((server) => server.trim()).filter(Boolean);
  if (dnsServers.some((server) => !isIP(server))) {
    throw new ConfigError('DNS_SERVERS must be a comma-separated list of IP addresses.');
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
    email: emailUser ? { user: emailUser, pass: emailPass } : undefined,
    dnsServers,
  };
}

let cached: AppConfig | undefined;

export function getConfig(): AppConfig {
  if (!cached) cached = loadConfig();
  return cached;
}
