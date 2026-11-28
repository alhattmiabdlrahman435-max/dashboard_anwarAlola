import { useState, useEffect, useCallback, useContext, useMemo, useRef } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { SettingsContext } from './SettingsContext';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../Auth/useAuth';
import { AcademicYearContext } from '../AcademicYear/AcademicYearContext';
import { useSubjects } from '../Subjects/useSubjects';
import { settingsService } from '../../services/settings/settings.service';
import { smsBus } from '../../utils/smsBus';

export default function SettingsProvider({ children }) {
  const {
    lang,
    setToastMessage,
    triggerConfirm,
    grades,
    setGrades,
    setDetailedGrades,
    fetchControlGrades,
  } = useApp();
  const { isAuthenticated } = useAuth();
  const { subjects } = useSubjects();
  const academicYearId = useContext(AcademicYearContext)?.selectedYearId || localStorage.getItem('selected_academic_year_id') || 'default';
  const queryClient = useQueryClient();

  // Weekly timetables & schedules state
  const [schedules, setSchedules] = useState({});
  const [isStale, setIsStale] = useState(true);

  const [activeExamSchedulesQuery, setActiveExamSchedulesQuery] = useState('?page=1&per_page=20');
  const [hasRequestedExamSchedules, setHasRequestedExamSchedules] = useState(false);

  const examSchedulesQueryKey = useMemo(
    () => ['examSchedules', academicYearId, activeExamSchedulesQuery],
    [academicYearId, activeExamSchedulesQuery]
  );

  // Digital Control states
  const [isGradesEncrypted, setIsGradesEncrypted] = useState(false);
  const [controlPrefix, setControlPrefix] = useState("SEC-");
  const [controlMultiplier, setControlMultiplier] = useState(3);
  const [controlOffset, setControlOffset] = useState(1000);
  const [controlModulo, setControlModulo] = useState(10000);

  const [weeklyLoading, setWeeklyLoading] = useState(false);

  const fetchWeeklySchedulesRequestRef = useRef(0);

  // Fetch weekly schedules
  const fetchWeeklySchedules = useCallback((...args) => {
    const force = args.find(a => typeof a === 'boolean') || false;
    const tokenArg = args.find(a => typeof a === 'string');
    const activeToken = tokenArg || localStorage.getItem("auth_token");
    if (!activeToken) return;

    if (!force && !isStale && Object.keys(schedules).length > 0) {
      return;
    }

    const reqId = ++fetchWeeklySchedulesRequestRef.current;
    setWeeklyLoading(true);
    settingsService.getSchedules()
      .then((data) => {
        // Guard: ignore response if user has logged out
        if (!localStorage.getItem('auth_token')) return;
        if (reqId !== fetchWeeklySchedulesRequestRef.current) return;
        if (data.success && data.schedules && Object.keys(data.schedules).length > 0) {
          setSchedules((prev) => ({ ...prev, ...data.schedules }));
          setIsStale(false);
        }
      })
      .catch((err) => {
        if (reqId === fetchWeeklySchedulesRequestRef.current) {
          console.error("Error fetching weekly schedules:", err);
        }
      })
      .finally(() => {
        if (reqId === fetchWeeklySchedulesRequestRef.current) {
          setWeeklyLoading(false);
        }
      });
  }, [isStale, schedules]);

  const mapExamSchedulesPayload = useCallback((data) => {
    const rawList = data?.exam_schedules ?? data?.data ?? [];
    const mapped = (Array.isArray(rawList) ? rawList : []).map((sch) => {
      const classObj = sch.class || {};
      const subs = (sch.subjects || [])
        .map((sub) => ({
          id: sub.id,
          subjectName: sub.name_ar || sub.subject_name || sub.name || "",
          date: sub.exam_date,
          time: sub.exam_time,
          note: sub.note || "",
        }))
        .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

      return {
        id: sch.id,
        grade: classObj.grade_ar || "",
        section: classObj.section_ar || "",
        term: sch.term === "term1" ? "الفصل الأول" : (sch.term === "term2" ? "الفصل الثاني" : sch.term),
        termEn: sch.term === "term1" ? "First Term" : (sch.term === "term2" ? "Second Term" : sch.term),
        period: sch.title,
        periodEn: sch.title,
        subjects: subs,
      };
    });
    const pg = data?.pagination || data?.meta || {};
    return {
      examSchedules: mapped,
      pagination: {
        total: pg.total ?? data?.total ?? mapped.length,
        lastPage: pg.last_page ?? data?.last_page ?? 1,
        from: pg.from ?? data?.from ?? (mapped.length > 0 ? 1 : 0),
        to: pg.to ?? data?.to ?? mapped.length,
        currentPage: pg.current_page ?? data?.current_page ?? 1,
        perPage: pg.per_page ?? data?.per_page ?? mapped.length,
      },
    };
  }, []);

  const examSchedulesQuery = useQuery({
    queryKey: examSchedulesQueryKey,
    queryFn: async ({ signal }) => {
      const data = await settingsService.getExamSchedules(activeExamSchedulesQuery, { signal });
      if (!data?.success) {
        throw new Error(data?.message || 'تعذر تحميل جداول الاختبارات');
      }
      return mapExamSchedulesPayload(data);
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(isAuthenticated && hasRequestedExamSchedules),
  });

  const examSchedules = useMemo(() => examSchedulesQuery.data?.examSchedules || [], [examSchedulesQuery.data]);
  const examSchedulesPagination = examSchedulesQuery.data?.pagination || {
    total: 0, lastPage: 1, from: 0, to: 0, currentPage: 1, perPage: 20,
  };
  const loading = weeklyLoading || (!examSchedulesQuery.data && !examSchedulesQuery.isError);
  const examSchedulesLoading = !examSchedulesQuery.data && !examSchedulesQuery.isError;
  const examSchedulesError = examSchedulesQuery.isError;
  const refetchExamSchedules = examSchedulesQuery.refetch;

  const setExamSchedules = useCallback(
    (updater) => {
      queryClient.setQueryData(examSchedulesQueryKey, (prev) => {
        const base = prev || mapExamSchedulesPayload({});
        const nextList = typeof updater === 'function' ? updater(base.examSchedules) : updater;
        return { ...base, examSchedules: nextList };
      });
    },
    [queryClient, examSchedulesQueryKey, mapExamSchedulesPayload]
  );

  // Fetch exam schedules
  const fetchExamSchedules = useCallback((...args) => {
    const firstArg = args[0];
    let isForce = args.includes(true);
    let nextQuery = args.find(a => typeof a === 'string' && a.startsWith('?')) || null;

    if (firstArg && typeof firstArg === 'object' && !Array.isArray(firstArg)) {
      isForce = isForce || Boolean(firstArg.force);
      if (typeof firstArg.query === 'string' && firstArg.query.startsWith('?')) {
        nextQuery = firstArg.query;
      }
    }

    const token = localStorage.getItem("auth_token");
    if (!token) return Promise.resolve();

    const targetQuery = nextQuery || activeExamSchedulesQuery;
    if (nextQuery && nextQuery !== activeExamSchedulesQuery) {
      setActiveExamSchedulesQuery(nextQuery);
    }
    setHasRequestedExamSchedules(true);

    if (isForce) {
      return queryClient.invalidateQueries({ queryKey: ['examSchedules'] });
    }
    return queryClient.ensureQueryData({
      queryKey: ['examSchedules', academicYearId, targetQuery],
      queryFn: async ({ signal }) => {
        const data = await settingsService.getExamSchedules(targetQuery, { signal });
        if (!data?.success) {
          throw new Error(data?.message || 'تعذر تحميل جداول الاختبارات');
        }
        return mapExamSchedulesPayload(data);
      },
    });
  }, [activeExamSchedulesQuery, academicYearId, mapExamSchedulesPayload, queryClient]);

  // Publish exam schedule
  const handlePublishExamSchedule = useCallback((newSchedule, studentsList) => {
    const token = localStorage.getItem("auth_token");

    // Resolve term key (term1 / term2)
    const termKey = (newSchedule.term === "الفصل الثاني" || newSchedule.term === "2") ? "term2" : "term1";

    // Mapped subjects array
    const mappedSubjects = newSchedule.subjects.map((sub) => {
      const rawName = (sub.subjectName || sub.name_ar || sub.name || '').trim();
      const foundSub = subjects.find(s => 
        s.name === rawName || 
        s.name_ar === rawName ||
        s.id === rawName ||
        (s.name && s.name.trim() === rawName) ||
        (s.name_ar && s.name_ar.trim() === rawName)
      );
      const subjectId = foundSub ? Number(String(foundSub.id).replace(/\D/g, '')) : null;
      
      return {
        subject_id: subjectId,
        subject_name: rawName,
        name_ar: rawName,
        exam_date: sub.date,
        exam_time: sub.time,
        note: sub.note || "",
      };
    });

    const classStudents = (studentsList || []).filter(
      (s) => s.grade === newSchedule.grade && s.section === newSchedule.section,
    );
    const smsText =
      lang === "ar"
        ? `تم نشر جدول اختبارات جديد (${newSchedule.period} - ${newSchedule.term}) للصف ${newSchedule.grade}. يرجى مراجعته في تطبيق ولي الأمر.`
        : `New exam schedule published (${newSchedule.periodEn} - ${newSchedule.termEn}) for ${newSchedule.grade}. Please review it in the Parent App.`;

    if (token) {
      const rawClassId = newSchedule.class_id || newSchedule.classId;
      const cleanClassId = rawClassId ? Number(String(rawClassId).replace(/\D/g, '')) : null;
      const rawClassIds = newSchedule.class_ids || (cleanClassId ? [cleanClassId] : []);
      const cleanClassIds = rawClassIds.map(id => Number(String(id).replace(/\D/g, ''))).filter(Boolean);

      return settingsService.addExamSchedule({
          title: newSchedule.period,
          term: termKey,
          class_id: cleanClassId,
          class_ids: cleanClassIds.length > 0 ? cleanClassIds : undefined,
          subjects: mappedSubjects,
        })
        .then((data) => {
          if (data.success) {
            fetchExamSchedules(token, true);
            setToastMessage(
              lang === "ar"
                ? data.message || "تم نشر جدول الاختبارات بنجاح!"
                : "Exam schedule published successfully!",
            );
            setTimeout(() => setToastMessage(""), 4000);
            
            classStudents.forEach((student) => {
              smsBus.emit((logs) => [
                {
                  id: Date.now() + Math.random(),
                  studentId: student.id,
                  recipient: student.phone,
                  text: smsText,
                  time: "15:00",
                  type: "present",
                },
                ...logs,
              ]);
            });
            return { success: true };
          } else {
            const msg = lang === "ar" ? `فشل النشر: ${data.message}` : `Publish failed: ${data.message}`;
            setToastMessage(msg);
            setTimeout(() => setToastMessage(""), 6000);
            return { success: false, message: msg };
          }
        })
        .catch((err) => {
          console.error("Error storing exam schedule:", err);
          const msg = lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`;
          setToastMessage(msg);
          setTimeout(() => setToastMessage(""), 6000);
          return { success: false, message: msg };
        });
    } else {
      setExamSchedules((prev) => [newSchedule, ...prev]);
      setToastMessage(
        lang === "ar"
          ? "تم نشر جدول الاختبارات بنجاح!"
          : "Exam schedule published successfully!",
      );
      setTimeout(() => setToastMessage(""), 3000);
      return Promise.resolve({ success: true });
    }
  }, [subjects, lang, setToastMessage, fetchExamSchedules]);

  // Duplicate exam schedule to other sections
  const handleDuplicateExamSchedule = useCallback((scheduleId, targetClassIds) => {
    const token = localStorage.getItem("auth_token");
    if (!token) return Promise.resolve({ success: false });

    const cleanIds = (targetClassIds || []).map(id => Number(String(id).replace(/\D/g, ''))).filter(Boolean);
    if (cleanIds.length === 0) {
      const msg = lang === "ar" ? "الرجاء تحديد شعبة واحدة على الأقل" : "Please select at least one section";
      setToastMessage(msg);
      setTimeout(() => setToastMessage(""), 3000);
      return Promise.resolve({ success: false, message: msg });
    }

    return settingsService.duplicateExamSchedule(scheduleId, {
      target_class_ids: cleanIds
    })
    .then(data => {
      if (data.success) {
        fetchExamSchedules(token, true);
        setToastMessage(lang === "ar" ? data.message || "تم نسخ جدول الاختبارات للشعب المحددة بنجاح!" : "Exam schedule copied successfully!");
        setTimeout(() => setToastMessage(""), 4000);
        return { success: true };
      } else {
        const msg = lang === "ar" ? `فشل النسخ: ${data.message}` : `Failed to copy: ${data.message}`;
        setToastMessage(msg);
        setTimeout(() => setToastMessage(""), 6000);
        return { success: false, message: msg };
      }
    })
    .catch(err => {
      console.error("Error duplicating exam schedule:", err);
      const msg = lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`;
      setToastMessage(msg);
      setTimeout(() => setToastMessage(""), 6000);
      return { success: false, message: msg };
    });
  }, [lang, setToastMessage, fetchExamSchedules]);

  // Update exam schedule
  const handleUpdateExamSchedule = useCallback((id, updatedSchedule) => {
    const token = localStorage.getItem("auth_token");

    // Resolve term key (term1 / term2)
    const termKey = (updatedSchedule.term === "الفصل الثاني" || updatedSchedule.term === "2") ? "term2" : "term1";

    // Mapped subjects array
    const mappedSubjects = updatedSchedule.subjects.map((sub) => {
      const rawName = (sub.subjectName || sub.name_ar || sub.name || '').trim();
      const foundSub = subjects.find(s => 
        s.name === rawName || 
        s.name_ar === rawName ||
        s.id === rawName ||
        (s.name && s.name.trim() === rawName) ||
        (s.name_ar && s.name_ar.trim() === rawName)
      );
      const subjectId = foundSub ? Number(String(foundSub.id).replace(/\D/g, '')) : null;
      
      return {
        subject_id: subjectId,
        subject_name: rawName,
        name_ar: rawName,
        exam_date: sub.date,
        exam_time: sub.time,
        note: sub.note || "",
      };
    });

    if (token) {
      const rawClassId = updatedSchedule.class_id || updatedSchedule.classId;
      const cleanClassId = rawClassId ? Number(String(rawClassId).replace(/\D/g, '')) : null;

      return settingsService.editExamSchedule(id, {
          title: updatedSchedule.period,
          term: termKey,
          class_id: cleanClassId,
          subjects: mappedSubjects,
        })
        .then((data) => {
          if (data.success) {
            fetchExamSchedules(token, true);
            setToastMessage(
              lang === "ar"
                ? "تم تحديث جدول الاختبارات بنجاح!"
                : "Exam schedule updated successfully!",
            );
            setTimeout(() => setToastMessage(""), 4000);
            return { success: true };
          } else {
            const msg = lang === "ar" ? `فشل التحديث: ${data.message}` : `Update failed: ${data.message}`;
            setToastMessage(msg);
            setTimeout(() => setToastMessage(""), 6000);
            return { success: false, message: msg };
          }
        })
        .catch((err) => {
          console.error("Error updating exam schedule:", err);
          const msg = lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`;
          setToastMessage(msg);
          setTimeout(() => setToastMessage(""), 6000);
          return { success: false, message: msg };
        });
    } else {
      setExamSchedules((prev) =>
        prev.map((sch) => (sch.id === id ? { ...sch, ...updatedSchedule } : sch))
      );
      setToastMessage(
        lang === "ar"
          ? "تم تحديث جدول الاختبارات بنجاح!"
          : "Exam schedule updated successfully!",
      );
      setTimeout(() => setToastMessage(""), 3000);
      return Promise.resolve({ success: true });
    }
  }, [subjects, lang, setToastMessage, fetchExamSchedules]);

  // Delete exam schedule
  const handleDeleteExamSchedule = useCallback((id) => {
    const token = localStorage.getItem("auth_token");
    return new Promise((resolve) => {
      triggerConfirm({
        title: lang === 'ar' ? 'حذف جدول الاختبارات' : 'Delete Exam Schedule',
        message: lang === 'ar' ? 'هل أنت متأكد من حذف هذا الجدول نهائياً؟' : 'Are you sure you want to permanently delete this schedule?',
        onConfirm: () => {
          if (token) {
            settingsService.deleteExamSchedule(id)
              .then((data) => {
                if (data.success) {
                  setExamSchedules((prev) => prev.filter((sch) => sch.id !== id));
                  setToastMessage(
                    lang === "ar"
                      ? "تم حذف جدول الاختبارات بنجاح"
                      : "Exam schedule deleted successfully",
                  );
                  setTimeout(() => setToastMessage(""), 4000);
                  resolve({ success: true });
                } else {
                  const msg = lang === "ar" ? `فشل الحذف: ${data.message}` : `Delete failed: ${data.message}`;
                  setToastMessage(msg);
                  setTimeout(() => setToastMessage(""), 6000);
                  resolve({ success: false, message: msg });
                }
              })
              .catch((err) => {
                console.error("Error deleting exam schedule:", err);
                const msg = lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`;
                setToastMessage(msg);
                setTimeout(() => setToastMessage(""), 6000);
                resolve({ success: false, message: msg });
              });
          } else {
            setExamSchedules((prev) => prev.filter((sch) => sch.id !== id));
            setToastMessage(
              lang === "ar"
                ? "تم حذف جدول الاختبارات بنجاح"
                : "Exam schedule deleted successfully",
            );
            setTimeout(() => setToastMessage(""), 3000);
            resolve({ success: true });
          }
        },
        onCancel: () => {
          resolve({ success: false, cancelled: true });
        }
      });
    });
  }, [lang, setToastMessage, triggerConfirm]);

  // Handle weekly schedule changes locally in memory
  const handleScheduleChange = useCallback((
    dayKey,
    periodIdx,
    val,
    selectedScheduleGrade
  ) => {
    setSchedules((prev) => {
      const gradeSchedule = { ...(prev[selectedScheduleGrade] || {}) };
      const dayClasses = [...(gradeSchedule[dayKey] || [])];
      dayClasses[periodIdx] = val;
      gradeSchedule[dayKey] = dayClasses;

      return { ...prev, [selectedScheduleGrade]: gradeSchedule };
    });
  }, []);

  // تشفير الأسماء فقط: يخفي أسماء الطلاب في كشف الرصد ويُظهر الأرقام السرية الموجودة،
  // بدون تغيير أي رقم سري (الأرقام تُنشأ وتُعدَّل من نافذة «الارقام السرية» في الكنترول).
  const handleCalculateSecretCodes = useCallback(() => {
    fetchControlGrades(true);
    setIsGradesEncrypted(true);
    setToastMessage(
      lang === "ar"
        ? "تم تشفير الأسماء — الكشف يعرض الأرقام السرية فقط"
        : "Names masked — the sheet shows secret codes only"
    );
    setTimeout(() => setToastMessage(""), 4000);
  }, [lang, setToastMessage, fetchControlGrades]);

  // Enter grade by secret code
  const handleEnterGradeBySecretCode = useCallback(async (
    secretCodeInput,
    secretGradeInput,
    secretSubjectInput,
    secretTermInput
  ) => {
    const token = localStorage.getItem("auth_token");
    const valNum = Math.min(30, Math.max(0, parseFloat(secretGradeInput) || 0));
    const studentGradeRow = grades.find(
      (g) => g.secretCode === secretCodeInput.trim()
    );
    if (!studentGradeRow) {
      setToastMessage(
        lang === "ar"
          ? "عذراً، الرقم السري غير صحيح أو غير موجود!"
          : "Sorry, secret code is incorrect or not found!"
      );
      setTimeout(() => setToastMessage(""), 3000);
      return false;
    }

    const studentId = studentGradeRow.studentId;

    setDetailedGrades((prev) => {
      let studentRecord = prev.find((r) => r.studentId === studentId);
      if (!studentRecord) {
        const defaultDetailedGradeObj = (hw, att, beh, oral, wr, exam) => ({
          m1: { homework: hw, attendance: att, behavior: beh, oral: oral, written: wr },
          m2: { homework: hw, attendance: att, behavior: beh, oral: oral, written: wr },
          m3: { homework: hw, attendance: att, behavior: beh, oral: oral, written: wr },
          finalExam: exam
        });
        studentRecord = {
          studentId,
          studentName: studentGradeRow ? studentGradeRow.name : "",
          grades: {
            term1: {
              الرياضيات: defaultDetailedGradeObj(0, 0, 0, 0, 0, 0),
              العلوم: defaultDetailedGradeObj(0, 0, 0, 0, 0, 0),
              "اللغة العربية": defaultDetailedGradeObj(0, 0, 0, 0, 0, 0),
              "اللغة الإنجليزية": defaultDetailedGradeObj(0, 0, 0, 0, 0, 0),
            },
            term2: {
              الرياضيات: defaultDetailedGradeObj(0, 0, 0, 0, 0, 0),
              العلوم: defaultDetailedGradeObj(0, 0, 0, 0, 0, 0),
              "اللغة العربية": defaultDetailedGradeObj(0, 0, 0, 0, 0, 0),
              "اللغة الإنجليزية": defaultDetailedGradeObj(0, 0, 0, 0, 0, 0),
            },
          },
        };
        prev = [...prev, studentRecord];
      }

      const updatedList = prev.map((r) => {
        if (r.studentId === studentId) {
          const updatedGrades = { ...r.grades };
          const termGrades = { ...updatedGrades[secretTermInput] };
          const subjectGrades = { ...termGrades[secretSubjectInput] };

          subjectGrades.finalExam = valNum;

          termGrades[secretSubjectInput] = subjectGrades;
          updatedGrades[secretTermInput] = termGrades;
          return { ...r, grades: updatedGrades };
        }
        return r;
      });

      const record = updatedList.find((r) => r.studentId === studentId);
      const subjectsMap = {};
      (subjects || []).forEach((s) => {
        const sName = s.name || s.name_ar;
        if (sName) subjectsMap[sName] = sName;
      });

      setGrades((prevGrades) =>
        prevGrades.map((row) => {
          if (row.studentId === studentId) {
            const updatedRow = { ...row };
            const defaultDetailedGradeObj = (hw, att, beh, oral, wr, exam) => ({
              m1: { homework: hw, attendance: att, behavior: beh, oral: oral, written: wr },
              m2: { homework: hw, attendance: att, behavior: beh, oral: oral, written: wr },
              m3: { homework: hw, attendance: att, behavior: beh, oral: oral, written: wr },
              finalExam: exam
            });
            Object.keys(subjectsMap).forEach((subName) => {
              const field = subjectsMap[subName];

              const t1 =
                record.grades.term1[subName] ||
                defaultDetailedGradeObj(0, 0, 0, 0, 0, 0);
              const t1_m1 =
                t1.m1.homework +
                t1.m1.attendance +
                t1.m1.behavior +
                t1.m1.oral +
                t1.m1.written;
              const t1_m2 =
                t1.m2.homework +
                t1.m2.attendance +
                t1.m2.behavior +
                t1.m2.oral +
                t1.m2.written;
              const t1_m3 =
                t1.m3.homework +
                t1.m3.attendance +
                t1.m3.behavior +
                t1.m3.oral +
                t1.m3.written;
              const t1_avg = (t1_m1 + t1_m2 + t1_m3) / 15;
              const t1_total = t1_avg + t1.finalExam;

              const t2 =
                record.grades.term2[subName] ||
                defaultDetailedGradeObj(0, 0, 0, 0, 0, 0);
              const t2_m1 =
                t2.m1.homework +
                t2.m1.attendance +
                t2.m1.behavior +
                t2.m1.oral +
                t2.m1.written;
              const t2_m2 =
                t2.m2.homework +
                t2.m2.attendance +
                t2.m2.behavior +
                t2.m2.oral +
                t2.m2.written;
              const t2_m3 =
                t2.m3.homework +
                t2.m3.attendance +
                t2.m3.behavior +
                t2.m3.oral +
                t2.m3.written;
              const t2_avg = (t2_m1 + t2_m2 + t2_m3) / 15;
              const t2_total = t2_avg + t2.finalExam;

              const yearly = Math.round(t1_total + t2_total);
              updatedRow[field] = yearly;
            });
            return updatedRow;
          }
          return row;
        })
      );

      return updatedList;
    });

    if (token) {
      const foundSub = subjects.find(
        (s) => s.name === secretSubjectInput || s.id === secretSubjectInput
      );
      const subjectId = foundSub ? Number(String(foundSub.id).replace("sub-", "")) : null;

      if (subjectId) {
        try {
          await settingsService.saveDetailedGrade({
            student_id: Number(studentId),
            subject_id: subjectId,
            term: secretTermInput === "term1" ? "1" : "2",
            month: "final",
            final_exam: valNum,
          });
        } catch (err) {
          console.error("Error saving grade via secret code:", err);
          setToastMessage(err.message, "error");
          return false;
        }
      }
    }

    setToastMessage(
      lang === "ar"
        ? `تم رصد الدرجة (${valNum}/30) لمادة ${secretSubjectInput} بنجاح للطالب ذو الرقم السري: ${secretCodeInput}`
        : `Successfully entered grade (${valNum}/30) for subject ${secretSubjectInput} (Secret Code: ${secretCodeInput})`
    );
    setTimeout(() => setToastMessage(""), 4000);
    return true;
  }, [grades, lang, setToastMessage, subjects, setGrades, setDetailedGrades]);

  useEffect(() => {
    if (!isAuthenticated) {
      queryClient.removeQueries({ queryKey: ['examSchedules'] });
      setHasRequestedExamSchedules(false);
      queueMicrotask(() => {
        setSchedules((prev) => (Object.keys(prev).length > 0 ? {} : prev));
        setIsStale((prev) => (!prev ? true : prev));
      });
    }
  }, [isAuthenticated, queryClient]);

  const settingsContextValue = useMemo(() => ({
    schedules,
    setSchedules,
    examSchedules,
    setExamSchedules,
    examSchedulesPagination,
    examSchedulesLoading,
    examSchedulesError,
    refetchExamSchedules,
    isGradesEncrypted,
    setIsGradesEncrypted,
    controlPrefix,
    setControlPrefix,
    controlMultiplier,
    setControlMultiplier,
    controlOffset,
    setControlOffset,
    controlModulo,
    setControlModulo,
    loading,
    fetchWeeklySchedules,
    fetchExamSchedules,
    handlePublishExamSchedule,
    handleDuplicateExamSchedule,
    handleUpdateExamSchedule,
    handleDeleteExamSchedule,
    handleScheduleChange,
    handleCalculateSecretCodes,
    handleEnterGradeBySecretCode,
  }), [
    schedules,
    examSchedules,
    setExamSchedules,
    examSchedulesPagination,
    examSchedulesLoading,
    examSchedulesError,
    refetchExamSchedules,
    isGradesEncrypted,
    controlPrefix,
    controlMultiplier,
    controlOffset,
    controlModulo,
    loading,
    fetchWeeklySchedules,
    fetchExamSchedules,
    handlePublishExamSchedule,
    handleDuplicateExamSchedule,
    handleUpdateExamSchedule,
    handleDeleteExamSchedule,
    handleScheduleChange,
    handleCalculateSecretCodes,
    handleEnterGradeBySecretCode,
  ]);

  return (
    <SettingsContext.Provider value={settingsContextValue}>
      {children}
    </SettingsContext.Provider>
  );
}
