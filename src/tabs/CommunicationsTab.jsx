import { useState, useMemo, useCallback, useEffect } from "react";
import { useApp } from "../context/AppContext";
import { useClasses } from "../contexts/Classes/useClasses";
import { useNotifications } from "../contexts/Notifications/useNotifications";
import { useStudents } from "../contexts/Students/useStudents";
import { useTeachers } from "../contexts/Teachers/useTeachers";
import { usePagination } from "../hooks/usePagination";
import PaginationBar from "../components/PaginationBar";
import InAppMessagingPanel from "../components/InAppMessagingPanel";
import { useReverbChannel } from "../hooks/useReverbChannel";
import {
  Smartphone,
  X,
  Search,
  Plus,
  Bell,
  Send,
  Users,
  User,
  GraduationCap,
  Layers,
  CheckCircle2,
  Volume2,
  Info,
  Trash2,
  CheckCheck,
  Copy,
  Sparkles,
  Filter,
  Calendar,
  Clock,
  ArrowLeftRight,
  FileText,
  Check,
  AlertCircle,
  Pencil,
} from "lucide-react";

export default function CommunicationsTab({ initialMode = "notifications" }) {
  const { lang, t, triggerConfirm, canAction, setToastMessage } = useApp();
  const [commMode, setCommMode] = useState(initialMode);

  const { classes, availableGrades, fetchClasses } = useClasses();

  const {
    notifications,
    notificationsPagination,
    handleSendNotification,
    handleMarkNotificationAsRead,
    handleDeleteNotification,
    handleUpdateNotification,
    handleDeleteAllNotifications,
    fetchNotifications,
    loading,
  } = useNotifications();

  // تعديل إشعار بعد إرساله
  const [editingNotif, setEditingNotif] = useState(null); // { id, title, content }
  const [savingEdit, setSavingEdit] = useState(false);

  const { students, fetchStudents } = useStudents();
  const { teachers, fetchTeachers } = useTeachers();

  const { page, perPage, search, setPage, setPerPage, setSearch } =
    usePagination({
      moduleKey: "notifications",
    });

  // Local (device) date in YYYY-MM-DD — used to auto-activate today's date on open
  const getTodayLocalISO = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const [activeFilter, setActiveFilter] = useState("all");
  const [showNotificationModal, setShowNotificationModal] = useState(false);
  const [filterDate, setFilterDate] = useState(() => getTodayLocalISO());
  const [copiedId, setCopiedId] = useState(null);

  const qs = useMemo(() => {
    const params = new URLSearchParams();
    params.set("page", page);
    params.set("per_page", perPage);
    if (search) params.set("search", search);
    if (filterDate) params.set("date", filterDate);

    if (activeFilter === "parents") {
      params.set("target_type", "all_parents");
    } else if (activeFilter === "teachers") {
      params.set("target_type", "all_teachers");
    } else if (activeFilter === "classes") {
      params.set("target_type", "by_class");
    } else if (activeFilter === "private") {
      params.set("target_type", "by_student");
    }
    return "?" + params.toString();
  }, [page, perPage, search, filterDate, activeFilter]);

  useEffect(() => {
    fetchNotifications(qs);
  }, [fetchNotifications, qs]);

  // تحديث فوري للسجل عند إرسال إشعار أو تعديله أو حذفه (WebSocket / Reverb)
  useReverbChannel('public-notifications', 'notifications_changed', () => fetchNotifications(qs));

  useEffect(() => {
    fetchClasses();
    fetchStudents("?per_page=1000");
    fetchTeachers("?per_page=1000");
  }, [fetchClasses, fetchStudents, fetchTeachers]);

  // Form states inside modal
  const [modalNotificationType, setModalNotificationType] = useState("parents");

  // Real school classes list
  const classesList = useMemo(() => {
    if (classes && classes.length > 0) {
      return classes.map((c) => c.name || `${c.grade} - ${c.section}`);
    }
    return availableGrades || [];
  }, [classes, availableGrades]);

  const [modalNotificationStudentId, setModalNotificationStudentId] =
    useState("");
  const [modalNotificationImage, setModalNotificationImage] = useState(null);
  const [modalNotificationImagePreview, setModalNotificationImagePreview] = useState("");
  // Student picker filters (grade + section) to avoid mixing up students with similar names
  const [modalStudentGrade, setModalStudentGrade] = useState("");
  const [modalStudentSection, setModalStudentSection] = useState("");
  const [modalNotificationGrade, setModalNotificationGrade] = useState("");
  const [modalNotificationTeacherId, setModalNotificationTeacherId] =
    useState("");
  const [modalNotificationTitle, setModalNotificationTitle] = useState("");
  const [modalNotificationContent, setModalNotificationContent] = useState("");
  const [studentSearchText, setStudentSearchText] = useState("");
  const [teacherSearchText, setTeacherSearchText] = useState("");
  const [selectedStudentIds, setSelectedStudentIds] = useState(() => new Set());
  const [isMultiStudentMode, setIsMultiStudentMode] = useState(false);

  // Derived effective values with existence validation during render
  const hasSelectedGrade = classesList.includes(modalNotificationGrade);
  const selectedGrade = hasSelectedGrade
    ? modalNotificationGrade
    : classesList.length > 0
      ? classesList[0]
      : "";

  // IMPORTANT: no silent fallback to students[0] / teachers[0] anymore.
  // The recipient must be explicitly chosen, otherwise a different student
  // (the first one in the list) could receive the notification by mistake.
  const hasSelectedStudent =
    Array.isArray(students) &&
    students.some((s) => String(s.id) === String(modalNotificationStudentId));
  const selectedStudentId = hasSelectedStudent ? modalNotificationStudentId : "";

  const hasSelectedTeacher =
    Array.isArray(teachers) &&
    teachers.some((t) => String(t.id) === String(modalNotificationTeacherId));
  const selectedTeacherId = hasSelectedTeacher ? modalNotificationTeacherId : "";

  // Grades / sections available in the student picker (derived from classes + students)
  const studentPickerGrades = useMemo(() => {
    const set = new Set();
    (classes || []).forEach((c) => c.grade && set.add(c.grade));
    (students || []).forEach((s) => s.grade && set.add(s.grade));
    return Array.from(set);
  }, [classes, students]);

  const studentPickerSections = useMemo(() => {
    if (!modalStudentGrade) return [];
    const set = new Set();
    (classes || []).forEach((c) => {
      if (c.grade === modalStudentGrade && c.section) set.add(c.section);
    });
    (students || []).forEach((s) => {
      if (s.grade === modalStudentGrade && s.section) set.add(s.section);
    });
    return Array.from(set);
  }, [classes, students, modalStudentGrade]);

  const selectedStudentObj = useMemo(
    () =>
      hasSelectedStudent
        ? students.find((s) => String(s.id) === String(modalNotificationStudentId))
        : null,
    [hasSelectedStudent, students, modalNotificationStudentId],
  );

  // Opens the composer with a clean state (no leftover selections from previous use)
  const openComposer = (type = "parents") => {
    setModalNotificationType(type);
    setModalNotificationTitle("");
    setModalNotificationContent("");
    setModalNotificationImage(null);
    setModalNotificationImagePreview("");
    setModalNotificationStudentId("");
    setModalNotificationTeacherId("");
    setModalStudentGrade("");
    setModalStudentSection("");
    setStudentSearchText("");
    setTeacherSearchText("");
    setSelectedStudentIds(new Set());
    setIsMultiStudentMode(false);
    setShowNotificationModal(true);
  };

  // Delete handlers
  const onDeleteNotificationClick = (e, notifId) => {
    e.stopPropagation();
    triggerConfirm({
      title: lang === "ar" ? "حذف الإشعار" : "Delete Notification",
      message:
        lang === "ar"
          ? "هل أنت متأكد من حذف هذا الإشعار نهائياً؟"
          : "Are you sure you want to permanently delete this notification?",
      onConfirm: () => {
        handleDeleteNotification(notifId);
      },
    });
  };

  const onDeleteAllNotificationsClick = () => {
    triggerConfirm({
      title: lang === "ar" ? "حذف جميع الإشعارات" : "Delete All Notifications",
      message:
        lang === "ar"
          ? "هل أنت متأكد من حذف جميع الإشعارات نهائياً؟ هذا الإجراء لا يمكن التراجع عنه!"
          : "Are you sure you want to delete all notifications permanently? This action cannot be undone!",
      onConfirm: () => {
        handleDeleteAllNotifications();
      },
    });
  };

  // Edit handlers
  const onEditNotificationClick = (e, notif) => {
    e.stopPropagation();
    setEditingNotif({ id: notif.id, title: notif.title, content: notif.content });
  };

  const onSubmitEdit = async (e) => {
    e.preventDefault();
    if (!editingNotif || savingEdit) return;
    const title = editingNotif.title.trim();
    const content = editingNotif.content.trim();
    if (!title || !content) return;
    setSavingEdit(true);
    const ok = await handleUpdateNotification(editingNotif.id, { title, content });
    setSavingEdit(false);
    if (ok) setEditingNotif(null);
  };

  // Copy helper
  const handleCopyContent = (e, notif) => {
    e.stopPropagation();
    const textToCopy = `${notif.title}\n${notif.content}`;
    navigator.clipboard.writeText(textToCopy);
    setCopiedId(notif.id);
    if (setToastMessage) {
      setToastMessage(
        lang === "ar"
          ? "تم نسخ نص الإشعار بنجاح"
          : "Notification content copied",
      );
    }
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Quick Preset Templates
  const applyPresetTemplate = (templateKey) => {
    if (templateKey === "absence") {
      setModalNotificationTitle(
        lang === "ar" ? "تنبيه غياب وتأخر دراسي" : "Absence & Attendance Alert",
      );
      setModalNotificationContent(
        lang === "ar"
          ? "نود إحاطتكم بحضور ومواظبة الطالب/الطالبة، نرجو المتابعة الحثيثة والتواصل مع إدارة المدرسة لضمان التفوق."
          : "We would like to inform you regarding student attendance. Please follow up with school administration.",
      );
    } else if (templateKey === "exam") {
      setModalNotificationTitle(
        lang === "ar"
          ? "إعلان جدول الاختبارات النهائية"
          : "Final Exam Schedule Announcement",
      );
      setModalNotificationContent(
        lang === "ar"
          ? "تم اعتماد ونشر جدول الاختبارات التقييمية. نرجو الحرص على مراجعة المقررات والالتزام بالحضور في المواعيد المحددة."
          : "The evaluation exam schedule has been published. Please ensure thorough revision and timely attendance.",
      );
    } else if (templateKey === "parents_meeting") {
      setModalNotificationTitle(
        lang === "ar"
          ? "دعوة لاجتماع أولياء الأمور الدوري"
          : "Parents-Teachers Meeting Invitation",
      );
      setModalNotificationContent(
        lang === "ar"
          ? "يسر إدارة المدرسة دعوتكم لحضور الاجتماع الدوري لمناقشة المستوى الأكاديمي والتربوي لأبنائنا الطلاب يوم الخميس القادم."
          : "You are cordially invited to attend the periodic parents meeting next Thursday.",
      );
    } else if (templateKey === "general_announcement") {
      setModalNotificationTitle(
        lang === "ar"
          ? "تعميم إداري هام للجميع"
          : "Important School Announcement",
      );
      setModalNotificationContent(
        lang === "ar"
          ? "تود إدارة رياض ومدارس أنوار العلى الدولية تذكير جميع الطلاب وأولياء الأمور بالتعليمات والأنشطة القادمة."
          : "Anwar Al-Ola Int. Model Schools would like to remind all students & parents of upcoming activities.",
      );
    }
  };

  // Form Submission
  const onSendNotificationSubmit = (e) => {
    e.preventDefault();
    if (!modalNotificationTitle.trim() || !modalNotificationContent.trim())
      return;

    // Strict recipient validation: the exact student / teacher must be chosen explicitly
    if (modalNotificationType === "student") {
      if (isMultiStudentMode) {
        if (!modalStudentGrade || !modalStudentSection || selectedStudentIds.size === 0) {
          if (setToastMessage) {
            setToastMessage(
              lang === "ar"
                ? "يرجى تحديد الصف والشعبة واختيار طالب واحد على الأقل"
                : "Please select grade, section and at least one student",
            );
            setTimeout(() => setToastMessage(""), 4000);
          }
          return;
        }
      } else if (!modalStudentGrade || !modalStudentSection || !selectedStudentObj) {
        if (setToastMessage) {
          setToastMessage(
            lang === "ar"
              ? "يرجى تحديد الصف ثم الشعبة ثم اسم الطالب قبل الإرسال"
              : "Please select grade, section and student before sending",
          );
          setTimeout(() => setToastMessage(""), 4000);
        }
        return;
      }
    }
    if (modalNotificationType === "teacher" && !selectedTeacherId) {
      if (setToastMessage) {
        setToastMessage(
          lang === "ar"
            ? "يرجى اختيار المعلم قبل الإرسال"
            : "Please select a teacher before sending",
        );
        setTimeout(() => setToastMessage(""), 4000);
      }
      return;
    }

    const nowStr = new Date().toISOString().replace("T", " ").substring(0, 16);
    let extraDetails = {};

    if (modalNotificationType === "student") {
      if (isMultiStudentMode) {
        const studentIdsArr = Array.from(selectedStudentIds).map(Number);
        const firstStudent = students.find((s) => Number(s.id) === studentIdsArr[0]);
        extraDetails = {
          studentIds: studentIdsArr,
          studentId: studentIdsArr[0],
          studentName: firstStudent?.name || '',
          studentNameEn: firstStudent?.nameEn || '',
          grade: `${modalStudentGrade} - ${modalStudentSection}`,
        };
      } else {
        const targetStudent = selectedStudentObj;
        extraDetails = {
          studentId: Number(targetStudent.id),
          studentName: targetStudent.name,
          studentNameEn: targetStudent.nameEn,
          grade: `${targetStudent.grade || modalStudentGrade} - ${targetStudent.section || modalStudentSection}`,
        };
      }
    } else if (modalNotificationType === "class") {
      const targetClassObj = (classes || []).find(
        (c) => (c.name || `${c.grade} - ${c.section}`) === selectedGrade,
      );
      extraDetails = {
        grade: selectedGrade,
        classId: targetClassObj
          ? Number(targetClassObj.numericId || String(targetClassObj.id).replace(/\D/g, ""))
          : null,
      };
    } else if (modalNotificationType === "teacher") {
      const targetTeacher = teachers.find(
        (t) => String(t.id) === String(selectedTeacherId),
      );
      extraDetails = {
        teacherId: Number(selectedTeacherId),
        teacherName: targetTeacher ? targetTeacher.name : null,
        teacherNameEn: targetTeacher ? targetTeacher.nameEn : null,
      };
    }

    const newNotification = {
      id: Date.now(),
      title: modalNotificationTitle,
      content: modalNotificationContent,
      date: nowStr,
      type: modalNotificationType,
      imageFile: modalNotificationImage,
      ...extraDetails,
    };

    const extraLogs = [];
    if (modalNotificationType === "student") {
      const targetStudent = selectedStudentObj;
      if (targetStudent) {
        const smsText =
          lang === "ar"
            ? `تنبيه خاص بخصوص ابنكم ${targetStudent.name}: ${modalNotificationTitle} - ${modalNotificationContent}. رياض و مدارس انوار العلى.`
            : `Private alert for ${targetStudent.nameEn}: ${modalNotificationTitle} - ${modalNotificationContent}. Riyadh & Anwar Al-Ola.`;
        extraLogs.push({
          id: Date.now(),
          studentId: targetStudent.id,
          recipient: targetStudent.phone,
          text: smsText,
          time: nowStr.split(" ")[1],
          type: "present",
        });
      }
    } else if (modalNotificationType === "class") {
      const classStudents = students.filter(
        (s) => s.grade === modalNotificationGrade,
      );
      classStudents.forEach((student, idx) => {
        const smsText =
          lang === "ar"
            ? `تعميم لصف ${modalNotificationGrade}: ${modalNotificationTitle} - ${modalNotificationContent}.`
            : `Class announcement for ${modalNotificationGrade}: ${modalNotificationTitle} - ${modalNotificationContent}.`;
        extraLogs.push({
          id: Date.now() + Math.random() + idx,
          studentId: student.id,
          recipient: student.phone,
          text: smsText,
          time: nowStr.split(" ")[1],
          type: "present",
        });
      });
    } else if (modalNotificationType === "parents") {
      students.forEach((student, idx) => {
        const smsText =
          lang === "ar"
            ? `إشعار عام من المدرسة لأولياء الأمور: ${modalNotificationTitle} - ${modalNotificationContent}.`
            : `Broadcast Announcement to Parents: ${modalNotificationTitle} - ${modalNotificationContent}.`;
        extraLogs.push({
          id: Date.now() + Math.random() + idx,
          studentId: student.id,
          recipient: student.phone,
          text: smsText,
          time: nowStr.split(" ")[1],
          type: "present",
        });
      });
    }

    handleSendNotification(newNotification, extraLogs);
    setShowNotificationModal(false);
    setModalNotificationTitle("");
    setModalNotificationContent("");
    setModalNotificationImage(null);
    setModalNotificationImagePreview("");
    setModalNotificationStudentId("");
    setModalNotificationTeacherId("");
    setModalStudentGrade("");
    setModalStudentSection("");
    setStudentSearchText("");
    setTeacherSearchText("");
  };

  const getNotificationSender = useCallback(
    (notif) => {
      if (notif.type === "attendance") {
        return {
          name: lang === "ar" ? "مشرف التحضير" : "Prep Supervisor",
          key: "supervisor",
        };
      }
      return {
        name: lang === "ar" ? "إدارة المدرسة" : "School Administration",
        key: "admin",
      };
    },
    [lang],
  );

  // Format 12-Hour Makkah Time (ص / م)
  const formatTime12hMakkah = useCallback(
    (dateStr) => {
      if (!dateStr) return "";
      try {
        let d = new Date(dateStr.replace(" ", "T"));
        if (isNaN(d.getTime())) {
          d = new Date(dateStr);
        }
        if (isNaN(d.getTime())) return dateStr;

        const year = d.getFullYear();
        const month = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");

        let hours = d.getHours();
        const minutes = String(d.getMinutes()).padStart(2, "0");
        const period =
          hours >= 12
            ? lang === "ar"
              ? "م"
              : "PM"
            : lang === "ar"
              ? "ص"
              : "AM";
        hours = hours % 12;
        hours = hours ? hours : 12; // Convert 0 to 12
        const formattedHours = String(hours).padStart(2, "0");

        return `${year}-${month}-${day} ${formattedHours}:${minutes} ${period}`;
      } catch (e) {
        return dateStr;
      }
    },
    [lang],
  );

  // Relative Time Helper
  const formatTimeAgo = useCallback(
    (dateStr) => {
      if (!dateStr) return "";
      try {
        const notifDate = new Date(dateStr.replace(" ", "T"));
        const now = new Date();
        const diffMs = now - notifDate;
        const diffMins = Math.floor(diffMs / (1000 * 60));
        const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

        if (diffMins < 2) return lang === "ar" ? "الآن" : "Just now";
        if (diffMins < 60)
          return lang === "ar" ? `منذ ${diffMins} دقيقة` : `${diffMins}m ago`;
        if (diffHours < 24)
          return lang === "ar" ? `منذ ${diffHours} ساعة` : `${diffHours}h ago`;
        if (diffDays === 1) return lang === "ar" ? "أمس" : "Yesterday";
        if (diffDays < 7)
          return lang === "ar" ? `منذ ${diffDays} أيام` : `${diffDays}d ago`;

        return formatTime12hMakkah(dateStr);
      } catch {
        return dateStr;
      }
    },
    [lang, formatTime12hMakkah],
  );

  // Smart Grade Resolver
  const resolveGradeName = useCallback(
    (notif) => {
      if (!notif) return lang === "ar" ? "الصف الدراسي" : "Class";

      // 1. Direct grade/class_name properties on notification object
      const directGrade =
        notif.grade ||
        notif.class_name ||
        notif.className ||
        notif.grade_name ||
        notif.gradeName;
      if (
        directGrade &&
        directGrade !== "null" &&
        directGrade !== "NULL" &&
        directGrade !== "undefined"
      ) {
        return directGrade;
      }

      // 2. Lookup from student record if studentId exists
      if (notif.studentId) {
        const targetStudent = students.find(
          (s) => s.id === Number(notif.studentId),
        );
        if (targetStudent) {
          const studentGrade =
            targetStudent.grade ||
            targetStudent.class_name ||
            targetStudent.grade_name;
          if (
            studentGrade &&
            studentGrade !== "null" &&
            studentGrade !== "NULL" &&
            studentGrade !== "undefined"
          ) {
            return studentGrade;
          }
        }
      }

      // 3. Extract grade/class name from notification content/title if present
      const textToSearch = `${notif.title || ""} ${notif.content || ""}`;
      const classMatch = textToSearch.match(
        /(?:للفصل|فصل|الصف)\s+([^\s:,.-]+(?:\s*[-–]\s*[^\s:,.-]+)?)/,
      );
      if (
        classMatch &&
        classMatch[1] &&
        !classMatch[1].includes("العام") &&
        !classMatch[1].includes("ابنكم")
      ) {
        return classMatch[1].trim();
      }

      // 4. Default clean fallback
      return lang === "ar" ? "الصف الدراسي" : "Class";
    },
    [lang, students],
  );

  // Accurate KPI Stats Calculation
  const statsTotal = notificationsPagination.total || notifications.length;

  const statsAllUsers = useMemo(() => {
    return notifications.filter(
      (n) => n.type === "general" || n.type === "all_users",
    ).length;
  }, [notifications]);

  const statsParents = useMemo(() => {
    return notifications.filter(
      (n) => n.type === "parents" || n.type === "broadcast_parents",
    ).length;
  }, [notifications]);

  const statsTeachers = useMemo(() => {
    return notifications.filter(
      (n) => n.type === "teachers" || n.type === "broadcast_teachers",
    ).length;
  }, [notifications]);

  const statsClassesAndPrivate = useMemo(() => {
    return notifications.filter(
      (n) =>
        n.type === "class" ||
        n.type === "student" ||
        n.type === "private" ||
        n.type === "teacher",
    ).length;
  }, [notifications]);

  // Recipient Resolver Helper
  const getNotificationRecipient = useCallback(
    (notif) => {
      const type = notif.type;
      const cleanGrade = resolveGradeName(notif);

      if (type === "general" || type === "all_users") {
        return lang === "ar"
          ? "جميع المستخدمين (معلمين وأولياء أمور)"
          : "All Users (Teachers & Parents)";
      }
      if (type === "parents" || type === "broadcast_parents") {
        return lang === "ar" ? "جميع أولياء الأمور" : "All Parents";
      }
      if (type === "teachers" || type === "broadcast_teachers") {
        return lang === "ar" ? "جميع المعلمين" : "All Teachers";
      }
      if (type === "class") {
        return lang === "ar" ? `الصف: ${cleanGrade}` : `Class: ${cleanGrade}`;
      }
      if (type === "student" || type === "private") {
        const targetStudent = students.find(
          (s) => String(s.id) === String(notif.studentId),
        );
        const sName =
          notif.studentName ||
          (targetStudent
            ? targetStudent.name ||
              targetStudent.name_ar ||
              targetStudent.name_en
            : null);
        if (sName)
          return lang === "ar" ? `الطالب: ${sName}` : `Student: ${sName}`;
        return notif.studentId
          ? lang === "ar"
            ? `الطالب (رقم #${notif.studentId})`
            : `Student (#${notif.studentId})`
          : lang === "ar"
            ? "طالب مخصص"
            : "Student";
      }
      if (type === "teacher") {
        const targetTeacher = teachers.find(
          (t) => String(t.id) === String(notif.teacherId),
        );
        const tName =
          notif.teacherName ||
          (targetTeacher
            ? targetTeacher.name ||
              targetTeacher.name_ar ||
              targetTeacher.name_en
            : null);
        if (tName)
          return lang === "ar" ? `المعلم: ${tName}` : `Teacher: ${tName}`;
        return notif.teacherId
          ? lang === "ar"
            ? `المعلم (رقم #${notif.teacherId})`
            : `Teacher (#${notif.teacherId})`
          : lang === "ar"
            ? "معلم مخصص"
            : "Teacher";
      }

      return lang === "ar" ? "عام" : "General";
    },
    [lang, resolveGradeName, students, teachers],
  );

  // Filtered Notifications List
  const filteredNotifications = useMemo(() => {
    return notifications.filter((notif) => {
      if (
        filterDate &&
        notif.date &&
        !notif.date.substring(0, 10).startsWith(filterDate)
      )
        return false;
      if (activeFilter === "all_users")
        return notif.type === "general" || notif.type === "all_users";
      if (activeFilter === "parents")
        return (
          notif.type === "parents" ||
          notif.type === "broadcast_parents" ||
          notif.type === "general" ||
          notif.type === "broadcast"
        );
      if (activeFilter === "teachers")
        return (
          notif.type === "teachers" ||
          notif.type === "broadcast_teachers" ||
          notif.type === "general" ||
          notif.type === "broadcast"
        );
      if (activeFilter === "classes") return notif.type === "class";
      if (activeFilter === "private")
        return (
          notif.type === "student" ||
          notif.type === "private" ||
          notif.type === "teacher"
        );
      return true;
    });
  }, [notifications, filterDate, activeFilter]);

  // Unread Count Stats
  const unreadCount = useMemo(() => {
    return notifications.filter((n) => !n.isRead).length;
  }, [notifications]);

  // Dynamic Category Details
  const getCategoryDetails = (
    notif,
    studentName,
    studentNameEn,
    teacherName,
    teacherNameEn,
  ) => {
    const type = notif.type;
    const cleanGrade = resolveGradeName(notif);

    if (
      type === "general" ||
      type === "parents" ||
      type === "broadcast_parents"
    ) {
      return {
        label:
          lang === "ar" ? "تعميم عام لأولياء الأمور" : "All Parents Broadcast",
        bgGlow: "rgba(30, 80, 142, 0.08)",
        borderColor: "var(--color-primary-ui)",
        textColor: "var(--color-primary-ui)",
        icon: <Users size={16} />,
      };
    } else if (
      type === "class" ||
      type === "assignment" ||
      type === "homework"
    ) {
      return {
        label: lang === "ar" ? `الصف: ${cleanGrade}` : `Class: ${cleanGrade}`,
        bgGlow: "rgba(217, 119, 6, 0.08)",
        borderColor: "#d97706",
        textColor: "#b45309",
        icon: <Layers size={16} />,
      };
    } else if (type === "student" || type === "private") {
      const name =
        lang === "ar"
          ? studentName || "طالب مخصص"
          : studentNameEn || studentName || "Private Student";
      const studentLabel =
        cleanGrade !== "الصف الدراسي" && cleanGrade !== "Class"
          ? lang === "ar"
            ? `طالب (${cleanGrade}): ${name}`
            : `Student (${cleanGrade}): ${name}`
          : lang === "ar"
            ? `طالب: ${name}`
            : `Student: ${name}`;
      return {
        label: studentLabel,
        bgGlow: "rgba(225, 29, 72, 0.08)",
        borderColor: "#e11d48",
        textColor: "#be123c",
        icon: <GraduationCap size={16} />,
      };
    } else if (type === "teachers" || type === "broadcast_teachers") {
      return {
        label:
          lang === "ar" ? "تعميم لجميع المعلمين" : "All Teachers Broadcast",
        bgGlow: "rgba(16, 185, 129, 0.08)",
        borderColor: "#10b981",
        textColor: "#047857",
        icon: <Users size={16} />,
      };
    } else if (type === "teacher") {
      const name =
        lang === "ar"
          ? teacherName || "معلم مخصص"
          : teacherNameEn || teacherName || "Teacher";
      return {
        label: lang === "ar" ? `المعلم: ${name}` : `Teacher: ${name}`,
        bgGlow: "rgba(15, 118, 110, 0.08)",
        borderColor: "#0f766e",
        textColor: "#0f766e",
        icon: <User size={16} />,
      };
    }

    // Default fallback
    const isHomework =
      (notif.title && notif.title.includes("واجب")) ||
      (notif.content && notif.content.includes("واجب"));
    const defaultLabel = isHomework
      ? lang === "ar"
        ? `الصف: ${cleanGrade}`
        : `Class: ${cleanGrade}`
      : lang === "ar"
        ? `الصف: ${cleanGrade}`
        : `Class: ${cleanGrade}`;

    return {
      label: defaultLabel,
      bgGlow: "rgba(100, 116, 139, 0.08)",
      borderColor: "#64748b",
      textColor: "#475569",
      icon: <Bell size={16} />,
    };
  };

  // Student & Teacher Search Filters for Modal
  const qStudent = (studentSearchText || "").toLowerCase().trim();
  // Only students of the chosen grade + section are listed (prevents mixing similar names)
  const filteredStudentsList = Array.isArray(students)
    ? students.filter((s) => {
        if (!s) return false;
        if (!modalStudentGrade || !modalStudentSection) return false;
        if (s.grade !== modalStudentGrade || s.section !== modalStudentSection)
          return false;
        if (!qStudent) return true;
        const nameMatch = Boolean(
          s.name?.toString().toLowerCase().includes(qStudent) ||
          s.nameEn?.toString().toLowerCase().includes(qStudent),
        );
        const idMatch = Boolean(s.id?.toString().includes(qStudent));
        const studentNum =
          s.student_number ||
          s.studentNumber ||
          s.academic_number ||
          s.national_id ||
          s.code ||
          s.student_code ||
          s.qrCode;
        const studentNumMatch = Boolean(
          studentNum?.toString().toLowerCase().includes(qStudent),
        );
        return nameMatch || idMatch || studentNumMatch;
      })
    : [];

  const qTeacher = (teacherSearchText || "").toLowerCase().trim();
  const filteredTeachersList = Array.isArray(teachers)
    ? !qTeacher
      ? teachers
      : teachers.filter((teach) => {
          if (!teach) return false;
          const nameMatch = Boolean(
            teach.name?.toString().toLowerCase().includes(qTeacher) ||
            teach.nameEn?.toString().toLowerCase().includes(qTeacher),
          );
          const idMatch = Boolean(teach.id?.toString().includes(qTeacher));
          const jobId = teach.jobId || teach.job_number || teach.job_no;
          const jobIdMatch = Boolean(
            jobId?.toString().toLowerCase().includes(qTeacher),
          );
          return nameMatch || idMatch || jobIdMatch;
        })
    : [];

  return (
    <div className="notif-command-center">
      {/* Scope Custom CSS for State-of-the-Art Dashboard */}
      <style>{`
        .notif-command-center {
          display: flex;
          flex-direction: column;
          gap: 20px;
          animation: notifFadeIn 0.35s cubic-bezier(0.16, 1, 0.3, 1);
        }

        @keyframes notifFadeIn {
          from { opacity: 0; transform: translateY(8px); }
          to { opacity: 1; transform: translateY(0); }
        }

        /* 1. Header Banner */
        .notif-banner-modern {
          background: linear-gradient(135deg, rgba(30, 80, 142, 0.06) 0%, var(--color-surface-alt) 100%);
          border: 1.5px solid rgba(30, 80, 142, 0.18);
          border-radius: 20px;
          padding: 18px 24px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          box-shadow: 0 4px 20px rgba(0, 0, 0, 0.02);
        }

        .notif-banner-info-left {
          display: flex;
          align-items: center;
          gap: 14px;
        }

        .notif-banner-icon {
          width: 44px;
          height: 44px;
          border-radius: 14px;
          background: var(--gradient-brand);
          color: white;
          display: flex;
          align-items: center;
          justify-content: center;
          box-shadow: 0 6px 16px rgba(30, 80, 142, 0.25);
          flex-shrink: 0;
        }

        .notif-banner-text h3 {
          font-size: 15px;
          font-weight: 800;
          color: var(--color-text-primary);
          margin: 0;
          line-height: 1.3;
        }

        .notif-banner-text p {
          font-size: 12.5px;
          color: var(--color-text-secondary);
          margin-top: 2px;
          margin-bottom: 0;
          font-weight: 500;
        }

        /* 2. KPI Stats Cards Grid */
        .notif-stats-grid {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 14px;
        }

        @media (max-width: 1200px) {
          .notif-stats-grid {
            grid-template-columns: repeat(3, 1fr);
          }
        }

        @media (max-width: 640px) {
          .notif-stats-grid {
            grid-template-columns: 1fr;
          }
        }

        .notif-stat-card {
          background: var(--color-surface-alt);
          border: 1.5px solid var(--color-border);
          border-radius: 20px;
          padding: 20px 22px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
          box-shadow: 0 2px 10px rgba(0, 0, 0, 0.02);
          position: relative;
          overflow: hidden;
        }

        .notif-stat-card:hover {
          transform: translateY(-3px);
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.06);
          border-color: var(--color-primary-ui);
        }

        .notif-stat-content {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }

        .notif-stat-number {
          font-size: 32px;
          font-weight: 900;
          color: var(--color-text-primary);
          line-height: 1;
          letter-spacing: -0.5px;
        }

        .notif-stat-label {
          font-size: 12.5px;
          font-weight: 700;
          color: var(--color-text-secondary);
          margin-top: 4px;
        }

        .notif-stat-icon-wrapper {
          width: 52px;
          height: 52px;
          border-radius: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          color: white;
          box-shadow: 0 8px 20px rgba(0, 0, 0, 0.15);
          flex-shrink: 0;
        }

        /* 3. Control Toolbar */
        .notif-toolbar-container {
          background: var(--color-surface-alt);
          border: 1.5px solid var(--color-border);
          border-radius: 20px;
          padding: 14px 18px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .notif-toolbar-top-row {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .notif-search-box {
          position: relative;
          min-width: 280px;
          flex-grow: 1;
          max-width: 440px;
        }

        .notif-search-box input {
          width: 100%;
          padding: 10px 42px 10px 16px;
          border-radius: 12px;
          border: 1.5px solid var(--color-border);
          background: var(--color-surface);
          color: var(--color-text-primary);
          font-size: 13px;
          font-weight: 500;
          transition: all 0.2s ease;
        }

        body[dir="ltr"] .notif-search-box input {
          padding: 10px 16px 10px 42px;
        }

        .notif-search-box input:focus {
          border-color: var(--color-primary-ui);
          box-shadow: 0 0 0 3px rgba(30, 80, 142, 0.12);
          outline: none;
        }

        .notif-search-icon {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          right: 14px;
          color: var(--color-text-secondary);
        }

        body[dir="ltr"] .notif-search-icon {
          right: auto;
          left: 14px;
        }

        .notif-filter-chips {
          display: flex;
          align-items: center;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 2px;
        }

        .notif-chip-btn {
          border: 1.5px solid var(--color-border);
          background: var(--color-surface);
          color: var(--color-text-secondary);
          padding: 8px 16px;
          border-radius: 14px;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.15s ease;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }

        .notif-chip-btn:hover {
          color: var(--color-text-primary);
          border-color: var(--color-primary-ui);
        }

        .notif-chip-btn.active {
          background: var(--color-primary-ui);
          color: white;
          border-color: var(--color-primary-ui);
          box-shadow: 0 4px 14px rgba(30, 80, 142, 0.25);
        }

        .notif-chip-counter {
          font-size: 10.5px;
          padding: 1px 7px;
          border-radius: 10px;
          background: rgba(0, 0, 0, 0.12);
          color: inherit;
        }

        /* 4. Notification Cards Feed */
        .notif-feed-list {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .notif-card-modern {
          background: var(--color-surface-alt);
          border: 1.5px solid var(--color-border);
          border-radius: 18px;
          padding: 20px 22px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          transition: all 0.2s cubic-bezier(0.16, 1, 0.3, 1);
          position: relative;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.02);
        }

        .notif-card-modern.unread {
          background: linear-gradient(135deg, rgba(30, 80, 142, 0.04) 0%, var(--color-surface-alt) 100%);
          border-color: rgba(30, 80, 142, 0.35);
          box-shadow: 0 4px 18px rgba(30, 80, 142, 0.07);
        }

        .notif-card-modern:hover {
          transform: translateY(-2px);
          box-shadow: 0 10px 28px rgba(0, 0, 0, 0.06);
          border-color: rgba(30, 80, 142, 0.45);
        }

        .notif-card-header {
          display: flex;
          justify-content: space-between;
          align-items: flex-start;
          gap: 12px;
        }

        .notif-card-title-area {
          display: flex;
          align-items: flex-start;
          gap: 14px;
        }

        .notif-card-avatar {
          width: 46px;
          height: 46px;
          border-radius: 14px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.05);
        }

        .notif-card-title {
          font-size: 15.5px;
          font-weight: 800;
          color: var(--color-text-primary);
          line-height: 1.35;
          margin: 0;
        }

        .notif-card-meta {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 4px;
          flex-wrap: wrap;
        }

        .notif-card-body {
          font-size: 13.5px;
          line-height: 1.65;
          color: var(--color-text-secondary);
          font-weight: 500;
          white-space: pre-line;
          margin: 0;
        }

        .notif-card-footer {
          display: flex;
          justify-content: space-between;
          align-items: center;
          padding-top: 14px;
          border-top: 1px dashed var(--color-border);
          font-size: 12px;
          color: var(--color-text-secondary);
          font-weight: 600;
        }

        .notif-action-btn-group {
          display: flex;
          align-items: center;
          gap: 6px;
        }

        .notif-icon-btn {
          width: 34px;
          height: 34px;
          border-radius: 10px;
          border: 1px solid var(--color-border);
          background: var(--color-surface);
          color: var(--color-text-secondary);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.15s ease;
        }

        .notif-icon-btn:hover {
          color: var(--color-primary-ui);
          border-color: var(--color-primary-ui);
          background: rgba(30, 80, 142, 0.08);
        }

        .notif-icon-btn.danger:hover {
          color: #ef4444;
          border-color: #ef4444;
          background: rgba(239, 68, 68, 0.08);
        }

        /* Preset Chips Modal */
        .preset-templates-container {
          display: flex;
          gap: 8px;
          overflow-x: auto;
          padding-bottom: 4px;
        }

        .preset-template-chip {
          padding: 7px 14px;
          border-radius: 12px;
          border: 1.5px solid var(--color-border);
          background: var(--color-surface);
          color: var(--color-text-primary);
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
          display: flex;
          align-items: center;
          gap: 6px;
          transition: all 0.15s ease;
        }

        .preset-template-chip:hover {
          background: rgba(30, 80, 142, 0.08);
          border-color: var(--color-primary-ui);
          color: var(--color-primary-ui);
        }
      `}</style>

      {/* Mode Switcher: Push Notifications vs Firebase In-App Messaging */}
      <div className="notif-banner-modern no-print" style={{ flexWrap: "wrap" }}>
        <div className="notif-banner-info-left">
          <div className="notif-banner-icon">
            {commMode === "in_app" ? <Smartphone size={22} /> : <Bell size={22} />}
          </div>
          <div className="notif-banner-text">
            <h3>
              {commMode === "in_app"
                ? lang === "ar"
                  ? "الرسائل التفاعلية داخل التطبيق (In-App Messaging)"
                  : "In-App Messaging Campaigns"
                : lang === "ar"
                  ? "مركز الإشعارات والتواصل الفوري"
                  : "Push Notifications & Communications"}
            </h3>
            <p>
              {commMode === "in_app"
                ? lang === "ar"
                  ? "إدارة وبث رسائل Card و Modal و Top Banner لتطبيق ولي الأمر عبر Firebase"
                  : "Manage Card, Modal & Top Banner messages for the Parent App via Firebase"
                : lang === "ar"
                  ? "إرسال الإشعارات الفورية لأولياء الأمور والمعلمين والفصول الدراسية"
                  : "Send instant push notifications to parents, teachers, and classes"}
            </p>
          </div>
        </div>

        <div
          style={{
            display: "inline-flex",
            padding: "4px",
            borderRadius: "14px",
            background: "var(--color-surface)",
            border: "1.5px solid var(--color-border)",
            gap: "4px",
          }}
        >
          <button
            type="button"
            onClick={() => setCommMode("notifications")}
            style={{
              height: "36px",
              padding: "0 14px",
              borderRadius: "10px",
              border: "none",
              background: commMode === "notifications" ? "var(--color-primary-ui)" : "transparent",
              color: commMode === "notifications" ? "#fff" : "var(--color-text-secondary)",
              fontSize: "12.5px",
              fontWeight: "800",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Bell size={15} />
            <span>{lang === "ar" ? "الإشعارات الفورية" : "Push Notifications"}</span>
          </button>

          <button
            type="button"
            onClick={() => setCommMode("in_app")}
            style={{
              height: "36px",
              padding: "0 14px",
              borderRadius: "10px",
              border: "none",
              background: commMode === "in_app" ? "var(--color-primary-ui)" : "transparent",
              color: commMode === "in_app" ? "#fff" : "var(--color-text-secondary)",
              fontSize: "12.5px",
              fontWeight: "800",
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: "6px",
            }}
          >
            <Smartphone size={15} />
            <span>{lang === "ar" ? "الرسائل داخل التطبيق (In-App)" : "In-App Messaging"}</span>
          </button>
        </div>
      </div>

      {commMode === "in_app" ? (
        <InAppMessagingPanel />
      ) : (
        <>
      {/* 2. KPI Stats Cards Grid */}
      <div className="notif-stats-grid">
        {/* Card 1: Total Notifications */}
        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">{statsTotal}</span>
            <span className="notif-stat-label">
              {lang === "ar" ? "إجمالي الإشعارات" : "Total Notifications"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{
              background: "linear-gradient(135deg, #1e508e 0%, #103058 100%)",
            }}
          >
            <Bell size={22} />
          </div>
        </div>

        {/* Card 2: All Users Broadcasts */}
        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">{statsAllUsers}</span>
            <span className="notif-stat-label">
              {lang === "ar" ? "جميع المستخدمين" : "All Users"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{
              background: "linear-gradient(135deg, #8b5cf6 0%, #6d28d9 100%)",
            }}
          >
            <Sparkles size={22} />
          </div>
        </div>

        {/* Card 3: Parents Broadcasts */}
        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">{statsParents}</span>
            <span className="notif-stat-label">
              {lang === "ar" ? "تعاميم أولياء الأمور" : "Parents Broadcasts"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{
              background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)",
            }}
          >
            <Users size={22} />
          </div>
        </div>

        {/* Card 4: Teachers Broadcasts */}
        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">{statsTeachers}</span>
            <span className="notif-stat-label">
              {lang === "ar" ? "تعاميم المعلمين" : "Teachers Broadcasts"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{
              background: "linear-gradient(135deg, #10b981 0%, #047857 100%)",
            }}
          >
            <User size={22} />
          </div>
        </div>

        {/* Card 5: Classes & Individual Alerts */}
        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">{statsClassesAndPrivate}</span>
            <span className="notif-stat-label">
              {lang === "ar"
                ? "الفصول والتنبيهات الفردية"
                : "Classes & Private"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{
              background: "linear-gradient(135deg, #d97706 0%, #b45309 100%)",
            }}
          >
            <Layers size={22} />
          </div>
        </div>
      </div>

      {/* 3. Control Toolbar */}
      <div className="notif-toolbar-container no-print">
        <div className="notif-toolbar-top-row">
          {/* Search */}
          <div className="notif-search-box">
            <Search size={16} className="notif-search-icon" />
            <input
              type="text"
              placeholder={
                lang === "ar"
                  ? "البحث في سجل الإشعارات المرسلة..."
                  : "Search notifications history..."
              }
              value={search || ""}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* Date Picker & Action Buttons */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "10px",
              flexWrap: "wrap",
            }}
          >
            <div
              style={{
                position: "relative",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  backgroundColor: "var(--color-surface)",
                  border: "1.5px solid var(--color-border)",
                  borderRadius: "12px",
                  padding: "0 10px",
                  height: "42px",
                }}
              >
                <Filter
                  size={15}
                  style={{ color: "var(--color-primary-ui)" }}
                />
                <Calendar
                  size={15}
                  style={{ color: "var(--color-text-secondary)" }}
                />
                <input
                  type="date"
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "var(--color-text-primary)",
                    fontSize: "12.5px",
                    fontWeight: "600",
                    outline: "none",
                    fontFamily: "inherit",
                  }}
                  value={filterDate}
                  onChange={(e) => {
                    setFilterDate(e.target.value);
                    setPage(1);
                  }}
                  title={lang === "ar" ? "تصفية حسب التاريخ" : "Filter by Date"}
                />
              </div>
              {/* اختيار الفترة: إشعارات اليوم فقط، أو كل الأيام (منفصل عن تبويب "الكل" الخاص بنوع الجهة) */}
              {[
                {
                  key: "today",
                  label: lang === "ar" ? "اليوم" : "Today",
                  title: lang === "ar" ? "إشعارات اليوم فقط" : "Today's notifications only",
                  active: filterDate === getTodayLocalISO(),
                  value: getTodayLocalISO(),
                },
                {
                  key: "all-days",
                  label: lang === "ar" ? "كل الأيام" : "All days",
                  title: lang === "ar" ? "الإشعارات المرسلة في كل الأيام" : "Notifications from all days",
                  active: filterDate === "",
                  value: "",
                },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  aria-pressed={opt.active}
                  onClick={() => {
                    setFilterDate(opt.value);
                    setPage(1);
                  }}
                  title={opt.title}
                  style={{
                    height: "42px",
                    padding: "0 14px",
                    borderRadius: "12px",
                    border: opt.active
                      ? "1.5px solid var(--color-primary-ui)"
                      : "1.5px solid var(--color-border)",
                    background: opt.active ? "var(--color-primary-ui)" : "var(--color-surface)",
                    color: opt.active ? "#fff" : "var(--color-text-secondary)",
                    fontSize: "12px",
                    fontWeight: "800",
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {canAction("communications", "delete") &&
              notifications.length > 0 && (
                <button
                  onClick={onDeleteAllNotificationsClick}
                  style={{
                    height: "42px",
                    padding: "0 16px",
                    borderRadius: "12px",
                    border: "1.5px solid rgba(239, 68, 68, 0.3)",
                    backgroundColor: "rgba(239, 68, 68, 0.06)",
                    color: "#ef4444",
                    fontSize: "12.5px",
                    fontWeight: "800",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Trash2 size={15} />
                  <span>{lang === "ar" ? "حذف الكل" : "Delete All"}</span>
                </button>
              )}

            {canAction("communications", "create") && (
              <button
                onClick={() => openComposer("parents")}
                style={{
                  height: "42px",
                  padding: "0 20px",
                  borderRadius: "12px",
                  fontSize: "13px",
                  fontWeight: "800",
                  border: "none",
                  background: "var(--gradient-brand)",
                  color: "white",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  boxShadow: "0 6px 18px rgba(30, 80, 142, 0.28)",
                }}
              >
                <Plus size={18} strokeWidth={2.5} />
                <span>
                  {lang === "ar" ? "إنشاء إشعار فوري" : "Compose Alert"}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Filter Chips Pills Row */}
        <div className="notif-filter-chips">
          <button
            onClick={() => {
              setActiveFilter("all");
              setPage(1);
            }}
            className={`notif-chip-btn ${activeFilter === "all" ? "active" : ""}`}
          >
            <span>{lang === "ar" ? "الكل" : "All"}</span>
            <span className="notif-chip-counter">{notifications.length}</span>
          </button>

          <button
            onClick={() => {
              setActiveFilter("all_users");
              setPage(1);
            }}
            className={`notif-chip-btn ${activeFilter === "all_users" ? "active" : ""}`}
          >
            <Sparkles size={14} />
            <span>{lang === "ar" ? "جميع المستخدمين" : "All Users"}</span>
          </button>

          <button
            onClick={() => {
              setActiveFilter("parents");
              setPage(1);
            }}
            className={`notif-chip-btn ${activeFilter === "parents" ? "active" : ""}`}
          >
            <Users size={14} />
            <span>{lang === "ar" ? "أولياء الأمور" : "Parents"}</span>
          </button>

          <button
            onClick={() => {
              setActiveFilter("classes");
              setPage(1);
            }}
            className={`notif-chip-btn ${activeFilter === "classes" ? "active" : ""}`}
          >
            <Layers size={14} />
            <span>{lang === "ar" ? "الصفوف" : "Classes"}</span>
          </button>

          <button
            onClick={() => {
              setActiveFilter("teachers");
              setPage(1);
            }}
            className={`notif-chip-btn ${activeFilter === "teachers" ? "active" : ""}`}
          >
            <User size={14} />
            <span>{lang === "ar" ? "المعلمون" : "Teachers"}</span>
          </button>

          <button
            onClick={() => {
              setActiveFilter("private");
              setPage(1);
            }}
            className={`notif-chip-btn ${activeFilter === "private" ? "active" : ""}`}
          >
            <GraduationCap size={14} />
            <span>{lang === "ar" ? "إشعار خاص" : "Private Alerts"}</span>
          </button>
        </div>
      </div>

      {/* Section Header Title */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          margin: "4px 0 -8px 0",
        }}
      >
        <h4
          style={{
            fontSize: "15px",
            fontWeight: "800",
            color: "var(--color-text-primary)",
            margin: 0,
            display: "flex",
            alignItems: "center",
            gap: "8px",
          }}
        >
          <Volume2 size={18} style={{ color: "var(--color-primary-ui)" }} />
          <span>
            {lang === "ar" ? "سجل الإرسال التاريخي" : "Historical Dispatch Log"}
          </span>
        </h4>
        <span
          style={{
            fontSize: "12px",
            fontWeight: "800",
            background: "var(--color-surface-alt)",
            border: "1px solid var(--color-border)",
            padding: "2px 10px",
            borderRadius: "12px",
            color: "var(--color-text-secondary)",
          }}
        >
          {filteredNotifications.length} {lang === "ar" ? "إشعار" : "alerts"}
        </span>
      </div>

      {/* 4. Notifications Feed List */}
      {loading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              style={{
                height: "110px",
                borderRadius: "18px",
                backgroundColor: "var(--color-surface-alt)",
                border: "1.5px solid var(--color-border)",
                opacity: 0.6,
                animation: "pulse 1.5s infinite ease-in-out",
              }}
            />
          ))}
        </div>
      ) : filteredNotifications.length > 0 ? (
        <div className="notif-feed-list">
          {filteredNotifications.map((notif) => renderNotificationCard(notif))}

          {/* Pagination Footer */}
          <div className="no-print" style={{ marginTop: "var(--space-md)" }}>
            <PaginationBar
              page={page}
              lastPage={notificationsPagination.lastPage}
              total={notificationsPagination.total}
              from={notificationsPagination.from}
              to={notificationsPagination.to}
              perPage={perPage}
              onPageChange={setPage}
              onPerPageChange={setPerPage}
              loading={loading}
              lang={lang}
            />
          </div>
        </div>
      ) : (
        /* Empty State */
        <div
          style={{
            padding: "60px 24px",
            textAlign: "center",
            backgroundColor: "var(--color-surface-alt)",
            borderRadius: "24px",
            border: "1.5px dashed var(--color-border)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "12px",
          }}
        >
          <div
            style={{
              width: "64px",
              height: "64px",
              borderRadius: "20px",
              backgroundColor: "rgba(30, 80, 142, 0.08)",
              color: "var(--color-primary-ui)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Bell size={32} />
          </div>
          <h3
            style={{
              fontSize: "16px",
              fontWeight: "800",
              color: "var(--color-text-primary)",
              margin: 0,
            }}
          >
            {search
              ? lang === "ar"
                ? "لا توجد نتائج تطابق كلمة البحث"
                : "No notifications match search"
              : lang === "ar"
                ? "لا توجد إشعارات مسجلة في هذا التبويب"
                : "No notifications found in this tab"}
          </h3>
          <p
            style={{
              fontSize: "13px",
              color: "var(--color-text-secondary)",
              margin: 0,
              maxWidth: "400px",
              lineHeight: 1.5,
            }}
          >
            {lang === "ar"
              ? 'يمكنك التبديل بين التبويبات أو النقر على "إنشاء إشعار فوري" لإرسال تنبيه جديد.'
              : 'Switch tabs or click "Compose Alert" to broadcast a new notification.'}
          </p>

          {canAction("communications", "create") && (
            <button
              onClick={() => {
                let targetType = "parents";
                if (activeFilter === "all_users") targetType = "all_users";
                else if (activeFilter === "parents") targetType = "parents";
                else if (activeFilter === "classes") targetType = "class";
                else if (activeFilter === "teachers") targetType = "teachers";
                else if (activeFilter === "private") targetType = "student";

                openComposer(targetType);
                if (
                  targetType === "class" &&
                  availableGrades.length > 0 &&
                  !modalNotificationGrade
                ) {
                  setModalNotificationGrade(availableGrades[0]);
                }
              }}
              style={{
                marginTop: "8px",
                height: "38px",
                padding: "0 18px",
                borderRadius: "10px",
                fontSize: "12.5px",
                fontWeight: "800",
                border: "none",
                backgroundColor: "var(--color-primary-ui)",
                color: "white",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Plus size={16} />
              <span>
                {lang === "ar" ? "إنشاء إشعار جديد الآن" : "Compose Alert Now"}
              </span>
            </button>
          )}
        </div>
      )}

      {/* 5. Notification Composer Modal */}
      {showNotificationModal && (
        <div
          className="modal-overlay no-print"
          style={{ backdropFilter: "blur(8px)" }}
        >
          <div
            className="modal-container"
            style={{
              maxWidth: "640px",
              borderRadius: "24px",
              overflow: "hidden",
            }}
          >
            <header
              className="modal-header"
              style={{
                padding: "20px 24px",
                borderBottom: "1px solid var(--color-border)",
              }}
            >
              <h3
                className="modal-title"
                style={{
                  fontSize: "16px",
                  fontWeight: "800",
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                }}
              >
                <Send size={18} style={{ color: "var(--color-primary-ui)" }} />
                <span>
                  {lang === "ar"
                    ? "إرسال ونشر إشعار فوري جديد"
                    : "Compose Instant Announcement"}
                </span>
              </h3>
              <button
                className="modal-close-btn"
                type="button"
                onClick={() => setShowNotificationModal(false)}
                style={{
                  background: "#ef4444",
                  color: "white",
                  width: "32px",
                  height: "32px",
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "none",
                  cursor: "pointer",
                  transition: "background 0.2s",
                }}
                onMouseEnter={(e) =>
                  (e.currentTarget.style.background = "#dc2626")
                }
                onMouseLeave={(e) =>
                  (e.currentTarget.style.background = "#ef4444")
                }
              >
                <X size={16} />
              </button>
            </header>

            <form onSubmit={onSendNotificationSubmit}>
              <div
                className="modal-body"
                style={{
                  padding: "20px 24px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "16px",
                }}
              >
                {/* Quick Templates Chips */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label
                    style={{
                      fontSize: "12px",
                      fontWeight: "800",
                      color: "var(--color-primary-ui)",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    <Sparkles size={14} />
                    <span>
                      {lang === "ar"
                        ? "قوالب جاهزة بنقرة واحدة:"
                        : "Quick Presets:"}
                    </span>
                  </label>

                  <div className="preset-templates-container">
                    <button
                      type="button"
                      className="preset-template-chip"
                      onClick={() =>
                        applyPresetTemplate("general_announcement")
                      }
                    >
                      <FileText
                        size={13}
                        style={{ color: "var(--color-primary-ui)" }}
                      />
                      <span>
                        {lang === "ar" ? "تعميم إداري" : "General Notice"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="preset-template-chip"
                      onClick={() => applyPresetTemplate("exam")}
                    >
                      <Calendar size={13} style={{ color: "#0284c7" }} />
                      <span>
                        {lang === "ar" ? "جدول الاختبارات" : "Exam Schedule"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="preset-template-chip"
                      onClick={() => applyPresetTemplate("parents_meeting")}
                    >
                      <Users size={13} style={{ color: "#8b5cf6" }} />
                      <span>
                        {lang === "ar"
                          ? "اجتماع أولياء الأمور"
                          : "Parents Meeting"}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="preset-template-chip"
                      onClick={() => applyPresetTemplate("absence")}
                    >
                      <AlertCircle size={13} style={{ color: "#d97706" }} />
                      <span>
                        {lang === "ar" ? "تنبيه مواظبة" : "Attendance Alert"}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Target Selection */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <label
                    style={{
                      fontSize: "12px",
                      fontWeight: "800",
                      color: "var(--color-text-primary)",
                    }}
                  >
                    🎯{" "}
                    {lang === "ar"
                      ? "اختر الفئة المستهدفة:"
                      : "Select Target Audience:"}
                  </label>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns:
                        "repeat(auto-fill, minmax(150px, 1fr))",
                      gap: "10px",
                    }}
                  >
                    <div
                      onClick={() => setModalNotificationType("all_users")}
                      style={{
                        padding: "10px 8px",
                        borderRadius: "12px",
                        border:
                          modalNotificationType === "all_users"
                            ? "2px solid var(--color-primary-ui)"
                            : "1px solid var(--color-border)",
                        background:
                          modalNotificationType === "all_users"
                            ? "rgba(30, 80, 142, 0.08)"
                            : "var(--color-surface)",
                        color:
                          modalNotificationType === "all_users"
                            ? "var(--color-primary-ui)"
                            : "var(--color-text-primary)",
                        cursor: "pointer",
                        textAlign: "center",
                        fontSize: "11.5px",
                        fontWeight: "700",
                      }}
                    >
                      <Sparkles
                        size={18}
                        style={{ margin: "0 auto 4px auto", display: "block" }}
                      />
                      <span>
                        {lang === "ar" ? "جميع المستخدمين" : "All Users"}
                      </span>
                    </div>

                    <div
                      onClick={() => setModalNotificationType("parents")}
                      style={{
                        padding: "10px 8px",
                        borderRadius: "12px",
                        border:
                          modalNotificationType === "parents"
                            ? "2px solid var(--color-primary-ui)"
                            : "1px solid var(--color-border)",
                        background:
                          modalNotificationType === "parents"
                            ? "rgba(30, 80, 142, 0.08)"
                            : "var(--color-surface)",
                        color:
                          modalNotificationType === "parents"
                            ? "var(--color-primary-ui)"
                            : "var(--color-text-primary)",
                        cursor: "pointer",
                        textAlign: "center",
                        fontSize: "11.5px",
                        fontWeight: "700",
                      }}
                    >
                      <Users
                        size={18}
                        style={{ margin: "0 auto 4px auto", display: "block" }}
                      />
                      <span>{t.targetAllParents}</span>
                    </div>

                    <div
                      onClick={() => {
                        setModalNotificationType("class");
                        if (
                          availableGrades.length > 0 &&
                          !modalNotificationGrade
                        )
                          setModalNotificationGrade(availableGrades[0]);
                      }}
                      style={{
                        padding: "10px 8px",
                        borderRadius: "12px",
                        border:
                          modalNotificationType === "class"
                            ? "2px solid var(--color-primary-ui)"
                            : "1px solid var(--color-border)",
                        background:
                          modalNotificationType === "class"
                            ? "rgba(30, 80, 142, 0.08)"
                            : "var(--color-surface)",
                        color:
                          modalNotificationType === "class"
                            ? "var(--color-primary-ui)"
                            : "var(--color-text-primary)",
                        cursor: "pointer",
                        textAlign: "center",
                        fontSize: "11.5px",
                        fontWeight: "700",
                      }}
                    >
                      <Layers
                        size={18}
                        style={{ margin: "0 auto 4px auto", display: "block" }}
                      />
                      <span>{t.targetByClass}</span>
                    </div>

                    <div
                      onClick={() => {
                        setModalNotificationType("student");
                      }}
                      style={{
                        padding: "10px 8px",
                        borderRadius: "12px",
                        border:
                          modalNotificationType === "student"
                            ? "2px solid var(--color-primary-ui)"
                            : "1px solid var(--color-border)",
                        background:
                          modalNotificationType === "student"
                            ? "rgba(30, 80, 142, 0.08)"
                            : "var(--color-surface)",
                        color:
                          modalNotificationType === "student"
                            ? "var(--color-primary-ui)"
                            : "var(--color-text-primary)",
                        cursor: "pointer",
                        textAlign: "center",
                        fontSize: "11.5px",
                        fontWeight: "700",
                      }}
                    >
                      <GraduationCap
                        size={18}
                        style={{ margin: "0 auto 4px auto", display: "block" }}
                      />
                      <span>{t.targetByStudent}</span>
                    </div>

                    <div
                      onClick={() => setModalNotificationType("teachers")}
                      style={{
                        padding: "10px 8px",
                        borderRadius: "12px",
                        border:
                          modalNotificationType === "teachers"
                            ? "2px solid var(--color-primary-ui)"
                            : "1px solid var(--color-border)",
                        background:
                          modalNotificationType === "teachers"
                            ? "rgba(30, 80, 142, 0.08)"
                            : "var(--color-surface)",
                        color:
                          modalNotificationType === "teachers"
                            ? "var(--color-primary-ui)"
                            : "var(--color-text-primary)",
                        cursor: "pointer",
                        textAlign: "center",
                        fontSize: "11.5px",
                        fontWeight: "700",
                      }}
                    >
                      <Users
                        size={18}
                        style={{ margin: "0 auto 4px auto", display: "block" }}
                      />
                      <span>{t.targetAllTeachers}</span>
                    </div>

                    <div
                      onClick={() => {
                        setModalNotificationType("teacher");
                      }}
                      style={{
                        padding: "10px 8px",
                        borderRadius: "12px",
                        border:
                          modalNotificationType === "teacher"
                            ? "2px solid var(--color-primary-ui)"
                            : "1px solid var(--color-border)",
                        background:
                          modalNotificationType === "teacher"
                            ? "rgba(30, 80, 142, 0.08)"
                            : "var(--color-surface)",
                        color:
                          modalNotificationType === "teacher"
                            ? "var(--color-primary-ui)"
                            : "var(--color-text-primary)",
                        cursor: "pointer",
                        textAlign: "center",
                        fontSize: "11.5px",
                        fontWeight: "700",
                      }}
                    >
                      <User
                        size={18}
                        style={{ margin: "0 auto 4px auto", display: "block" }}
                      />
                      <span>{lang === "ar" ? "حسب المعلم" : "By Teacher"}</span>
                    </div>
                  </div>
                </div>

                {/* Sub-selector for specific targets */}
                {modalNotificationType === "student" && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                      padding: "14px",
                      borderRadius: "14px",
                      border: "1.5px solid var(--color-border)",
                      background: "var(--color-surface-alt)",
                    }}
                  >
                    <label style={{ fontSize: "12px", fontWeight: "800" }}>
                      🎯{" "}
                      {lang === "ar"
                        ? "تحديد الطالب بدقة (الصف ← الشعبة ← الاسم):"
                        : "Pick the exact student (Grade → Section → Name):"}
                    </label>

                    {/* Step 1: Grade */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <label style={{ fontSize: "11.5px", fontWeight: "700" }}>
                        1️⃣ {lang === "ar" ? "الصف الدراسي" : "Grade"}
                      </label>
                      <select
                        value={modalStudentGrade}
                        onChange={(e) => {
                          setModalStudentGrade(e.target.value);
                          setModalStudentSection("");
                          setModalNotificationStudentId("");
                          setStudentSearchText("");
                        }}
                        className="text-field"
                        required
                        style={{
                          minHeight: "42px",
                          fontSize: "13.5px",
                          padding: "0 12px",
                          boxSizing: "border-box",
                          lineHeight: "normal",
                        }}
                      >
                        <option value="">
                          {lang === "ar" ? "-- اختر الصف --" : "-- Select grade --"}
                        </option>
                        {studentPickerGrades.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Step 2: Section */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                      <label style={{ fontSize: "11.5px", fontWeight: "700" }}>
                        2️⃣ {lang === "ar" ? "الشعبة" : "Section"}
                      </label>
                      <select
                        value={modalStudentSection}
                        onChange={(e) => {
                          setModalStudentSection(e.target.value);
                          setModalNotificationStudentId("");
                          setStudentSearchText("");
                        }}
                        disabled={!modalStudentGrade}
                        className="text-field"
                        required
                        style={{
                          minHeight: "42px",
                          fontSize: "13.5px",
                          padding: "0 12px",
                          boxSizing: "border-box",
                          lineHeight: "normal",
                        }}
                      >
                        <option value="">
                          {lang === "ar" ? "-- اختر الشعبة --" : "-- Select section --"}
                        </option>
                        {studentPickerSections.map((sec) => (
                          <option key={sec} value={sec}>
                            {sec}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Step 3: Student name / Multi-student selection */}
                    <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                        <label style={{ fontSize: "11.5px", fontWeight: "700" }}>
                          3️⃣ 🔍 {t.selectStudent}
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setIsMultiStudentMode((v) => !v);
                            setSelectedStudentIds(new Set());
                          }}
                          disabled={!modalStudentGrade || !modalStudentSection}
                          style={{
                            background: isMultiStudentMode ? "#0284c7" : "#f1f5f9",
                            color: isMultiStudentMode ? "#ffffff" : "#475569",
                            border: `1px solid ${isMultiStudentMode ? "#0284c7" : "#cbd5e1"}`,
                            padding: "3px 8px",
                            borderRadius: "6px",
                            fontSize: "11px",
                            fontWeight: 700,
                            cursor: (!modalStudentGrade || !modalStudentSection) ? "not-allowed" : "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px"
                          }}
                        >
                          <span>{isMultiStudentMode ? "☑️ نمط التحديد المتعدد (نشط)" : "➕ تحديد أكثر من طالب"}</span>
                        </button>
                      </div>

                      <input
                        type="text"
                        placeholder={
                          lang === "ar"
                            ? "ابحث باسم الطالب أو الرقم الأكاديمي داخل الشعبة المحددة..."
                            : "Search by student name or ID inside the selected section..."
                        }
                        value={studentSearchText}
                        onChange={(e) => setStudentSearchText(e.target.value)}
                        disabled={!modalStudentGrade || !modalStudentSection}
                        className="text-field"
                        style={{
                          height: "36px",
                          fontSize: "12px",
                          padding: "0 10px",
                        }}
                      />

                      {!isMultiStudentMode ? (
                        <select
                          value={selectedStudentId}
                          onChange={(e) =>
                            setModalNotificationStudentId(e.target.value)
                          }
                          disabled={!modalStudentGrade || !modalStudentSection}
                          className="text-field"
                          required
                          style={{
                            minHeight: "45px",
                            fontSize: "14px",
                            padding: "0 12px",
                            boxSizing: "border-box",
                            lineHeight: "normal",
                          }}
                        >
                          <option value="">
                            {!modalStudentGrade || !modalStudentSection
                              ? lang === "ar"
                                ? "-- حدد الصف والشعبة أولاً --"
                                : "-- Select grade & section first --"
                              : filteredStudentsList.length === 0
                                ? lang === "ar"
                                  ? "-- لا يوجد طلاب مطابقون --"
                                  : "-- No matching students --"
                                : lang === "ar"
                                  ? "-- اختر الطالب --"
                                  : "-- Select student --"}
                          </option>
                          {filteredStudentsList.map((s) => (
                            <option key={s.id} value={s.id}>
                              {lang === "ar" ? s.name : s.nameEn || s.name} — {s.grade} -{" "}
                              {s.section}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div style={{
                          border: "1px solid #cbd5e1",
                          borderRadius: "8px",
                          background: "#ffffff",
                          padding: "8px",
                          display: "flex",
                          flexDirection: "column",
                          gap: "6px"
                        }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #f1f5f9", paddingBottom: "6px" }}>
                            <div style={{ display: "flex", gap: "6px" }}>
                              <button
                                type="button"
                                onClick={() => {
                                  const allIds = new Set(filteredStudentsList.map((s) => Number(s.id)));
                                  setSelectedStudentIds(allIds);
                                }}
                                style={{
                                  fontSize: "11px",
                                  padding: "2px 8px",
                                  borderRadius: "4px",
                                  border: "1px solid #94a3b8",
                                  background: "#f8fafc",
                                  cursor: "pointer",
                                  fontWeight: 600
                                }}
                              >
                                {lang === "ar" ? "تحديد الكل" : "Select All"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setSelectedStudentIds(new Set())}
                                style={{
                                  fontSize: "11px",
                                  padding: "2px 8px",
                                  borderRadius: "4px",
                                  border: "1px solid #94a3b8",
                                  background: "#f8fafc",
                                  cursor: "pointer",
                                  fontWeight: 600
                                }}
                              >
                                {lang === "ar" ? "إلغاء التحديد" : "Deselect All"}
                              </button>
                            </div>
                            <span style={{ fontSize: "11.5px", fontWeight: 700, color: "#0284c7" }}>
                              {lang === "ar" ? `تم تحديد (${selectedStudentIds.size}) طالباً` : `Selected (${selectedStudentIds.size})`}
                            </span>
                          </div>

                          <div style={{ maxHeight: "160px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "4px" }}>
                            {filteredStudentsList.length === 0 ? (
                              <div style={{ fontSize: "12px", color: "#64748b", padding: "8px", textAlign: "center" }}>
                                {lang === "ar" ? "لا يوجد طلاب في هذه الشعبة" : "No students in this section"}
                              </div>
                            ) : (
                              filteredStudentsList.map((s) => {
                                const isChecked = selectedStudentIds.has(Number(s.id));
                                return (
                                  <label
                                    key={s.id}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "8px",
                                      padding: "4px 8px",
                                      borderRadius: "6px",
                                      background: isChecked ? "#f0f9ff" : "transparent",
                                      cursor: "pointer",
                                      fontSize: "12.5px"
                                    }}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        const next = new Set(selectedStudentIds);
                                        if (e.target.checked) next.add(Number(s.id));
                                        else next.delete(Number(s.id));
                                        setSelectedStudentIds(next);
                                      }}
                                    />
                                    <span style={{ fontWeight: isChecked ? 700 : 500 }}>
                                      {lang === "ar" ? s.name : s.nameEn || s.name}
                                    </span>
                                    {s.academic_number && (
                                      <span style={{ fontSize: "11px", color: "#94a3b8" }}>
                                        ({s.academic_number})
                                      </span>
                                    )}
                                  </label>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Confirmation of the exact recipient */}
                    {isMultiStudentMode ? (
                      selectedStudentIds.size > 0 ? (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "10px 12px",
                            borderRadius: "10px",
                            background: "rgba(16, 185, 129, 0.08)",
                            border: "1.5px solid rgba(16, 185, 129, 0.35)",
                            fontSize: "12.5px",
                            fontWeight: "700",
                            color: "#047857",
                            flexWrap: "wrap",
                          }}
                        >
                          <CheckCircle2 size={16} />
                          <span>
                            {lang === "ar"
                              ? `سيصل الإشعار إلى أولياء أمور (${selectedStudentIds.size}) طالباً محددين في شعبة:`
                              : `The notification will be sent to parents of (${selectedStudentIds.size}) students in:`}
                          </span>
                          <strong>{modalStudentGrade} - {modalStudentSection}</strong>
                        </div>
                      ) : (
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "10px 12px",
                            borderRadius: "10px",
                            background: "rgba(217, 119, 6, 0.08)",
                            border: "1.5px solid rgba(217, 119, 6, 0.35)",
                            fontSize: "12px",
                            fontWeight: "700",
                            color: "#b45309",
                          }}
                        >
                          <AlertCircle size={16} />
                          <span>
                            {lang === "ar"
                              ? "حدد طالباً واحداً على الأقل من قائمة الطلاب أعلاه قبل الإرسال."
                              : "Select at least one student from the list above before sending."}
                          </span>
                        </div>
                      )
                    ) : selectedStudentObj ? (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          background: "rgba(16, 185, 129, 0.08)",
                          border: "1.5px solid rgba(16, 185, 129, 0.35)",
                          fontSize: "12.5px",
                          fontWeight: "700",
                          color: "#047857",
                          flexWrap: "wrap",
                        }}
                      >
                        <CheckCircle2 size={16} />
                        <span>
                          {lang === "ar"
                            ? "سيصل الإشعار إلى ولي أمر الطالب:"
                            : "The notification will be sent to the parent of:"}
                        </span>
                        <strong>
                          {lang === "ar"
                            ? selectedStudentObj.name
                            : selectedStudentObj.nameEn || selectedStudentObj.name}
                        </strong>
                        <span>
                          ({selectedStudentObj.grade} - {selectedStudentObj.section})
                        </span>
                      </div>
                    ) : (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "10px 12px",
                          borderRadius: "10px",
                          background: "rgba(217, 119, 6, 0.08)",
                          border: "1.5px solid rgba(217, 119, 6, 0.35)",
                          fontSize: "12px",
                          fontWeight: "700",
                          color: "#b45309",
                        }}
                      >
                        <AlertCircle size={16} />
                        <span>
                          {lang === "ar"
                            ? "لم يتم تحديد الطالب بعد — اختر الصف ثم الشعبة ثم الاسم قبل كتابة الإشعار."
                            : "No student selected yet — choose grade, section, then name before composing."}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {modalNotificationType === "class" && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    <label style={{ fontSize: "11.5px", fontWeight: "700" }}>
                      🏫 {t.selectClass}
                    </label>
                    <select
                      value={selectedGrade}
                      onChange={(e) =>
                        setModalNotificationGrade(e.target.value)
                      }
                      className="text-field"
                      style={{
                        minHeight: "45px",
                        fontSize: "14px",
                        padding: "0 12px",
                        boxSizing: "border-box",
                        lineHeight: "normal",
                      }}
                    >
                      {classesList.map((g) => (
                        <option key={g} value={g}>
                          {g}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {modalNotificationType === "teacher" && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "6px",
                    }}
                  >
                    <label style={{ fontSize: "11.5px", fontWeight: "700" }}>
                      🔍 {lang === "ar" ? "إختيار المعلم" : "Select Teacher"}
                    </label>
                    <input
                      type="text"
                      placeholder={
                        lang === "ar"
                          ? "ابحث باسم المعلم أو الرقم الوظيفي..."
                          : "Search by teacher name or Job ID..."
                      }
                      value={teacherSearchText}
                      onChange={(e) => setTeacherSearchText(e.target.value)}
                      className="text-field"
                      style={{
                        height: "36px",
                        fontSize: "12px",
                        padding: "0 10px",
                      }}
                    />
                    <select
                      value={selectedTeacherId}
                      onChange={(e) =>
                        setModalNotificationTeacherId(e.target.value)
                      }
                      required
                      className="text-field"
                      style={{
                        minHeight: "45px",
                        fontSize: "14px",
                        padding: "0 12px",
                        boxSizing: "border-box",
                        lineHeight: "normal",
                      }}
                    >
                      <option value="">
                        {lang === "ar" ? "-- اختر المعلم --" : "-- Select teacher --"}
                      </option>
                      {filteredTeachersList.map((t) => (
                        <option key={t.id} value={t.id}>
                          {lang === "ar" ? t.name : t.nameEn || t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Title & Content */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <label
                    style={{
                      fontSize: "12px",
                      fontWeight: "800",
                      color: "var(--color-text-primary)",
                    }}
                  >
                    📝 {t.notificationTitleLabel}
                  </label>
                  <input
                    type="text"
                    value={modalNotificationTitle}
                    onChange={(e) => setModalNotificationTitle(e.target.value)}
                    placeholder={
                      lang === "ar"
                        ? "عنوان الإشعار..."
                        : "Notification title..."
                    }
                    className="text-field"
                    style={{
                      height: "38px",
                      fontSize: "12px",
                      padding: "0 12px",
                    }}
                    required
                  />
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "4px",
                  }}
                >
                  <label
                    style={{
                      fontSize: "12px",
                      fontWeight: "800",
                      color: "var(--color-text-primary)",
                    }}
                  >
                    💬 {t.notificationContentLabel}
                  </label>
                  <textarea
                    value={modalNotificationContent}
                    onChange={(e) =>
                      setModalNotificationContent(e.target.value)
                    }
                    placeholder={
                      lang === "ar"
                        ? "محتوى وتفاصيل البلاغ..."
                        : "Notification content..."
                    }
                    className="text-field"
                    style={{
                      minHeight: "90px",
                      fontSize: "12px",
                      padding: "10px 12px",
                      resize: "vertical",
                    }}
                    required
                  />
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "6px",
                  }}
                >
                  <label
                    style={{
                      fontSize: "12px",
                      fontWeight: "800",
                      color: "var(--color-text-primary)",
                    }}
                  >
                    📷 {lang === "ar" ? "إرفاق صورة مع الإشعار (اختياري)" : "Attach Image (Optional)"}
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const file = e.target.files?.[0] || null;
                      setModalNotificationImage(file);
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = () => setModalNotificationImagePreview(String(reader.result || ""));
                        reader.readAsDataURL(file);
                      } else {
                        setModalNotificationImagePreview("");
                      }
                    }}
                    className="text-field"
                    style={{ padding: "6px 10px", fontSize: "12px" }}
                  />
                  {modalNotificationImagePreview && (
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "4px", padding: "6px", borderRadius: "8px", border: "1px solid var(--color-border)", background: "var(--color-surface)" }}>
                      <img
                        src={modalNotificationImagePreview}
                        alt="معاينة الصورة"
                        style={{ width: "64px", height: "64px", objectFit: "cover", borderRadius: "6px" }}
                      />
                      <span style={{ fontSize: "12px", flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                        {modalNotificationImage?.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setModalNotificationImage(null);
                          setModalNotificationImagePreview("");
                        }}
                        style={{ border: "1px solid #fecaca", background: "#fef2f2", color: "#dc2626", borderRadius: "6px", padding: "4px 8px", cursor: "pointer", fontSize: "11px", fontWeight: 700 }}
                      >
                        ✕ {lang === "ar" ? "إزالة" : "Remove"}
                      </button>
                    </div>
                  )}
                </div>

              </div>

              {/* Modal Footer */}
              <footer
                className="modal-footer"
                style={{
                  padding: "14px 24px",
                  borderTop: "1px solid var(--color-border)",
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                }}
              >
                <button
                  type="button"
                  className="btn-elevated"
                  onClick={() => setShowNotificationModal(false)}
                  style={{
                    height: "36px",
                    padding: "0 16px",
                    borderRadius: "8px",
                    fontSize: "12px",
                    cursor: "pointer",
                  }}
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  style={{
                    height: "36px",
                    padding: "0 20px",
                    borderRadius: "8px",
                    fontSize: "12px",
                    fontWeight: "800",
                    background: "var(--gradient-brand)",
                    color: "white",
                    border: "none",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <Send size={14} />
                  <span>
                    {lang === "ar" ? "إرسال ونشر الآن" : "Broadcast Now"}
                  </span>
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {editingNotif && (
        <div
          className="modal-overlay no-print"
          style={{ backdropFilter: "blur(8px)" }}
        >
          <div
            className="modal-container"
            style={{ maxWidth: "560px", borderRadius: "24px", overflow: "hidden" }}
          >
            <header
              className="modal-header"
              style={{ padding: "20px 24px", borderBottom: "1px solid var(--color-border)" }}
            >
              <h3
                className="modal-title"
                style={{ fontSize: "16px", fontWeight: "800", display: "flex", alignItems: "center", gap: "8px" }}
              >
                <Pencil size={18} style={{ color: "var(--color-primary-ui)" }} />
                <span>{lang === "ar" ? "تعديل الإشعار" : "Edit notification"}</span>
              </h3>
            </header>
            <form onSubmit={onSubmitEdit}>
              <div style={{ padding: "18px 24px", display: "flex", flexDirection: "column", gap: "12px" }}>
                <p style={{ fontSize: "12px", color: "var(--color-text-secondary)", margin: 0 }}>
                  {lang === "ar"
                    ? "سيصل التعديل لنفس الجهة التي أُرسل إليها الإشعار، مع تنبيه على الجوال."
                    : "The change goes to the same recipients, with a phone alert."}
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <label style={{ fontSize: "12px", fontWeight: "800", color: "var(--color-text-primary)" }}>
                    📝 {t.notificationTitleLabel}
                  </label>
                  <input
                    type="text"
                    value={editingNotif.title}
                    onChange={(e) => setEditingNotif((p) => ({ ...p, title: e.target.value }))}
                    className="text-field"
                    style={{ height: "38px", fontSize: "12px", padding: "0 12px" }}
                    required
                  />
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <label style={{ fontSize: "12px", fontWeight: "800", color: "var(--color-text-primary)" }}>
                    💬 {t.notificationContentLabel}
                  </label>
                  <textarea
                    value={editingNotif.content}
                    onChange={(e) => setEditingNotif((p) => ({ ...p, content: e.target.value }))}
                    className="text-field"
                    style={{ minHeight: "110px", fontSize: "12px", padding: "10px 12px", resize: "vertical" }}
                    required
                  />
                </div>
              </div>
              <footer
                className="modal-footer"
                style={{ padding: "14px 24px", borderTop: "1px solid var(--color-border)", display: "flex", justifyContent: "flex-end", gap: "10px" }}
              >
                <button
                  type="button"
                  className="btn-elevated"
                  onClick={() => setEditingNotif(null)}
                  style={{ height: "36px", padding: "0 16px", borderRadius: "8px", fontSize: "12px", cursor: "pointer" }}
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  style={{
                    height: "36px", padding: "0 20px", borderRadius: "8px", fontSize: "12px", fontWeight: "800",
                    background: "var(--gradient-brand)", color: "white", border: "none",
                    cursor: savingEdit ? "wait" : "pointer", display: "flex", alignItems: "center", gap: "6px",
                    opacity: savingEdit ? 0.7 : 1,
                  }}
                >
                  <Check size={14} />
                  <span>
                    {savingEdit
                      ? (lang === "ar" ? "جارٍ الحفظ..." : "Saving...")
                      : (lang === "ar" ? "حفظ التعديل وإرساله" : "Save and resend")}
                  </span>
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );

  // Single Notification Card Render
  function renderNotificationCard(notif) {
    const student =
      notif.type === "student"
        ? students.find((s) => s.id === Number(notif.studentId))
        : null;
    const resolvedStudentName = student ? student.name : notif.studentName;
    const resolvedStudentNameEn = student
      ? student.nameEn
      : notif.studentNameEn;

    const cat = getCategoryDetails(
      notif,
      resolvedStudentName,
      resolvedStudentNameEn,
      notif.teacherName,
      notif.teacherNameEn,
    );

    const timeAgo = formatTimeAgo(notif.date);
    const time12hFormatted = formatTime12hMakkah(notif.date);

    return (
      <div
        key={notif.id}
        className="notif-card-modern"

      >
        <div className="notif-card-header">
          <div className="notif-card-title-area">
            {/* Category Avatar Box */}
            <div
              className="notif-card-avatar"
              style={{
                backgroundColor: cat.bgGlow,
                color: cat.textColor,
                border: `1px solid ${cat.borderColor}`,
              }}
            >
              {cat.icon}
            </div>

            <div>
              <h4 className="notif-card-title">
                {notif.title}
                <span
                  style={{
                    fontSize: "10.5px",
                    fontWeight: "700",
                    background: notif.is_read ? "rgba(14, 165, 233, 0.12)" : "rgba(100, 116, 139, 0.12)",
                    color: notif.is_read ? "#0284c7" : "#475569",
                    border: notif.is_read ? "1px solid rgba(14, 165, 233, 0.3)" : "1px solid rgba(100, 116, 139, 0.25)",
                    padding: "2px 8px",
                    borderRadius: "10px",
                    marginInlineStart: "8px",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "3px",
                    verticalAlign: "middle",
                  }}
                  title={notif.is_read ? (lang === "ar" ? "تمت قراءة الإشعار" : "Read") : (lang === "ar" ? "مسجّل في قاعدة بيانات النظام" : "Registered in system database")}
                >
                  <Check size={11} strokeWidth={2.5} />
                  <span>
                    {lang === "ar"
                      ? (notif.is_read ? "تمت القراءة" : "مسجّل بالنظام")
                      : (notif.is_read ? "Read" : "Registered")}
                  </span>
                </span>
              </h4>

              <div className="notif-card-meta">
                {/* Category Badge Pill - NEVER NULL */}
                <span
                  style={{
                    fontSize: "11px",
                    fontWeight: "700",
                    color: cat.textColor,
                    background: cat.bgGlow,
                    padding: "2px 8px",
                    borderRadius: "8px",
                    border: `1px solid ${cat.borderColor}`,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <ArrowLeftRight size={11} style={{ opacity: 0.8 }} />
                  <span>{cat.label}</span>
                </span>

                {/* 12-Hour Makkah Time Display (AM/PM - ص/م) */}
                <span
                  style={{
                    fontSize: "11.5px",
                    color: "var(--color-text-secondary)",
                    fontWeight: "600",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "4px",
                  }}
                >
                  <Clock
                    size={13}
                    style={{ color: "var(--color-primary-ui)", opacity: 0.8 }}
                  />
                  <span>
                    {timeAgo} ({time12hFormatted})
                  </span>
                  {notif.editedAt && (
                    <span style={{ color: "var(--color-warning, #d97706)", fontWeight: 700 }}>
                      · {lang === "ar" ? "معدَّل" : "Edited"}
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>

          {/* Actions Group */}
          <div
            className="notif-action-btn-group no-print"
            onClick={(e) => e.stopPropagation()}
          >


            <button
              className="notif-icon-btn"
              onClick={(e) => handleCopyContent(e, notif)}
              title={
                lang === "ar" ? "نسخ نص الإشعار" : "Copy notification text"
              }
            >
              {copiedId === notif.id ? (
                <Check size={14} style={{ color: "var(--color-success)" }} />
              ) : (
                <Copy size={14} />
              )}
            </button>

            {canAction("communications", "update") && (
              <button
                className="notif-icon-btn"
                onClick={(e) => onEditNotificationClick(e, notif)}
                title={lang === "ar" ? "تعديل الإشعار" : "Edit notification"}
              >
                <Pencil size={14} />
              </button>
            )}

            {canAction("communications", "delete") && (
              <button
                className="notif-icon-btn danger"
                onClick={(e) => onDeleteNotificationClick(e, notif.id)}
                title={lang === "ar" ? "حذف الإشعار" : "Delete notification"}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Message Content */}
        <p className="notif-card-body">{notif.content}</p>
        {notif.attachmentUrl && (
          <div style={{ marginTop: "8px", marginBottom: "8px" }}>
            <a href={notif.attachmentUrl} target="_blank" rel="noreferrer" title={lang === "ar" ? "فتح الصورة بالحجم الكامل" : "Open full image"}>
              <img
                src={notif.attachmentUrl}
                alt={notif.title}
                style={{ maxWidth: "240px", maxHeight: "160px", objectFit: "cover", borderRadius: "10px", border: "1px solid var(--color-border)" }}
              />
            </a>
          </div>
        )}

        {/* Card Footer */}
        <div className="notif-card-footer">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "16px",
              flexWrap: "wrap",
            }}
          >
            <span>
              ✍️ {lang === "ar" ? "المرسل: " : "Sender: "}
              <strong>{getNotificationSender(notif).name}</strong>
            </span>
            <span>
              🎯 {lang === "ar" ? "الموجه إليه: " : "Recipient: "}
              <strong style={{ color: "var(--color-primary-ui)" }}>
                {getNotificationRecipient(notif)}
              </strong>
            </span>
          </div>

          {(() => {
            const status = notif.receiptStatus || (notif.isRead ? "read" : "sent");
            const readerNames = (notif.readers || []).map((r) => r.name).filter(Boolean).join("، ");
            const color = status === "read" ? "#2563eb" : status === "delivered" ? "#64748b" : "#94a3b8";
            const ticks = status === "sent" ? "✓" : "✓✓";
            const label =
              status === "read"
                ? (lang === "ar"
                    ? `تمت القراءة${notif.readCount > 0 ? ` (${notif.readCount})` : ""}`
                    : `Read${notif.readCount > 0 ? ` (${notif.readCount})` : ""}`)
                : status === "delivered"
                  ? (lang === "ar"
                      ? `تم الوصول${notif.deliveredCount > 0 ? ` (${notif.deliveredCount})` : ""}`
                      : `Delivered${notif.deliveredCount > 0 ? ` (${notif.deliveredCount})` : ""}`)
                  : (lang === "ar" ? "تم الإرسال" : "Sent");

            return (
              <div
                title={readerNames ? `قرأه: ${readerNames}` : label}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  color,
                  fontWeight: 700,
                  fontSize: "12px",
                  padding: "3px 8px",
                  borderRadius: "8px",
                  background: status === "read" ? "rgba(37, 99, 235, 0.08)" : "rgba(100, 116, 139, 0.08)",
                }}
              >
                <span style={{ fontWeight: 900, letterSpacing: "-2px", fontSize: "13px" }}>{ticks}</span>
                <span>{label}</span>
              </div>
            );
          })()}
        </div>
      </div>
    );
  }
}
