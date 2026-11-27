import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Printer, UserCheck, MoreVertical } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useStudents } from '../../contexts/Students/useStudents';
import { useSubjects } from '../../contexts/Subjects/useSubjects';
import { useClasses } from '../../contexts/Classes/useClasses';
import { useAuth } from '../../contexts/Auth/useAuth';
import { calculateMonthTotal, calculateMonthCoursework, compareArabicNames, toWesternDigits } from '../../utils/gradesHelper';
import GradeInput from './GradeInput';
import { printTeacherSheets, normalizeOptions } from '../../utils/teacherSheetPrint';
import TeacherSheetOptionsModal from './TeacherSheetOptionsModal';
import { api } from '../../services/api';

const MonthlySheetsView = memo(function MonthlySheetsView({
  selectedClass,
  selectedMonth,
  selectedSubject,
  calendarMonthName: propMonthName,
  onChangeCalendarMonthName,
  onPrintSheet,
}) {
  const {
    lang,
    t,
    selectedGradeTerm,
    getStudentDetailedGrades,
    handleDetailedGradeChange: handleDetailedGradeChangeContext,
    canAction,
    fetchClassGrades,
    triggerConfirm,
    setToastMessage,
  } = useApp();

  const { students } = useStudents();
  const { subjects } = useSubjects();
  const { classes } = useClasses();
  const { currentUser } = useAuth();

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

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return students
      .filter((s) => {
        if (targetClassId && s.class_id && Number(s.class_id) === Number(targetClassId)) return true;
        return `${s.grade} - ${s.section}` === selectedClass || `${s.grade_ar} - ${s.section_ar}` === selectedClass;
      })
      .sort((a, b) => compareArabicNames(a.name || a.name_ar || '', b.name || b.name_ar || ''));
  }, [students, selectedClass, targetClassId]);

  const subjectName = useMemo(() => {
    if (selectedSubject && selectedSubject !== 'all') return selectedSubject;
    const first = subjects?.[0];
    return first ? (first.name || first.name_ar) : 'القرآن الكريم';
  }, [selectedSubject, subjects]);

  const isDescriptive = useMemo(() => {
    const cfg = targetClassObj?.subjectConfigs?.[subjectName];
    if (cfg?.subject_type) {
      if (cfg.is_custom_type) return cfg.subject_type === 'descriptive';
      if (cfg.subject_type === 'descriptive') return true;
    }
    const subObj = (subjects || []).find((x) => (x.name || x.name_ar) === subjectName);
    return (subObj?.default_type || subObj?.defaultType) === 'descriptive';
  }, [targetClassObj, subjectName, subjects]);
  const DESCRIPTIVE_OPTIONS = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];

  const assignedTeacher = (targetClassObj?.subjectTeachers || targetClassObj?.subject_teachers)?.[subjectName] || '';
  const [teacherOverride, setTeacherOverride] = useState('');
  const [localMonthName, setLocalMonthName] = useState('نوفمبر');
  const calendarMonthName = propMonthName || localMonthName;
  const setCalendarMonthName = onChangeCalendarMonthName || setLocalMonthName;
  const displayTeacher = teacherOverride || assignedTeacher || (lang === 'ar' ? 'غير محدد' : 'Unassigned');

  const monthLabel = selectedMonth === 'm1'
    ? 'المحصلة الأولى'
    : selectedMonth === 'm2'
      ? 'المحصلة الثانية'
      : 'المحصلة الثالثة';

  const sheetTitle = `كشف ${monthLabel} .. شهر ${calendarMonthName}`;

  const termLabel = selectedGradeTerm === 'term1'
    ? (lang === 'ar' ? 'الترم الأول' : 'Term 1')
    : (lang === 'ar' ? 'الترم الثاني' : 'Term 2');

  const [busy, setBusy] = useState(false);
  const [otherSubject, setOtherSubject] = useState('');
  const [gradeToClear, setGradeToClear] = useState('');
  const canEdit = canAction('detailedGrades', 'update');
  const canManageSheet = canEdit && currentUser?.role !== 'teacher';
  const isAdmin = currentUser?.role === 'admin';
  const gradeLevelNames = useMemo(
    () => Array.from(new Set((classes || []).map((c) => c.grade_ar).filter(Boolean))),
    [classes]
  );
  const subjectId = useMemo(() => {
    const s = (subjects || []).find((x) => (x.name || x.name_ar) === subjectName);
    return s ? Number(s.numericId || String(s.id).replace(/\D/g, '')) : null;
  }, [subjects, subjectName]);
  const otherSubjects = (subjects || []).filter((x) => (x.name || x.name_ar) !== subjectName);

  const runSheetOp = async (url, body, confirmMsg) => {
    if (!targetClassId || !subjectId) {
      setToastMessage?.('تعذر تحديد الصف أو المادة.');
      return;
    }
    triggerConfirm({
      title: 'تأكيد العملية',
      message: confirmMsg,
      type: 'danger',
      onConfirm: async () => {
        setBusy(true);
        try {
          const res = await api.post(url, { class_id: Number(targetClassId), term: selectedGradeTerm, month: selectedMonth, ...body });
          setToastMessage?.(res?.message || res?.data?.message || 'تمت العملية بنجاح.');
          await fetchClassGrades?.(targetClassId);
        } catch (e) {
          setToastMessage?.(e?.message || e?.response?.data?.message || 'فشلت العملية.');
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleClearSheet = () => runSheetOp(
    '/api/grades/clear-sheet',
    { subject_id: subjectId },
    `سيتم مسح جميع درجات مادة (${subjectName}) للصف (${selectedClass}) في ${monthLabel} - ${termLabel}.\nلا يمكن التراجع عن ذلك. هل أنت متأكد؟`
  );

  const handleCopySheet = (move) => {
    const target = otherSubjects.find((x) => (x.name || x.name_ar) === otherSubject);
    if (!target) {
      setToastMessage?.('اختر المادة المراد النقل/النسخ إليها أولاً.');
      return;
    }
    const targetId = Number(target.numericId || String(target.id).replace(/\D/g, ''));
    runSheetOp(
      '/api/grades/copy-sheet',
      { from_subject_id: subjectId, to_subject_id: targetId, move },
      `سيتم ${move ? 'نقل' : 'نسخ'} درجات (${subjectName}) إلى (${otherSubject}) لنفس الصف والشهر والترم.\nأي درجات موجودة في (${otherSubject}) لهؤلاء الطلاب ستُستبدل. هل أنت متأكد؟`
    );
  };

  const handleClearGradeLevel = async () => {
    const targetGrade = gradeToClear || targetClassObj?.grade_ar || '';
    if (!targetGrade) {
      setToastMessage?.('اختر الصف الدراسي أولاً.');
      return;
    }
    triggerConfirm({
      title: 'تحذير إداري: مسح درجات الصف',
      message: `تحذير إداري: سيتم مسح جميع الدرجات (لكل المواد والأشهر والترمين في العام الدراسي الحالي) لجميع شعب وطلاب (${targetGrade}).\nلا يمكن التراجع عن هذا الإجراء! هل أنت متأكد؟`,
      type: 'danger',
      onConfirm: async () => {
        setBusy(true);
        try {
          const res = await api.post('/api/grades/clear-grade-level', {
            grade_ar: targetGrade,
            include_control: true,
          });
          setToastMessage?.(res?.message || 'تم مسح درجات الصف بنجاح.');
          if (targetClassId) await fetchClassGrades?.(targetClassId);
        } catch (e) {
          setToastMessage?.(e?.message || e?.response?.data?.message || 'فشلت عملية مسح درجات الصف.');
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleCopyPrevMonth = () => {
    if (!targetClassId || !subjectId) {
      setToastMessage?.('تعذر تحديد الصف أو المادة.');
      return;
    }
    const prevMonthKey = selectedMonth === 'm3' ? 'm2' : 'm1';
    const prevMonthLabel = prevMonthKey === 'm2' ? 'الشهر الثاني' : 'الشهر الأول';

    triggerConfirm({
      title: 'نسخ درجات الشهر السابق',
      message: `هل تريد نسخ درجات (${prevMonthLabel}) لمادة (${subjectName}) إلى (${monthLabel}) لنفس الصف؟\nالدرجات المرصودة مسبقاً في (${monthLabel}) لن يتم الكتابة فوقها.`,
      type: 'info',
      onConfirm: async () => {
        setBusy(true);
        try {
          const res = await api.post('/api/grades/copy-month', {
            class_id: Number(targetClassId),
            term: selectedGradeTerm,
            from_month: prevMonthKey,
            to_month: selectedMonth,
            subject_id: subjectId,
            overwrite: false,
          });
          setToastMessage?.(res?.message || 'تم نسخ درجات الشهر السابق بنجاح.');
          await fetchClassGrades?.(targetClassId);
        } catch (e) {
          setToastMessage?.(e?.message || e?.response?.data?.message || 'فشلت عملية نسخ درجات الشهر السابق.');
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const [printScope, setPrintScope] = useState('subject');
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [sheetMenuOpen, setSheetMenuOpen] = useState(false);
  const [sheetMenuPos, setSheetMenuPos] = useState({ top: 0, left: 8 });
  const [showManageBar, setShowManageBar] = useState(false);
  const sheetMenuRef = useRef(null);
  const sheetDropdownRef = useRef(null);

  const toggleSheetMenu = () => {
    if (!sheetMenuOpen && sheetMenuRef.current) {
      const r = sheetMenuRef.current.getBoundingClientRect();
      const menuW = 250;
      const clampedLeft = Math.max(8, Math.min(r.left, window.innerWidth - menuW - 8));
      const clampedTop = Math.min(r.bottom + 6, window.innerHeight - 260);
      setSheetMenuPos({ top: Math.max(8, clampedTop), left: clampedLeft });
    }
    setSheetMenuOpen((o) => !o);
  };

  useEffect(() => {
    if (!sheetMenuOpen) return;
    const onOutside = (e) => {
      if (
        sheetMenuRef.current && !sheetMenuRef.current.contains(e.target) &&
        (!sheetDropdownRef.current || !sheetDropdownRef.current.contains(e.target))
      ) {
        setSheetMenuOpen(false);
      }
    };
    const onScrollOrResize = () => setSheetMenuOpen(false);
    document.addEventListener('mousedown', onOutside);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [sheetMenuOpen]);
  const [sheetOptions, setSheetOptions] = useState(() => {
    try { return normalizeOptions(JSON.parse(localStorage.getItem('teacherSheetOptions') || 'null')); } catch { return normalizeOptions(null); }
  });
  const [selection, setSelection] = useState({ classIds: [], subjects: [], ready: false });
  useEffect(() => {
    try { localStorage.setItem('teacherSheetOptions', JSON.stringify(sheetOptions)); } catch { /* التخزين غير متاح */ }
  }, [sheetOptions]);
  const allSubjectNames = useMemo(() => (subjects || []).map((x) => x.name || x.name_ar).filter(Boolean), [subjects]);
  useEffect(() => {
    if (selection.ready || !classes?.length || !allSubjectNames.length) return;
    setSelection({ classIds: classes.map((c) => c.id), subjects: allSubjectNames, ready: true });
  }, [classes, allSubjectNames, selection.ready]);

  const orderStudents = (list) => {
    const arr = [...list];
    if (sheetOptions.studentOrder === 'code') {
      arr.sort((a, b) => String(a.qrCode || a.student_code || '').localeCompare(String(b.qrCode || b.student_code || ''), undefined, { numeric: true }));
    } else {
      arr.sort((a, b) => compareArabicNames(a.name || a.name_ar || '', b.name || b.name_ar || ''));
    }
    return arr.map((st) => ({ name: st.name || st.name_ar, code: st.qrCode || st.student_code || '' }));
  };
  const studentsOfClass = (cls) => {
    const cid = Number(cls.numericId || String(cls.id).replace(/\D/g, ''));
    return orderStudents(students.filter((st) => (st.class_id && Number(st.class_id) === cid)
      || `${st.grade_ar} - ${st.section_ar}` === cls.name || `${st.grade} - ${st.section}` === cls.name));
  };
  const subjectsOfClass = (cls) => {
    const teachers = cls.subjectTeachers || cls.subject_teachers || {};
    const names = (cls.subjects && cls.subjects.length) ? cls.subjects : Object.keys(teachers);
    return names.length ? names : allSubjectNames;
  };

  const handlePrintSheets = () => {
    const sheets = [];
    const addClass = (cls, onlySubjects = null) => {
      const list = studentsOfClass(cls);
      const teachers = cls.subjectTeachers || cls.subject_teachers || {};
      subjectsOfClass(cls).filter((sub) => !onlySubjects || onlySubjects.includes(sub)).forEach((sub) => sheets.push({
        students: list, subjectName: sub, teacherName: teachers[sub] || '', className: cls.name || `${cls.grade_ar} - ${cls.section_ar}`,
      }));
    };
    if (printScope === 'subject') {
      if (!targetClassObj) return;
      sheets.push({ students: studentsOfClass(targetClassObj), subjectName, teacherName: teacherOverride || assignedTeacher, className: selectedClass });
    } else if (printScope === 'class') {
      if (!targetClassObj) return;
      addClass(targetClassObj);
    } else if (printScope === 'grade') {
      if (!targetClassObj) return;
      (classes || []).filter((c) => c.grade_ar === targetClassObj.grade_ar).forEach((c) => addClass(c));
    } else if (printScope === 'custom') {
      (classes || []).filter((c) => selection.classIds.includes(c.id)).forEach((c) => addClass(c, selection.subjects));
    } else {
      (classes || []).forEach((c) => addClass(c));
    }
    if (!sheets.length) { window.alert('لا توجد استمارات مطابقة لاختيارك. تأكد من تحديد شعبة ومادة واحدة على الأقل.'); return; }
    const per = normalizeOptions(sheetOptions).rowsPerPage;
    const pages = sheets.reduce((n, sh) => n + Math.max(1, Math.ceil(sh.students.length / per)), 0);
    const proceedPrint = () => {
      const y = new Date().getFullYear();
      printTeacherSheets({ sheets, monthLabel, calendarMonthName, termLabel, yearLabel: `${y} / ${y + 1} م`, options: sheetOptions });
    };

    if (sheets.length > 1) {
      triggerConfirm({
        title: 'تأكيد طباعة الكشوفات',
        message: `سيتم تجهيز ${sheets.length} استمارة (حوالي ${pages} صفحة). هل تريد المتابعة؟`,
        type: 'info',
        onConfirm: proceedPrint,
      });
      return;
    }
    proceedPrint();
  };

  const handleChange = (studentId, field, val) => {
    handleDetailedGradeChangeContext(
      studentId,
      subjectName,
      selectedGradeTerm,
      selectedMonth,
      field,
      val,
      students,
      subjects
    );
  };

  const handleFillDown = (startIndex, field, val) => {
    for (let i = startIndex + 1; i < classStudents.length; i++) {
      handleChange(classStudents[i].id, field, val);
    }
    setToastMessage?.(`⬇️ تم سحب الدرجة (${val}) لجميع الطلاب بالأسفل (${classStudents.length - 1 - startIndex} طالب).`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* شريط مدمج لبيانات المحصلة الشهرية + زر الطباعة الأساسي + قائمة الثلاث نقاط (⋮) */}
      <div
        className="glass-panel no-print"
        style={{
          padding: '8px 12px',
          borderRadius: '10px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          fontSize: '12.5px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <strong style={{ color: '#0f172a', fontSize: '13px' }}>{sheetTitle}</strong>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <span style={{ fontSize: '11.5px', color: '#64748b' }}>{lang === 'ar' ? 'الشهر:' : 'Month:'}</span>
            <select
              value={calendarMonthName}
              onChange={(e) => setCalendarMonthName(e.target.value)}
              style={{
                padding: '3px 6px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '12px',
                fontWeight: 700,
                background: '#ffffff',
              }}
            >
              {['يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر', 'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو'].map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
          <span style={{ color: '#475569' }}><strong>{termLabel}</strong> · {selectedClass} · <strong>{subjectName}</strong></span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            <UserCheck size={14} style={{ color: '#059669' }} />
            <input
              type="text"
              value={teacherOverride || assignedTeacher}
              placeholder={displayTeacher}
              onChange={(e) => setTeacherOverride(e.target.value)}
              style={{
                padding: '3px 8px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '12px',
                fontWeight: 700,
                width: '135px',
                background: '#ffffff',
              }}
            />
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {onPrintSheet && (
            <button
              type="button"
              className="btn-primary-glass"
              onClick={() => onPrintSheet({ template: 'template_2_monthly_sheet', subjectName, teacherName: displayTeacher, monthLabel, calendarMonthName, termLabel })}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', height: '30px', padding: '0 10px', fontSize: '12px', fontWeight: 700 }}
            >
              <Printer size={14} />
              <span>{lang === 'ar' ? 'طباعة كشف الشهر' : 'Print Monthly Sheet'}</span>
            </button>
          )}

          {/* قائمة الثلاث نقاط (⋮) للأوامر الثانوية للكشف — عبر createPortal فوق الجدول بالكامل */}
          <div ref={sheetMenuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={toggleSheetMenu}
              title="أوامر وخيارات الكشف"
              aria-label="أوامر وخيارات الكشف"
              style={{
                height: '30px',
                width: '30px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                background: sheetMenuOpen ? '#e2e8f0' : '#ffffff',
                color: '#334155',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <MoreVertical size={15} />
            </button>

            {sheetMenuOpen && createPortal(
              <div
                ref={sheetDropdownRef}
                dir="rtl"
                style={{
                  position: 'fixed',
                  top: `${sheetMenuPos.top}px`,
                  left: `${sheetMenuPos.left}px`,
                  width: '250px',
                  maxWidth: 'calc(100vw - 16px)',
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '8px',
                  boxShadow: '0 12px 30px rgba(15, 23, 42, 0.22)',
                  padding: '6px',
                  zIndex: 99999,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '4px',
                }}
              >
                {onPrintSheet && (
                  <>
                    <div style={{ padding: '4px 6px' }}>
                      <label style={{ display: 'block', fontSize: '11px', color: '#64748b', marginBottom: '3px', fontWeight: 700 }}>نطاق كشف الرصد للمعلم:</label>
                      <select
                        value={printScope}
                        onChange={(e) => setPrintScope(e.target.value)}
                        style={{ width: '100%', padding: '5px 6px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '12px', fontWeight: 700 }}
                      >
                        <option value="subject">هذه المادة فقط</option>
                        <option value="class">كل مواد هذا الصف</option>
                        <option value="grade">كل شعب هذا الصف الدراسي</option>
                        <option value="all">كل الشعب وكل المواد</option>
                        <option value="custom">مخصص (أختار الشعب والمواد)</option>
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => { setOptionsOpen(true); setSheetMenuOpen(false); }}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 8px', border: 'none', borderRadius: '6px', background: 'transparent', color: '#1e293b', fontSize: '12px', fontWeight: 700, cursor: 'pointer', textAlign: 'right' }}
                    >
                      <span>⚙️</span><span>تخصيص الاستمارة</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => { handlePrintSheets(); setSheetMenuOpen(false); }}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 8px', border: 'none', borderRadius: '6px', background: 'transparent', color: '#1e3a8a', fontSize: '12px', fontWeight: 700, cursor: 'pointer', textAlign: 'right' }}
                    >
                      <Printer size={14} /><span>طباعة كشف رصد للمعلم (طولي)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onPrintSheet({ template: 'template_1_blank_year', subjectName, teacherName: displayTeacher, monthLabel, calendarMonthName, termLabel });
                        setSheetMenuOpen(false);
                      }}
                      style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 8px', border: 'none', borderRadius: '6px', background: 'transparent', color: '#334155', fontSize: '12px', fontWeight: 700, cursor: 'pointer', textAlign: 'right' }}
                    >
                      <Printer size={14} /><span>{lang === 'ar' ? 'طباعة كشف فارغ طوال العام' : 'Print Blank Sheet'}</span>
                    </button>
                  </>
                )}
                {canManageSheet && (
                  <button
                    type="button"
                    onClick={() => { setShowManageBar((v) => !v); setSheetMenuOpen(false); }}
                    style={{ display: 'flex', alignItems: 'center', gap: '8px', width: '100%', padding: '7px 8px', border: 'none', borderTop: '1px solid #e2e8f0', borderRadius: '6px', background: showManageBar ? '#fef2f2' : 'transparent', color: '#b91c1c', fontSize: '12px', fontWeight: 700, cursor: 'pointer', textAlign: 'right' }}
                  >
                    <span>🛠️</span><span>{showManageBar ? 'إخفاء أدوات تصحيح ومسح الكشف' : 'أدوات تصحيح ومسح/نسخ الكشف'}</span>
                  </button>
                )}
              </div>,
              document.body
            )}
          </div>
        </div>
      </div>

      <TeacherSheetOptionsModal
        open={optionsOpen}
        onClose={() => setOptionsOpen(false)}
        options={sheetOptions}
        setOptions={setSheetOptions}
        scope={printScope}
        classes={(classes || []).map((c) => ({ id: c.id, name: c.name || `${c.grade_ar} - ${c.section_ar}` }))}
        subjectNames={allSubjectNames}
        selection={selection}
        setSelection={setSelection}
        onPrint={handlePrintSheets}
      />

      {canManageSheet && showManageBar && (
        <div className="glass-panel no-print" style={{ padding: '8px 12px', borderRadius: '10px', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', fontSize: '12.5px' }}>
          <strong style={{ fontSize: '12.5px' }}>تصحيح الكشف:</strong>
          <button type="button" className="lang-btn" disabled={busy} onClick={handleClearSheet}
            style={{ padding: '5px 10px', fontWeight: 700, color: '#b91c1c' }}>🗑️ مسح كل درجات هذا الكشف</button>
          <span style={{ opacity: 0.4 }}>|</span>
          <select value={otherSubject} onChange={(e) => setOtherSubject(e.target.value)}
            style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.4)', fontSize: '12.5px' }}>
            <option value="">— اختر المادة الأخرى —</option>
            {otherSubjects.map((x) => { const n = x.name || x.name_ar; return <option key={n} value={n}>{n}</option>; })}
          </select>
          <button type="button" className="lang-btn" disabled={busy} onClick={() => handleCopySheet(true)} style={{ padding: '5px 10px', fontWeight: 700 }}>✂️ نقل الدرجات إليها</button>
          <button type="button" className="lang-btn" disabled={busy} onClick={() => handleCopySheet(false)} style={{ padding: '5px 10px', fontWeight: 700 }}>📋 نسخ الدرجات إليها</button>
          {selectedMonth !== 'm1' && (
            <button
              type="button"
              className="lang-btn"
              disabled={busy}
              onClick={handleCopyPrevMonth}
              style={{ padding: '5px 10px', fontWeight: 700, color: '#0369a1', borderColor: 'rgba(3,105,161,0.4)', background: '#f0f9ff' }}
            >
              📥 نسخ درجات الشهر السابق لهذا الكشف
            </button>
          )}
          {isAdmin && (
            <>
              <span style={{ opacity: 0.4 }}>|</span>
              <select
                value={gradeToClear || targetClassObj?.grade_ar || ''}
                onChange={(e) => setGradeToClear(e.target.value)}
                style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid rgba(185,28,28,0.35)', fontSize: '12.5px' }}
              >
                {gradeLevelNames.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
              <button
                type="button"
                className="lang-btn"
                disabled={busy}
                onClick={handleClearGradeLevel}
                style={{ padding: '5px 10px', fontWeight: 700, color: '#991b1b', borderColor: 'rgba(185,28,28,0.4)' }}
              >
                🧹 مسح كل درجات الصف
              </button>
            </>
          )}
        </div>
      )}

      {/* جدول المحصلة الشهرية أو التقدير الوصفي للمادة التقديرية */}
      {isDescriptive ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#1e3a8a', fontWeight: 700, fontSize: '13px', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
            <span>ℹ️ مادة تقديرية — يُرصد لها تقدير وصفي فقط ولا تُعرض لها حقول درجات رقمية أو محصلة شهرية.</span>
            {canEdit && classStudents.length > 0 && (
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
          <div className="control-grade-table-container" style={{ overflowX: 'visible' }}>
            <table className="control-grade-table" style={{ width: '100%', tableLayout: 'auto' }}>
              <thead>
                <tr>
                  <th style={{ width: '44px', padding: '6px 4px' }}>#</th>
                  <th className="sticky-col-name" style={{ textAlign: 'right', minWidth: '180px', padding: '6px 8px' }}>
                    {lang === 'ar' ? 'اسم الطالب' : 'Student Name'}
                  </th>
                  <th style={{ padding: '6px 8px' }}>{lang === 'ar' ? 'التقدير الوصفي المعتمد' : 'Descriptive Assessment'}</th>
                </tr>
              </thead>
              <tbody>
                {classStudents.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: 'center', padding: '24px', opacity: 0.7 }}>
                      {lang === 'ar' ? 'لا يوجد طلاب في هذا الصف.' : 'No students in this class.'}
                    </td>
                  </tr>
                ) : (
                  classStudents.map((st, idx) => {
                    const sData = getStudentDetailedGrades(st.id, subjectName, selectedGradeTerm) || {};
                    const curDesc = sData.descriptiveGrade || '';
                    const editable = canAction('detailedGrades', 'update');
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
      <div className="control-grade-table-container" style={{ overflowX: 'visible' }}>
        <table className="control-grade-table" style={{ width: '100%', tableLayout: 'auto' }}>
          <thead>
            <tr>
              <th style={{ width: '36px', padding: '6px 4px' }}>#</th>
              <th className="sticky-col-name" style={{ textAlign: 'right', minWidth: '165px', padding: '6px 8px' }}>
                {lang === 'ar' ? 'اسم الطالب' : 'Student Name'}
              </th>
              <th style={{ padding: '6px 4px', whiteSpace: 'nowrap' }}>{toWesternDigits(t.hwLabel || 'الواجبات (15)')}</th>
              <th style={{ padding: '6px 4px', whiteSpace: 'nowrap' }}>{toWesternDigits(t.attLabel || 'المواظبة (15)')}</th>
              <th style={{ padding: '6px 4px', whiteSpace: 'nowrap' }}>{toWesternDigits(t.behLabel || 'السلوك (10)')}</th>
              <th style={{ padding: '6px 4px', whiteSpace: 'nowrap' }}>{toWesternDigits(t.oralLabel || 'الشفهي (10)')}</th>
              <th style={{ padding: '6px 4px', whiteSpace: 'nowrap' }}>{toWesternDigits(t.wrtLabel || 'التحريري (50)')}</th>
              <th style={{ padding: '6px 4px', whiteSpace: 'nowrap' }}>{lang === 'ar' ? 'المجموع (100)' : 'Total (100)'}</th>
              <th style={{ padding: '6px 4px', whiteSpace: 'nowrap' }}>{lang === 'ar' ? 'المحصلة (20)' : 'Coursework (20)'}</th>
            </tr>
          </thead>
          <tbody>
            {classStudents.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: '24px', opacity: 0.7 }}>
                  {lang === 'ar' ? 'لا يوجد طلاب في هذا الصف.' : 'No students in this class.'}
                </td>
              </tr>
            ) : (
              classStudents.map((st, idx) => {
                const sData = getStudentDetailedGrades(st.id, subjectName, selectedGradeTerm);
                const mData = sData?.[selectedMonth] || {};
                const total100 = calculateMonthTotal(mData);
                const outOf20 = calculateMonthCoursework(mData);
                const editable = canAction('detailedGrades', 'update');

                return (
                  <tr key={st.id}>
                    <td style={{ textAlign: 'center', fontWeight: 600 }}>{idx + 1}</td>
                    <td className="sticky-col-name" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {lang === 'ar' ? (st.name || st.name_ar) : (st.nameEn || st.name)}
                    </td>
                    <td>
                      <GradeInput min="0" max="15" value={mData.homework ?? 0} disabled={!editable} onChange={(val) => handleChange(st.id, 'homework', val)} onFillDown={(val) => handleFillDown(idx, 'homework', val)} />
                    </td>
                    <td>
                      <GradeInput min="0" max="15" value={mData.attendance ?? 0} disabled={!editable} onChange={(val) => handleChange(st.id, 'attendance', val)} onFillDown={(val) => handleFillDown(idx, 'attendance', val)} />
                    </td>
                    <td>
                      <GradeInput min="0" max="10" value={mData.behavior ?? 0} disabled={!editable} onChange={(val) => handleChange(st.id, 'behavior', val)} onFillDown={(val) => handleFillDown(idx, 'behavior', val)} />
                    </td>
                    <td>
                      <GradeInput min="0" max="10" value={mData.oral ?? 0} disabled={!editable} onChange={(val) => handleChange(st.id, 'oral', val)} onFillDown={(val) => handleFillDown(idx, 'oral', val)} />
                    </td>
                    <td>
                      <GradeInput min="0" max="50" value={mData.written ?? 0} disabled={!editable} onChange={(val) => handleChange(st.id, 'written', val)} onFillDown={(val) => handleFillDown(idx, 'written', val)} />
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 800, color: total100 >= 50 ? '#047857' : '#dc2626' }}>
                      {total100}
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 800, backgroundColor: 'rgba(37, 99, 235, 0.06)' }}>
                      {outOf20}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      )}

      {/* خانة توقيع المعلم واعتماد الإدارة */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '12px',
          padding: '12px 16px',
          borderRadius: '12px',
          border: '1px dashed rgba(148,163,184,0.5)',
          fontSize: '13px',
        }}
      >
        <div>
          <strong>{lang === 'ar' ? 'معلم المادة:' : 'Subject Teacher:'}</strong> {displayTeacher}
        </div>
        <div>
          <strong>{lang === 'ar' ? 'توقيع المعلم:' : 'Teacher Signature:'}</strong> ______________________
        </div>
        <div>
          <strong>{lang === 'ar' ? 'اعتماد الوكيل / الإدارة:' : 'Supervisor Approval:'}</strong> ______________________
        </div>
      </div>
    </div>
  );
});

export default MonthlySheetsView;
