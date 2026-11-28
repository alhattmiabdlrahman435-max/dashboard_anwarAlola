const STORAGE_KEY = 'anwar_grade_clipboard_v1';
const EVENT_NAME = 'grade_clipboard_changed';

export const COMPONENT_FIELDS = [
  { key: 'homework', label: 'الواجبات', max: 15 },
  { key: 'attendance', label: 'المواظبة', max: 15 },
  { key: 'behavior', label: 'السلوك', max: 10 },
  { key: 'oral', label: 'الشفهي', max: 10 },
  { key: 'written', label: 'التحريري', max: 50 },
];

export const getFieldMeta = (fieldKey) =>
  COMPONENT_FIELDS.find((f) => f.key === fieldKey) || { key: fieldKey, label: fieldKey, max: 100 };

export const readGradeClipboard = () => {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const writeGradeClipboard = (payload) => {
  try {
    if (!payload) {
      sessionStorage.removeItem(STORAGE_KEY);
    } else {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    }
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: payload }));
  } catch {
    // ignore storage quota errors
  }
};

export const subscribeGradeClipboard = (listener) => {
  const handler = (e) => listener(e.detail ?? readGradeClipboard());
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
};

export const checkClipboardCompatibility = (clipboard, target) => {
  if (!clipboard) {
    return { compatible: false, reason: 'الحافظة فارغة.' };
  }
  const srcYear = String(clipboard.academicYearId || 'default');
  const tgtYear = String(target.academicYearId || 'default');
  if (srcYear !== tgtYear) {
    return { compatible: false, reason: 'لا يمكن اللصق بين سنتين دراسيتين مختلفتين.' };
  }
  if (Boolean(clipboard.isDescriptive) !== Boolean(target.isDescriptive)) {
    return {
      compatible: false,
      reason: 'لا يمكن النسخ واللصق بين مادة رقمية ومادة تقديرية غير متوافقة.',
    };
  }
  if (clipboard.mode === 'column') {
    const targetMax = Number(target.maxVal ?? 0);
    const sourceMax = Number(clipboard.source?.maxVal ?? 0);
    if (targetMax > 0 && sourceMax > targetMax) {
      const overMaxCount = (clipboard.entries || []).filter(
        (e) => e.value !== null && e.value !== undefined && Number(e.value) > targetMax
      ).length;
      if (overMaxCount > 0) {
        return {
          compatible: false,
          reason: `العمود الهدف (${target.fieldLabel}) حده الأعلى (${targetMax}) أقل من ${overMaxCount} درجة في العمود المنسوخ (الحد الأعلى للمصدر ${sourceMax}).`,
        };
      }
    }
  }
  return { compatible: true };
};
