import { test } from 'node:test';
import assert from 'node:assert/strict';
import { grantSql } from '../scripts/grant.mjs';
import { MIGRATION, sqlite } from './helpers/d1.mjs';
import { ROLES, assignable, atLeast, can } from '../shared/roles.js';

test('grant gives a level by email and records it; a bad email or level is refused', () => {
  const db = sqlite(MIGRATION);
  db.exec("INSERT INTO users (name, email) VALUES ('Khen', 'khen@example.com'), ('Other', 'other@example.com')");
  db.exec(grantSql('Khen@Example.com', 'owner'));
  assert.deepEqual(db.prepare('SELECT email, role FROM users WHERE id > 0 ORDER BY id').all().map((r) => ({ ...r })), [
    { email: 'khen@example.com', role: 'owner' },
    { email: 'other@example.com', role: 'member' }
  ]);
  assert.deepEqual({ ...db.prepare('SELECT user_id, role, granted_by FROM role_grants').get() }, { user_id: 1, role: 'owner', granted_by: null });
  assert.throws(() => grantSql("x' OR '1'='1@example.com", 'owner'), /not an email address/);
  assert.throws(() => grantSql('khen@example.com', 'god'), /--role must be one of/);
});

test('each level includes the ones below it; only owners make admins', () => {
  assert.deepEqual([...ROLES], ['member', 'editor', 'admin', 'owner']);
  assert.ok(atLeast('admin', 'editor') && !atLeast('member', 'editor'));
  assert.ok(can('member', 'suggest') && !can('member', 'review') && can('editor', 'review'));
  assert.ok(!can('admin', 'manage_admins') && can('owner', 'manage_admins'));
  assert.deepEqual(assignable('admin', 'member', false), ['member', 'editor']);
  assert.deepEqual(assignable('admin', 'admin', false), []);
  assert.deepEqual(assignable('owner', 'admin', false), [...ROLES]);
  assert.deepEqual(assignable('owner', 'owner', true), [], 'nobody changes their own level');
});
