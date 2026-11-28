import { memo, useEffect, useMemo, useState } from 'react';
import { Award, Printer, Send, ArrowUpDown, Search, CheckCircle2, UserCheck, UserX } from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useStudents } from '../../contexts/Students/useStudents';
import { useSubjects } from '../../contexts/Subjects/useSubjects';
import { useClasses } from '../../contexts/Classes/useClasses';
import {
  getSubjectPeriodGrade,
  getGradeDistribution,
  getGradeEstimate,
  assignDenseRanks,
  compareArabicNames,
  roundGrade,
  roundOneDecimal,
  formatOneDecimal,
} from '../../utils/gradesHelper';
import { controlBoardService } from '../../services/control/controlBoard.service';

const getRankLabel = (rank) => {
  if (rank === 1) return '🥇 الأول';
  if (rank === 2) return '🥈 الثاني';
  if (rank === 3) return '🥉 الثالث';
  if (rank === 4) return '🏅 الرابع';
  if (rank === 5) return '🏅 الخامس';
  return `${rank}`;
};

const FinalResultsView = memo(function FinalResultsView({ selectedClass, onPrintResults }) {
  const {
    lang,
    getStudentDetailedGrades,
    setToastMessage,
    triggerConfirm,
  } = useApp();

  const { students, loading: studentsLoading, studentsError, refetchStudents } = useStudents();
  const { subjects } = useSubjects();
  const { classes } = useClasses();

  const [scope, setScope] = useState('yearly'); // 'term1' | 'term2' | 'yearly'
  const [passingPct, setPassingPct] = useState(50);
  const [sortByRank, setSortByRank] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [selectedStudentIds, setSelectedStudentIds] = useState(() => new Set());
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [showTopPanel, setShowTopPanel] = useState(false);
  const [topBranchFilter, setTopBranchFilter] = useState('all');
  const [topGroups, setTopGroups] = useState([]);
  const [loadingTop, setLoadingTop] = useState(false);

  const fetchTopStudents = async (branch = topBranchFilter) => {
    setLoadingTop(true);
    try {
      const qs = new URLSearchParams({ scope, passing_pct: String(passingPct) });
      if (branch === 'boys' || branch === 'girls') qs.set('branch', branch);
      const res = await api.get(`/api/grades/top-students?${qs.toString()}`);
      setTopGroups(res?.groups || []);
    } catch (e) {
      setToastMessage?.(e?.message || 'تعذر تحميل قائمة الأوائل المعتمدة.');
    } finally {
      setLoadingTop(false);
    }
  };

  useEffect(() => {
    if (showTopPanel) {
      fetchTopStudents(topBranchFilter);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showTopPanel, scope, passingPct, topBranchFilter]);

  useEffect(() => {
    setSelectedStudentIds(new Set());
    setStudentSearchQuery('');
  }, [selectedClass, scope]);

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

  // رقم الجلوس والرقم السري (من الكنترول) لإظهارهما في كشف النتائج
  const [controlNums, setControlNums] = useState({});
  const controlClassId = Number(targetClassObj?.numericId || String(targetClassObj?.id ?? '').replace(/\D/g, '')) || null;
  useEffect(() => {
    if (!controlClassId) return undefined;
    let cancelled = false;
    controlBoardService.getStudents(controlClassId)
      .then((res) => {
        if (cancelled) return;
        const m = {};
        (res?.students || []).forEach((x) => { m[String(x.id)] = { seat: x.seat_number, secret: x.secret_number }; });
        setControlNums(m);
      })
      .catch(() => { if (!cancelled) setControlNums({}); });
    return () => { cancelled = true; };
  }, [controlClassId]);

  const classStudents = useMemo(() => {
    if (!selectedClass) return [];
    return students.filter((s) => {
      if (targetClassId && s.class_id && Number(s.class_id) === Number(targetClassId)) return true;
      return `${s.grade} - ${s.section}` === selectedClass || `${s.grade_ar} - ${s.section_ar}` === selectedClass;
    });
  }, [students, selectedClass, targetClassId]);

  const classSubjects = useMemo(() => {
    const teacherMap = targetClassObj?.subjectTeachers || targetClassObj?.subject_teachers || {};
    const allowedNames = new Set([
      ...(targetClassObj?.subjects || []),
      ...Object.keys(teacherMap),
    ]);

    const periodKey = scope === 'yearly' ? 'yearlyTotal' : 'termTotal';
    const termKey = scope === 'term2' ? 'term2' : 'term1';

    (subjects || []).forEach((s) => {
      const subName = s.name || s.name_ar;
      if (!subName || allowedNames.has(subName)) return;
      const hasRecordedGrade = classStudents.some((st) => {
        const val = getSubjectPeriodGrade(st.id, subName, termKey, periodKey, getStudentDetailedGrades);
        return val !== null && val !== undefined && Number(val) > 0;
      });
      if (hasRecordedGrade) allowedNames.add(subName);
    });

    if (allowedNames.size > 0) {
      return (subjects || []).filter((s) => allowedNames.has(s.name || s.name_ar));
    }
    return subjects || [];
  }, [subjects, targetClassObj, classStudents, scope, getStudentDetailedGrades]);

  const subjectNames = useMemo(
    () => classSubjects.map((s) => s.name || s.name_ar).filter(Boolean),
    [classSubjects]
  );

  const subjectConfigs = useMemo(() => targetClassObj?.subjectConfigs || {}, [targetClassObj]);

  const basicSubjectNames = useMemo(
    () => subjectNames.filter((subName) => (subjectConfigs[subName]?.subject_type || 'basic') === 'basic'),
    [subjectNames, subjectConfigs]
  );

  const visibleSubjectNames = useMemo(
    () => subjectNames.filter((subName) => {
      const cfg = subjectConfigs[subName];
      const stType = cfg?.subject_type || 'basic';
      if (stType === 'basic') return true;
      if (stType === 'internal') return cfg?.show_in_control === true;
      return cfg?.show_in_grade_sheet !== false;
    }),
    [subjectNames, subjectConfigs]
  );

  const dist = useMemo(() => getGradeDistribution(selectedClass), [selectedClass]);
  const maxPerSubject = scope === 'yearly'
    ? (dist.isMinisterial ? 200 : 100)
    : dist.termMax;
  const maxTotal = Math.max(1, basicSubjectNames.length) * maxPerSubject;

  const computedRows = useMemo(() => {
    const rows = classStudents.map((st) => {
      const subjectScores = {};
      let total = 0;
      let rawTotal = 0;
      let hasIncompleteBasic = false;
      let scoredSubjectsCount = 0;

      visibleSubjectNames.forEach((subName) => {
        const isDescriptive = subjectConfigs[subName]?.subject_type === 'descriptive';
        if (isDescriptive) {
          const termKey = scope === 'term2' ? 'term2' : 'term1';
          const sData = getStudentDetailedGrades?.(st.id, subName, termKey) || {};
          subjectScores[subName] = sData.descriptiveGrade || '-';
          return;
        }

        const t1Data = getStudentDetailedGrades?.(st.id, subName, 'term1') || {};
        const t2Data = getStudentDetailedGrades?.(st.id, subName, 'term2') || {};
        const isSubComplete = scope === 'term1'
          ? Boolean(t1Data.final_recorded)
          : scope === 'term2'
            ? Boolean(t2Data.final_recorded)
            : (Boolean(t1Data.final_recorded) && Boolean(t2Data.final_recorded));

        let val;
        if (scope === 'term1') {
          val = getSubjectPeriodGrade(st.id, subName, 'term1', 'termTotal', getStudentDetailedGrades);
        } else if (scope === 'term2') {
          val = getSubjectPeriodGrade(st.id, subName, 'term2', 'termTotal', getStudentDetailedGrades);
        } else {
          val = getSubjectPeriodGrade(st.id, subName, 'term1', 'yearlyTotal', getStudentDetailedGrades);
        }

        const isInternal = subjectConfigs[subName]?.subject_type === 'internal';
        if (val !== null && val !== undefined && val !== '' && !isNaN(Number(val))) {
          const roundedVal = roundGrade(val);
          subjectScores[subName] = roundedVal;
          if (!isInternal) {
            rawTotal += roundedVal;
            scoredSubjectsCount++;
            if (isSubComplete) {
              total += roundedVal;
            } else {
              hasIncompleteBasic = true;
            }
          }
        } else {
          if (!isInternal) {
            hasIncompleteBasic = true;
          }
          subjectScores[subName] = '-';
        }
      });

      total = roundGrade(total);
      rawTotal = roundGrade(rawTotal);
      const isComplete = !hasIncompleteBasic && scoredSubjectsCount === basicSubjectNames.length && basicSubjectNames.length > 0;
      const displayTotal = isComplete ? total : (rawTotal > 0 ? rawTotal : null);
      const pct = maxTotal > 0 && displayTotal !== null
        ? roundOneDecimal(Math.min(100, (displayTotal / maxTotal) * 100))
        : null;

      return {
        student: st,
        name: lang === 'ar' ? (st.name || st.name_ar) : (st.nameEn || st.name),
        subjectScores,
        isComplete,
        rawTotal,
        total: displayTotal,
        percentage: pct,
        percentageText: pct !== null ? formatOneDecimal(pct) : '-',
        estimate: isComplete ? getGradeEstimate(pct) : (rawTotal > 0 ? `${getGradeEstimate(pct)} (رصد جزئي)` : 'غير مرصود'),
        passed: isComplete ? pct >= passingPct : null,
      };
    });

    // Dense Ranking only for complete basic-subject results or rows with positive score
    const scoredRows = rows.filter((r) => r.isComplete || r.rawTotal > 0);
    const ranked = assignDenseRanks(scoredRows, (r) => r.total ?? r.rawTotal, (r) => r.name);
    const rankMap = new Map(ranked.map((r) => [r.student.id, r.rank]));
    const withRanks = rows.map((r) => ({
      ...r,
      rank: rankMap.get(r.student.id) || null,
    }));

    if (sortByRank) {
      return [...withRanks].sort((a, b) => {
        if (a.isComplete && !b.isComplete) return -1;
        if (!a.isComplete && b.isComplete) return 1;
        if (a.rank !== null && b.rank !== null && a.rank !== b.rank) {
          return a.rank - b.rank;
        }
        if (a.rank !== null && b.rank === null) return -1;
        if (a.rank === null && b.rank !== null) return 1;
        const bScore = b.total ?? b.rawTotal ?? -1;
        const aScore = a.total ?? a.rawTotal ?? -1;
        if (bScore !== aScore) {
          return bScore - aScore;
        }
        return compareArabicNames(a.name, b.name);
      });
    }
    return [...withRanks].sort((a, b) => compareArabicNames(a.name, b.name));
  }, [classStudents, visibleSubjectNames, basicSubjectNames, subjectConfigs, scope, maxTotal, passingPct, sortByRank, getStudentDetailedGrades, lang]);

  const topFive = useMemo(() => {
    const eligible = computedRows
      .filter((r) => r.isComplete && r.rank !== null)
      .sort((a, b) => (a.rank - b.rank) || compareArabicNames(a.name, b.name));
    if (eligible.length <= 5) return eligible;
    const cutoffTotal = eligible[4].total ?? eligible[4].rawTotal;
    return eligible.filter((r) => (r.total ?? r.rawTotal) >= cutoffTotal);
  }, [computedRows]);

  const stats = useMemo(() => {
    const completeRows = computedRows.filter((r) => r.isComplete);
    const count = classStudents.length;
    const passedCount = completeRows.filter((r) => r.passed).length;
    const failedCount = completeRows.filter((r) => r.passed === false).length;
    const incompleteCount = computedRows.length - completeRows.length;
    const passRate = count > 0 && completeRows.length > 0 ? Math.round((passedCount / completeRows.length) * 100) : 0;
    return { count, completeCount: completeRows.length, incompleteCount, passedCount, failedCount, passRate };
  }, [computedRows, classStudents.length]);

  const scopeLabel = scope === 'term1'
    ? (lang === 'ar' ? 'نصف العام (الترم الأول)' : 'Term 1')
    : scope === 'term2'
      ? (lang === 'ar' ? 'الترم الثاني' : 'Term 2')
      : (lang === 'ar' ? 'نهاية العام الدراسي' : 'Yearly Final');

  const displayedRows = useMemo(() => {
    if (!studentSearchQuery.trim()) return computedRows;
    const q = studentSearchQuery.trim().toLowerCase();
    return computedRows.filter((r) => (r.name || '').toLowerCase().includes(q));
  }, [computedRows, studentSearchQuery]);

  const toggleSelectStudent = (id) => {
    setSelectedStudentIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllStudents = () => {
    setSelectedStudentIds(new Set(computedRows.map((r) => r.student.id)));
  };

  const clearSelection = () => {
    setSelectedStudentIds(new Set());
  };

  const handleSendToParents = () => {
    if (!targetClassId || computedRows.length === 0) return;
    const targetedIds = selectedStudentIds.size > 0 ? Array.from(selectedStudentIds) : null;
    const targetCount = targetedIds ? targetedIds.length : computedRows.length;
    const targetDesc = targetedIds ? `لـ ${targetCount} طالب محدد` : `لجميع طلاب الفصل (${targetCount} طالب)`;

    triggerConfirm?.({
      title: lang === 'ar' ? 'إرسال النتائج لأولياء الأمور' : 'Send Results to Parents',
      message: lang === 'ar'
        ? `هل تريد تأكيد إرسال إشعارات نتائج (${scopeLabel}) ${targetDesc} في (${selectedClass}) إلى حسابات أولياء أمورهم؟`
        : `Send ${scopeLabel} results notifications to ${targetDesc} in ${selectedClass}?`,
      type: 'info',
      onConfirm: async () => {
        setIsSending(true);
        try {
          const res = await api.post('/api/grades/send-results', {
            class_id: Number(targetClassId),
            scope,
            passing_score: passingPct,
            student_ids: targetedIds || undefined,
            suspend_incomplete: false,
          });
          setToastMessage?.(res?.message || (lang === 'ar' ? 'تم إرسال النتائج بنجاح' : 'Results sent'));
        } catch (err) {
          setToastMessage?.(err?.message || (lang === 'ar' ? 'تعذر إرسال النتائج' : 'Failed to send results'));
        } finally {
          setIsSending(false);
        }
      },
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* شريط التحكم بالنتائج النهائية */}
      <div
        className="glass-panel"
        style={{
          padding: '14px 18px',
          borderRadius: '14px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          background: 'linear-gradient(135deg, rgba(245,158,11,0.08), rgba(37,99,235,0.08))',
          border: '1px solid rgba(245,158,11,0.25)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' }}>
          <select
            className="filter-select-glass"
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            style={{ minWidth: '170px', fontWeight: 700 }}
          >
            <option value="term1">{lang === 'ar' ? `نتائج نصف العام (من ${dist.termMax})` : `Term 1 (${dist.termMax})`}</option>
            <option value="term2">{lang === 'ar' ? `نتائج الترم الثاني (من ${dist.termMax})` : `Term 2 (${dist.termMax})`}</option>
            <option value="yearly">{lang === 'ar' ? `النتيجة النهائية للعام (من ${dist.isMinisterial ? 200 : 100})` : `Yearly Final (${dist.isMinisterial ? 200 : 100})`}</option>
          </select>

          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', fontWeight: 600 }}>
            <span>{lang === 'ar' ? 'نسبة النجاح %:' : 'Pass %:'}</span>
            <input
              type="number"
              min="1"
              max="100"
              value={passingPct}
              onChange={(e) => setPassingPct(Number(e.target.value) || 50)}
              style={{ width: '64px', padding: '5px 8px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.4)', textAlign: 'center', fontWeight: 700 }}
            />
          </label>

          {/* Segmented Sort Control: الأوائل أولاً vs أبجدي */}
          <div style={{ display: 'inline-flex', borderRadius: '8px', border: '1.5px solid #062A5A', overflow: 'hidden' }}>
            <button
              type="button"
              onClick={() => setSortByRank(true)}
              style={{
                padding: '6px 12px',
                background: sortByRank ? '#062A5A' : '#ffffff',
                color: sortByRank ? '#ffffff' : '#062A5A',
                fontWeight: 800,
                fontSize: '12px',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                transition: 'all 0.15s ease',
              }}
              title="عرض الطلاب الأوائل وأصحاب أعلى المجاميع أولاً"
            >
              🏆 {lang === 'ar' ? 'الأوائل أولاً' : 'Top Ranks'}
            </button>
            <button
              type="button"
              onClick={() => setSortByRank(false)}
              style={{
                padding: '6px 12px',
                background: !sortByRank ? '#062A5A' : '#ffffff',
                color: !sortByRank ? '#ffffff' : '#062A5A',
                fontWeight: 800,
                fontSize: '12px',
                border: 'none',
                borderRight: '1px solid #062A5A',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                transition: 'all 0.15s ease',
              }}
              title="عرض الطلاب بالترتيب الأبجدي الصارم (أ - ي)"
            >
              🔤 {lang === 'ar' ? 'أبجدي (أ - ي)' : 'Alphabetical'}
            </button>
          </div>

          {/* Student Search Box */}
          <div style={{ position: 'relative', width: '190px' }}>
            <input
              type="text"
              value={studentSearchQuery}
              onChange={(e) => setStudentSearchQuery(e.target.value)}
              placeholder={lang === 'ar' ? 'بحث بالاسم لتحديد طلاب...' : 'Search student...'}
              style={{
                width: '100%',
                padding: '5px 26px 5px 8px',
                borderRadius: '8px',
                border: '1px solid rgba(148,163,184,0.5)',
                fontSize: '12px',
                background: '#ffffff',
              }}
            />
            <Search size={13} style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          </div>

          {/* Quick Select / Deselect Buttons */}
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
            <button
              type="button"
              onClick={selectAllStudents}
              style={{
                padding: '5px 9px',
                borderRadius: '7px',
                border: '1px solid #059669',
                background: '#ecfdf5',
                color: '#047857',
                fontWeight: 700,
                fontSize: '11px',
                cursor: 'pointer',
              }}
            >
              ✓ {lang === 'ar' ? `تحديد الكل (${computedRows.length})` : 'Select All'}
            </button>
            {selectedStudentIds.size > 0 && (
              <button
                type="button"
                onClick={clearSelection}
                style={{
                  padding: '5px 9px',
                  borderRadius: '7px',
                  border: '1px solid #dc2626',
                  background: '#fef2f2',
                  color: '#b91c1c',
                  fontWeight: 700,
                  fontSize: '11px',
                  cursor: 'pointer',
                }}
              >
                ✕ {lang === 'ar' ? `إلغاء (${selectedStudentIds.size})` : 'Clear'}
              </button>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          <button
            type="button"
            onClick={() => setShowTopPanel((v) => !v)}
            className="lang-btn"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: 800,
              background: showTopPanel ? '#f59e0b' : '#fffbeb',
              color: showTopPanel ? '#ffffff' : '#b45309',
              borderColor: '#f59e0b',
            }}
          >
            <Award size={15} />
            <span>{lang === 'ar' ? '🏆 كشف الأوائل المعتمد (بنين / بنات)' : 'Official Top 5 (Boys / Girls)'}</span>
          </button>

          {onPrintResults && (
            <button
              type="button"
              onClick={() => onPrintResults({ scope, scopeLabel, rows: computedRows, maxTotal })}
              className="lang-btn"
              style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}
            >
              <Printer size={15} />
              <span>{lang === 'ar' ? 'طباعة كشف النتائج / الأوائل' : 'Print Results'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={isSending || !targetClassId || computedRows.length === 0}
            onClick={handleSendToParents}
            className="btn-primary-glass"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 14px',
              background: selectedStudentIds.size > 0 ? '#059669' : undefined,
              color: selectedStudentIds.size > 0 ? '#ffffff' : undefined,
              fontWeight: 800,
            }}
          >
            <Send size={15} />
            <span>
              {isSending
                ? (lang === 'ar' ? 'جارٍ الإرسال...' : 'Sending...')
                : selectedStudentIds.size > 0
                  ? (lang === 'ar' ? `إرسال النتائج لـ (${selectedStudentIds.size}) طلاب محددين` : `Send to (${selectedStudentIds.size}) Selected`)
                  : (lang === 'ar' ? `إرسال النتائج لجميع الطلاب (${computedRows.length})` : `Send to All (${computedRows.length})`)}
            </span>
          </button>
        </div>
      </div>

      {/* بطاقات الملخص والأوائل */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '10px' }}>
        <div className="glass-panel" style={{ padding: '12px 14px', borderRadius: '12px' }}>
          <div style={{ fontSize: '12px', opacity: 0.7 }}>{lang === 'ar' ? 'إجمالي الطلاب' : 'Total Students'}</div>
          <div style={{ fontSize: '20px', fontWeight: 800 }}>{studentsLoading ? '...' : stats.count}</div>
        </div>
        <div className="glass-panel" style={{ padding: '12px 14px', borderRadius: '12px' }}>
          <div style={{ fontSize: '12px', opacity: 0.7 }}>{lang === 'ar' ? 'الناجحون' : 'Passed'}</div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#059669' }}>{studentsLoading ? '...' : `${stats.passedCount} (${stats.passRate}%)`}</div>
        </div>
        <div className="glass-panel" style={{ padding: '12px 14px', borderRadius: '12px' }}>
          <div style={{ fontSize: '12px', opacity: 0.7 }}>{lang === 'ar' ? 'الراسبون' : 'Failed'}</div>
          <div style={{ fontSize: '20px', fontWeight: 800, color: '#dc2626' }}>{studentsLoading ? '...' : stats.failedCount}</div>
        </div>
        {topFive.length > 0 && (
          <div className="glass-panel" style={{ padding: '12px 14px', borderRadius: '12px', gridColumn: 'span 2', border: '1px solid rgba(245,158,11,0.35)' }}>
            <div style={{ fontSize: '12px', opacity: 0.75, display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '4px' }}>
              <Award size={14} style={{ color: '#d97706' }} />
              <span>{lang === 'ar' ? 'أوائل الفصل (الخمسة الأوائل)' : 'Top 5 Students'}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', fontSize: '13px', fontWeight: 700 }}>
              {topFive.map((t) => (
                <span key={t.student.id} style={{ padding: '3px 8px', borderRadius: '8px', backgroundColor: 'rgba(245,158,11,0.12)' }}>
                  {getRankLabel(t.rank)}: {t.name} ({t.percentageText}%)
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* لوحة الأوائل المعتمدة حسب قواعد الفرع والصف والشعب (ملحق رقم 3) */}
      {showTopPanel && (
        <div
          className="glass-panel"
          style={{
            padding: '16px',
            borderRadius: '14px',
            border: '1.5px solid #f59e0b',
            background: '#fffdf7',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Award size={18} style={{ color: '#d97706' }} />
              <strong style={{ fontSize: '15px', color: '#78350f' }}>
                كشف الخمسة الأوائل المعتمد ({scopeLabel}) — حسب الفرع والصف والشعب
              </strong>
            </div>
            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
              {[
                { key: 'all', label: 'جميع الفروع' },
                { key: 'boys', label: 'فرع البنين' },
                { key: 'girls', label: 'فرع البنات' },
              ].map((b) => (
                <button
                  key={b.key}
                  type="button"
                  onClick={() => setTopBranchFilter(b.key)}
                  style={{
                    padding: '5px 12px',
                    borderRadius: '8px',
                    border: '1px solid #d97706',
                    background: topBranchFilter === b.key ? '#d97706' : '#ffffff',
                    color: topBranchFilter === b.key ? '#ffffff' : '#92400e',
                    fontWeight: 700,
                    fontSize: '12px',
                    cursor: 'pointer',
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          {loadingTop ? (
            <div style={{ padding: '20px', textAlign: 'center', color: '#92400e', fontWeight: 700 }}>
              جارٍ احتساب الأوائل...
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))', gap: '12px' }}>
              {topGroups.map((g) => (
                <div
                  key={g.group_key}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '10px',
                    padding: '10px 12px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '6px', flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: '13.5px', color: '#062A5A' }}>
                      {g.branch_label} · {g.grade_ar} {g.selection_mode === 'per_section' && g.sections?.length ? `(${g.sections.join('، ')})` : `(شعب: ${g.sections?.join(' + ')})`}
                    </strong>
                    <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: g.selection_mode === 'per_grade' ? '#dbeafe' : '#f1f5f9', color: g.selection_mode === 'per_grade' ? '#1e40af' : '#334155' }}>
                      {g.selection_label}
                    </span>
                  </div>
                  {g.top_students.length === 0 ? (
                    <div style={{ fontSize: '12px', color: '#64748b', padding: '6px 0' }}>
                      لا يوجد طلاب مكتملو الدرجات في هذا النطاق ({g.incomplete_count} غير مكتمل).
                    </div>
                  ) : (
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12px' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #cbd5e1' }}>
                          <th style={{ padding: '4px', textAlign: 'center' }}>الترتيب</th>
                          <th style={{ padding: '4px', textAlign: 'right' }}>الطالب</th>
                          <th style={{ padding: '4px', textAlign: 'center' }}>الشعبة</th>
                          <th style={{ padding: '4px', textAlign: 'center' }}>المجموع</th>
                          <th style={{ padding: '4px', textAlign: 'center' }}>النسبة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.top_students.map((st) => (
                          <tr key={st.student_id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '4px', textAlign: 'center', fontWeight: 800 }}>{getRankLabel(st.rank)}</td>
                            <td style={{ padding: '4px', textAlign: 'right', fontWeight: 700 }}>{st.name_ar}</td>
                            <td style={{ padding: '4px', textAlign: 'center' }}>{st.section_ar}</td>
                            <td style={{ padding: '4px', textAlign: 'center', fontWeight: 800, color: '#062A5A' }}>{st.total} / {st.max_total}</td>
                            <td style={{ padding: '4px', textAlign: 'center', fontWeight: 700, color: '#059669' }}>{st.percentage}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* جدول النتائج النهائية */}
      <div className="control-grade-table-container">
        <table className="control-grade-table">
          <thead>
            <tr>
              <th style={{ width: '42px', textAlign: 'center' }}>
                <input
                  type="checkbox"
                  checked={computedRows.length > 0 && selectedStudentIds.size === computedRows.length}
                  onChange={() => {
                    if (selectedStudentIds.size === computedRows.length) clearSelection();
                    else selectAllStudents();
                  }}
                  title={lang === 'ar' ? 'تحديد / إلغاء تحديد كافة الطلاب للإرسال' : 'Select / Deselect all for sending'}
                  style={{ cursor: 'pointer', width: '15px', height: '15px', accentColor: '#059669' }}
                />
              </th>
              <th style={{ minWidth: '85px' }}>{lang === 'ar' ? 'الترتيب' : 'Rank'}</th>
              <th>{lang === 'ar' ? 'رقم الجلوس' : 'Seat No.'}</th>
              <th>{lang === 'ar' ? 'الرقم السري' : 'Secret No.'}</th>
              <th className="sticky-col-name" style={{ textAlign: 'right', minWidth: '200px' }}>
                {lang === 'ar' ? 'اسم الطالب' : 'Student Name'}
              </th>
              {visibleSubjectNames.map((sub) => {
                const isDesc = subjectConfigs[sub]?.subject_type === 'descriptive';
                return <th key={sub}>{sub} {isDesc ? '(تقديرية)' : `(${maxPerSubject})`}</th>;
              })}
              <th>{lang === 'ar' ? `المجموع (${maxTotal})` : `Total (${maxTotal})`}</th>
              <th>{lang === 'ar' ? 'النسبة %' : '%'}</th>
              <th>{lang === 'ar' ? 'التقدير' : 'Estimate'}</th>
              <th>{lang === 'ar' ? 'الحالة' : 'Status'}</th>
            </tr>
          </thead>
          <tbody>
            {studentsLoading ? (
              <tr>
                <td colSpan={visibleSubjectNames.length + 9} style={{ textAlign: 'center', padding: '24px', opacity: 0.7 }}>
                  {lang === 'ar' ? 'جاري تحميل بيانات الطلاب والنتائج...' : 'Loading students & results...'}
                </td>
              </tr>
            ) : studentsError ? (
              <tr>
                <td colSpan={visibleSubjectNames.length + 9} style={{ textAlign: 'center', padding: '24px' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
                    <span style={{ color: 'var(--color-error)', fontWeight: 600 }}>
                      {lang === 'ar' ? 'تعذر تحميل بيانات الطلاب' : 'Failed to load students'}
                    </span>
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => refetchStudents()}>
                      {lang === 'ar' ? 'إعادة المحاولة' : 'Retry'}
                    </button>
                  </div>
                </td>
              </tr>
            ) : displayedRows.length === 0 ? (
              <tr>
                <td colSpan={visibleSubjectNames.length + 9} style={{ textAlign: 'center', padding: '24px', opacity: 0.7 }}>
                  {lang === 'ar' ? 'لا يوجد طلاب مطابقون في هذا الصف.' : 'No matching students.'}
                </td>
              </tr>
            ) : (
              displayedRows.map((row) => {
                const isSelected = selectedStudentIds.has(row.student.id);
                return (
                  <tr key={row.student.id} style={{ background: isSelected ? 'rgba(5, 150, 105, 0.08)' : undefined }}>
                    <td style={{ textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectStudent(row.student.id)}
                        style={{ cursor: 'pointer', width: '15px', height: '15px', accentColor: '#059669' }}
                      />
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 800 }}>{row.rank !== null ? getRankLabel(row.rank) : '-'}</td>
                    <td style={{ textAlign: 'center' }}>{controlNums[String(row.student.id)]?.seat ?? ''}</td>
                    <td style={{ textAlign: 'center' }}>{controlNums[String(row.student.id)]?.secret ?? ''}</td>
                    <td className="sticky-col-name" style={{ textAlign: 'right', fontWeight: 700 }}>{row.name}</td>
                    {visibleSubjectNames.map((sub) => (
                      <td key={sub} style={{ textAlign: 'center' }}>{row.subjectScores[sub] ?? '-'}</td>
                    ))}
                    <td style={{ textAlign: 'center', fontWeight: 800 }}>{row.total !== null ? row.total : '-'}</td>
                    <td style={{ textAlign: 'center', fontWeight: 800, color: row.passed === null ? '#b45309' : (row.passed ? '#047857' : '#dc2626') }}>
                      {row.percentage !== null ? `${row.percentageText}%` : '-'}
                    </td>
                    <td style={{ textAlign: 'center', fontWeight: 700 }}>{row.estimate}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span
                        style={{
                          padding: '2px 10px',
                          borderRadius: '999px',
                          fontSize: '12px',
                        fontWeight: 700,
                        backgroundColor: row.passed === null ? 'rgba(245,158,11,0.16)' : (row.passed ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)'),
                        color: row.passed === null ? '#b45309' : (row.passed ? '#047857' : '#dc2626'),
                      }}
                    >
                      {row.passed === null
                        ? (lang === 'ar' ? 'غير مكتملة الرصد' : 'Incomplete')
                        : (row.passed ? (lang === 'ar' ? 'ناجح' : 'Pass') : (lang === 'ar' ? 'راسب' : 'Fail'))}
                    </span>
                  </td>
                </tr>
              );
            })
          )}
          </tbody>
        </table>
      </div>
    </div>
  );
});

export default FinalResultsView;
