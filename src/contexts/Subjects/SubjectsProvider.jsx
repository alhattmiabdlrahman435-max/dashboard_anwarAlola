import { useCallback, useContext, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SubjectsContext } from './SubjectsContext';
import { useAuth } from '../Auth/useAuth';
import { AcademicYearContext } from '../AcademicYear/AcademicYearContext';
import { subjectsService } from '../../services/subjects/subjects.service';

function mapSubjects(rawSubjects) {
  if (!Array.isArray(rawSubjects)) return [];
  return rawSubjects.map((sub) => ({
    id: `sub-${sub.id}`,
    numericId: sub.id,
    name: sub.name_ar,
    nameEn: sub.name_en,
    defaultType: sub.default_type || 'basic',
    showInGradeSheet: sub.show_in_grade_sheet !== false,
    showInCertificate: sub.show_in_certificate !== false,
    showInControl: sub.show_in_control !== false,
    showInParent: sub.show_in_parent !== false,
  }));
}

export default function SubjectsProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const academicYearId = useContext(AcademicYearContext)?.selectedYearId || localStorage.getItem('selected_academic_year_id') || 'default';
  const queryClient = useQueryClient();

  const subjectsQueryKey = useMemo(() => ['subjects', academicYearId], [academicYearId]);

  const { data: rawSubjectsData, isPending, isFetching } = useQuery({
    queryKey: subjectsQueryKey,
    queryFn: async ({ signal }) => {
      const data = await subjectsService.getSubjects({ signal });
      return data?.success ? mapSubjects(data.subjects) : [];
    },
    enabled: Boolean(isAuthenticated),
  });

  const subjects = useMemo(() => rawSubjectsData || [], [rawSubjectsData]);
  const loading = isPending;

  const setSubjects = useCallback(
    (updater) => {
      queryClient.setQueryData(subjectsQueryKey, (prev = []) =>
        typeof updater === 'function' ? updater(prev) : updater
      );
    },
    [queryClient, subjectsQueryKey]
  );

  const fetchSubjects = useCallback(
    (arg) => {
      const isForce =
        arg === true ||
        (typeof arg === 'object' && arg !== null && arg.force === true);
      if (isForce) {
        return queryClient.invalidateQueries({ queryKey: ['subjects'] });
      }
      return queryClient.ensureQueryData({
        queryKey: subjectsQueryKey,
        queryFn: async ({ signal }) => {
          const data = await subjectsService.getSubjects({ signal });
          return data?.success ? mapSubjects(data.subjects) : [];
        },
      });
    },
    [queryClient, subjectsQueryKey]
  );

  const subjectsContextValue = useMemo(() => ({
    subjects,
    setSubjects,
    loading,
    fetchSubjects,
  }), [subjects, setSubjects, loading, fetchSubjects]);

  return (
    <SubjectsContext.Provider value={subjectsContextValue}>
      {children}
    </SubjectsContext.Provider>
  );
}
