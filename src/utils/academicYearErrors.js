/**
 * Wave 1 Academic Year protection codes & governance permission helpers.
 * Mirrors backend PermissionService & middleware error codes 1:1.
 */

export const ACADEMIC_YEAR_GUARD_CODES = new Set([
  'ARCHIVED_YEAR_READONLY',
  'GRADE_PERIOD_LOCKED',
  'FINANCE_DATE_LOCKED',
  'ARCHIVED_YEAR_ACCESS_DENIED',
  'NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED',
  'CANNOT_CLOSE_CURRENT_YEAR_WITHOUT_REPLACEMENT',
  'USE_CLOSE_ENDPOINT',
  'USE_REOPEN_ENDPOINT',
  'UPCOMING_YEAR_POLICY_BLOCKED',
  'UPCOMING_YEAR_GLOBAL_STUDENT_PROTECTED',
]);

const CODE_MESSAGES = {
  ARCHIVED_YEAR_READONLY: {
    ar: 'العام الدراسي المحدد مغلق ومؤرشف للقراءة فقط. لإجراء أي تعديل يلزم إعادة فتحه رسمياً بصلاحية خاصة وسبب موثّق.',
    en: 'The selected academic year is closed and archived (read-only). Reopening requires special permission and a documented reason.',
  },
  GRADE_PERIOD_LOCKED: {
    ar: 'عمليات الدرجات مقفلة لهذه الفترة أو الشعبة. يرجى مراجعة الإدارة لفك قفل الدرجات.',
    en: 'Grade operations are locked for this period or class. Please contact administration to unlock.',
  },
  FINANCE_DATE_LOCKED: {
    ar: 'العمليات المالية مقفلة لهذا التاريخ بموجب قفل مالي فعّال. لا يمكن التسجيل أو التعديل ضمن فترة القفل.',
    en: 'Financial operations are locked for this date under an active financial lock.',
  },
  ARCHIVED_YEAR_ACCESS_DENIED: {
    ar: 'غير مصرح لك باستعراض بيانات الأعوام الدراسية المؤرشفة.',
    en: 'You are not authorized to access archived academic year data.',
  },
  NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED: {
    ar: 'لا يوجد عام دراسي نشط مفعّل في النظام حالياً. يرجى إنشاء العام الدراسي الأول قبل تنفيذ العمليات التشغيلية.',
    en: 'No active academic year is configured. Please create the first academic year before using operational features.',
  },
  CANNOT_CLOSE_CURRENT_YEAR_WITHOUT_REPLACEMENT: {
    ar: 'لا يمكن إقفال العام الدراسي الحالي دون تحديد عام بديل نشط أو قادم للانتقال الذري إليه.',
    en: 'Cannot close the current academic year without selecting a non-archived replacement year.',
  },
  USE_CLOSE_ENDPOINT: {
    ar: 'يرجى استخدام نافذة إقفال العام الدراسي المخصصة لتوثيق العملية والانتقال الآمن.',
    en: 'Please use the dedicated academic year close dialog.',
  },
  USE_REOPEN_ENDPOINT: {
    ar: 'لا يمكن إعادة فتح عام مؤرشف عبر التعديل العادي؛ يرجى استخدام نافذة إعادة الفتح وتدوين سبب إلزامي.',
    en: 'Archived years must be reopened through the dedicated reopen dialog with a mandatory reason.',
  },
  UPCOMING_YEAR_POLICY_BLOCKED: {
    ar: 'سياسة العام الدراسي القادم تمنع هذه العملية قبل تفعيل العام أو تعديل سياساته التشغيلية من الإدارة.',
    en: 'Upcoming academic year policy blocks this operation until the year is activated or its policy is updated.',
  },
  UPCOMING_YEAR_GLOBAL_STUDENT_PROTECTED: {
    ar: 'لا يمكن تعديل أو حذف البيانات العامة للطالب أثناء العمل على عام دراسي قادم حمايةً لبيانات العام الحالي.',
    en: 'Global student records cannot be modified or deleted while operating in an upcoming academic year.',
  },
};

export function resolveAcademicYearErrorMessage(code, backendMessage = '', lang = 'ar') {
  if (backendMessage && typeof backendMessage === 'string' && backendMessage.trim() !== '') {
    return backendMessage.trim();
  }
  const entry = code ? CODE_MESSAGES[code] : null;
  if (entry) {
    return lang === 'en' ? entry.en : entry.ar;
  }
  return '';
}

export function isAcademicYearGuardError(status, code) {
  if (code && ACADEMIC_YEAR_GUARD_CODES.has(code)) {
    return true;
  }
  return status === 423;
}

/**
 * Mirrors App\Services\PermissionService::can() for Wave 1 governance modules:
 * - academicYears (create, update, set_current, close, reopen, audit, compare, promote, view_archived)
 * - gradeLocks (manage)
 * - financialLocks (manage)
 */
export function canGovernanceAction(user, module, action) {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'super_admin') return true;

  const perms = user.permissions;
  if (!perms || typeof perms !== 'object') return false;

  const explicitMod = perms[module];
  const explicitActions = Array.isArray(explicitMod)
    ? explicitMod
    : Array.isArray(explicitMod?.actions)
      ? explicitMod.actions
      : [];

  // Reopen always requires explicit permission even if full_access is true
  if (module === 'academicYears' && action === 'reopen') {
    return explicitActions.includes('reopen');
  }

  if (perms.full_access === true) return true;

  return explicitActions.includes(action);
}

/**
 * Formats an academic year object into a printable Arabic label (with Hijri year when configured).
 */
export function formatAcademicYearPrintLabel(year) {
  if (!year || !year.name) {
    try {
      const cached = localStorage.getItem('selected_academic_year_label');
      if (cached) return cached;
    } catch {
      // ignore storage errors
    }
    return '';
  }
  const greg = `${year.name}م`;
  return year.hijri_year ? `${year.hijri_year} (${greg})` : greg;
}

export function getActiveAcademicYearPrintLabel() {
  try {
    return localStorage.getItem('selected_academic_year_label') || '';
  } catch {
    return '';
  }
}
