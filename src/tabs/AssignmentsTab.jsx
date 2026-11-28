import { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useClasses } from '../contexts/Classes/useClasses';
import { useAllowedClasses } from '../hooks/useAllowedClasses';
import { useSubjects } from '../contexts/Subjects/useSubjects';
import { useTeachers } from '../contexts/Teachers/useTeachers';
import { useStudents } from '../contexts/Students/useStudents';
import { useNotifications } from '../contexts/Notifications/useNotifications';
import { usePagination } from '../hooks/usePagination';
import PaginationBar from '../components/PaginationBar';
import { api } from '../services/api';
import { useReverbChannel } from '../hooks/useReverbChannel';
import { X, Filter, Calendar, User, BookOpen, Trash2, Search } from 'lucide-react';

// تاريخ ووقت إرسال الواجب بالتوقيت المحلي: "2026-11-12 08:45 ص"
function formatSentAt(iso, lang) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  const h = d.getHours();
  const period = h >= 12 ? (lang === 'ar' ? 'م' : 'PM') : (lang === 'ar' ? 'ص' : 'AM');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(h % 12 || 12)}:${p(d.getMinutes())} ${period}`;
}

export default function AssignmentsTab() {
  const {
    lang,
    t,
    assignments,
    assignmentsPagination,
    setAssignments,
    setToastMessage,
    renderAvatar,
    handleDeleteAssignment,
    handleDeleteAllAssignments,
    triggerConfirm,
    canAction,
    fetchAssignments,
    loading
  } = useApp();

  const { allowedClasses, allowedGrades: availableGrades, allowedSections: availableSections } = useAllowedClasses('assignments');
  const { classes, fetchClasses } = useClasses();
  const { subjects, fetchSubjects } = useSubjects();
  const { teachers, setTeachers, fetchTeachers } = useTeachers();
  const { students, fetchStudents } = useStudents();
  const { setSmsLogs } = useNotifications();

  const getLocalTodayStr = () => {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const getLocalYesterdayStr = () => {
    const yest = new Date();
    yest.setDate(yest.getDate() - 1);
    const yyyy = yest.getFullYear();
    const mm = String(yest.getMonth() + 1).padStart(2, '0');
    const dd = String(yest.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  const {
    page,
    perPage,
    search,
    filters,
    setPage,
    setPerPage,
    setFilters,
    setSearch,
    buildQueryString,
    goToPrevIfEmpty,
  } = usePagination({
    moduleKey: 'assignments',
    // التاريخ الافتراضي فارغ حتى يبقى زر «الكل» فعّالاً (عند فراغ الرابط كان يرجع لتاريخ اليوم)؛
    // فتح الصفحة على تاريخ اليوم يتم مرة واحدة في التأثير أدناه
    defaultFilters: { teacher_id: '', subject_id: '', class_id: '', date: '' }
  });

  // Auto-activate today's date upon opening Assignments Platform
  useEffect(() => {
    const todayStr = getLocalTodayStr();
    setFilters((prev) => ({
      ...prev,
      date: todayStr,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const qs = buildQueryString();

  // ── Fetch assignments whenever pagination/filter/search changes ───────────
  useEffect(() => {
    fetchAssignments(qs);
  }, [fetchAssignments, qs]);

  // تحديث فوري عند إضافة المعلم واجباً أو تعديله أو حذفه (WebSocket / Reverb)
  useReverbChannel('public-assignments', 'assignments_changed', () => fetchAssignments(qs));

  // ── Helper data: use stale-while-revalidate from each provider ────────────
  // fetchClasses/fetchSubjects/fetchTeachers/fetchStudents already guard
  // against duplicate requests via isStale + lastQueryRef inside their
  // providers — so these are no-ops if data is already loaded.
  useEffect(() => { fetchClasses();   }, [fetchClasses]);
  useEffect(() => { fetchSubjects();  }, [fetchSubjects]);
  useEffect(() => { fetchTeachers();  }, [fetchTeachers]);
  useEffect(() => { fetchStudents();  }, [fetchStudents]);

  const [selectedAssignmentId, setSelectedAssignmentId] = useState(null);
  const [showSubmissionsModal, setShowSubmissionsModal] = useState(false);

  // ── Filter dropdowns — drive usePagination directly (no local mirror) ────
  // Derive display values from usePagination filters (single source of truth)
  const filterClassId   = filters.class_id || 'all';
  const filterTeacherId = filters.teacher_id || 'all';
  const filterSubject   = (() => {
    if (!filters.subject_id) return 'all';
    const found = subjects.find(s => String(s.id).replace('sub-', '') === String(filters.subject_id));
    return found ? found.name : 'all';
  })();
  const filterDate = filters.date || '';

  const handleFilterClass = (val) => {
    setFilters({ ...filters, class_id: val === 'all' ? '' : val });
  };
  const handleFilterTeacher = (val) => {
    setFilters({ ...filters, teacher_id: val === 'all' ? '' : val });
  };
  const handleFilterSubject = (val) => {
    if (val === 'all') {
      setFilters({ ...filters, subject_id: '' });
    } else {
      const matched = subjects.find(s => s.name === val || s.nameEn === val);
      const subjectId = matched ? String(matched.id).replace('sub-', '') : '';
      setFilters({ ...filters, subject_id: subjectId });
    }
  };
  const handleFilterDate = (val) => {
    setFilters({ ...filters, date: val });
  };

  const shiftDate = (days) => {
    const base = filterDate ? new Date(`${filterDate}T00:00:00`) : new Date();
    base.setDate(base.getDate() + days);
    const yyyy = base.getFullYear();
    const mm = String(base.getMonth() + 1).padStart(2, '0');
    const dd = String(base.getDate()).padStart(2, '0');
    handleFilterDate(`${yyyy}-${mm}-${dd}`);
  };

  const setQuickDate = (type) => {
    if (type === 'today') {
      handleFilterDate(getLocalTodayStr());
    } else if (type === 'yesterday') {
      handleFilterDate(getLocalYesterdayStr());
    } else if (type === 'all') {
      handleFilterDate('');
    }
  };

  // Modal visibility
  const [showAssignmentModal, setShowAssignmentModal] = useState(false);

  // Form Fields
  const [modalAssignmentGrade, setModalAssignmentGrade] = useState('الصف الأول');
  const [modalAssignmentSection, setModalAssignmentSection] = useState('أ');
  const [modalAssignmentSubject, setModalAssignmentSubject] = useState('');
  const [modalAssignmentTitle, setModalAssignmentTitle] = useState('');
  const [modalAssignmentContent, setModalAssignmentContent] = useState('');
  const [modalAssignmentDueDate, setModalAssignmentDueDate] = useState('');
  const [modalAssignmentFiles, setModalAssignmentFiles] = useState([]);

  // Default subject once loaded
  useEffect(() => {
    if (subjects && subjects.length > 0 && !modalAssignmentSubject) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setModalAssignmentSubject(subjects[0].name);
    }
  }, [subjects, modalAssignmentSubject]);

  // Standardize any date format to YYYY-MM-DD
  const standardizeDate = (dateStr) => {
    if (!dateStr) return '';
    if (dateStr.includes('T')) {
      dateStr = dateStr.split('T')[0];
    }
    const dmyRegex = /^(\d{2})[-/](\d{2})[-/](\d{4})$/;
    const match = dateStr.trim().match(dmyRegex);
    if (match) {
      return `${match[3]}-${match[2]}-${match[1]}`;
    }
    const ymdRegex = /^(\d{4})[-/](\d{2})[-/](\d{2})/;
    const matchYmd = dateStr.trim().match(ymdRegex);
    if (matchYmd) {
      return `${matchYmd[1]}-${matchYmd[2]}-${matchYmd[3]}`;
    }
    return dateStr.trim();
  };

  // ── Assignments list (API-filtered, no client-side re-filter needed) ──────
  const filteredAssignments = assignments;

  // Auto-select first assignment when list loads or changes significantly
  useEffect(() => {
    if (filteredAssignments.length > 0 && !selectedAssignmentId) {
      setSelectedAssignmentId(filteredAssignments[0].id);
    } else if (filteredAssignments.length === 0) {
      setSelectedAssignmentId(null);
    }
  // Only run when list length changes — not on every re-render
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredAssignments.length]);

  // Derive grades & sections strictly from actual allowedClasses (no extra appended grades at the bottom)
  const allModalGrades = (() => {
    const fromClasses = Array.from(new Set(
      (allowedClasses || []).map(c => c.grade_ar || c.grade).filter(Boolean)
    ));
    return fromClasses.length > 0 ? fromClasses : (availableGrades || []);
  })();

  const sectionsForSelectedGrade = Array.from(new Set(
    (allowedClasses || [])
      .filter(c => (c.grade_ar || c.grade) === modalAssignmentGrade)
      .map(c => c.section_ar || c.section)
      .filter(Boolean)
  ));

  const allModalSections = sectionsForSelectedGrade.length > 0
    ? sectionsForSelectedGrade
    : (availableSections || []);

  // Keep modal grade & section synced with available options
  useEffect(() => {
    if (allModalGrades.length > 0 && !allModalGrades.includes(modalAssignmentGrade)) {
      setModalAssignmentGrade(allModalGrades[0]);
    }
  }, [allModalGrades, modalAssignmentGrade]);

  useEffect(() => {
    if (sectionsForSelectedGrade.length > 0 && !sectionsForSelectedGrade.includes(modalAssignmentSection)) {
      setModalAssignmentSection(sectionsForSelectedGrade[0]);
    }
  }, [modalAssignmentGrade, sectionsForSelectedGrade, modalAssignmentSection]);

  // CRUD Handlers
  const handleAddAssignment = async (e) => {
    e.preventDefault();
    if (!modalAssignmentTitle.trim() || !modalAssignmentContent.trim() || !modalAssignmentDueDate) {
      setToastMessage(lang === 'ar' ? 'الرجاء تعبئة جميع الحقول المطلوبة' : 'Please fill all required fields');
      setTimeout(() => setToastMessage(''), 3000);
      return;
    }

    // Find class_id from classes or allowedClasses
    const allClassPool = [...(allowedClasses || []), ...(classes || [])];
    const targetClass = allClassPool.find(
      (c) =>
        (c.grade === modalAssignmentGrade || c.grade_ar === modalAssignmentGrade) &&
        (c.section === modalAssignmentSection || c.section_ar === modalAssignmentSection)
    );

    const numericClassId = targetClass
      ? Number(targetClass.numericId || String(targetClass.id).replace(/\D/g, ''))
      : null;

    // Find subject_id
    const targetSubject = subjects?.find(
      (s) => s.name === modalAssignmentSubject || s.nameEn === modalAssignmentSubject
    );
    if (!targetSubject) {
      setToastMessage(lang === 'ar' ? 'المادة المحددة غير موجودة' : 'Selected subject not found');
      setTimeout(() => setToastMessage(''), 3000);
      return;
    }

    const numericSubjectId = Number(targetSubject.numericId || String(targetSubject.id).replace(/\D/g, ''));

    try {
      const createdDateStr = filterDate || getLocalTodayStr();
      const formData = new FormData();
      if (numericClassId) formData.append('class_id', String(numericClassId));
      formData.append('grade_ar', modalAssignmentGrade);
      formData.append('section_ar', modalAssignmentSection);
      formData.append('subject_id', String(numericSubjectId));
      formData.append('title', modalAssignmentTitle);
      formData.append('content', modalAssignmentContent);
      formData.append('due_date', modalAssignmentDueDate);
      formData.append('date_created', createdDateStr);
      (modalAssignmentFiles || []).forEach((file) => {
        formData.append('attachments[]', file);
      });

      const res = await api.post('/api/assignments', formData);

      if (res.success) {
        // Find matching teacher
        const matchingTeacher = teachers.find(teach => teach.subjects?.includes(modalAssignmentSubject) || teach.subject === modalAssignmentSubject);

        const newId = res.assignment?.id || Date.now();
        const newAssignment = {
          id: newId,
          grade: modalAssignmentGrade,
          section: modalAssignmentSection,
          subjectName: modalAssignmentSubject,
          subjectNameEn: modalAssignmentSubject === 'الرياضيات' ? 'Mathematics' : modalAssignmentSubject === 'العلوم' ? 'Science' : modalAssignmentSubject === 'اللغة العربية' ? 'Arabic' : 'English',
          teacherName: matchingTeacher ? matchingTeacher.name : (lang === 'ar' ? 'غير محدد' : 'N/A'),
          teacherNameEn: matchingTeacher ? matchingTeacher.nameEn : (lang === 'ar' ? 'غير محدد' : 'N/A'),
          teacherId: matchingTeacher ? matchingTeacher.id : null,
          sentAt: res.assignment?.created_at || new Date().toISOString(),
          title: modalAssignmentTitle,
          content: modalAssignmentContent,
          dateCreated: createdDateStr,
          dueDate: modalAssignmentDueDate,
          attachments: Array.isArray(res.assignment?.attachments)
            ? res.assignment.attachments
            : modalAssignmentFiles.map((f) => f.name),
          submissions: students
            .filter(s => s.grade === modalAssignmentGrade && s.section === modalAssignmentSection)
            .map(s => ({ studentId: s.id, studentName: s.name, status: 'notSubmitted', teacherNote: '' }))
        };

        setAssignments(prev => [newAssignment, ...prev]);
        setSelectedAssignmentId(newId);
        setShowAssignmentModal(false);
        fetchClasses(true);
        fetchAssignments(buildQueryString());
        
        if (matchingTeacher) {
          setTeachers(prev => prev.map(t => {
            if (t.id === matchingTeacher.id) {
              return { ...t, assignments: t.assignments + 1 };
            }
            return t;
          }));
        }

        setToastMessage(res.message || t.assignmentSuccessToast);
        setTimeout(() => setToastMessage(''), 3000);
        
        // Clear fields
        setModalAssignmentTitle('');
        setModalAssignmentContent('');
        setModalAssignmentDueDate('');
        setModalAssignmentFiles([]);

        // Trigger simulated SMS warning
        const classStudents = students.filter(s => s.grade === modalAssignmentGrade && s.section === modalAssignmentSection);
        classStudents.forEach(student => {
          const smsText = lang === 'ar'
            ? `تم نشر واجب جديد للمادة ${modalAssignmentSubject}: "${modalAssignmentTitle}". موعد التسليم: ${modalAssignmentDueDate}. رياض و مدارس انوار العلى.`
            : `New homework assignment published for ${modalAssignmentSubject}: "${modalAssignmentTitle}". Due: ${modalAssignmentDueDate}. Riyadh & Anwar Al-Ola.`;
          setSmsLogs(logs => [{
            id: Date.now() + Math.random(),
            studentId: student.id,
            recipient: student.phone,
            text: smsText,
            time: "14:30",
            type: 'present'
          }, ...logs]);
        });
      } else {
        setToastMessage(res.message || 'Error creating assignment');
        setTimeout(() => setToastMessage(''), 3000);
      }
    } catch (err) {
      console.error(err);
      setToastMessage(lang === 'ar' ? 'حدث خطأ أثناء إضافة الواجب' : 'Failed to add assignment');
      setTimeout(() => setToastMessage(''), 3000);
    }

  };

  // Update Assignment Submissions
  const handleUpdateSubmissionStatus = (assignmentId, studentId, newStatus, note) => {
    const normalizedStudentId = Number(studentId);
    setAssignments(prev => prev.map(assign => {
      if (assign.id === assignmentId) {
        const currentSubs = assign.submissions || [];
        const updatedSubs = currentSubs.map(sub => {
          if (Number(sub.studentId) === normalizedStudentId) {
            return { ...sub, status: newStatus, teacherNote: note };
          }
          return sub;
        });
        const exists = currentSubs.some(sub => Number(sub.studentId) === normalizedStudentId);
        if (!exists) {
          const student = students.find(s => Number(s.id) === normalizedStudentId);
          updatedSubs.push({
            studentId: normalizedStudentId,
            studentName: student ? student.name : '',
            status: newStatus,
            teacherNote: note
          });
        }
        return { ...assign, submissions: updatedSubs };
      }
      return assign;
    }));
  };

  // Delete Handlers
  const onDeleteAssignmentClick = (e, assignmentId) => {
    e.stopPropagation();
    triggerConfirm({
      title: lang === 'ar' ? 'حذف الواجب' : 'Delete Assignment',
      message: lang === 'ar' ? 'هل أنت متأكد من حذف هذا الواجب نهائياً؟ سيتم حذفه من عند المعلم وولي الأمر.' : 'Are you sure you want to permanently delete this assignment?',
      type: 'danger',
      onConfirm: () => {
        handleDeleteAssignment(assignmentId)
          .then((res) => {
            if (res && res.success) {
              const nextQs = goToPrevIfEmpty(assignments.length - 1);
              fetchAssignments(nextQs);
            }
          });
      },
    });
  };

  const onDeleteAllAssignmentsClick = () => {
    triggerConfirm({
      title: lang === 'ar' ? 'حذف جميع الواجبات' : 'Delete All Assignments',
      message: lang === 'ar' ? 'هل أنت متأكد من حذف جميع الواجبات نهائياً؟ هذا الإجراء لا يمكن التراجع عنه!' : 'Are you sure you want to delete ALL assignments? This action cannot be undone!',
      type: 'danger',
      onConfirm: () => {
        handleDeleteAllAssignments()
          .then((res) => {
            if (res && res.success) {
              setPage(1);
            }
          });
      },
    });
  };

  return (
    <div className="section-card">
      <div className="section-card-header no-print">
        <h3 className="section-card-title headline-small" style={{ fontSize: '18px' }}>
          📝 {t.assignmentsHubTitle}
        </h3>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {assignments.length > 0 && canAction('assignments', 'delete') && (
            <button
              className="btn-elevated"
              onClick={onDeleteAllAssignmentsClick}
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--color-error)', borderColor: 'var(--color-error)' }}
            >
              <Trash2 size={15} />
              <span>{lang === 'ar' ? 'حذف الكل' : 'Delete All'}</span>
            </button>
          )}
          {canAction('assignments', 'create') && (
            <button
              className="btn-accent"
              onClick={() => setShowAssignmentModal(true)}
            >
              ➕ {t.addAssignmentBtn}
            </button>
          )}
        </div>
      </div>

      {/* Main Workspace Bar: Class & Date Navigation */}
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        padding: '16px',
        backgroundColor: 'var(--color-surface)',
        borderRadius: '16px',
        border: '1px solid var(--color-border)',
        marginBottom: '20px'
      }} className="no-print">
        
        {/* Row 1: Primary Dimensions (Class & Date Hub) */}
        <div style={{
          display: 'flex',
          gap: '12px',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px dashed var(--color-border)',
          paddingBottom: '12px'
        }}>
          {/* Class & Section Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              🏫 {lang === 'ar' ? 'الفصل والشعبة:' : 'Class & Section:'}
            </span>
            <select
              className="text-field"
              value={filterClassId}
              onChange={e => handleFilterClass(e.target.value)}
              style={{
                minHeight: '38px',
                fontSize: '13px',
                fontWeight: '600',
                padding: '6px 14px',
                borderRadius: '10px',
                backgroundColor: filterClassId !== 'all' ? 'rgba(30, 80, 142, 0.08)' : 'var(--color-surface-alt)',
                borderColor: filterClassId !== 'all' ? 'var(--color-primary)' : 'var(--color-border)',
                minWidth: '180px'
              }}
            >
              <option value="all">{lang === 'ar' ? '🏢 جميع الفصول والمراحل' : 'All Classes'}</option>
              {allowedClasses.map(cls => {
                const cleanId = String(cls.id).replace('cls-', '');
                return (
                  <option key={cls.id} value={cleanId}>
                    {cls.grade_ar || cls.grade} - {cls.section_ar || cls.section}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Date Navigator Hub */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Calendar size={15} />
              {lang === 'ar' ? 'تاريخ الواجب:' : 'Assignment Date:'}
            </span>

            {/* Shift Previous Day */}
            <button
              type="button"
              className="chip"
              onClick={() => shiftDate(-1)}
              title={lang === 'ar' ? 'اليوم السابق' : 'Previous Day'}
              style={{ margin: 0, padding: '6px 10px', fontSize: '12px', cursor: 'pointer' }}
            >
              ▶ {lang === 'ar' ? 'السابق' : 'Prev'}
            </button>

            {/* Date Input */}
            <input
              type="date"
              className="text-field"
              value={filterDate}
              onChange={e => handleFilterDate(e.target.value)}
              style={{
                minHeight: '38px',
                fontSize: '13px',
                padding: '4px 10px',
                borderRadius: '10px',
                width: '145px',
                fontWeight: '600',
                backgroundColor: filterDate ? 'rgba(30, 80, 142, 0.08)' : 'var(--color-surface-alt)',
                borderColor: filterDate ? 'var(--color-primary)' : 'var(--color-border)'
              }}
            />

            {/* Shift Next Day */}
            <button
              type="button"
              className="chip"
              onClick={() => shiftDate(1)}
              title={lang === 'ar' ? 'اليوم التالي' : 'Next Day'}
              style={{ margin: 0, padding: '6px 10px', fontSize: '12px', cursor: 'pointer' }}
            >
              {lang === 'ar' ? 'التالي' : 'Next'} ◀
            </button>

            {/* Quick Pills */}
            <div style={{ display: 'flex', gap: '4px', marginInlineStart: '4px' }}>
              <button
                type="button"
                className={`chip ${filterDate === getLocalTodayStr() ? 'selected' : ''}`}
                onClick={() => setQuickDate('today')}
                style={{ margin: 0, padding: '4px 10px', fontSize: '11px', border: 'none' }}
              >
                {lang === 'ar' ? 'اليوم' : 'Today'}
              </button>
              <button
                type="button"
                className={`chip ${filterDate === getLocalYesterdayStr() ? 'selected' : ''}`}
                onClick={() => setQuickDate('yesterday')}
                style={{ margin: 0, padding: '4px 10px', fontSize: '11px', border: 'none' }}
              >
                {lang === 'ar' ? 'أمس' : 'Yesterday'}
              </button>
              <button
                type="button"
                className={`chip ${!filterDate ? 'selected' : ''}`}
                onClick={() => setQuickDate('all')}
                style={{ margin: 0, padding: '4px 10px', fontSize: '11px', border: 'none' }}
              >
                {lang === 'ar' ? 'الكل' : 'All'}
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Secondary Filters (Teacher, Subject, Search) */}
        <div style={{
          display: 'flex',
          gap: 'var(--space-md)',
          flexWrap: 'wrap',
          alignItems: 'center'
        }}>
          {/* Search Box */}
          <div className="search-box" style={{ width: '220px', minHeight: '36px', margin: 0 }}>
            <Search size={15} />
            <input
              type="text"
              className="text-field"
              style={{ minHeight: '34px', fontSize: '12px' }}
              placeholder={lang === 'ar' ? 'البحث في عنوان أو محتوى الواجب...' : 'Search assignment title or content...'}
              value={search || ''}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          {/* Teacher Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <User size={14} style={{ color: 'var(--color-text-secondary)' }} />
            <select
              className="text-field"
              value={filterTeacherId}
              onChange={e => handleFilterTeacher(e.target.value)}
              style={{ minHeight: '36px', fontSize: '12px', padding: '4px 10px', borderRadius: '10px', width: 'auto' }}
            >
              <option value="all">{lang === 'ar' ? 'جميع المعلمين' : 'All Teachers'}</option>
              {teachers.map(t => (
                <option key={t.id} value={t.id}>{lang === 'ar' ? t.name : t.nameEn}</option>
              ))}
            </select>
          </div>

          {/* Subject Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <BookOpen size={14} style={{ color: 'var(--color-text-secondary)' }} />
            <select
              className="text-field"
              value={filterSubject}
              onChange={e => handleFilterSubject(e.target.value)}
              style={{ minHeight: '36px', fontSize: '12px', padding: '4px 10px', borderRadius: '10px', width: 'auto' }}
            >
              <option value="all">{lang === 'ar' ? 'جميع المواد' : 'All Subjects'}</option>
              {subjects && subjects.length > 0 ? (
                subjects.map(s => (
                  <option key={s.id} value={s.name}>{lang === 'ar' ? s.name : s.nameEn}</option>
                ))
              ) : (
                <>
                  <option value="الرياضيات">{t.math}</option>
                  <option value="العلوم">{t.science}</option>
                  <option value="اللغة العربية">{t.arabic}</option>
                  <option value="اللغة الإنجليزية">{t.english}</option>
                </>
              )}
            </select>
          </div>

          {/* Results Summary Counter */}
          <div style={{ marginInlineStart: 'auto', fontSize: '12px', color: 'var(--color-text-secondary)', fontWeight: '600' }}>
            {lang === 'ar' ? `الواجبات المطابقة: ${filteredAssignments.length}` : `Matching Assignments: ${filteredAssignments.length}`}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
        {/* Assignments List */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          <h4 style={{ fontSize: '15px', fontWeight: 'bold', borderBottom: '1px solid var(--color-border)', paddingBottom: '8px' }}>
            🗓️ {lang === 'ar' ? 'الواجبات المنشورة حالياً' : 'Currently Published Assignments'}
          </h4>

          {filteredAssignments.length > 0 ? (
            filteredAssignments.map(assign => (
              <div 
                key={assign.id} 
                style={{
                  padding: 'var(--space-lg)',
                  borderRadius: 'var(--radius-card)',
                  border: '1px solid var(--color-border)',
                  backgroundColor: selectedAssignmentId === assign.id ? 'rgba(30, 80, 142, 0.05)' : 'var(--color-surface-alt)',
                  cursor: 'pointer',
                  position: 'relative',
                  transition: 'all var(--transition-fast)'
                }}
                onClick={() => setSelectedAssignmentId(assign.id)}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span className="badge-status reached" style={{ fontSize: '11px', padding: '2px 8px' }}>
                    {lang === 'ar' ? assign.subjectName : assign.subjectNameEn}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--color-text-secondary)' }}>
                    {lang === 'ar' ? 'الصف' : 'Class'}: {assign.grade} - {assign.section}
                  </span>
                </div>
                <h5 style={{ fontSize: '14px', fontWeight: 'bold', color: 'var(--color-text-primary)', marginBottom: '6px' }}>{assign.title}</h5>
                <p style={{ fontSize: '12px', color: 'var(--color-text-secondary)', marginBottom: '12px', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{assign.content}</p>
                {assign.attachments && assign.attachments.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '12px' }}>
                    {assign.attachments.map((file, idx) => {
                      const fileName = typeof file === 'string' ? file.split('/').pop() : (file?.original_name || file?.url?.split('/').pop() || 'مرفق');
                      const fileUrl = typeof file === 'string' ? (file.startsWith('http') ? file : null) : file?.url;
                      return (
                      <span 
                        key={idx} 
                        style={{ 
                          fontSize: '11px', 
                          backgroundColor: 'rgba(255, 255, 255, 0.05)', 
                          backdropFilter: 'blur(4px)',
                          padding: '2px 8px', 
                          borderRadius: '4px', 
                          display: 'inline-flex', 
                          alignItems: 'center', 
                          gap: '4px',
                          border: '1px solid var(--color-border)',
                          cursor: 'pointer'
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (fileUrl) window.open(fileUrl, '_blank', 'noreferrer');
                          setToastMessage(lang === 'ar' ? `جاري تحميل المرفق: ${fileName}` : `Downloading attachment: ${fileName}`);
                          setTimeout(() => setToastMessage(''), 3000);
                        }}
                      >
                        📎 {fileName}
                      </span>
                      );
                    })}
                  </div>
                )}
                {assign.teacherName && (
                  <div style={{ fontSize: '11px', color: 'var(--color-text-secondary)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <User size={12} />
                    <span>{lang === 'ar' ? 'المعلم' : 'Teacher'}: {lang === 'ar' ? assign.teacherName : assign.teacherNameEn}</span>
                  </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '11px', color: 'var(--color-text-secondary)', borderTop: '1px solid var(--color-border)', paddingTop: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '4px' }}>
                    <span>📅 {lang === 'ar' ? 'تاريخ النشر:' : 'Published:'} {formatSentAt(assign.sentAt, lang) || assign.dateCreated}{assign.editedAt ? (lang === 'ar' ? ' · معدَّل' : ' · Edited') : ''}</span>
                    <span>⌛ {t.dueDateLabel}: {assign.dueDate}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px', gap: '8px', flexWrap: 'wrap' }}>
                    {(() => {
                      const st = assign.receiptStatus || 'sent';
                      const color = st === 'read' ? '#2563eb' : st === 'delivered' ? '#64748b' : '#94a3b8';
                      const ticks = st === 'sent' ? '✓' : '✓✓';
                      const txt = st === 'read'
                        ? (lang === 'ar' ? `تمت القراءة${assign.readCount > 0 ? ` (${assign.readCount})` : ''}` : `Read`)
                        : st === 'delivered'
                          ? (lang === 'ar' ? `تم الوصول${assign.deliveredCount > 0 ? ` (${assign.deliveredCount})` : ''}` : `Delivered`)
                          : (lang === 'ar' ? 'تم الإرسال' : 'Sent');
                      return (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color, fontWeight: 700, fontSize: '11px' }}>
                          <span style={{ fontWeight: 900, letterSpacing: '-2px' }}>{ticks}</span>
                          <span>{txt}</span>
                        </span>
                      );
                    })()}
                    {canAction('assignments', 'delete', assign.class_id || assign.classId) && (
                      <button
                        onClick={(e) => onDeleteAssignmentClick(e, assign.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          background: 'none',
                          border: '1px solid var(--color-error)',
                          color: 'var(--color-error)',
                          borderRadius: '8px',
                          padding: '3px 10px',
                          fontSize: '11px',
                          cursor: 'pointer',
                          fontWeight: '600',
                          transition: 'all 0.2s ease'
                        }}
                        title={lang === 'ar' ? 'حذف الواجب نهائياً' : 'Delete Assignment'}
                      >
                        <Trash2 size={12} />
                        {lang === 'ar' ? 'حذف' : 'Delete'}
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedAssignmentId(assign.id);
                        setShowSubmissionsModal(true);
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                        background: 'var(--color-primary)',
                        border: 'none',
                        color: '#fff',
                        borderRadius: '8px',
                        padding: '4px 12px',
                        fontSize: '11px',
                        cursor: 'pointer',
                        fontWeight: '700',
                        transition: 'all 0.2s ease'
                      }}
                    >
                      🎓 {lang === 'ar' ? 'عرض التسليمات' : 'View Submissions'}
                    </button>
                  </div>
                </div>
              </div>
            ))
          ) : (
            <div style={{ padding: '48px 24px', textAlign: 'center', backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-card)', border: '1px dashed var(--color-border)' }}>
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                <span style={{ fontSize: '32px' }}>
                  {search ? "🔍" : (filters.teacher_id || filters.subject_id || filters.class_id) ? "ℹ️" : "📂"}
                </span>
                <span style={{ fontWeight: '600', fontSize: '15px', color: 'var(--color-text-primary)' }}>
                  {search 
                    ? (lang === 'ar' ? 'لا توجد واجبات تطابق بحثك' : 'No matching assignments found')
                    : (filters.teacher_id || filters.subject_id || filters.class_id)
                      ? (lang === 'ar' ? 'لا توجد واجبات تطابق التصفية المحددة' : 'No assignments match the selected filters')
                      : (lang === 'ar' ? 'لا توجد واجبات منشورة حالياً' : 'No assignments published yet')
                  }
                </span>
                <span style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>
                  {search 
                    ? (lang === 'ar' ? 'جرب البحث بكلمة مفتاحية مختلفة' : 'Try searching for a different keyword')
                    : (filters.teacher_id || filters.subject_id || filters.class_id)
                      ? (lang === 'ar' ? 'جرب تغيير خيارات التصفية' : 'Try changing your filter selections')
                      : (lang === 'ar' ? 'لم يتم إضافة أي بيانات بعد' : 'No records have been added yet')
                  }
                </span>
              </div>
            </div>
          )}
        </div>
        <div className="no-print" style={{ marginTop: 'var(--space-md)' }}>
          <PaginationBar
            page={page}
            lastPage={assignmentsPagination.lastPage}
            total={assignmentsPagination.total}
            from={assignmentsPagination.from}
            to={assignmentsPagination.to}
            perPage={perPage}
            onPageChange={setPage}
            onPerPageChange={setPerPage}
            loading={loading}
            lang={lang}
          />
        </div>
      </div>

      {/* SUBMISSIONS MODAL */}
      {showSubmissionsModal && (() => {
        const selectedAssign = assignments.find(a => a.id === selectedAssignmentId);
        if (!selectedAssign) return null;
        const classStudents = students.filter(s => s.grade === selectedAssign.grade && s.section === selectedAssign.section);
        const subStudents = (selectedAssign.submissions || []).map(sub => {
          const matchedStudent = students.find(st => Number(st.id) === Number(sub.studentId));
          return {
            id: Number(sub.studentId),
            name: matchedStudent?.name || sub.studentName || `طالب #${sub.studentId}`,
            nameEn: matchedStudent?.nameEn || sub.studentNameEn || sub.studentName || `Student #${sub.studentId}`,
            photo: matchedStudent?.photo || null
          };
        });
        const mergedStudentsMap = new Map();
        subStudents.forEach(st => mergedStudentsMap.set(Number(st.id), st));
        classStudents.forEach(st => {
          if (!mergedStudentsMap.has(Number(st.id))) {
            mergedStudentsMap.set(Number(st.id), st);
          }
        });
        const displayStudents = Array.from(mergedStudentsMap.values());
        const submittedCount = selectedAssign.submissions?.filter(s => s.status === 'submitted' || s.status === 'submittedLate').length || 0;
        const totalCount = displayStudents.length;
        return (
          <div className="modal-overlay no-print" style={{ zIndex: 1000 }}>
            <div className="modal-container" style={{ maxWidth: '750px', width: '95vw', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}>
              <header className="modal-header">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <h3 className="modal-title">🎓 {lang === 'ar' ? 'تسليمات الواجب' : 'Assignment Submissions'}</h3>
                  <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)', fontWeight: '500' }}>
                    📝 {selectedAssign.title} — {lang === 'ar' ? selectedAssign.grade : selectedAssign.grade} / {selectedAssign.section}
                  </span>
                </div>
                <button className="modal-close-btn" onClick={() => setShowSubmissionsModal(false)}>
                  <X size={20} strokeWidth={2.5} />
                </button>
              </header>

              {/* Stats bar */}
              <div style={{ display: 'flex', gap: '16px', padding: '12px 24px', backgroundColor: 'var(--color-surface)', borderBottom: '1px solid var(--color-border)', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--color-success)' }}>
                  ✅ {lang === 'ar' ? 'سلّم' : 'Submitted'}: {submittedCount}
                </span>
                <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--color-error)' }}>
                  ❌ {lang === 'ar' ? 'لم يسلّم' : 'Not Submitted'}: {totalCount - submittedCount}
                </span>
                <span style={{ fontSize: '12px', fontWeight: '700', color: 'var(--color-text-secondary)' }}>
                  👥 {lang === 'ar' ? 'الإجمالي' : 'Total'}: {totalCount}
                </span>
                <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                  ⌛ {lang === 'ar' ? 'موعد التسليم:' : 'Due:'} {selectedAssign.dueDate}
                </span>
              </div>

              <div className="modal-body" style={{ overflowY: 'auto', flex: 1, padding: '16px 24px', overscrollBehavior: 'contain' }}>
                {/* Attachments */}
                {selectedAssign.attachments && selectedAssign.attachments.length > 0 && (
                  <div style={{ marginBottom: '16px', padding: '10px 14px', backgroundColor: 'var(--color-surface)', borderRadius: '10px', border: '1px solid var(--color-border)' }}>
                    <strong style={{ fontSize: '12px', color: 'var(--color-text-secondary)', display: 'block', marginBottom: '6px' }}>📎 {lang === 'ar' ? 'مرفقات الواجب:' : 'Attachments:'}</strong>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                      {selectedAssign.attachments.map((file, idx) => {
                        const fileName = typeof file === 'string' ? file.split('/').pop() : (file?.original_name || file?.url?.split('/').pop() || 'مرفق');
                        const fileUrl = typeof file === 'string' ? (file.startsWith('http') ? file : null) : file?.url;
                        return (
                        <button key={idx} className="btn-elevated"
                          style={{ fontSize: '11px', height: '28px', padding: '0 8px', display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}
                          onClick={() => {
                            if (fileUrl) window.open(fileUrl, '_blank', 'noreferrer');
                            setToastMessage(lang === 'ar' ? `جاري تحميل: ${fileName}` : `Downloading: ${fileName}`);
                            setTimeout(() => setToastMessage(''), 3000);
                          }}
                        >📥 {fileName}</button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Submissions Table */}
                <div className="students-table-container" style={{ maxHeight: '52vh', overflowY: 'auto', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch' }}>
                  <table className="students-table">
                    <thead>
                      <tr>
                        <th>{t.studentName}</th>
                        <th>{lang === 'ar' ? 'حالة التسليم' : 'Submission Status'}</th>
                        <th>{t.teacherNoteLabel}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayStudents.map(student => {
                        const submission = selectedAssign.submissions?.find(sub => Number(sub.studentId) === Number(student.id)) || { status: 'notSubmitted', teacherNote: '' };
                        return (
                          <tr key={student.id}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center' }}>
                                {renderAvatar(student.photo, '👨‍🎓')}
                                <span style={{ fontSize: '13px', fontWeight: '600' }}>{lang === 'ar' ? student.name : student.nameEn}</span>
                              </div>
                            </td>
                            <td>
                              <select
                                value={submission.status}
                                onChange={(e) => handleUpdateSubmissionStatus(selectedAssign.id, student.id, e.target.value, submission.teacherNote)}
                                disabled={!canAction('assignments', 'update')}
                                className="text-field"
                                style={{ height: '34px', padding: '4px 10px', fontSize: '12px', width: '140px' }}
                              >
                                <option value="submitted">{t.submittedStatus}</option>
                                <option value="submittedLate">{t.submittedLateStatus}</option>
                                <option value="notSubmitted">{t.notSubmittedStatus}</option>
                              </select>
                            </td>
                            <td>
                              <input
                                type="text"
                                placeholder={lang === 'ar' ? 'ملاحظة المعلم (تظهر لولي الأمر عند التسليم أو عدمه)...' : 'Teacher note...'}
                                value={submission.teacherNote || ''}
                                onChange={(e) => handleUpdateSubmissionStatus(selectedAssign.id, student.id, submission.status, e.target.value)}
                                disabled={!canAction('assignments', 'update')}
                                className="text-field"
                                style={{ height: '34px', padding: '4px 10px', fontSize: '12px' }}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              <footer className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', padding: '14px 24px', borderTop: '1px solid var(--color-border)' }}>
                <button className="btn-elevated" onClick={() => setShowSubmissionsModal(false)}>
                  {lang === 'ar' ? 'إغلاق' : 'Close'}
                </button>
                {canAction('assignments', 'update') && (
                  <button
                    className="btn-filled"
                    onClick={async () => {
                      try {
                        const payload = displayStudents.map(student => {
                          const sub = (selectedAssign.submissions || []).find(s => Number(s.studentId) === Number(student.id)) || { status: 'notSubmitted', teacherNote: '' };
                          return {
                            student_id: Number(student.id),
                            status: sub.status === 'submittedLate' ? 'submitted_late' : (sub.status === 'submitted' ? 'submitted' : 'not_submitted'),
                            teacher_note: sub.teacherNote || ''
                          };
                        });
                        const res = await api.put(`/api/assignments/${selectedAssign.id}/submissions`, { submissions: payload });
                        if (res.success) {
                          setToastMessage(res.message || (lang === 'ar' ? 'تم حفظ بيانات التسليمات بنجاح!' : 'Submissions saved!'));
                          setShowSubmissionsModal(false);
                          fetchAssignments(buildQueryString());
                        } else {
                          setToastMessage(res.message || (lang === 'ar' ? 'فشل الحفظ' : 'Save failed'));
                        }
                      } catch (err) {
                        console.error(err);
                        setToastMessage(lang === 'ar' ? 'خطأ في الاتصال' : 'Connection error');
                      }
                      setTimeout(() => setToastMessage(''), 3000);
                    }}
                  >
                    💾 {t.saveSubmissionsBtn}
                  </button>
                )}
              </footer>
            </div>
          </div>
        );
      })()}

      {/* ADD ASSIGNMENT MODAL */}
      {showAssignmentModal && (
        <div className="modal-overlay no-print">
          <div className="modal-container" style={{ maxWidth: '600px' }}>
            <header className="modal-header">
              <h3 className="modal-title">📝 {t.addAssignmentBtn}</h3>
              <button 
                className="modal-close-btn" 
                onClick={() => setShowAssignmentModal(false)}
              >
                <X size={20} strokeWidth={2.5} />
              </button>
            </header>

            <form onSubmit={handleAddAssignment}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
                
                {/* Select Class */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-md)' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 'bold' }}>{t.formGrade}</label>
                    <select 
                      value={modalAssignmentGrade} 
                      onChange={(e) => setModalAssignmentGrade(e.target.value)}
                      className="text-field"
                    >
                      {allModalGrades.map(g => (
                        <option key={g} value={g}>{g}</option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 'bold' }}>{t.formSection}</label>
                    <select 
                      value={modalAssignmentSection} 
                      onChange={(e) => setModalAssignmentSection(e.target.value)}
                      className="text-field"
                    >
                      {allModalSections.map(s => {
                        const secMap = { 'أ': 'A', 'ب': 'B', 'ج': 'C', 'د': 'D', 'هـ': 'E', 'و': 'F', 'ز': 'G' };
                        return (
                          <option key={s} value={s}>{lang === 'ar' ? s : (secMap[s] || s)}</option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                {/* Subject */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 'bold' }}>{t.subjectLabel}</label>
                  <select 
                    value={modalAssignmentSubject} 
                    onChange={(e) => setModalAssignmentSubject(e.target.value)}
                    className="text-field"
                  >
                    {subjects && subjects.length > 0 ? (
                      subjects.map(s => (
                        <option key={s.id} value={s.name}>{lang === 'ar' ? s.name : s.nameEn}</option>
                      ))
                    ) : (
                      <>
                        <option value="الرياضيات">{t.math}</option>
                        <option value="العلوم">{t.science}</option>
                        <option value="اللغة العربية">{t.arabic}</option>
                        <option value="اللغة الإنجليزية">{t.english}</option>
                      </>
                    )}
                  </select>
                </div>

                {/* Title */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 'bold' }}>{t.assignmentTitleLabel}</label>
                  <input 
                    type="text" 
                    value={modalAssignmentTitle} 
                    onChange={(e) => setModalAssignmentTitle(e.target.value)}
                    placeholder={lang === 'ar' ? 'اكتب عنوان الواجب...' : 'Enter assignment title...'}
                    className="text-field"
                    required
                  />
                </div>

                {/* Content */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 'bold' }}>{t.assignmentContentLabel}</label>
                  <textarea 
                    value={modalAssignmentContent} 
                    onChange={(e) => setModalAssignmentContent(e.target.value)}
                    placeholder={lang === 'ar' ? 'اكتب تفاصيل الواجب والتعليمات...' : 'Enter homework details...'}
                    className="text-field"
                    style={{ minHeight: '100px', resize: 'vertical' }}
                    required
                  />
                </div>

                {/* Due Date */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 'bold' }}>{t.dueDateLabel}</label>
                  <input 
                    type="date" 
                    value={modalAssignmentDueDate} 
                    onChange={(e) => setModalAssignmentDueDate(e.target.value)}
                    className="text-field"
                    required
                  />
                </div>

                {/* Attachments (Multi-file & image upload) */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '12px', fontWeight: 'bold' }}>
                    {lang === 'ar' ? 'مرفقات الواجب (صور أو ملفات متعددة - اختياري)' : 'Homework Attachments (Images or Files - Optional)'}
                  </label>
                  <input
                    type="file"
                    multiple
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      if (picked.length === 0) return;
                      setModalAssignmentFiles((prev) => [...prev, ...picked].slice(0, 10));
                      e.target.value = '';
                    }}
                    className="text-field"
                    style={{ padding: '6px 10px', fontSize: '12px' }}
                  />
                  {modalAssignmentFiles.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                      {modalAssignmentFiles.map((file, idx) => (
                        <div
                          key={`${file.name}-${idx}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '6px',
                            padding: '4px 8px',
                            borderRadius: '8px',
                            border: '1px solid var(--color-border)',
                            background: 'var(--color-surface)',
                            fontSize: '11.5px',
                          }}
                        >
                          <span>{file.type?.startsWith('image/') ? '🖼️' : '📄'} {file.name}</span>
                          <button
                            type="button"
                            onClick={() => setModalAssignmentFiles((prev) => prev.filter((_, i) => i !== idx))}
                            style={{ border: 'none', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontWeight: 800, padding: 0 }}
                            title={lang === 'ar' ? 'إزالة' : 'Remove'}
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <footer className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', padding: 'var(--space-lg) var(--space-xl)', borderTop: '1px solid var(--color-border)' }}>
                <button 
                  type="button" 
                  className="btn-elevated"
                  onClick={() => setShowAssignmentModal(false)}
                >
                  {t.cancel}
                </button>
                <button 
                  type="submit" 
                  className="btn-filled"
                >
                  🚀 {t.submit}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
