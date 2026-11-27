import { memo, useCallback, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { useStudents } from '../../contexts/Students/useStudents';
import { useSubjects } from '../../contexts/Subjects/useSubjects';
import { useClasses } from '../../contexts/Classes/useClasses';
import GradeInput from './GradeInput';

const DESCRIPTIVE_OPTIONS = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];

const MonthView = memo(function MonthView({ selectedMonth }) {
  const {
    lang,
    t,
    getStudentDetailedGrades,
    handleDetailedGradeChange: handleDetailedGradeChangeContext,
    syncGeneralGrades,
    setToastMessage,
    selectedGradeStudentId,
    selectedGradeTerm,
    canAction
  } = useApp();

  const { students } = useStudents();
  const { subjects } = useSubjects();
  const { classes } = useClasses();

  const handleDetailedGradeChange = useCallback((studentId, subject, term, monthKey, field, val) => {
    handleDetailedGradeChangeContext(studentId, subject, term, monthKey, field, val, students, subjects);
  }, [handleDetailedGradeChangeContext, students, subjects]);

  const student = students.find(s => s.id === selectedGradeStudentId);
  const studentClassObj = useMemo(() => {
    if (!student) return null;
    return (classes || []).find((c) =>
      (student.class_id && Number(c.numericId || String(c.id).replace(/\D/g, '')) === Number(student.class_id)) ||
      `${c.grade} - ${c.section}` === `${student.grade} - ${student.section}` ||
      `${c.grade_ar} - ${c.section_ar}` === `${student.grade_ar || student.grade} - ${student.section_ar || student.section}`
    );
  }, [classes, student]);

  return (
    <>
      <div style={{ padding: 'var(--space-md)', background: 'var(--gradient-brand)', color: '#ffffff', borderRadius: 'var(--radius-card)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <strong>{lang === 'ar' ? student?.name : student?.nameEn}</strong>
          <span style={{ marginInlineStart: '12px', opacity: 0.8, fontSize: '13px' }}>
            ({lang === 'ar' ? student?.grade : student?.gradeEn} - {student?.section})
          </span>
        </div>
        <div>
          <strong>{lang === 'ar' ? 'الفترة التقييمية: ' : 'Evaluation Period: '} </strong>
          <span>{selectedMonth === 'm1' ? t.m1Label : selectedMonth === 'm2' ? t.m2Label : t.m3Label}</span>
        </div>
      </div>

      <div className="control-grade-table-container">
        <table className="control-grade-table">
          <thead>
            <tr>
              <th className="sticky-col-name" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'المادة الدراسية' : 'Academic Subject'}</th>
              <th>{t.hwLabel}</th>
              <th>{t.attLabel}</th>
              <th>{t.behLabel}</th>
              <th>{t.oralLabel}</th>
              <th>{t.wrtLabel}</th>
              <th>{t.monthTotalLabel} (100)</th>
            </tr>
          </thead>
          <tbody>
            {(() => {
              const subjectConfigs = studentClassObj?.subjectConfigs || {};
              const rawList = (studentClassObj?.subjects && studentClassObj.subjects.length > 0)
                ? studentClassObj.subjects
                : (subjects && subjects.length > 0)
                  ? subjects.map(s => s.name || s.name_ar).filter(Boolean)
                  : ['القرآن الكريم', 'التربية الإسلامية', 'لغتي', 'اللغة الإنجليزية', 'الرياضيات', 'العلوم'];
              const subjectsList = rawList.filter((subj) => {
                const cfg = subjectConfigs[subj];
                return cfg?.subject_type !== 'descriptive' || cfg?.show_in_grade_sheet !== false;
              });

              return subjectsList.map((subj) => {
                const subjectObj = (subjects || []).find(s => (s.name || s.name_ar) === subj);
                const subjectLabel = lang === 'ar' ? subj : (subjectObj?.nameEn || subj);
                const sData = getStudentDetailedGrades(selectedGradeStudentId, subj, selectedGradeTerm);
                const isDesc = subjectConfigs[subj]?.subject_type === 'descriptive';

                if (isDesc) {
                  const curDesc = sData?.descriptiveGrade || '';
                  return (
                    <tr key={subj} style={{ backgroundColor: '#f8fafc' }}>
                      <td className="sticky-col-name" style={{ fontWeight: 'bold', textAlign: 'right', backgroundColor: '#e2e8f0' }}>
                        {subjectLabel} <span style={{ fontSize: '11px', color: '#475569' }}>(تقديرية)</span>
                      </td>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '6px' }}>
                        <select
                          value={curDesc}
                          disabled={!canAction('detailedGrades', 'update')}
                          onChange={(e) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, 'descriptiveGrade', 'descriptiveGrade', e.target.value)}
                          style={{ padding: '5px 16px', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 800, color: curDesc ? '#065f46' : '#64748b', background: '#ffffff', minWidth: '170px', textAlign: 'center' }}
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

                const mData = sData[selectedMonth] || {};
                const total = (mData.homework||0) + (mData.attendance||0) + (mData.behavior||0) + (mData.oral||0) + (mData.written||0);

                return (
                  <tr key={subj}>
                    <td className="sticky-col-name" style={{ fontWeight: 'bold', textAlign: 'right' }}>{subjectLabel}</td>
                  <td>
                    <GradeInput 
                      min="0" max="15" 
                      value={mData.homework ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'homework', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td>
                    <GradeInput 
                      min="0" max="15" 
                      value={mData.attendance ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'attendance', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td>
                    <GradeInput 
                      min="0" max="10" 
                      value={mData.behavior ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'behavior', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td>
                    <GradeInput 
                      min="0" max="10" 
                      value={mData.oral ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'oral', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td>
                    <GradeInput 
                      min="0" max="50" 
                      value={mData.written ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'written', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td style={{ fontWeight: 'bold', fontFamily: 'var(--font-mono)' }}>{total}</td>
                </tr>
              );
            });
          })()}
          </tbody>
        </table>
      </div>

      <button 
        className="btn-filled" 
        style={{ alignSelf: 'flex-end', marginTop: 'var(--space-md)' }}
        onClick={() => {
          syncGeneralGrades(selectedGradeStudentId);
          setToastMessage(t.gradesSaveSuccess);
          setTimeout(() => setToastMessage(''), 3000);
        }}
      >
        💾 {t.saveGradesBtn}
      </button>
    </>
  );
})

export default MonthView;
