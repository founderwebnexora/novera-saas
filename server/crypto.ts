import crypto from 'node:crypto';

/**
 * Server-side AES-256-GCM envelope encryption for tenant WhatsApp Cloud API tokens.
 * Never import this file from frontend code under src/.
 */
export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
  hint: string;
}

function getMasterKey(): Buffer {
  const hexKey = process.env.TOKEN_ENCRYPTION_KEY;
  if (!hexKey || hexKey.length !== 64) {
    throw new Error('TOKEN_ENCRYPTION_KEY must be a 64-character hex string (32 bytes).');
  }
  return Buffer.from(hexKey, 'hex');
}

export function encryptTenantToken(plaintextToken: string, keyVersion = 1): EncryptedSecret {
  if (!plaintextToken || plaintextToken.trim().length < 16) {
    throw new Error('Invalid Meta system-user access token.');
  }
  const key = getMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintextToken.trim(), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const trimmed = plaintextToken.trim();
  const hint = `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;

  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
    keyVersion,
    hint,
  };
}

export function decryptTenantToken(secret: Omit<EncryptedSecret, 'hint'>): string {
  const key = getMasterKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(secret.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(secret.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(secret.ciphertext, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
