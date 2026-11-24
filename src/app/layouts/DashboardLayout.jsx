import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useAcademicYear } from '../../contexts/AcademicYear/AcademicYearContext';
import Sidebar from '../../components/Sidebar';
import Navbar from '../../components/Navbar';
import StudentCardModal from '../../components/StudentCardModal';
import ConfirmModal from '../../components/ConfirmModal';
import Toast from '../../components/Toast';

export default function DashboardLayout() {
  const { isMobileMenuOpen, setIsMobileMenuOpen, setToastMessage, lang } = useApp();
  const { academicYears, hasLoadedYears } = useAcademicYear();

  useEffect(() => {
    const handleGuardError = (event) => {
      const detail = event?.detail;
      if (detail?.message) {
        setToastMessage?.(detail.message, 'error');
      }
    };
    window.addEventListener('api-academic-year-guard', handleGuardError);
    return () => window.removeEventListener('api-academic-year-guard', handleGuardError);
  }, [setToastMessage]);

  const showBootstrapWarning = hasLoadedYears && academicYears.length === 0;

  return (
    <div className="app-container">
      <Sidebar />
      {/* Mobile backdrop overlay — closes sidebar when tapped outside */}
      {isMobileMenuOpen && (
        <div
          className="mobile-drawer-backdrop"
          onClick={() => setIsMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}
      <div className="main-workspace">
        <Navbar />
        <main className="main-content-layout">
          {showBootstrapWarning && (
            <div
              role="alert"
              style={{
                margin: '12px 16px 0',
                padding: '12px 16px',
                borderRadius: '12px',
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: '#991b1b',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                fontSize: '13.5px',
                fontWeight: 700,
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <span>
                {lang === 'ar'
                  ? 'تنبيه تهيئة: لا يوجد عام دراسي نشط مفعّل في النظام حالياً (NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED). يرجى إنشاء العام الدراسي الأول من قائمة العام الدراسي في الشريط العلوي لتفعيل العمليات التشغيلية.'
                  : 'Bootstrap Notice: No active academic year is configured (NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED). Please create the first academic year from the top bar menu.'}
              </span>
            </div>
          )}
          <div className="content-area">
            <Outlet />
          </div>
        </main>
      </div>
      <StudentCardModal />
      <ConfirmModal />
      <Toast />
    </div>
  );
}
