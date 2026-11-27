import { useEffect, useState } from 'react';
import { X, Settings, Calendar, Layers, Copy, Shield, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import { api } from '../services/api';

const WEEK_DAYS = [
  { key: 'saturday', ar: 'السبت', en: 'Sat' },
  { key: 'sunday', ar: 'الأحد', en: 'Sun' },
  { key: 'monday', ar: 'الاثنين', en: 'Mon' },
  { key: 'tuesday', ar: 'الثلاثاء', en: 'Tue' },
  { key: 'wednesday', ar: 'الأربعاء', en: 'Wed' },
  { key: 'thursday', ar: 'الخميس', en: 'Thu' },
  { key: 'friday', ar: 'الجمعة', en: 'Fri' },
];

const COPY_MODULES = [
  { key: 'schedules', ar: 'الجداول الدراسية الأسبوعية', en: 'Weekly Schedules' },
  { key: 'teacher_subjects', ar: 'توزيع المعلمين على المواد والشعب', en: 'Teacher Subject Assignments' },
  { key: 'supervisor_classes', ar: 'توزيع المشرفين على الفصول', en: 'Supervisor Class Assignments' },
  { key: 'exam_committees', ar: 'ترقيم لجان الاختبارات', en: 'Exam Committees' },
  { key: 'academic_year_classes', ar: 'الشعب المفعّلة للعام', en: 'Activated Year Classes' },
  { key: 'holidays', ar: 'الإجازات المدرسية', en: 'School Holidays' },
];

const POLICY_FLAGS = [
  { key: 'allow_enrollment', ar: 'السماح بتسجيل الطلاب وقبول القيود', en: 'Allow Student Enrollment' },
  { key: 'allow_schedules', ar: 'السماح بإعداد الجداول الدراسية', en: 'Allow Schedules Setup' },
  { key: 'allow_payments', ar: 'السماح بتسجيل الدفعات المالية', en: 'Allow Financial Payments' },
  { key: 'allow_assignments', ar: 'السماح بإضافة الواجبات', en: 'Allow Assignments' },
  { key: 'allow_grades', ar: 'السماح برصد الدرجات والكنترول', en: 'Allow Grades & Control' },
  { key: 'allow_attendance', ar: 'السماح بتسجيل الحضور والغياب', en: 'Allow Attendance' },
  { key: 'block_global_student_mutation', ar: 'حماية جدول الطلاب العام من التعديل/الحذف', en: 'Protect Global Student Records' },
];

export default function SchoolGovernanceHubModal({
  academicYears = [],
  selectedYear,
  lang = 'ar',
  darkMode = false,
  onClose,
  setToastMessage,
  onRefreshYears,
}) {
  const [activeTab, setActiveTab] = useState('settings'); // settings | holidays | structure | copy_policies
  const [loading, setLoading] = useState(false);

  // Tab 1: School settings
  const [settings, setSettings] = useState({
    school_name_ar: '',
    school_name_en: '',
    ministry_name_ar: '',
    directorate_name_ar: '',
    principal_name_ar: '',
    phone: '',
    email: '',
    address_ar: '',
    working_days: ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday'],
    periods_per_day: 7,
    descriptive_policy: {
      estimates: [
        { label: 'ممتاز', label_en: 'Excellent', sort_order: 1, is_passing: true },
        { label: 'جيد جداً', label_en: 'Very Good', sort_order: 2, is_passing: true },
        { label: 'جيد', label_en: 'Good', sort_order: 3, is_passing: true },
        { label: 'مقبول', label_en: 'Acceptable', sort_order: 4, is_passing: true },
        { label: 'ضعيف', label_en: 'Weak', sort_order: 5, is_passing: false },
      ],
      affects_promotion: false,
      require_before_certificate: false,
      certificate_display_mode: 'inline_table',
    },
  });

  // Tab 2: Holidays
  const [holidays, setHolidays] = useState([]);
  const [holidayForm, setHolidayForm] = useState({ name: '', start_date: '', end_date: '', type: 'official' });

  // Tab 3: Structure
  const [stages, setStages] = useState([]);
  const [newGradeForm, setNewGradeForm] = useState({ stage_id: '', name_ar: '', name_en: '' });

  // Tab 4: Selective Copy + Upcoming Year Policies
  const currentYear = academicYears.find((y) => y.is_current) || academicYears[0];
  const upcomingYear = academicYears.find((y) => y.status === 'upcoming') || academicYears.find((y) => y.id !== currentYear?.id) || currentYear;
  const [copySourceId, setCopySourceId] = useState(String(currentYear?.id || ''));
  const [copyTargetId, setCopyTargetId] = useState(String(upcomingYear?.id || ''));
  const [copyModules, setCopyModules] = useState(['schedules', 'teacher_subjects', 'supervisor_classes']);
  const [copyPreview, setCopyPreview] = useState(null);

  const [policyYearId, setPolicyYearId] = useState(String(upcomingYear?.id || ''));
  const [policies, setPolicies] = useState({
    allow_enrollment: true,
    allow_schedules: true,
    allow_payments: true,
    allow_assignments: false,
    allow_grades: false,
    allow_attendance: false,
    block_global_student_mutation: true,
  });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [setRes, holRes, strRes] = await Promise.all([
          api.get('/api/school-settings').catch(() => null),
          api.get('/api/school-holidays').catch(() => null),
          api.get('/api/academic-structure').catch(() => null),
        ]);
        if (!active) return;
        if (setRes?.settings) {
          setSettings((p) => ({ ...p, ...setRes.settings }));
          try {
            localStorage.setItem('school_settings_cache', JSON.stringify(setRes.settings));
          } catch {
            // ignore storage quota errors
          }
        }
        if (Array.isArray(holRes?.holidays)) setHolidays(holRes.holidays);
        if (Array.isArray(strRes?.stages)) {
          setStages(strRes.stages);
          if (strRes.stages[0]?.id) {
            setNewGradeForm((p) => ({ ...p, stage_id: p.stage_id || String(strRes.stages[0].id) }));
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [selectedYear?.id]);

  const handlePolicyYearChange = (nextYearId) => {
    setPolicyYearId(nextYearId);
    const yr = academicYears.find((y) => String(y.id) === String(nextYearId));
    if (yr?.policies_json && typeof yr.policies_json === 'object') {
      setPolicies((p) => ({ ...p, ...yr.policies_json }));
    }
  };

  const toggleDay = (dayKey) => {
    setSettings((p) => {
      const exists = p.working_days.includes(dayKey);
      const next = exists ? p.working_days.filter((d) => d !== dayKey) : [...p.working_days, dayKey];
      return { ...p, working_days: next.length ? next : p.working_days };
    });
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.put('/api/school-settings', settings);
      if (res?.settings) {
        setSettings((p) => ({ ...p, ...res.settings }));
        localStorage.setItem('school_settings_cache', JSON.stringify(res.settings));
      }
      setToastMessage?.(res?.message || (lang === 'ar' ? 'تم حفظ إعدادات المدرسة.' : 'School settings saved.'));
    } catch (err) {
      setToastMessage?.(err?.message || 'فشل حفظ الإعدادات', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleAddHoliday = async (e) => {
    e.preventDefault();
    if (!holidayForm.name || !holidayForm.start_date || !holidayForm.end_date) return;
    setLoading(true);
    try {
      const res = await api.post('/api/school-holidays', holidayForm);
      setToastMessage?.(res?.message || 'تمت إضافة الإجازة.');
      setHolidayForm({ name: '', start_date: '', end_date: '', type: 'official' });
      const holRes = await api.get('/api/school-holidays');
      setHolidays(Array.isArray(holRes?.holidays) ? holRes.holidays : []);
    } catch (err) {
      setToastMessage?.(err?.message || 'تعذر إضافة الإجازة', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteHoliday = async (id) => {
    try {
      await api.delete(`/api/school-holidays/${id}`);
      setHolidays((p) => p.filter((h) => h.id !== id));
      setToastMessage?.(lang === 'ar' ? 'تم حذف الإجازة.' : 'Holiday removed.');
    } catch (err) {
      setToastMessage?.(err?.message || 'تعذر حذف الإجازة', 'error');
    }
  };

  const handleAddGradeLevel = async (e) => {
    e.preventDefault();
    if (!newGradeForm.stage_id || !newGradeForm.name_ar.trim()) return;
    setLoading(true);
    try {
      await api.post('/api/grade-levels', {
        stage_id: Number(newGradeForm.stage_id),
        name_ar: newGradeForm.name_ar.trim(),
        name_en: newGradeForm.name_en.trim() || null,
      });
      setToastMessage?.(lang === 'ar' ? 'تمت إضافة الصف الدراسي بنجاح.' : 'Grade level added.');
      setNewGradeForm((p) => ({ ...p, name_ar: '', name_en: '' }));
      const strRes = await api.get('/api/academic-structure');
      if (Array.isArray(strRes?.stages)) setStages(strRes.stages);
    } catch (err) {
      setToastMessage?.(err?.message || 'تعذر إضافة الصف الدراسي', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handlePreviewCopy = async () => {
    if (!copySourceId || !copyTargetId || copyModules.length === 0) return;
    setLoading(true);
    try {
      const res = await api.post(`/api/academic-years/${copyTargetId}/copy-setup/preview`, {
        source_year_id: Number(copySourceId),
        modules: copyModules,
      });
      setCopyPreview(res?.preview || null);
    } catch (err) {
      setToastMessage?.(err?.message || 'تعذر معاينة النسخ', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleExecuteCopy = async () => {
    if (!copySourceId || !copyTargetId || copyModules.length === 0) return;
    setLoading(true);
    try {
      const res = await api.post(`/api/academic-years/${copyTargetId}/copy-setup/execute`, {
        source_year_id: Number(copySourceId),
        modules: copyModules,
      });
      setToastMessage?.(res?.message || 'تم تنفيذ النسخ الانتقائي بنجاح.');
      setCopyPreview(null);
    } catch (err) {
      setToastMessage?.(err?.message || 'تعذر تنفيذ النسخ', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSavePolicies = async () => {
    if (!policyYearId) return;
    setLoading(true);
    try {
      const res = await api.put(`/api/academic-years/${policyYearId}/policies`, policies);
      setToastMessage?.(res?.message || 'تم تحديث سياسات العام الدراسي.');
      await onRefreshYears?.();
    } catch (err) {
      setToastMessage?.(err?.message || 'تعذر حفظ السياسات', 'error');
    } finally {
      setLoading(false);
    }
  };

  const bgColor = darkMode ? '#1e293b' : '#ffffff';
  const textColor = darkMode ? '#f1f5f9' : '#0f172a';
  const borderColor = darkMode ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.35)';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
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
          maxWidth: '880px',
          maxHeight: '90vh',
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', paddingBottom: '10px', borderBottom: `1px solid ${borderColor}` }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Settings size={18} style={{ color: '#2563eb' }} />
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
              {lang === 'ar' ? 'مركز إعدادات المدرسة والتقويم والهيكل والنسخ الانتقائي' : 'School Settings, Calendar, Structure & Setup Copy'}
            </h3>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}>
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: '6px', marginBottom: '14px', flexWrap: 'wrap' }}>
          {[
            { id: 'settings', icon: Settings, ar: 'إعدادات المدرسة والدوام', en: 'School & Working Days' },
            { id: 'holidays', icon: Calendar, ar: 'الإجازات المدرسية', en: 'Holidays' },
            { id: 'structure', icon: Layers, ar: 'الهيكل الأكاديمي', en: 'Academic Structure' },
            { id: 'copy_policies', icon: Copy, ar: 'النسخ الانتقائي وسياسات القادم', en: 'Copy Setup & Policies' },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${active ? '#2563eb' : borderColor}`,
                  backgroundColor: active ? 'rgba(37,99,235,0.12)' : 'transparent',
                  color: active ? '#2563eb' : textColor,
                  fontWeight: 700,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                <Icon size={14} />
                <span>{lang === 'ar' ? tab.ar : tab.en}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div style={{ overflowY: 'auto', flex: 1, paddingInlineEnd: '4px' }}>
          {activeTab === 'settings' && (
            <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>{lang === 'ar' ? 'اسم المدرسة الرسمي (عربي) *' : 'School Name (AR) *'}</label>
                  <input required value={settings.school_name_ar || ''} onChange={(e) => setSettings((p) => ({ ...p, school_name_ar: e.target.value }))} style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>{lang === 'ar' ? 'اسم المدرسة (إنجليزي)' : 'School Name (EN)'}</label>
                  <input value={settings.school_name_en || ''} onChange={(e) => setSettings((p) => ({ ...p, school_name_en: e.target.value }))} style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>{lang === 'ar' ? 'الجهة / الوزارة' : 'Ministry'}</label>
                  <input value={settings.ministry_name_ar || ''} onChange={(e) => setSettings((p) => ({ ...p, ministry_name_ar: e.target.value }))} style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>{lang === 'ar' ? 'اسم مدير المدرسة' : 'Principal Name'}</label>
                  <input value={settings.principal_name_ar || ''} onChange={(e) => setSettings((p) => ({ ...p, principal_name_ar: e.target.value }))} style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>{lang === 'ar' ? 'الهاتف' : 'Phone'}</label>
                  <input value={settings.phone || ''} onChange={(e) => setSettings((p) => ({ ...p, phone: e.target.value }))} style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>{lang === 'ar' ? 'عدد الحصص اليومية' : 'Periods / Day'}</label>
                  <input type="number" min={1} max={12} value={settings.periods_per_day || 7} onChange={(e) => setSettings((p) => ({ ...p, periods_per_day: Number(e.target.value) }))} style={{ width: '100%', padding: '7px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, marginBottom: '6px' }}>
                  {lang === 'ar' ? 'أيام الدوام الأسبوعي الرسمية (مصدر حقيقة واحد للنظام):' : 'Official Weekly Working Days:'}
                </label>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {WEEK_DAYS.map((d) => {
                    const checked = settings.working_days.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleDay(d.key)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '999px',
                          border: `1px solid ${checked ? '#059669' : borderColor}`,
                          backgroundColor: checked ? 'rgba(16,185,129,0.14)' : 'transparent',
                          color: checked ? '#047857' : textColor,
                          fontWeight: 700,
                          fontSize: '12px',
                          cursor: 'pointer',
                        }}
                      >
                        {checked ? '✓ ' : ''}{lang === 'ar' ? d.ar : d.en}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Descriptive Subjects Policy */}
              <div style={{ padding: '12px', borderRadius: '10px', border: `1px solid ${borderColor}`, backgroundColor: darkMode ? 'rgba(255,255,255,0.03)' : '#f8fafc', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                <div style={{ fontSize: '13px', fontWeight: 800, color: '#2563eb' }}>
                  {lang === 'ar' ? 'سياسة المواد التقديرية والترحيل والشهادات' : 'Descriptive Subjects Policy'}
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', fontSize: '12.5px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.descriptive_policy?.affects_promotion)}
                      onChange={(e) => setSettings((p) => ({
                        ...p,
                        descriptive_policy: { ...(p.descriptive_policy || {}), affects_promotion: e.target.checked },
                      }))}
                    />
                    {lang === 'ar' ? 'تؤثر المواد التقديرية في قرار النجاح والترحيل' : 'Affects Promotion'}
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={Boolean(settings.descriptive_policy?.require_before_certificate)}
                      onChange={(e) => setSettings((p) => ({
                        ...p,
                        descriptive_policy: { ...(p.descriptive_policy || {}), require_before_certificate: e.target.checked },
                      }))}
                    />
                    {lang === 'ar' ? 'اشتراط اكتمال رصد التقديرات قبل الشهادة' : 'Require Before Certificate'}
                  </label>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <label style={{ fontSize: '12px', fontWeight: 700 }}>
                    {lang === 'ar' ? 'طريقة عرض المواد التقديرية في الشهادة:' : 'Certificate Display Mode:'}
                  </label>
                  <select
                    value={settings.descriptive_policy?.certificate_display_mode || 'inline_table'}
                    onChange={(e) => setSettings((p) => ({
                      ...p,
                      descriptive_policy: { ...(p.descriptive_policy || {}), certificate_display_mode: e.target.value },
                    }))}
                    style={{ padding: '6px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '12.5px' }}
                  >
                    <option value="inline_table">{lang === 'ar' ? 'ضمن جدول الشهادة الرئيسي' : 'Inline in Main Table'}</option>
                    <option value="separate_section">{lang === 'ar' ? 'في قسم مستقل أسفل الشهادة' : 'Separate Section'}</option>
                  </select>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <span style={{ fontSize: '12px', fontWeight: 700 }}>
                      {lang === 'ar' ? 'قائمة التقديرات الوصفية المعتمدة:' : 'Descriptive Estimates:'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setSettings((p) => {
                        const list = Array.isArray(p.descriptive_policy?.estimates) ? p.descriptive_policy.estimates : [];
                        return {
                          ...p,
                          descriptive_policy: {
                            ...(p.descriptive_policy || {}),
                            estimates: [...list, { label: '', label_en: '', sort_order: list.length + 1, is_passing: true }],
                          },
                        };
                      })}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '4px 8px', borderRadius: '6px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '11.5px', fontWeight: 700, cursor: 'pointer' }}
                    >
                      <Plus size={12} /> {lang === 'ar' ? 'إضافة تقدير' : 'Add Estimate'}
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {(settings.descriptive_policy?.estimates || []).map((est, idx) => (
                      <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr auto auto', gap: '6px', alignItems: 'center' }}>
                        <input
                          required
                          placeholder={lang === 'ar' ? 'التقدير (عربي)' : 'Label (AR)'}
                          value={est.label || ''}
                          onChange={(e) => setSettings((p) => {
                            const next = [...(p.descriptive_policy?.estimates || [])];
                            next[idx] = { ...next[idx], label: e.target.value };
                            return { ...p, descriptive_policy: { ...(p.descriptive_policy || {}), estimates: next } };
                          })}
                          style={{ padding: '5px 8px', borderRadius: '6px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '12px' }}
                        />
                        <input
                          placeholder={lang === 'ar' ? 'Label (EN)' : 'Label (EN)'}
                          value={est.label_en || ''}
                          onChange={(e) => setSettings((p) => {
                            const next = [...(p.descriptive_policy?.estimates || [])];
                            next[idx] = { ...next[idx], label_en: e.target.value };
                            return { ...p, descriptive_policy: { ...(p.descriptive_policy || {}), estimates: next } };
                          })}
                          style={{ padding: '5px 8px', borderRadius: '6px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor, fontSize: '12px' }}
                        />
                        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '11.5px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                          <input
                            type="checkbox"
                            checked={est.is_passing !== false}
                            onChange={(e) => setSettings((p) => {
                              const next = [...(p.descriptive_policy?.estimates || [])];
                              next[idx] = { ...next[idx], is_passing: e.target.checked };
                              return { ...p, descriptive_policy: { ...(p.descriptive_policy || {}), estimates: next } };
                            })}
                          />
                          {lang === 'ar' ? 'ناجح' : 'Passing'}
                        </label>
                        {(settings.descriptive_policy?.estimates || []).length > 1 && (
                          <button
                            type="button"
                            onClick={() => setSettings((p) => {
                              const next = (p.descriptive_policy?.estimates || []).filter((_, i) => i !== idx)
                                .map((item, i) => ({ ...item, sort_order: i + 1 }));
                              return { ...p, descriptive_policy: { ...(p.descriptive_policy || {}), estimates: next } };
                            })}
                            style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', padding: '4px' }}
                            title={lang === 'ar' ? 'حذف التقدير' : 'Remove'}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" disabled={loading} style={{ padding: '8px 18px', borderRadius: '8px', border: 'none', backgroundColor: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  {loading ? '...' : (lang === 'ar' ? 'حفظ الإعدادات والتقويم' : 'Save Settings')}
                </button>
              </div>
            </form>
          )}

          {activeTab === 'holidays' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <form onSubmit={handleAddHoliday} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px', alignItems: 'end', padding: '10px', border: `1px solid ${borderColor}`, borderRadius: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '3px' }}>{lang === 'ar' ? 'اسم الإجازة *' : 'Holiday Name *'}</label>
                  <input required value={holidayForm.name} onChange={(e) => setHolidayForm((p) => ({ ...p, name: e.target.value }))} placeholder="إجازة منتصف العام" style={{ width: '100%', padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '3px' }}>{lang === 'ar' ? 'من تاريخ *' : 'Start Date *'}</label>
                  <input type="date" required value={holidayForm.start_date} onChange={(e) => setHolidayForm((p) => ({ ...p, start_date: e.target.value }))} style={{ width: '100%', padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '3px' }}>{lang === 'ar' ? 'إلى تاريخ *' : 'End Date *'}</label>
                  <input type="date" required value={holidayForm.end_date} onChange={(e) => setHolidayForm((p) => ({ ...p, end_date: e.target.value }))} style={{ width: '100%', padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <button type="submit" disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '5px', padding: '8px 12px', borderRadius: '8px', border: 'none', backgroundColor: '#059669', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  <Plus size={14} /> {lang === 'ar' ? 'إضافة إجازة' : 'Add'}
                </button>
              </form>

              {holidays.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px', opacity: 0.7, fontSize: '13px' }}>
                  {lang === 'ar' ? 'لا توجد إجازات مسجلة لهذا العام الدراسي.' : 'No holidays registered for this year.'}
                </div>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                  <thead>
                    <tr style={{ borderBottom: `1px solid ${borderColor}` }}>
                      <th style={{ padding: '8px', textAlign: 'start' }}>{lang === 'ar' ? 'الإجازة' : 'Holiday'}</th>
                      <th style={{ padding: '8px', textAlign: 'start' }}>{lang === 'ar' ? 'من' : 'From'}</th>
                      <th style={{ padding: '8px', textAlign: 'start' }}>{lang === 'ar' ? 'إلى' : 'To'}</th>
                      <th style={{ padding: '8px', textAlign: 'center' }}>{lang === 'ar' ? 'حذف' : 'Delete'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {holidays.map((h) => (
                      <tr key={h.id} style={{ borderBottom: `1px solid ${borderColor}` }}>
                        <td style={{ padding: '8px', fontWeight: 600 }}>{h.name}</td>
                        <td style={{ padding: '8px', fontFamily: 'monospace' }}>{h.start_date}</td>
                        <td style={{ padding: '8px', fontFamily: 'monospace' }}>{h.end_date}</td>
                        <td style={{ padding: '8px', textAlign: 'center' }}>
                          <button type="button" onClick={() => handleDeleteHoliday(h.id)} style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}>
                            <Trash2 size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {activeTab === 'structure' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <form onSubmit={handleAddGradeLevel} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'end', padding: '10px', border: `1px solid ${borderColor}`, borderRadius: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '3px' }}>{lang === 'ar' ? 'المرحلة' : 'Stage'}</label>
                  <select value={newGradeForm.stage_id} onChange={(e) => setNewGradeForm((p) => ({ ...p, stage_id: e.target.value }))} style={{ padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }}>
                    {stages.map((st) => <option key={st.id} value={st.id}>{st.name_ar}</option>)}
                  </select>
                </div>
                <div style={{ flex: 1, minWidth: '160px' }}>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '3px' }}>{lang === 'ar' ? 'اسم الصف الجديد (عربي) *' : 'New Grade (AR) *'}</label>
                  <input required value={newGradeForm.name_ar} onChange={(e) => setNewGradeForm((p) => ({ ...p, name_ar: e.target.value }))} placeholder="الصف الأول الثانوي" style={{ width: '100%', padding: '7px 8px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }} />
                </div>
                <button type="submit" disabled={loading} style={{ padding: '8px 14px', borderRadius: '8px', border: 'none', backgroundColor: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>
                  <Plus size={14} /> {lang === 'ar' ? 'إضافة صف' : 'Add Grade'}
                </button>
              </form>

              {stages.map((st) => (
                <div key={st.id} style={{ border: `1px solid ${borderColor}`, borderRadius: '10px', padding: '10px 12px' }}>
                  <div style={{ fontWeight: 800, fontSize: '13.5px', marginBottom: '8px', color: '#2563eb' }}>{st.name_ar}</div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {(st.grade_levels || []).map((gl) => (
                      <span key={gl.id} style={{ padding: '4px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, fontSize: '12px', fontWeight: 600 }}>
                        {gl.name_ar} ({(gl.classes || []).length} {lang === 'ar' ? 'شعب' : 'cls'})
                        {gl.next_grade_level ? ` ← ${gl.next_grade_level.name_ar}` : (gl.is_terminal ? ' 🎓' : '')}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'copy_policies' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              {/* Upcoming Year Policies (DEC-02) */}
              <div style={{ border: `1px solid ${borderColor}`, borderRadius: '10px', padding: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '13.5px', marginBottom: '10px' }}>
                  <Shield size={15} style={{ color: '#0369a1' }} />
                  <span>{lang === 'ar' ? 'سياسات العام الدراسي القادم (Upcoming Policies)' : 'Upcoming Academic Year Policies'}</span>
                </div>
                <div style={{ marginBottom: '10px' }}>
                  <select value={policyYearId} onChange={(e) => handlePolicyYearChange(e.target.value)} style={{ padding: '6px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }}>
                    {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name} ({y.status})</option>)}
                  </select>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '8px', marginBottom: '10px' }}>
                  {POLICY_FLAGS.map((f) => (
                    <label key={f.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={Boolean(policies[f.key])} onChange={(e) => setPolicies((p) => ({ ...p, [f.key]: e.target.checked }))} />
                      <span>{lang === 'ar' ? f.ar : f.en}</span>
                    </label>
                  ))}
                </div>
                <button type="button" onClick={handleSavePolicies} disabled={loading} style={{ padding: '7px 14px', borderRadius: '8px', border: 'none', backgroundColor: '#0369a1', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '12.5px' }}>
                  {lang === 'ar' ? 'حفظ سياسات العام' : 'Save Policies'}
                </button>
              </div>

              {/* Selective Setup Copy (DEC-05) */}
              <div style={{ border: `1px solid ${borderColor}`, borderRadius: '10px', padding: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 800, fontSize: '13.5px', marginBottom: '10px' }}>
                  <Copy size={15} style={{ color: '#0f766e' }} />
                  <span>{lang === 'ar' ? 'النسخ الانتقائي لتجهيزات العام من عام سابق (دون تعديل المصدر)' : 'Selective Setup Copy from Previous Year'}</span>
                </div>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '10px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700 }}>{lang === 'ar' ? 'من العام المصدر:' : 'From Year:'}</label>
                    <select value={copySourceId} onChange={(e) => setCopySourceId(e.target.value)} style={{ padding: '6px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }}>
                      {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700 }}>{lang === 'ar' ? 'إلى العام الهدف:' : 'To Year:'}</label>
                    <select value={copyTargetId} onChange={(e) => setCopyTargetId(e.target.value)} style={{ padding: '6px 10px', borderRadius: '8px', border: `1px solid ${borderColor}`, backgroundColor: bgColor, color: textColor }}>
                      {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name} ({y.status})</option>)}
                    </select>
                  </div>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '6px', marginBottom: '10px' }}>
                  {COPY_MODULES.map((m) => (
                    <label key={m.key} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={copyModules.includes(m.key)}
                        onChange={(e) => setCopyModules((p) => e.target.checked ? [...p, m.key] : p.filter((x) => x !== m.key))}
                      />
                      <span>{lang === 'ar' ? m.ar : m.en}</span>
                    </label>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <button type="button" className="lang-btn" onClick={handlePreviewCopy} disabled={loading}>
                    {lang === 'ar' ? 'معاينة الأعداد قبل النسخ' : 'Preview Copy'}
                  </button>
                  <button type="button" onClick={handleExecuteCopy} disabled={loading} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', padding: '7px 14px', borderRadius: '8px', border: 'none', backgroundColor: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer', fontSize: '12.5px' }}>
                    <CheckCircle2 size={14} /> {lang === 'ar' ? 'تنفيذ النسخ الانتقائي' : 'Execute Copy'}
                  </button>
                </div>
                {copyPreview?.modules && (
                  <div style={{ marginTop: '10px', padding: '8px 10px', borderRadius: '8px', backgroundColor: darkMode ? 'rgba(15,23,42,0.5)' : '#f8fafc', fontSize: '12px' }}>
                    {Object.entries(copyPreview.modules).map(([k, v]) => (
                      <div key={k}>• <strong>{k}</strong>: المصدر ({v.source_count}) | الموجود حالياً بالهدف ({v.target_existing_count})</div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
