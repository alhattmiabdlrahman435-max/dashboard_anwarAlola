import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACADEMIC_YEAR_GUARD_CODES,
  canGovernanceAction,
  formatAcademicYearPrintLabel,
  isAcademicYearGuardError,
  resolveAcademicYearErrorMessage,
} from '../academicYearErrors.js';

test('resolves all Wave 1 protection error codes to clear Arabic and English messages', () => {
  for (const code of ACADEMIC_YEAR_GUARD_CODES) {
    const ar = resolveAcademicYearErrorMessage(code, '', 'ar');
    const en = resolveAcademicYearErrorMessage(code, '', 'en');
    assert.ok(ar.length > 10, `Expected non-empty Arabic message for ${code}`);
    assert.ok(en.length > 10, `Expected non-empty English message for ${code}`);
  }

  // Prefers explicit backend message when provided
  assert.equal(
    resolveAcademicYearErrorMessage('GRADE_PERIOD_LOCKED', 'رسالة مخصصة من الخادم', 'ar'),
    'رسالة مخصصة من الخادم'
  );
});

test('identifies Wave 1 guard errors by status or code without false positives', () => {
  assert.equal(isAcademicYearGuardError(423, null), true);
  assert.equal(isAcademicYearGuardError(423, 'ARCHIVED_YEAR_READONLY'), true);
  assert.equal(isAcademicYearGuardError(423, 'GRADE_PERIOD_LOCKED'), true);
  assert.equal(isAcademicYearGuardError(423, 'FINANCE_DATE_LOCKED'), true);
  assert.equal(isAcademicYearGuardError(403, 'ARCHIVED_YEAR_ACCESS_DENIED'), true);
  assert.equal(isAcademicYearGuardError(409, 'NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED'), true);
  assert.equal(isAcademicYearGuardError(404, null), false);
  assert.equal(isAcademicYearGuardError(500, null), false);
});

test('canGovernanceAction mirrors backend PermissionService strictly (including explicit reopen rule)', () => {
  const admin = { role: 'admin' };
  const superAdmin = { role: 'super_admin' };
  const teacher = { role: 'teacher', permissions: null };
  const fullAccessSupervisor = { role: 'supervisor', permissions: { full_access: true } };
  const explicitReopenSupervisor = {
    role: 'supervisor',
    permissions: { academicYears: { actions: ['reopen', 'audit'] }, gradeLocks: { actions: ['manage'] } },
  };

  assert.equal(canGovernanceAction(admin, 'academicYears', 'reopen'), true);
  assert.equal(canGovernanceAction(superAdmin, 'financialLocks', 'manage'), true);
  assert.equal(canGovernanceAction(teacher, 'academicYears', 'close'), false);
  assert.equal(canGovernanceAction(teacher, 'gradeLocks', 'manage'), false);

  // full_access does NOT implicitly grant academicYears.reopen
  assert.equal(canGovernanceAction(fullAccessSupervisor, 'academicYears', 'close'), true);
  assert.equal(canGovernanceAction(fullAccessSupervisor, 'academicYears', 'reopen'), false);

  // Explicit actions grant only what is explicitly listed
  assert.equal(canGovernanceAction(explicitReopenSupervisor, 'academicYears', 'reopen'), true);
  assert.equal(canGovernanceAction(explicitReopenSupervisor, 'academicYears', 'audit'), true);
  assert.equal(canGovernanceAction(explicitReopenSupervisor, 'academicYears', 'close'), false);
  assert.equal(canGovernanceAction(explicitReopenSupervisor, 'gradeLocks', 'manage'), true);
  assert.equal(canGovernanceAction(explicitReopenSupervisor, 'financialLocks', 'manage'), false);
});

test('formatAcademicYearPrintLabel formats Gregorian and optional Hijri years dynamically', () => {
  assert.equal(
    formatAcademicYearPrintLabel({ name: '2026-2027', hijri_year: '1448-1449هـ' }),
    '1448-1449هـ (2026-2027م)'
  );
  assert.equal(
    formatAcademicYearPrintLabel({ name: '2027-2028', hijri_year: null }),
    '2027-2028م'
  );
});
