import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useStudents } from '../../contexts/Students/useStudents';
import { useSubjects } from '../../contexts/Subjects/useSubjects';
import { useClasses } from '../../contexts/Classes/useClasses';
import { useAuth } from '../../contexts/Auth/useAuth';
import GradeInput from './GradeInput';
import CopyPrevMonthModal from './CopyPrevMonthModal';
import { getCompatibleLeftFields, formatFillLeftMessage } from '../../utils/gradeFillHelpers';
import {
  COMPONENT_FIELDS,
  getFieldMeta,
  readGradeClipboard,
  writeGradeClipboard,
  subscribeGradeClipboard,
  checkClipboardCompatibility,
} from '../../utils/gradeClipboard';

const DESCRIPTIVE_OPTIONS = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];

const MonthView = memo(function MonthView({ selectedMonth }) {
  const {
    lang,
    t,
    getStudentDetailedGrades,
    handleDetailedGradeChange: handleDetailedGradeChangeContext,
    bulkSaveGrades,
    stageGradesLocal,
    commitPendingGrades,
    pendingGradeUpdates,
    fetchClassGrades,
    syncGeneralGrades,
    triggerConfirm,
    setToastMessage,
    selectedGradeStudentId,
    selectedGradeTerm,
    canAction
  } = useApp();

  const { students } = useStudents();
  const { subjects } = useSubjects();
  const { classes } = useClasses();
  const { currentUser } = useAuth();
  const [showCopyPrevMonthModal, setShowCopyPrevMonthModal] = useState(false);
  const [clipboard, setClipboard] = useState(() => readGradeClipboard());
  const [activeRowKey, setActiveRowKey] = useState(null);

  useEffect(() => subscribeGradeClipboard(setClipboard), []);

  const academicYearId = localStorage.getItem('selected_academic_year_id') || 'default';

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

  const studentClassId = useMemo(() => {
    if (!studentClassObj) return null;
    return studentClassObj.numericId || String(studentClassObj.id).replace(/\D/g, '');
  }, [studentClassObj]);

  const studentClassName = studentClassObj
    ? (studentClassObj.name || `${studentClassObj.grade_ar || studentClassObj.grade} - ${studentClassObj.section_ar || studentClassObj.section}`)
    : '';

  const getSubjectIdByName = useCallback((subjName) => {
    const found = (subjects || []).find((x) => (x.name || x.name_ar) === subjName);
    return found ? Number(found.numericId || String(found.id).replace(/\D/g, '')) : null;
  }, [subjects]);

  const handleCopySubjectRow = useCallback((subjName, isDesc) => {
    const sData = getStudentDetailedGrades(selectedGradeStudentId, subjName, selectedGradeTerm) || {};
    if (isDesc) {
      writeGradeClipboard({
        mode: 'row',
        academicYearId,
        isDescriptive: true,
        source: {
          classId: studentClassId,
          className: studentClassName,
          subjectId: getSubjectIdByName(subjName),
          subjectName: subjName,
          term: selectedGradeTerm,
          monthKey: 'descriptiveGrade',
          studentId: selectedGradeStudentId,
          studentName: student?.name || '',
        },
        components: { descriptiveGrade: sData.descriptiveGrade ?? '' },
      });
    } else {
      const mData = sData?.[selectedMonth] || {};
      writeGradeClipboard({
        mode: 'row',
        academicYearId,
        isDescriptive: false,
        source: {
          classId: studentClassId,
          className: studentClassName,
          subjectId: getSubjectIdByName(subjName),
          subjectName: subjName,
          term: selectedGradeTerm,
          monthKey: selectedMonth,
          studentId: selectedGradeStudentId,
          studentName: student?.name || '',
        },
        components: {
          homework: mData.homework ?? null,
          attendance: mData.attendance ?? null,
          behavior: mData.behavior ?? null,
          oral: mData.oral ?? null,
          written: mData.written ?? null,
        },
      });
    }
    setToastMessage?.(`📋 تم نسخ صف مادة (${subjName}) للطالب (${student?.name || ''}).`);
  }, [getStudentDetailedGrades, selectedGradeStudentId, selectedGradeTerm, academicYearId, studentClassId, studentClassName, getSubjectIdByName, student, selectedMonth, setToastMessage]);

  const handlePasteSubjectRow = useCallback((targetSubjName, isDesc) => {
    if (!clipboard || clipboard.mode !== 'row') return;
    const compat = checkClipboardCompatibility(clipboard, { academicYearId, isDescriptive: isDesc });
    if (!compat.compatible) {
      setToastMessage?.(`⚠️ ${compat.reason}`);
      return;
    }
    const targetData = getStudentDetailedGrades(selectedGradeStudentId, targetSubjName, selectedGradeTerm) || {};
    const targetMonth = targetData?.[selectedMonth] || {};
    const existingCount = isDesc
      ? (targetData.descriptiveGrade ? 1 : 0)
      : COMPONENT_FIELDS.filter((f) => targetMonth[f.key] !== null && targetMonth[f.key] !== undefined && Number(targetMonth[f.key]) > 0).length;

    const executePaste = () => {
      const updates = [];
      if (isDesc) {
        updates.push({
          studentId: selectedGradeStudentId,
          subject: targetSubjName,
          term: selectedGradeTerm,
          monthKey: 'descriptiveGrade',
          field: 'descriptiveGrade',
          value: clipboard.components?.descriptiveGrade ?? '',
        });
      } else {
        COMPONENT_FIELDS.forEach((f) => {
          const val = clipboard.components?.[f.key];
          if (val !== null && val !== undefined) {
            updates.push({
              studentId: selectedGradeStudentId,
              subject: targetSubjName,
              term: selectedGradeTerm,
              monthKey: selectedMonth,
              field: f.key,
              value: Math.min(f.max, Math.max(0, Number(val))),
            });
          }
        });
      }
      if (updates.length > 0) {
        stageGradesLocal?.(updates, students);
        setToastMessage?.(`📥 تم لصق الدرجات في مادة (${targetSubjName}) — اضغط «حفظ الدرجات المدخلة» للاعتماد.`);
      }
    };

    if (existingCount > 0) {
      triggerConfirm?.({
        title: 'تأكيد لصق درجات الصف',
        message: `سيتم لصق الدرجات المنسوخة من (${clipboard.source.subjectName}) إلى مادة (${targetSubjName}).\nيوجد (${existingCount}) حقول مرصودة مسبقاً سيتم استبدالها. هل تريد المتابعة؟`,
        type: 'warning',
        onConfirm: executePaste,
      });
    } else {
      executePaste();
    }
  }, [clipboard, academicYearId, getStudentDetailedGrades, selectedGradeStudentId, selectedGradeTerm, selectedMonth, stageGradesLocal, students, setToastMessage, triggerConfirm]);

  const handleCopyColumn = useCallback((fieldKey, subjectsList, subjectConfigs) => {
    const meta = getFieldMeta(fieldKey);
    const entries = subjectsList
      .filter((subj) => subjectConfigs[subj]?.subject_type !== 'descriptive')
      .map((subj) => {
        const sData = getStudentDetailedGrades(selectedGradeStudentId, subj, selectedGradeTerm) || {};
        const raw = sData?.[selectedMonth]?.[fieldKey];
        return {
          subjectName: subj,
          studentId: selectedGradeStudentId,
          value: raw === undefined ? null : raw,
        };
      });
    writeGradeClipboard({
      mode: 'month_column',
      academicYearId,
      isDescriptive: false,
      source: {
        classId: studentClassId,
        className: studentClassName,
        subjectName: `كل مواد ${student?.name || ''}`,
        term: selectedGradeTerm,
        monthKey: selectedMonth,
        field: fieldKey,
        fieldLabel: meta.label,
        maxVal: meta.max,
      },
      entries,
    });
    setToastMessage?.(`📋 تم نسخ عمود (${meta.label}) عبر (${entries.length}) مادة.`);
  }, [getStudentDetailedGrades, selectedGradeStudentId, selectedGradeTerm, selectedMonth, academicYearId, studentClassId, studentClassName, student, setToastMessage]);

  const handlePasteColumn = useCallback((targetFieldKey, subjectsList, subjectConfigs) => {
    if (!clipboard || clipboard.mode !== 'month_column') return;
    const meta = getFieldMeta(targetFieldKey);
    const compat = checkClipboardCompatibility(
      { ...clipboard, mode: 'column' },
      { academicYearId, isDescriptive: false, field: targetFieldKey, fieldLabel: meta.label, maxVal: meta.max }
    );
    if (!compat.compatible) {
      setToastMessage?.(`⚠️ ${compat.reason}`);
      return;
    }
    const bySubj = new Map((clipboard.entries || []).map((e) => [e.subjectName, e]));
    const updates = [];
    let existingCount = 0;
    subjectsList.forEach((subj) => {
      if (subjectConfigs[subj]?.subject_type === 'descriptive') return;
      const entry = bySubj.get(subj);
      if (!entry || entry.value === null || entry.value === undefined) return;
      const curData = getStudentDetailedGrades(selectedGradeStudentId, subj, selectedGradeTerm) || {};
      const curVal = curData?.[selectedMonth]?.[targetFieldKey];
      if (curVal !== null && curVal !== undefined && Number(curVal) > 0) existingCount++;
      updates.push({
        studentId: selectedGradeStudentId,
        subject: subj,
        term: selectedGradeTerm,
        monthKey: selectedMonth,
        field: targetFieldKey,
        value: Number(entry.value),
      });
    });
    if (updates.length === 0) {
      setToastMessage?.('⚠️ لا توجد مواد متوافقة للصق.');
      return;
    }
    const executePaste = () => {
      stageGradesLocal?.(updates, students);
      setToastMessage?.(`📥 تم لصق عمود (${clipboard.source.fieldLabel}) في (${meta.label}) — اضغط «حفظ الدرجات المدخلة» للاعتماد.`);
    };
    if (existingCount > 0) {
      triggerConfirm?.({
        title: 'تأكيد لصق عمود الدرجات',
        message: `سيتم لصق عمود (${clipboard.source.fieldLabel}) في عمود (${meta.label}) لعدد (${updates.length}) مادة.\nيوجد (${existingCount}) درجة مرصودة مسبقاً سيتم استبدالها. هل تريد المتابعة؟`,
        type: 'warning',
        onConfirm: executePaste,
      });
    } else {
      executePaste();
    }
  }, [clipboard, academicYearId, getStudentDetailedGrades, selectedGradeStudentId, selectedGradeTerm, selectedMonth, stageGradesLocal, students, setToastMessage, triggerConfirm]);

  return (
    <>
      <div style={{ padding: 'var(--space-md)', background: 'var(--gradient-brand)', color: '#ffffff', borderRadius: 'var(--radius-card)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
        <div>
          <strong>{lang === 'ar' ? student?.name : student?.nameEn}</strong>
          <span style={{ marginInlineStart: '12px', opacity: 0.8, fontSize: '13px' }}>
            ({lang === 'ar' ? student?.grade : student?.gradeEn} - {student?.section})
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <span>
            <strong>{lang === 'ar' ? 'الفترة التقييمية: ' : 'Evaluation Period: '} </strong>
            <span>{selectedMonth === 'm1' ? t.m1Label : selectedMonth === 'm2' ? t.m2Label : t.m3Label}</span>
          </span>
          {(selectedMonth === 'm2' || selectedMonth === 'm3') && canAction('detailedGrades', 'update') && currentUser?.role !== 'teacher' && (
            <button
              type="button"
              onClick={() => setShowCopyPrevMonthModal(true)}
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                border: '1px solid rgba(255,255,255,0.45)',
                background: 'rgba(255,255,255,0.16)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              📥 نسخ درجات الشهر السابق
            </button>
          )}
        </div>
      </div>

      <CopyPrevMonthModal
        isOpen={showCopyPrevMonthModal}
        onClose={() => setShowCopyPrevMonthModal(false)}
        classId={studentClassId}
        className={studentClassName}
        subjectId={null}
        subjectName=""
        term={selectedGradeTerm}
        toMonth={selectedMonth}
        onSuccess={async (res) => {
          setToastMessage?.(res?.message || 'تم نسخ درجات الشهر السابق بنجاح.');
          if (studentClassId) await fetchClassGrades?.(studentClassId, true);
        }}
      />

      {clipboard && (
        <div className="no-print" style={{ padding: '7px 12px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #93c5fd', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: '#1e3a8a' }}>
          <span>
            {clipboard.mode === 'row'
              ? `📋 حافظة الدرجات: صف (${clipboard.source.subjectName} — ${clipboard.source.studentName}). اضغط 📥 بجانب أي مادة للصق.`
              : `📋 حافظة الدرجات: عمود (${clipboard.source.fieldLabel}) من (${clipboard.source.subjectName}).`}
          </span>
          <button type="button" onClick={() => writeGradeClipboard(null)} style={{ border: '1px solid #93c5fd', background: '#ffffff', borderRadius: '6px', cursor: 'pointer', padding: '3px 8px', fontSize: '11.5px', fontWeight: 700, color: '#1e3a8a' }}>
            ✕ مسح الحافظة
          </button>
        </div>
      )}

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

        const handleMonthFillDown = (startSubjIdx, field, val) => {
          const updates = [];
          for (let i = startSubjIdx + 1; i < subjectsList.length; i++) {
            const targetSubj = subjectsList[i];
            if (subjectConfigs[targetSubj]?.subject_type === 'descriptive') continue;
            updates.push({
              studentId: selectedGradeStudentId,
              subject: targetSubj,
              term: selectedGradeTerm,
              monthKey: selectedMonth,
              field,
              value: val,
            });
          }
          if (updates.length > 0) {
            stageGradesLocal?.(updates, students);
          }
          setToastMessage?.(`⬇️ تم تعبئة (${val}) في ${updates.length} مادة بالأسفل — اضغط «حفظ الدرجات المدخلة» للحفظ.`);
        };

        const handleMonthFillLeft = (targetSubj, startField, val) => {
          const { compatible, skipped } = getCompatibleLeftFields(startField, val);
          const updates = compatible.map((c) => ({
            studentId: selectedGradeStudentId,
            subject: targetSubj,
            term: selectedGradeTerm,
            monthKey: selectedMonth,
            field: c.field,
            value: val,
          }));
          if (updates.length > 0) {
            stageGradesLocal?.(updates, students);
          }
          setToastMessage?.(`${formatFillLeftMessage(val, updates.length, skipped)} — اضغط «حفظ الدرجات المدخلة» للحفظ.`);
        };

        return (
      <div className="control-grade-table-container">
        <table className="control-grade-table">
          <thead>
            <tr>
              <th className="sticky-col-name" style={{ textAlign: 'right' }}>{lang === 'ar' ? 'المادة الدراسية' : 'Academic Subject'}</th>
              <th>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <span>{t.hwLabel}</span>
                  {canAction('detailedGrades', 'update') && <button type="button" title="نسخ عمود الواجبات" onClick={() => handleCopyColumn('homework', subjectsList, subjectConfigs)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '11px' }}>📋</button>}
                  {canAction('detailedGrades', 'update') && clipboard?.mode === 'month_column' && <button type="button" title="لصق في عمود الواجبات" onClick={() => handlePasteColumn('homework', subjectsList, subjectConfigs)} style={{ border: 'none', background: '#dbeafe', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}>📥</button>}
                </div>
              </th>
              <th>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <span>{t.attLabel}</span>
                  {canAction('detailedGrades', 'update') && <button type="button" title="نسخ عمود المواظبة" onClick={() => handleCopyColumn('attendance', subjectsList, subjectConfigs)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '11px' }}>📋</button>}
                  {canAction('detailedGrades', 'update') && clipboard?.mode === 'month_column' && <button type="button" title="لصق في عمود المواظبة" onClick={() => handlePasteColumn('attendance', subjectsList, subjectConfigs)} style={{ border: 'none', background: '#dbeafe', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}>📥</button>}
                </div>
              </th>
              <th>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <span>{t.behLabel}</span>
                  {canAction('detailedGrades', 'update') && <button type="button" title="نسخ عمود السلوك" onClick={() => handleCopyColumn('behavior', subjectsList, subjectConfigs)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '11px' }}>📋</button>}
                  {canAction('detailedGrades', 'update') && clipboard?.mode === 'month_column' && <button type="button" title="لصق في عمود السلوك" onClick={() => handlePasteColumn('behavior', subjectsList, subjectConfigs)} style={{ border: 'none', background: '#dbeafe', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}>📥</button>}
                </div>
              </th>
              <th>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <span>{t.oralLabel}</span>
                  {canAction('detailedGrades', 'update') && <button type="button" title="نسخ عمود الشفهي" onClick={() => handleCopyColumn('oral', subjectsList, subjectConfigs)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '11px' }}>📋</button>}
                  {canAction('detailedGrades', 'update') && clipboard?.mode === 'month_column' && <button type="button" title="لصق في عمود الشفهي" onClick={() => handlePasteColumn('oral', subjectsList, subjectConfigs)} style={{ border: 'none', background: '#dbeafe', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}>📥</button>}
                </div>
              </th>
              <th>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  <span>{t.wrtLabel}</span>
                  {canAction('detailedGrades', 'update') && <button type="button" title="نسخ عمود التحريري" onClick={() => handleCopyColumn('written', subjectsList, subjectConfigs)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '11px' }}>📋</button>}
                  {canAction('detailedGrades', 'update') && clipboard?.mode === 'month_column' && <button type="button" title="لصق في عمود التحريري" onClick={() => handlePasteColumn('written', subjectsList, subjectConfigs)} style={{ border: 'none', background: '#dbeafe', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}>📥</button>}
                </div>
              </th>
              <th>{t.monthTotalLabel} (100)</th>
            </tr>
          </thead>
          <tbody>
            {subjectsList.map((subj, subjIdx) => {
                const subjectObj = (subjects || []).find(s => (s.name || s.name_ar) === subj);
                const subjectLabel = lang === 'ar' ? subj : (subjectObj?.nameEn || subj);
                const sData = getStudentDetailedGrades(selectedGradeStudentId, subj, selectedGradeTerm);
                const isDesc = subjectConfigs[subj]?.subject_type === 'descriptive';

                if (isDesc) {
                  const curDesc = sData?.descriptiveGrade || '';
                  return (
                    <tr
                      key={subj}
                      className={activeRowKey === subj ? 'active-student-row' : ''}
                      onClick={() => setActiveRowKey(subj)}
                      onFocusCapture={() => setActiveRowKey(subj)}
                      style={{ backgroundColor: activeRowKey === subj ? undefined : '#f8fafc', cursor: 'pointer' }}
                    >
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
                  <tr
                    key={subj}
                    className={activeRowKey === subj ? 'active-student-row' : ''}
                    onClick={() => setActiveRowKey(subj)}
                    onFocusCapture={() => setActiveRowKey(subj)}
                  >
                    <td className="sticky-col-name" style={{ fontWeight: 'bold', textAlign: 'right', cursor: 'pointer' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                        <span>{subjectLabel}</span>
                        {canAction('detailedGrades', 'update') && (
                          <span className="no-print" style={{ display: 'inline-flex', gap: '2px' }}>
                            <button type="button" title="نسخ صف المادة" onClick={() => handleCopySubjectRow(subj, false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontSize: '11px', padding: '0 2px' }}>📋</button>
                            {clipboard?.mode === 'row' && (
                              <button type="button" title="لصق درجات الصف هنا" onClick={() => handlePasteSubjectRow(subj, false)} style={{ border: 'none', background: '#dbeafe', borderRadius: '4px', cursor: 'pointer', fontSize: '11px', padding: '0 3px' }}>📥</button>
                            )}
                          </span>
                        )}
                      </div>
                    </td>
                  <td>
                    <GradeInput 
                      min="0" max="15" 
                      value={mData.homework ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'homework', val)}
                      onFillDown={(val) => handleMonthFillDown(subjIdx, 'homework', val)}
                      onFillLeft={(val) => handleMonthFillLeft(subj, 'homework', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td>
                    <GradeInput 
                      min="0" max="15" 
                      value={mData.attendance ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'attendance', val)}
                      onFillDown={(val) => handleMonthFillDown(subjIdx, 'attendance', val)}
                      onFillLeft={(val) => handleMonthFillLeft(subj, 'attendance', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td>
                    <GradeInput 
                      min="0" max="10" 
                      value={mData.behavior ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'behavior', val)}
                      onFillDown={(val) => handleMonthFillDown(subjIdx, 'behavior', val)}
                      onFillLeft={(val) => handleMonthFillLeft(subj, 'behavior', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td>
                    <GradeInput 
                      min="0" max="10" 
                      value={mData.oral ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'oral', val)}
                      onFillDown={(val) => handleMonthFillDown(subjIdx, 'oral', val)}
                      onFillLeft={(val) => handleMonthFillLeft(subj, 'oral', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td>
                    <GradeInput 
                      min="0" max="50" 
                      value={mData.written ?? 0}
                      onChange={(val) => handleDetailedGradeChange(selectedGradeStudentId, subj, selectedGradeTerm, selectedMonth, 'written', val)}
                      onFillDown={(val) => handleMonthFillDown(subjIdx, 'written', val)}
                      disabled={!canAction('detailedGrades', 'update')}
                    />
                  </td>
                  <td style={{ fontWeight: 'bold', fontFamily: 'var(--font-mono)' }}>{total}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
        );
      })()}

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
  );
})

export default MonthView;
