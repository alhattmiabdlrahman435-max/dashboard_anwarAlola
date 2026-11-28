import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";

const AppContext = createContext();

import { dictionary } from "../locales/dictionary";
import { defaultDetailedGradeObj } from "../data/initialData";
import { useAuth } from "../contexts/Auth/useAuth";






import { settingsService } from "../services/settings/settings.service";
import { smsBus } from "../utils/smsBus";
import { queryClient } from "../lib/queryClient";

export const AppProvider = ({ children }) => {
  const [lang, setLang] = useState("ar");
  const [darkMode, setDarkMode] = useState(false);

  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [showNotificationsDropdown, setShowNotificationsDropdown] =
    useState(false);
  const [showProfileDropdown, setShowProfileDropdown] = useState(false);

  // Modal & Printing UI States
  const [selectedGradeStudentId, setSelectedGradeStudentId] = useState(null);
  const [selectedGradeTerm, setSelectedGradeTerm] = useState("term1");
  const [selectedGradeSubject, setSelectedGradeSubject] = useState("الرياضيات");

  // Authentication states
  const { isAuthenticated, currentUser } = useAuth();

  // School core data states
  const [grades, setGrades] = useState([]);

  // New integrated features states
  const [assignments, setAssignments] = useState([]);
  const [detailedGrades, setDetailedGrades] = useState([]);
  const [isStaleControl, setIsStaleControl] = useState(true);
  const [isStaleAssignments, setIsStaleAssignments] = useState(true);
  const [assignmentsPagination, setAssignmentsPagination] = useState({
    total: 0, lastPage: 1, from: 0, to: 0, currentPage: 1, perPage: 20
  });
  const [controlPagination, setControlPagination] = useState({
    total: 0, lastPage: 1, from: 0, to: 0, currentPage: 1, perPage: 20
  });

  const fetchControlGradesRequestRef = useRef(0);
  const fetchAssignmentsRequestRef   = useRef(0);
  const assignmentsAbortRef          = useRef(null);
  // Stable refs to avoid stale-closure deps in fetchAssignments
  const isStaleAssignmentsRef = useRef(true);
  const assignmentsCountRef   = useRef(0);


  // Vice Principals (Supervisors) state
  const [vicePrincipals, setVicePrincipals] = useState([]);

  // Permission helper: check if user has view access to a module
  const hasPermission = useCallback((module) => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;

    // Parents default allowed modules
    if (currentUser.role === 'parent') {
      const allowedModules = ['students', 'schedule', 'scanner', 'absenceRequests', 'assignments', 'examSchedules', 'detailedGrades', 'communications'];
      return allowedModules.includes(module);
    }

    // Teachers default allowed modules
    if (currentUser.role === 'teacher') {
      const allowedModules = ['students', 'parents', 'teachers', 'classes', 'subjects', 'schedule', 'scanner', 'absenceRequests', 'assignments', 'examSchedules', 'detailedGrades', 'teacherReports', 'communications'];
      return allowedModules.includes(module);
    }

    // Preparation Supervisors default allowed modules
    if (currentUser.role === 'preparation_supervisor') {
      const allowedModules = ['students', 'parents', 'classes', 'schedule', 'scanner', 'absenceRequests', 'communications'];
      return allowedModules.includes(module);
    }

    // Supervisors / Vice Principals access via custom JSON permissions
    if (currentUser.role === 'supervisor' || currentUser.role === 'vice_principal') {
      const perms = currentUser.permissions;
      if (!perms) return false;
      if (perms.full_access) return true;
      
      const altKey = module === 'scanner' ? 'attendance'
        : module === 'attendance' ? 'scanner'
        : module === 'detailedGrades' ? 'grades'
        : module === 'grades' ? 'detailedGrades'
        : module === 'teacherReports' ? 'reports'
        : module === 'reports' ? 'teacherReports'
        : module === 'communications' ? 'notifications'
        : module === 'notifications' ? 'communications'
        : module === 'absenceRequests' ? 'absence'
        : module === 'absence' ? 'absenceRequests'
        : null;

      const mp = perms[module] || (altKey ? perms[altKey] : null);
      if (!mp) return false;
      if (Array.isArray(mp) && !mp.actions) return mp.includes('view');
      if (mp.actions) return mp.actions.includes('view');
      return false;
    }

    return false;
  }, [currentUser]);

  // Permission helper: check if user can perform a specific action on a module
  const canAction = useCallback((module, action, classId = null) => {
    if (!currentUser) return false;
    if (currentUser.role === 'admin') return true;

    // Normalize candidate actions for backward compatibility
    const candidateActions = [action];
    if (action === 'approveExcuse') candidateActions.push('approve');
    if (action === 'publish' && (module === 'detailedGrades' || module === 'grades')) candidateActions.push('update');
    if ((action === 'generateSecretCodes' || action === 'enterGrades') && module === 'control') candidateActions.push('update');
    if (action === 'collect' && module === 'finance') {
      candidateActions.push('create');
      candidateActions.push('update');
    }

    // Parent actions
    if (currentUser.role === 'parent') {
      if (module === 'absenceRequests' && ['view', 'create', 'delete'].some(a => candidateActions.includes(a))) return true;
      return candidateActions.includes('view');
    }

    // Teacher actions
    if (currentUser.role === 'teacher') {
      if (module === 'assignments' && ['view', 'create', 'update', 'delete'].some(a => candidateActions.includes(a))) return true;
      if (module === 'teacherReports' && ['view', 'create'].some(a => candidateActions.includes(a))) return true;
      return candidateActions.some(a => ['view', 'update'].includes(a));
    }

    // Preparation Supervisor actions
    if (currentUser.role === 'preparation_supervisor') {
      if (module === 'absenceRequests' && ['view', 'approve', 'reject'].some(a => candidateActions.includes(a))) return true;
      if (module === 'scanner' && ['view', 'create'].some(a => candidateActions.includes(a))) return true;
      return candidateActions.includes('view');
    }

    // Supervisor / Vice Principal actions via permissions JSON
    if (currentUser.role === 'supervisor' || currentUser.role === 'vice_principal') {
      const perms = currentUser.permissions;
      if (!perms) return false;
      if (perms.full_access) return true;

      const altKey = module === 'scanner' ? 'attendance'
        : module === 'attendance' ? 'scanner'
        : module === 'detailedGrades' ? 'grades'
        : module === 'grades' ? 'detailedGrades'
        : module === 'teacherReports' ? 'reports'
        : module === 'reports' ? 'teacherReports'
        : module === 'communications' ? 'notifications'
        : module === 'notifications' ? 'communications'
        : module === 'absenceRequests' ? 'absence'
        : module === 'absence' ? 'absenceRequests'
        : null;

      const mp = perms[module] || (altKey ? perms[altKey] : null);
      if (!mp) return false;

      const assignedActions = Array.isArray(mp) && !mp.actions ? mp : (mp.actions || []);
      const hasAction = candidateActions.some(a => assignedActions.includes(a));
      if (!hasAction) return false;

      // If classId is provided, check if it is within allowed scope
      if (classId !== null && classId !== undefined) {
        const numericClassId = Number(String(classId).replace(/\D/g, ''));
        if (numericClassId > 0) {
          const userClassesArr = Array.isArray(currentUser.classes) ? currentUser.classes : [];
          const permClassesArr = Array.isArray(perms.assigned_classes) ? perms.assigned_classes : [];
          const assignedClassIds = Array.from(new Set([...userClassesArr, ...permClassesArr]))
            .map(id => Number(String(id).replace(/\D/g, '')))
            .filter(id => !isNaN(id) && id > 0);

          if (typeof mp === 'object' && !Array.isArray(mp) && mp.scope) {
            if (mp.scope === 'class' && Array.isArray(mp.scope_ids) && mp.scope_ids.length > 0) {
              const scopeSet = new Set(mp.scope_ids.map(id => Number(String(id).replace(/\D/g, ''))));
              if (!scopeSet.has(numericClassId)) return false;
            }
          } else if (assignedClassIds.length > 0) {
            if (!assignedClassIds.includes(numericClassId)) return false;
          }
        }
      }

      return true;
    }

    return false;
  }, [currentUser]);

  const [toast, setToast] = useState({ message: "", type: "success" });
  const toastMessage = toast.message;
  const toastType = toast.type;
  const toastTimerRef = useRef(null);

  const setToastMessage = useCallback((msg, type = "success") => {
    // Robustly ignore AbortError objects if passed directly
    if (msg && (msg.name === "AbortError" || msg.isCancelled === true)) {
      return;
    }

    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }

    if (!msg) {
      setToast({ message: "", type: "success" });
      return;
    }

    const normalizedMsg = typeof msg === "object" ? (msg.message || "") : String(msg);
    const normalizedType = typeof msg === "object" ? (msg.type || "success") : type;

    setToast({ message: normalizedMsg, type: normalizedType });

    if (normalizedMsg) {
      const isLongOrError = normalizedType === "error" || normalizedMsg.includes("\n") || normalizedMsg.length > 90;
      toastTimerRef.current = setTimeout(() => {
        setToast({ message: "", type: "success" });
        toastTimerRef.current = null;
      }, isLongOrError ? 5000 : 3200);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const [confirmState, setConfirmState] = useState({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: null,
    onCancel: null
  });

  const triggerConfirm = useCallback(({ title, message, type, onConfirm, onCancel }) => {
    setConfirmState({
      isOpen: true,
      title: title || (lang === 'ar' ? 'تأكيد الإجراء' : 'Confirm Action'),
      message,
      type: type || 'danger',
      onConfirm: () => {
        if (onConfirm) onConfirm();
        setConfirmState(prev => ({ ...prev, isOpen: false }));
      },
      onCancel: () => {
        if (onCancel) onCancel();
        setConfirmState(prev => ({ ...prev, isOpen: false }));
      }
    });
  }, [lang, setConfirmState]);
  // Gate Scanner Simulator states



  const t = dictionary[lang];





  const fetchControlGrades = useCallback((arg) => {
    const isForce = arg === true;
    const isQueryString = typeof arg === 'string';
    const qs = isQueryString ? arg : '';

    if (!isForce && !isQueryString && !isStaleControl && grades.length > 0) {
      return;
    }
    const reqId = ++fetchControlGradesRequestRef.current;
    settingsService.getGradesControl(qs)
      .then((data) => {
        // Guard: ignore response if user has logged out
        if (!localStorage.getItem('auth_token')) return;
        if (reqId !== fetchControlGradesRequestRef.current) return;
        if (data.success) {
          const mapped = data.control_grades.map((g) => ({
            studentId: Number(g.student_id),
            name: g.student ? g.student.name_ar : "",
            nameEn: g.student ? g.student.name_en : "",
            secretCode: g.secret_code || "",
            class_name_ar: g.class_name_ar || "",
            class_name_en: g.class_name_en || "",
            math: g.math !== null ? Number(g.math) : null,
            science: g.science !== null ? Number(g.science) : null,
            arabic: g.arabic !== null ? Number(g.arabic) : null,
            english: g.english !== null ? Number(g.english) : null,
          }));
          setGrades(mapped);
          setControlPagination({
            total: data.total || 0,
            lastPage: data.last_page || 1,
            currentPage: data.current_page || 1,
            perPage: data.per_page || 20,
            from: (data.current_page - 1) * data.per_page + 1,
            to: Math.min(data.current_page * data.per_page, data.total || 0)
          });
          setIsStaleControl(false);
        }
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        if (reqId === fetchControlGradesRequestRef.current) {
          console.error("Error fetching control grades:", err);
          setToastMessage(err.message, "error");
        }
      });
  }, [isStaleControl, grades.length, setGrades, setControlPagination]);

  const fetchAssignments = useCallback((arg) => {
    const isForce       = arg === true;
    const isQueryString = typeof arg === 'string';
    const queryString   = isQueryString ? arg : '?page=1&per_page=20';

    // Use stable refs — no re-creation when assignments change
    if (!isForce && !isQueryString && !isStaleAssignmentsRef.current && assignmentsCountRef.current > 0) return;

    if (assignmentsAbortRef.current) assignmentsAbortRef.current.abort();
    const controller = new AbortController();
    assignmentsAbortRef.current = controller;

    const reqId = ++fetchAssignmentsRequestRef.current;
    settingsService.getAssignments(queryString)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (reqId !== fetchAssignmentsRequestRef.current) return;
        if (!localStorage.getItem('auth_token')) return;
        if (data.success) {
          const rawList = data.assignments || data.data || [];
          const mapped = rawList.map((ass) => {
            const classObj   = ass.school_class || {};
            const subjObj    = ass.subject      || {};
            const teacherObj = ass.teacher      || {};
            const subs = (ass.submissions || []).map((sub) => {
              let status = 'notSubmitted';
              if (sub.status === 'submitted')      status = 'submitted';
              else if (sub.status === 'submitted_late') status = 'submittedLate';
              else if (sub.status === 'not_submitted')  status = 'notSubmitted';
              return {
                studentId:   Number(sub.student_id),
                studentName: sub.student ? sub.student.name_ar : '',
                status,
                teacherNote: sub.teacher_note || '',
              };
            });
            return {
              id:            ass.id,
              grade:         classObj.grade_ar   || '',
              section:       classObj.section_ar || '',
              subjectName:   subjObj.name_ar     || '',
              subjectNameEn: subjObj.name_en     || '',
              teacherName:   teacherObj.name_ar  || teacherObj.name_en || '',
              teacherNameEn: teacherObj.name_en  || teacherObj.name_ar || '',
              teacherId:     teacherObj.id       || null,
              title:         ass.title,
              content:       ass.content         || '',
              dateCreated:   ass.date_created    || (ass.created_at ? ass.created_at.split('T')[0] : ''),
              // وقت إرسال المعلم للواجب بالتوقيت المحلي (created_at يصل بتوقيت UTC)
              sentAt:        ass.created_at      || null,
              // عدّله المعلم بعد إرساله
              editedAt:      ass.edited_at       || null,
              dueDate:       ass.due_date,
              attachments:   Array.isArray(ass.attachment_urls) && ass.attachment_urls.length
                               ? ass.attachment_urls
                               : (ass.attachment_url ? [ass.attachment_url] : []),
              receiptStatus: ass.receipt_status || 'sent',
              deliveredCount: Number(ass.delivered_count ?? 0),
              readCount:     Number(ass.read_count ?? 0),
              submissions:   subs,
            };
          });
          // Update stable refs first
          isStaleAssignmentsRef.current = false;
          assignmentsCountRef.current   = mapped.length;
          setAssignments(mapped);
          setIsStaleAssignments(false);

          const pg = data.pagination || data.meta || {};
          setAssignmentsPagination({
            total:       pg.total        ?? data.total        ?? mapped.length,
            lastPage:    pg.last_page    ?? data.last_page    ?? 1,
            from:        pg.from         ?? data.from         ?? 1,
            to:          pg.to           ?? data.to           ?? mapped.length,
            currentPage: pg.current_page ?? data.current_page ?? 1,
            perPage:     pg.per_page     ?? data.per_page     ?? mapped.length,
          });
        }
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        if (reqId !== fetchAssignmentsRequestRef.current) return;
        console.error('Error fetching assignments:', err);
        setToastMessage(err.message, 'error');
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);  // ← stable: refs keep state without re-creating the function

  useEffect(() => {
    if (!isAuthenticated) {
      setGrades([]);
      setAssignments([]);
      setDetailedGrades([]);
      queryClient.removeQueries({ queryKey: ['classGrades'] });
      setIsStaleControl(true);
      setIsStaleAssignments(true);
      // Reset stable refs on logout
      isStaleAssignmentsRef.current = true;
      assignmentsCountRef.current   = 0;
    }
  }, [isAuthenticated]);

  // Load detailed grades dynamically for the selected student
  useEffect(() => {
    let active = true;
    const token = localStorage.getItem("auth_token");
    if (token && selectedGradeStudentId) {
      settingsService.getDetailedGrades(selectedGradeStudentId)
        .then((data) => {
          if (!active) return;
          if (data.success) {
            const gradesMap = {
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
            };

            (Array.isArray(data.grades) ? data.grades : []).forEach((g) => {
              const termKey = g.term; // 'term1' or 'term2'
              const subjName = g.subject ? g.subject.name_ar : null;
              if (subjName && gradesMap[termKey]) {
                if (!gradesMap[termKey][subjName]) {
                  gradesMap[termKey][subjName] = defaultDetailedGradeObj(0, 0, 0, 0, 0, 0);
                }
                const monthKey = g.month; // 'm1', 'm2', 'm3', or 'final'
                if (monthKey === 'final') {
                  const hasFinalVal = g.final_exam !== undefined && g.final_exam !== null;
                  gradesMap[termKey][subjName].finalExam = hasFinalVal ? Number(g.final_exam) : null;
                  gradesMap[termKey][subjName].final_recorded = hasFinalVal;
                  if (g.coursework !== undefined && g.coursework !== null) {
                    gradesMap[termKey][subjName].coursework = Number(g.coursework);
                  }
                } else if (gradesMap[termKey][subjName][monthKey]) {
                  gradesMap[termKey][subjName][monthKey] = {
                    homework: Number(g.hw_grade) || 0,
                    attendance: Number(g.att_grade) || 0,
                    behavior: Number(g.beh_grade) || 0,
                    oral: Number(g.oral_grade) || 0,
                    written: Number(g.wrt_grade) || 0,
                  };
                  gradesMap[termKey][subjName][`${monthKey}_recorded`] = true;
                }
              }
            });

            setDetailedGrades((prev) => {
              const existing = prev.find((item) => Number(item.studentId) === Number(selectedGradeStudentId));
              const mergedGrades = existing?.grades
                ? {
                    term1: { ...(existing.grades.term1 || {}), ...gradesMap.term1 },
                    term2: { ...(existing.grades.term2 || {}), ...gradesMap.term2 },
                  }
                : gradesMap;
              const filtered = prev.filter((item) => Number(item.studentId) !== Number(selectedGradeStudentId));
              return [
                ...filtered,
                {
                  studentId: Number(selectedGradeStudentId),
                  studentName: existing?.studentName || "",
                  grades: mergedGrades,
                },
              ];
            });
          }
        })
        .catch((err) => console.error("Error fetching detailed grades:", err));
    }
    return () => {
      active = false;
    };
  }, [selectedGradeStudentId, isAuthenticated]);

  // Set html page direction
  useEffect(() => {
    document.body.setAttribute("dir", lang === "ar" ? "rtl" : "ltr");
  }, [lang]);

  // Set dark mode HTML class
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  }, [darkMode]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (
        showNotificationsDropdown &&
        !e.target.closest(".notifications-dropdown-container") &&
        !e.target.closest(".notifications-btn")
      ) {
        setShowNotificationsDropdown(false);
      }
      if (
        showProfileDropdown &&
        !e.target.closest(".profile-dropdown-container") &&
        !e.target.closest(".profile-btn")
      ) {
        setShowProfileDropdown(false);
      }
    };
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, [showNotificationsDropdown, showProfileDropdown]);

  // Render photo utility helper
  const renderAvatar = useCallback((photo, defaultEmoji, customStyle = {}) => {
    if (photo && typeof photo === "string") {
      const resolvedPhoto = photo.trim();
      const isImageUrl = 
        resolvedPhoto.startsWith("data:") ||
        resolvedPhoto.startsWith("http") ||
        resolvedPhoto.startsWith("/") ||
        resolvedPhoto.includes("/uploads/") ||
        resolvedPhoto.includes("/avatars/") ||
        /\.(jpg|jpeg|png|gif|webp|svg)/i.test(resolvedPhoto);

      if (isImageUrl) {
        let finalSrc = resolvedPhoto;
        if (resolvedPhoto.includes("/uploads/") && !resolvedPhoto.startsWith("http")) {
          const index = resolvedPhoto.indexOf("/uploads/");
          finalSrc = resolvedPhoto.substring(index);
        }
        const width = customStyle.width || "32px";
        const height = customStyle.height || "32px";
        return (
          <img
            src={finalSrc}
            alt="Avatar"
            onError={(e) => {
              e.currentTarget.onerror = null;
              e.currentTarget.style.display = "none";
            }}
            style={{
              width,
              height,
              borderRadius: "50%",
              objectFit: "cover",
              verticalAlign: "middle",
              marginInlineEnd: customStyle.marginInlineEnd !== undefined ? customStyle.marginInlineEnd : "8px",
              ...customStyle,
            }}
          />
        );
      }
    }
    return (
      <span
        style={{
          fontSize: customStyle.fontSize || "18px",
          marginInlineEnd: customStyle.marginInlineEnd !== undefined ? customStyle.marginInlineEnd : "8px",
          verticalAlign: "middle",
          ...customStyle,
        }}
      >
        {(!photo || photo.includes('/')) ? defaultEmoji : photo}
      </span>
    );
  }, []);

  const handleAddAssignmentAction = useCallback((newAssignment, matchingTeacherId, students) => {
    setAssignments((prev) => [newAssignment, ...prev]);

    setToastMessage(t.assignmentSuccessToast);
    setTimeout(() => setToastMessage(""), 3000);

    const classStudents = students.filter(
      (s) =>
        s.grade === newAssignment.grade && s.section === newAssignment.section,
    );
    classStudents.forEach((student) => {
      const smsText =
        lang === "ar"
          ? `تم نشر واجب جديد للمادة ${newAssignment.subjectName}: "${newAssignment.title}". موعد التسليم: ${newAssignment.dueDate}. رياض و مدارس انوار العلى.`
          : `New homework assignment published for ${newAssignment.subjectName}: "${newAssignment.title}". Due: ${newAssignment.dueDate}. Riyadh & Anwar Al-Ola.`;
      smsBus.emit((logs) => [
        {
          id: Date.now() + Math.random(),
          studentId: student.id,
          recipient: student.phone,
          text: smsText,
          time: "14:30",
          type: "present",
        },
        ...logs,
      ]);
    });
  }, [lang, t, setToastMessage]);

  const handleUpdateSubmissionStatusAction = useCallback((
    assignmentId,
    studentId,
    newStatus,
    note,
    students,
  ) => {
    setAssignments((prev) =>
      prev.map((assign) => {
        if (assign.id === assignmentId) {
          const updatedSubs = assign.submissions.map((sub) => {
            if (sub.studentId === studentId) {
              return { ...sub, status: newStatus, teacherNote: note };
            }
            return sub;
            });
          const exists = assign.submissions.some(
            (sub) => sub.studentId === studentId,
          );
          if (!exists) {
            const student = students.find((s) => s.id === studentId);
            updatedSubs.push({
              studentId,
              studentName: student ? student.name : "",
              status: newStatus,
              teacherNote: note,
            });
          }
          return { ...assign, submissions: updatedSubs };
        }
        return assign;
      }),
    );
  }, []);

  const handleDeleteAssignmentAction = useCallback((assignmentId) => {
    const token = localStorage.getItem("auth_token");

    if (token) {
      return settingsService.deleteAssignment(assignmentId)
        .then((data) => {
          if (data.success) {
            setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
            setToastMessage(lang === "ar" ? "تم حذف الواجب بنجاح." : "Assignment deleted successfully.");
            setTimeout(() => setToastMessage(""), 3000);
            return { success: true };
          } else {
            setToastMessage(lang === "ar" ? `فشل الحذف: ${data.message}` : `Delete failed: ${data.message}`);
            setTimeout(() => setToastMessage(""), 4000);
            return { success: false };
          }
        })
        .catch((err) => {
          console.error("Error deleting assignment:", err);
          setToastMessage(lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`);
          setTimeout(() => setToastMessage(""), 4000);
          return { success: false };
        });
    } else {
      setAssignments((prev) => prev.filter((a) => a.id !== assignmentId));
      setToastMessage(lang === "ar" ? "تم حذف الواجب بنجاح." : "Assignment deleted successfully.");
      setTimeout(() => setToastMessage(""), 3000);
      return Promise.resolve({ success: true });
    }
  }, [lang, setToastMessage]);

  const handleDeleteAllAssignmentsAction = useCallback(() => {
    const token = localStorage.getItem("auth_token");

    if (token) {
      return settingsService.deleteAllAssignments()
        .then((data) => {
          if (data.success) {
            setAssignments([]);
            setToastMessage(lang === "ar" ? "تم حذف جميع الواجبات بنجاح." : "All assignments deleted successfully.");
            setTimeout(() => setToastMessage(""), 3000);
            return { success: true };
          } else {
            setToastMessage(lang === "ar" ? `فشل الحذف: ${data.message}` : `Delete failed: ${data.message}`);
            setTimeout(() => setToastMessage(""), 4000);
            return { success: false };
          }
        })
        .catch((err) => {
          console.error("Error deleting all assignments:", err);
          setToastMessage(lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`);
          setTimeout(() => setToastMessage(""), 4000);
          return { success: false };
        });
    } else {
      setAssignments([]);
      setToastMessage(lang === "ar" ? "تم حذف جميع الواجبات بنجاح." : "All assignments deleted successfully.");
      setTimeout(() => setToastMessage(""), 3000);
      return Promise.resolve({ success: true });
    }
  }, [lang, setToastMessage]);

  const getStudentDetailedGrades = useCallback((studentId, subject, term) => {
    const numId = Number(studentId);
    const record = detailedGrades.find(
      (r) => r.studentId === studentId || (!Number.isNaN(numId) && Number(r.studentId) === numId)
    );
    if (!record || !record.grades[term] || !record.grades[term][subject]) {
      return defaultDetailedGradeObj(0, 0, 0, 0, 0, 0);
    }
    return record.grades[term][subject];
  }, [detailedGrades]);

  const [bulkSaveStatus, setBulkSaveStatus] = useState({
    state: "idle", // 'idle' | 'saving' | 'saved' | 'error'
    total: 0,
    succeeded: 0,
    failed: 0,
    failedItems: [],
    message: "",
  });
  const bulkQueueRef = useRef(Promise.resolve());
  const [pendingGradeUpdates, setPendingGradeUpdates] = useState([]);
  const pendingGradeUpdatesRef = useRef([]);
  pendingGradeUpdatesRef.current = pendingGradeUpdates;
  const detailedGradesRef = useRef(detailedGrades);
  detailedGradesRef.current = detailedGrades;

  const clearBulkSaveStatusAction = useCallback(() => {
    setBulkSaveStatus({ state: "idle", total: 0, succeeded: 0, failed: 0, failedItems: [], message: "" });
  }, []);

  useEffect(() => {
    if (bulkSaveStatus.state !== "saved") return;
    const timer = setTimeout(() => {
      setBulkSaveStatus({ state: "idle", total: 0, succeeded: 0, failed: 0, failedItems: [], message: "" });
    }, 4000);
    return () => clearTimeout(timer);
  }, [bulkSaveStatus.state]);

  const handleDetailedGradeChangeAction = useCallback((
    studentId,
    subject,
    term,
    monthKey,
    field,
    rawNum,
    students,
    subjects,
  ) => {
    const token = localStorage.getItem("auth_token");
    const isDescriptiveField = monthKey === "descriptiveGrade" || field === "descriptiveGrade";
    const descVal = isDescriptiveField
      ? (rawNum === null || rawNum === undefined || String(rawNum).trim() === "" ? null : String(rawNum).trim())
      : null;
    const num = isDescriptiveField ? 0 : (rawNum === "" ? 0 : (parseFloat(rawNum) || 0));

    setDetailedGrades((prev) => {
      let studentRecord = prev.find((r) => r.studentId === studentId);
      if (!studentRecord) {
        const student = (students || []).find((s) => s.id === studentId);
        studentRecord = {
          studentId,
          studentName: student ? student.name : "",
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

      return prev.map((r) => {
        if (r.studentId === studentId) {
          const updatedGrades = { ...r.grades };
          const termGrades = { ...(updatedGrades[term] || {}) };
          const subjectGrades = termGrades[subject] 
            ? { ...termGrades[subject] } 
            : defaultDetailedGradeObj(0, 0, 0, 0, 0, 0);

          if (isDescriptiveField) {
            subjectGrades.descriptiveGrade = descVal;
          } else if (monthKey === "finalExam") {
            subjectGrades.finalExam = num;
            subjectGrades.final_recorded = true;
          } else if (monthKey === "coursework") {
            subjectGrades.coursework = num;
            subjectGrades.final_recorded = true;
          } else {
            subjectGrades[monthKey] = {
              ...(subjectGrades[monthKey] || { homework: 0, attendance: 0, behavior: 0, oral: 0, written: 0 }),
              [field]: num,
            };
            subjectGrades[`${monthKey}_recorded`] = true;
          }

          termGrades[subject] = subjectGrades;
          updatedGrades[term] = termGrades;
          return { ...r, grades: updatedGrades };
        }
        return r;
      });
    });

    if (token && subjects) {
      const foundSub = subjects.find((s) => 
        s.name === subject || 
        s.name_ar === subject || 
        s.nameEn === subject || 
        s.name_en === subject || 
        s.id === subject || 
        String(s.id).replace("sub-", "") === String(subject).replace("sub-", "")
      );
      const subjectId = foundSub ? Number(String(foundSub.id).replace("sub-", "")) : null;

      if (subjectId) {
        setDetailedGrades((currentDetailed) => {
          const rec = currentDetailed.find((r) => r.studentId === studentId);
          if (rec && rec.grades[term] && rec.grades[term][subject]) {
            const subjGrades = rec.grades[term][subject];

            const reqBody = {
              student_id: Number(studentId),
              subject_id: subjectId,
              term: term === "term1" ? "1" : "2",
              month: (isDescriptiveField || monthKey === "finalExam" || monthKey === "coursework") ? "final" : monthKey,
            };

            if (isDescriptiveField) {
              reqBody.descriptive_grade = subjGrades.descriptiveGrade ?? null;
            } else if (monthKey === "finalExam") {
              reqBody.final_exam = subjGrades.finalExam;
            } else if (monthKey === "coursework") {
              reqBody.coursework = subjGrades.coursework;
            } else {
              const mObj = subjGrades[monthKey] || {};
              reqBody.hw_grade = mObj.homework ?? 0;
              reqBody.att_grade = mObj.attendance ?? 0;
              reqBody.beh_grade = mObj.behavior ?? 0;
              reqBody.oral_grade = mObj.oral ?? 0;
              reqBody.wrt_grade = mObj.written ?? 0;
            }

            settingsService.saveDetailedGrade(reqBody)
              .then((data) => {
                if (!data.success) {
                  console.error("Failed to save grade:", data.message);
                }
              })
              .catch((err) => console.error("Error saving grade:", err));
          }
          return currentDetailed;
        });
      }
    }
  }, [setDetailedGrades]);

  const sendBulkPayloadItems = useCallback(async (payloadEntries) => {
    const CHUNK_SIZE = 200;
    let totalSucceeded = 0;
    const failedItems = [];

    for (let i = 0; i < payloadEntries.length; i += CHUNK_SIZE) {
      const chunkEntries = payloadEntries.slice(i, i + CHUNK_SIZE);
      const chunkPayloads = chunkEntries.map((e) => e.payload);
      try {
        const res = await settingsService.saveDetailedGradesBulk(chunkPayloads);
        const results = Array.isArray(res?.results) ? res.results : [];
        if (results.length > 0) {
          results.forEach((r, idx) => {
            const entry = chunkEntries[r.index ?? idx];
            if (r.success) {
              totalSucceeded++;
            } else if (entry) {
              failedItems.push({
                ...entry,
                errorMessage: r.message || "تعذر حفظ الدرجة",
              });
            }
          });
        } else if (res?.success) {
          totalSucceeded += chunkEntries.length;
        } else {
          chunkEntries.forEach((entry) => {
            failedItems.push({ ...entry, errorMessage: res?.message || "فشل الحفظ الجماعي" });
          });
        }
      } catch (err) {
        const errMsg = err?.response?.data?.message || err?.message || "خطأ في الاتصال بالخادم";
        chunkEntries.forEach((entry) => {
          failedItems.push({ ...entry, errorMessage: errMsg });
        });
      }
    }

    return { totalSucceeded, failedItems };
  }, []);

  const bulkSaveGradesAction = useCallback((updates, students, subjects) => {
    if (!Array.isArray(updates) || updates.length === 0) return Promise.resolve();

    // 1. Merge all updates into a clean map & apply optimistically to detailedGrades state
    const mergedState = [...(detailedGradesRef.current || [])];
    const findSubjectId = (subject) => {
      const foundSub = (subjects || []).find((s) =>
        s.name === subject ||
        s.name_ar === subject ||
        s.nameEn === subject ||
        s.name_en === subject ||
        s.id === subject ||
        String(s.id).replace("sub-", "") === String(subject).replace("sub-", "")
      );
      return foundSub ? Number(String(foundSub.id).replace("sub-", "")) : null;
    };

    const groupedPayloads = new Map();

    updates.forEach((u) => {
      const { studentId, subject, term, monthKey, field, value } = u;
      const isDesc = monthKey === "descriptiveGrade" || field === "descriptiveGrade";
      const num = isDesc ? 0 : (value === "" ? 0 : (parseFloat(value) || 0));
      const descVal = isDesc
        ? (value === null || value === undefined || String(value).trim() === "" ? null : String(value).trim())
        : null;

      let idx = mergedState.findIndex((r) => r.studentId === studentId);
      const stObj = (students || []).find((s) => s.id === studentId);
      if (idx === -1) {
        mergedState.push({
          studentId,
          studentName: stObj ? (stObj.name || stObj.name_ar || "") : "",
          grades: { term1: {}, term2: {} },
        });
        idx = mergedState.length - 1;
      }

      const rec = { ...mergedState[idx] };
      const updatedGrades = { ...(rec.grades || {}) };
      const termGrades = { ...(updatedGrades[term] || {}) };
      const subjGrades = termGrades[subject]
        ? { ...termGrades[subject] }
        : defaultDetailedGradeObj(0, 0, 0, 0, 0, 0);

      if (isDesc) {
        subjGrades.descriptiveGrade = descVal;
      } else if (monthKey === "finalExam") {
        subjGrades.finalExam = num;
        subjGrades.final_recorded = true;
      } else if (monthKey === "coursework") {
        subjGrades.coursework = num;
        subjGrades.final_recorded = true;
      } else {
        subjGrades[monthKey] = {
          ...(subjGrades[monthKey] || { homework: 0, attendance: 0, behavior: 0, oral: 0, written: 0 }),
          [field]: num,
        };
        subjGrades[`${monthKey}_recorded`] = true;
      }

      termGrades[subject] = subjGrades;
      updatedGrades[term] = termGrades;
      rec.grades = updatedGrades;
      mergedState[idx] = rec;

      const subjectId = findSubjectId(subject);
      if (!subjectId) return;

      const apiMonth = (isDesc || monthKey === "finalExam" || monthKey === "coursework") ? "final" : monthKey;
      const groupKey = `${studentId}::${subjectId}::${term}::${apiMonth}`;

      const reqBody = {
        student_id: Number(studentId),
        subject_id: subjectId,
        term: term === "term1" ? "1" : "2",
        month: apiMonth,
      };
      if (isDesc) {
        reqBody.descriptive_grade = subjGrades.descriptiveGrade ?? null;
      } else if (monthKey === "finalExam") {
        reqBody.final_exam = subjGrades.finalExam;
      } else if (monthKey === "coursework") {
        reqBody.coursework = subjGrades.coursework;
      } else {
        const mObj = subjGrades[monthKey] || {};
        reqBody.hw_grade = mObj.homework ?? 0;
        reqBody.att_grade = mObj.attendance ?? 0;
        reqBody.beh_grade = mObj.behavior ?? 0;
        reqBody.oral_grade = mObj.oral ?? 0;
        reqBody.wrt_grade = mObj.written ?? 0;
      }

      groupedPayloads.set(groupKey, {
        studentName: stObj ? (stObj.name || stObj.name_ar || `#${studentId}`) : `#${studentId}`,
        subject,
        term,
        monthKey,
        payload: reqBody,
      });
    });

    setDetailedGrades(mergedState);

    const token = localStorage.getItem("auth_token");
    const entries = Array.from(groupedPayloads.values());
    if (!token || entries.length === 0) {
      return Promise.resolve({ success: true, total: 0, failed: 0 });
    }

    // 2. Serialize bulk requests via queue to prevent concurrent conflicts
    bulkQueueRef.current = bulkQueueRef.current.then(async () => {
      setBulkSaveStatus({
        state: "saving",
        total: entries.length,
        succeeded: 0,
        failed: 0,
        failedItems: [],
        message: `جارٍ حفظ ${entries.length} سجل درجة في قاعدة البيانات...`,
      });

      const { totalSucceeded, failedItems } = await sendBulkPayloadItems(entries);
      if (failedItems.length === 0) {
        setBulkSaveStatus({
          state: "saved",
          total: entries.length,
          succeeded: totalSucceeded,
          failed: 0,
          failedItems: [],
          message: `✅ تم حفظ جميع الدرجات بنجاح (${totalSucceeded} سجل).`,
        });
      } else {
        setBulkSaveStatus({
          state: "error",
          total: entries.length,
          succeeded: totalSucceeded,
          failed: failedItems.length,
          failedItems,
          message: `⚠️ تم حفظ ${totalSucceeded} سجل، وفشل حفظ ${failedItems.length} سجل.`,
        });
      }
      return { success: failedItems.length === 0, total: entries.length, succeeded: totalSucceeded, failed: failedItems.length };
    });

    return bulkQueueRef.current;
  }, [setDetailedGrades, sendBulkPayloadItems]);

  const stageGradesLocalAction = useCallback((updates, students) => {
    if (!Array.isArray(updates) || updates.length === 0) return;

    setDetailedGrades((prev) => {
      const merged = [...(prev || [])];
      updates.forEach((u) => {
        const { studentId, subject, term, monthKey, field, value } = u;
        const isDesc = monthKey === "descriptiveGrade" || field === "descriptiveGrade";
        const num = isDesc ? 0 : (value === "" ? 0 : (parseFloat(value) || 0));
        const descVal = isDesc
          ? (value === null || value === undefined || String(value).trim() === "" ? null : String(value).trim())
          : null;

        let idx = merged.findIndex((r) => r.studentId === studentId);
        const stObj = (students || []).find((s) => s.id === studentId);
        if (idx === -1) {
          merged.push({
            studentId,
            studentName: stObj ? stObj.name : "",
            grades: { term1: {}, term2: {} },
          });
          idx = merged.length - 1;
        }
        const record = { ...merged[idx] };
        const updatedGrades = { ...(record.grades || {}) };
        const termGrades = { ...(updatedGrades[term] || {}) };
        const subjectGrades = termGrades[subject]
          ? { ...termGrades[subject] }
          : defaultDetailedGradeObj(0, 0, 0, 0, 0, 0);

        if (isDesc) {
          subjectGrades.descriptiveGrade = descVal;
        } else if (monthKey === "finalExam") {
          subjectGrades.finalExam = num;
        } else {
          subjectGrades[monthKey] = {
            ...(subjectGrades[monthKey] || { homework: 0, attendance: 0, behavior: 0, oral: 0, written: 0 }),
            [field]: num,
          };
        }
        termGrades[subject] = subjectGrades;
        updatedGrades[term] = termGrades;
        record.grades = updatedGrades;
        merged[idx] = record;
      });
      return merged;
    });

    setPendingGradeUpdates((prev) => {
      const map = new Map();
      prev.forEach((u) => map.set(`${u.studentId}|${u.subject}|${u.term}|${u.monthKey}|${u.field}`, u));
      updates.forEach((u) => map.set(`${u.studentId}|${u.subject}|${u.term}|${u.monthKey}|${u.field}`, u));
      return Array.from(map.values());
    });
  }, [setDetailedGrades]);

  const commitPendingGradesAction = useCallback(async (students, subjects) => {
    const items = pendingGradeUpdatesRef.current || [];
    if (items.length === 0) return { success: true, total: 0, succeeded: 0, failed: 0 };
    const res = await bulkSaveGradesAction(items, students, subjects);
    if (res?.success) {
      setPendingGradeUpdates([]);
    }
    return res;
  }, [bulkSaveGradesAction]);

  const clearPendingGradesAction = useCallback(() => {
    setPendingGradeUpdates([]);
  }, []);

  const retryFailedBulkGradesAction = useCallback(() => {
    const failedToRetry = bulkSaveStatus.failedItems || [];
    if (failedToRetry.length === 0) return Promise.resolve();

    bulkQueueRef.current = bulkQueueRef.current.then(async () => {
      setBulkSaveStatus((prev) => ({
        ...prev,
        state: "saving",
        message: `⏳ جارٍ إعادة محاولة حفظ ${failedToRetry.length} سجل...`,
      }));
      const { totalSucceeded, failedItems } = await sendBulkPayloadItems(failedToRetry);
      if (failedItems.length === 0) {
        setBulkSaveStatus({
          state: "saved",
          total: failedToRetry.length,
          succeeded: totalSucceeded,
          failed: 0,
          failedItems: [],
          message: `✅ تمت إعادة المحاولة وحفظ جميع السجلات المتبقية (${totalSucceeded}) بنجاح.`,
        });
      } else {
        setBulkSaveStatus({
          state: "error",
          total: failedToRetry.length,
          succeeded: totalSucceeded,
          failed: failedItems.length,
          failedItems,
          message: `⚠️ لا يزال هناك ${failedItems.length} سجل فشل حفظه.`,
        });
      }
    });

    return bulkQueueRef.current;
  }, [bulkSaveStatus.failedItems, sendBulkPayloadItems]);

  const syncGeneralGradesAction = useCallback((studentId) => {
    const record = detailedGrades.find((r) => r.studentId === studentId);
    if (!record) return;

    const subjectsMap = {
      الرياضيات: "math",
      العلوم: "science",
      "اللغة العربية": "arabic",
      "اللغة الإنجليزية": "english",
    };

    setGrades((prev) =>
      prev.map((row) => {
        if (row.studentId === studentId) {
          const updatedRow = { ...row };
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
      }),
    );
  }, [detailedGrades, setGrades]);

  const handleGradeCellChangeAction = useCallback((studentId, subject, val) => {
    const num = val === '' ? 0 : Math.min(100, Math.max(0, parseInt(val) || 0));
    setGrades(prev => prev.map(row => {
      if (row.studentId === studentId) {
        return { ...row, [subject]: num };
      }
      return row;
    }));
  }, [setGrades]);

  const fetchClassGrades = useCallback((classId, force = false) => {
    const token = localStorage.getItem("auth_token");
    if (!token || !classId) return Promise.resolve([]);
    const numericId = String(classId).replace("class-", "");
    const academicYearId = localStorage.getItem("selected_academic_year_id") || "default";
    const queryKey = ['classGrades', academicYearId, numericId];

    const fetcher = async () => {
      const data = await settingsService.getClassGrades(numericId);
      if (data.success && Array.isArray(data.students)) {
        return data.students.map(s => ({
          studentId: Number(s.studentId),
          studentName: s.studentName || "",
          grades: s.grades || {},
        }));
      }
      return [];
    };

    const promise = force
      ? queryClient.fetchQuery({ queryKey, queryFn: fetcher })
      : queryClient.ensureQueryData({ queryKey, queryFn: fetcher, staleTime: 60 * 1000 });

    return promise
      .then((mappedStudents) => {
        if (mappedStudents.length > 0) {
          setDetailedGrades((prev) => {
            const incomingIds = new Set(mappedStudents.map(s => Number(s.studentId)));
            const filtered = prev.filter(r => !incomingIds.has(Number(r.studentId)));
            return [
              ...filtered,
              ...mappedStudents
            ];
          });
        }
        return mappedStudents;
      })
      .catch((err) => {
        console.error("Error fetching class grades:", err);
        return [];
      });
  }, [setDetailedGrades]);


  const appContextValue = useMemo(() => ({
    lang,
    setLang,
    t,
    darkMode,
    setDarkMode,
    isSidebarCollapsed,
    setIsSidebarCollapsed,
    isMobileMenuOpen,
    setIsMobileMenuOpen,
    showProfileDropdown,
    setShowProfileDropdown,

    grades,
    setGrades,
    assignments,
    setAssignments,
    assignmentsPagination,
    detailedGrades,
    setDetailedGrades,
    fetchClassGrades,

    toastMessage,
    toastType,
    setToastMessage,
    confirmState,
    triggerConfirm,
    renderAvatar,
    // Actions
    handleAddAssignment: handleAddAssignmentAction,
    handleUpdateSubmissionStatus: handleUpdateSubmissionStatusAction,
    getStudentDetailedGrades,
    handleDetailedGradeChange: handleDetailedGradeChangeAction,
    bulkSaveStatus,
    bulkSaveGrades: bulkSaveGradesAction,
    pendingGradeUpdates,
    stageGradesLocal: stageGradesLocalAction,
    commitPendingGrades: commitPendingGradesAction,
    clearPendingGrades: clearPendingGradesAction,
    retryFailedBulkGrades: retryFailedBulkGradesAction,
    clearBulkSaveStatus: clearBulkSaveStatusAction,
    syncGeneralGrades: syncGeneralGradesAction,
    handleDeleteAssignment: handleDeleteAssignmentAction,
    handleDeleteAllAssignments: handleDeleteAllAssignmentsAction,
    handleGradeCellChange: handleGradeCellChangeAction,
    selectedGradeStudentId,
    setSelectedGradeStudentId,
    selectedGradeTerm,
    setSelectedGradeTerm,
    selectedGradeSubject,
    setSelectedGradeSubject,
    // Vice Principals & Permissions
    vicePrincipals,
    setVicePrincipals,
    hasPermission,
    canAction,
    // Refresh functions
    fetchControlGrades,
    fetchAssignments,
    controlPagination,
    setControlPagination,
  }), [
    lang,
    t,
    darkMode,
    isSidebarCollapsed,
    isMobileMenuOpen,
    showProfileDropdown,
    grades,
    assignments,
    assignmentsPagination,
    controlPagination,
    setControlPagination,
    detailedGrades,
    fetchClassGrades,
    toastMessage,
    toastType,
    setToastMessage,
    confirmState,
    triggerConfirm,
    renderAvatar,
    handleAddAssignmentAction,
    handleUpdateSubmissionStatusAction,
    getStudentDetailedGrades,
    handleDetailedGradeChangeAction,
    bulkSaveStatus,
    bulkSaveGradesAction,
    pendingGradeUpdates,
    stageGradesLocalAction,
    commitPendingGradesAction,
    clearPendingGradesAction,
    retryFailedBulkGradesAction,
    clearBulkSaveStatusAction,
    syncGeneralGradesAction,
    handleDeleteAssignmentAction,
    handleDeleteAllAssignmentsAction,
    handleGradeCellChangeAction,
    selectedGradeStudentId,
    selectedGradeTerm,
    selectedGradeSubject,
    vicePrincipals,
    hasPermission,
    canAction,
    fetchControlGrades,
    fetchAssignments,
  ]);

  return (
    <AppContext.Provider value={appContextValue}>
      {children}
    </AppContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useApp = () => useContext(AppContext);
