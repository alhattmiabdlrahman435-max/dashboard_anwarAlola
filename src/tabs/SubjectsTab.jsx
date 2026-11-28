import { useState, useEffect } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useApp } from '../context/AppContext';
import { useTeachers } from '../contexts/Teachers/useTeachers';
import { useClasses } from '../contexts/Classes/useClasses';
import { useSubjects } from '../contexts/Subjects/useSubjects';
import { subjectsService } from '../services/subjects/subjects.service';
import { Plus, Search, X } from 'lucide-react';

export default function SubjectsTab() {
  const {
    lang,
    t,
    setToastMessage,
    triggerConfirm,
    renderAvatar,
    canAction,
  } = useApp();

  const { subjects, setSubjects, fetchSubjects } = useSubjects();

  const { classes, fetchClasses } = useClasses();

  const { teachers, fetchTeachers } = useTeachers();
  const queryClient = useQueryClient();

  useEffect(() => {
    fetchSubjects({ force: true });
    fetchClasses({ force: true });
    fetchTeachers('?per_page=1000');
  }, [fetchSubjects, fetchClasses, fetchTeachers]);


  // Local state for searching & modals
  const [subjectSearchQuery, setSubjectSearchQuery] = useState('');
  const [formError, setFormError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Modals visibility
  const [showSubjectModal, setShowSubjectModal] = useState(false);
  const [showEditSubjectModal, setShowEditSubjectModal] = useState(false);
  const [showClassificationModal, setShowClassificationModal] = useState(false);
  const [showSubjectDetailsModal, setShowSubjectDetailsModal] = useState(false);
  const [selectedSubjectForDetails, setSelectedSubjectForDetails] = useState(null);
  const [selectedSubjectIdForEdit, setSelectedSubjectIdForEdit] = useState(null);

  // Form Fields
  const [modalSubjectNameAr, setModalSubjectNameAr] = useState('');
  const [modalSubjectNameEn, setModalSubjectNameEn] = useState('');
  const [modalSubjectClasses, setModalSubjectClasses] = useState([]);
  const [modalSubjectDefaultType, setModalSubjectDefaultType] = useState('basic');
  const [modalShowInGradeSheet, setModalShowInGradeSheet] = useState(true);
  const [modalShowInCertificate, setModalShowInCertificate] = useState(true);
  const [modalShowInControl, setModalShowInControl] = useState(true);
  const [modalShowInParent, setModalShowInParent] = useState(true);
  const [modalApplyScope, setModalApplyScope] = useState('new_only');
  const [modalForceOverrideCustom, setModalForceOverrideCustom] = useState(false);
  const [modalRequiresGradeConfirm, setModalRequiresGradeConfirm] = useState(false);
  const [modalAdminConfirmChecked, setModalAdminConfirmChecked] = useState(false);

  // CRUD Handlers
  const handleAddSubject = (e) => {
    e.preventDefault();
    setFormError('');
    if (!modalSubjectNameAr.trim() || !modalSubjectNameEn.trim()) {
      setFormError(t.emptyError);
      return;
    }

    if (subjects.some(s => s.name.toLowerCase() === modalSubjectNameAr.trim().toLowerCase())) {
      setFormError(lang === 'ar' ? 'هذه المادة مسجلة بالفعل!' : 'Subject name already exists!');
      return;
    }

    setIsSaving(true);

    subjectsService.createSubject({
      name_ar: modalSubjectNameAr.trim(),
      name_en: modalSubjectNameEn.trim(),
      default_type: modalSubjectDefaultType,
      show_in_grade_sheet: modalSubjectDefaultType === 'basic' ? true : modalShowInGradeSheet,
      show_in_certificate: modalSubjectDefaultType === 'basic' ? true : modalShowInCertificate,
      show_in_control: modalSubjectDefaultType === 'basic' ? true : modalShowInControl,
      show_in_parent: modalSubjectDefaultType === 'basic' ? true : modalShowInParent,
    })
    .then(data => {
      if (data.success && data.subject) {
        subjectsService.syncClasses(data.subject.id, modalSubjectClasses)
        .then(() => {
          fetchSubjects({ force: true });
          fetchClasses({ force: true });
          setShowSubjectModal(false);
          setToastMessage(lang === 'ar' ? 'تمت إضافة المادة بنجاح!' : 'Subject created successfully!');
          setTimeout(() => setToastMessage(''), 3000);
        })
        .catch(err => {
          console.error("Error syncing classes:", err);
          setFormError(lang === 'ar' ? 'حدث خطأ أثناء تعيين الفصول الدراسية' : 'Error assigning classes');
        })
        .finally(() => {
          setIsSaving(false);
        });
      } else {
        setFormError(data.message || 'Error');
        setIsSaving(false);
      }
    })
    .catch(err => {
      console.error("Error adding subject:", err);
      setFormError(lang === 'ar' ? 'حدث خطأ أثناء حفظ المادة' : 'Error saving subject');
      setIsSaving(false);
    });
  };

  const submitEditSubject = (confirmExistingGrades = false) => {
    setFormError('');
    if (!modalSubjectNameAr.trim() || !modalSubjectNameEn.trim()) {
      setFormError(t.emptyError);
      return;
    }

    const targetSub = subjects.find(s => s.id === selectedSubjectIdForEdit);
    if (!targetSub) return;

    setIsSaving(true);
    const dbSubjectId = Number(String(selectedSubjectIdForEdit).replace('sub-', ''));

    subjectsService.updateSubject(dbSubjectId, {
      name_ar: modalSubjectNameAr.trim(),
      name_en: modalSubjectNameEn.trim(),
      show_in_grade_sheet: targetSub.defaultType === 'basic' ? true : modalShowInGradeSheet,
      show_in_certificate: targetSub.defaultType === 'basic' ? true : modalShowInCertificate,
      show_in_control: targetSub.defaultType === 'basic' ? true : modalShowInControl,
      show_in_parent: targetSub.defaultType === 'basic' ? true : modalShowInParent,
    })
    .then(data => {
      if (data.success) {
        setModalRequiresGradeConfirm(false);
        subjectsService.syncClasses(dbSubjectId, modalSubjectClasses)
        .then(() => {
          fetchSubjects({ force: true });
          fetchClasses({ force: true });
          setShowEditSubjectModal(false);
          setToastMessage(lang === 'ar' ? 'تم تحديث المادة بنجاح!' : 'Subject details updated successfully!');
          setTimeout(() => setToastMessage(''), 3000);
        })
        .catch(err => {
          console.error("Error syncing classes:", err);
          setFormError(lang === 'ar' ? 'حدث خطأ أثناء تحديث الفصول الدراسية' : 'Error updating classes');
        })
        .finally(() => {
          setIsSaving(false);
        });
      } else {
        setFormError(data.message || 'Error');
        setIsSaving(false);
      }
    })
    .catch(err => {
      console.error("Error updating subject:", err);
      const msg = err?.data?.message || err?.message || (lang === 'ar' ? 'حدث خطأ أثناء تعديل المادة' : 'Error editing subject');
      setFormError(msg);
      if (err?.data?.requires_grade_confirmation) {
        setModalRequiresGradeConfirm(true);
      }
      setIsSaving(false);
    });
  };

  const handleEditSubject = (e) => {
    e.preventDefault();
    submitEditSubject(false);
  };

  const classificationMutation = useMutation({
    mutationFn: ({ dbSubjectId, payload }) => subjectsService.updateSubject(dbSubjectId, payload),
    onSuccess: (data, variables) => {
      if (data?.success) {
        // Optimistically reflect new classification immediately in UI state & cache
        setSubjects((prev) =>
          prev.map((s) =>
            s.numericId === variables.dbSubjectId
              ? {
                  ...s,
                  defaultType: data.subject?.default_type || variables.payload.default_type,
                  showInGradeSheet: (data.subject?.show_in_grade_sheet ?? variables.payload.show_in_grade_sheet) !== false,
                  showInCertificate: (data.subject?.show_in_certificate ?? variables.payload.show_in_certificate) !== false,
                  showInControl: (data.subject?.show_in_control ?? variables.payload.show_in_control) !== false,
                  showInParent: (data.subject?.show_in_parent ?? variables.payload.show_in_parent) !== false,
                }
              : s
          )
        );
        queryClient.invalidateQueries({ queryKey: ['subjects'] });
        queryClient.invalidateQueries({ queryKey: ['classes'] });
        setShowClassificationModal(false);
        setModalAdminConfirmChecked(false);
        setToastMessage(lang === 'ar' ? 'تم تنفيذ الإجراء الإداري لتغيير تصنيف المادة مع الحفاظ على الدرجات.' : 'Subject classification updated safely.');
        setTimeout(() => setToastMessage(''), 3500);
      } else {
        setFormError(data?.message || 'Error');
      }
    },
    onError: (err) => {
      setFormError(err?.data?.message || err?.message || (lang === 'ar' ? 'تعذر تغيير تصنيف المادة' : 'Failed to change subject classification'));
    },
    onSettled: () => {
      setIsSaving(false);
    },
  });

  const handleAdministrativeClassificationSubmit = (e) => {
    e.preventDefault();
    setFormError('');
    const targetSub = subjects.find(s => s.id === selectedSubjectIdForEdit);
    if (!targetSub) return;
    if (!modalAdminConfirmChecked) {
      setFormError(lang === 'ar'
        ? 'يرجى تأكيد الإقرار الإداري قبل تغيير تصنيف المادة.'
        : 'Please confirm the administrative acknowledgement first.');
      return;
    }

    setIsSaving(true);
    const dbSubjectId = Number(String(selectedSubjectIdForEdit).replace('sub-', ''));

    classificationMutation.mutate({
      dbSubjectId,
      payload: {
        default_type: modalSubjectDefaultType,
        show_in_grade_sheet: modalSubjectDefaultType === 'basic' ? true : modalShowInGradeSheet,
        show_in_certificate: modalSubjectDefaultType === 'basic' ? true : modalShowInCertificate,
        show_in_control: modalSubjectDefaultType === 'basic' ? true : modalShowInControl,
        show_in_parent: modalSubjectDefaultType === 'basic' ? true : modalShowInParent,
        apply_scope: modalApplyScope,
        force_override_custom: modalForceOverrideCustom,
        confirm_with_existing_grades: true,
      },
    });
  };

  const handleDeleteSubject = (id) => {
    const sub = subjects.find(s => s.id === id);
    if (!sub) return;
    triggerConfirm({
      title: lang === 'ar' ? 'حذف المادة الدراسية' : 'Delete Subject',
      message: lang === 'ar' ? `هل أنت متأكد من حذف مادة ${sub.name}؟ سيتم إزالتها من جميع الفصول وتكليفات المعلمين.` : `Are you sure you want to delete ${sub.nameEn}? It will be removed from all classes and teacher assignments.`,
      onConfirm: () => {
        const dbSubjectId = Number(String(id).replace('sub-', ''));

        subjectsService.deleteSubject(dbSubjectId)
        .then(data => {
          if (data.success) {
            fetchSubjects({ force: true });
            fetchClasses({ force: true });
            setToastMessage(lang === 'ar' ? 'تم حذف المادة بنجاح' : 'Subject deleted successfully');
            setTimeout(() => setToastMessage(''), 3000);
          }
        })
        .catch(err => {
          console.error("Error deleting subject:", err);
        });
      }
    });
  };

  return (
    <>
      <div className="section-card">
      <div className="section-card-header no-print">
        <h3 className="section-card-title headline-small" style={{ fontSize: '18px' }}>
          {lang === 'ar' ? 'سجل المواد الدراسية والمناهج' : 'Subjects & Curriculum Registry'}
        </h3>
        {canAction('subjects', 'create') && (
          <button 
            className="btn-accent"
            onClick={() => {
              setFormError('');
              setModalSubjectNameAr('');
              setModalSubjectNameEn('');
              setModalSubjectClasses([]);
              setShowSubjectModal(true);
            }}
          >
            <Plus size={18} strokeWidth={2.5} style={{ marginInlineEnd: '4px' }} />
            {lang === 'ar' ? 'إضافة مادة جديدة' : 'Add New Subject'}
          </button>
        )}
      </div>

      {/* Search Box */}
      <div className="students-controls no-print" style={{ marginBottom: 'var(--space-lg)' }}>
        <div className="search-box">
          <Search size={18} />
          <input 
            type="text"
            className="text-field"
            placeholder={lang === 'ar' ? 'ابحث عن مادة...' : 'Search for a subject...'}
            value={subjectSearchQuery}
            onChange={(e) => setSubjectSearchQuery(e.target.value)}
          />
        </div>
      </div>

      {/* Subjects grid container */}
      <div className="subjects-grid">
        {(() => {
          const filtered = subjects.filter(sub => {
            const query = subjectSearchQuery.toLowerCase();
            return (
              sub.name.toLowerCase().includes(query) ||
              sub.nameEn.toLowerCase().includes(query)
            );
          });

          if (filtered.length === 0) {
            return (
              <div style={{ gridColumn: '1 / -1', padding: '48px 24px', textAlign: 'center', border: '1px dashed var(--color-border)', borderRadius: 'var(--radius-card)', background: 'var(--color-surface)' }}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
                  <span style={{ fontSize: '32px' }}>
                    {subjectSearchQuery ? "🔍" : "📂"}
                  </span>
                  <span style={{ fontWeight: '600', fontSize: '15px', color: 'var(--color-text-primary)' }}>
                    {subjectSearchQuery 
                      ? (lang === 'ar' ? 'لا توجد مواد تطابق بحثك' : 'No matching subjects found')
                      : (lang === 'ar' ? 'لا توجد مواد دراسية مسجلة حالياً' : 'No subjects registered yet')
                    }
                  </span>
                  <span style={{ fontSize: '13px', color: 'var(--color-text-secondary)' }}>
                    {subjectSearchQuery 
                      ? (lang === 'ar' ? 'جرب البحث بكلمة مفتاحية مختلفة' : 'Try searching for a different keyword')
                      : (lang === 'ar' ? 'لم يتم إضافة أي بيانات بعد' : 'No records have been added yet')
                    }
                  </span>
                </div>
              </div>
            );
          }

          return filtered.map(sub => {
            // Find classes studying this subject
            const studyingClasses = classes.filter(c => c.subjects.includes(sub.name));
            // Find teachers teaching this subject by name or ID
            const rawSubId = sub.id ? parseInt(String(sub.id).replace(/\D/g, ''), 10) : null;
            const teachingTeachers = teachers.filter(t => 
              (t.subjects && t.subjects.includes(sub.name)) ||
              (t.subjectIds && rawSubId && t.subjectIds.includes(rawSubId)) ||
              t.subject === sub.name
            );

            return (
              <div className="subject-card" key={sub.id}>
                <div className="subject-card-icon" style={{ fontSize: '24px', color: 'var(--color-accent)' }}>
                  📚
                </div>
                <div className="subject-card-header-info">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h4 className="title-large" style={{ margin: 0, fontWeight: '700' }}>
                      {lang === 'ar' ? sub.name : sub.nameEn}
                    </h4>
                    <span style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: sub.defaultType === 'descriptive'
                        ? '#fef3c7'
                        : sub.defaultType === 'internal'
                          ? '#ffedd5'
                          : '#dbeafe',
                      color: sub.defaultType === 'descriptive'
                        ? '#92400e'
                        : sub.defaultType === 'internal'
                          ? '#9a3412'
                          : '#1e40af',
                    }}>
                      {sub.defaultType === 'descriptive'
                        ? (lang === 'ar' ? 'تقديرية' : 'Descriptive')
                        : sub.defaultType === 'internal'
                          ? (lang === 'ar' ? 'داخلية / محجوبة' : 'Internal / Hidden')
                          : (lang === 'ar' ? 'أساسية' : 'Basic')}
                    </span>
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
                    {lang === 'ar' ? `الرمز: ${sub.code || sub.id}` : `Code: ${sub.code || sub.id}`}
                  </span>
                </div>
                
                <div className="subject-card-body" style={{ marginTop: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px' }}>
                    <span>🏫 {lang === 'ar' ? 'الفصول الدراسية:' : 'Classes:'}</span>
                    <strong style={{ color: 'var(--color-text-primary)' }}>{studyingClasses.length} {lang === 'ar' ? 'فصل' : 'classes'}</strong>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', fontSize: '13px' }}>
                    <span>👨‍🏫 {lang === 'ar' ? 'معلمو المادة:' : 'Teachers:'}</span>
                    <strong style={{ color: 'var(--color-text-primary)' }}>{teachingTeachers.length} {lang === 'ar' ? 'معلم' : 'teachers'}</strong>
                  </div>

                  {/* Classes preview */}
                  <div style={{ marginBottom: '12px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 'bold', marginBottom: '4px', color: 'var(--color-text-secondary)' }}>
                      📍 {lang === 'ar' ? 'الفصول المقررة:' : 'Assigned Classes:'}
                    </div>
                    <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', maxHeight: '55px', overflowY: 'auto' }}>
                      {studyingClasses.length > 0 ? (
                        studyingClasses.map((cls, cIdx) => (
                          <span key={cIdx} className="chip" style={{ fontSize: '10px', padding: '2px 6px', background: 'rgba(30, 80, 142, 0.05)', color: 'var(--color-primary-ui)', cursor: 'default', border: '1px solid rgba(30, 80, 142, 0.1)' }}>
                            {lang === 'ar' ? cls.name : cls.nameEn}
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: '11px', fontStyle: 'italic', color: 'var(--color-text-secondary)' }}>
                          {lang === 'ar' ? 'غير مسندة لفصول' : 'Not assigned to classes'}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Teachers preview */}
                  <div style={{ marginBottom: '12px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 'bold', marginBottom: '4px', color: 'var(--color-text-secondary)' }}>
                      🎓 {lang === 'ar' ? 'هيئة التدريس:' : 'Teaching Faculty:'}
                    </div>
                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                      {teachingTeachers.length > 0 ? (
                        teachingTeachers.map((teach, tIdx) => (
                          <span 
                            key={tIdx} 
                            style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 8px', background: 'rgba(30, 80, 142, 0.04)', borderRadius: '12px', border: '1px solid var(--color-border)' }}
                          >
                            {renderAvatar(teach.photo, "👨‍🏫", { width: '20px', height: '20px', fontSize: '13px', marginInlineEnd: 0 })}
                            <span style={{ fontWeight: '500' }}>{lang === 'ar' ? teach.name : (teach.nameEn || teach.name)}</span>
                          </span>
                        ))
                      ) : (
                        <span style={{ fontSize: '11px', fontStyle: 'italic', color: 'var(--color-text-secondary)' }}>
                          {lang === 'ar' ? 'لا يوجد معلمون' : 'No teachers assigned'}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="subject-card-actions" style={{ display: 'flex', gap: '8px', marginTop: 'auto', paddingTop: '12px', borderTop: '1px solid var(--color-border)' }}>
                  {canAction('subjects', 'update') && (
                    <button 
                      className="btn-elevated"
                      style={{ flex: 1, padding: '8px 4px', fontSize: '12px' }}
                      onClick={() => {
                        setFormError('');
                        setModalRequiresGradeConfirm(false);
                        setSelectedSubjectIdForEdit(sub.id);
                        setModalSubjectNameAr(sub.name);
                        setModalSubjectNameEn(sub.nameEn || '');
                        setModalSubjectDefaultType(sub.defaultType || 'basic');
                        setModalShowInGradeSheet(sub.showInGradeSheet !== false);
                        setModalShowInCertificate(sub.showInCertificate !== false);
                        setModalShowInControl(sub.showInControl !== false);
                        setModalShowInParent(sub.showInParent !== false);
                        setModalApplyScope('new_only');
                        setModalForceOverrideCustom(false);
                        setModalSubjectClasses(classes.filter(c => c.subjects.includes(sub.name)).map(c => c.name));
                        setShowEditSubjectModal(true);
                      }}
                    >
                      📝 {lang === 'ar' ? 'تعديل / تعيين' : 'Edit / Assign'}
                    </button>
                  )}
                  {canAction('subjects', 'delete') && (
                    <button 
                      className="btn-elevated danger"
                      style={{ padding: '8px 10px', fontSize: '12px', color: 'var(--color-error)' }}
                      onClick={() => handleDeleteSubject(sub.id)}
                    >
                      🗑️
                    </button>
                  )}
                </div>
              </div>
            );
          });
        })()}
      </div>
      </div>

      {/* MODAL DIALOG: ADD SUBJECT */}
      {showSubjectModal && (
        <div className="modal-overlay no-print">
          <div className="modal-container" style={{ maxWidth: '500px' }}>
            <header className="modal-header">
              <h3 className="modal-title">📚 {lang === 'ar' ? 'إضافة مادة دراسية جديدة' : 'Add New Subject'}</h3>
              <button className="modal-close-btn" onClick={() => setShowSubjectModal(false)}>
                <X size={20} strokeWidth={2.5} />
              </button>
            </header>
            <form onSubmit={handleAddSubject}>
              <div className="modal-body">
                {formError && (
                  <div style={{ padding: 'var(--space-md)', backgroundColor: 'rgba(220, 38, 38, 0.1)', color: 'var(--color-error)', borderRadius: 'var(--radius-chip)', fontSize: '13px', fontWeight: '600', marginBottom: '12px' }}>
                    {formError}
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">{lang === 'ar' ? 'اسم المادة (بالعربية)' : 'Subject Name (Arabic)'} <span style={{ color: 'var(--color-error)' }}>*</span></label>
                  <input 
                    type="text" 
                    className="text-field"
                    placeholder="مثال: التربية الفنية"
                    value={modalSubjectNameAr}
                    onChange={(e) => setModalSubjectNameAr(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{lang === 'ar' ? 'اسم المادة (بالإنجليزية)' : 'Subject Name (English)'} <span style={{ color: 'var(--color-error)' }}>*</span></label>
                  <input 
                    type="text" 
                    className="text-field"
                    placeholder="e.g. Art Education"
                    value={modalSubjectNameEn}
                    onChange={(e) => setModalSubjectNameEn(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{lang === 'ar' ? 'النوع الافتراضي للمادة' : 'Default Subject Type'}</label>
                  <select
                    className="text-field"
                    value={modalSubjectDefaultType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setModalSubjectDefaultType(val);
                      if (val === 'internal') {
                        setModalShowInControl(false);
                        setModalShowInParent(false);
                        setModalShowInGradeSheet(false);
                        setModalShowInCertificate(false);
                      } else {
                        setModalShowInControl(val === 'basic');
                        setModalShowInParent(true);
                        setModalShowInGradeSheet(true);
                        setModalShowInCertificate(true);
                      }
                    }}
                  >
                    <option value="basic">{lang === 'ar' ? 'مادة أساسية (اختبار ودرجات رقمية)' : 'Basic Subject'}</option>
                    <option value="descriptive">{lang === 'ar' ? 'مادة تقديرية (تقدير وصفي)' : 'Descriptive Subject'}</option>
                    <option value="internal">{lang === 'ar' ? 'مادة بدرجات داخلية / محجوبة (بدرجات محفوظة مع تحكم بالإظهار)' : 'Internal / Hidden Numeric Subject'}</option>
                  </select>
                </div>
                {modalSubjectDefaultType !== 'basic' && (
                  <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '10px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-input)', background: '#f8fafc' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={modalShowInGradeSheet} onChange={(e) => setModalShowInGradeSheet(e.target.checked)} />
                      {lang === 'ar' ? 'طباعة في كشف الدرجات' : 'Show in Grade Sheet'}
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={modalShowInCertificate} onChange={(e) => setModalShowInCertificate(e.target.checked)} />
                      {lang === 'ar' ? 'طباعة في الشهادة والتقارير' : 'Show in Certificate'}
                    </label>
                    {modalSubjectDefaultType === 'internal' && (
                      <>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
                          <input type="checkbox" checked={modalShowInControl} onChange={(e) => setModalShowInControl(e.target.checked)} />
                          {lang === 'ar' ? 'إظهار في الكنترول' : 'Show in Control'}
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
                          <input type="checkbox" checked={modalShowInParent} onChange={(e) => setModalShowInParent(e.target.checked)} />
                          {lang === 'ar' ? 'إرسال وعرض لولي الأمر' : 'Show to Parent'}
                        </label>
                      </>
                    )}
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">{lang === 'ar' ? 'الفصول المدرسية للمادة' : 'Classes Studying This Subject'}</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--color-border)', padding: '12px', borderRadius: 'var(--radius-input)' }}>
                    {classes.map(cls => (
                      <label key={cls.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
                        <input 
                          type="checkbox"
                          checked={modalSubjectClasses.includes(cls.name)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setModalSubjectClasses(prev => [...prev, cls.name]);
                            } else {
                              setModalSubjectClasses(prev => prev.filter(c => c !== cls.name));
                            }
                          }}
                        />
                        {lang === 'ar' ? cls.name : cls.nameEn}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn-elevated" onClick={() => setShowSubjectModal(false)} style={{ height: '48px' }} disabled={isSaving}>{t.cancel}</button>
                <button type="submit" className="btn-filled" style={{ height: '48px', opacity: isSaving ? 0.7 : 1 }} disabled={isSaving}>
                  {isSaving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : t.submit}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DIALOG: EDIT SUBJECT */}
      {showEditSubjectModal && (
        <div className="modal-overlay no-print">
          <div className="modal-container" style={{ maxWidth: '500px' }}>
            <header className="modal-header">
              <h3 className="modal-title">📚 {lang === 'ar' ? 'تعديل المادة الدراسية' : 'Edit Subject Details'}</h3>
              <button className="modal-close-btn" onClick={() => setShowEditSubjectModal(false)}>
                <X size={20} strokeWidth={2.5} />
              </button>
            </header>
            <form onSubmit={handleEditSubject}>
              <div className="modal-body">
                {formError && (
                  <div style={{ padding: 'var(--space-md)', backgroundColor: 'rgba(220, 38, 38, 0.1)', color: 'var(--color-error)', borderRadius: 'var(--radius-chip)', fontSize: '13px', fontWeight: '600', marginBottom: '12px' }}>
                    {formError}
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">{lang === 'ar' ? 'اسم المادة (بالعربية)' : 'Subject Name (Arabic)'} <span style={{ color: 'var(--color-error)' }}>*</span></label>
                  <input 
                    type="text" 
                    className="text-field"
                    value={modalSubjectNameAr}
                    onChange={(e) => setModalSubjectNameAr(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{lang === 'ar' ? 'اسم المادة (بالإنجليزية)' : 'Subject Name (English)'} <span style={{ color: 'var(--color-error)' }}>*</span></label>
                  <input 
                    type="text" 
                    className="text-field"
                    value={modalSubjectNameEn}
                    onChange={(e) => setModalSubjectNameEn(e.target.value)}
                    required
                  />
                </div>
                <div className="form-group" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', padding: '10px 12px', background: '#f8fafc', borderRadius: 'var(--radius-input)', border: '1px solid var(--color-border)' }}>
                  <div>
                    <div style={{ fontSize: '12px', color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                      {lang === 'ar' ? 'تصنيف المادة الحالي:' : 'Current Subject Classification:'}
                    </div>
                    <div style={{ fontSize: '13.5px', fontWeight: 800, color: modalSubjectDefaultType === 'descriptive' ? '#7c3aed' : (modalSubjectDefaultType === 'internal' ? '#b45309' : '#1d4ed8'), marginTop: '2px' }}>
                      {modalSubjectDefaultType === 'descriptive'
                        ? (lang === 'ar' ? 'مادة تقديرية (تقدير وصفي)' : 'Descriptive Subject')
                        : modalSubjectDefaultType === 'internal'
                          ? (lang === 'ar' ? 'مادة بدرجات داخلية / محجوبة (بدرجات محفوظة مع تحكم بالإظهار)' : 'Internal / Hidden Numeric')
                          : (lang === 'ar' ? 'مادة أساسية (اختبار ودرجات رقمية)' : 'Basic Subject')}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-elevated"
                    style={{ fontSize: '12px', padding: '7px 12px', borderColor: '#f59e0b', color: '#b45309', fontWeight: 700 }}
                    onClick={() => {
                      setFormError('');
                      setModalAdminConfirmChecked(false);
                      setShowEditSubjectModal(false);
                      setShowClassificationModal(true);
                    }}
                  >
                    ⚖️ {lang === 'ar' ? 'إجراء إداري: تغيير التصنيف' : 'Admin: Change Classification'}
                  </button>
                </div>
                {modalSubjectDefaultType !== 'basic' && (
                  <div className="form-group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', padding: '10px 12px', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-input)', background: '#f8fafc' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={modalShowInGradeSheet} onChange={(e) => setModalShowInGradeSheet(e.target.checked)} />
                      {lang === 'ar' ? 'طباعة في كشف الدرجات' : 'Show in Grade Sheet'}
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={modalShowInCertificate} onChange={(e) => setModalShowInCertificate(e.target.checked)} />
                      {lang === 'ar' ? 'طباعة في الشهادة والتقارير' : 'Show in Certificate'}
                    </label>
                    {modalSubjectDefaultType === 'internal' && (
                      <>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
                          <input type="checkbox" checked={modalShowInControl} onChange={(e) => setModalShowInControl(e.target.checked)} />
                          {lang === 'ar' ? 'إظهار في الكنترول' : 'Show in Control'}
                        </label>
                        <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', cursor: 'pointer' }}>
                          <input type="checkbox" checked={modalShowInParent} onChange={(e) => setModalShowInParent(e.target.checked)} />
                          {lang === 'ar' ? 'إرسال وعرض لولي الأمر' : 'Show to Parent'}
                        </label>
                      </>
                    )}
                  </div>
                )}
                <div className="form-group">
                  <label className="form-label">{lang === 'ar' ? 'الفصول المدرسية للمادة' : 'Classes Studying This Subject'}</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--color-border)', padding: '12px', borderRadius: 'var(--radius-input)' }}>
                    {classes.map(cls => (
                      <label key={cls.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px', cursor: 'pointer' }}>
                        <input 
                          type="checkbox"
                          checked={modalSubjectClasses.includes(cls.name)}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setModalSubjectClasses(prev => [...prev, cls.name]);
                            } else {
                              setModalSubjectClasses(prev => prev.filter(c => c !== cls.name));
                            }
                          }}
                        />
                        {lang === 'ar' ? cls.name : cls.nameEn}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn-elevated" onClick={() => setShowEditSubjectModal(false)} style={{ height: '48px' }} disabled={isSaving}>{t.cancel}</button>
                <button type="submit" className="btn-filled" style={{ height: '48px', opacity: isSaving ? 0.7 : 1 }} disabled={isSaving}>
                  {isSaving ? (lang === 'ar' ? 'جاري الحفظ...' : 'Saving...') : t.submit}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DIALOG: ADMINISTRATIVE SUBJECT CLASSIFICATION CHANGE */}
      {showClassificationModal && (
        <div className="modal-overlay">
          <div className="modal-container" style={{ maxWidth: '520px' }}>
            <header className="modal-header">
              <h3 className="modal-title">⚖️ {lang === 'ar' ? `إجراء إداري: تغيير تصنيف المادة (${modalSubjectNameAr})` : `Admin Action: Change Classification (${modalSubjectNameEn})`}</h3>
              <button className="modal-close-btn" onClick={() => setShowClassificationModal(false)}>
                <X size={20} strokeWidth={2.5} />
              </button>
            </header>
            <form onSubmit={handleAdministrativeClassificationSubmit}>
              <div className="modal-body">
                {formError && <div style={{ color: 'var(--color-error)', fontSize: '13px', marginBottom: '12px', fontWeight: 'bold' }}>{formError}</div>}

                <div style={{ padding: '12px', background: '#fffbeb', border: '1px solid #f59e0b', borderRadius: 'var(--radius-input)', marginBottom: '14px', fontSize: '12.5px', color: '#92400e', lineHeight: 1.6 }}>
                  <div style={{ fontWeight: 800, marginBottom: '4px' }}>⚠️ {lang === 'ar' ? 'تحذير إداري مهم' : 'Important Administrative Warning'}</div>
                  {lang === 'ar'
                    ? 'تغيير تصنيف المادة بين (أساسية ↔ تقديرية) إجراء إداري مستقل؛ لا يحوّل الدرجات الرقمية إلى تقديرات وصفية ولا يحذف أي درجات محفوظة للطلاب.'
                    : 'Changing classification does NOT convert numeric grades to descriptive estimates or delete any saved student grades.'}
                </div>

                <div className="form-group">
                  <label className="form-label">{lang === 'ar' ? 'التصنيف الجديد للمادة' : 'New Classification'}</label>
                  <select
                    className="text-field"
                    value={modalSubjectDefaultType}
                    onChange={(e) => {
                      const val = e.target.value;
                      setModalSubjectDefaultType(val);
                      if (val === 'internal') {
                        setModalShowInControl(false);
                        setModalShowInParent(false);
                        setModalShowInGradeSheet(false);
                        setModalShowInCertificate(false);
                      } else {
                        setModalShowInControl(val === 'basic');
                        setModalShowInParent(true);
                        setModalShowInGradeSheet(true);
                        setModalShowInCertificate(true);
                      }
                    }}
                  >
                    <option value="basic">{lang === 'ar' ? 'مادة أساسية (اختبار ودرجات رقمية)' : 'Basic Subject'}</option>
                    <option value="descriptive">{lang === 'ar' ? 'مادة تقديرية (تقدير وصفي)' : 'Descriptive Subject'}</option>
                    <option value="internal">{lang === 'ar' ? 'مادة بدرجات داخلية / محجوبة (بدرجات محفوظة مع تحكم بالإظهار)' : 'Internal / Hidden Numeric'}</option>
                  </select>
                </div>

                <div className="form-group" style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: 'var(--radius-input)', border: '1px solid var(--color-border)' }}>
                  <label className="form-label" style={{ marginBottom: '6px' }}>{lang === 'ar' ? 'نطاق تطبيق التغيير:' : 'Scope:'}</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '13px' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <input type="radio" name="adminApplyScope" value="new_only" checked={modalApplyScope === 'new_only'} onChange={() => setModalApplyScope('new_only')} />
                      {lang === 'ar' ? 'تطبيق على الإسنادات الجديدة فقط' : 'Apply to new assignments only'}
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                      <input type="radio" name="adminApplyScope" value="current_year" checked={modalApplyScope === 'current_year'} onChange={() => setModalApplyScope('current_year')} />
                      {lang === 'ar' ? 'تطبيق على إسنادات العام الدراسي الحالي' : 'Apply to current academic year assignments'}
                    </label>
                    {modalApplyScope === 'current_year' && (
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', marginInlineStart: '20px', fontSize: '12px', color: 'var(--color-text-secondary)', cursor: 'pointer' }}>
                        <input type="checkbox" checked={modalForceOverrideCustom} onChange={(e) => setModalForceOverrideCustom(e.target.checked)} />
                        {lang === 'ar' ? 'تجاوز التخصيصات الفردية في الفصول (إجباري)' : 'Override custom class settings'}
                      </label>
                    )}
                  </div>
                </div>

                <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginTop: '12px', padding: '10px', borderRadius: '8px', border: '1px solid #d97706', background: '#fef3c7', fontSize: '12.5px', fontWeight: 700, color: '#78350f', cursor: 'pointer' }}>
                  <input type="checkbox" checked={modalAdminConfirmChecked} onChange={(e) => setModalAdminConfirmChecked(e.target.checked)} style={{ marginTop: '3px' }} />
                  <span>
                    {lang === 'ar'
                      ? 'أؤكد تنفيذ هذا الإجراء الإداري مع علمي بأن الدرجات الحالية لن تُحذف ولن تُحوّل تلقائيًا.'
                      : 'I confirm this administrative action knowing existing grades will be preserved as-is.'}
                  </span>
                </label>
              </div>
              <footer className="modal-footer">
                <button type="button" className="btn-elevated" onClick={() => setShowClassificationModal(false)} style={{ height: '48px' }} disabled={isSaving}>{t.cancel}</button>
                <button type="submit" className="btn-filled" style={{ height: '48px', background: '#d97706', opacity: isSaving || !modalAdminConfirmChecked ? 0.65 : 1 }} disabled={isSaving || !modalAdminConfirmChecked}>
                  {isSaving ? (lang === 'ar' ? 'جاري التنفيذ...' : 'Applying...') : (lang === 'ar' ? 'تأكيد تغيير التصنيف' : 'Confirm Classification Change')}
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DIALOG: SUBJECT DETAILS */}
      {showSubjectDetailsModal && selectedSubjectForDetails && (
        <div className="modal-overlay">
          <div className="modal-container" style={{ maxWidth: '600px' }}>
            <header className="modal-header">
              <h3 className="modal-title">📚 {lang === 'ar' ? `تفاصيل المادة: ${selectedSubjectForDetails.name}` : `Subject Details: ${selectedSubjectForDetails.nameEn}`}</h3>
              <button className="modal-close-btn" onClick={() => { setShowSubjectDetailsModal(false); setSelectedSubjectForDetails(null); }}>
                <X size={20} strokeWidth={2.5} />
              </button>
            </header>
            <div className="modal-body">
              {/* Classes studying this subject and their assigned teachers */}
              <h4 style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '8px' }}>🏫 {lang === 'ar' ? 'الفصول الدراسية والمعلمون المكلفون:' : 'Classes & Assigned Teachers:'}</h4>
              <div style={{ maxHeight: '200px', overflowY: 'auto', border: '1px solid var(--color-border)', borderRadius: '12px', marginBottom: '20px' }}>
                <table className="students-table" style={{ margin: 0, width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '8px 12px', fontSize: '12px' }}>{lang === 'ar' ? 'الفصل الدراسي' : 'Class'}</th>
                      <th style={{ padding: '8px 12px', fontSize: '12px' }}>{t.teacherName}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {classes.filter(c => c.subjects.includes(selectedSubjectForDetails.name)).length > 0 ? (
                      classes
                        .filter(c => c.subjects.includes(selectedSubjectForDetails.name))
                        .map((cls, idx) => {
                          const classTeacher = teachers.find(t => 
                            t.teachingAssignments && 
                            t.teachingAssignments.some(a => a.class === cls.name && a.subject === selectedSubjectForDetails.name)
                          );
                          return (
                            <tr key={idx}>
                              <td style={{ padding: '8px 12px', fontSize: '13px', fontWeight: 'bold' }}>
                                {lang === 'ar' ? cls.name : cls.nameEn}
                              </td>
                              <td style={{ padding: '8px 12px', fontSize: '13px', fontWeight: '600' }}>
                                {classTeacher ? (
                                  <>
                                    {renderAvatar(classTeacher.photo, "👨‍🏫")}
                                    {lang === 'ar' ? classTeacher.name : classTeacher.nameEn}
                                  </>
                                ) : (
                                  <span style={{ color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                                    {lang === 'ar' ? 'غير مسند' : 'Not Assigned'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                    ) : (
                      <tr>
                        <td colSpan="2" style={{ textAlign: 'center', padding: '16px', color: 'var(--color-text-secondary)', fontSize: '12px' }}>
                          {lang === 'ar' ? 'لا توجد فصول تدرس هذه المادة حالياً' : 'No classes are studying this subject currently'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Teachers Teaching list */}
              <h4 style={{ fontSize: '14px', fontWeight: 'bold', marginBottom: '8px' }}>👨‍🏫 {lang === 'ar' ? 'معلمو المادة المقيدون:' : 'Teachers teaching this subject:'}</h4>
              <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid var(--color-border)', borderRadius: '12px' }}>
                <table className="students-table" style={{ margin: 0, width: '100%' }}>
                  <thead>
                    <tr>
                      <th style={{ padding: '8px 12px', fontSize: '12px' }}>{t.teacherName}</th>
                      <th style={{ padding: '8px 12px', fontSize: '12px' }}>{t.assignedClasses}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {teachers.filter(t => t.teachingAssignments && t.teachingAssignments.some(a => a.subject === selectedSubjectForDetails.name)).length > 0 ? (
                      teachers
                        .filter(t => t.teachingAssignments && t.teachingAssignments.some(a => a.subject === selectedSubjectForDetails.name))
                        .map(teach => {
                          const assignedClassesForThisSubject = teach.teachingAssignments
                             .filter(a => a.subject === selectedSubjectForDetails.name)
                             .map(a => a.class);
                          return (
                            <tr key={teach.id}>
                              <td style={{ padding: '8px 12px', fontSize: '13px', fontWeight: '600' }}>
                                {renderAvatar(teach.photo, "👨‍🏫")}
                                {lang === 'ar' ? teach.name : teach.nameEn}
                              </td>
                              <td style={{ padding: '8px 12px', fontSize: '12px' }}>
                                <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                  {assignedClassesForThisSubject.map((cName, cIdx) => (
                                    <span key={cIdx} className="chip" style={{ fontSize: '10px', padding: '1px 6px', cursor: 'default' }}>
                                      {cName}
                                    </span>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          );
                        })
                    ) : (
                      <tr>
                        <td colSpan="2" style={{ textAlign: 'center', padding: '20px', color: 'var(--color-text-secondary)', fontSize: '12px' }}>
                          {lang === 'ar' ? 'لا يوجد معلمون مسندون لهذه المادة بعد' : 'No teachers assigned to this subject yet'}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <footer className="modal-footer">
              <button className="btn-filled" onClick={() => { setShowSubjectDetailsModal(false); setSelectedSubjectForDetails(null); }}>
                {lang === 'ar' ? 'إغلاق النافذة' : 'Close'}
              </button>
            </footer>
          </div>
        </div>
      )}
    </>
  );
}
