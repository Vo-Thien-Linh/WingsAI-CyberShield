import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROLES,
  ROLE_HIERARCHY,
  ROLE_LABELS,
  normalizeRole,
  hasRole,
  getDefaultTabForUser,
} from '../src/utils/rbac.js';

describe('Frontend RBAC utils (src/utils/rbac.js)', () => {
  test('exports consistent role constants, hierarchy, and Vietnamese labels', () => {
    assert.equal(ROLE_HIERARCHY[ROLES.ADMIN] > ROLE_HIERARCHY[ROLES.MODERATOR], true);
    assert.equal(ROLE_HIERARCHY[ROLES.MODERATOR] > ROLE_HIERARCHY[ROLES.USER], true);
    assert.equal(ROLE_LABELS[ROLES.ADMIN], 'Quản trị viên');
    assert.equal(ROLE_LABELS[ROLES.MODERATOR], 'Điều hành viên');
    assert.equal(ROLE_LABELS[ROLES.USER], 'Người dùng');
  });

  test('normalizeRole trims, lowercases, and falls back to user for invalid inputs', () => {
    assert.equal(normalizeRole('  ADMIN '), 'admin');
    assert.equal(normalizeRole('Moderator'), 'moderator');
    assert.equal(normalizeRole('unknown_role'), 'user');
    assert.equal(normalizeRole(null), 'user');
    assert.equal(normalizeRole(''), 'user');
  });

  test('hasRole enforces role hierarchy and legacy isAdmin/is_admin flags', () => {
    assert.equal(hasRole(null, ROLES.USER), false);
    assert.equal(hasRole({ role: 'admin' }, ROLES.ADMIN), true);
    assert.equal(hasRole({ role: 'admin' }, ROLES.MODERATOR), true);
    assert.equal(hasRole({ role: 'moderator' }, ROLES.ADMIN), false);
    assert.equal(hasRole({ role: 'moderator' }, ROLES.MODERATOR), true);
    assert.equal(hasRole({ role: 'user' }, ROLES.MODERATOR), false);
    assert.equal(hasRole({ isAdmin: true }, ROLES.ADMIN), true);
    assert.equal(hasRole({ is_admin: true }, ROLES.MODERATOR), true);
  });

  test('getDefaultTabForUser routes each role to its default landing tab', () => {
    assert.equal(getDefaultTabForUser(null), 'home');
    assert.equal(getDefaultTabForUser({ role: 'admin' }), 'admin');
    assert.equal(getDefaultTabForUser({ role: 'moderator' }), 'moderation');
    assert.equal(getDefaultTabForUser({ role: 'user' }), 'home');
  });
});
