import { useEffect, useState } from 'react';
import { X, Lock, Unlock, Plus, Trash2, AlertCircle } from 'lucide-react';
import { api } from '../services/api';

const TERM_OPTIONS = [
  { value: 'all', ar: 'جميع الفصول الدراسية', en: 'All Terms' },
  { value: '1', ar: 'الفصل الدراسي الأول', en: 'Term 1' },
  { value: '2', ar: 'الفصل الدراسي الثاني', en: 'Term 2' },
];

const SCOPE_OPTIONS = [
  { value: 'all', ar: 'جميع عمليات الدرجات', en: 'All Grade Operations' },
  { value: 'month', ar: 'درجات شهر محدد', en: 'Specific Month' },
  { value: 'term_exam', ar: 'اختبار الفصل', en: 'Term Exam' },
  { value: 'final', ar: 'الاختبار النهائي', en: 'Final Exam' },
  { value: 'control', ar: 'الكنترول والرصد السري', en: 'Control Board' },
];

export default function GradeLocksModal({
  selectedYear,
  lang = 'ar',
  darkMode = false,
  onClose,
  setToastMessage,
}) {
  const [locks, setLocks] = useState([]);
  const [classes, setClasses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    term: '1',
    scope_type: 'month',
    month: '1',
    class_id: '',
    reason: '',
  });

  const isArchived = selectedYear?.status === 'archived';

  const loadData = async () => {
    setLoading(true);
    try {
      const [locksRes, classesRes] = await Promise.all([
        api.get('/api/grade-locks'),
        api.get('/api/classes').catch(() => ({ classes: [] })),
      ]);
      setLocks(Array.isArray(locksRes?.grade_locks) ? locksRes.grade_locks : []);
      const clsList = Array.isArray(classesRes?.classes)
        ? classesRes.classes
        : Array.isArray(classesRes)
          ? classesRes
          : [];
      setClasses(clsList);
    } catch (err) {
      setToastMessage?.(
        err?.message || (lang === 'ar' ? 'تعذر تحميل أقفال الدرجات.' : 'Failed to load grade locks.'),
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [locksRes, classesRes] = await Promise.all([
          api.get('/api/grade-locks'),
          api.get('/api/classes').catch(() => ({ classes: [] })),
        ]);
        if (!active) return;
        setLocks(Array.isArray(locksRes?.grade_locks) ? locksRes.grade_locks : []);
        const clsList = Array.isArray(classesRes?.classes)
          ? classesRes.classes
          : Array.isArray(classesRes)
            ? classesRes
            : [];
        setClasses(clsList);
      } catch (err) {
        if (active) {
          setToastMessage?.(
            err?.message || (lang === 'ar' ? 'تعذر تحميل أقفال الدرجات.' : 'Failed to load grade locks.'),
            'error'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [selectedYear?.id, lang, setToastMessage]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        term: form.term,
        scope_type: form.scope_type,
        month: form.scope_type === 'month' ? Number(form.month) : null,
        class_id: form.class_id ? Number(form.class_id) : null,
        reason: form.reason.trim() || null,
      };
      const res = await api.post('/api/grade-locks', payload);
      setToastMessage?.(
        res?.message || (lang === 'ar' ? 'تم تفعيل قفل عمليات الدرجات بنجاح.' : 'Grade lock activated.')
      );
      setForm((p) => ({ ...p, reason: '' }));
      await loadData();
    } catch (err) {
      setToastMessage?.(
        err?.message || (lang === 'ar' ? 'تعذر إنشاء قفل الدرجات.' : 'Failed to create grade lock.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleUnlock = async (lockId) => {
    try {
      const res = await api.delete(`/api/grade-locks/${lockId}`);
      setToastMessage?.(
        res?.message || (lang === 'ar' ? 'تم فك قفل الدرجات بنجاح.' : 'Grade lock removed.')
      );
      await loadData();
    } catch (err) {
      setToastMessage?.(
        err?.message || (lang === 'ar' ? 'تعذر فك قفل الدرجات.' : 'Failed to remove grade lock.'),
        'error'
      );
    }
  };

  const bgColor = darkMode ? '#1e293b' : '#ffffff';
  const textColor = darkMode ? '#f1f5f9' : '#0f172a';
  const borderColor = darkMode ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.35)';

  const labelOf = (options, val) => {
    const found = options.find((o) => o.value === String(val));
    return found ? (lang === 'ar' ? found.ar : found.en) : val;
  };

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
          maxWidth: '780px',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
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
            <Lock size={18} style={{ color: '#7c3aed' }} />
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
              {lang === 'ar'
                ? `إدارة أقفال عمليات الدرجات — العام (${selectedYear?.name || '-'})`
                : `Grade Operation Locks — (${selectedYear?.name || '-'})`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
          >
            <X size={18} />
          </button>
        </div>

        {isArchived && (
          <div
            style={{
              marginBottom: '12px',
              padding: '10px 12px',
              borderRadius: '10px',
              backgroundColor: 'rgba(245,158,11,0.14)',
              border: '1px solid rgba(245,158,11,0.35)',
              color: darkMode ? '#fde68a' : '#92400e',
              fontSize: '12.5px',
              display: 'flex',
              gap: '8px',
              alignItems: 'center',
            }}
          >
            <AlertCircle size={16} />
            <span>
              {lang === 'ar'
                ? 'هذا العام الدراسي مؤرشف للقراءة فقط؛ لا يمكن إضافة أو حذف أقفال درجات عليه.'
                : 'This academic year is archived (read-only); locks cannot be modified.'}
            </span>
          </div>
        )}

        {/* Create Lock Form */}
        {!isArchived && (
          <form
            onSubmit={handleCreate}
            style={{
              padding: '12px',
              borderRadius: '10px',
              border: `1px solid ${borderColor}`,
              backgroundColor: darkMode ? 'rgba(15,23,42,0.45)' : '#f8fafc',
              marginBottom: '14px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))',
              gap: '10px',
              alignItems: 'end',
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                {lang === 'ar' ? 'الفصل الدراسي' : 'Term'}
              </label>
              <select
                value={form.term}
                onChange={(e) => setForm((p) => ({ ...p, term: e.target.value }))}
                style={{ width: '100%', padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '12.5px' }}
              >
                {TERM_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{lang === 'ar' ? o.ar : o.en}</option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                {lang === 'ar' ? 'نطاق القفل' : 'Scope'}
              </label>
              <select
                value={form.scope_type}
                onChange={(e) => setForm((p) => ({ ...p, scope_type: e.target.value }))}
                style={{ width: '100%', padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '12.5px' }}
              >
                {SCOPE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>{lang === 'ar' ? o.ar : o.en}</option>
                ))}
              </select>
            </div>

            {form.scope_type === 'month' && (
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                  {lang === 'ar' ? 'الشهر' : 'Month'}
                </label>
                <select
                  value={form.month}
                  onChange={(e) => setForm((p) => ({ ...p, month: e.target.value }))}
                  style={{ width: '100%', padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '12.5px' }}
                >
                  <option value="1">{lang === 'ar' ? 'الشهر الأول' : 'Month 1'}</option>
                  <option value="2">{lang === 'ar' ? 'الشهر الثاني' : 'Month 2'}</option>
                  <option value="3">{lang === 'ar' ? 'الشهر الثالث' : 'Month 3'}</option>
                </select>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                {lang === 'ar' ? 'الشعبة (اختياري)' : 'Class (Optional)'}
              </label>
              <select
                value={form.class_id}
                onChange={(e) => setForm((p) => ({ ...p, class_id: e.target.value }))}
                style={{ width: '100%', padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '12.5px' }}
              >
                <option value="">{lang === 'ar' ? 'جميع الشعب' : 'All Classes'}</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.grade_ar} - {c.section_ar}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ gridColumn: '1 / -1', display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input
                type="text"
                value={form.reason}
                onChange={(e) => setForm((p) => ({ ...p, reason: e.target.value }))}
                placeholder={lang === 'ar' ? 'سبب القفل (مثال: اعتماد نتائج الشهر الأول)' : 'Lock reason (optional)'}
                style={{ flex: 1, padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '12.5px' }}
              />
              <button
                type="submit"
                disabled={saving}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#7c3aed',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '12.5px',
                  cursor: saving ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                <Plus size={14} />
                <span>{saving ? (lang === 'ar' ? 'جارٍ الحفظ...' : 'Saving...') : (lang === 'ar' ? 'تفعيل قفل' : 'Add Lock')}</span>
              </button>
            </div>
          </form>
        )}

        {/* Active Locks List */}
        <div style={{ overflowY: 'auto', flex: 1, border: `1px solid ${borderColor}`, borderRadius: '10px' }}>
          {loading ? (
            <div style={{ padding: '28px', textAlign: 'center', fontSize: '13px', opacity: 0.75 }}>
              {lang === 'ar' ? 'جارٍ التحميل...' : 'Loading...'}
            </div>
          ) : locks.length === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', fontSize: '13px', opacity: 0.75 }}>
              {lang === 'ar' ? 'لا توجد أقفال درجات مفعّلة لهذا العام الدراسي.' : 'No grade locks configured for this year.'}
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ backgroundColor: darkMode ? 'rgba(15,23,42,0.7)' : '#f8fafc', borderBottom: `1px solid ${borderColor}` }}>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'الفصل' : 'Term'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'النطاق' : 'Scope'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'الشعبة' : 'Class'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'السبب' : 'Reason'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  {!isArchived && <th style={{ padding: '9px 10px', textAlign: 'center' }}>{lang === 'ar' ? 'إجراء' : 'Action'}</th>}
                </tr>
              </thead>
              <tbody>
                {locks.map((lk) => (
                  <tr key={lk.id} style={{ borderBottom: `1px solid ${borderColor}` }}>
                    <td style={{ padding: '8px 10px' }}>{labelOf(TERM_OPTIONS, lk.term)}</td>
                    <td style={{ padding: '8px 10px' }}>
                      {labelOf(SCOPE_OPTIONS, lk.scope_type)}
                      {lk.scope_type === 'month' && lk.month ? ` (${lang === 'ar' ? `شهر ${lk.month}` : `M${lk.month}`})` : ''}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      {lk.school_class
                        ? `${lk.school_class.grade_ar} - ${lk.school_class.section_ar}`
                        : (lang === 'ar' ? 'جميع الشعب' : 'All Classes')}
                    </td>
                    <td style={{ padding: '8px 10px' }}>{lk.reason || '—'}</td>
                    <td style={{ padding: '8px 10px' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 700,
                          backgroundColor: lk.is_locked ? 'rgba(220,38,38,0.12)' : 'rgba(16,185,129,0.12)',
                          color: lk.is_locked ? '#dc2626' : '#059669',
                        }}
                      >
                        {lk.is_locked ? <Lock size={11} /> : <Unlock size={11} />}
                        {lk.is_locked ? (lang === 'ar' ? 'مقفل' : 'Locked') : (lang === 'ar' ? 'مفتوح' : 'Unlocked')}
                      </span>
                    </td>
                    {!isArchived && (
                      <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleUnlock(lk.id)}
                          title={lang === 'ar' ? 'فك القفل' : 'Unlock'}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: '1px solid rgba(220,38,38,0.35)',
                            backgroundColor: 'rgba(220,38,38,0.08)',
                            color: '#dc2626',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={12} />
                          <span>{lang === 'ar' ? 'فك القفل' : 'Remove'}</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
