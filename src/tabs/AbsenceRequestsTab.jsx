import { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useStudents } from '../contexts/Students/useStudents';
import { useClasses } from '../contexts/Classes/useClasses';
import { useAttendance } from '../contexts/Attendance/useAttendance';
import { useAllowedClasses } from '../hooks/useAllowedClasses';
import { usePagination } from '../hooks/usePagination';
import PaginationBar from '../components/PaginationBar';
import { X, ArrowUp, ArrowDown, Search, Printer } from 'lucide-react';
import { openHtmlPrintPreview } from '../utils/printPreview';

export default function AbsenceRequestsTab() {
  const {
    lang,
    t,
    renderAvatar,
    setToastMessage,
    canAction
  } = useApp();

  const {
    classes,
    availableGrades,
    availableSections,
    fetchClasses,
  } = useClasses();

  const { allowedClasses, allowedGrades, allowedSections } = useAllowedClasses('absenceRequests');

  const {
    absenceRequests,
    absenceRequestsPagination,
    handleAbsenceDecision,
    attendanceRosterDate,
    setAttendanceRosterDate,
    handleManualAttendanceChange,
    fetchAbsenceRequests,
    loading
  } = useAttendance();

  const { students, handleManualAttendanceNoteChange, fetchStudents } = useStudents();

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
    sort,
    direction,
    filters,
    setPage,
    setPerPage,
    setSort,
    setSearch,
    setFilters,
    buildQueryString,
    goToPrevIfEmpty,
  } = usePagination({
    moduleKey: 'absence_requests',
    defaultFilters: { status: 'pending', date: getLocalTodayStr(), class_id: '' }
  });

  // Local tab/filters states
  const [absenceSubTab, setAbsenceSubTab] = useState('requests');
  const [attendanceRosterGrade, setAttendanceRosterGrade] = useState('الصف الأول');
  const [attendanceRosterSection, setAttendanceRosterSection] = useState('أ');

  const activeClass = allowedClasses.find(c => c.grade === attendanceRosterGrade && c.section === attendanceRosterSection) || (allowedClasses.length > 0 ? allowedClasses[0] : null);

  useEffect(() => {
    if (allowedClasses.length > 0) {
      const match = allowedClasses.find(c => c.grade === attendanceRosterGrade && c.section === attendanceRosterSection);
      if (!match) {
        setAttendanceRosterGrade(allowedClasses[0].grade);
        setAttendanceRosterSection(allowedClasses[0].section);
      }
    }
  }, [allowedClasses]);

  // Dynamic loaders
  const qs = buildQueryString();
  useEffect(() => {
    if (absenceSubTab === 'requests') {
      fetchAbsenceRequests(qs);
    }
  }, [fetchAbsenceRequests, qs, absenceSubTab]);

  useEffect(() => {
    if (absenceSubTab === 'roster' && activeClass) {
      // Load all students for the class roster
      const cleanClassId = activeClass.numericId || String(activeClass.id).replace(/\D/g, '');
      fetchStudents({ query: `?class_id=${cleanClassId}&per_page=100` });
    }
  }, [absenceSubTab, activeClass, fetchStudents]);

  useEffect(() => {
    const todayStr = getLocalTodayStr();
    setAttendanceRosterDate(todayStr);
    setFilters({ status: 'all', date: todayStr, class_id: '' });
    fetchClasses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const absenceFilter = filters.status || 'pending';
  const filterDate = filters.date || '';
  const filterClassId = filters.class_id || 'all';
  const dateSortOrder = direction || 'desc';

  const toggleDateSort = () => {
    const nextDir = direction === 'desc' ? 'asc' : 'desc';
    setSort('start_date', nextDir);
  };

  const shiftDate = (days) => {
    const base = filterDate ? new Date(`${filterDate}T00:00:00`) : new Date();
    base.setDate(base.getDate() + days);
    const yyyy = base.getFullYear();
    const mm = String(base.getMonth() + 1).padStart(2, '0');
    const dd = String(base.getDate()).padStart(2, '0');
    setFilters({ ...filters, date: `${yyyy}-${mm}-${dd}` });
  };

  const setQuickDate = (type) => {
    if (type === 'today') {
      setFilters({ ...filters, date: getLocalTodayStr() });
    } else if (type === 'yesterday') {
      setFilters({ ...filters, date: getLocalYesterdayStr() });
    } else if (type === 'all') {
      setFilters({ ...filters, date: '', status: 'all' });
    }
  };

  // Decision Modal state
  const [decisionModalOpen, setDecisionModalOpen] = useState(false);
  const [activeRequest, setActiveRequest] = useState(null);
  const [decisionType, setDecisionType] = useState(''); // 'approved' or 'rejected'
  const [decisionNote, setDecisionNote] = useState('');

  const filteredRequests = absenceRequests;

  const pendingRequestsCount = absenceRequestsPagination.total;

  const rosterStudents = useMemo(() => {
    return students.filter(s => s.grade === attendanceRosterGrade && s.section === attendanceRosterSection);
  }, [students, attendanceRosterGrade, attendanceRosterSection]);

  const openDecisionModal = (req, type) => {
    setActiveRequest(req);
    setDecisionType(type);
    setDecisionNote('');
    setDecisionModalOpen(true);
  };

  const handleActionClick = (reqOrId, type) => {
    const req = typeof reqOrId === 'object' ? reqOrId : absenceRequests.find(r => String(r.id) === String(reqOrId));
    if (req) {
      openDecisionModal(req, type);
    }
  };

  const handleModalSubmit = (e) => {
    e.preventDefault();
    if (decisionType === 'rejected' && !decisionNote.trim()) {
      setToastMessage(lang === 'ar' ? 'يجب إدخال سبب الرفض' : 'Rejection reason is required');
      setTimeout(() => setToastMessage(''), 3000);
      return;
    }
    handleAbsenceDecision(activeRequest.id, decisionType, decisionNote, students)
      .then((res) => {
        if (res && res.success) {
          fetchAbsenceRequests(buildQueryString());
        }
      });
    setDecisionModalOpen(false);
    setActiveRequest(null);
    setDecisionNote('');
  };

  const handlePrintAbsenceReport = () => {
    const list = filteredRequests || [];
    const dateRangeLabel = (filters.from_date && filters.to_date)
      ? `من ${filters.from_date} إلى ${filters.to_date}`
      : (filters.from_date ? `من ${filters.from_date}` : (filters.date ? filters.date : 'كافة التواريخ المسجلة'));

    const classLabel = filterClassId && filterClassId !== 'all'
      ? (() => {
          const c = (classes || []).find(cls => String(cls.id) === String(filterClassId));
          return c ? (c.name || `${c.grade} - ${c.section}`) : `فصل (${filterClassId})`;
        })()
      : 'جميع الصفوف والشعب';

    const statusLabel = absenceFilter === 'approved' ? 'المقبولة فقط'
      : absenceFilter === 'rejected' ? 'المرفوضة فقط'
      : absenceFilter === 'pending' ? 'قيد الانتظار فقط'
      : 'جميع الحالات';

    const rowsHtml = list.length === 0
      ? `<tr><td colspan="7" style="text-align:center;padding:16px;font-size:13px;color:#64748b;">لا توجد طلبات غياب مطابقة للمعايير المحددة</td></tr>`
      : list.map((req, idx) => {
          const st = (students || []).find(s => String(s.id) === String(req.studentId));
          const stName = st?.name || req.studentName || '-';
          const stClass = st ? `${st.grade} - ${st.section}` : (req.grade ? `${req.grade} - ${req.section}` : '-');
          const reqDate = req.date || req.start_date || '-';
          const reason = req.reason || req.reason_ar || '-';
          const statusText = req.status === 'approved' ? 'مقبول' : (req.status === 'rejected' ? 'مرفوض' : 'قيد الانتظار');
          const statusBg = req.status === 'approved' ? '#dcfce7;color:#15803d' : (req.status === 'rejected' ? '#fee2e2;color:#b91c1c' : '#fef3c7;color:#b45309');
          const note = req.adminNote || req.admin_note_ar || '-';

          return `
            <tr>
              <td style="text-align:center;font-weight:bold;">${idx + 1}</td>
              <td style="font-weight:bold;text-align:right;">${stName}</td>
              <td style="text-align:center;">${stClass}</td>
              <td style="text-align:center;direction:ltr;">${reqDate}</td>
              <td style="text-align:right;">${reason}</td>
              <td style="text-align:center;"><span style="display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:bold;background:${statusBg}">${statusText}</span></td>
              <td style="text-align:right;font-size:11px;">${note}</td>
            </tr>
          `;
        }).join('');

    const html = `
      <!DOCTYPE html>
      <html dir="rtl" lang="ar">
      <head>
        <meta charset="utf-8">
        <title>تقرير طلبات الغياب والأعذار المدرسية</title>
        <style>
          @page { size: A4 portrait; margin: 12mm 10mm; }
          body { font-family: 'Segoe UI', Tahoma, Arial, sans-serif; margin: 0; padding: 10px; color: #0f172a; direction: rtl; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0284c7; padding-bottom: 10px; margin-bottom: 12px; }
          .header-side { width: 30%; font-size: 11px; line-height: 1.5; font-weight: 600; }
          .header-center { width: 40%; text-align: center; }
          .header-center h2 { margin: 0; font-size: 17px; color: #0369a1; font-weight: 800; }
          .header-center p { margin: 4px 0 0; font-size: 12px; color: #475569; }
          .meta-box { display: flex; justify-content: space-between; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 6px 12px; font-size: 11.5px; margin-bottom: 12px; }
          .meta-box div { font-weight: 600; }
          table { width: 100%; border-collapse: collapse; font-size: 11.5px; margin-bottom: 20px; }
          th { background: #0369a1; color: #ffffff; padding: 6px 8px; border: 1px solid #0284c7; font-weight: bold; font-size: 11.5px; text-align: center; }
          td { padding: 5px 8px; border: 1px solid #cbd5e1; font-size: 11px; vertical-align: middle; }
          tr:nth-child(even) td { background-color: #f8fafc; }
          .signatures { display: flex; justify-content: space-between; margin-top: 30px; padding: 0 20px; font-size: 12px; font-weight: bold; }
          .sig-box { text-align: center; width: 25%; }
          .sig-line { margin-top: 35px; border-top: 1px dotted #94a3b8; }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="header-side" style="text-align: right;">
            <div>الجمهورية اليمنية</div>
            <div>وزارة التربية والتعليم</div>
            <div>مدارس أنوار العلى الأهلية النموذجية</div>
          </div>
          <div class="header-center">
            <h2>كشف طلبات الغياب والأعذار المقبولة</h2>
            <p>تقرير إداري رسمي موجه للإدارة المدرسية وشؤون الطلاب</p>
          </div>
          <div class="header-side" style="text-align: left;">
            <div>تاريخ الطباعة: ${new Date().toLocaleDateString('ar-EG')}</div>
            <div>الوقت: ${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</div>
          </div>
        </div>

        <div class="meta-box">
          <div>الفترة: <span style="color:#0369a1;">${dateRangeLabel}</span></div>
          <div>الفصل / الشعبة: <span style="color:#0369a1;">${classLabel}</span></div>
          <div>الحالة: <span style="color:#0369a1;">${statusLabel}</span></div>
          <div>إجمالي السجلات: <span style="color:#0369a1;">${list.length}</span></div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 5%;">م</th>
              <th style="width: 25%;">اسم الطالب</th>
              <th style="width: 15%;">الصف والشعبة</th>
              <th style="width: 12%;">تاريخ الغياب</th>
              <th style="width: 23%;">سبب الغياب المذكور</th>
              <th style="width: 10%;">حالة العذر</th>
              <th style="width: 10%;">ملاحظات الإدارة</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>

        <div class="signatures">
          <div class="sig-box">
            <div>المشرف / مسؤول الغياب</div>
            <div class="sig-line"></div>
          </div>
          <div class="sig-box">
            <div>وكيل شؤون الطلاب</div>
            <div class="sig-line"></div>
          </div>
          <div class="sig-box">
            <div>مدير المدرسة</div>
            <div class="sig-line"></div>
          </div>
        </div>
      </body>
      </html>
    `;

    openHtmlPrintPreview(html, {
      title: 'تقرير طلبات الغياب والأعذار المدرسية',
      landscape: false
    });
  };


  return (
    <div className="section-card">
      <div className="section-card-header no-print" style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '12px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
          <h3 className="section-card-title headline-small" style={{ fontSize: '18px', display: 'flex', alignItems: 'center', gap: '8px', margin: 0 }}>
            💼 {lang === 'ar' ? 'الحضور والغياب وطلبات الإذن' : 'Attendance & Absence Manager'}
          </h3>
          
          {/* Switch between requests list and daily roster */}
          <div className="tab-menu" style={{ display: 'flex', gap: '4px', backgroundColor: 'var(--color-surface)', padding: '4px', borderRadius: 'var(--radius-chip)' }}>
            <button 
              className={`chip ${absenceSubTab === 'requests' ? 'selected' : ''}`}
              onClick={() => setAbsenceSubTab('requests')}
              style={{ border: 'none', margin: 0 }}
            >
              ✉️ {lang === 'ar' ? 'طلبات الاستئذان' : 'Absence Requests'}
            </button>
            <button 
              className={`chip ${absenceSubTab === 'roster' ? 'selected' : ''}`}
              onClick={() => setAbsenceSubTab('roster')}
              style={{ border: 'none', margin: 0 }}
            >
              📋 {lang === 'ar' ? 'رصد الحضور اليومي' : 'Daily Roster Sheet'}
            </button>
          </div>
        </div>
      </div>      {absenceSubTab === 'requests' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          {/* Main Date & Class Archiving Workspace Bar */}
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            padding: '10px 14px',
            backgroundColor: 'var(--color-surface)',
            borderRadius: '12px',
            border: '1px solid var(--color-border)',
            marginBottom: '10px'
          }} className="no-print">
            {/* Row 1: Date Navigation Hub & Class Filter */}
            <div style={{
              display: 'flex',
              gap: '8px',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px dashed var(--color-border)',
              paddingBottom: '8px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--color-text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  📅 {lang === 'ar' ? 'فترة طلبات الغياب:' : 'Absence Date Range:'}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ fontSize: '11.5px', color: '#64748b' }}>{lang === 'ar' ? 'من:' : 'From:'}</span>
                  <input
                    type="date"
                    className="text-field"
                    value={filters.from_date || ''}
                    onChange={e => setFilters({ ...filters, from_date: e.target.value, date: '' })}
                    style={{
                      minHeight: '36px',
                      fontSize: '12.5px',
                      padding: '4px 8px',
                      borderRadius: '8px',
                      width: '135px',
                      fontWeight: '600',
                      backgroundColor: filters.from_date ? 'rgba(30, 80, 142, 0.08)' : 'var(--color-surface-alt)',
                      borderColor: filters.from_date ? 'var(--color-primary)' : 'var(--color-border)'
                    }}
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span style={{ fontSize: '11.5px', color: '#64748b' }}>{lang === 'ar' ? 'إلى:' : 'To:'}</span>
                  <input
                    type="date"
                    className="text-field"
                    value={filters.to_date || ''}
                    onChange={e => setFilters({ ...filters, to_date: e.target.value, date: '' })}
                    style={{
                      minHeight: '36px',
                      fontSize: '12.5px',
                      padding: '4px 8px',
                      borderRadius: '8px',
                      width: '135px',
                      fontWeight: '600',
                      backgroundColor: filters.to_date ? 'rgba(30, 80, 142, 0.08)' : 'var(--color-surface-alt)',
                      borderColor: filters.to_date ? 'var(--color-primary)' : 'var(--color-border)'
                    }}
                  />
                </div>

                {/* Quick Date Pills */}
                <div style={{ display: 'flex', gap: '4px', marginInlineStart: '4px' }}>
                  <button
                    type="button"
                    className={`chip ${filters.from_date === getLocalTodayStr() && filters.to_date === getLocalTodayStr() ? 'selected' : ''}`}
                    onClick={() => {
                      const t = getLocalTodayStr();
                      setFilters({ ...filters, from_date: t, to_date: t, date: '' });
                    }}
                    style={{ margin: 0, padding: '4px 8px', fontSize: '11px', border: 'none' }}
                  >
                    {lang === 'ar' ? 'اليوم' : 'Today'}
                  </button>
                  <button
                    type="button"
                    className={`chip ${filters.from_date === getLocalYesterdayStr() && filters.to_date === getLocalYesterdayStr() ? 'selected' : ''}`}
                    onClick={() => {
                      const y = getLocalYesterdayStr();
                      setFilters({ ...filters, from_date: y, to_date: y, date: '' });
                    }}
                    style={{ margin: 0, padding: '4px 8px', fontSize: '11px', border: 'none' }}
                  >
                    {lang === 'ar' ? 'أمس' : 'Yesterday'}
                  </button>
                  <button
                    type="button"
                    className={`chip ${!filters.from_date && !filters.to_date && !filters.date ? 'selected' : ''}`}
                    onClick={() => setFilters({ ...filters, from_date: '', to_date: '', date: '' })}
                    style={{ margin: 0, padding: '4px 8px', fontSize: '11px', border: 'none' }}
                  >
                    {lang === 'ar' ? 'الكل' : 'All'}
                  </button>
                </div>

                {/* Print A4 Report Button */}
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handlePrintAbsenceReport}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '0 12px',
                    height: '36px',
                    borderRadius: '8px',
                    fontSize: '12.5px',
                    fontWeight: 700,
                    marginInlineStart: 'auto',
                    cursor: 'pointer',
                    background: '#0284c7',
                    border: 'none',
                    color: '#ffffff'
                  }}
                >
                  <Printer size={15} />
                  <span>{lang === 'ar' ? 'معاينة وطباعة التقرير' : 'Print A4 Report'}</span>
                </button>
              </div>

              {/* Class Filter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '13px', fontWeight: 'bold', color: 'var(--color-text-secondary)' }}>
                  🏫 {lang === 'ar' ? 'الفصل:' : 'Class:'}
                </span>
                <select
                  className="text-field"
                  value={filterClassId}
                  onChange={e => setFilters({ ...filters, class_id: e.target.value === 'all' ? '' : e.target.value })}
                  style={{
                    minHeight: '38px',
                    fontSize: '12px',
                    padding: '4px 12px',
                    borderRadius: '10px',
                    minWidth: '160px',
                    backgroundColor: filterClassId !== 'all' ? 'rgba(30, 80, 142, 0.08)' : 'var(--color-surface-alt)',
                    borderColor: filterClassId !== 'all' ? 'var(--color-primary)' : 'var(--color-border)'
                  }}
                >
                  <option value="all">{lang === 'ar' ? '🏢 جميع الفصول' : 'All Classes'}</option>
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
            </div>

            {/* Row 2: Status, Search, and Sorting */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px'
            }}>
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                <button 
                  className={`chip ${absenceFilter === 'pending' ? 'selected' : ''}`}
                  onClick={() => setFilters({ ...filters, status: 'pending' })}
                >
                  ⏳ {t.pendingStatus}
                </button>
                <button 
                  className={`chip ${absenceFilter === 'all' && !filterDate ? 'selected' : ''}`}
                  onClick={() => setFilters({ ...filters, status: 'all', date: '' })}
                >
                  🗂️ {t.filterAll} ({absenceRequestsPagination.total})
                </button>

                {/* Search Box */}
                <div className="search-box" style={{ width: '220px', minHeight: '36px', margin: 0 }}>
                  <Search size={15} />
                  <input 
                    type="text"
                    className="text-field"
                    style={{ minHeight: '34px', fontSize: '12px' }}
                    placeholder={lang === 'ar' ? 'البحث باسم الطالب أو السبب...' : 'Search student or reason...'}
                    value={search || ''}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              <button 
                className="chip"
                onClick={toggleDateSort}
                style={{ 
                  border: '1px solid var(--color-border)', 
                  display: 'inline-flex', 
                  alignItems: 'center', 
                  gap: '6px',
                  cursor: 'pointer',
                  backgroundColor: 'var(--color-surface-alt)',
                  color: 'var(--color-text-primary)',
                  margin: 0
                }}
              >
                📅 {lang === 'ar' ? 'فرز بالتاريخ:' : 'Sort Date:'} 
                <span style={{ fontWeight: 'bold', color: 'var(--color-primary-ui)' }}>
                  {dateSortOrder === 'desc' ? (lang === 'ar' ? 'الأحدث أولاً' : 'Newest First') : (lang === 'ar' ? 'الأقدم أولاً' : 'Oldest First')}
                </span>
                {dateSortOrder === 'desc' ? <ArrowDown size={14} /> : <ArrowUp size={14} />}
              </button>
            </div>
          </div>

              {filteredRequests.length > 0 ? (
                <>
                  <div
                    className="students-table-container"
                    style={{
                      width: '100%',
                      maxWidth: '100%',
                      overflowX: 'hidden',
                      borderRadius: '10px',
                      border: '1px solid var(--color-border)',
                      boxShadow: 'none',
                      backgroundColor: 'var(--color-surface)'
                    }}
                  >
                    <table
                      className="students-table"
                      style={{
                        width: '100%',
                        minWidth: '100%',
                        tableLayout: 'fixed',
                        borderCollapse: 'collapse'
                      }}
                    >
                      <thead>
                        <tr style={{ background: 'var(--color-surface)', borderBottom: '2px solid var(--color-border)' }}>
                          <th style={{ width: '26%', padding: '7px 10px', fontSize: '11.5px', textAlign: 'right', fontWeight: '800' }}>
                            {t.studentName}
                          </th>
                          <th 
                            onClick={toggleDateSort}
                            style={{ width: '15%', padding: '7px 6px', fontSize: '11.5px', cursor: 'pointer', userSelect: 'none', textAlign: 'center', fontWeight: '800' }}
                            title={lang === 'ar' ? 'اضغط للفرز بالتاريخ' : 'Click to sort by date'}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                              <span>{t.requestedDate}</span>
                              {dateSortOrder === 'desc' ? <ArrowDown size={12} /> : <ArrowUp size={12} />}
                            </div>
                          </th>
                          <th style={{ width: '35%', padding: '7px 10px', fontSize: '11.5px', textAlign: 'right', fontWeight: '800' }}>
                            {t.absenceReason}
                          </th>
                          <th style={{ width: '11%', padding: '7px 6px', fontSize: '11.5px', textAlign: 'center', fontWeight: '800' }}>
                            {t.status}
                          </th>
                          <th className="no-print" style={{ width: '13%', padding: '7px 6px', fontSize: '11.5px', textAlign: 'center', fontWeight: '800' }}>
                            {t.actions}
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRequests.map((req) => {
                          const student = students.find(s => String(s.id) === String(req.studentId));
                          const studentClass = student ? `${student.grade} - ${student.section}` : (req.grade ? `${req.grade} - ${req.section}` : '');
                          return (
                            <tr
                              key={req.id}
                              style={{
                                height: '42px',
                                borderBottom: '1px solid var(--color-border)',
                                transition: 'background-color 0.1s ease'
                              }}
                            >
                              <td style={{ width: '26%', padding: '6px 10px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                                  <div style={{ width: '26px', height: '26px', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    {renderAvatar(student?.photo || req.studentPhoto, "👨‍🎓")}
                                  </div>
                                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', lineHeight: 1.25 }}>
                                    <div style={{ fontWeight: '700', fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {lang === 'ar' ? (student?.name || req.studentName) : (student?.nameEn || req.studentNameEn || req.studentName)}
                                    </div>
                                    <div style={{ fontSize: '9.5px', color: 'var(--color-text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {studentClass ? `${studentClass} | ` : ''}ID: {req.studentId}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td style={{ width: '15%', padding: '6px 4px', textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                                {req.date}
                              </td>
                              <td
                                style={{
                                  width: '35%',
                                  padding: '6px 10px',
                                  fontSize: '11.5px',
                                  fontWeight: '500',
                                  whiteSpace: 'normal',
                                  wordBreak: 'break-word',
                                  lineHeight: 1.35
                                }}
                              >
                                {req.reason}
                              </td>
                              <td style={{ width: '11%', padding: '6px 4px', textAlign: 'center' }}>
                                <span
                                  className={`badge-status ${req.status === 'pending' ? 'on-bus' : req.status === 'approved' ? 'checked-in' : 'absent'}`}
                                  style={{ padding: '2px 8px', fontSize: '10.5px', fontWeight: '700', whiteSpace: 'nowrap', display: 'inline-block' }}
                                >
                                  {req.status === 'pending' ? (lang === 'ar' ? 'قيد الانتظار' : 'Pending') : req.status === 'approved' ? (lang === 'ar' ? 'مقبول' : 'Approved') : (lang === 'ar' ? 'مرفوض' : 'Rejected')}
                                </span>
                              </td>
                              <td className="no-print" style={{ width: '13%', padding: '6px 4px', textAlign: 'center' }}>
                                {req.status === 'pending' ? (
                                  <div style={{ display: 'flex', gap: '4px', justifyContent: 'center' }}>
                                    {canAction('absenceRequests', 'approve', req.student?.class_id) && (
                                      <button 
                                        className="btn-filled"
                                        style={{ background: 'var(--gradient-success)', border: 'none', color: 'white', padding: '3px 8px', fontSize: '11px', borderRadius: '6px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                        onClick={() => handleActionClick(req, 'approved')}
                                      >
                                        ✓ {t.approveBtn || 'قبول'}
                                      </button>
                                    )}
                                    {canAction('absenceRequests', 'reject', req.student?.class_id) && (
                                      <button 
                                        className="btn-filled"
                                        style={{ background: 'var(--gradient-error)', border: 'none', color: 'white', padding: '3px 8px', fontSize: '11px', borderRadius: '6px', cursor: 'pointer', whiteSpace: 'nowrap' }}
                                        onClick={() => handleActionClick(req, 'rejected')}
                                      >
                                        ✗ {t.rejectBtn || 'رفض'}
                                      </button>
                                    )}
                                  </div>
                                ) : (
                                  <span style={{ fontSize: '11px', color: 'var(--color-text-secondary)', fontWeight: '600', whiteSpace: 'nowrap' }}>
                                    {req.status === 'approved' ? (
                                      <span style={{ color: 'var(--color-success)' }}>✓ {lang === 'ar' ? 'تمت الموافقة' : 'Approved'}</span>
                                    ) : (
                                      <span style={{ color: 'var(--color-error)' }}>✗ {lang === 'ar' ? 'تم الرفض' : 'Rejected'}</span>
                                    )}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="no-print" style={{ marginTop: 'var(--space-md)' }}>
                    <PaginationBar
                      page={page}
                      lastPage={absenceRequestsPagination.lastPage}
                      total={absenceRequestsPagination.total}
                      from={absenceRequestsPagination.from}
                      to={absenceRequestsPagination.to}
                      perPage={perPage}
                      onPageChange={setPage}
                      onPerPageChange={setPerPage}
                      loading={loading}
                      lang={lang}
                    />
                  </div>
                </>
              ) : (
                <div style={{ padding: '48px 24px', textAlign: 'center', backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-card)', border: '1px dashed var(--color-border)' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '32px' }}>
                      {search ? "🔍" : (filters.status || filters.date) ? "ℹ️" : "📂"}
                    </span>
                    <span style={{ fontWeight: '600', fontSize: '15px', color: 'var(--color-text-primary)' }}>
                      {search 
                        ? (lang === 'ar' ? 'لا توجد طلبات تطابق بحثك' : 'No matching requests found')
                        : (filters.status || filters.date)
                          ? (lang === 'ar' ? 'لا توجد طلبات تطابق التصفية المحددة' : 'No requests match the selected filters')
                          : (lang === 'ar' ? 'لا توجد طلبات غياب حالياً' : 'No absence requests found')
                      }
                    </span>
                    <span style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>
                      {search 
                        ? (lang === 'ar' ? 'جرب البحث بكلمة مفتاحية مختلفة' : 'Try searching for a different keyword')
                        : (filters.status || filters.date)
                          ? (lang === 'ar' ? 'جرب تغيير خيارات التصفية' : 'Try changing your filter selections')
                          : (lang === 'ar' ? 'لم يتم إضافة أي بيانات بعد' : 'No records have been added yet')
                      }
                    </span>
                  </div>
                </div>
              )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
          
          {/* Roster Filters Header */}
          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', padding: 'var(--space-md)', backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-card)', border: '1px solid var(--color-border)' }} className="no-print">
            <div className="form-group" style={{ margin: 0, minWidth: '160px' }}>
              <label className="form-label" style={{ fontSize: '12px', marginBottom: '6px' }}>{t.formGrade}</label>
              <select 
                className="text-field"
                style={{ height: '40px', padding: '0 var(--space-md)' }}
                value={attendanceRosterGrade}
                onChange={(e) => setAttendanceRosterGrade(e.target.value)}
              >
                {allowedGrades.map(g => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>
            </div>
            
            <div className="form-group" style={{ margin: 0, minWidth: '100px' }}>
              <label className="form-label" style={{ fontSize: '12px', marginBottom: '6px' }}>{t.formSection}</label>
              <select 
                className="text-field"
                style={{ height: '40px', padding: '0 var(--space-md)' }}
                value={attendanceRosterSection}
                onChange={(e) => setAttendanceRosterSection(e.target.value)}
              >
                {allowedSections.map(s => {
                  const secMap = { 'أ': 'A', 'ب': 'B', 'ج': 'C', 'د': 'D', 'هـ': 'E', 'و': 'F', 'ز': 'G' };
                  return (
                    <option key={s} value={s}>{lang === 'ar' ? s : (secMap[s] || s)}</option>
                  );
                })}
              </select>
            </div>

            <div className="form-group" style={{ margin: 0, minWidth: '160px' }}>
              <label className="form-label" style={{ fontSize: '12px', marginBottom: '6px' }}>{lang === 'ar' ? 'تاريخ التحضير' : 'Attendance Date'}</label>
              <input 
                type="date"
                className="text-field"
                style={{ height: '40px', padding: '0 var(--space-md)' }}
                value={attendanceRosterDate}
                onChange={(e) => setAttendanceRosterDate(e.target.value)}
              />
            </div>
          </div>

          {/* Roster Table Grid */}
          {rosterStudents.length > 0 ? (
            <div className="students-table-container">
                  <table className="students-table">
                    <thead>
                      <tr>
                        <th className="sticky-col-1">{t.studentId}</th>
                        <th className="sticky-col-2">{t.studentName}</th>
                        <th>{lang === 'ar' ? 'الحالة الحالية' : 'Current Status'}</th>
                        <th>{lang === 'ar' ? 'ملاحظة المعلم' : 'Teacher Note'}</th>
                        <th className="no-print" style={{ textAlign: 'center' }}>{lang === 'ar' ? 'رصد وتحديث الحضور' : 'Mark Attendance'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rosterStudents.map(student => {
                        // Check if there is an approved excuse for this student today
                        const hasExcuse = absenceRequests.some(r => r.studentId === student.id && r.requestedDate === attendanceRosterDate && r.status === 'approved');
                        return (
                          <tr key={student.id}>
                            <td className="sticky-col-1" style={{ fontFamily: 'var(--font-mono)' }}>{student.id}</td>
                            <td className="sticky-col-2" style={{ fontWeight: '600' }}>
                              {renderAvatar(student.photo, '👨‍🎓')}
                              {lang === 'ar' ? student.name : student.nameEn}
                            </td>
                            <td>
                              {student.status === 'absent' && hasExcuse ? (
                                <span className="badge-status" style={{ backgroundColor: 'rgba(37, 99, 235, 0.1)', color: 'var(--color-primary-ui)', border: '1px solid rgba(37, 99, 235, 0.3)' }}>
                                  🔵 {lang === 'ar' ? 'غائب بعذر مقبول' : 'Absent (Excused)'}
                                </span>
                              ) : (
                                <span className={`badge-status ${
                                  student.status === 'present' ? 'checked-in' : 'absent'
                                }`}>
                                  {student.status === 'present' ? t.present : t.absent}
                                </span>
                              )}
                            </td>
                            <td>
                              <input 
                                type="text" 
                                className="text-field"
                                style={{ height: '34px', padding: '4px 10px', fontSize: '12px', minWidth: '150px' }}
                                placeholder={lang === 'ar' ? 'ملاحظة المعلم (مثال: عذر طبي)...' : 'Teacher note...'}
                                value={student.attendanceNote || ''}
                                onChange={(e) => handleManualAttendanceNoteChange(student.id, e.target.value)}
                              />
                            </td>
                            <td className="no-print">
                              <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
                                <button
                                  className={`chip ${student.status === 'present' ? 'selected' : ''}`}
                                  style={{
                                    border: '1px solid rgba(22, 163, 74, 0.2)',
                                    color: student.status === 'present' ? '#ffffff' : 'var(--color-success)',
                                    backgroundColor: student.status === 'present' ? 'var(--color-success)' : 'transparent',
                                    cursor: 'pointer',
                                    margin: 0
                                  }}
                                  onClick={() => handleManualAttendanceChange(student.id, 'present', attendanceRosterDate, students)}
                                >
                                  🟢 {t.present}
                                </button>

                                <button
                                  className={`chip ${student.status === 'absent' ? 'selected' : ''}`}
                                  style={{
                                    border: '1px solid rgba(220, 38, 38, 0.2)',
                                    color: student.status === 'absent' ? '#ffffff' : 'var(--color-error)',
                                    backgroundColor: student.status === 'absent' ? 'var(--color-error)' : 'transparent',
                                    cursor: 'pointer',
                                    margin: 0
                                  }}
                                  onClick={() => handleManualAttendanceChange(student.id, 'absent', attendanceRosterDate, students)}
                                >
                                  🔴 {t.absent}
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '40px', color: 'var(--color-text-secondary)', backgroundColor: 'var(--color-surface)', borderRadius: 'var(--radius-card)' }}>
              ℹ️ {lang === 'ar' ? 'لا يوجد طلاب مسجلين في هذا الصف والشعبة حالياً.' : 'No registered students in this grade and section currently.'}
            </div>
          )}
        </div>
      )}

      {/* DECISION POPUP MODAL */}
      {decisionModalOpen && activeRequest && (
        <div className="modal-overlay no-print" style={{ zIndex: 1100 }}>
          <div className="modal-container" style={{ maxWidth: '500px' }}>
            <header className="modal-header">
              <h3 className="modal-title">
                {decisionType === 'approved' 
                  ? (lang === 'ar' ? '✅ قبول طلب الاستئذان' : '✅ Approve Absence Request') 
                  : (lang === 'ar' ? '❌ رفض طلب الاستئذان' : '❌ Reject Absence Request')
                }
              </h3>
              <button 
                className="modal-close-btn" 
                onClick={() => {
                  setDecisionModalOpen(false);
                  setActiveRequest(null);
                }}
              >
                <X size={20} strokeWidth={2.5} />
              </button>
            </header>

            <form onSubmit={handleModalSubmit}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-md)' }}>
                {/* Student Info */}
                <div style={{ backgroundColor: 'var(--color-surface-alt)', padding: '12px', borderRadius: '12px', border: '1px solid var(--color-border)', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <strong>{lang === 'ar' ? 'اسم الطالب:' : 'Student Name:'}</strong>
                    <span>{activeRequest.studentName}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
                    <strong>{lang === 'ar' ? 'تاريخ الغياب المطلوب:' : 'Requested Date:'}</strong>
                    <span>{activeRequest.requestedDate}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <strong>{lang === 'ar' ? 'السبب:' : 'Reason:'}</strong>
                    <div style={{ padding: '6px 10px', backgroundColor: 'var(--color-surface)', borderRadius: '8px', border: '1px solid var(--color-border)', fontSize: '12px' }}>
                      {lang === 'ar' ? activeRequest.reason : (activeRequest.reasonEn || activeRequest.reason)}
                    </div>
                  </div>
                </div>

                {/* Input Decision Note */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 'bold' }}>
                    {decisionType === 'rejected' 
                      ? (lang === 'ar' ? 'سبب الرفض (مطلوب):' : 'Rejection Reason (Required):') 
                      : (lang === 'ar' ? 'ملاحظات إضافية (اختياري):' : 'Additional Notes (Optional):')
                    }
                  </label>
                  <textarea
                    className="text-field"
                    value={decisionNote}
                    onChange={(e) => setDecisionNote(e.target.value)}
                    placeholder={decisionType === 'rejected' 
                      ? (lang === 'ar' ? 'يرجى كتابة سبب رفض طلب الاستئذان بالتفصيل لتوضيحه لولي الأمر...' : 'Write reason for rejecting this leave request...') 
                      : (lang === 'ar' ? 'اكتب ملاحظات القبول (مثال: تمت الموافقة بعذر طبي)...' : 'Write approval note (e.g. Approved with medical note)...')
                    }
                    style={{ minHeight: '100px', resize: 'vertical', fontSize: '13px', padding: '10px' }}
                    required={decisionType === 'rejected'}
                  />
                </div>
              </div>

              <footer className="modal-footer" style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn-elevated"
                  onClick={() => {
                    setDecisionModalOpen(false);
                    setActiveRequest(null);
                  }}
                  style={{ minHeight: '40px', padding: '0 16px' }}
                >
                  {lang === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="btn-filled"
                  style={{
                    minHeight: '40px',
                    padding: '0 16px',
                    backgroundColor: decisionType === 'approved' ? 'var(--color-success, #16a34a)' : 'var(--color-error, #dc2626)',
                    borderColor: 'transparent',
                    color: 'white',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    fontWeight: '600'
                  }}
                >
                  {decisionType === 'approved' 
                    ? (lang === 'ar' ? '✓ تأكيد القبول والموافقة' : '✓ Confirm & Approve') 
                    : (lang === 'ar' ? '✗ تأكيد الرفض' : '✗ Confirm Rejection')
                  }
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
