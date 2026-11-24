import { useEffect, useState } from 'react';
import { X, History, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';

const ACTION_LABELS = {
  created: { ar: 'إنشاء عام', en: 'Created', color: '#2563eb', bg: 'rgba(37,99,235,0.12)' },
  updated: { ar: 'تحديث بيانات', en: 'Updated', color: '#475569', bg: 'rgba(71,85,105,0.12)' },
  set_current: { ar: 'تعيين كعام حالي', en: 'Set Current', color: '#059669', bg: 'rgba(5,150,105,0.12)' },
  closed: { ar: 'إقفال وأرشفة', en: 'Closed', color: '#b45309', bg: 'rgba(245,158,11,0.15)' },
  reopened: { ar: 'إعادة فتح', en: 'Reopened', color: '#0369a1', bg: 'rgba(14,165,233,0.15)' },
  promotion_executed: { ar: 'تنفيذ ترفيع', en: 'Promotion Executed', color: '#7c3aed', bg: 'rgba(124,58,237,0.12)' },
  promotion_rolled_back: { ar: 'تراجع عن ترفيع', en: 'Promotion Rolled Back', color: '#dc2626', bg: 'rgba(220,38,38,0.12)' },
};

export default function AcademicYearAuditLogsModal({
  academicYears = [],
  initialYearId,
  lang = 'ar',
  darkMode = false,
  onClose,
  setToastMessage,
}) {
  const [selectedId, setSelectedId] = useState(
    String(initialYearId || academicYears[0]?.id || '')
  );
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);

  const loadLogs = async (yearId) => {
    if (!yearId) return;
    setLoading(true);
    try {
      const res = await api.get(`/api/academic-years/${yearId}/audit-logs`);
      setLogs(Array.isArray(res?.audit_logs) ? res.audit_logs : []);
    } catch (err) {
      setLogs([]);
      setToastMessage?.(
        err?.message || (lang === 'ar' ? 'تعذر تحميل سجل تدقيق العام الدراسي.' : 'Failed to load audit logs.'),
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    if (!selectedId) return () => { active = false; };
    (async () => {
      try {
        const res = await api.get(`/api/academic-years/${selectedId}/audit-logs`);
        if (active) setLogs(Array.isArray(res?.audit_logs) ? res.audit_logs : []);
      } catch (err) {
        if (active) {
          setLogs([]);
          setToastMessage?.(
            err?.message || (lang === 'ar' ? 'تعذر تحميل سجل تدقيق العام الدراسي.' : 'Failed to load audit logs.'),
            'error'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [selectedId, lang, setToastMessage]);

  const bgColor = darkMode ? '#1e293b' : '#ffffff';
  const textColor = darkMode ? '#f1f5f9' : '#0f172a';
  const borderColor = darkMode ? 'rgba(148,163,184,0.28)' : 'rgba(148,163,184,0.35)';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.58)',
        zIndex: 2100,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '820px',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: bgColor,
          color: textColor,
          borderRadius: '14px',
          padding: '20px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.3)',
          direction: lang === 'ar' ? 'rtl' : 'ltr',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '14px',
            paddingBottom: '10px',
            borderBottom: `1px solid ${borderColor}`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <History size={18} style={{ color: '#2563eb' }} />
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
              {lang === 'ar' ? 'سجل تدقيق العام الدراسي (غير قابل للتعديل)' : 'Academic Year Immutable Audit Log'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Toolbar */}
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap' }}>
          <label style={{ fontSize: '12.5px', fontWeight: 700 }}>
            {lang === 'ar' ? 'العام الدراسي:' : 'Academic Year:'}
          </label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            style={{
              padding: '7px 10px',
              borderRadius: '8px',
              border: `1px solid ${borderColor}`,
              backgroundColor: darkMode ? '#0f172a' : '#ffffff',
              color: textColor,
              fontSize: '13px',
              minWidth: '180px',
            }}
          >
            {academicYears.map((y) => (
              <option key={y.id} value={y.id}>
                {y.name} {y.is_current ? (lang === 'ar' ? '(الحالي)' : '(Current)') : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="lang-btn"
            onClick={() => loadLogs(selectedId)}
            disabled={loading}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={14} />
            <span>{lang === 'ar' ? 'تحديث' : 'Refresh'}</span>
          </button>
          <span
            style={{
              marginInlineStart: 'auto',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11.5px',
              color: '#059669',
              fontWeight: 700,
            }}
          >
            <ShieldCheck size={14} />
            <span>{lang === 'ar' ? `عدد السجلات: ${logs.length}` : `Entries: ${logs.length}`}</span>
          </span>
        </div>

        {/* Table */}
        <div style={{ overflowY: 'auto', flex: 1, border: `1px solid ${borderColor}`, borderRadius: '10px' }}>
          {loading ? (
            <div style={{ padding: '32px', textAlign: 'center', fontSize: '13px', opacity: 0.75 }}>
              {lang === 'ar' ? 'جارٍ تحميل سجل التدقيق...' : 'Loading audit logs...'}
            </div>
          ) : logs.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', fontSize: '13px', opacity: 0.75 }}>
              {lang === 'ar' ? 'لا توجد سجلات تدقيق مسجلة لهذا العام الدراسي حتى الآن.' : 'No audit entries recorded for this academic year yet.'}
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ backgroundColor: darkMode ? 'rgba(15,23,42,0.7)' : '#f8fafc', borderBottom: `1px solid ${borderColor}` }}>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'الإجراء' : 'Action'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'المنفّذ' : 'Actor'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'السبب / التفاصيل' : 'Reason / Details'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'العنوان IP' : 'IP'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'التوقيت' : 'Timestamp'}</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((entry) => {
                  const badge = ACTION_LABELS[entry.action] || {
                    ar: entry.action,
                    en: entry.action,
                    color: '#334155',
                    bg: 'rgba(148,163,184,0.16)',
                  };
                  return (
                    <tr key={entry.id} style={{ borderBottom: `1px solid ${borderColor}` }}>
                      <td style={{ padding: '9px 10px', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            color: badge.color,
                            backgroundColor: badge.bg,
                          }}
                        >
                          {lang === 'ar' ? badge.ar : badge.en}
                        </span>
                      </td>
                      <td style={{ padding: '9px 10px', whiteSpace: 'nowrap', fontWeight: 600 }}>
                        {entry.actor?.name_ar || entry.actor?.name || `#${entry.actor_id ?? '-'}`}
                      </td>
                      <td style={{ padding: '9px 10px', lineHeight: 1.5 }}>
                        {entry.reason ? (
                          <div>{entry.reason}</div>
                        ) : (
                          <span style={{ opacity: 0.6 }}>{lang === 'ar' ? '—' : '—'}</span>
                        )}
                        {entry.meta && Object.keys(entry.meta).length > 0 && (
                          <div style={{ fontSize: '11px', opacity: 0.7, marginTop: '3px', fontFamily: 'monospace' }}>
                            {JSON.stringify(entry.meta)}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '9px 10px', fontFamily: 'monospace', fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                        {entry.ip_address || '-'}
                      </td>
                      <td style={{ padding: '9px 10px', fontFamily: 'monospace', fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                        {entry.created_at ? new Date(entry.created_at).toLocaleString(lang === 'ar' ? 'ar-SA' : 'en-GB') : '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
