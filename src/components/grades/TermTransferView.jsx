import { memo, useMemo, useState } from 'react';
import { ArrowRightLeft, CheckCircle2 } from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useStudents } from '../../contexts/Students/useStudents';
import { useSubjects } from '../../contexts/Subjects/useSubjects';
import { useClasses } from '../../contexts/Classes/useClasses';
import { calculateMonthTotal, getGradeDistribution } from '../../utils/gradesHelper';
import GradeInput from './GradeInput';

const getEstimate = (total, termMax = 50) => {
  if (!total || isNaN(total)) return '-';
  const pct = (total / termMax) * 100;
  if (pct >= 90) return 'ممتاز';
  if (pct >= 80) return 'جيد جداً';
  if (pct >= 65) return 'جيد';
  if (pct >= 50) return 'مقبول';
  return 'ضعيف';
};

const TermTransferView = memo(function TermTransferView({ selectedClass, selectedSubject }) {
  const {
    lang,
    selectedGradeTerm,
    getStudentDetailedGrades,
    handleDetailedGradeChange: handleDetailedGradeChangeContext,
    bulkSaveGrades,
    fetchClassGrades,
    setToastMessage,
    triggerConfirm,
    canAction,
  } = useApp();

  const { students, loading: studentsLoading, isError: studentsError, refetchStudents } = useStudents();
  const { subjects } = useSubjects();
  const { classes } = useClasses();

  const [isTransferring, setIsTransferring] = useState(false);
  const [activeRowId, setActiveRowId] = useState(null);

  const targetClassObj = useMemo(() => {
    if (!selectedClass) return null;
    return classes.find((c) =>
      c.name === selectedClass ||
      `${c.grade} - ${c.section}` === selectedClass ||
      `${c.grade_ar} - ${c.section_ar}` === selectedClass ||
      String(c.id) === String(selectedClass)
    );
  }, [classes, selectedClass]);

  const targetClassId = targetClassObj
    ? (targetClassObj.numericId || String(targetClassObj.id).replace(/\D/g, ''))
    : null;

  const subjectObj = useMemo(() => {
    if (selectedSubject && selectedSubject !== 'all') {
      return subjects.find((s) => (s.name || s.name_ar) === selectedSubject) || subjects[0];
    }
    return subjects[0];
  }, [selectedSubject, subjects]);

  const subjectName = subjectObj ? (subjectObj.name || subjectObj.name_ar) : 'القرآن الكريم';
  const subjectId = subjectObj ? Number(String(subjectObj.id).replace(/\D/g, '')) : null;
  const isDescriptive = useMemo(() => {
    const cfg = targetClassObj?.subjectConfigs?.[subjectName];
    if (cfg?.subject_type) {
      if (cfg.is_custom_type) return cfg.subject_type === 'descriptive';
      if (cfg.subject_type === 'descriptive') return true;
    }
    return (subjectObj?.default_type || subjectObj?.defaultType) === 'descriptive';
  }, [targetClassObj, subjectName, subjectObj]);
  const DESCRIPTIVE_OPTIONS = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return students
      .filter((s) => {
        if (targetClassId && s.class_id && Number(s.class_id) === Number(targetClassId)) return true;
        return `${s.grade} - ${s.section}` === selectedClass || `${s.grade_ar} - ${s.section_ar}` === selectedClass;
      })
      .sort((a, b) => (a.name || a.name_ar || '').localeCompare(b.name || b.name_ar || '', 'ar'));
  }, [students, selectedClass, targetClassId]);

  const termLabel = selectedGradeTerm === 'term1'
    ? (lang === 'ar' ? 'نصف العام (الترم الأول)' : 'Midyear (Term 1)')
    : (lang === 'ar' ? 'نهاية العام (الترم الثاني)' : 'Final (Term 2)');

  const dist = useMemo(
    () => getGradeDistribution(targetClassObj?.grade_ar || targetClassObj?.grade || targetClassObj?.name || selectedClass || ''),
    [targetClassObj, selectedClass]
  );

  const examLabel = selectedGradeTerm === 'term1'
    ? (lang === 'ar' ? `اختبار نصف العام (${dist.finalExamMax})` : `Midyear Exam (${dist.finalExamMax})`)
    : (lang === 'ar' ? `اختبار نهاية العام (${dist.finalExamMax})` : `Final Exam (${dist.finalExamMax})`);

  const executeTransfer = async (allSubjects = false) => {
    if (!targetClassId) return;
    setIsTransferring(true);
    try {
      const res = await api.post('/api/grades/transfer-coursework', {
        class_id: Number(targetClassId),
        term: selectedGradeTerm,
        ...(allSubjects || !subjectId ? {} : { subject_id: subjectId }),
      });
      await fetchClassGrades?.(targetClassId, true);
      setToastMessage?.(res?.message || (lang === 'ar' ? 'تم ترحيل المحصلة بنجاح' : 'Coursework transferred'));
    } catch (err) {
      setToastMessage?.(err?.message || (lang === 'ar' ? 'تعذر ترحيل المحصلة' : 'Transfer failed'));
    } finally {
      setIsTransferring(false);
    }
  };

  const handleTransferClick = (allSubjects) => {
    const scopeText = allSubjects
      ? `جميع مواد الصف (${selectedClass})`
      : `مادة (${subjectName}) في (${selectedClass})`;
    triggerConfirm?.({
      title: lang === 'ar' ? 'تأكيد ترحيل المحصلة' : 'Confirm Coursework Transfer',
      message: lang === 'ar'
        ? `سيتم احتساب محصلة (م1 + م2 + م3 ÷ 15) من 20 وتثبيتها في سجل ${termLabel} لـ ${scopeText}. هل تريد المتابعة؟`
        : `Transfer calculated coursework (m1+m2+m3 / 15) out of 20 for ${scopeText}?`,
      type: 'info',
      onConfirm: () => executeTransfer(allSubjects),
    });
  };

  const editable = canAction('detailedGrades', 'update');

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div
        className="glass-panel"
        style={{
          padding: '14px 18px',
          borderRadius: '14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          background: 'linear-gradient(135deg, rgba(16,185,129,0.08), rgba(37,99,235,0.08))',
          border: '1px solid rgba(16,185,129,0.25)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center' }}>
          <div>
            <span style={{ fontSize: '12px', opacity: 0.75 }}>{lang === 'ar' ? 'الفصل الدراسي:' : 'Term:'} </span>
            <strong>{termLabel}</strong>
          </div>
          <div>
            <span style={{ fontSize: '12px', opacity: 0.75 }}>{lang === 'ar' ? 'الصف:' : 'Class:'} </span>
            <strong>{selectedClass}</strong>
          </div>
          <div>
            <span style={{ fontSize: '12px', opacity: 0.75 }}>{lang === 'ar' ? 'المادة:' : 'Subject:'} </span>
            <strong>{subjectName}</strong>
          </div>
        </div>

        {editable && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {!isDescriptive && (
              <button
                type="button"
                disabled={isTransferring || !targetClassId}
                onClick={() => handleTransferClick(false)}
                className="btn-primary-glass"
                style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px' }}
              >
                <ArrowRightLeft size={15} />
                <span>{lang === 'ar' ? `ترحيل محصلة (${subjectName})` : 'Transfer Subject Coursework'}</span>
              </button>
            )}
            <button
              type="button"
              disabled={isTransferring || !targetClassId}
              onClick={() => handleTransferClick(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '10px',
                border: '1px solid #059669',
                backgroundColor: 'rgba(16,185,129,0.12)',
                color: '#047857',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <CheckCircle2 size={15} />
              <span>{lang === 'ar' ? 'ترحيل محصلة جميع المواد الأساسية' : 'Transfer All Basic Subjects'}</span>
            </button>
          </div>
        )}
      </div>

      {isDescriptive ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontWeight: 700, fontSize: '13px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
            <span>ℹ️ مادة تقديرية — لا تخضع لترحيل المحصلات أو الاختبارات الرقمية، ويُكتفى برصد التقدير الوصفي للفصل.</span>
            {editable && classStudents.length > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '12px', color: '#062A5A' }}>⚡ تعبئة سريعة لجميع الطلاب:</span>
                {DESCRIPTIVE_OPTIONS.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      classStudents.forEach((st) => {
                        handleDetailedGradeChangeContext(
                          st.id,
                          subjectName,
                          selectedGradeTerm,
                          'descriptiveGrade',
                          'descriptiveGrade',
                          opt,
                          students,
                          subjects
                        );
                      });
                      setToastMessage?.(`✅ تم رصد التقدير (${opt}) لمادة (${subjectName}) لجميع طلاب الفصل (${classStudents.length} طالب).`);
                    }}
                    style={{
                      padding: '3px 10px',
                      borderRadius: '6px',
                      border: '1px solid #2563eb',
                      background: '#ffffff',
                      color: '#1d4ed8',
                      fontWeight: 800,
                      fontSize: '11.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="control-grade-table-container">
            <table className="control-grade-table">
              <thead>
                <tr>
                  <th style={{ width: '48px' }}>#</th>
                  <th className="sticky-col-name" style={{ textAlign: 'right', minWidth: '200px' }}>
                    {lang === 'ar' ? 'اسم الطالب' : 'Student Name'}
                  </th>
                  <th>{lang === 'ar' ? 'التقدير الوصفي المعتمد' : 'Descriptive Assessment'}</th>
                </tr>
              </thead>
              <tbody>
                {studentsLoading ? (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', padding: '24px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                    {lang === 'ar' ? '⏳ جارٍ تحميل بيانات الطلاب...' : 'Loading students...'}
                  </td>
                </tr>
              ) : studentsError ? (
                <tr>
                  <td colSpan={3} style={{ textAlign: 'center', padding: '24px', color: '#b91c1c', fontWeight: 700 }}>
                    <span>{lang === 'ar' ? '⚠️ تعذر تحميل بيانات الطلاب' : 'Failed to load students'}</span>
                    <button type="button" className="btn-primary" onClick={() => refetchStudents?.()} style={{ marginInlineStart: '10px', padding: '4px 12px', fontSize: '12px' }}>
                      🔄 {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
                    </button>
                  </td>
                </tr>
              ) : classStudents.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: 'center', padding: '24px', opacity: 0.7 }}>
                      {lang === 'ar' ? 'لا يوجد طلاب في هذا الصف.' : 'No students in this class.'}
                    </td>
                  </tr>
                ) : (
                  classStudents.map((st, idx) => {
                    const sData = getStudentDetailedGrades(st.id, subjectName, selectedGradeTerm) || {};
                    const curDesc = sData.descriptiveGrade || '';
                    return (
                      <tr key={st.id}>
                        <td style={{ textAlign: 'center', fontWeight: 600 }}>{idx + 1}</td>
                        <td className="sticky-col-name" style={{ textAlign: 'right', fontWeight: 700 }}>
                          {lang === 'ar' ? (st.name || st.name_ar) : (st.nameEn || st.name)}
                        </td>
                        <td style={{ textAlign: 'center', padding: '6px' }}>
                          <select
                            value={curDesc}
                            disabled={!editable}
                            onChange={(e) =>
                              handleDetailedGradeChangeContext(
                                st.id,
                                subjectName,
                                selectedGradeTerm,
                                'descriptiveGrade',
                                'descriptiveGrade',
                                e.target.value,
                                students,
                                subjects
                              )
                            }
                            style={{ padding: '5px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 800, color: curDesc ? '#065f46' : '#64748b', background: '#ffffff', minWidth: '165px', textAlign: 'center' }}
                          >
                            <option value="">— لم يُرصد —</option>
                            {DESCRIPTIVE_OPTIONS.map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
      <div className="control-grade-table-container">
        <table className="control-grade-table">
          <thead>
            <tr>
              <th style={{ width: '48px' }}>#</th>
              <th className="sticky-col-name" style={{ textAlign: 'right', minWidth: '200px' }}>
                {lang === 'ar' ? 'اسم الطالب' : 'Student Name'}
              </th>
              <th>{lang === 'ar' ? 'م1 (100)' : 'M1'}</th>
              <th>{lang === 'ar' ? 'م2 (100)' : 'M2'}</th>
              <th>{lang === 'ar' ? 'م3 (100)' : 'M3'}</th>
              <th title="تُحسب تلقائياً من مجموع الأشهر الثلاثة: (م1 + م2 + م3) ÷ 15">
                {lang === 'ar' ? 'المحصلة المحسوبة تلقائياً (20)' : 'Auto Calc (20)'}
              </th>
              <th title="المحصلة المعتمدة والمثبتة في سجل الفصل النهائي بعد الترحيل">
                {lang === 'ar' ? 'المحصلة المعتمدة / المرحّلة (20)' : 'Transferred (20)'}
              </th>
              <th>{examLabel}</th>
              <th>{lang === 'ar' ? `مجموع الترم (${dist.termMax})` : `Term Total (${dist.termMax})`}</th>
              <th>{lang === 'ar' ? 'التقدير' : 'Estimate'}</th>
            </tr>
          </thead>
          <tbody>
            {studentsLoading ? (
              <tr>
                <td colSpan={10} style={{ textAlign: 'center', padding: '24px', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                  {lang === 'ar' ? '⏳ جارٍ تحميل بيانات الطلاب...' : 'Loading students...'}
                </td>
              </tr>
            ) : studentsError ? (
              <tr>
                <td colSpan={10} style={{ textAlign: 'center', padding: '24px', color: '#b91c1c', fontWeight: 700 }}>
                  <span>{lang === 'ar' ? '⚠️ تعذر تحميل بيانات الطلاب' : 'Failed to load students'}</span>
                  <button type="button" className="btn-primary" onClick={() => refetchStudents?.()} style={{ marginInlineStart: '10px', padding: '4px 12px', fontSize: '12px' }}>
                    🔄 {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
                  </button>
                </td>
              </tr>
            ) : classStudents.length === 0 ? (
              <tr>
                <td colSpan={10} style={{ textAlign: 'center', padding: '24px', opacity: 0.7 }}>
                  {lang === 'ar' ? 'لا يوجد طلاب في هذا الصف.' : 'No students in this class.'}
                </td>
              </tr>
            ) : (
              classStudents.map((st, idx) => {
                const sData = getStudentDetailedGrades(st.id, subjectName, selectedGradeTerm) || {};
                const m1 = calculateMonthTotal(sData.m1);
                const m2 = calculateMonthTotal(sData.m2);
                const m3 = calculateMonthTotal(sData.m3);
                const calcCw = parseFloat(((m1 + m2 + m3) / 15).toFixed(2));
                const activeCw = sData.coursework !== undefined && sData.coursework !== null && sData.coursework !== ''
                  ? parseFloat(sData.coursework)
                  : calcCw;
                const finalExam = parseFloat(sData.finalExam || 0);
                const termTotal = parseFloat((activeCw + finalExam).toFixed(2));

                return (
                  <tr
                    key={st.id}
                    className={activeRowId === st.id ? 'active-student-row' : ''}
                    onClick={() => setActiveRowId(st.id)}
                  >
                    <td style={{ textAlign: 'center', fontWeight: 600, cursor: 'pointer' }}>{idx + 1}</td>
                    <td className="sticky-col-name" style={{ textAlign: 'right', fontWeight: 700, cursor: 'pointer' }}>
                      {lang === 'ar' ? (st.name || st.name_ar) : (st.nameEn || st.name)}
                    </td>
                    <td style={{ textAlign: 'center' }}>{m1}</td>
                    <td style={{ textAlign: 'center' }}>{m2}</td>
                    <td style={{ textAlign: 'center' }}>{m3}</td>
                    <td style={{ textAlign: 'center', opacity: 0.75 }}>{calcCw}</td>
                    <td>
                      <GradeInput
                        min="0"
                        max="20"
                        step="0.5"
                        value={sData.coursework ?? calcCw}
                        disabled={!editable}
                        onChange={(val) =>
                          handleDetailedGradeChangeContext(
                            st.id,
                            subjectName,
                            selectedGradeTerm,
                            'coursework',
                            'coursework',
                            val,
                            students,
                            subjects
                          )
                        }
                        onFillDown={(val) => {
                          const updates = [];
                          for (let i = idx + 1; i < classStudents.length; i++) {
                            updates.push({
                              studentId: classStudents[i].id,
                              subject: subjectName,
                              term: selectedGradeTerm,
                              monthKey: 'coursework',
                              field: 'coursework',
                              value: val,
                            });
                          }
                          if (updates.length > 0) bulkSaveGrades?.(updates, students, subjects);
                          setToastMessage?.(`⬇️ تم تعبئة المحصلة (${val}) لجميع الطلاب بالأسفل (${updates.length} طالب).`);
                        }}
                        onFillLeft={(val) => {
                          const numVal = Number(val);
                          if (!Number.isFinite(numVal) || numVal < 0 || numVal > dist.finalExamMax) {
                            setToastMessage?.(`⚠️ تعذر نسخ (${val}) إلى الاختبار النهائي: يتجاوز الحد الأقصى (${dist.finalExamMax}).`);
                            return;
                          }
                          bulkSaveGrades?.([{
                            studentId: st.id,
                            subject: subjectName,
                            term: selectedGradeTerm,
                            monthKey: 'finalExam',
                            field: 'finalExam',
                            value: numVal,
                          }], students, subjects);
                          setToastMessage?.(`⬅ تم نسخ الدرجة (${numVal}) إلى خانة الاختبار النهائي.`);
                        }}
                      />
                    </td>
                    <td>
                      <GradeInput
                        min="0"
                        max={dist.finalExamMax}
                        step="0.5"
                        value={sData.finalExam ?? 0}
                        disabled={!editable}
                        onChange={(val) =>
                          handleDetailedGradeChangeContext(
                            st.id,
                            subjectName,
                            selectedGradeTerm,
                            'finalExam',
                            'finalExam',
                            val,
                            students,
                            subjects
                          )
                        }
                        onFillDown={(val) => {
                          const updates = [];
                          for (let i = idx + 1; i < classStudents.length; i++) {
                            updates.push({
                              studentId: classStudents[i].id,
                              subject: subjectName,
                              term: selectedGradeTerm,
                              monthKey: 'finalExam',
                              field: 'finalExam',
                              value: val,
                            });
                          }
                          if (updates.length > 0) bulkSaveGrades?.(updates, students, subjects);
                          setToastMessage?.(`⬇️ تم تعبئة درجة الاختبار (${val}) لجميع الطلاب بالأسفل (${updates.length} طالب).`);
                        }}
                      />
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 800, color: termTotal >= (dist.termMax / 2) ? '#047857' : '#dc2626' }}>
                      {termTotal}
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{getEstimate(termTotal, dist.termMax)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
});

export default TermTransferView;
