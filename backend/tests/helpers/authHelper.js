import jwt from 'jsonwebtoken';
import { loadTestEnv } from './testEnv.js';
import { USERS } from './testDb.js';

loadTestEnv();

const ROLE_TO_USER = {
  user: USERS.regular,
  regular: USERS.regular,
  user2: USERS.regular2,
  regular2: USERS.regular2,
  member: USERS.regular2,
  moderator: USERS.moderator,
  mod: USERS.moderator,
  admin: USERS.admin,
  bannedPerm: USERS.bannedPerm,
  bannedTemp: USERS.bannedTemp,
  bannedExpired: USERS.bannedExpired,
  cooldown: USERS.cooldown,
};

/**
 * Generates a real HS256 JWT signed with process.env.JWT_SECRET_KEY from .env.test.
 * @param {string | { id: string }} userOrRole - Role alias ('user', 'admin', 'moderator', ...), user object, or UUID
 * @param {{ expiresIn?: string | number, secret?: string, extra?: Record<string, any> }} [options]
 */
export function tokenOf(userOrRole = 'user', options = {}) {
  let sub;
  if (typeof userOrRole === 'object' && userOrRole?.id) {
    sub = userOrRole.id;
  } else if (typeof userOrRole === 'string' && ROLE_TO_USER[userOrRole]) {
    sub = ROLE_TO_USER[userOrRole].id;
  } else {
    sub = String(userOrRole);
  }

  const secret = options.secret ?? process.env.JWT_SECRET_KEY;
  const expiresIn = options.expiresIn ?? '1h';
  return jwt.sign({ sub, ...(options.extra || {}) }, secret, {
    algorithm: 'HS256',
    expiresIn,
  });
}

export function authHeader(userOrRole = 'user', options = {}) {
  return `Bearer ${tokenOf(userOrRole, options)}`;
}
