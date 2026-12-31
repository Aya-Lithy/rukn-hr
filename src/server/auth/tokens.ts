import 'server-only';
import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits. Nobody guesses this, so it needs no slow hash like a password does. */
export const newToken = (): string => randomBytes(32).toString('base64url');

/** What the database keeps. Someone who steals the table cannot sign in with it. */
export const tokenId = (token: string): string => createHash('sha256').update(token).digest('base64url');
