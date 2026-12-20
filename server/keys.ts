import { createHash, randomBytes, randomInt } from 'node:crypto';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** SHA-256 hex of a player key; only this is ever stored. */
export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/** A player key: 128 random bits as base64url (22 chars). */
export function newKey(): string {
  return randomBytes(16).toString('base64url');
}

/** A match code: 6 characters from an alphabet without look-alikes. */
export function newCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}
