import bcrypt from 'bcrypt';
import commonPasswordList from './data/commonPasswords.json';

export const PASSWORD_RULE =
  'Use 8 to 64 characters with upper and lower case letters, a number and a symbol, and avoid common passwords.';

const MIN_LENGTH = 8;
const MAX_LENGTH = 64;
// bcrypt ignores everything after 72 bytes.
const MAX_BYTES = 72;
const BCRYPT_ROUNDS = 12;

const LEET_TO_LETTER: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i' };

const isLetter = (char: string) => char >= 'a' && char <= 'z';

// "P@ssw0rd2024!" -> "password"
const toBaseWord = (password: string): string => {
  const lower = password.toLowerCase();
  let start = 0;
  let end = lower.length;
  while (start < end && !isLetter(lower[start])) start++;
  while (end > start && !isLetter(lower[end - 1])) end--;
  return lower.slice(start, end).replace(/[013457@$!]/g, (char) => LEET_TO_LETTER[char]);
};

const commonBaseWords = new Set(
  [...commonPasswordList.passwords, 'mediconnect'].map(toBaseWord).filter((word) => word.length >= 3)
);

const isCommon = (password: string) => commonBaseWords.has(toBaseWord(password));

export const meetsPasswordPolicy = (password: unknown): password is string =>
  typeof password === 'string' &&
  password.length >= MIN_LENGTH &&
  password.length <= MAX_LENGTH &&
  Buffer.byteLength(password, 'utf8') <= MAX_BYTES &&
  /[a-z]/.test(password) &&
  /[A-Z]/.test(password) &&
  /\d/.test(password) &&
  /[^A-Za-z0-9]/.test(password) &&
  !isCommon(password);

export const hashPassword = (password: string): Promise<string> => bcrypt.hash(password, BCRYPT_ROUNDS);

// Unknown emails still cost a bcrypt compare, so timing does not reveal accounts.
const NO_ACCOUNT_HASH = bcrypt.hashSync('no account has this password', BCRYPT_ROUNDS);

export const passwordMatches = async (password: unknown, storedHash: string | undefined): Promise<boolean> => {
  if (typeof password !== 'string') return false;
  const matches = await bcrypt.compare(password, storedHash ?? NO_ACCOUNT_HASH);
  return matches && storedHash !== undefined;
};
