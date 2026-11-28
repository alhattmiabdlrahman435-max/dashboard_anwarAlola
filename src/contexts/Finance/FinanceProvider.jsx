import { useState, useEffect, useCallback, useContext, useMemo } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { FinanceContext } from './FinanceContext';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../Auth/useAuth';
import { AcademicYearContext } from '../AcademicYear/AcademicYearContext';
import { financeService } from '../../services/finance/finance.service';
import { smsBus } from '../../utils/smsBus';

const BASE_FEES = {
  "الصف الأول": 5000,
  "الصف الثاني": 5500,
  "الصف الثالث": 6000,
};

export default function FinanceProvider({ children }) {
  const { lang, t, setToastMessage } = useApp();
  const { isAuthenticated } = useAuth();
  const academicYearId = useContext(AcademicYearContext)?.selectedYearId || localStorage.getItem('selected_academic_year_id') || 'default';
  const queryClient = useQueryClient();

  const [activeFinanceQuery, setActiveFinanceQuery] = useState('?page=1&per_page=20');
  const [hasRequestedFinance, setHasRequestedFinance] = useState(false);

  const financeStudentsQueryKey = useMemo(
    () => ['financeStudents', academicYearId, activeFinanceQuery],
    [academicYearId, activeFinanceQuery]
  );

  const financeStatsQueryKey = useMemo(
    () => ['financeStats', academicYearId],
    [academicYearId]
  );

  const mapFinanceStudentsPayload = useCallback((data) => {
    const studentsFees = Array.isArray(data?.students_fees) ? data.students_fees : [];
    const allPayments = [];
    studentsFees.forEach((rec) => {
      if (rec.payments) {
        rec.payments.forEach((p) => {
          allPayments.push({
            id: p.id,
            studentId: Number(p.student_id),
            amount: Number(p.amount),
            paymentDate: p.payment_date,
            referenceNo: p.reference_no,
            status: "completed",
          });
        });
      }
    });
    const pg = data?.pagination || data?.meta || {};
    return {
      tuitionFees: {
        baseFees: BASE_FEES,
        payments: allPayments,
        studentsFees,
      },
      pagination: {
        total: pg.total ?? data?.total ?? studentsFees.length,
        lastPage: pg.last_page ?? data?.last_page ?? 1,
        from: pg.from ?? data?.from ?? (studentsFees.length > 0 ? 1 : 0),
        to: pg.to ?? data?.to ?? studentsFees.length,
        currentPage: pg.current_page ?? data?.current_page ?? 1,
        perPage: pg.per_page ?? data?.per_page ?? studentsFees.length,
      },
    };
  }, []);

  const financeStatsQuery = useQuery({
    queryKey: financeStatsQueryKey,
    queryFn: async ({ signal }) => {
      const data = await financeService.getFinanceStats({ signal });
      if (!data?.success) {
        throw new Error(data?.message || 'تعذر تحميل إحصائيات المالية');
      }
      return data.stats || { total_required: 0, total_paid: 0, total_remaining: 0 };
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(isAuthenticated && hasRequestedFinance),
  });

  const financeStudentsQuery = useQuery({
    queryKey: financeStudentsQueryKey,
    queryFn: async ({ signal }) => {
      const data = await financeService.getFinanceStudents(activeFinanceQuery, { signal });
      if (!data?.success) {
        throw new Error(data?.message || 'تعذر تحميل البيانات المالية للطلاب');
      }
      return mapFinanceStudentsPayload(data);
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(isAuthenticated && hasRequestedFinance),
  });

  const tuitionFees = useMemo(
    () => financeStudentsQuery.data?.tuitionFees || { baseFees: BASE_FEES, payments: [], studentsFees: [] },
    [financeStudentsQuery.data]
  );
  const financePagination = financeStudentsQuery.data?.pagination || {
    total: 0, lastPage: 1, from: 0, to: 0, currentPage: 1, perPage: 20,
  };
  const financeStats = financeStatsQuery.data || {
    total_required: 0, total_paid: 0, total_remaining: 0,
  };
  const loading = !financeStudentsQuery.data && !financeStudentsQuery.isError;
  const statsLoading = !financeStatsQuery.data && !financeStatsQuery.isError;
  const financeError = financeStudentsQuery.isError || financeStatsQuery.isError;

  const refetchFinance = useCallback(() => {
    financeStatsQuery.refetch();
    financeStudentsQuery.refetch();
  }, [financeStatsQuery, financeStudentsQuery]);

  const setTuitionFees = useCallback(
    (updater) => {
      queryClient.setQueryData(financeStudentsQueryKey, (prev) => {
        const base = prev || mapFinanceStudentsPayload({});
        const nextTuition = typeof updater === 'function' ? updater(base.tuitionFees) : updater;
        return { ...base, tuitionFees: nextTuition };
      });
    },
    [queryClient, financeStudentsQueryKey, mapFinanceStudentsPayload]
  );

  const fetchFinanceData = useCallback((arg) => {
    let isForce = false;
    let nextQuery = null;

    if (arg && typeof arg === 'object' && !Array.isArray(arg)) {
      isForce = Boolean(arg.force);
      if (typeof arg.query === 'string' && arg.query.startsWith('?')) {
        nextQuery = arg.query;
      }
    } else if (arg === true) {
      isForce = true;
    } else if (typeof arg === 'string' && arg.startsWith('?')) {
      nextQuery = arg;
    }

    const activeToken = localStorage.getItem('auth_token');
    if (!activeToken) return Promise.resolve();

    const targetQuery = nextQuery || activeFinanceQuery;
    if (nextQuery && nextQuery !== activeFinanceQuery) {
      setActiveFinanceQuery(nextQuery);
    }
    setHasRequestedFinance(true);

    if (isForce) {
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ['financeStats'] }),
        queryClient.invalidateQueries({ queryKey: ['financeStudents'] }),
      ]);
    }
    return Promise.all([
      queryClient.ensureQueryData({
        queryKey: financeStatsQueryKey,
        queryFn: async ({ signal }) => {
          const data = await financeService.getFinanceStats({ signal });
          if (!data?.success) throw new Error(data?.message || 'تعذر تحميل إحصائيات المالية');
          return data.stats || { total_required: 0, total_paid: 0, total_remaining: 0 };
        },
      }),
      queryClient.ensureQueryData({
        queryKey: ['financeStudents', academicYearId, targetQuery],
        queryFn: async ({ signal }) => {
          const data = await financeService.getFinanceStudents(targetQuery, { signal });
          if (!data?.success) throw new Error(data?.message || 'تعذر تحميل البيانات المالية للطلاب');
          return mapFinanceStudentsPayload(data);
        },
      }),
    ]);
  }, [activeFinanceQuery, academicYearId, financeStatsQueryKey, mapFinanceStudentsPayload, queryClient]);

  const handleAddPayment = useCallback((newPayment, students) => {
    const token = localStorage.getItem("auth_token");

    const student = students.find((s) => s.id === newPayment.studentId);
    const smsText =
      lang === "ar"
        ? `تم استلام دفعة مالية بقيمة ${newPayment.amount} ريال للسند رقم ${newPayment.referenceNo} بخصوص الطالب ${student?.name}. شكراً لكم. رياض و مدارس انوار العلى.`
        : `Payment of ${newPayment.amount} R.Y (Receipt: ${newPayment.referenceNo}) received for student ${student?.nameEn}. Thank you. Riyadh & Anwar Al-Ola.`;

    if (token) {
      return financeService.addPayment({
          student_id: Number(newPayment.studentId),
          amount: Number(newPayment.amount),
          payment_date: newPayment.paymentDate,
          reference_no: newPayment.referenceNo,
        })
        .then((data) => {
          if (data.success) {
            fetchFinanceData({ force: true });
            setToastMessage(t.paymentSuccessToast);
            setTimeout(() => setToastMessage(""), 4000);
            
            smsBus.emit((logs) => [
              {
                id: Date.now(),
                studentId: newPayment.studentId,
                recipient: student?.phone,
                text: smsText,
                time: "11:30",
                type: "present",
              },
              ...logs,
            ]);
            return { success: true };
          } else {
            const msg = lang === "ar" ? `فشل إضافة الدفعة: ${data.message}` : `Failed to add payment: ${data.message}`;
            setToastMessage(msg);
            setTimeout(() => setToastMessage(""), 6000);
            return { success: false, message: msg };
          }
        })
        .catch((err) => {
          console.error("Error adding payment:", err);
          const msg = lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`;
          setToastMessage(msg);
          setTimeout(() => setToastMessage(""), 6000);
          return { success: false, message: msg };
        });
    } else {
      setTuitionFees((prev) => ({
        ...prev,
        payments: [...prev.payments, newPayment],
      }));
      setToastMessage(t.paymentSuccessToast);
      setTimeout(() => setToastMessage(""), 3000);
      return Promise.resolve({ success: true });
    }
  }, [lang, t, setToastMessage, fetchFinanceData]);

  useEffect(() => {
    if (!isAuthenticated) {
      queryClient.removeQueries({ queryKey: ['financeStats'] });
      queryClient.removeQueries({ queryKey: ['financeStudents'] });
      setHasRequestedFinance(false);
    }
  }, [isAuthenticated, queryClient]);

  const financeContextValue = useMemo(() => ({
    tuitionFees,
    setTuitionFees,
    financePagination,
    financeStats,
    loading,
    statsLoading,
    financeError,
    refetchFinance,
    fetchFinanceData,
    handleAddPayment,
  }), [
    tuitionFees,
    setTuitionFees,
    financePagination,
    financeStats,
    loading,
    statsLoading,
    financeError,
    refetchFinance,
    fetchFinanceData,
    handleAddPayment,
  ]);

  return (
    <FinanceContext.Provider value={financeContextValue}>
      {children}
    </FinanceContext.Provider>
  );
}
