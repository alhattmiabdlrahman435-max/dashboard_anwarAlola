import { useContext, useMemo } from 'react';
import { useQuery, keepPreviousData } from '@tanstack/react-query';
import { StudentsContext } from './StudentsContext';
import { useAuth } from '../Auth/useAuth';
import { studentsService } from '../../services/students/students.service';

export const useStudents = () => {
  const context = useContext(StudentsContext);
  if (!context) {
    throw new Error('useStudents must be used within a StudentsProvider');
  }
  return context;
};

/**
 * Isolated per-query hook for paginated student views (e.g. StudentsTab)
 * Uses keepPreviousData so changing page/filter/search never flashes empty or 0.
 */
export const useStudentsListQuery = (queryString) => {
  const { isAuthenticated } = useAuth();
  const { academicYearId, mapStudentsPayload, enrichStudents } = useStudents();

  const query = useQuery({
    queryKey: ['students', academicYearId, queryString],
    queryFn: async ({ signal }) => {
      const data = await studentsService.getStudents(queryString, { signal });
      if (!data?.success) {
        throw new Error(data?.message || 'تعذر تحميل قائمة الطلاب');
      }
      return mapStudentsPayload(data);
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(isAuthenticated && queryString),
  });

  const students = useMemo(
    () => enrichStudents(query.data?.students || []),
    [enrichStudents, query.data]
  );

  return {
    students,
    studentsPagination: query.data?.pagination || {
      total: 0,
      lastPage: 1,
      from: 0,
      to: 0,
      currentPage: 1,
      perPage: 20,
    },
    statusCounts: query.data?.statusCounts || {
      all: 0,
      active: 0,
      supplementary: 0,
      graduated: 0,
      withdrawn: 0,
      retained: 0,
    },
    loading: !query.data && !query.isError,
    isFetching: query.isFetching,
    isPlaceholderData: query.isPlaceholderData,
    isError: query.isError,
    error: query.error,
    refetch: query.refetch,
  };
};
