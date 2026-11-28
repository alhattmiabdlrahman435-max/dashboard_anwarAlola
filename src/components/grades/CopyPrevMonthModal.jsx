import { useEffect, useState } from 'react';
import { X, Copy, AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react';
import { api } from '../../services/api';

const MONTH_LABELS = {
  m1: 'المحصلة الأولى',
  m2: 'المحصلة الثانية',
  m3: 'المحصلة الثالثة',
};

export default function CopyPrevMonthModal({
  isOpen,
  onClose,
  classId,
  className,
  subjectId,
  subjectName,
  term,
  toMonth,
  onSuccess,
}) {
  const fromMonth = toMonth === 'm3' ? 'm2' : 'm1';
  const [scope, setScope] = useState(subjectId ? 'single_sheet' : 'class_all_subjects');
  const [overwrite, setOverwrite] = useState(false);
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setScope(subjectId ? 'single_sheet' : 'class_all_subjects');
    setOverwrite(false);
    setPreview(null);
    setPreviewError('');
  }, [isOpen, subjectId]);

  useEffect(() => {
    if (!isOpen || (toMonth !== 'm2' && toMonth !== 'm3')) return;
    let active = true;
    setPreviewLoading(true);
    setPreviewError('');
    api.post('/api/grades/copy-month', {
      scope,
      class_id: classId ? Number(classId) : undefined,
      subject_id: subjectId ? Number(subjectId) : undefined,
      term,
      from_month: fromMonth,
      to_month: toMonth,
      overwrite,
      dry_run: true,
    })
      .then((res) => {
        if (!active) return;
        setPreview(res);
      })
      .catch((err) => {
        if (!active) return;
        setPreview(null);
        setPreviewError(err?.response?.data?.message || err?.message || 'تعذر معاينة النسخ.');
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });
    return () => { active = false; };
  }, [isOpen, scope, overwrite, classId, subjectId, term, fromMonth, toMonth]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    setPreviewError('');
    try {
      const res = await api.post('/api/grades/copy-month', {
        scope,
        class_id: classId ? Number(classId) : undefined,
        subject_id: subjectId ? Number(subjectId) : undefined,
        term,
        from_month: fromMonth,
        to_month: toMonth,
        overwrite,
        dry_run: false,
      });
      await onSuccess?.(res);
      onClose();
    } catch (err) {
      setPreviewError(err?.response?.data?.message || err?.message || 'فشلت عملية نسخ درجات الشهر السابق.');
    } finally {
      setSubmitting(false);
    }
  };

  const scopes = [
    ...(subjectId && classId ? [{
      value: 'single_sheet',
      title: `الكشف الحالي فقط (${subjectName} — ${className})`,
      desc: 'نسخ درجات هذه المادة لهذا الفصل فقط.',
    }] : []),
    ...(classId ? [{
      value: 'class_all_subjects',
      title: `جميع المواد لهذا الفصل (${className})`,
      desc: 'نسخ درجات جميع المواد الرقمية المتوافقة لهذا الفصل.',
    }] : []),
    ...(subjectId ? [{
      value: 'all_classes_subject',
      title: `مادة (${subjectName}) لجميع الشعب`,
      desc: 'نسخ درجات هذه المادة عبر جميع الشعب المصرح بها.',
    }] : []),
    {
      value: 'all_classes_all_subjects',
      title: 'جميع المواد وجميع الشعب المتاحة',
      desc: 'نسخ درجات الشهر السابق لكل المواد الرقمية ولكل الشعب المصرح بها.',
    },
  ];

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1300 }}>
      <div
        className="modal-container"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '540px', width: '94%' }}
        dir="rtl"
      >
        <div className="modal-header">
          <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Copy size={18} />
            <span>نسخ درجات الشهر السابق</span>
          </h3>
          <button type="button" className="modal-close-btn" onClick={onClose} aria-label="إغلاق">
            <X size={18} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>

        <div style={{ fontSize: '13px', padding: '10px 12px', borderRadius: '8px', background: '#f0f9ff', border: '1px solid #bae6fd', color: '#0c4a6e', marginBottom: '12px' }}>
          من: <strong>{MONTH_LABELS[fromMonth] || fromMonth}</strong> ⬅ إلى: <strong>{MONTH_LABELS[toMonth] || toMonth}</strong>
          <span style={{ marginInline: '8px', opacity: 0.5 }}>|</span>
          <strong>{term === 'term2' ? 'الفصل الثاني' : 'الفصل الأول'}</strong>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '14px' }}>
          <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#334155' }}>نطاق النسخ:</div>
          {scopes.map((item) => (
            <label
              key={item.value}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '9px 12px',
                borderRadius: '8px',
                border: scope === item.value ? '1.5px solid #0284c7' : '1px solid #e2e8f0',
                background: scope === item.value ? '#f0f9ff' : '#ffffff',
                cursor: 'pointer',
              }}
            >
              <input
                type="radio"
                name="copyMonthScope"
                checked={scope === item.value}
                onChange={() => setScope(item.value)}
                style={{ marginTop: '3px' }}
              />
              <div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#0f172a' }}>{item.title}</div>
                <div style={{ fontSize: '11.5px', color: '#64748b' }}>{item.desc}</div>
              </div>
            </label>
          ))}
        </div>

        <div style={{ marginBottom: '14px', padding: '10px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#f8fafc' }}>
          <div style={{ fontSize: '12.5px', fontWeight: 700, marginBottom: '6px', color: '#334155' }}>سياسة الدرجات الموجودة في الشهر الهدف:</div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer', marginBottom: '5px' }}>
            <input type="radio" name="copyMonthOverwrite" checked={!overwrite} onChange={() => setOverwrite(false)} />
            <span>الخلايا/السجلات الفارغة فقط (الحفاظ على أي درجة مرصودة مسبقاً حتى لو كانت 0)</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer', color: '#b45309', fontWeight: 600 }}>
            <input type="radio" name="copyMonthOverwrite" checked={overwrite} onChange={() => setOverwrite(true)} />
            <span>استبدال الدرجات الموجودة في الشهر الهدف بدرجات الشهر السابق</span>
          </label>
        </div>

        {previewLoading ? (
          <div style={{ padding: '12px', textAlign: 'center', fontSize: '12.5px', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
            <Loader2 size={15} className="spin" />
            <span>جارٍ فحص السجلات المتاحة...</span>
          </div>
        ) : previewError ? (
          <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '12.5px', marginBottom: '12px' }}>
            {previewError}
          </div>
        ) : preview ? (
          <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#f8fafc', border: '1px solid #cbd5e1', fontSize: '12.5px', marginBottom: '14px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div style={{ fontWeight: 700, color: '#0f172a', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <CheckCircle2 size={15} color="#059669" />
              <span>ملخص المعاينة قبل التنفيذ:</span>
            </div>
            <div>• السجلات التي سيتم نسخها: <strong>{preview.copied_count}</strong> سجل (في {preview.classes_affected} شعبة و{preview.subjects_affected} مادة)</div>
            {preview.skipped_existing > 0 && (
              <div style={{ color: '#0369a1' }}>• سيتم الحفاظ على <strong>{preview.skipped_existing}</strong> درجة مرصودة مسبقاً في الشهر الهدف.</div>
            )}
            {overwrite && preview.overwritten_count > 0 && (
              <div style={{ color: '#b45309', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '5px' }}>
                <AlertTriangle size={14} />
                <span>تحذير: سيتم استبدال {preview.overwritten_count} سجل درجة موجود مسبقاً!</span>
              </div>
            )}
            {preview.skipped_locked > 0 && (
              <div style={{ color: '#dc2626' }}>• سيتم تجاوز {preview.skipped_locked} شعبة مقفلة للتعديل.</div>
            )}
            {preview.skipped_incompatible > 0 && (
              <div style={{ color: '#64748b' }}>• تم استثناء {preview.skipped_incompatible} سجل لمواد تقديرية غير رقمية.</div>
            )}
          </div>
        ) : null}

        </div>

        <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
          <button type="button" className="btn-elevated" onClick={onClose} disabled={submitting} style={{ padding: '8px 18px', borderRadius: '8px', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}>
            إلغاء
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={handleConfirm}
            disabled={submitting || previewLoading || !preview || preview.copied_count === 0}
            style={{ padding: '8px 20px', borderRadius: '8px', fontWeight: 700, fontSize: '13px' }}
          >
            {submitting ? 'جارٍ النسخ...' : `تأكيد النسخ (${preview?.copied_count ?? 0})`}
          </button>
        </div>
      </div>
    </div>
  );
}
