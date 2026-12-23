import { createHash, randomBytes } from 'node:crypto';

export const newId = (prefix: string) => `${prefix}_${randomBytes(12).toString('hex')}`;
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
