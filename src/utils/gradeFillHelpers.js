/**
 * Shared helpers for horizontal (Fill Left) and vertical (Fill Down) grade entry.
 */

export const MONTHLY_FIELDS_ORDER = ['homework', 'attendance', 'behavior', 'oral', 'written'];

export const MONTHLY_FIELD_META = {
  homework: { label: 'الواجبات', max: 15 },
  attendance: { label: 'المواظبة', max: 15 },
  behavior: { label: 'السلوك', max: 10 },
  oral: { label: 'الشفوي', max: 10 },
  written: { label: 'التحريري', max: 50 },
};

/**
 * Compute compatible target fields to the left of `startField` in RTL order.
 * Fields whose max limit is smaller than `val` are returned in `skipped` without modification.
 */
export function getCompatibleLeftFields(
  startField,
  val,
  fieldsOrder = MONTHLY_FIELDS_ORDER,
  fieldMeta = MONTHLY_FIELD_META
) {
  const startIdx = fieldsOrder.indexOf(startField);
  if (startIdx === -1 || startIdx >= fieldsOrder.length - 1) {
    return { compatible: [], skipped: [] };
  }

  const numVal = Number(val);
  const compatible = [];
  const skipped = [];

  for (let i = startIdx + 1; i < fieldsOrder.length; i++) {
    const f = fieldsOrder[i];
    const meta = fieldMeta[f];
    if (!meta) continue;
    if (!Number.isFinite(numVal) || numVal < 0 || numVal > meta.max) {
      skipped.push({ field: f, label: meta.label, max: meta.max });
    } else {
      compatible.push({ field: f, label: meta.label, max: meta.max });
    }
  }

  return { compatible, skipped };
}

export function formatFillLeftMessage(val, compatibleCount, skipped) {
  if (compatibleCount === 0 && skipped.length > 0) {
    const details = skipped.map((s) => `${s.label} (حد ${s.max})`).join('، ');
    return `⚠️ تعذر التعبئة لليسار: الدرجة (${val}) تتجاوز الحد الأقصى للخانات المجاورة (${details}).`;
  }
  if (skipped.length > 0) {
    const details = skipped.map((s) => `${s.label} (حد ${s.max})`).join('، ');
    return `⬅ تم نسخ (${val}) إلى ${compatibleCount} خانة متوافقة، وتم تجاوز (${details}) دون تغيير.`;
  }
  return `⬅ تم نسخ الدرجة (${val}) إلى ${compatibleCount} خانة مجاورة بنجاح.`;
}
