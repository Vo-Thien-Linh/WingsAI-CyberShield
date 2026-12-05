import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateStructuredProfileField,
  validateRelationshipStatus,
  validateProfileImageUrl,
  validateBackendProfileUpdate,
} from '../../src/utils/profileValidation.js';

describe('profileValidation unit tests', () => {
  test('profileValidation covers all structured rules, gibberish, relationship options, and image URL checks', () => {
    assert.equal(validateStructuredProfileField('unknown_key', '  abc  ').valid, true);
    assert.equal(validateStructuredProfileField('full_name', 123).valid, false);
    assert.equal(validateStructuredProfileField('full_name', '').valid, false);
    assert.equal(validateStructuredProfileField('bio', '').valid, true);
    assert.equal(validateStructuredProfileField('full_name', 'A').valid, false);
    assert.equal(validateStructuredProfileField('full_name', 'A'.repeat(75)).valid, false);
    assert.equal(validateStructuredProfileField('full_name', 'Nguyennnn').valid, false);
    assert.equal(validateStructuredProfileField('bio', '12345').valid, false);
    assert.equal(validateStructuredProfileField('bio', 'Hello qwerty world').valid, false);
    assert.equal(validateStructuredProfileField('bio', 'Hello\n\n\nWorld').valid, true);
    assert.equal(validateStructuredProfileField('location', '1a').valid, false);
    assert.equal(validateStructuredProfileField('full_name', 'Nguyen 123').valid, false);
    assert.equal(validateStructuredProfileField('full_name', 'Qwerty User').valid, false);
    assert.equal(validateStructuredProfileField('full_name', 'Trần Thị Hoa').valid, true);
    assert.equal(validateStructuredProfileField('location', 'Hanoi @#$').valid, false);
    assert.equal(validateStructuredProfileField('location', 'Bcdfghjkl').valid, false);
    assert.equal(validateStructuredProfileField('workplace', 'Đđđđđđđ').valid, false);
    assert.equal(validateStructuredProfileField('workplace', 'Vng Corp (VN)').valid, true);

    assert.equal(validateRelationshipStatus(null).valid, true);
    assert.equal(validateRelationshipStatus(42).valid, false);
    assert.equal(validateRelationshipStatus('   ').valid, true);
    assert.equal(validateRelationshipStatus('Alien').valid, false);
    assert.equal(validateRelationshipStatus('Độc thân').valid, true);

    assert.equal(validateProfileImageUrl('Avatar', null).valid, true);
    assert.equal(validateProfileImageUrl('Avatar', 99).valid, false);
    assert.equal(validateProfileImageUrl('Avatar', '  ').valid, true);
    assert.equal(validateProfileImageUrl('Avatar', 'https://a.com/x y.png').valid, false);
    assert.equal(validateProfileImageUrl('Avatar', 'ftp://a.com/x.png').valid, false);
    assert.equal(validateProfileImageUrl('Avatar', '/uploads/a.png').valid, true);
    assert.equal(validateProfileImageUrl('Avatar', 'https://a.com/x.png').valid, true);

    const bad = validateBackendProfileUpdate({
      full_name: 'A',
      relationship_status: 'Invalid',
      avatar_url: 'ftp://bad',
      cover_url: 'javascript:alert(1)',
    });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.full_name);
    assert.ok(bad.errors.relationship_status);
    assert.ok(bad.errors.avatar_url);
    assert.ok(bad.errors.cover_url);

    const good = validateBackendProfileUpdate({
      name: 'Nguyễn Văn An',
      bio: 'Kỹ sư kiểm thử',
      jobTitle: 'QA Engineer',
      highSchool: 'THPT Lê Hồng Phong',
      relationship: 'Single',
      avatar_url: '/img/a.png',
      cover_url: 'https://cdn.wings.test/c.png',
    });
    assert.equal(good.valid, true);
    assert.equal(good.sanitized.full_name, 'Nguyễn Văn An');
    assert.equal(good.sanitized.cover_url, 'https://cdn.wings.test/c.png');
  });

});
