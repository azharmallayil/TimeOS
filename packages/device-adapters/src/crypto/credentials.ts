import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export interface GeneratedDeviceCredential {
  rawSecret: string;
  credentialPrefix: string;
  secretHash: string;
}

export function generateDeviceCredential(): GeneratedDeviceCredential {
  const rawSecret = `tdv_${randomBytes(24).toString('base64url')}`;
  return {
    rawSecret,
    credentialPrefix: rawSecret.slice(0, 12),
    secretHash: hashCredentialSecret(rawSecret),
  };
}

export function hashCredentialSecret(rawSecret: string): string {
  return createHash('sha256').update(rawSecret, 'utf8').digest('hex');
}

export function verifyCredentialSecret(rawSecret: string, expectedHashHex: string): boolean {
  if (!rawSecret || !expectedHashHex) {
    return false;
  }
  const actualHex = hashCredentialSecret(rawSecret);
  const actualBuf = Buffer.from(actualHex, 'utf8');
  const expectedBuf = Buffer.from(expectedHashHex.toLowerCase(), 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Documented ZKTeco ADMS registry Cookie verification digest:
 * MD5(RegistryCode + SerialNumber + SessionID)
 */
export function computeAdmsRegistryToken(
  registryCode: string,
  serialNumber: string,
  sessionId: string,
): string {
  return createHash('md5')
    .update(`${registryCode}${serialNumber}${sessionId}`, 'utf8')
    .digest('hex');
}

export function verifyAdmsRegistryToken(
  providedTokenHex: string,
  registryCode: string,
  serialNumber: string,
  sessionId: string,
): boolean {
  if (!providedTokenHex || !registryCode || !serialNumber) {
    return false;
  }
  const expectedHex = computeAdmsRegistryToken(registryCode, serialNumber, sessionId);
  const actualBuf = Buffer.from(providedTokenHex.trim().toLowerCase(), 'utf8');
  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

function deriveAesKey(encryptionKey: string): Buffer {
  return createHash('sha256').update(encryptionKey, 'utf8').digest();
}

export function encryptDeviceSecret(plainSecret: string, encryptionKey: string): string {
  const key = deriveAesKey(encryptionKey);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${authTag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptDeviceSecret(payload: string, encryptionKey: string): string {
  const parts = payload.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted device secret envelope');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = deriveAesKey(encryptionKey);
  const iv = Buffer.from(ivB64, 'base64url');
  const authTag = Buffer.from(tagB64, 'base64url');
  const encrypted = Buffer.from(dataB64, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}
