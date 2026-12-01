import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { config } from './config.js';

function key() {
  if (config.passwordKey.length < 32)
    throw new Error('Password encryption requires a key of at least 32 characters');
  return createHash('sha256').update(`grx-account-password-v1:${config.passwordKey}`).digest();
}
export function encryptPassword(password: string): string {
  const iv = randomBytes(12),
    cipher = createCipheriv('aes-256-gcm', key(), iv);
  const ciphertext = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return [
    'v1',
    iv.toString('base64url'),
    cipher.getAuthTag().toString('base64url'),
    ciphertext.toString('base64url'),
  ].join('.');
}
export function decryptPassword(value: string): string {
  const [version, nonce, tag, ciphertext] = value.split('.');
  if (version !== 'v1' || !nonce || !tag || !ciphertext)
    throw new Error('Invalid encrypted password');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(nonce, 'base64url'));
  decipher.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertext, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}
