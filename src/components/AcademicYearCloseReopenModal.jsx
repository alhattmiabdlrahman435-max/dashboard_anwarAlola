import { useMemo, useState } from 'react';
import { X, Lock, Unlock, AlertTriangle, ShieldAlert } from 'lucide-react';

export default function AcademicYearCloseReopenModal({
  mode, // 'close' | 'reopen'
  year,
  academicYears = [],
  lang = 'ar',
  darkMode = false,
  onClose,
  onConfirmClose,
  onConfirmReopen,
  setToastMessage,
}) {
  const isClose = mode === 'close';
  const isCurrentYear = Boolean(year?.is_current);

  const replacementCandidates = useMemo(
    () =>
      academicYears.filter(
        (y) => Number(y.id) !== Number(year?.id) && y.status !== 'archived'
      ),
    [academicYears, year]
  );

  const [replacementYearId, setReplacementYearId] = useState(
    replacementCandidates[0]?.id ? String(replacementCandidates[0].id) : ''
  );
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!year) return null;

  const trimmedReason = reason.trim();
  const reopenReasonValid = trimmedReason.length >= 10;
  const closeReplacementValid = !isCurrentYear || Boolean(replacementYearId);

  const canSubmit = isClose
    ? confirmed && closeReplacementValid && !submitting
    : reopenReasonValid && !submitting;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    try {
      if (isClose) {
        const res = await onConfirmClose(year.id, {
          replacement_year_id: isCurrentYear ? Number(replacementYearId) : null,
          reason: trimmedReason || null,
        });
        setToastMessage?.(
          res?.message ||
            (lang === 'ar'
              ? `تم إقفال وأرشفة العام الدراسي (${year.name}) بنجاح.`
              : `Academic year (${year.name}) closed and archived.`)
        );
      } else {
        const res = await onConfirmReopen(year.id, trimmedReason);
        setToastMessage?.(
          res?.message ||
            (lang === 'ar'
              ? `تمت إعادة فتح العام الدراسي (${year.name}) وتوثيق السبب في سجل التدقيق.`
              : `Academic year (${year.name}) reopened and logged.`)
        );
      }
      onClose?.();
    } catch (err) {
      setToastMessage?.(
        err?.message ||
          (lang === 'ar'
            ? 'تعذر إتمام الإجراء على العام الدراسي.'
            : 'Failed to complete academic year action.'),
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const bgColor = darkMode ? '#1e293b' : '#ffffff';
  const textColor = darkMode ? '#f1f5f9' : '#0f172a';
  const borderColor = darkMode ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.45)';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.58)',
        zIndex: 2100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '480px',
          backgroundColor: bgColor,
          color: textColor,
          borderRadius: '14px',
          padding: '20px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.3)',
          direction: lang === 'ar' ? 'rtl' : 'ltr',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '14px',
            paddingBottom: '10px',
            borderBottom: `1px solid ${borderColor}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {isClose ? (
              <Lock size={18} style={{ color: '#b45309' }} />
            ) : (
              <Unlock size={18} style={{ color: '#0369a1' }} />
            )}
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
              {isClose
                ? lang === 'ar'
                  ? `إقفال وأرشفة العام الدراسي (${year.name})`
                  : `Close & Archive Academic Year (${year.name})`
                : lang === 'ar'
                  ? `إعادة فتح العام المؤرشف (${year.name})`
                  : `Reopen Archived Year (${year.name})`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: 'inherit',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {isClose ? (
            <>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(245, 158, 11, 0.12)',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  color: darkMode ? '#fde68a' : '#92400e',
                  fontSize: '12.5px',
                  lineHeight: 1.6,
                  display: 'flex',
                  gap: '8px',
                  alignItems: 'flex-start',
                }}
              >
                <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  {lang === 'ar'
                    ? 'إقفال العام الدراسي يمنع جميع عمليات الكتابة والتعديل التشغيلية عليه (قراءة فقط). ولا يمكن تعديله لاحقاً إلا عبر إعادة فتح رسمية بصلاحية خاصة وسبب موثّق في سجل التدقيق.'
                    : 'Closing this academic year makes it strictly read-only. Future edits require an explicit audited reopen.'}
                </span>
              </div>

              {isCurrentYear && (
                <div>
                  <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                    {lang === 'ar'
                      ? 'العام الدراسي البديل (إلزامي للانتقال الذري) *'
                      : 'Replacement Academic Year (Required) *'}
                  </label>
                  {replacementCandidates.length === 0 ? (
                    <div
                      style={{
                        padding: '10px 12px',
                        borderRadius: '8px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid rgba(239, 68, 68, 0.35)',
                        color: darkMode ? '#fca5a5' : '#991b1b',
                        fontSize: '12.5px',
                      }}
                    >
                      {lang === 'ar'
                        ? 'لا يوجد عام دراسي نشط أو قادم متاح للانتقال إليه. يرجى إنشاء العام الجديد أولاً ثم إعادة المحاولة.'
                        : 'No active or upcoming replacement year available. Please create the next academic year first.'}
                    </div>
                  ) : (
                    <select
                      required
                      value={replacementYearId}
                      onChange={(e) => setReplacementYearId(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: `1px solid ${borderColor}`,
                        backgroundColor: darkMode ? '#0f172a' : '#ffffff',
                        color: textColor,
                        fontSize: '13px',
                      }}
                    >
                      {replacementCandidates.map((cand) => (
                        <option key={cand.id} value={cand.id}>
                          {cand.name} ({cand.status === 'upcoming' ? (lang === 'ar' ? 'قادم' : 'Upcoming') : (lang === 'ar' ? 'نشط' : 'Active')})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 600, marginBottom: '4px' }}>
                  {lang === 'ar' ? 'ملاحظة / سبب الإقفال (اختياري)' : 'Close Note / Reason (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={lang === 'ar' ? 'مثال: اعتماد النتائج النهائية وإغلاق العام الدراسي' : 'e.g. Final results approved'}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: `1px solid ${borderColor}`,
                    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
                    color: textColor,
                    fontSize: '13px',
                    resize: 'vertical',
                  }}
                />
              </div>

              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                <span>
                  {isCurrentYear
                    ? lang === 'ar'
                      ? `أؤكد إقفال العام الحالي (${year.name}) ونقل التفعيل فوراً إلى العام البديل المختار.`
                      : `I confirm closing (${year.name}) and atomically activating the replacement year.`
                    : lang === 'ar'
                      ? `أؤكد إقفال وأرشفة العام (${year.name}) للقراءة فقط.`
                      : `I confirm closing and archiving (${year.name}) as read-only.`}
                </span>
              </label>
            </>
          ) : (
            <>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(14, 165, 233, 0.1)',
                  border: '1px solid rgba(14, 165, 233, 0.35)',
                  color: darkMode ? '#bae6fd' : '#0c4a6e',
                  fontSize: '12.5px',
                  lineHeight: 1.6,
                  display: 'flex',
                  gap: '8px',
                  alignItems: 'flex-start',
                }}
              >
                <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span>
                  {lang === 'ar'
                    ? 'سيتم توثيق إعادة الفتح واسم المستخدم والسبب في سجل التدقيق الدائم (غير قابل للحذف أو التعديل)، مع إبقاء العام الحالي كما هو دون تغيير.'
                    : 'Reopening is permanently logged in the immutable audit log. The current active year will remain unchanged.'}
                </span>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label style={{ fontSize: '12.5px', fontWeight: 700 }}>
                    {lang === 'ar' ? 'سبب إعادة الفتح (إلزامي — 10 أحرف على الأقل) *' : 'Reopen Reason (Mandatory, min 10 chars) *'}
                  </label>
                  <span style={{ fontSize: '11px', color: reopenReasonValid ? '#10b981' : '#dc2626', fontWeight: 700 }}>
                    {trimmedReason.length} / 10
                  </span>
                </div>
                <textarea
                  rows={3}
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={lang === 'ar' ? 'اكتب سبباً واضحاً ومفصلاً لإعادة فتح هذا العام المؤرشف...' : 'Enter a clear, detailed reason for reopening...'}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    border: `1px solid ${reopenReasonValid || trimmedReason.length === 0 ? borderColor : '#ef4444'}`,
                    backgroundColor: darkMode ? '#0f172a' : '#ffffff',
                    color: textColor,
                    fontSize: '13px',
                    resize: 'vertical',
                  }}
                />
              </div>
            </>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '6px' }}>
            <button type="button" className="lang-btn" onClick={onClose} disabled={submitting}>
              {lang === 'ar' ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              style={{
                padding: '8px 16px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: !canSubmit ? '#94a3b8' : isClose ? '#b45309' : '#0369a1',
                color: '#ffffff',
                fontWeight: 700,
                cursor: canSubmit ? 'pointer' : 'not-allowed',
              }}
            >
              {submitting
                ? lang === 'ar'
                  ? 'جارٍ التنفيذ...'
                  : 'Processing...'
                : isClose
                  ? lang === 'ar'
                    ? 'تأكيد الإقفال والأرشفة'
                    : 'Confirm Close'
                  : lang === 'ar'
                    ? 'تأكيد إعادة الفتح'
                    : 'Confirm Reopen'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
