import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import { AuthContext } from '../Auth/AuthContext';

export const AcademicYearContext = createContext(null);

const STORAGE_KEY = 'selected_academic_year_id';

export function AcademicYearProvider({ children }) {
  const auth = useContext(AuthContext);
  const isAuthenticated = auth?.isAuthenticated ?? false;

  const [academicYears, setAcademicYears] = useState([]);
  const [selectedYearId, setSelectedYearId] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved ? Number(saved) : null;
  });
  const [isLoadingYears, setIsLoadingYears] = useState(false);
  const [hasLoadedYears, setHasLoadedYears] = useState(false);

  const fetchAcademicYears = useCallback(async () => {
    if (!isAuthenticated) {
      setAcademicYears([]);
      setHasLoadedYears(false);
      return;
    }

    setIsLoadingYears(true);
    try {
      const data = await api.get('/api/academic-years');
      const years = Array.isArray(data?.academic_years) ? data.academic_years : [];
      setAcademicYears(years);
      setHasLoadedYears(true);

      const current = years.find((y) => y.is_current) || years[0] || null;
      const savedId = localStorage.getItem(STORAGE_KEY);
      const savedExists = savedId && years.some((y) => Number(y.id) === Number(savedId));

      if (savedExists) {
        setSelectedYearId(Number(savedId));
      } else if (current) {
        localStorage.setItem(STORAGE_KEY, String(current.id));
        setSelectedYearId(Number(current.id));
      }
      return years;
    } catch (err) {
      if (err?.name !== 'AbortError') {
        console.error('Failed to load academic years:', err);
      }
      return [];
    } finally {
      setIsLoadingYears(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchAcademicYears();
  }, [fetchAcademicYears]);

  const currentYear = useMemo(
    () => academicYears.find((y) => y.is_current) || academicYears[0] || null,
    [academicYears]
  );

  const selectedYear = useMemo(
    () => academicYears.find((y) => Number(y.id) === Number(selectedYearId)) || currentYear,
    [academicYears, selectedYearId, currentYear]
  );

  useEffect(() => {
    if (selectedYear?.name) {
      const label = selectedYear.hijri_year
        ? `${selectedYear.hijri_year} (${selectedYear.name}م)`
        : `${selectedYear.name}م`;
      try {
        localStorage.setItem('selected_academic_year_label', label);
      } catch {
        // ignore storage errors
      }
    }
  }, [selectedYear]);

  const isViewingArchive = useMemo(() => {
    if (!selectedYear || !currentYear) return false;
    return Number(selectedYear.id) !== Number(currentYear.id);
  }, [selectedYear, currentYear]);

  const switchAcademicYear = useCallback((yearId, { reload = true } = {}) => {
    const numericId = Number(yearId);
    if (!numericId || numericId === Number(selectedYearId)) return;

    localStorage.setItem(STORAGE_KEY, String(numericId));
    setSelectedYearId(numericId);

    if (reload) {
      window.location.reload();
    }
  }, [selectedYearId]);

  const createAcademicYear = useCallback(async (payload) => {
    const data = await api.post('/api/academic-years', payload);
    await fetchAcademicYears();
    return data;
  }, [fetchAcademicYears]);

  const updateAcademicYear = useCallback(async (yearId, payload) => {
    const data = await api.put(`/api/academic-years/${yearId}`, payload);
    await fetchAcademicYears();
    return data;
  }, [fetchAcademicYears]);

  const setCurrentAcademicYear = useCallback(async (yearId, { reload = true } = {}) => {
    const data = await api.post(`/api/academic-years/${yearId}/set-current`, {});
    localStorage.setItem(STORAGE_KEY, String(yearId));
    setSelectedYearId(Number(yearId));
    await fetchAcademicYears();
    if (reload) {
      window.location.reload();
    }
    return data;
  }, [fetchAcademicYears]);

  const closeAcademicYear = useCallback(async (yearId, payload = {}, { reload = true } = {}) => {
    const data = await api.post(`/api/academic-years/${yearId}/close`, payload);
    const years = await fetchAcademicYears();
    const shouldSwitchToReplacement = Boolean(payload?.replacement_year_id);
    const wasViewingClosedYear = Number(localStorage.getItem(STORAGE_KEY)) === Number(yearId);

    if (shouldSwitchToReplacement) {
      localStorage.setItem(STORAGE_KEY, String(payload.replacement_year_id));
      setSelectedYearId(Number(payload.replacement_year_id));
    } else if (wasViewingClosedYear) {
      const fallbackCurrent = (years || []).find((y) => y.is_current) || (years || [])[0];
      if (fallbackCurrent?.id) {
        localStorage.setItem(STORAGE_KEY, String(fallbackCurrent.id));
        setSelectedYearId(Number(fallbackCurrent.id));
      }
    }

    if (reload && (shouldSwitchToReplacement || wasViewingClosedYear)) {
      window.location.reload();
    }
    return data;
  }, [fetchAcademicYears]);

  const reopenAcademicYear = useCallback(async (yearId, reason) => {
    const data = await api.post(`/api/academic-years/${yearId}/reopen`, { reason });
    await fetchAcademicYears();
    return data;
  }, [fetchAcademicYears]);

  const fetchAcademicYearAuditLogs = useCallback(async (yearId) => {
    return api.get(`/api/academic-years/${yearId}/audit-logs`);
  }, []);

  const value = useMemo(() => ({
    academicYears,
    currentYear,
    selectedYear,
    selectedYearId: selectedYear?.id ?? selectedYearId,
    isViewingArchive,
    isLoadingYears,
    hasLoadedYears,
    fetchAcademicYears,
    switchAcademicYear,
    createAcademicYear,
    updateAcademicYear,
    setCurrentAcademicYear,
    closeAcademicYear,
    reopenAcademicYear,
    fetchAcademicYearAuditLogs,
  }), [
    academicYears,
    currentYear,
    selectedYear,
    selectedYearId,
    isViewingArchive,
    isLoadingYears,
    hasLoadedYears,
    fetchAcademicYears,
    switchAcademicYear,
    createAcademicYear,
    updateAcademicYear,
    setCurrentAcademicYear,
    closeAcademicYear,
    reopenAcademicYear,
    fetchAcademicYearAuditLogs,
  ]);

  return (
    <AcademicYearContext.Provider value={value}>
      {children}
    </AcademicYearContext.Provider>
  );
}

export function useAcademicYear() {
  const ctx = useContext(AcademicYearContext);
  if (!ctx) {
    throw new Error('useAcademicYear must be used within an AcademicYearProvider');
  }
  return ctx;
}
