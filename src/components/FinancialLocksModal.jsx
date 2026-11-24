import { useEffect, useState } from 'react';
import { X, Wallet, Lock, Unlock, Plus, Trash2, AlertCircle } from 'lucide-react';
import { api } from '../services/api';

export default function FinancialLocksModal({
  selectedYear,
  lang = 'ar',
  darkMode = false,
  onClose,
  setToastMessage,
}) {
  const [locks, setLocks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [lockedUntilDate, setLockedUntilDate] = useState('');
  const [reason, setReason] = useState('');

  const isArchived = selectedYear?.status === 'archived';

  const loadLocks = async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/financial-locks');
      setLocks(Array.isArray(res?.financial_locks) ? res.financial_locks : []);
    } catch (err) {
      setToastMessage?.(
        err?.message || (lang === 'ar' ? 'تعذر تحميل الأقفال المالية.' : 'Failed to load financial locks.'),
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.get('/api/financial-locks');
        if (active) setLocks(Array.isArray(res?.financial_locks) ? res.financial_locks : []);
      } catch (err) {
        if (active) {
          setToastMessage?.(
            err?.message || (lang === 'ar' ? 'تعذر تحميل الأقفال المالية.' : 'Failed to load financial locks.'),
            'error'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [selectedYear?.id, lang, setToastMessage]);

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!lockedUntilDate) return;
    setSaving(true);
    try {
      const res = await api.post('/api/financial-locks', {
        locked_until_date: lockedUntilDate,
        reason: reason.trim() || null,
      });
      setToastMessage?.(
        res?.message || (lang === 'ar' ? 'تم تفعيل القفل المالي بالتاريخ بنجاح.' : 'Financial date lock activated.')
      );
      setLockedUntilDate('');
      setReason('');
      await loadLocks();
    } catch (err) {
      setToastMessage?.(
        err?.message || (lang === 'ar' ? 'تعذر إنشاء القفل المالي.' : 'Failed to create financial lock.'),
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (lockId) => {
    try {
      const res = await api.delete(`/api/financial-locks/${lockId}`);
      setToastMessage?.(
        res?.message || (lang === 'ar' ? 'تم إلغاء القفل المالي بنجاح.' : 'Financial lock removed.')
      );
      await loadLocks();
    } catch (err) {
      setToastMessage?.(
        err?.message || (lang === 'ar' ? 'تعذر إلغاء القفل المالي.' : 'Failed to remove financial lock.'),
        'error'
      );
    }
  };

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
          maxWidth: '720px',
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
            <Wallet size={18} style={{ color: '#0f766e' }} />
            <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
              {lang === 'ar'
                ? `إدارة الأقفال المالية بالتاريخ — العام (${selectedYear?.name || '-'})`
                : `Financial Date Locks — (${selectedYear?.name || '-'})`}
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

        {isArchived && (
          <div
            style={{
              marginBottom: '12px',
              padding: '10px 12px',
              borderRadius: '10px',
              backgroundColor: 'rgba(245,158,11,0.14)',
              border: '1px solid rgba(245,158,11,0.35)',
              color: darkMode ? '#fde68a' : '#92400e',
              fontSize: '12.5px',
              display: 'flex',
              gap: '8px',
              alignItems: 'center',
            }}
          >
            <AlertCircle size={16} />
            <span>
              {lang === 'ar'
                ? 'هذا العام الدراسي مؤرشف للقراءة فقط؛ لا يمكن تعديل الأقفال المالية عليه.'
                : 'This academic year is archived (read-only); financial locks cannot be modified.'}
            </span>
          </div>
        )}

        {/* Create Lock Form */}
        {!isArchived && (
          <form
            onSubmit={handleCreate}
            style={{
              padding: '12px',
              borderRadius: '10px',
              border: `1px solid ${borderColor}`,
              backgroundColor: darkMode ? 'rgba(15,23,42,0.45)' : '#f8fafc',
              marginBottom: '14px',
              display: 'flex',
              gap: '10px',
              flexWrap: 'wrap',
              alignItems: 'end',
            }}
          >
            <div style={{ minWidth: '170px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                {lang === 'ar' ? 'قفل العمليات المالية حتى تاريخ *' : 'Lock Financial Operations Until *'}
              </label>
              <input
                type="date"
                required
                value={lockedUntilDate}
                onChange={(e) => setLockedUntilDate(e.target.value)}
                style={{
                  width: '100%',
                  padding: '7px 8px',
                  borderRadius: '8px',
                  border: `1px solid ${borderColor}`,
                  backgroundColor: bgColor,
                  color: textColor,
                  fontSize: '12.5px',
                }}
              />
            </div>

            <div style={{ flex: 1, minWidth: '200px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, marginBottom: '4px' }}>
                {lang === 'ar' ? 'السبب (اختياري)' : 'Reason (Optional)'}
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={lang === 'ar' ? 'مثال: إقفال الحسابات الشهرية ومطابقة الصندوق' : 'e.g. Monthly closing reconciliation'}
                style={{
                  width: '100%',
                  padding: '7px 10px',
                  borderRadius: '8px',
                  border: `1px solid ${borderColor}`,
                  backgroundColor: bgColor,
                  color: textColor,
                  fontSize: '12.5px',
                }}
              />
            </div>

            <button
              type="submit"
              disabled={saving || !lockedUntilDate}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 14px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: '#0f766e',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '12.5px',
                cursor: saving || !lockedUntilDate ? 'not-allowed' : 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              <Plus size={14} />
              <span>{saving ? (lang === 'ar' ? 'جارٍ الحفظ...' : 'Saving...') : (lang === 'ar' ? 'تفعيل قفل مالي' : 'Add Lock')}</span>
            </button>
          </form>
        )}

        {/* Active Financial Locks Table */}
        <div style={{ overflowY: 'auto', flex: 1, border: `1px solid ${borderColor}`, borderRadius: '10px' }}>
          {loading ? (
            <div style={{ padding: '28px', textAlign: 'center', fontSize: '13px', opacity: 0.75 }}>
              {lang === 'ar' ? 'جارٍ التحميل...' : 'Loading...'}
            </div>
          ) : locks.length === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', fontSize: '13px', opacity: 0.75 }}>
              {lang === 'ar' ? 'لا توجد أقفال مالية بالتاريخ مفعّلة لهذا العام.' : 'No financial date locks configured.'}
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ backgroundColor: darkMode ? 'rgba(15,23,42,0.7)' : '#f8fafc', borderBottom: `1px solid ${borderColor}` }}>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'مقفل حتى تاريخ' : 'Locked Until'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'السبب' : 'Reason'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'بواسطة' : 'Locked By'}</th>
                  <th style={{ padding: '9px 10px', textAlign: 'start' }}>{lang === 'ar' ? 'الحالة' : 'Status'}</th>
                  {!isArchived && <th style={{ padding: '9px 10px', textAlign: 'center' }}>{lang === 'ar' ? 'إجراء' : 'Action'}</th>}
                </tr>
              </thead>
              <tbody>
                {locks.map((lk) => (
                  <tr key={lk.id} style={{ borderBottom: `1px solid ${borderColor}` }}>
                    <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontWeight: 700 }}>
                      {String(lk.locked_until_date || '').slice(0, 10)}
                    </td>
                    <td style={{ padding: '8px 10px' }}>{lk.reason || '—'}</td>
                    <td style={{ padding: '8px 10px' }}>
                      {lk.locker?.name_ar || lk.locker?.name || `#${lk.locked_by ?? '-'}`}
                    </td>
                    <td style={{ padding: '8px 10px' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 700,
                          backgroundColor: lk.is_active ? 'rgba(220,38,38,0.12)' : 'rgba(16,185,129,0.12)',
                          color: lk.is_active ? '#dc2626' : '#059669',
                        }}
                      >
                        {lk.is_active ? <Lock size={11} /> : <Unlock size={11} />}
                        {lk.is_active ? (lang === 'ar' ? 'فعّال' : 'Active') : (lang === 'ar' ? 'ملغى' : 'Inactive')}
                      </span>
                    </td>
                    {!isArchived && (
                      <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => handleDelete(lk.id)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            border: '1px solid rgba(220,38,38,0.35)',
                            backgroundColor: 'rgba(220,38,38,0.08)',
                            color: '#dc2626',
                            fontSize: '11.5px',
                            fontWeight: 700,
                            cursor: 'pointer',
                          }}
                        >
                          <Trash2 size={12} />
                          <span>{lang === 'ar' ? 'إلغاء القفل' : 'Remove'}</span>
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
