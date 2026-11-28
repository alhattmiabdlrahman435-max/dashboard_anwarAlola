import { memo, useCallback, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useStudents } from '../../contexts/Students/useStudents';
import { useSubjects } from '../../contexts/Subjects/useSubjects';
import { useClasses } from '../../contexts/Classes/useClasses';
import { calculateMonthTotal, getGradeDistribution } from '../../utils/gradesHelper';
import GradeInput from './GradeInput';
import { getCompatibleLeftFields, formatFillLeftMessage } from '../../utils/gradeFillHelpers';

const DESCRIPTIVE_OPTIONS = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];

const defaultDetailedGradeObj = (hw, att, beh, oral, wrt, final) => ({
  m1: { homework: hw, attendance: att, behavior: beh, oral: oral, written: wrt },
  m2: { homework: Math.max(0, hw - 1), attendance: att, behavior: beh, oral: Math.max(0, oral - 1), written: Math.max(0, wrt - 2) },
  m3: { homework: hw, attendance: att, behavior: beh, oral: oral, written: wrt },
  finalExam: final
});

const SubjectView = memo(function SubjectView() {
  const {
    lang,
    t,
    detailedGrades,
    getStudentDetailedGrades,
    handleDetailedGradeChange: handleDetailedGradeChangeContext,
    bulkSaveGrades,
    stageGradesLocal,
    commitPendingGrades,
    pendingGradeUpdates,
    syncGeneralGrades,
    setToastMessage,
    selectedGradeStudentId,
    selectedGradeTerm,
    selectedGradeSubject,
    canAction
  } = useApp();

  const { students } = useStudents();
  const { subjects } = useSubjects();
  const { classes } = useClasses();
  const [activePeriodKey, setActivePeriodKey] = useState(null);

  const handleDetailedGradeChange = useCallback((studentId, subject, term, monthKey, field, val) => {
    handleDetailedGradeChangeContext(studentId, subject, term, monthKey, field, val, students, subjects);
  }, [handleDetailedGradeChangeContext, students, subjects]);

  const handleSubjectFillDown = useCallback((startMonthIdx, field, val) => {
    const months = ['m1', 'm2', 'm3'];
    const updates = [];
    for (let i = startMonthIdx + 1; i < months.length; i++) {
      updates.push({
        studentId: selectedGradeStudentId,
        subject: selectedGradeSubject,
        term: selectedGradeTerm,
        monthKey: months[i],
        field,
        value: val,
      });
    }
    if (updates.length > 0) {
      stageGradesLocal?.(updates, students);
    }
    setToastMessage?.(`⬇️ تم تعبئة (${val}) للأشهر التالية (${updates.length} شهر) — اضغط «حفظ الدرجات المدخلة» للحفظ.`);
  }, [selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, stageGradesLocal, students, setToastMessage]);

  const handleSubjectFillLeft = useCallback((monthKey, startField, val) => {
    const { compatible, skipped } = getCompatibleLeftFields(startField, val);
    const updates = compatible.map((c) => ({
      studentId: selectedGradeStudentId,
      subject: selectedGradeSubject,
      term: selectedGradeTerm,
      monthKey,
      field: c.field,
      value: val,
    }));
    if (updates.length > 0) {
      stageGradesLocal?.(updates, students);
    }
    setToastMessage?.(`${formatFillLeftMessage(val, updates.length, skipped)} — اضغط «حفظ الدرجات المدخلة» للحفظ.`);
  }, [selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, stageGradesLocal, students, setToastMessage]);

  const student = students.find(s => s.id === selectedGradeStudentId);
  const studentClassObj = useMemo(() => {
    if (!student) return null;
    return (classes || []).find((c) =>
      (student.class_id && Number(c.numericId || String(c.id).replace(/\D/g, '')) === Number(student.class_id)) ||
      `${c.grade} - ${c.section}` === `${student.grade} - ${student.section}` ||
      `${c.grade_ar} - ${c.section_ar}` === `${student.grade_ar || student.grade} - ${student.section_ar || student.section}`
    );
  }, [classes, student]);

  const isDescriptive = studentClassObj?.subjectConfigs?.[selectedGradeSubject]?.subject_type === 'descriptive';
  const dist = useMemo(
    () => getGradeDistribution(studentClassObj?.grade_ar || studentClassObj?.grade || studentClassObj?.name || student?.grade_ar || student?.grade || ''),
    [studentClassObj, student]
  );
  const gradesData = getStudentDetailedGrades(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm);

  const m1_total = calculateMonthTotal(gradesData.m1);
  const m2_total = calculateMonthTotal(gradesData.m2);
  const m3_total = calculateMonthTotal(gradesData.m3);
  
  const monthsAverage = (gradesData.coursework !== undefined && gradesData.coursework !== null && gradesData.coursework !== '')
    ? parseFloat(gradesData.coursework)
    : parseFloat(((m1_total + m2_total + m3_total) / 15).toFixed(2));
  const termTotal = parseFloat((monthsAverage + (gradesData.finalExam || 0)).toFixed(2));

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
          <strong>{t.subjectLabel}: </strong>
          <span>{selectedGradeSubject}</span>
        </div>
      </div>

      {isDescriptive ? (
        <div style={{ padding: '24px', backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', marginTop: 'var(--space-md)', textAlign: 'center' }}>
          <div style={{ marginBottom: '12px', fontSize: '13.5px', fontWeight: 700, color: '#1e3a8a', background: '#eff6ff', padding: '8px 14px', borderRadius: '8px', display: 'inline-block' }}>
            ℹ️ مادة تقديرية — يُرصد لها التقدير الوصفي فقط ولا تُعرض لها درجات رقمية أو محصلات شهرية.
          </div>
          <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
            <label style={{ fontWeight: 800, fontSize: '15px', color: 'var(--color-text-primary)' }}>التقدير الوصفي المعتمد للفصل:</label>
            <select
              value={gradesData?.descriptiveGrade || ''}
              disabled={!canAction('detailedGrades', 'update')}
              onChange={(e) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'descriptiveGrade', 'descriptiveGrade', e.target.value)}
              style={{ padding: '8px 24px', borderRadius: '10px', border: '1.5px solid #062A5A', fontWeight: 800, fontSize: '16px', color: gradesData?.descriptiveGrade ? '#065f46' : '#64748b', background: '#ffffff', minWidth: '220px', textAlign: 'center' }}
            >
              <option value="">— لم يُرصد —</option>
              {DESCRIPTIVE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </div>
        </div>
      ) : (
      <>
      <div className="control-grade-table-container">
        <table className="control-grade-table">
          <thead>
            <tr>
              <th className="sticky-col-name" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'الفترة التقييمية' : 'Evaluation Period'}</th>
              <th>{t.hwLabel}</th>
              <th>{t.attLabel}</th>
              <th>{t.behLabel}</th>
              <th>{t.oralLabel}</th>
              <th>{t.wrtLabel}</th>
              <th>{t.monthTotalLabel} (100)</th>
            </tr>
          </thead>
          <tbody>
            {/* Month 1 */}
            <tr
              className={activePeriodKey === 'm1' ? 'active-student-row' : ''}
              onClick={() => setActivePeriodKey('m1')}
              onFocusCapture={() => setActivePeriodKey('m1')}
            >
              <td className="sticky-col-name" style={{ fontWeight: 'bold', textAlign: 'right', cursor: 'pointer' }}>{t.m1Label}</td>
              <td>
                <GradeInput 
                  min="0" max="15" 
                  value={gradesData.m1.homework}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm1', 'homework', val)}
                  onFillDown={(val) => handleSubjectFillDown(0, 'homework', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m1', 'homework', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="15" 
                  value={gradesData.m1.attendance}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm1', 'attendance', val)}
                  onFillDown={(val) => handleSubjectFillDown(0, 'attendance', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m1', 'attendance', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="10" 
                  value={gradesData.m1.behavior}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm1', 'behavior', val)}
                  onFillDown={(val) => handleSubjectFillDown(0, 'behavior', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m1', 'behavior', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="10" 
                  value={gradesData.m1.oral}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm1', 'oral', val)}
                  onFillDown={(val) => handleSubjectFillDown(0, 'oral', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m1', 'oral', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="50" 
                  value={gradesData.m1.written}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm1', 'written', val)}
                  onFillDown={(val) => handleSubjectFillDown(0, 'written', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td style={{ fontWeight: 'bold', fontFamily: 'var(--font-mono)' }}>{m1_total}</td>
            </tr>
            
            {/* Month 2 */}
            <tr
              className={activePeriodKey === 'm2' ? 'active-student-row' : ''}
              onClick={() => setActivePeriodKey('m2')}
              onFocusCapture={() => setActivePeriodKey('m2')}
            >
              <td className="sticky-col-name" style={{ fontWeight: 'bold', textAlign: 'right', cursor: 'pointer' }}>{t.m2Label}</td>
              <td>
                <GradeInput 
                  min="0" max="15" 
                  value={gradesData.m2.homework}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm2', 'homework', val)}
                  onFillDown={(val) => handleSubjectFillDown(1, 'homework', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m2', 'homework', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="15" 
                  value={gradesData.m2.attendance}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm2', 'attendance', val)}
                  onFillDown={(val) => handleSubjectFillDown(1, 'attendance', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m2', 'attendance', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="10" 
                  value={gradesData.m2.behavior}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm2', 'behavior', val)}
                  onFillDown={(val) => handleSubjectFillDown(1, 'behavior', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m2', 'behavior', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="10" 
                  value={gradesData.m2.oral}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm2', 'oral', val)}
                  onFillDown={(val) => handleSubjectFillDown(1, 'oral', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m2', 'oral', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="50" 
                  value={gradesData.m2.written}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm2', 'written', val)}
                  onFillDown={(val) => handleSubjectFillDown(1, 'written', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td style={{ fontWeight: 'bold', fontFamily: 'var(--font-mono)' }}>{m2_total}</td>
            </tr>

            {/* Month 3 */}
            <tr
              className={activePeriodKey === 'm3' ? 'active-student-row' : ''}
              onClick={() => setActivePeriodKey('m3')}
              onFocusCapture={() => setActivePeriodKey('m3')}
            >
              <td className="sticky-col-name" style={{ fontWeight: 'bold', textAlign: 'right', cursor: 'pointer' }}>{t.m3Label}</td>
              <td>
                <GradeInput 
                  min="0" max="15" 
                  value={gradesData.m3.homework}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm3', 'homework', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m3', 'homework', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="15" 
                  value={gradesData.m3.attendance}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm3', 'attendance', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m3', 'attendance', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="10" 
                  value={gradesData.m3.behavior}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm3', 'behavior', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m3', 'behavior', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="10" 
                  value={gradesData.m3.oral}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm3', 'oral', val)}
                  onFillLeft={(val) => handleSubjectFillLeft('m3', 'oral', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td>
                <GradeInput 
                  min="0" max="50" 
                  value={gradesData.m3.written}
                  onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'm3', 'written', val)}
                  disabled={!canAction('detailedGrades', 'update')}
                />
              </td>
              <td style={{ fontWeight: 'bold', fontFamily: 'var(--font-mono)' }}>{m3_total}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Calculations Panel */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
        gap: 'var(--space-lg)',
        marginTop: 'var(--space-md)'
      }}>
        {/* Term Average */}
        <div style={{ padding: 'var(--space-lg)', backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', textAlign: 'center' }}>
          <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--color-text-secondary)' }}>
            📈 {t.termAverageLabel}
          </span>
          <div style={{ fontSize: '26px', fontWeight: '900', color: 'var(--color-primary)', marginTop: '8px' }}>
            {monthsAverage} / 20
          </div>
          <span style={{ fontSize: '10px', color: 'var(--color-text-secondary)' }}>
            {lang === 'ar' ? '(مجموع الـ ٣ أشهر مقسوماً على ١٥)' : '(Total of 3 months divided by 15)'}
          </span>
        </div>

        {/* Final Exam Grade */}
        <div style={{ padding: 'var(--space-lg)', backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', textAlign: 'center' }}>
          <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--color-text-secondary)' }}>
            📝 {t.finalExamLabel} ({dist.finalExamMax})
          </span>
          <div style={{ marginTop: '8px', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            <GradeInput 
              style={{ width: '100px', fontSize: '20px', height: '46px', textAlign: 'center', fontWeight: 'bold' }} 
              min="0" max={dist.finalExamMax}
              value={gradesData.finalExam}
              onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, selectedGradeSubject, selectedGradeTerm, 'finalExam', '', val)}
              disabled={!canAction('detailedGrades', 'update')}
            />
          </div>
        </div>

        {/* Total Term Grade */}
        <div style={{ padding: 'var(--space-lg)', backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', textAlign: 'center' }}>
          <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--color-text-secondary)' }}>
            🏆 {t.termTotalLabel}
          </span>
          <div style={{ fontSize: '26px', fontWeight: '900', color: 'var(--color-success)', marginTop: '8px' }}>
            {termTotal} / {dist.termMax}
          </div>
          <span style={{ fontSize: '10px', color: 'var(--color-text-secondary)' }}>
            {lang === 'ar' ? '(المحصلة + درجة النهائي)' : '(Avg + Final Exam score)'}
          </span>
        </div>

        {/* Yearly Total Grade */}
        {(() => {
          const record = detailedGrades.find(r => r.studentId === selectedGradeStudentId);
          if (!record) return null;
          
          const t1 = record.grades.term1[selectedGradeSubject] || defaultDetailedGradeObj(0,0,0,0,0,0);
          const t1_tot = calculateMonthTotal(t1.m1) + calculateMonthTotal(t1.m2) + calculateMonthTotal(t1.m3);
          const t1_avg = parseFloat((t1_tot / 15).toFixed(2));
          const t1_final = t1_avg + t1.finalExam;
          
          const t2 = record.grades.term2[selectedGradeSubject] || defaultDetailedGradeObj(0,0,0,0,0,0);
          const t2_tot = calculateMonthTotal(t2.m1) + calculateMonthTotal(t2.m2) + calculateMonthTotal(t2.m3);
          const t2_avg = parseFloat((t2_tot / 15).toFixed(2));
          const t2_final = t2_avg + t2.finalExam;

          const yearlyTotal = Math.round(t1_final + t2_final);

          return (
            <div style={{ padding: 'var(--space-lg)', backgroundColor: 'var(--color-surface)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-card)', textAlign: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: '600', color: 'var(--color-text-secondary)' }}>
                👑 {t.yearlyTotalLabel}
              </span>
              <div style={{ fontSize: '26px', fontWeight: '900', color: 'var(--color-accent)', marginTop: '8px' }}>
                {yearlyTotal} / 100
              </div>
              <span style={{ fontSize: '10px', color: 'var(--color-text-secondary)' }}>
                {lang === 'ar' ? `(الفصل ١: ${t1_final.toFixed(1)} + الفصل ٢: ${t2_final.toFixed(1)})` : `(T1: ${t1_final.toFixed(1)} + T2: ${t2_final.toFixed(1)})`}
              </span>
            </div>
          );
        })()}
      </div>

      <button 
        className="btn-filled" 
        style={{ alignSelf: 'flex-end', marginTop: 'var(--space-md)' }}
        onClick={async () => {
          if (pendingGradeUpdates?.length > 0) {
            const res = await commitPendingGrades?.(students, subjects);
            if (res && res.success === false) return;
          }
          syncGeneralGrades(selectedGradeStudentId);
          setToastMessage(t.gradesSaveSuccess);
          setTimeout(() => setToastMessage(''), 3000);
        }}
      >
        💾 {t.saveGradesBtn}{pendingGradeUpdates?.length > 0 ? ` (${pendingGradeUpdates.length})` : ''}
      </button>
      </>
      )}
    </>
  );
})

export default SubjectView;
