import { useState, useEffect, useMemo, useCallback } from "react";
import { useApp } from "../context/AppContext";
import { useClasses } from "../contexts/Classes/useClasses";
import { useStudents } from "../contexts/Students/useStudents";
import { usePagination } from "../hooks/usePagination";
import { useReverbChannel } from "../hooks/useReverbChannel";
import PaginationBar from "./PaginationBar";
import { inAppMessagesService } from "../services/notifications/inAppMessages.service";
import {
  Plus,
  Search,
  Sparkles,
  Send,
  Play,
  Pause,
  Pencil,
  Trash2,
  X,
  Eye,
  MousePointerClick,
  XCircle,
  Smartphone,
  Tablet,
  Image as ImageIcon,
  Square,
  PanelTop,
  CreditCard,
  Users,
  Layers,
  GraduationCap,
  Upload,
  Check,
  Flame,
  Clock,
  ExternalLink,
  Navigation,
} from "lucide-react";

const LAYOUT_OPTIONS = [
  {
    id: "card",
    labelAr: "بطاقة",
    labelEn: "Card",
    icon: CreditCard,
    descAr: "صورة + عنوان + نص + زر إجراء",
    descEn: "Image + title + body + CTA",
  },
  {
    id: "modal",
    labelAr: "نافذة منبثقة",
    labelEn: "Modal",
    icon: Square,
    descAr: "رسالة مركزية واضحة ومختصرة",
    descEn: "Centered prominent dialog",
  },
  {
    id: "image_only",
    labelAr: "صورة فقط",
    labelEn: "Image only",
    icon: ImageIcon,
    descAr: "ملصق مرئي قابل للنقر",
    descEn: "Full clickable visual banner",
  },
  {
    id: "top_banner",
    labelAr: "شريط علوي",
    labelEn: "Top banner",
    icon: PanelTop,
    descAr: "شريط أنيق أعلى الشاشة",
    descEn: "Sleek top overlay strip",
  },
];

const APP_ROUTE_PRESETS = [
  { value: "/grades", labelAr: "الدرجات والشهادات", labelEn: "Grades & Reports" },
  { value: "/fees", labelAr: "الرسوم الدراسية", labelEn: "Tuition & Fees" },
  { value: "/assignments", labelAr: "الواجبات المدرسية", labelEn: "Assignments" },
  { value: "/exams", labelAr: "جداول الاختبارات", labelEn: "Exam Schedules" },
  { value: "/schedule", labelAr: "الجدول الأسبوعي", labelEn: "Weekly Schedule" },
  { value: "/attendance", labelAr: "سجل الحضور والغياب", labelEn: "Attendance" },
  { value: "/notifications", labelAr: "صفحة الإشعارات", labelEn: "Notifications" },
  { value: "/absence_request", labelAr: "طلب غياب جديد", labelEn: "New Absence Request" },
];

const DEFAULT_FORM = {
  id: null,
  title: "",
  body: "",
  layout: "card",
  background_color: "#FFFFFF",
  text_color: "#111827",
  portrait_image_url: "",
  landscape_image_url: "",
  use_same_image: true,
  primary_button_text: "",
  primary_button_color: "#1A73E8",
  primary_button_text_color: "#FFFFFF",
  primary_action_type: "route",
  primary_action_value: "/notifications",
  secondary_button_text: "",
  secondary_action_type: "dismiss",
  secondary_action_value: "",
  target_type: "all_parents",
  class_id: "",
  student_ids: [],
  trigger_event: "app_open",
  frequency: "once_per_user",
  priority: "high",
  status: "active",
  starts_at: "",
  ends_at: "",
  dispatch_now: true,
};

function toLocalInputValue(isoString) {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function InAppMessagingPanel() {
  const { lang, canAction, triggerConfirm, setToastMessage } = useApp();
  const { classes, fetchClasses } = useClasses();
  const { students, fetchStudents } = useStudents();

  const { page, perPage, search, setPage, setPerPage, setSearch } = usePagination({
    moduleKey: "in_app_messages",
  });

  const [campaigns, setCampaigns] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    paused: 0,
    draft: 0,
    impressions: 0,
    clicks: 0,
    dismissals: 0,
    firebase_configured: false,
  });
  const [pagination, setPagination] = useState({ total: 0, lastPage: 1, from: 0, to: 0 });
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("all");
  const [layoutFilter, setLayoutFilter] = useState("all");

  // Modal & Form State
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dispatchingId, setDispatchingId] = useState(null);
  const [previewOrientation, setPreviewOrientation] = useState("portrait"); // portrait | landscape
  const [form, setForm] = useState(DEFAULT_FORM);
  const [portraitFile, setPortraitFile] = useState(null);
  const [portraitPreview, setPortraitPreview] = useState("");
  const [landscapeFile, setLandscapeFile] = useState(null);
  const [landscapePreview, setLandscapePreview] = useState("");
  const [studentSearch, setStudentSearch] = useState("");
  const [studentGradeFilter, setStudentGradeFilter] = useState("");

  const notifyToast = useCallback(
    (msg) => {
      if (setToastMessage) setToastMessage(msg);
    },
    [setToastMessage]
  );

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set("page", page);
    params.set("per_page", perPage);
    if (search) params.set("search", search);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (layoutFilter !== "all") params.set("layout", layoutFilter);
    return `?${params.toString()}`;
  }, [page, perPage, search, statusFilter, layoutFilter]);

  const [refreshNonce, setRefreshNonce] = useState(0);

  const fetchCampaigns = useCallback(() => {
    setRefreshNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    inAppMessagesService
      .list(queryString)
      .then((res) => {
        if (!active || !res?.success) return;
        setCampaigns(res.campaigns || []);
        if (res.stats) setStats(res.stats);
        const total = res.total || 0;
        const cur = res.current_page || 1;
        const pp = res.per_page || perPage;
        setPagination({
          total,
          lastPage: res.last_page || 1,
          from: total === 0 ? 0 : (cur - 1) * pp + 1,
          to: Math.min(cur * pp, total),
        });
      })
      .catch((err) => {
        if (!active) return;
        notifyToast(
          err?.message || (lang === "ar" ? "فشل تحميل الحملات" : "Failed to load campaigns")
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [queryString, perPage, lang, notifyToast, refreshNonce]);

  useEffect(() => {
    fetchClasses();
    fetchStudents("?per_page=1000");
  }, [fetchClasses, fetchStudents]);

  useReverbChannel("public-in-app-messages", "in_app_messages_changed", () => {
    fetchCampaigns();
  });

  const openCreateModal = () => {
    setForm({
      ...DEFAULT_FORM,
      primary_button_text: lang === "ar" ? "عرض التفاصيل" : "View Details",
      secondary_button_text: lang === "ar" ? "لاحقاً" : "Later",
    });
    setPortraitFile(null);
    setPortraitPreview("");
    setLandscapeFile(null);
    setLandscapePreview("");
    setStudentSearch("");
    setStudentGradeFilter("");
    setPreviewOrientation("portrait");
    setShowModal(true);
  };

  const openEditModal = (c) => {
    setForm({
      id: c.id,
      title: c.title || "",
      body: c.body || "",
      layout: c.layout || "card",
      background_color: c.background_color || "#FFFFFF",
      text_color: c.text_color || "#111827",
      portrait_image_url: c.portrait_image_url || "",
      landscape_image_url: c.landscape_image_url || "",
      use_same_image: c.use_same_image !== false,
      primary_button_text: c.primary_button_text || "",
      primary_button_color: c.primary_button_color || "#1A73E8",
      primary_button_text_color: c.primary_button_text_color || "#FFFFFF",
      primary_action_type: c.primary_action_type || "none",
      primary_action_value: c.primary_action_value || "",
      secondary_button_text: c.secondary_button_text || "",
      secondary_action_type: c.secondary_action_type || "dismiss",
      secondary_action_value: c.secondary_action_value || "",
      target_type: c.target_type || "all_parents",
      class_id: c.class_id ? String(c.class_id) : "",
      student_ids: Array.isArray(c.student_ids) ? c.student_ids.map(Number) : [],
      trigger_event: c.trigger_event || "app_open",
      frequency: c.frequency || "once_per_user",
      priority: c.priority || "normal",
      status: c.status || "active",
      starts_at: toLocalInputValue(c.starts_at),
      ends_at: toLocalInputValue(c.ends_at),
      dispatch_now: false,
    });
    setPortraitFile(null);
    setPortraitPreview(c.portrait_image_url || "");
    setLandscapeFile(null);
    setLandscapePreview(c.landscape_image_url || "");
    setStudentSearch("");
    setStudentGradeFilter("");
    setPreviewOrientation("portrait");
    setShowModal(true);
  };

  const applyPreset = (key) => {
    if (key === "update") {
      setForm((f) => ({
        ...f,
        layout: "card",
        background_color: "#FFFFFF",
        text_color: "#062A5A",
        title: lang === "ar" ? "تحديث جديد لتطبيق ولي الأمر" : "New Parent App Update",
        body:
          lang === "ar"
            ? "يتوفر الآن إصدار محدث يتضمن تحسينات في عرض الدرجات والتنبيهات الفورية."
            : "A new version is now available with improved grades & instant alerts.",
        primary_button_text: lang === "ar" ? "حمل التطبيق" : "Update Now",
        primary_button_color: "#1A73E8",
        primary_button_text_color: "#FFFFFF",
        primary_action_type: "url",
        primary_action_value: "https://msaratwasel.tech",
      }));
    } else if (key === "fees") {
      setForm((f) => ({
        ...f,
        layout: "modal",
        background_color: "#062A5A",
        text_color: "#FFFFFF",
        title: lang === "ar" ? "تذكير بالرسوم الدراسية" : "Tuition Fee Reminder",
        body:
          lang === "ar"
            ? "نرجو التكرم بمراجعة كشف الحساب وسداد القسط المستحق لضمان استمرارية الخدمة."
            : "Please review your statement and settle the due tuition installment.",
        primary_button_text: lang === "ar" ? "مراجعة الرسوم" : "View Fees",
        primary_button_color: "#FFD230",
        primary_button_text_color: "#062A5A",
        primary_action_type: "route",
        primary_action_value: "/fees",
      }));
    } else if (key === "grades") {
      setForm((f) => ({
        ...f,
        layout: "top_banner",
        background_color: "#0F172A",
        text_color: "#FFFFFF",
        title: lang === "ar" ? "تم اعتماد النتائج الشهرية" : "Monthly Results Published",
        body:
          lang === "ar"
            ? "يمكنكم الآن الاطلاع على الشهادة الشهرية التفصيلية لابنكم."
            : "Your child's monthly grade report is now ready to view.",
        primary_button_text: lang === "ar" ? "عرض الدرجات" : "Open Grades",
        primary_button_color: "#22C55E",
        primary_button_text_color: "#FFFFFF",
        primary_action_type: "route",
        primary_action_value: "/grades",
      }));
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;

    if (!form.title.trim()) {
      notifyToast(lang === "ar" ? "يرجى إدخال عنوان الرسالة" : "Please enter message title");
      return;
    }
    if (form.target_type === "by_class" && !form.class_id) {
      notifyToast(lang === "ar" ? "يرجى اختيار الصف الدراسي المستهدف" : "Please select target class");
      return;
    }
    if (form.target_type === "by_student" && form.student_ids.length === 0) {
      notifyToast(lang === "ar" ? "يرجى تحديد طالب واحد على الأقل" : "Please select at least one student");
      return;
    }

    const fd = new FormData();
    fd.append("title", form.title.trim());
    if (form.body) fd.append("body", form.body.trim());
    fd.append("layout", form.layout);
    fd.append("background_color", form.background_color);
    fd.append("text_color", form.text_color);
    fd.append("use_same_image", form.use_same_image ? "1" : "0");

    if (portraitFile) {
      fd.append("portrait_image", portraitFile);
    } else if (form.portrait_image_url) {
      fd.append("portrait_image_url", form.portrait_image_url.trim());
    }

    if (!form.use_same_image) {
      if (landscapeFile) {
        fd.append("landscape_image", landscapeFile);
      } else if (form.landscape_image_url) {
        fd.append("landscape_image_url", form.landscape_image_url.trim());
      }
    }

    if (form.primary_button_text.trim()) {
      fd.append("primary_button_text", form.primary_button_text.trim());
      fd.append("primary_button_color", form.primary_button_color);
      fd.append("primary_button_text_color", form.primary_button_text_color);
      fd.append("primary_action_type", form.primary_action_type);
      if (form.primary_action_value) {
        fd.append("primary_action_value", form.primary_action_value.trim());
      }
    } else {
      fd.append("primary_action_type", "none");
    }

    if (form.secondary_button_text.trim()) {
      fd.append("secondary_button_text", form.secondary_button_text.trim());
      fd.append("secondary_action_type", form.secondary_action_type);
      if (form.secondary_action_value) {
        fd.append("secondary_action_value", form.secondary_action_value.trim());
      }
    }

    fd.append("target_type", form.target_type);
    if (form.target_type === "by_class" && form.class_id) {
      fd.append("class_id", form.class_id);
    }
    if (form.target_type === "by_student") {
      form.student_ids.forEach((sid) => fd.append("student_ids[]", String(sid)));
    }

    fd.append("trigger_event", form.trigger_event);
    fd.append("frequency", form.frequency);
    fd.append("priority", form.priority);
    fd.append("status", form.status);
    if (form.starts_at) fd.append("starts_at", new Date(form.starts_at).toISOString());
    if (form.ends_at) fd.append("ends_at", new Date(form.ends_at).toISOString());
    fd.append("dispatch_now", form.dispatch_now ? "1" : "0");

    setSaving(true);
    try {
      const res = form.id
        ? await inAppMessagesService.update(form.id, fd)
        : await inAppMessagesService.create(fd);

      if (res?.success) {
        const sent = res.dispatch?.sent_tokens_count;
        const msg =
          sent > 0
            ? lang === "ar"
              ? `تم الحفظ والإرسال عبر Firebase إلى ${sent} جهاز`
              : `Saved & dispatched via Firebase to ${sent} devices`
            : res.message || (lang === "ar" ? "تم حفظ الحملة بنجاح" : "Campaign saved");
        notifyToast(msg);
        setShowModal(false);
        fetchCampaigns();
      }
    } catch (err) {
      notifyToast(err?.message || (lang === "ar" ? "تعذر حفظ الحملة" : "Failed to save campaign"));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (c) => {
    const next = c.status === "active" ? "paused" : "active";
    try {
      const res = await inAppMessagesService.toggleStatus(c.id, next, next === "active");
      if (res?.success) {
        notifyToast(res.message);
        fetchCampaigns();
      }
    } catch (err) {
      notifyToast(err?.message || (lang === "ar" ? "فشل تحديث الحالة" : "Failed to update status"));
    }
  };

  const handleDispatchNow = async (c) => {
    setDispatchingId(c.id);
    try {
      const res = await inAppMessagesService.dispatchFirebase(c.id);
      if (res?.success) {
        notifyToast(res.message);
        fetchCampaigns();
      }
    } catch (err) {
      notifyToast(err?.message || (lang === "ar" ? "تعذر الإرسال عبر Firebase" : "Firebase dispatch failed"));
    } finally {
      setDispatchingId(null);
    }
  };

  const handleDelete = (c) => {
    triggerConfirm({
      title: lang === "ar" ? "حذف الحملة" : "Delete Campaign",
      message:
        lang === "ar"
          ? `هل أنت متأكد من حذف حملة "${c.title}"؟`
          : `Are you sure you want to delete "${c.title}"?`,
      onConfirm: async () => {
        try {
          const res = await inAppMessagesService.remove(c.id);
          if (res?.success) {
            notifyToast(res.message);
            fetchCampaigns();
          }
        } catch (err) {
          notifyToast(err?.message || (lang === "ar" ? "تعذر الحذف" : "Delete failed"));
        }
      },
    });
  };

  const effectivePortraitPreview = portraitPreview || form.portrait_image_url;
  const effectiveLandscapePreview = form.use_same_image
    ? effectivePortraitPreview
    : landscapePreview || form.landscape_image_url || effectivePortraitPreview;

  const previewImg =
    previewOrientation === "landscape" ? effectiveLandscapePreview : effectivePortraitPreview;

  const studentGrades = useMemo(() => {
    const set = new Set();
    (classes || []).forEach((c) => c.grade && set.add(c.grade));
    (students || []).forEach((s) => s.grade && set.add(s.grade));
    return Array.from(set);
  }, [classes, students]);

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return (students || []).filter((s) => {
      if (studentGradeFilter && s.grade !== studentGradeFilter) return false;
      if (!q) return true;
      const name = `${s.name || ""} ${s.name_ar || ""} ${s.name_en || ""}`.toLowerCase();
      return name.includes(q) || String(s.id).includes(q);
    });
  }, [students, studentSearch, studentGradeFilter]);

  const toggleStudentSelection = (id) => {
    const numId = Number(id);
    setForm((f) => {
      const exists = f.student_ids.includes(numId);
      return {
        ...f,
        student_ids: exists
          ? f.student_ids.filter((x) => x !== numId)
          : [...f.student_ids, numId],
      };
    });
  };

  const ctrTotal =
    stats.impressions > 0 ? ((stats.clicks / stats.impressions) * 100).toFixed(1) : "0.0";

  const layoutLabel = (layout) => {
    const found = LAYOUT_OPTIONS.find((l) => l.id === layout);
    return found ? (lang === "ar" ? found.labelAr : found.labelEn) : layout;
  };

  const targetLabel = (c) => {
    if (c.target_type === "all_parents") {
      return lang === "ar" ? "جميع أولياء الأمور" : "All Parents";
    }
    if (c.target_type === "by_class") {
      return lang === "ar"
        ? `الصف: ${c.class_name || `#${c.class_id}`}`
        : `Class: ${c.class_name || `#${c.class_id}`}`;
    }
    if (c.target_type === "by_student") {
      const count = Array.isArray(c.student_ids) ? c.student_ids.length : 0;
      const firstName = c.students?.[0]?.name;
      if (count === 1 && firstName) return `${lang === "ar" ? "الطالب" : "Student"}: ${firstName}`;
      return lang === "ar" ? `${count} طلاب محددين` : `${count} selected students`;
    }
    return c.target_type;
  };

  const statusBadge = (status) => {
    if (status === "active") {
      return {
        label: lang === "ar" ? "نشطة" : "Active",
        bg: "rgba(16, 185, 129, 0.12)",
        color: "#059669",
      };
    }
    if (status === "paused") {
      return {
        label: lang === "ar" ? "متوقفة" : "Paused",
        bg: "rgba(245, 158, 11, 0.14)",
        color: "#d97706",
      };
    }
    return {
      label: lang === "ar" ? "مسودة" : "Draft",
      bg: "rgba(100, 116, 139, 0.14)",
      color: "#64748b",
    };
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
      {/* Firebase Connection & Quick Info Strip */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "12px",
          flexWrap: "wrap",
          padding: "12px 18px",
          borderRadius: "16px",
          background: "var(--color-surface-alt)",
          border: "1.5px solid var(--color-border)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div
            style={{
              width: "36px",
              height: "36px",
              borderRadius: "11px",
              background: "linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Flame size={19} />
          </div>
          <div>
            <div style={{ fontSize: "13.5px", fontWeight: "800", color: "var(--color-text-primary)" }}>
              {lang === "ar"
                ? "بوابة الرسائل التفاعلية داخل التطبيق (Firebase In-App Messaging)"
                : "Interactive In-App Messaging Engine (Firebase FCM + Real-Time)"}
            </div>
            <div style={{ fontSize: "11.5px", color: "var(--color-text-secondary)", fontWeight: 500 }}>
              {lang === "ar"
                ? "صمّم رسائل Card و Modal و Top Banner و Image Only وأرسلها فورياً لتطبيق ولي الأمر عبر Firebase"
                : "Compose Card, Modal, Top Banner & Image Only campaigns and dispatch to the Parent App via Firebase"}
            </div>
          </div>
        </div>

        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "6px 12px",
            borderRadius: "999px",
            fontSize: "11.5px",
            fontWeight: "800",
            background: stats.firebase_configured
              ? "rgba(16, 185, 129, 0.12)"
              : "rgba(245, 158, 11, 0.12)",
            color: stats.firebase_configured ? "#059669" : "#b45309",
            border: `1px solid ${stats.firebase_configured ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.3)"}`,
          }}
        >
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background: stats.firebase_configured ? "#10b981" : "#f59e0b",
            }}
          />
          <span>
            {stats.firebase_configured
              ? lang === "ar"
                ? "Firebase FCM متصل وجاهز للإرسال الفوري"
                : "Firebase FCM Connected"
              : lang === "ar"
                ? "يعمل عبر مزامنة التطبيق (أضف ملف خدمة Firebase للإرسال الفوري)"
                : "App Sync Active (Add Firebase service account for instant push)"}
          </span>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="notif-stats-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">{stats.total}</span>
            <span className="notif-stat-label">
              {lang === "ar" ? "إجمالي الحملات" : "Total Campaigns"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{ background: "linear-gradient(135deg, #1e508e 0%, #103058 100%)" }}
          >
            <Smartphone size={22} />
          </div>
        </div>

        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">{stats.active}</span>
            <span className="notif-stat-label">
              {lang === "ar" ? "الحملات النشطة" : "Active Campaigns"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{ background: "linear-gradient(135deg, #10b981 0%, #047857 100%)" }}
          >
            <Play size={22} />
          </div>
        </div>

        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">{stats.impressions}</span>
            <span className="notif-stat-label">
              {lang === "ar" ? "إجمالي الظهور" : "Total Impressions"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{ background: "linear-gradient(135deg, #0284c7 0%, #0369a1 100%)" }}
          >
            <Eye size={22} />
          </div>
        </div>

        <div className="notif-stat-card">
          <div className="notif-stat-content">
            <span className="notif-stat-number">
              {stats.clicks} <span style={{ fontSize: "14px", opacity: 0.7 }}>({ctrTotal}%)</span>
            </span>
            <span className="notif-stat-label">
              {lang === "ar" ? "النقرات ونسبة التفاعل" : "Clicks & CTR"}
            </span>
          </div>
          <div
            className="notif-stat-icon-wrapper"
            style={{ background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)" }}
          >
            <MousePointerClick size={22} />
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="notif-toolbar-container no-print">
        <div className="notif-toolbar-top-row">
          <div className="notif-search-box">
            <Search size={16} className="notif-search-icon" />
            <input
              type="text"
              placeholder={
                lang === "ar" ? "ابحث في حملات In-App Messaging..." : "Search In-App campaigns..."
              }
              value={search || ""}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
            <select
              value={layoutFilter}
              onChange={(e) => {
                setLayoutFilter(e.target.value);
                setPage(1);
              }}
              style={{
                height: "42px",
                padding: "0 14px",
                borderRadius: "12px",
                border: "1.5px solid var(--color-border)",
                background: "var(--color-surface)",
                color: "var(--color-text-primary)",
                fontSize: "12.5px",
                fontWeight: "700",
                outline: "none",
              }}
            >
              <option value="all">{lang === "ar" ? "كل التصاميم" : "All Layouts"}</option>
              {LAYOUT_OPTIONS.map((l) => (
                <option key={l.id} value={l.id}>
                  {lang === "ar" ? l.labelAr : l.labelEn}
                </option>
              ))}
            </select>

            {canAction("communications", "create") && (
              <button
                type="button"
                onClick={openCreateModal}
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
                <span>{lang === "ar" ? "إنشاء حملة In-App جديدة" : "New In-App Campaign"}</span>
              </button>
            )}
          </div>
        </div>

        <div className="notif-filter-chips">
          {[
            { id: "all", ar: "الكل", en: "All", count: stats.total },
            { id: "active", ar: "نشطة", en: "Active", count: stats.active },
            { id: "paused", ar: "متوقفة", en: "Paused", count: stats.paused },
            { id: "draft", ar: "مسودات", en: "Drafts", count: stats.draft },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatusFilter(tab.id);
                setPage(1);
              }}
              className={`notif-chip-btn ${statusFilter === tab.id ? "active" : ""}`}
            >
              <span>{lang === "ar" ? tab.ar : tab.en}</span>
              <span className="notif-chip-counter">{tab.count}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Campaigns List */}
      {loading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              style={{
                height: "120px",
                borderRadius: "18px",
                backgroundColor: "var(--color-surface-alt)",
                border: "1.5px solid var(--color-border)",
                opacity: 0.6,
              }}
            />
          ))}
        </div>
      ) : campaigns.length === 0 ? (
        <div
          style={{
            padding: "56px 24px",
            textAlign: "center",
            backgroundColor: "var(--color-surface-alt)",
            borderRadius: "24px",
            border: "1.5px dashed var(--color-border)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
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
            <Smartphone size={30} />
          </div>
          <h3 style={{ margin: 0, fontSize: "16px", fontWeight: "800", color: "var(--color-text-primary)" }}>
            {lang === "ar" ? "لا توجد حملات In-App Messaging بعد" : "No In-App Campaigns Yet"}
          </h3>
          <p style={{ margin: 0, fontSize: "13px", color: "var(--color-text-secondary)", maxWidth: "420px" }}>
            {lang === "ar"
              ? "أنشئ أول رسالة تفاعلية لتظهر لأولياء الأمور داخل التطبيق بتصميم Card أو Modal أو Banner مع زر إجراء مباشر."
              : "Create your first interactive In-App campaign to engage parents with Card, Modal, Image Only, or Top Banner layouts."}
          </p>
          {canAction("communications", "create") && (
            <button
              type="button"
              onClick={openCreateModal}
              style={{
                marginTop: "6px",
                height: "40px",
                padding: "0 18px",
                borderRadius: "12px",
                border: "none",
                background: "var(--color-primary-ui)",
                color: "#fff",
                fontWeight: "800",
                fontSize: "13px",
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
              }}
            >
              <Plus size={16} />
              <span>{lang === "ar" ? "إنشاء أول حملة الآن" : "Create First Campaign"}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="notif-feed-list">
          {campaigns.map((c) => {
            const sb = statusBadge(c.status);
            return (
              <div
                key={c.id}
                className="notif-card-modern"
                style={{
                  borderRight: lang === "ar" ? `4px solid ${c.primary_button_color || "#1A73E8"}` : undefined,
                  borderLeft: lang !== "ar" ? `4px solid ${c.primary_button_color || "#1A73E8"}` : undefined,
                }}
              >
                <div className="notif-card-top">
                  <div style={{ display: "flex", alignItems: "center", gap: "14px", flex: 1 }}>
                    {/* Mini color / thumbnail preview */}
                    <div
                      style={{
                        width: "54px",
                        height: "54px",
                        borderRadius: "14px",
                        background: c.background_color || "#FFFFFF",
                        color: c.text_color || "#111827",
                        border: "1.5px solid var(--color-border)",
                        overflow: "hidden",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      {c.portrait_image_url ? (
                        <img
                          src={c.portrait_image_url}
                          alt={c.title}
                          style={{ width: "100%", height: "100%", objectFit: "cover" }}
                        />
                      ) : (
                        <Sparkles size={20} />
                      )}
                    </div>

                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                        <h4 className="notif-card-title">{c.title}</h4>
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: "999px",
                            fontSize: "11px",
                            fontWeight: "800",
                            background: sb.bg,
                            color: sb.color,
                          }}
                        >
                          {sb.label}
                        </span>
                        <span
                          style={{
                            padding: "3px 10px",
                            borderRadius: "999px",
                            fontSize: "11px",
                            fontWeight: "700",
                            background: "rgba(30, 80, 142, 0.08)",
                            color: "var(--color-primary-ui)",
                          }}
                        >
                          {layoutLabel(c.layout)}
                        </span>
                      </div>

                      <div className="notif-card-meta">
                        <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", fontWeight: 600 }}>
                          🎯 {targetLabel(c)}
                        </span>
                        <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", fontWeight: 600 }}>
                          ⚡{" "}
                          {c.trigger_event === "immediate"
                            ? lang === "ar"
                              ? "إظهار فوري"
                              : "Immediate"
                            : c.trigger_event === "dashboard_view"
                              ? lang === "ar"
                                ? "عند فتح الرئيسية"
                                : "Dashboard View"
                              : lang === "ar"
                                ? "عند فتح التطبيق"
                                : "App Open"}
                        </span>
                        <span style={{ fontSize: "12px", color: "var(--color-text-secondary)", fontWeight: 600 }}>
                          🔁{" "}
                          {c.frequency === "once_per_user"
                            ? lang === "ar"
                              ? "مرة واحدة لكل ولي أمر"
                              : "Once per user"
                            : c.frequency === "once_per_session"
                              ? lang === "ar"
                                ? "مرة بكل جلسة"
                                : "Once per session"
                              : lang === "ar"
                                ? "متكرر"
                                : "Unlimited"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="notif-action-btn-group">
                    {canAction("communications", "create") && (
                      <button
                        type="button"
                        onClick={() => handleDispatchNow(c)}
                        disabled={dispatchingId === c.id}
                        title={lang === "ar" ? "إرسال الآن عبر Firebase" : "Send now via Firebase"}
                        style={{
                          height: "34px",
                          padding: "0 12px",
                          borderRadius: "10px",
                          border: "none",
                          background: "linear-gradient(135deg, #f59e0b 0%, #ea580c 100%)",
                          color: "#fff",
                          fontSize: "12px",
                          fontWeight: "800",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          opacity: dispatchingId === c.id ? 0.6 : 1,
                        }}
                      >
                        <Send size={13} />
                        <span>{lang === "ar" ? "إرسال Firebase" : "Push Now"}</span>
                      </button>
                    )}

                    {canAction("communications", "update") && (
                      <button
                        type="button"
                        className="notif-icon-btn"
                        onClick={() => handleToggleStatus(c)}
                        title={
                          c.status === "active"
                            ? lang === "ar"
                              ? "إيقاف مؤقت"
                              : "Pause"
                            : lang === "ar"
                              ? "تفعيل"
                              : "Activate"
                        }
                      >
                        {c.status === "active" ? <Pause size={14} /> : <Play size={14} />}
                      </button>
                    )}

                    {canAction("communications", "update") && (
                      <button
                        type="button"
                        className="notif-icon-btn"
                        onClick={() => openEditModal(c)}
                        title={lang === "ar" ? "تعديل" : "Edit"}
                      >
                        <Pencil size={14} />
                      </button>
                    )}

                    {canAction("communications", "delete") && (
                      <button
                        type="button"
                        className="notif-icon-btn danger"
                        onClick={() => handleDelete(c)}
                        title={lang === "ar" ? "حذف" : "Delete"}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                {c.body && <p className="notif-card-body">{c.body}</p>}

                {/* Action button badge & Analytics Footer */}
                <div className="notif-card-footer" style={{ flexWrap: "wrap", gap: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
                    {c.primary_button_text && (
                      <span
                        style={{
                          padding: "4px 12px",
                          borderRadius: "8px",
                          background: c.primary_button_color || "#1A73E8",
                          color: c.primary_button_text_color || "#FFFFFF",
                          fontSize: "11.5px",
                          fontWeight: "800",
                        }}
                      >
                        {c.primary_button_text}
                        {c.primary_action_value ? ` → ${c.primary_action_value}` : ""}
                      </span>
                    )}
                    {(c.starts_at || c.ends_at) && (
                      <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                        <Clock size={13} />
                        {c.starts_at ? new Date(c.starts_at).toLocaleDateString() : "∞"} -{" "}
                        {c.ends_at ? new Date(c.ends_at).toLocaleDateString() : "∞"}
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                    <span title={lang === "ar" ? "مرات الظهور" : "Impressions"}>
                      👁️ <strong>{c.impressions_count}</strong>
                    </span>
                    <span title={lang === "ar" ? "النقرات" : "Clicks"}>
                      👆 <strong>{c.clicks_count}</strong> ({c.ctr}%)
                    </span>
                    <span title={lang === "ar" ? "الإغلاق" : "Dismissals"}>
                      <XCircle size={13} style={{ verticalAlign: "middle" }} />{" "}
                      <strong>{c.dismissals_count}</strong>
                    </span>
                  </div>
                </div>
              </div>
            );
          })}

          <div className="no-print" style={{ marginTop: "var(--space-md)" }}>
            <PaginationBar
              page={page}
              lastPage={pagination.lastPage}
              total={pagination.total}
              from={pagination.from}
              to={pagination.to}
              perPage={perPage}
              onPageChange={setPage}
              onPerPageChange={setPerPage}
              loading={loading}
              lang={lang}
            />
          </div>
        </div>
      )}

      {/* Composer Modal with Live Portrait / Landscape Device Preview */}
      {showModal && (
        <div
          className="modal-overlay no-print"
          style={{ backdropFilter: "blur(8px)", zIndex: 1200 }}
        >
          <div
            className="modal-container"
            style={{
              maxWidth: "1080px",
              width: "96vw",
              maxHeight: "92vh",
              borderRadius: "24px",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
          >
            <header
              className="modal-header"
              style={{
                padding: "18px 24px",
                borderBottom: "1px solid var(--color-border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "10px",
                    background: "var(--gradient-brand)",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Sparkles size={18} />
                </div>
                <div>
                  <h3 className="modal-title" style={{ margin: 0, fontSize: "16px", fontWeight: "800" }}>
                    {form.id
                      ? lang === "ar"
                        ? "تعديل حملة In-App Messaging"
                        : "Edit In-App Campaign"
                      : lang === "ar"
                        ? "تصميم حملة In-App Messaging جديدة"
                        : "Compose In-App Messaging Campaign"}
                  </h3>
                  <span style={{ fontSize: "11.5px", color: "var(--color-text-secondary)" }}>
                    {lang === "ar"
                      ? "تُعرض مباشرة داخل تطبيق ولي الأمر وتُرسل فورياً عبر Firebase"
                      : "Displayed inside the Parent App and dispatched immediately via Firebase"}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowModal(false)}
                style={{
                  background: "#ef4444",
                  color: "white",
                  width: "32px",
                  height: "32px",
                  borderRadius: "50%",
                  border: "none",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <X size={16} />
              </button>
            </header>

            <form
              onSubmit={handleSave}
              style={{ display: "flex", flexDirection: "column", flex: 1, overflow: "hidden" }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(0, 1.25fr) minmax(300px, 0.95fr)",
                  gap: "20px",
                  padding: "20px 24px",
                  overflowY: "auto",
                  flex: 1,
                }}
              >
                {/* Left Column: Campaign Builder */}
                <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                  {/* Quick Presets */}
                  <div className="preset-templates-container">
                    <button
                      type="button"
                      className="preset-template-chip"
                      onClick={() => applyPreset("update")}
                    >
                      <Smartphone size={13} />
                      <span>{lang === "ar" ? "قالب تحديث التطبيق" : "App Update"}</span>
                    </button>
                    <button
                      type="button"
                      className="preset-template-chip"
                      onClick={() => applyPreset("fees")}
                    >
                      <CreditCard size={13} />
                      <span>{lang === "ar" ? "قالب تذكير الرسوم" : "Fees Reminder"}</span>
                    </button>
                    <button
                      type="button"
                      className="preset-template-chip"
                      onClick={() => applyPreset("grades")}
                    >
                      <Sparkles size={13} />
                      <span>{lang === "ar" ? "قالب إعلان الدرجات" : "Grades Ready"}</span>
                    </button>
                  </div>

                  {/* 1. Message Layout (Card / Modal / Image Only / Top Banner) */}
                  <div>
                    <label style={labelStyle}>
                      {lang === "ar" ? "1. نمط الرسالة (Message Layout)" : "1. Message Layout"}
                    </label>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                        gap: "8px",
                      }}
                    >
                      {LAYOUT_OPTIONS.map((opt) => {
                        const Icon = opt.icon;
                        const active = form.layout === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setForm((f) => ({ ...f, layout: opt.id }))}
                            style={{
                              padding: "10px 6px",
                              borderRadius: "12px",
                              border: active
                                ? "2px solid var(--color-primary-ui)"
                                : "1.5px solid var(--color-border)",
                              background: active
                                ? "rgba(30, 80, 142, 0.08)"
                                : "var(--color-surface)",
                              color: active
                                ? "var(--color-primary-ui)"
                                : "var(--color-text-primary)",
                              cursor: "pointer",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              gap: "4px",
                              fontSize: "11.5px",
                              fontWeight: "800",
                            }}
                          >
                            <Icon size={18} />
                            <span>{lang === "ar" ? opt.labelAr : opt.labelEn}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 2. Colors & Text Content */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                    <div>
                      <label style={labelStyle}>
                        {lang === "ar" ? "لون الخلفية" : "Background Color"}
                      </label>
                      <div style={colorInputWrap}>
                        <input
                          type="color"
                          value={form.background_color}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, background_color: e.target.value.toUpperCase() }))
                          }
                          style={colorBoxStyle}
                        />
                        <input
                          type="text"
                          value={form.background_color}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, background_color: e.target.value }))
                          }
                          style={hexInputStyle}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={labelStyle}>
                        {lang === "ar" ? "لون النص" : "Text Color"}
                      </label>
                      <div style={colorInputWrap}>
                        <input
                          type="color"
                          value={form.text_color}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, text_color: e.target.value.toUpperCase() }))
                          }
                          style={colorBoxStyle}
                        />
                        <input
                          type="text"
                          value={form.text_color}
                          onChange={(e) => setForm((f) => ({ ...f, text_color: e.target.value }))}
                          style={hexInputStyle}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label style={labelStyle}>
                      {lang === "ar" ? "عنوان الرسالة *" : "Message Title *"}
                    </label>
                    <input
                      type="text"
                      required
                      value={form.title}
                      onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                      placeholder={
                        lang === "ar" ? "مثال: إعلان هام لأولياء الأمور" : "Example: Important Notice"
                      }
                      style={inputStyle}
                    />
                  </div>

                  {form.layout !== "image_only" && (
                    <div>
                      <label style={labelStyle}>
                        {lang === "ar" ? "نص الرسالة (اختياري)" : "Body (optional)"}
                      </label>
                      <textarea
                        rows={3}
                        value={form.body}
                        onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
                        placeholder={
                          lang === "ar"
                            ? "اكتب تفاصيل الرسالة التي ستظهر لولي الأمر..."
                            : "Enter message body..."
                        }
                        style={{ ...inputStyle, minHeight: "76px", resize: "vertical" }}
                      />
                    </div>
                  )}

                  {/* 3. Images (Portrait 3:2 + Landscape 1:1) */}
                  <div
                    style={{
                      padding: "12px",
                      borderRadius: "14px",
                      background: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    <label style={{ ...labelStyle, marginBottom: 0 }}>
                      {lang === "ar" ? "الصور (رفع مباشر أو رابط URL)" : "Images (Upload or URL)"}
                    </label>

                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <input
                        type="text"
                        value={form.portrait_image_url}
                        onChange={(e) => {
                          setForm((f) => ({ ...f, portrait_image_url: e.target.value }));
                          setPortraitFile(null);
                          setPortraitPreview("");
                        }}
                        placeholder={
                          lang === "ar"
                            ? "رابط صورة الوضع الطولي (3:2) https://..."
                            : "Portrait image URL (3:2)"
                        }
                        style={{ ...inputStyle, flex: 1 }}
                      />
                      <label style={uploadBtnStyle}>
                        <Upload size={15} />
                        <span>{lang === "ar" ? "رفع" : "Upload"}</span>
                        <input
                          type="file"
                          accept="image/*"
                          hidden
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setPortraitFile(file);
                              setPortraitPreview(URL.createObjectURL(file));
                            }
                          }}
                        />
                      </label>
                    </div>

                    <label
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "8px",
                        fontSize: "12px",
                        fontWeight: "700",
                        cursor: "pointer",
                        color: "var(--color-text-primary)",
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={form.use_same_image}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, use_same_image: e.target.checked }))
                        }
                      />
                      <span>
                        {lang === "ar"
                          ? "استخدام نفس الصورة للوضع الأفقي (Landscape)"
                          : "Use same image as portrait"}
                      </span>
                    </label>

                    {!form.use_same_image && (
                      <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                        <input
                          type="text"
                          value={form.landscape_image_url}
                          onChange={(e) => {
                            setForm((f) => ({ ...f, landscape_image_url: e.target.value }));
                            setLandscapeFile(null);
                            setLandscapePreview("");
                          }}
                          placeholder={
                            lang === "ar"
                              ? "رابط صورة الوضع الأفقي (1:1) https://..."
                              : "Landscape image URL (1:1)"
                          }
                          style={{ ...inputStyle, flex: 1 }}
                        />
                        <label style={uploadBtnStyle}>
                          <Upload size={15} />
                          <span>{lang === "ar" ? "رفع" : "Upload"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            hidden
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) {
                                setLandscapeFile(file);
                                setLandscapePreview(URL.createObjectURL(file));
                              }
                            }}
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  {/* 4. Primary Button & Action */}
                  <div
                    style={{
                      padding: "12px",
                      borderRadius: "14px",
                      background: "var(--color-surface)",
                      border: "1px solid var(--color-border)",
                      display: "flex",
                      flexDirection: "column",
                      gap: "10px",
                    }}
                  >
                    <label style={{ ...labelStyle, marginBottom: 0 }}>
                      {lang === "ar" ? "زر الإجراء الأساسي (Primary Button)" : "Primary Button & Action"}
                    </label>

                    <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr 1fr", gap: "8px" }}>
                      <input
                        type="text"
                        value={form.primary_button_text}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, primary_button_text: e.target.value }))
                        }
                        placeholder={lang === "ar" ? "نص الزر (مثال: حمل التطبيق)" : "Button text"}
                        style={inputStyle}
                      />
                      <div style={colorInputWrap}>
                        <input
                          type="color"
                          value={form.primary_button_color}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              primary_button_color: e.target.value.toUpperCase(),
                            }))
                          }
                          style={colorBoxStyle}
                        />
                        <input
                          type="text"
                          value={form.primary_button_color}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, primary_button_color: e.target.value }))
                          }
                          style={hexInputStyle}
                        />
                      </div>
                      <div style={colorInputWrap}>
                        <input
                          type="color"
                          value={form.primary_button_text_color}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              primary_button_text_color: e.target.value.toUpperCase(),
                            }))
                          }
                          style={colorBoxStyle}
                        />
                        <input
                          type="text"
                          value={form.primary_button_text_color}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, primary_button_text_color: e.target.value }))
                          }
                          style={hexInputStyle}
                        />
                      </div>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr", gap: "8px" }}>
                      <select
                        value={form.primary_action_type}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            primary_action_type: e.target.value,
                            primary_action_value:
                              e.target.value === "route"
                                ? "/notifications"
                                : e.target.value === "url"
                                  ? "https://"
                                  : "",
                          }))
                        }
                        style={inputStyle}
                      >
                        <option value="route">
                          {lang === "ar" ? "فتح شاشة بالتطبيق" : "In-App Route"}
                        </option>
                        <option value="url">
                          {lang === "ar" ? "فتح رابط خارجي URL" : "External URL"}
                        </option>
                        <option value="dismiss">
                          {lang === "ar" ? "إغلاق الرسالة فقط" : "Dismiss Only"}
                        </option>
                        <option value="none">{lang === "ar" ? "بدون إجراء" : "No Action"}</option>
                      </select>

                      {form.primary_action_type === "route" && (
                        <select
                          value={form.primary_action_value}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, primary_action_value: e.target.value }))
                          }
                          style={inputStyle}
                        >
                          {APP_ROUTE_PRESETS.map((r) => (
                            <option key={r.value} value={r.value}>
                              {lang === "ar" ? r.labelAr : r.labelEn} ({r.value})
                            </option>
                          ))}
                        </select>
                      )}

                      {form.primary_action_type === "url" && (
                        <input
                          type="url"
                          value={form.primary_action_value}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, primary_action_value: e.target.value }))
                          }
                          placeholder="https://msaratwasel.tech"
                          style={inputStyle}
                        />
                      )}
                    </div>

                    {(form.layout === "card" || form.layout === "modal") && (
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                        <input
                          type="text"
                          value={form.secondary_button_text}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, secondary_button_text: e.target.value }))
                          }
                          placeholder={
                            lang === "ar" ? "زر ثانوي اختياري (مثال: لاحقاً)" : "Secondary button (optional)"
                          }
                          style={inputStyle}
                        />
                        <select
                          value={form.secondary_action_type}
                          onChange={(e) =>
                            setForm((f) => ({ ...f, secondary_action_type: e.target.value }))
                          }
                          style={inputStyle}
                        >
                          <option value="dismiss">{lang === "ar" ? "إغلاق الرسالة" : "Dismiss"}</option>
                          <option value="route">{lang === "ar" ? "فتح شاشة" : "Open Route"}</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* 5. Targeting */}
                  <div>
                    <label style={labelStyle}>
                      {lang === "ar" ? "2. الفئة المستهدفة" : "2. Target Audience"}
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px" }}>
                      {[
                        { id: "all_parents", icon: Users, ar: "جميع أولياء الأمور", en: "All Parents" },
                        { id: "by_class", icon: Layers, ar: "صف دراسي محدد", en: "By Class" },
                        { id: "by_student", icon: GraduationCap, ar: "طلاب محددون", en: "By Student" },
                      ].map((t) => {
                        const Icon = t.icon;
                        const active = form.target_type === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setForm((f) => ({ ...f, target_type: t.id }))}
                            style={{
                              padding: "10px 8px",
                              borderRadius: "12px",
                              border: active
                                ? "2px solid var(--color-primary-ui)"
                                : "1.5px solid var(--color-border)",
                              background: active
                                ? "rgba(30, 80, 142, 0.08)"
                                : "var(--color-surface)",
                              color: active
                                ? "var(--color-primary-ui)"
                                : "var(--color-text-primary)",
                              cursor: "pointer",
                              fontSize: "12px",
                              fontWeight: "700",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "6px",
                            }}
                          >
                            <Icon size={15} />
                            <span>{lang === "ar" ? t.ar : t.en}</span>
                          </button>
                        );
                      })}
                    </div>

                    {form.target_type === "by_class" && (
                      <select
                        value={form.class_id}
                        onChange={(e) => setForm((f) => ({ ...f, class_id: e.target.value }))}
                        style={{ ...inputStyle, marginTop: "10px" }}
                      >
                        <option value="">
                          {lang === "ar" ? "-- اختر الصف الدراسي --" : "-- Select Class --"}
                        </option>
                        {(classes || []).map((cls) => (
                          <option key={cls.id} value={cls.id}>
                            {cls.name || `${cls.grade} - ${cls.section}`}
                          </option>
                        ))}
                      </select>
                    )}

                    {form.target_type === "by_student" && (
                      <div
                        style={{
                          marginTop: "10px",
                          padding: "10px",
                          borderRadius: "12px",
                          border: "1px solid var(--color-border)",
                          background: "var(--color-surface)",
                        }}
                      >
                        <div style={{ display: "flex", gap: "8px", marginBottom: "8px" }}>
                          <input
                            type="text"
                            value={studentSearch}
                            onChange={(e) => setStudentSearch(e.target.value)}
                            placeholder={lang === "ar" ? "ابحث باسم الطالب..." : "Search student..."}
                            style={{ ...inputStyle, flex: 1 }}
                          />
                          <select
                            value={studentGradeFilter}
                            onChange={(e) => setStudentGradeFilter(e.target.value)}
                            style={{ ...inputStyle, width: "160px" }}
                          >
                            <option value="">{lang === "ar" ? "كل الصفوف" : "All Grades"}</option>
                            {studentGrades.map((g) => (
                              <option key={g} value={g}>
                                {g}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div style={{ maxHeight: "140px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "4px" }}>
                          {filteredStudents.slice(0, 60).map((st) => {
                            const selected = form.student_ids.includes(Number(st.id));
                            return (
                              <button
                                key={st.id}
                                type="button"
                                onClick={() => toggleStudentSelection(st.id)}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  padding: "6px 10px",
                                  borderRadius: "8px",
                                  border: selected
                                    ? "1.5px solid var(--color-primary-ui)"
                                    : "1px solid var(--color-border)",
                                  background: selected ? "rgba(30, 80, 142, 0.08)" : "var(--color-surface-alt)",
                                  color: "var(--color-text-primary)",
                                  fontSize: "12px",
                                  fontWeight: "600",
                                  cursor: "pointer",
                                }}
                              >
                                <span>
                                  {st.name || st.name_ar || st.name_en} ({st.grade} - {st.section})
                                </span>
                                {selected && <Check size={14} color="var(--color-primary-ui)" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 6. Scheduling, Trigger, Frequency & Firebase Immediate Dispatch */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "10px" }}>
                    <div>
                      <label style={labelStyle}>{lang === "ar" ? "حدث العرض" : "Trigger"}</label>
                      <select
                        value={form.trigger_event}
                        onChange={(e) => setForm((f) => ({ ...f, trigger_event: e.target.value }))}
                        style={inputStyle}
                      >
                        <option value="app_open">{lang === "ar" ? "عند فتح التطبيق" : "App Open"}</option>
                        <option value="immediate">{lang === "ar" ? "فوري أثناء العمل" : "Immediate"}</option>
                        <option value="dashboard_view">{lang === "ar" ? "عند فتح الرئيسية" : "Dashboard View"}</option>
                      </select>
                    </div>

                    <div>
                      <label style={labelStyle}>{lang === "ar" ? "التكرار" : "Frequency"}</label>
                      <select
                        value={form.frequency}
                        onChange={(e) => setForm((f) => ({ ...f, frequency: e.target.value }))}
                        style={inputStyle}
                      >
                        <option value="once_per_user">
                          {lang === "ar" ? "مرة واحدة لكل ولي أمر" : "Once per user"}
                        </option>
                        <option value="once_per_session">
                          {lang === "ar" ? "مرة في كل جلسة" : "Once per session"}
                        </option>
                        <option value="unlimited">
                          {lang === "ar" ? "في كل مرة" : "Unlimited"}
                        </option>
                      </select>
                    </div>

                    <div>
                      <label style={labelStyle}>{lang === "ar" ? "الحالة" : "Status"}</label>
                      <select
                        value={form.status}
                        onChange={(e) => setForm((f) => ({ ...f, status: e.target.value }))}
                        style={inputStyle}
                      >
                        <option value="active">{lang === "ar" ? "نشطة" : "Active"}</option>
                        <option value="paused">{lang === "ar" ? "متوقفة" : "Paused"}</option>
                        <option value="draft">{lang === "ar" ? "مسودة" : "Draft"}</option>
                      </select>
                    </div>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
                    <div>
                      <label style={labelStyle}>{lang === "ar" ? "تاريخ البدء (اختياري)" : "Start Date"}</label>
                      <input
                        type="datetime-local"
                        value={form.starts_at}
                        onChange={(e) => setForm((f) => ({ ...f, starts_at: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>{lang === "ar" ? "تاريخ الانتهاء (اختياري)" : "End Date"}</label>
                      <input
                        type="datetime-local"
                        value={form.ends_at}
                        onChange={(e) => setForm((f) => ({ ...f, ends_at: e.target.value }))}
                        style={inputStyle}
                      />
                    </div>
                  </div>

                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "10px 14px",
                      borderRadius: "12px",
                      background: "rgba(245, 158, 11, 0.08)",
                      border: "1px solid rgba(245, 158, 11, 0.25)",
                      fontSize: "12.5px",
                      fontWeight: "700",
                      cursor: "pointer",
                      color: "var(--color-text-primary)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={form.dispatch_now}
                      onChange={(e) => setForm((f) => ({ ...f, dispatch_now: e.target.checked }))}
                    />
                    <Flame size={16} color="#ea580c" />
                    <span>
                      {lang === "ar"
                        ? "إرسال فوري عبر Firebase للأجهزة المفتوحة الآن"
                        : "Dispatch immediately via Firebase FCM"}
                    </span>
                  </label>
                </div>

                {/* Right Column: Interactive Live Phone Preview (Portrait & Landscape) */}
                <div
                  style={{
                    background: "var(--color-surface)",
                    borderRadius: "20px",
                    border: "1.5px solid var(--color-border)",
                    padding: "16px",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: "14px",
                    position: "sticky",
                    top: 0,
                    alignSelf: "start",
                  }}
                >
                  <div
                    style={{
                      width: "100%",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span style={{ fontSize: "13px", fontWeight: "800", color: "var(--color-text-primary)" }}>
                      {lang === "ar" ? "معاينة حية على الهاتف" : "Live Device Preview"}
                    </span>

                    <div style={{ display: "flex", gap: "6px" }}>
                      <button
                        type="button"
                        onClick={() => setPreviewOrientation("portrait")}
                        style={{
                          padding: "6px 10px",
                          borderRadius: "10px",
                          border: "1px solid var(--color-border)",
                          background:
                            previewOrientation === "portrait"
                              ? "var(--color-primary-ui)"
                              : "var(--color-surface-alt)",
                          color: previewOrientation === "portrait" ? "#fff" : "var(--color-text-secondary)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          fontSize: "11px",
                          fontWeight: "700",
                        }}
                      >
                        <Smartphone size={14} />
                        <span>{lang === "ar" ? "طولي" : "Portrait"}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setPreviewOrientation("landscape")}
                        style={{
                          padding: "6px 10px",
                          borderRadius: "10px",
                          border: "1px solid var(--color-border)",
                          background:
                            previewOrientation === "landscape"
                              ? "var(--color-primary-ui)"
                              : "var(--color-surface-alt)",
                          color: previewOrientation === "landscape" ? "#fff" : "var(--color-text-secondary)",
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          fontSize: "11px",
                          fontWeight: "700",
                        }}
                      >
                        <Tablet size={14} />
                        <span>{lang === "ar" ? "أفقي" : "Landscape"}</span>
                      </button>
                    </div>
                  </div>

                  {/* Phone Mockup Frame */}
                  <div
                    style={{
                      width: previewOrientation === "portrait" ? "270px" : "100%",
                      maxWidth: previewOrientation === "portrait" ? "270px" : "390px",
                      height: previewOrientation === "portrait" ? "490px" : "250px",
                      borderRadius: "28px",
                      border: "6px solid #0f172a",
                      background: "#e2e8f0",
                      position: "relative",
                      overflow: "hidden",
                      boxShadow: "0 20px 40px rgba(6, 42, 90, 0.18)",
                      display: "flex",
                      flexDirection: "column",
                      transition: "all 0.25s ease",
                    }}
                  >
                    {/* Simulated Parent App Header */}
                    <div
                      style={{
                        height: "46px",
                        background: "linear-gradient(135deg, #062A5A 0%, #14448A 100%)",
                        color: "#fff",
                        padding: "0 14px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        fontSize: "11px",
                        fontWeight: "800",
                      }}
                    >
                      <span>{lang === "ar" ? "تطبيق ولي الأمر" : "Anwar Parent"}</span>
                      <span style={{ opacity: 0.7 }}>9:41</span>
                    </div>

                    {/* Dimmed App Body Background */}
                    <div
                      style={{
                        flex: 1,
                        padding: "12px",
                        background: "rgba(15, 23, 42, 0.45)",
                        display: "flex",
                        alignItems: form.layout === "top_banner" ? "flex-start" : "center",
                        justifyContent: "center",
                      }}
                    >
                      {/* Top Banner Preview */}
                      {form.layout === "top_banner" && (
                        <div
                          style={{
                            width: "100%",
                            borderRadius: "16px",
                            background: form.background_color,
                            color: form.text_color,
                            padding: "12px",
                            boxShadow: "0 10px 25px rgba(0,0,0,0.22)",
                            display: "flex",
                            alignItems: "center",
                            gap: "10px",
                          }}
                        >
                          {previewImg && (
                            <img
                              src={previewImg}
                              alt="preview"
                              style={{
                                width: "44px",
                                height: "44px",
                                borderRadius: "10px",
                                objectFit: "cover",
                                flexShrink: 0,
                              }}
                            />
                          )}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: "12px", fontWeight: "800", marginBottom: "2px" }}>
                              {form.title || (lang === "ar" ? "عنوان الرسالة" : "Message Title")}
                            </div>
                            {form.body && (
                              <div style={{ fontSize: "10.5px", opacity: 0.82, lineHeight: 1.35 }}>
                                {form.body}
                              </div>
                            )}
                          </div>
                          {form.primary_button_text && (
                            <span
                              style={{
                                padding: "6px 10px",
                                borderRadius: "10px",
                                background: form.primary_button_color,
                                color: form.primary_button_text_color,
                                fontSize: "10px",
                                fontWeight: "800",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {form.primary_button_text}
                            </span>
                          )}
                        </div>
                      )}

                      {/* Image Only Preview */}
                      {form.layout === "image_only" && (
                        <div
                          style={{
                            width: "92%",
                            borderRadius: "18px",
                            overflow: "hidden",
                            background: form.background_color,
                            boxShadow: "0 16px 32px rgba(0,0,0,0.3)",
                            position: "relative",
                          }}
                        >
                          <span
                            style={{
                              position: "absolute",
                              top: "8px",
                              left: "8px",
                              width: "24px",
                              height: "24px",
                              borderRadius: "50%",
                              background: "rgba(0,0,0,0.55)",
                              color: "#fff",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "12px",
                            }}
                          >
                            ✕
                          </span>
                          {previewImg ? (
                            <img
                              src={previewImg}
                              alt="preview"
                              style={{ width: "100%", maxHeight: "220px", objectFit: "cover", display: "block" }}
                            />
                          ) : (
                            <div
                              style={{
                                height: "170px",
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                justifyContent: "center",
                                color: form.text_color,
                                gap: "6px",
                                fontSize: "11px",
                                fontWeight: "700",
                              }}
                            >
                              <ImageIcon size={28} />
                              <span>{form.title || (lang === "ar" ? "أضف صورة العرض" : "Add image URL")}</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Card & Modal Preview */}
                      {(form.layout === "card" || form.layout === "modal") && (
                        <div
                          style={{
                            width: "94%",
                            borderRadius: "20px",
                            background: form.background_color,
                            color: form.text_color,
                            overflow: "hidden",
                            boxShadow: "0 18px 36px rgba(0,0,0,0.28)",
                            position: "relative",
                            display: "flex",
                            flexDirection:
                              previewOrientation === "landscape" && form.layout === "card"
                                ? "row"
                                : "column",
                          }}
                        >
                          {previewImg && (
                            <img
                              src={previewImg}
                              alt="preview"
                              style={{
                                width:
                                  previewOrientation === "landscape" && form.layout === "card"
                                    ? "42%"
                                    : "100%",
                                height:
                                  previewOrientation === "landscape" && form.layout === "card"
                                    ? "100%"
                                    : form.layout === "card"
                                      ? "135px"
                                      : "100px",
                                objectFit: "cover",
                                display: "block",
                              }}
                            />
                          )}
                          <div style={{ padding: "14px", flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
                            <div
                              style={{
                                display: "flex",
                                justifyContent: "space-between",
                                alignItems: "flex-start",
                                gap: "8px",
                              }}
                            >
                              <div style={{ fontSize: "13.5px", fontWeight: "800", lineHeight: 1.3 }}>
                                {form.title || (lang === "ar" ? "عنوان الرسالة" : "Message Title")}
                              </div>
                              <span style={{ opacity: 0.55, fontSize: "12px" }}>✕</span>
                            </div>

                            {form.body && (
                              <div style={{ fontSize: "11.5px", opacity: 0.85, lineHeight: 1.45 }}>
                                {form.body}
                              </div>
                            )}

                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "flex-end",
                                gap: "8px",
                                marginTop: "6px",
                                flexWrap: "wrap",
                              }}
                            >
                              {form.secondary_button_text && (
                                <span
                                  style={{
                                    padding: "6px 12px",
                                    borderRadius: "10px",
                                    fontSize: "11px",
                                    fontWeight: "700",
                                    color: form.text_color,
                                    opacity: 0.8,
                                  }}
                                >
                                  {form.secondary_button_text}
                                </span>
                              )}
                              {form.primary_button_text && (
                                <span
                                  style={{
                                    padding: "7px 14px",
                                    borderRadius: "10px",
                                    background: form.primary_button_color,
                                    color: form.primary_button_text_color,
                                    fontSize: "11px",
                                    fontWeight: "800",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "4px",
                                  }}
                                >
                                  <span>{form.primary_button_text}</span>
                                  {form.primary_action_type === "url" ? (
                                    <ExternalLink size={11} />
                                  ) : form.primary_action_type === "route" ? (
                                    <Navigation size={11} />
                                  ) : null}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <footer
                style={{
                  padding: "14px 24px",
                  borderTop: "1px solid var(--color-border)",
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: "10px",
                  background: "var(--color-surface-alt)",
                }}
              >
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  style={{
                    height: "42px",
                    padding: "0 18px",
                    borderRadius: "12px",
                    border: "1.5px solid var(--color-border)",
                    background: "var(--color-surface)",
                    color: "var(--color-text-primary)",
                    fontWeight: "700",
                    cursor: "pointer",
                  }}
                >
                  {lang === "ar" ? "إلغاء" : "Cancel"}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    height: "42px",
                    padding: "0 22px",
                    borderRadius: "12px",
                    border: "none",
                    background: "var(--gradient-brand)",
                    color: "#fff",
                    fontWeight: "800",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    opacity: saving ? 0.65 : 1,
                  }}
                >
                  <Send size={16} />
                  <span>
                    {saving
                      ? lang === "ar"
                        ? "جاري الحفظ..."
                        : "Saving..."
                      : form.id
                        ? lang === "ar"
                          ? "حفظ التعديلات"
                          : "Save Changes"
                        : form.dispatch_now
                          ? lang === "ar"
                            ? "نشر وإرسال عبر Firebase"
                            : "Publish & Dispatch"
                          : lang === "ar"
                            ? "حفظ الحملة"
                            : "Save Campaign"}
                  </span>
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

const labelStyle = {
  display: "block",
  fontSize: "12px",
  fontWeight: "800",
  color: "var(--color-text-primary)",
  marginBottom: "6px",
};

const inputStyle = {
  width: "100%",
  padding: "9px 12px",
  borderRadius: "11px",
  border: "1.5px solid var(--color-border)",
  background: "var(--color-surface)",
  color: "var(--color-text-primary)",
  fontSize: "13px",
  fontWeight: "600",
  outline: "none",
  fontFamily: "inherit",
};

const colorInputWrap = {
  display: "flex",
  alignItems: "center",
  gap: "8px",
  padding: "5px 8px",
  borderRadius: "11px",
  border: "1.5px solid var(--color-border)",
  background: "var(--color-surface)",
};

const colorBoxStyle = {
  width: "28px",
  height: "28px",
  border: "none",
  borderRadius: "7px",
  cursor: "pointer",
  background: "transparent",
  padding: 0,
};

const hexInputStyle = {
  border: "none",
  background: "transparent",
  color: "var(--color-text-primary)",
  fontSize: "12.5px",
  fontWeight: "700",
  width: "100%",
  outline: "none",
};

const uploadBtnStyle = {
  height: "38px",
  padding: "0 12px",
  borderRadius: "10px",
  border: "1.5px solid var(--color-primary-ui)",
  color: "var(--color-primary-ui)",
  background: "rgba(30, 80, 142, 0.08)",
  fontSize: "12px",
  fontWeight: "800",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: "5px",
  whiteSpace: "nowrap",
};
