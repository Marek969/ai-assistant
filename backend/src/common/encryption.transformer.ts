import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { ValueTransformer } from 'typeorm';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;
const DEV_FALLBACK_KEY = 'counting-calories-dev-encryption-key';

function getKey(): Buffer {
  return createHash('sha256')
    .update(process.env.DATA_ENCRYPTION_KEY || DEV_FALLBACK_KEY)
    .digest();
}

function encryptValue(value: unknown): string {
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getKey(), iv);
  const serialized = JSON.stringify(value);
  const encrypted = Buffer.concat([cipher.update(serialized, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

function decryptValue<T>(payload: string): T {
  const [ivPart, tagPart, encryptedPart] = payload.split(':');
  const decipher = createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivPart, 'base64'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64'));

  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedPart, 'base64')),
    decipher.final(),
  ]).toString('utf8');

  return JSON.parse(decrypted) as T;
}

function parseLegacyValue<T>(value: string): T {
  const trimmed = value.trim();

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    const entries = trimmed
      .slice(1, -1)
      .split(',')
      .map((entry) => entry.replace(/^"|"$/g, '').trim())
      .filter(Boolean);
    return entries as T;
  }

  if (/^-?\d+(\.\d+)?$/.test(trimmed)) {
    return Number(trimmed) as T;
  }

  if (trimmed === 'true' || trimmed === 'false') {
    return (trimmed === 'true') as T;
  }

  return trimmed as T;
}

export function encryptedTransformer<T>(): ValueTransformer {
  return {
    to(value: T | null | undefined): string | null {
      if (value === null || value === undefined) {
        return null;
      }

      return encryptValue(value);
    },
    from(value: string | null): T | null {
      if (!value) {
        return null;
      }

      if (value.split(':').length === 3) {
        try {
          return decryptValue<T>(value);
        } catch {
          return parseLegacyValue<T>(value);
        }
      }

      return parseLegacyValue<T>(value);
    },
  };
}