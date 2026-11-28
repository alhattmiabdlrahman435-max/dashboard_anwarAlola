import { useState, useEffect, useCallback, useContext, useMemo } from 'react';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { ParentsContext } from './ParentsContext';
import { useApp } from '../../context/AppContext';
import { useAuth } from '../Auth/useAuth';
import { AcademicYearContext } from '../AcademicYear/AcademicYearContext';
import { parentsService } from '../../services/parents/parents.service';

export default function ParentsProvider({ children }) {
  const { lang, setToastMessage } = useApp();
  const { isAuthenticated } = useAuth();
  const academicYearId = useContext(AcademicYearContext)?.selectedYearId || localStorage.getItem('selected_academic_year_id') || 'default';
  const queryClient = useQueryClient();

  const [activeParentsQuery, setActiveParentsQuery] = useState('?page=1&per_page=20');
  const [hasRequestedParents, setHasRequestedParents] = useState(false);

  const parentsQueryKey = useMemo(
    () => ['parents', academicYearId, activeParentsQuery],
    [academicYearId, activeParentsQuery]
  );

  const mapParentsPayload = useCallback((data) => {
    const rawList = data?.parents ?? data?.data ?? [];
    const mapped = (Array.isArray(rawList) ? rawList : []).map((p) => ({
      id: p.id,
      nationalId: p.national_id,
      name: p.name_ar || p.name,
      nameEn: p.name_en || p.name,
      phone: p.phone,
      username: p.username,
      password: 'parent_password123',
      photo: p.photo_url || '🧔',
      children: (p.children || []).map(c => ({
        id: c.id,
        name: c.name_ar || c.name,
        nameEn: c.name_en || c.nameEn || c.name_ar || c.name,
        grade: c.grade,
        gradeEn: c.gradeEn || c.grade,
        section: c.section,
        sectionEn: c.sectionEn || c.section,
        status: c.status || 'absent',
        photo: c.photo || '👨‍🎓',
        parentNationalId: c.parentNationalId || p.national_id,
      })),
    }));
    const pg = data?.pagination || data?.meta || {};
    return {
      parents: mapped,
      pagination: {
        total: pg.total ?? data?.total ?? mapped.length,
        lastPage: pg.last_page ?? data?.last_page ?? 1,
        from: pg.from ?? data?.from ?? (mapped.length > 0 ? 1 : 0),
        to: pg.to ?? data?.to ?? mapped.length,
        currentPage: pg.current_page ?? data?.current_page ?? 1,
        perPage: pg.per_page ?? data?.per_page ?? mapped.length,
      },
    };
  }, []);

  const parentsQuery = useQuery({
    queryKey: parentsQueryKey,
    queryFn: async ({ signal }) => {
      const data = await parentsService.getParents(activeParentsQuery, { signal });
      if (!data?.success) {
        throw new Error(data?.message || 'تعذر تحميل بيانات أولياء الأمور');
      }
      return mapParentsPayload(data);
    },
    placeholderData: keepPreviousData,
    enabled: Boolean(isAuthenticated && hasRequestedParents),
  });

  const parentUsers = useMemo(() => parentsQuery.data?.parents || [], [parentsQuery.data]);
  const parentsPagination = parentsQuery.data?.pagination || {
    total: 0, lastPage: 1, from: 0, to: 0, currentPage: 1, perPage: 20,
  };
  const loading = !parentsQuery.data && !parentsQuery.isError;
  const parentsError = parentsQuery.isError;
  const refetchParents = parentsQuery.refetch;

  const setParentUsers = useCallback(
    (updater) => {
      queryClient.setQueryData(parentsQueryKey, (prev) => {
        const base = prev || mapParentsPayload({});
        const nextParents = typeof updater === 'function' ? updater(base.parents) : updater;
        return { ...base, parents: nextParents };
      });
    },
    [queryClient, parentsQueryKey, mapParentsPayload]
  );

  const fetchParents = useCallback((arg) => {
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

    const targetQuery = nextQuery || activeParentsQuery;
    if (nextQuery && nextQuery !== activeParentsQuery) {
      setActiveParentsQuery(nextQuery);
    }
    setHasRequestedParents(true);

    if (isForce) {
      return queryClient.invalidateQueries({ queryKey: ['parents'] });
    }
    return queryClient.ensureQueryData({
      queryKey: ['parents', academicYearId, targetQuery],
      queryFn: async ({ signal }) => {
        const data = await parentsService.getParents(targetQuery, { signal });
        if (!data?.success) {
          throw new Error(data?.message || 'تعذر تحميل بيانات أولياء الأمور');
        }
        return mapParentsPayload(data);
      },
    });
  }, [activeParentsQuery, academicYearId, mapParentsPayload, queryClient]);

  const handleAddParent = useCallback((newParent) => {
    const token = localStorage.getItem("auth_token");
    if (token) {
      return parentsService.createParent({
        national_id: newParent.nationalId,
        name_ar: newParent.name,
        name_en: newParent.nameEn,
        phone: newParent.phone,
        photo_url: newParent.photo,
      })
      .then(data => {
        if (data.success) {
          const mapped = {
            ...newParent,
            id: data.parent.id,
          };
          setParentUsers((prev) => [...prev, mapped]);
          setToastMessage(
            lang === "ar"
              ? "تم تسجيل حساب ولي الأمر بنجاح!"
              : "Parent account registered successfully!",
          );
          setTimeout(() => setToastMessage(""), 4000);
          return { success: true };
        } else {
          const msg = lang === "ar" ? `فشل تسجيل ولي الأمر: ${data.message}` : `Failed to add parent: ${data.message}`;
          setToastMessage(msg);
          setTimeout(() => setToastMessage(""), 4000);
          return { success: false, message: msg };
        }
      })
      .catch(err => {
        console.error("Error adding parent:", err);
        const msg = lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`;
        setToastMessage(msg);
        setTimeout(() => setToastMessage(""), 4000);
        return { success: false, message: msg };
      });
    } else {
      setParentUsers((prev) => [...prev, newParent]);
      setToastMessage(
        lang === "ar"
          ? "تم تسجيل حساب ولي الأمر بنجاح!"
          : "Parent account registered successfully!",
      );
      setTimeout(() => setToastMessage(""), 4000);
      return Promise.resolve({ success: true });
    }
  }, [lang, setToastMessage]);

  const handleEditParent = useCallback((
    updatedParent,
    linkedNameSync,
    parentNationalId,
  ) => {
    const parent = parentUsers.find(p => p.nationalId === parentNationalId);
    const parentId = parent?.id;
    const token = localStorage.getItem("auth_token");

    if (token && parentId) {
      return parentsService.updateParent(parentId, {
        national_id: updatedParent.nationalId,
        name_ar: updatedParent.name,
        name_en: updatedParent.nameEn,
        phone: updatedParent.phone,
        photo_url: updatedParent.photo,
      })
      .then((data) => {
        if (data.success) {
          setParentUsers((prev) =>
            prev.map((p) => {
              if (p.id === parentId || p.nationalId === parentNationalId) {
                return {
                  ...p,
                  ...updatedParent,
                  id: parentId,
                  children: (p.children || []).map(c => ({
                    ...c,
                    parentNationalId: updatedParent.nationalId,
                  })),
                };
              }
              return p;
            }),
          );
          setToastMessage(
            lang === "ar"
              ? "تم تحديث حساب ولي الأمر وتعديل بيانات الاتصال بنجاح!"
              : "Parent account details updated successfully!",
          );
          setTimeout(() => setToastMessage(""), 4000);
          return { success: true };
        } else {
          const msg = lang === "ar" ? "فشل تحديث بيانات ولي الأمر" : "Failed to update parent details";
          setToastMessage(msg);
          setTimeout(() => setToastMessage(""), 4000);
          return { success: false, message: msg };
        }
      })
      .catch((err) => {
        console.error("Error updating parent:", err);
        const msg = lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`;
        setToastMessage(msg);
        setTimeout(() => setToastMessage(""), 4000);
        return { success: false, message: msg };
      });

    } else {
      setParentUsers((prev) =>
        prev.map((p) => (p.nationalId === parentNationalId ? updatedParent : p)),
      );
      setToastMessage(
        lang === "ar"
          ? "تم تحديث حساب ولي الأمر وتعديل بيانات الاتصال بنجاح!"
          : "Parent account details updated successfully!",
      );
      setTimeout(() => setToastMessage(""), 4000);
      return Promise.resolve({ success: true });
    }
  }, [parentUsers, lang, setToastMessage]);

  const handleDeleteParent = useCallback((parentId) => {
    const token = localStorage.getItem("auth_token");
    if (token) {
      return parentsService.deleteParent(parentId)
        .then((data) => {
          if (data.success) {
            setParentUsers((prev) => prev.filter((p) => p.id !== parentId));
            setToastMessage(
              lang === "ar"
                ? "تم حذف ولي الأمر بنجاح!"
                : "Parent deleted successfully!",
            );
            setTimeout(() => setToastMessage(""), 3000);
            return { success: true };
          } else {
            const msg = lang === "ar" ? "فشل حذف ولي الأمر" : "Failed to delete parent";
            setToastMessage(msg);
            setTimeout(() => setToastMessage(""), 3000);
            return { success: false, message: msg };
          }
        })
        .catch((err) => {
          console.error("Error deleting parent:", err);
          const msg = lang === "ar" ? `خطأ: ${err.message}` : `Error: ${err.message}`;
          setToastMessage(msg);
          setTimeout(() => setToastMessage(""), 3000);
          return { success: false, message: msg };
        });
    } else {
      setParentUsers((prev) => prev.filter((p) => p.id !== parentId));
      setToastMessage(
        lang === "ar"
          ? "تم حذف ولي الأمر بنجاح!"
          : "Parent deleted successfully!",
      );
      setTimeout(() => setToastMessage(""), 3000);
      return Promise.resolve({ success: true });
    }
  }, [lang, setToastMessage]);

  useEffect(() => {
    if (!isAuthenticated) {
      queryClient.removeQueries({ queryKey: ['parents'] });
      setHasRequestedParents(false);
    }
  }, [isAuthenticated, queryClient]);

  const parentsContextValue = useMemo(() => ({
    parentUsers,
    setParentUsers,
    loading,
    parentsError,
    refetchParents,
    fetchParents,
    parentsPagination,
    handleAddParent,
    handleEditParent,
    handleDeleteParent,
  }), [
    parentUsers,
    setParentUsers,
    loading,
    parentsError,
    refetchParents,
    fetchParents,
    parentsPagination,
    handleAddParent,
    handleEditParent,
    handleDeleteParent,
  ]);

  return (
    <ParentsContext.Provider value={parentsContextValue}>
      {children}
    </ParentsContext.Provider>
  );
}
