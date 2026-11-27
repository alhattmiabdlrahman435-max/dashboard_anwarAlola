import { memo, useCallback, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { useStudents } from '../../contexts/Students/useStudents';
import { useSubjects } from '../../contexts/Subjects/useSubjects';
import { useClasses } from '../../contexts/Classes/useClasses';
import {
  calculateMonthTotal,
  getSubjectPeriodGrade,
  getGradeDistribution,
  getGradeEstimate as getEstimateByPct,
  compareArabicNames,
  roundGrade,
  roundOneDecimal,
  formatOneDecimal,
  toWesternDigits,
} from '../../utils/gradesHelper';
import GradeInput from './GradeInput';

const DESCRIPTIVE_OPTIONS = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];

// Helper for Arabic grade estimate (using unified 90/80/65/50 scale)
const getGradeEstimate = (total, max = 100) => {
  if (total === null || total === undefined || total === 0) return '-';
  const ratio = max > 0 ? (total / max) * 100 : 0;
  return getEstimateByPct(ratio);
};

const ClassView = memo(function ClassView({ selectedClass, classPeriod, classSubject }) {
  const {
    lang,
    t,
    selectedGradeTerm,
    getStudentDetailedGrades,
    handleDetailedGradeChange: handleDetailedGradeChangeContext,
    canAction,
    setToastMessage,
  } = useApp();

  const { students } = useStudents();
  const { subjects } = useSubjects();
  const { classes } = useClasses();

  // Find target class object matching selectedClass name
  const targetClassObj = useMemo(() => {
    if (!selectedClass) return null;
    return classes.find(c =>
      c.name === selectedClass ||
      `${c.grade} - ${c.section}` === selectedClass ||
      `${c.grade_ar} - ${c.section_ar}` === selectedClass ||
      `${c.gradeEn} - ${c.sectionEn}` === selectedClass ||
      c.id === selectedClass
    );
  }, [classes, selectedClass]);

  const targetClassId = useMemo(() => {
    if (!targetClassObj) return null;
    return targetClassObj.numericId || (typeof targetClassObj.id === 'string'
      ? targetClassObj.id.replace(/\D/g, '')
      : String(targetClassObj.id));
  }, [targetClassObj]);

  // Dynamic list of real students associated with selectedClass (sorted alphabetically P3-16)
  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return students
      .filter(s => {
        // 1. Direct class_id match
        if (targetClassId && s.class_id && Number(s.class_id) === Number(targetClassId)) {
          return true;
        }
        if (targetClassObj && targetClassObj.id && String(s.class_id) === String(targetClassObj.id)) {
          return true;
        }
        // 2. Grade and section string match
        const sName = `${s.grade} - ${s.section}`;
        const sNameAr = `${s.grade_ar || s.grade} - ${s.section_ar || s.section}`;
        const sNameEn = `${s.gradeEn || s.grade} - ${s.sectionEn || s.section}`;
        return sName === selectedClass || sNameAr === selectedClass || sNameEn === selectedClass;
      })
      .sort((a, b) => compareArabicNames(a.name || a.name_ar || '', b.name || b.name_ar || ''));
  }, [students, selectedClass, targetClassObj, targetClassId]);

  const dist = useMemo(() => getGradeDistribution(selectedClass), [selectedClass]);
  const yearlyMaxPerSubj = dist.isMinisterial ? 200 : 100;

  const subjectConfigs = useMemo(() => targetClassObj?.subjectConfigs || {}, [targetClassObj]);
  const subjectDefaultTypeMap = useMemo(() => {
    const map = {};
    (subjects || []).forEach((s) => {
      const ar = s.name || s.name_ar;
      if (ar) map[ar] = s.default_type || s.defaultType || 'basic';
    });
    return map;
  }, [subjects]);
  const isDescriptiveSubject = useCallback(
    (subName) => {
      const cfg = subjectConfigs[subName];
      if (cfg?.subject_type) {
        if (cfg.is_custom_type) return cfg.subject_type === 'descriptive';
        if (cfg.subject_type === 'descriptive') return true;
      }
      return subjectDefaultTypeMap[subName] === 'descriptive';
    },
    [subjectConfigs, subjectDefaultTypeMap]
  );

  // Dynamic list of official subjects associated with selectedClass (excluding descriptive subjects hidden from grade sheet)
  const classSubjectsList = useMemo(() => {
    if (targetClassObj && Array.isArray(targetClassObj.subjects) && targetClassObj.subjects.length > 0) {
      return targetClassObj.subjects.filter((subName) => {
        const cfg = subjectConfigs[subName];
        return cfg?.subject_type !== 'descriptive' || cfg?.show_in_grade_sheet !== false;
      });
    }
    if (Array.isArray(subjects) && subjects.length > 0) {
      return subjects.map(s => s.name || s.name_ar).filter(Boolean);
    }
    return [];
  }, [targetClassObj, subjects, subjectConfigs]);

  const handleDetailedGradeChange = useCallback((studentId, subject, term, monthKey, field, val) => {
    handleDetailedGradeChangeContext(studentId, subject, term, monthKey, field, val, students, subjects);
  }, [handleDetailedGradeChangeContext, students, subjects]);

  const handleClassFillDown = useCallback((startIdx, subject, term, period, field, val) => {
    for (let i = startIdx + 1; i < classStudents.length; i++) {
      handleDetailedGradeChange(classStudents[i].id, subject, term, period, field, val);
    }
    setToastMessage?.(`⬇️ تم سحب الدرجة (${val}) لجميع الطلاب بالأسفل (${classStudents.length - 1 - startIdx} طالب).`);
  }, [classStudents, handleDetailedGradeChange, setToastMessage]);

  const getSubjectPeriodGradeLocal = (studentId, subject, term, period) => {
    return getSubjectPeriodGrade(studentId, subject, term, period, getStudentDetailedGrades);
  };

  return (
    <>
      <div style={{ padding: '6px 12px', background: '#f8fafc', color: '#0f172a', border: '1px solid var(--color-border, #e2e8f0)', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '12.5px', marginBottom: '6px' }}>
        <div>
          <strong>{lang === 'ar' ? 'فصل: ' : 'Class: '} {selectedClass}</strong>
          <span style={{ marginInline: '8px', color: '#94a3b8' }}>|</span>
          <span style={{ color: '#475569' }}>
            👥 {lang === 'ar' ? `عدد الطلاب: ${classStudents.length}` : `Students: ${classStudents.length}`}
          </span>
        </div>
        <div>
          <strong>{lang === 'ar' ? 'الترم: ' : 'Term: '} </strong>
          <span>{selectedGradeTerm === 'term1' ? t.term1Label : t.term2Label}</span>
          <span style={{ marginInline: '8px', color: '#94a3b8' }}>|</span>
          <strong>{lang === 'ar' ? 'الفترة: ' : 'Period: '} </strong>
          <span>
            {classPeriod === 'm1' ? t.m1Label 
              : classPeriod === 'm2' ? t.m2Label 
              : classPeriod === 'm3' ? t.m3Label 
              : classPeriod === 'termTotal' ? (lang === 'ar' ? 'مجموع الترم' : 'Term Total') 
              : (lang === 'ar' ? 'المجموع السنوي' : 'Yearly Total')}
          </span>
          {classSubject !== 'all' && (
            <>
              <span style={{ marginInline: '8px', color: '#94a3b8' }}>|</span>
              <strong>{lang === 'ar' ? 'المادة: ' : 'Subject: '} </strong>
              <span>
                {classSubject === 'detailed' 
                  ? (lang === 'ar' ? 'جميع المواد (تفصيلي)' : 'All Subjects (Detailed)')
                  : classSubject}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Quick Stats Header for Subject Teacher View (placed outside scroll container so sticky columns work) */}
      {classSubject !== 'all' && classSubject !== 'detailed' && (
        <div style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
          padding: '12px 16px',
          backgroundColor: 'var(--color-bg-container, #f8fafc)',
          borderRadius: '8px',
          border: '1px solid var(--color-border)',
          marginBottom: '4px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 'bold', color: 'var(--color-primary)' }}>
              📖 {lang === 'ar' ? 'كشف رصد مادة:' : 'Subject Grading Sheet:'} {classSubject}
            </span>
            <span style={{ color: 'var(--color-text-secondary)' }}>|</span>
            <span style={{ fontSize: '13px' }}>
              🏫 {selectedClass}
            </span>
            <span style={{ color: 'var(--color-text-secondary)' }}>|</span>
            <span style={{ fontSize: '13px', fontWeight: '600', color: '#0f766e' }}>
              🎯 {classPeriod === 'm1' ? 'المحصلة الأولى (100)' : classPeriod === 'm2' ? 'المحصلة الثانية (100)' : classPeriod === 'm3' ? 'المحصلة الثالثة (100)' : classPeriod === 'termTotal' ? `مجموع الترم (${dist.termMax})` : `المجموع السنوي (${yearlyMaxPerSubj})`}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{
              fontSize: '12px',
              backgroundColor: '#dcfce7',
              color: '#15803d',
              padding: '4px 10px',
              borderRadius: '20px',
              fontWeight: 'bold',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              🟢 {lang === 'ar' ? 'الرصد والحفظ التلقائي نشط' : 'Auto-save active'}
            </span>
          </div>
        </div>
      )}

      <div className="control-grade-table-container">
        {classSubject === 'all' ? (
          <table className="control-grade-table">
            <thead>
              <tr>
                <th className="sticky-col-1">#</th>
                <th className="sticky-col-2" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'اسم الطالب' : 'Student Name'}</th>
                {classSubjectsList.map((subj, idx) => (
                  <th key={idx}>{subj}</th>
                ))}
                <th>{lang === 'ar' ? 'المجموع' : 'Total'}</th>
                <th>{lang === 'ar' ? 'المعدل %' : 'Rate %'}</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                if (classSubjectsList.length === 0) {
                  return (
                    <tr>
                      <td colSpan="5" style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--color-text-secondary)' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '24px' }}>📚</span>
                          <span style={{ fontWeight: '600' }}>
                            {lang === 'ar' ? `لا توجد مواد مقررة لـ ${selectedClass}` : `No assigned subjects for ${selectedClass}`}
                          </span>
                          <span style={{ fontSize: '13px', opacity: 0.8 }}>
                            {lang === 'ar' ? 'يمكن ربط وتعيين المواد بهذا الفصل من صفحة المواد الدراسية.' : 'You can assign subjects to this class from the Subjects page.'}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                }

                if (classStudents.length === 0) {
                  return (
                    <tr>
                      <td colSpan={classSubjectsList.length + 4} style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--color-text-secondary)' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontSize: '24px' }}>📂</span>
                          <span style={{ fontWeight: '600' }}>
                            {lang === 'ar' ? `لا يوجد طلاب مسجلين في ${selectedClass}` : `No students registered in ${selectedClass}`}
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                }

                const basicSubjectsInSheet = classSubjectsList.filter(s => !isDescriptiveSubject(s));
                const subjectSums = {};
                const subjectPassCounts = {};
                basicSubjectsInSheet.forEach(s => { 
                  subjectSums[s] = 0; 
                  subjectPassCounts[s] = 0;
                });
                let overallTotalSum = 0;
                let overallPercentageSum = 0;
                let overallPassCount = 0;

                const maxPerSubj = (classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3')
                  ? 100
                  : classPeriod === 'yearlyTotal'
                    ? yearlyMaxPerSubj
                    : dist.termMax;
                const maxTotal = Math.max(1, basicSubjectsInSheet.length) * maxPerSubj;
                const passThreshold = maxPerSubj * 0.5;

                const rows = classStudents.map((s, index) => {
                  let rowSum = 0;
                  const subjectCells = classSubjectsList.map((subj, vIdx) => {
                    if (isDescriptiveSubject(subj)) {
                      const sData = getStudentDetailedGrades(s.id, subj, selectedGradeTerm) || {};
                      const desc = sData.descriptiveGrade;
                      return (
                        <td key={vIdx} style={{ fontWeight: 700, color: desc ? '#065f46' : '#94a3b8', backgroundColor: '#f8fafc' }}>
                          {desc || 'لم يُرصد'}
                        </td>
                      );
                    }
                    const val = roundGrade(getSubjectPeriodGradeLocal(s.id, subj, selectedGradeTerm, classPeriod));
                    rowSum += val;
                    subjectSums[subj] = (subjectSums[subj] || 0) + val;
                    if (val >= passThreshold) {
                      subjectPassCounts[subj] = (subjectPassCounts[subj] || 0) + 1;
                    }
                    return (
                      <td key={vIdx} style={{ color: val < passThreshold ? '#b91c1c' : 'inherit' }}>
                        {val}
                      </td>
                    );
                  });

                  rowSum = roundGrade(rowSum);
                  const percentVal = basicSubjectsInSheet.length > 0 && maxTotal > 0
                    ? roundOneDecimal(Math.min(100, (rowSum / maxTotal) * 100))
                    : 0;
                  
                  overallTotalSum += rowSum;
                  overallPercentageSum += percentVal;
                  if (percentVal >= 50) overallPassCount++;

                  return (
                    <tr key={s.id}>
                      <td className="sticky-col-1">{index + 1}</td>
                      <td className="sticky-col-2" style={{ textAlign: 'right', fontWeight: 'bold' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                      {subjectCells}
                      <td style={{ fontWeight: 'bold', backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>
                        {rowSum}
                      </td>
                      <td style={{ fontWeight: 'bold', color: percentVal >= 50 ? 'var(--color-success)' : '#b91c1c' }}>
                        {percentVal}%
                      </td>
                    </tr>
                  );
                });

                const count = classStudents.length || 1;
                const classOverallAvgPercent = parseFloat((overallPercentageSum / count).toFixed(1));
                const classOverallAvgTotal = parseFloat((overallTotalSum / count).toFixed(1));
                const overallPassRate = parseFloat(((overallPassCount / count) * 100).toFixed(0));

                return (
                  <>
                    {rows}
                    {/* Row 1: مجموع درجات الفصل */}
                    <tr style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)', fontWeight: 'bold', borderTop: '2px solid var(--color-border)' }}>
                      <td className="sticky-col-1">📊</td>
                      <td className="sticky-col-2" style={{ textAlign: 'right' }}>
                        {lang === 'ar' ? 'مجموع درجات الفصل:' : 'Class Total Sum:'}
                      </td>
                      {classSubjectsList.map((subj, idx) => (
                        <td key={idx} style={{ color: 'var(--color-primary)' }}>
                          {isDescriptiveSubject(subj) ? '—' : (subjectSums[subj] || 0)}
                        </td>
                      ))}
                      <td style={{ color: 'var(--color-primary)', fontWeight: 'bold' }}>{overallTotalSum}</td>
                      <td>-</td>
                    </tr>

                    {/* Row 2: متوسط درجات الفصل */}
                    <tr style={{ backgroundColor: 'var(--color-surface, #ffffff)', fontWeight: 'bold' }}>
                      <td className="sticky-col-1">📈</td>
                      <td className="sticky-col-2" style={{ textAlign: 'right' }}>
                        {lang === 'ar' ? `متوسط درجات الفصل (من ${maxPerSubj}):` : 'Class Average:'}
                      </td>
                      {classSubjectsList.map((subj, idx) => {
                        if (isDescriptiveSubject(subj)) {
                          return <td key={idx} style={{ color: '#94a3b8' }}>—</td>;
                        }
                        const avg = parseFloat(((subjectSums[subj] || 0) / count).toFixed(1));
                        return (
                          <td key={idx} style={{ color: 'var(--color-primary)' }}>
                            {avg}
                          </td>
                        );
                      })}
                      <td style={{ color: 'var(--color-primary)', fontWeight: 'bold' }}>{classOverallAvgTotal}</td>
                      <td style={{ color: 'var(--color-success)', fontSize: '15px' }}>{classOverallAvgPercent}%</td>
                    </tr>

                    {/* Row 3: نسبة النجاح بالمادة */}
                    <tr style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)', fontWeight: 'bold' }}>
                      <td className="sticky-col-1">✅</td>
                      <td className="sticky-col-2" style={{ textAlign: 'right' }}>
                        {lang === 'ar' ? 'نسبة النجاح بالمادة (≥ 50%):' : 'Subject Pass Rate %:'}
                      </td>
                      {classSubjectsList.map((subj, idx) => {
                        if (isDescriptiveSubject(subj)) {
                          return <td key={idx} style={{ color: '#94a3b8' }}>—</td>;
                        }
                        const pRate = parseFloat((((subjectPassCounts[subj] || 0) / count) * 100).toFixed(0));
                        return (
                          <td key={idx} style={{ color: pRate >= 70 ? 'var(--color-success)' : pRate >= 50 ? '#d97706' : '#b91c1c' }}>
                            {pRate}%
                          </td>
                        );
                      })}
                      <td>-</td>
                      <td style={{ color: overallPassRate >= 70 ? 'var(--color-success)' : '#d97706', fontWeight: 'bold' }}>{overallPassRate}%</td>
                    </tr>
                  </>
                );
              })()}
            </tbody>
          </table>
        ) : classSubject === 'detailed' ? (
          <table className="control-grade-table">
            <thead>
              {classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3' ? (
                <tr>
                  <th className="sticky-col-1">#</th>
                  <th className="sticky-col-2" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'اسم الطالب' : 'Student Name'}</th>
                  <th>{lang === 'ar' ? 'المادة' : 'Subject'}</th>
                  <th>{t.hwLabel}</th>
                  <th>{t.attLabel}</th>
                  <th>{t.behLabel}</th>
                  <th>{t.oralLabel}</th>
                  <th>{t.wrtLabel}</th>
                  <th>{t.monthTotalLabel}</th>
                </tr>
              ) : classPeriod === 'termTotal' ? (
                <tr>
                  <th className="sticky-col-1">#</th>
                  <th className="sticky-col-2" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'اسم الطالب' : 'Student Name'}</th>
                  <th>{lang === 'ar' ? 'المادة' : 'Subject'}</th>
                  <th>{t.termAverageLabel}</th>
                  <th>{t.finalExamLabel}</th>
                  <th>{t.termTotalLabel}</th>
                </tr>
              ) : (
                <tr>
                  <th className="sticky-col-1">#</th>
                  <th className="sticky-col-2" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'اسم الطالب' : 'Student Name'}</th>
                  <th>{lang === 'ar' ? 'المادة' : 'Subject'}</th>
                  <th>{lang === 'ar' ? `الفصل الدراسي الأول (${dist.termMax})` : `Term 1 (${dist.termMax})`}</th>
                  <th>{lang === 'ar' ? `الفصل الدراسي الثاني (${dist.termMax})` : `Term 2 (${dist.termMax})`}</th>
                  <th>{t.yearlyTotalLabel}</th>
                </tr>
              )}
            </thead>
            <tbody>
              {(() => {
                if (classStudents.length === 0) {
                  return (
                    <tr>
                      <td colSpan="9" style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--color-text-secondary)' }}>
                        {lang === 'ar' ? `لا يوجد طلاب مسجلين في ${selectedClass}` : `No students registered in ${selectedClass}`}
                      </td>
                    </tr>
                  );
                }

                const rows = classStudents.flatMap((s, sIdx) => {
                  return classSubjectsList.map((subj, subIdx) => {
                    const sData = getStudentDetailedGrades(s.id, subj, selectedGradeTerm);
                    const subjectLabel = subj;
                    const isDesc = isDescriptiveSubject(subj);

                    if (isDesc) {
                      const descSpan = (classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3') ? 6 : 3;
                      return (
                        <tr key={`${s.id}-${subj}`} style={{ borderBottom: subIdx === classSubjectsList.length - 1 ? '2px solid var(--color-border)' : '1px solid var(--color-border-light)', backgroundColor: '#f8fafc' }}>
                          <td className="sticky-col-1" style={{ verticalAlign: 'middle', fontWeight: 'bold' }}>{sIdx + 1}</td>
                          <td className="sticky-col-2" style={{ verticalAlign: 'middle', fontWeight: 'bold', textAlign: 'right' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                          <td style={{ fontWeight: '700', backgroundColor: '#e2e8f0' }}>{subjectLabel} <span style={{ fontSize: '11px', color: '#475569' }}>(تقديرية)</span></td>
                          <td colSpan={descSpan} style={{ textAlign: 'center', padding: '6px' }}>
                            <select
                              value={sData?.descriptiveGrade || ''}
                              disabled={!canAction('detailedGrades', 'update')}
                              onChange={(e) => handleDetailedGradeChange(s.id, subj, selectedGradeTerm, 'descriptiveGrade', 'descriptiveGrade', e.target.value)}
                              style={{ padding: '5px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 800, color: sData?.descriptiveGrade ? '#065f46' : '#64748b', background: '#ffffff', minWidth: '150px', textAlign: 'center' }}
                            >
                              <option value="">— لم يُرصد —</option>
                              {DESCRIPTIVE_OPTIONS.map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      );
                    }

                    if (classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3') {
                      const mData = sData[classPeriod] || {};
                      const total = (mData.homework||0) + (mData.attendance||0) + (mData.behavior||0) + (mData.oral||0) + (mData.written||0);

                      return (
                        <tr key={`${s.id}-${subj}`} style={{ borderBottom: subIdx === classSubjectsList.length - 1 ? '2px solid var(--color-border)' : '1px solid var(--color-border-light)' }}>
                          <td className="sticky-col-1" style={{ verticalAlign: 'middle', fontWeight: 'bold' }}>{sIdx + 1}</td>
                          <td className="sticky-col-2" style={{ verticalAlign: 'middle', fontWeight: 'bold', textAlign: 'right' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                          <td style={{ fontWeight: '600', backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>{subjectLabel}</td>
                          <td>
                            <GradeInput 
                              min="0" max="15" 
                              value={mData.homework ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, subj, selectedGradeTerm, classPeriod, 'homework', val)}
                              onFillDown={(val) => handleClassFillDown(sIdx, subj, selectedGradeTerm, classPeriod, 'homework', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td>
                            <GradeInput 
                              min="0" max="15" 
                              value={mData.attendance ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, subj, selectedGradeTerm, classPeriod, 'attendance', val)}
                              onFillDown={(val) => handleClassFillDown(sIdx, subj, selectedGradeTerm, classPeriod, 'attendance', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td>
                            <GradeInput 
                              min="0" max="10" 
                              value={mData.behavior ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, subj, selectedGradeTerm, classPeriod, 'behavior', val)}
                              onFillDown={(val) => handleClassFillDown(sIdx, subj, selectedGradeTerm, classPeriod, 'behavior', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td>
                            <GradeInput 
                              min="0" max="10" 
                              value={mData.oral ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, subj, selectedGradeTerm, classPeriod, 'oral', val)}
                              onFillDown={(val) => handleClassFillDown(sIdx, subj, selectedGradeTerm, classPeriod, 'oral', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td>
                            <GradeInput 
                              min="0" max="50" 
                              value={mData.written ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, subj, selectedGradeTerm, classPeriod, 'written', val)}
                              onFillDown={(val) => handleClassFillDown(sIdx, subj, selectedGradeTerm, classPeriod, 'written', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td style={{ fontWeight: 'bold', color: 'var(--color-primary)', backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>
                            {total} / 100
                          </td>
                        </tr>
                      );
                    } else if (classPeriod === 'termTotal') {
                      const tm1 = calculateMonthTotal(sData.m1);
                      const tm2 = calculateMonthTotal(sData.m2);
                      const tm3 = calculateMonthTotal(sData.m3);
                      const avg = (sData.coursework !== undefined && sData.coursework !== null && sData.coursework !== '')
                        ? roundGrade(sData.coursework)
                        : roundGrade((tm1 + tm2 + tm3) / 15);
                      const total = roundGrade(avg + (Number(sData.finalExam) || 0));

                      return (
                        <tr key={`${s.id}-${subj}`} style={{ borderBottom: subIdx === classSubjectsList.length - 1 ? '2px solid var(--color-border)' : '1px solid var(--color-border-light)' }}>
                          <td className="sticky-col-1" style={{ verticalAlign: 'middle', fontWeight: 'bold' }}>{sIdx + 1}</td>
                          <td className="sticky-col-2" style={{ verticalAlign: 'middle', fontWeight: 'bold', textAlign: 'right' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                          <td style={{ fontWeight: '600', backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>{subjectLabel}</td>
                          <td style={{ fontWeight: 'bold' }}>{avg} / 20</td>
                          <td>
                            <GradeInput 
                              min="0" max={String(dist.finalExamMax)} 
                              value={sData.finalExam ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, subj, selectedGradeTerm, 'finalExam', 'finalExam', val)}
                              onFillDown={(val) => handleClassFillDown(sIdx, subj, selectedGradeTerm, 'finalExam', 'finalExam', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td style={{ fontWeight: 'bold', color: 'var(--color-primary)', backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>
                            {total} / {dist.termMax}
                          </td>
                        </tr>
                      );
                    } else {
                      const t1Val = getSubjectPeriodGradeLocal(s.id, subj, 'term1', 'termTotal');
                      const t2Val = getSubjectPeriodGradeLocal(s.id, subj, 'term2', 'termTotal');
                      const yearlyTotal = Math.round(t1Val + t2Val);

                      return (
                        <tr key={`${s.id}-${subj}`} style={{ borderBottom: subIdx === classSubjectsList.length - 1 ? '2px solid var(--color-border)' : '1px solid var(--color-border-light)' }}>
                          <td className="sticky-col-1" style={{ verticalAlign: 'middle', fontWeight: 'bold' }}>{sIdx + 1}</td>
                          <td className="sticky-col-2" style={{ verticalAlign: 'middle', fontWeight: 'bold', textAlign: 'right' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                          <td style={{ fontWeight: '600', backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>{subjectLabel}</td>
                          <td style={{ fontWeight: 'bold' }}>{t1Val} / 50</td>
                          <td style={{ fontWeight: 'bold' }}>{t2Val} / 50</td>
                          <td style={{ fontWeight: 'bold', color: 'var(--color-primary)', backgroundColor: 'var(--color-bg-container, #f8fafc)', fontSize: '15px' }}>
                            {yearlyTotal} / 100
                          </td>
                        </tr>
                      );
                    }
                  });
                });

                const count = classStudents.length;
                const averageRows = classSubjectsList.filter((subj) => !isDescriptiveSubject(subj)).map((subj) => {
                  const subjectLabel = subj;
                  let hwSum = 0, attSum = 0, behSum = 0, oralSum = 0, wrtSum = 0, monthTotSum = 0;
                  let avgSum = 0, finalSum = 0, termTotSum = 0;
                  let t1Sum = 0, t2Sum = 0, yearlySum = 0;

                  classStudents.forEach(s => {
                    const sData = getStudentDetailedGrades(s.id, subj, selectedGradeTerm);

                    if (classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3') {
                      const mData = sData[classPeriod] || {};
                      hwSum += mData.homework || 0;
                      attSum += mData.attendance || 0;
                      behSum += mData.behavior || 0;
                      oralSum += mData.oral || 0;
                      wrtSum += mData.written || 0;
                      monthTotSum += (mData.homework||0) + (mData.attendance||0) + (mData.behavior||0) + (mData.oral||0) + (mData.written||0);
                    } else if (classPeriod === 'termTotal') {
                      const tm1 = calculateMonthTotal(sData.m1);
                      const tm2 = calculateMonthTotal(sData.m2);
                      const tm3 = calculateMonthTotal(sData.m3);
                      const avg = (sData.coursework !== undefined && sData.coursework !== null && sData.coursework !== '')
                        ? parseFloat(sData.coursework)
                        : parseFloat(((tm1 + tm2 + tm3) / 15).toFixed(2));
                      const total = parseFloat((avg + (sData.finalExam || 0)).toFixed(2));
                      avgSum += avg;
                      finalSum += sData.finalExam || 0;
                      termTotSum += total;
                    } else {
                      const t1Val = getSubjectPeriodGradeLocal(s.id, subj, 'term1', 'termTotal');
                      const t2Val = getSubjectPeriodGradeLocal(s.id, subj, 'term2', 'termTotal');
                      yearlySum += Math.round(t1Val + t2Val);
                      t1Sum += t1Val;
                      t2Sum += t2Val;
                    }
                  });

                  if (classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3') {
                    return (
                      <tr key={`avg-${subj}`} style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)', fontWeight: 'bold' }}>
                        <td className="sticky-col-1" style={{ verticalAlign: 'middle', textAlign: 'center' }}>📈</td>
                        <td className="sticky-col-2" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                          {lang === 'ar' ? 'متوسطات درجات الفصل:' : 'Class Averages:'}
                        </td>
                        <td style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>{subjectLabel}</td>
                        <td>{parseFloat((hwSum / count).toFixed(2))}</td>
                        <td>{parseFloat((attSum / count).toFixed(2))}</td>
                        <td>{parseFloat((behSum / count).toFixed(2))}</td>
                        <td>{parseFloat((oralSum / count).toFixed(2))}</td>
                        <td>{parseFloat((wrtSum / count).toFixed(2))}</td>
                        <td style={{ color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
                          {parseFloat((monthTotSum / count).toFixed(2))}
                        </td>
                      </tr>
                    );
                  } else if (classPeriod === 'termTotal') {
                    return (
                      <tr key={`avg-${subj}`} style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)', fontWeight: 'bold' }}>
                        <td className="sticky-col-1" style={{ verticalAlign: 'middle', textAlign: 'center' }}>📈</td>
                        <td className="sticky-col-2" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                          {lang === 'ar' ? 'متوسطات درجات الفصل:' : 'Class Averages:'}
                        </td>
                        <td style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>{subjectLabel}</td>
                        <td>{parseFloat((avgSum / count).toFixed(2))}</td>
                        <td>{parseFloat((finalSum / count).toFixed(2))}</td>
                        <td style={{ color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
                          {parseFloat((termTotSum / count).toFixed(2))}
                        </td>
                      </tr>
                    );
                  } else {
                    return (
                      <tr key={`avg-${subj}`} style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)', fontWeight: 'bold' }}>
                        <td className="sticky-col-1" style={{ verticalAlign: 'middle', textAlign: 'center' }}>📈</td>
                        <td className="sticky-col-2" style={{ verticalAlign: 'middle', textAlign: 'right' }}>
                          {lang === 'ar' ? 'متوسطات درجات الفصل:' : 'Class Averages:'}
                        </td>
                        <td style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>{subjectLabel}</td>
                        <td>{parseFloat((t1Sum / count).toFixed(2))}</td>
                        <td>{parseFloat((t2Sum / count).toFixed(2))}</td>
                        <td style={{ color: 'var(--color-success)', fontFamily: 'var(--font-mono)' }}>
                          {parseFloat((yearlySum / count).toFixed(2))}
                        </td>
                      </tr>
                    );
                  }
                });

                return (
                  <>
                    {rows}
                    {averageRows}
                  </>
                );
              })()}
            </tbody>
          </table>
        ) : isDescriptiveSubject(classSubject) ? (
            <div>
              <div style={{ padding: '10px 14px', marginBottom: '10px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontWeight: 700, fontSize: '13px' }}>
                ℹ️ مادة تقديرية — يُرصد لها تقدير وصفي فقط ولا تُعرض لها حقول درجات رقمية ولا تدخل في المجموع أو النسبة.
              </div>
              <table className="control-grade-table">
                <thead>
                  <tr>
                    <th className="sticky-col-1" style={{ width: '50px' }}>#</th>
                    <th className="sticky-col-2" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'اسم الطالب' : 'Student Name'}</th>
                    <th style={{ width: '120px' }}>{lang === 'ar' ? 'رقم القيد' : 'Code'}</th>
                    <th>{lang === 'ar' ? 'التقدير الوصفي المعتمد' : 'Descriptive Assessment'}</th>
                  </tr>
                </thead>
                <tbody>
                  {classStudents.length === 0 ? (
                    <tr>
                      <td colSpan="4" style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--color-text-secondary)' }}>
                        {lang === 'ar' ? `لا يوجد طلاب مسجلين في ${selectedClass}` : `No students registered in ${selectedClass}`}
                      </td>
                    </tr>
                  ) : (
                    classStudents.map((s, index) => {
                      const sData = getStudentDetailedGrades(s.id, classSubject, selectedGradeTerm) || {};
                      const curDesc = sData.descriptiveGrade || '';
                      return (
                        <tr key={s.id}>
                          <td className="sticky-col-1">{index + 1}</td>
                          <td className="sticky-col-2" style={{ textAlign: 'right', fontWeight: 'bold' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                          <td style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>{s.student_code || s.id}</td>
                          <td style={{ textAlign: 'center' }}>
                            <select
                              value={curDesc}
                              disabled={!canAction('detailedGrades', 'update')}
                              onChange={(e) => handleDetailedGradeChange(s.id, classSubject, selectedGradeTerm, 'descriptiveGrade', 'descriptiveGrade', e.target.value)}
                              style={{ padding: '6px 18px', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 800, color: curDesc ? '#065f46' : '#64748b', background: '#ffffff', minWidth: '170px', textAlign: 'center' }}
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
        ) : (
            <table className="control-grade-table">
              <thead>
                {classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3' ? (
                  <tr>
                    <th className="sticky-col-1">#</th>
                    <th className="sticky-col-2" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'اسم الطالب' : 'Student Name'}</th>
                    <th>{lang === 'ar' ? 'رقم القيد' : 'Code'}</th>
                    <th>{t.hwLabel}</th>
                    <th>{t.attLabel}</th>
                    <th>{t.behLabel}</th>
                    <th>{t.oralLabel}</th>
                    <th>{t.wrtLabel}</th>
                    <th style={{ backgroundColor: 'var(--color-bg-container, #f1f5f9)' }}>{t.monthTotalLabel}</th>
                    <th>التقدير</th>
                  </tr>
                ) : classPeriod === 'termTotal' ? (
                  <tr>
                    <th className="sticky-col-1">#</th>
                    <th className="sticky-col-2" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'اسم الطالب' : 'Student Name'}</th>
                    <th>{lang === 'ar' ? 'رقم القيد' : 'Code'}</th>
                    <th>{t.termAverageLabel}</th>
                    <th>{t.finalExamLabel}</th>
                    <th style={{ backgroundColor: 'var(--color-bg-container, #f1f5f9)' }}>{t.termTotalLabel}</th>
                    <th>التقدير</th>
                  </tr>
                ) : (
                  <tr>
                    <th className="sticky-col-1">#</th>
                    <th className="sticky-col-2" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'اسم الطالب' : 'Student Name'}</th>
                    <th>{lang === 'ar' ? 'رقم القيد' : 'Code'}</th>
                    <th>{lang === 'ar' ? 'الفصل الدراسي الأول (٥٠)' : 'Term 1 (50)'}</th>
                    <th>{lang === 'ar' ? 'الفصل الدراسي الثاني (٥٠)' : 'Term 2 (50)'}</th>
                    <th style={{ backgroundColor: 'var(--color-bg-container, #f1f5f9)' }}>{t.yearlyTotalLabel}</th>
                    <th>التقدير</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {(() => {
                  if (classStudents.length === 0) {
                    return (
                      <tr>
                        <td colSpan="10" style={{ textAlign: 'center', padding: '32px 20px', color: 'var(--color-text-secondary)' }}>
                          {lang === 'ar' ? `لا يوجد طلاب مسجلين في ${selectedClass}` : `No students registered in ${selectedClass}`}
                        </td>
                      </tr>
                    );
                  }

                  let hwSum = 0, attSum = 0, behSum = 0, oralSum = 0, wrtSum = 0, monthTotSum = 0;
                  let avgSum = 0, finalSum = 0, termTotSum = 0;
                  let t1Sum = 0, t2Sum = 0, yearlySum = 0;
                  let passCount = 0;

                  const rows = classStudents.map((s, index) => {
                    const sData = getStudentDetailedGrades(s.id, classSubject, selectedGradeTerm);

                    if (classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3') {
                      const mData = sData[classPeriod] || {};
                      const total = (mData.homework||0) + (mData.attendance||0) + (mData.behavior||0) + (mData.oral||0) + (mData.written||0);
                      
                      hwSum += mData.homework || 0;
                      attSum += mData.attendance || 0;
                      behSum += mData.behavior || 0;
                      oralSum += mData.oral || 0;
                      wrtSum += mData.written || 0;
                      monthTotSum += total;

                      if (total >= 50) passCount++;

                      return (
                        <tr key={s.id}>
                          <td className="sticky-col-1">{index + 1}</td>
                          <td className="sticky-col-2" style={{ textAlign: 'right', fontWeight: 'bold' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                          <td style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>{s.student_code || s.id}</td>
                          <td>
                            <GradeInput 
                              min="0" max="15" 
                              value={mData.homework ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, classSubject, selectedGradeTerm, classPeriod, 'homework', val)}
                              onFillDown={(val) => handleClassFillDown(index, classSubject, selectedGradeTerm, classPeriod, 'homework', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td>
                            <GradeInput 
                              min="0" max="15" 
                              value={mData.attendance ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, classSubject, selectedGradeTerm, classPeriod, 'attendance', val)}
                              onFillDown={(val) => handleClassFillDown(index, classSubject, selectedGradeTerm, classPeriod, 'attendance', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td>
                            <GradeInput 
                              min="0" max="10" 
                              value={mData.behavior ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, classSubject, selectedGradeTerm, classPeriod, 'behavior', val)}
                              onFillDown={(val) => handleClassFillDown(index, classSubject, selectedGradeTerm, classPeriod, 'behavior', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td>
                            <GradeInput 
                              min="0" max="10" 
                              value={mData.oral ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, classSubject, selectedGradeTerm, classPeriod, 'oral', val)}
                              onFillDown={(val) => handleClassFillDown(index, classSubject, selectedGradeTerm, classPeriod, 'oral', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td>
                            <GradeInput 
                              min="0" max="50" 
                              value={mData.written ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, classSubject, selectedGradeTerm, classPeriod, 'written', val)}
                              onFillDown={(val) => handleClassFillDown(index, classSubject, selectedGradeTerm, classPeriod, 'written', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td style={{ fontWeight: 'bold', color: total >= 50 ? 'var(--color-primary)' : '#b91c1c', backgroundColor: 'var(--color-bg-container, #f8fafc)', fontSize: '14px' }}>
                            {total} / 100
                          </td>
                          <td style={{ fontWeight: 'bold', color: total >= 80 ? 'var(--color-success)' : total >= 50 ? '#d97706' : '#b91c1c' }}>
                            {getGradeEstimate(total, 100)}
                          </td>
                        </tr>
                      );
                    } else if (classPeriod === 'termTotal') {
                      const tm1 = calculateMonthTotal(sData.m1);
                      const tm2 = calculateMonthTotal(sData.m2);
                      const tm3 = calculateMonthTotal(sData.m3);
                      const avg = (sData.coursework !== undefined && sData.coursework !== null && sData.coursework !== '')
                        ? roundGrade(sData.coursework)
                        : roundGrade((tm1 + tm2 + tm3) / 15);
                      const total = roundGrade(avg + (Number(sData.finalExam) || 0));
                      avgSum += avg;
                      finalSum += Number(sData.finalExam) || 0;
                      termTotSum += total;

                      if (total >= dist.termMax * 0.5) passCount++;

                      return (
                        <tr key={s.id}>
                          <td className="sticky-col-1">{index + 1}</td>
                          <td className="sticky-col-2" style={{ textAlign: 'right', fontWeight: 'bold' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                          <td style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>{s.student_code || s.id}</td>
                          <td style={{ fontWeight: 'bold' }}>{avg} / 20</td>
                          <td>
                            <GradeInput 
                              min="0" max={String(dist.finalExamMax)} 
                              value={sData.finalExam ?? 0}
                              onChange={(val) => handleDetailedGradeChange(s.id, classSubject, selectedGradeTerm, 'finalExam', 'finalExam', val)}
                              onFillDown={(val) => handleClassFillDown(index, classSubject, selectedGradeTerm, 'finalExam', 'finalExam', val)}
                              disabled={!canAction('detailedGrades', 'update')}
                            />
                          </td>
                          <td style={{ fontWeight: 'bold', color: 'var(--color-primary)', backgroundColor: 'var(--color-bg-container, #f8fafc)' }}>
                            {total} / {dist.termMax}
                          </td>
                          <td style={{ fontWeight: 'bold' }}>
                            {getGradeEstimate(total, dist.termMax)}
                          </td>
                        </tr>
                      );
                    } else {
                      const t1Val = getSubjectPeriodGradeLocal(s.id, classSubject, 'term1', 'termTotal');
                      const t2Val = getSubjectPeriodGradeLocal(s.id, classSubject, 'term2', 'termTotal');
                      const yearlyTotal = Math.round(t1Val + t2Val);
                      t1Sum += t1Val;
                      t2Sum += t2Val;
                      yearlySum += yearlyTotal;

                      if (yearlyTotal >= 50) passCount++;

                      return (
                        <tr key={s.id}>
                          <td className="sticky-col-1">{index + 1}</td>
                          <td className="sticky-col-2" style={{ textAlign: 'right', fontWeight: 'bold' }}>{lang === 'ar' ? s.name : (s.nameEn || s.name)}</td>
                          <td style={{ color: 'var(--color-text-secondary)', fontSize: '12px' }}>{s.student_code || s.id}</td>
                          <td style={{ fontWeight: 'bold' }}>{t1Val} / 50</td>
                          <td style={{ fontWeight: 'bold' }}>{t2Val} / 50</td>
                          <td style={{ fontWeight: 'bold', color: 'var(--color-primary)', backgroundColor: 'var(--color-bg-container, #f8fafc)', fontSize: '15px' }}>
                            {yearlyTotal} / 100
                          </td>
                          <td style={{ fontWeight: 'bold' }}>
                            {getGradeEstimate(yearlyTotal, 100)}
                          </td>
                        </tr>
                      );
                    }
                  });

                  const count = classStudents.length || 1;
                  const passRate = parseFloat(((passCount / count) * 100).toFixed(0));

                  return (
                    <>
                      {rows}
                      {/* Row 1: مجموع درجات الفصل */}
                      <tr style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)', fontWeight: 'bold', borderTop: '2px solid var(--color-border)' }}>
                        <td className="sticky-col-1">📊</td>
                        <td className="sticky-col-2" style={{ textAlign: 'right' }}>
                          {lang === 'ar' ? 'مجموع درجات الفصل:' : 'Class Total Sum:'}
                        </td>
                        <td>-</td>
                        {classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3' ? (
                          <>
                            <td>{parseFloat(hwSum.toFixed(1))}</td>
                            <td>{parseFloat(attSum.toFixed(1))}</td>
                            <td>{parseFloat(behSum.toFixed(1))}</td>
                            <td>{parseFloat(oralSum.toFixed(1))}</td>
                            <td>{parseFloat(wrtSum.toFixed(1))}</td>
                            <td style={{ color: 'var(--color-primary)', fontSize: '15px' }}>{parseFloat(monthTotSum.toFixed(1))}</td>
                            <td>-</td>
                          </>
                        ) : classPeriod === 'termTotal' ? (
                          <>
                            <td>{parseFloat(avgSum.toFixed(1))}</td>
                            <td>{parseFloat(finalSum.toFixed(1))}</td>
                            <td style={{ color: 'var(--color-primary)', fontSize: '15px' }}>{parseFloat(termTotSum.toFixed(1))}</td>
                            <td>-</td>
                          </>
                        ) : (
                          <>
                            <td>{parseFloat(t1Sum.toFixed(1))}</td>
                            <td>{parseFloat(t2Sum.toFixed(1))}</td>
                            <td style={{ color: 'var(--color-primary)', fontSize: '15px' }}>{parseFloat(yearlySum.toFixed(1))}</td>
                            <td>-</td>
                          </>
                        )}
                      </tr>

                      {/* Row 2: متوسط درجات الفصل */}
                      <tr style={{ backgroundColor: 'var(--color-surface, #ffffff)', fontWeight: 'bold' }}>
                        <td className="sticky-col-1">📈</td>
                        <td className="sticky-col-2" style={{ textAlign: 'right' }}>
                          {lang === 'ar' ? 'متوسط درجات الفصل:' : 'Class Average:'}
                        </td>
                        <td>-</td>
                        {classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3' ? (
                          <>
                            <td>{parseFloat((hwSum / count).toFixed(2))}</td>
                            <td>{parseFloat((attSum / count).toFixed(2))}</td>
                            <td>{parseFloat((behSum / count).toFixed(2))}</td>
                            <td>{parseFloat((oralSum / count).toFixed(2))}</td>
                            <td>{parseFloat((wrtSum / count).toFixed(2))}</td>
                            <td style={{ color: 'var(--color-success)', fontSize: '15px' }}>{parseFloat((monthTotSum / count).toFixed(2))} / 100</td>
                            <td style={{ color: 'var(--color-success)' }}>{getGradeEstimate(parseFloat((monthTotSum / count).toFixed(2)), 100)}</td>
                          </>
                        ) : classPeriod === 'termTotal' ? (
                          <>
                            <td>{formatOneDecimal(avgSum / count)}</td>
                            <td>{formatOneDecimal(finalSum / count)}</td>
                            <td style={{ color: 'var(--color-success)', fontSize: '15px' }}>{formatOneDecimal(termTotSum / count)} / {dist.termMax}</td>
                            <td style={{ color: 'var(--color-success)' }}>{getGradeEstimate(termTotSum / count, dist.termMax)}</td>
                          </>
                        ) : (
                          <>
                            <td>{formatOneDecimal(t1Sum / count)}</td>
                            <td>{formatOneDecimal(t2Sum / count)}</td>
                            <td style={{ color: 'var(--color-success)', fontSize: '15px' }}>{formatOneDecimal(yearlySum / count)} / {yearlyMaxPerSubj}</td>
                            <td style={{ color: 'var(--color-success)' }}>{getGradeEstimate(yearlySum / count, yearlyMaxPerSubj)}</td>
                          </>
                        )}
                      </tr>

                      {/* Row 3: نسبة النجاح في المادة */}
                      <tr style={{ backgroundColor: 'var(--color-bg-container, #f8fafc)', fontWeight: 'bold' }}>
                        <td className="sticky-col-1">✅</td>
                        <td className="sticky-col-2" style={{ textAlign: 'right' }}>
                          {lang === 'ar' ? 'نسبة النجاح في المادة (≥ 50%):' : 'Pass Rate %:'}
                        </td>
                        <td>-</td>
                        <td colSpan={classPeriod === 'm1' || classPeriod === 'm2' || classPeriod === 'm3' ? 6 : 3} style={{ textAlign: 'center', color: passRate >= 70 ? 'var(--color-success)' : passRate >= 50 ? '#d97706' : '#b91c1c', fontSize: '14px' }}>
                          {passRate}% ({passCount} من {count} طلاب)
                        </td>
                        <td>-</td>
                      </tr>
                    </>
                  );
                })()}
              </tbody>
            </table>
        )}
      </div>
    </>
  );
});

export default ClassView;
