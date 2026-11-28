import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { NotificationsContext } from './NotificationsContext';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../Auth/useAuth';
import { notificationsService } from '../../services/notifications/notifications.service';
import { smsBus } from '../../utils/smsBus';

// "YYYY-MM-DD HH:mm" بالتوقيت المحلي للجهاز من تاريخ ISO
function toLocalDateTimeString(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso).substring(0, 16).replace("T", " ");
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function NotificationsProvider({ children }) {
  const { lang, t, setToastMessage } = useApp();
  const { isAuthenticated } = useAuth();

  const [notifications, setNotifications] = useState([]);
  const [smsLogs, setSmsLogs] = useState([]);
  const [showNotificationsDropdown, setShowNotificationsDropdown] = useState(false);

  const [notificationsPagination, setNotificationsPagination] = useState({
    total: 0, lastPage: 1, from: 0, to: 0, currentPage: 1, perPage: 20
  });

  const fetchRequestRef = useRef(0);
  const notificationsAbortRef = useRef(null);
  // Remember the last query (page / date / filters) so refreshes keep the same view (e.g. today's date)
  const lastQueryRef = useRef('?page=1&per_page=20');

  const fetchNotifications = useCallback((arg) => {
    const isToken = typeof arg === 'string' && !arg.startsWith('?');
    const queryString = (!isToken && typeof arg === 'string') ? arg : lastQueryRef.current;
    if (!isToken && typeof arg === 'string') lastQueryRef.current = arg;

    const activeToken = isToken ? arg : localStorage.getItem("auth_token");
    if (!activeToken) return;

    if (notificationsAbortRef.current) notificationsAbortRef.current.abort();
    const controller = new AbortController();
    notificationsAbortRef.current = controller;

    const reqId = ++fetchRequestRef.current;
    
    notificationsService.getNotifications(queryString)
      .then((data) => {
        if (controller.signal.aborted) return;
        if (!localStorage.getItem('auth_token')) return;
        if (reqId !== fetchRequestRef.current) return;
        if (data.success) {
          const mapped = data.notifications.map((notif) => {
            let type = "parents";
            if (notif.target_type === "by_class" || notif.class_id) type = "class";
            else if (notif.target_type === "by_student" || notif.student_id) type = "student";
            else if (notif.target_type === "specific_teacher" || notif.teacher_id) type = "teacher";
            else if (notif.target_type === "all_teachers" || notif.type === "broadcast_teachers" || notif.type === "teachers") type = "teachers";
            else if (notif.type === "general" || notif.type === "all_users") type = "all_users";
            else if (notif.target_type === "all_parents" || notif.type === "broadcast_parents" || notif.type === "parents" || notif.type === "broadcast") type = "parents";
            else if (notif.type) type = notif.type;

            const studentName = notif.student_name || null;
            const studentNameEn = notif.student_name_en || null;
            const teacherName = notif.teacher_name || null;
            const teacherNameEn = notif.teacher_name_en || null;
            const gradeName = notif.class_name || null;

            const isSystemAlertForAdmin = Boolean(
              notif.title && (
                notif.title.includes("جاهزة للمراجعة") ||
                notif.title.includes("طلب غياب") ||
                notif.title.includes("استئذان") ||
                notif.title.includes("تقرير")
              )
            );

            return {
              id: notif.id,
              title: notif.title,
              content: notif.content,
              // created_at يصل من الخادم بتوقيت UTC (مثل 2026-11-11T20:46:00Z)،
              // فنحوّله للتوقيت المحلي قبل العرض حتى لا يظهر متأخراً 3 ساعات
              date: toLocalDateTimeString(notif.created_at),
              editedAt: notif.edited_at || null,
              type: type,
              isRead: !!notif.is_read,
              attachmentUrl: notif.attachment_url || null,
              receiptStatus: notif.receipt_status || (notif.is_read ? "read" : "sent"),
              deliveredCount: Number(notif.delivered_count ?? 0),
              readCount: Number(notif.read_count ?? 0),
              readers: Array.isArray(notif.readers) ? notif.readers : [],
              isOutbound: !isSystemAlertForAdmin,
              studentId: notif.student_id || (notif.target_type === "by_student" ? notif.target_id : null),
              studentName: studentName,
              studentNameEn: studentNameEn,
              teacherId: notif.teacher_id || (notif.target_type === "specific_teacher" ? notif.target_id : null),
              teacherName: teacherName,
              teacherNameEn: teacherNameEn,
              classId: notif.class_id || (notif.target_type === "by_class" ? notif.target_id : null),
              grade: gradeName,
            };
          });
          setNotifications(mapped);

          const pg = data.pagination || data.meta || {};
          setNotificationsPagination({
            total:       pg.total        ?? data.total        ?? data.notifications.length,
            lastPage:    pg.last_page    ?? data.last_page    ?? 1,
            from:        pg.from         ?? data.from         ?? 1,
            to:          pg.to           ?? data.to           ?? data.notifications.length,
            currentPage: pg.current_page ?? data.current_page ?? 1,
            perPage:     pg.per_page     ?? data.per_page     ?? data.notifications.length,
          });
        }
      })
      .catch((err) => {
        if (err.name === 'AbortError' || controller.signal.aborted) return;
        if (reqId !== fetchRequestRef.current) return;
        console.error("Error fetching notifications:", err);
      })
      .finally(() => {
        if (reqId === fetchRequestRef.current) {
          notificationsAbortRef.current = null;
        }
      });
  }, []);

  const handleSendNotification = useCallback((newNotification, extraLogs = []) => {
    const token = localStorage.getItem("auth_token");

    let targetType = "all_parents";
    let targetId = null;

    if (newNotification.type === "student") {
      targetType = "by_student";
      targetId = (newNotification.studentIds && newNotification.studentIds.length > 0)
        ? newNotification.studentIds[0]
        : newNotification.studentId;
    } else if (newNotification.type === "class") {
      targetType = "by_class";
      targetId = newNotification.classId;
    } else if (newNotification.type === "all_users") {
      targetType = "all_users";
    } else if (newNotification.type === "teacher") {
      targetType = "specific_teacher";
      targetId = newNotification.teacherId;
    } else if (newNotification.type === "teachers") {
      targetType = "all_teachers";
    }

    if (token) {
      // Safety net: a targeted notification must never be sent without its exact target id
      if (['by_student', 'by_class', 'specific_teacher'].includes(targetType) && !targetId && (!newNotification.studentIds || newNotification.studentIds.length === 0)) {
        setToastMessage(lang === 'ar'
          ? 'تعذر الإرسال: لم يتم تحديد الجهة المستهدفة بدقة.'
          : 'Send aborted: the exact recipient was not specified.');
        setTimeout(() => setToastMessage(''), 4000);
        return;
      }
      let payload;
      if (newNotification.imageFile) {
        const fd = new FormData();
        fd.append("title", newNotification.title);
        fd.append("content", newNotification.content);
        fd.append("target_type", targetType);
        if (targetId !== null && targetId !== undefined && targetId !== "") {
          fd.append("target_id", String(targetId));
        }
        const sIds = newNotification.studentIds || (targetId ? [targetId] : []);
        sIds.forEach((id) => fd.append("student_ids[]", String(id)));
        fd.append("image", newNotification.imageFile);
        payload = fd;
      } else {
        payload = {
          title: newNotification.title,
          content: newNotification.content,
          target_type: targetType,
          target_id: targetId,
          student_ids: newNotification.studentIds || (targetId ? [targetId] : []),
        };
      }
      notificationsService.sendNotification(payload)
        .then((data) => {
          if (data.success) {
            setToastMessage(t.notificationSuccessToast);
            setTimeout(() => setToastMessage(""), 3000);
            fetchNotifications(token);
          }
        })
        .catch((err) => {
          console.error("Error sending notification via API:", err);
          setNotifications((prev) => [newNotification, ...prev]);
          setToastMessage(t.notificationSuccessToast);
          setTimeout(() => setToastMessage(""), 3000);
        });
    } else {
      setNotifications((prev) => [newNotification, ...prev]);
      setToastMessage(t.notificationSuccessToast);
      setTimeout(() => setToastMessage(""), 3000);
    }

    if (extraLogs.length > 0) {
      setSmsLogs((logs) => [...extraLogs, ...logs]);
    }
  }, [t, lang, setToastMessage, fetchNotifications]);

  const handleMarkNotificationAsRead = useCallback((id) => {
    const token = localStorage.getItem("auth_token");

    // Update local state immediately (optimistic UI)
    setNotifications((prev) =>
      prev.map((notif) => (notif.id === id ? { ...notif, isRead: true } : notif))
    );

    if (token) {
      notificationsService.markNotificationAsRead(id)
        .then((data) => {
          if (!data.success) {
            console.error("Failed to mark notification as read:", data.message);
          }
        })
        .catch((err) => console.error("Error marking notification as read:", err));
    }
  }, []);

  const handleDeleteNotification = useCallback((id) => {
    const token = localStorage.getItem("auth_token");

    if (token) {
      notificationsService.deleteNotification(id)
        .then((data) => {
          if (data.success) {
            setNotifications((prev) => prev.filter((n) => n.id !== id));
            setToastMessage(lang === "ar" ? "تم حذف الإشعار بنجاح." : "Notification deleted successfully.");
            setTimeout(() => setToastMessage(""), 3000);
          } else {
            setToastMessage(lang === "ar" ? `فشل الحذف: ${data.message}` : `Delete failed: ${data.message}`);
            setTimeout(() => setToastMessage(""), 4000);
          }
        })
        .catch((err) => {
          console.error("Error deleting notification:", err);
          setToastMessage(lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`);
          setTimeout(() => setToastMessage(""), 4000);
        });
    } else {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      setToastMessage(lang === "ar" ? "تم حذف الإشعار بنجاح." : "Notification deleted successfully.");
      setTimeout(() => setToastMessage(""), 3000);
    }
  }, [lang, setToastMessage]);

  // تعديل عنوان ونص إشعار بعد إرساله. يُرجع true عند النجاح.
  const handleUpdateNotification = useCallback(async (id, { title, content }) => {
    try {
      const data = await notificationsService.updateNotification(id, { title, content });
      if (data.success) {
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === id
              ? { ...n, title, content, editedAt: data.notification?.edited_at || new Date().toISOString() }
              : n
          )
        );
        setToastMessage(lang === "ar" ? "تم تعديل الإشعار وإرسال التعديل للجهة المستهدفة." : "Notification updated and resent to its recipients.");
        setTimeout(() => setToastMessage(""), 3000);
        return true;
      }
      setToastMessage(lang === "ar" ? `فشل التعديل: ${data.message}` : `Update failed: ${data.message}`);
      setTimeout(() => setToastMessage(""), 4000);
    } catch (err) {
      console.error("Error updating notification:", err);
      setToastMessage(lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`);
      setTimeout(() => setToastMessage(""), 4000);
    }
    return false;
  }, [lang, setToastMessage]);

  const handleDeleteAllNotifications = useCallback(() => {
    const token = localStorage.getItem("auth_token");

    if (token) {
      notificationsService.deleteAllNotifications()
        .then((data) => {
          if (data.success) {
            setNotifications([]);
            setToastMessage(lang === "ar" ? "تم حذف جميع الإشعارات بنجاح." : "All notifications deleted successfully.");
            setTimeout(() => setToastMessage(""), 3000);
          } else {
            setToastMessage(lang === "ar" ? `فشل الحذف: ${data.message}` : `Delete failed: ${data.message}`);
            setTimeout(() => setToastMessage(""), 4000);
          }
        })
        .catch((err) => {
          console.error("Error deleting all notifications:", err);
          setToastMessage(lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`);
          setTimeout(() => setToastMessage(""), 4000);
        });
    } else {
      setNotifications([]);
      setToastMessage(lang === "ar" ? "تم حذف جميع الإشعارات بنجاح." : "All notifications deleted successfully.");
      setTimeout(() => setToastMessage(""), 3000);
    }
  }, [lang, setToastMessage]);

  useEffect(() => {
    if (!isAuthenticated) {
      setNotifications([]);
      setSmsLogs([]);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const unsubscribe = smsBus.subscribe((logOrFn) => {
      setSmsLogs(logOrFn);
    });
    return unsubscribe;
  }, []);

  const notificationCount = notifications.filter((n) => !n.isRead && !n.isOutbound).length;

  const notificationsContextValue = useMemo(() => ({
    notifications,
    setNotifications,
    notificationsPagination,
    smsLogs,
    setSmsLogs,
    showNotificationsDropdown,
    setShowNotificationsDropdown,
    notificationCount,
    fetchNotifications,
    handleSendNotification,
    handleMarkNotificationAsRead,
    handleDeleteNotification,
    handleUpdateNotification,
    handleDeleteAllNotifications,
  }), [
    notifications,
    notificationsPagination,
    smsLogs,
    showNotificationsDropdown,
    notificationCount,
    fetchNotifications,
    handleSendNotification,
    handleMarkNotificationAsRead,
    handleDeleteNotification,
    handleUpdateNotification,
    handleDeleteAllNotifications,
  ]);

  return (
    <NotificationsContext.Provider value={notificationsContextValue}>
      {children}
    </NotificationsContext.Provider>
  );
}
