import { useEffect, useMemo, useState, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ChevronRight,
  ChevronLeft,
  Printer,
  Send,
  LayoutList,
  Columns,
  AlertTriangle,
  CheckCircle2,
  UserX,
  UserCheck,
  Search,
  ArrowUpDown,
  FileText,
} from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { SLOGAN_BASE64 } from '../../assets/sloganBase64';
import { openHtmlPrintPreview } from '../../utils/printPreview';
import {
  roundGrade,
  roundOneDecimal,
  formatOneDecimal,
  getGradeDistribution,
  getGradeEstimate,
  getGradeEstimateColor,
  compareArabicNames,
  assignDenseRanks,
  calculateMonthTotal,
  calculateMonthCoursework,
  toWesternDigits,
} from '../../utils/gradesHelper';

const MONTHS_AR = [
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
];

const escapeHtml = (val) =>
  String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Parse page-range string like "1-5, 8, 12-14" into sorted unique 0-based indices */
function parsePageSelection(input, totalCount) {
  if (!input || !input.trim()) return [];
  const clean = toWesternDigits(input).replace(/،/g, ',');
  const set = new Set();
  clean.split(',').forEach((part) => {
    const token = part.trim();
    if (!token) return;
    if (token.includes('-')) {
      const [aStr, bStr] = token.split('-').map((x) => x.trim());
      const a = parseInt(aStr, 10);
      const b = parseInt(bStr, 10);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        const start = Math.max(1, Math.min(a, b));
        const end = Math.min(totalCount, Math.max(a, b));
        for (let i = start; i <= end; i++) set.add(i - 1);
      }
    } else {
      const n = parseInt(token, 10);
      if (Number.isFinite(n) && n >= 1 && n <= totalCount) set.add(n - 1);
    }
  });
  return Array.from(set).sort((a, b) => a - b);
}

function buildNoticeCardHtml(record, ctx) {
  const {
    schoolNameAr,
    schoolNameEn,
    ministryNameAr,
    yearLabel,
    classLabel,
    noticeTitle,
    isMonthly,
    monthlyDetailMode,
    dist,
    totalStudents,
  } = ctx;

  const printDate = new Date().toISOString().slice(0, 10).replace(/-/g, '/');
  const summaryTitle = isMonthly
    ? `المجموع العام لـ (${escapeHtml(noticeTitle)})`
    : (ctx.term === 'term2' ? 'المجموع العام لنهاية العام' : 'المجموع العام لمنتصف العام');

  const theadHtml = isMonthly
    ? monthlyDetailMode === 'detailed'
      ? `<tr>
          <th style="text-align:right;width:24%">المادة</th>
          <th>الواجب (15)</th>
          <th>المواظبة (15)</th>
          <th>السلوك (10)</th>
          <th>الشفهي (10)</th>
          <th>التحريري (50)</th>
          <th>المجموع (100)</th>
          <th>المحصلة (20)</th>
          <th>التقدير</th>
        </tr>`
      : `<tr>
          <th style="text-align:right;width:40%">المادة</th>
          <th>المحصلة (20)</th>
          <th>المجموع (100)</th>
          <th>التقدير</th>
        </tr>`
    : `<tr>
        <th style="text-align:right;width:38%">المادة</th>
        <th>المحصلة (20)</th>
        <th>النهائي (${dist.finalExamMax})</th>
        <th>المجموع (${dist.termMax})</th>
        <th>التقدير</th>
      </tr>`;

  const basicRowsList = record.rows.filter((r) => !r.isDescriptive && !r.isSpecialRow);
  const specialRowsList = record.rows.filter((r) => r.isDescriptive || r.isSpecialRow);
  const mergedColSpan = isMonthly ? (monthlyDetailMode === 'detailed' ? 8 : 3) : 4;

  const basicRowsHtml = basicRowsList
    .map((r, i) => {
      const bg = i % 2 === 1 ? '#f8fafc' : '#ffffff';
      const estColor = getGradeEstimateColor(r.pct);
      if (isMonthly) {
        if (monthlyDetailMode === 'detailed') {
          return `<tr style="background:${bg}">
            <td style="text-align:right;font-weight:700;color:#0f172a">${escapeHtml(r.subject)}</td>
            <td>${r.recorded ? r.homework : '-'}</td>
            <td>${r.recorded ? r.attendance : '-'}</td>
            <td>${r.recorded ? r.behavior : '-'}</td>
            <td>${r.recorded ? r.oral : '-'}</td>
            <td>${r.recorded ? r.written : '-'}</td>
            <td style="font-weight:800;color:#062A5A">${r.recorded ? r.total : '-'}</td>
            <td style="font-weight:700;color:#1e40af">${r.recorded ? r.coursework : '-'}</td>
            <td style="font-weight:700;color:${estColor}">${r.recorded ? escapeHtml(r.estimate) : 'غير مرصود'}</td>
          </tr>`;
        }
        return `<tr style="background:${bg}">
          <td style="text-align:right;font-weight:700;color:#0f172a">${escapeHtml(r.subject)}</td>
          <td style="font-weight:700;color:#1e40af">${r.recorded ? r.coursework : '-'}</td>
          <td style="font-weight:800;color:#062A5A">${r.recorded ? r.total : '-'}</td>
          <td style="font-weight:700;color:${estColor}">${r.recorded ? escapeHtml(r.estimate) : 'غير مرصود'}</td>
        </tr>`;
      }
      return `<tr style="background:${bg}">
        <td style="text-align:right;font-weight:700;color:#0f172a">${escapeHtml(r.subject)}</td>
        <td>${r.recorded ? r.coursework : '-'}</td>
        <td>${r.recorded ? r.finalExam : '-'}</td>
        <td style="font-weight:800;color:#062A5A">${r.recorded ? r.total : '-'}</td>
        <td style="font-weight:700;color:${estColor}">${r.recorded ? escapeHtml(r.estimate) : 'غير مرصود'}</td>
      </tr>`;
    })
    .join('');

  const specialRowsHtml = specialRowsList
    .map((r) => {
      const descText = r.descriptiveGrade || (r.isDescriptive ? 'لم يُرصد' : (r.estimate && r.recorded ? r.estimate : '—'));
      const descColor = r.descriptiveGrade ? '#065f46' : '#64748b';
      return `<tr style="background:#f8fafc">
        <td style="text-align:right;font-weight:700;color:#0f172a;background:#e2e8f0">${escapeHtml(r.subject)}</td>
        <td colspan="${mergedColSpan}" style="text-align:center;font-weight:800;color:${descColor};background:#f8fafc">${escapeHtml(descText)}</td>
      </tr>`;
    })
    .join('');

  const rowsHtml = basicRowsHtml + specialRowsHtml;

  return `
    <div class="notice-page">
      <div class="notice-frame">
        <!-- 1. Header Box matching official certificate design -->
        <div class="anwar-cert-header">
          <div class="anwar-logo-box">
            <img src="${SLOGAN_BASE64}" alt="شعار المدرسة" class="anwar-logo" />
          </div>
          <div class="anwar-header-center">
            <div class="anwar-school-title">${escapeHtml(schoolNameAr)}</div>
            <div class="anwar-title-pill">${escapeHtml(noticeTitle)}</div>
          </div>
          <div class="anwar-header-spacer"></div>
        </div>

        <!-- 2. Student Info Card (3-segment card matching certificate) -->
        <div class="anwar-student-info">
          <div class="anwar-info-cell name-cell">
            <span class="info-label">اسم الطالب:</span>
            <span class="info-val name-val">${escapeHtml(record.name)}</span>
          </div>
          <div class="anwar-info-divider"></div>
          <div class="anwar-info-cell grade-cell">
            <span class="info-label">الصف / المرحلة:</span>
            <span class="info-val">${escapeHtml(classLabel)}</span>
          </div>
          <div class="anwar-info-divider"></div>
          <div class="anwar-info-cell date-cell">
            <span class="info-label">تاريخ الطباعة:</span>
            <span class="info-val">${printDate}</span>
          </div>
        </div>

        <!-- 3. Grades Table with Solid Navy Header -->
        <table class="grades-table">
          <thead>${theadHtml}</thead>
          <tbody>${rowsHtml}</tbody>
        </table>

        <!-- 4. Total Summary Box matching certificate design -->
        <div class="anwar-summary-card">
          <div class="summary-total-col">
            <div class="summary-total-lbl">${escapeHtml(summaryTitle)}</div>
            <div class="summary-total-val">${record.total !== null ? `${record.total} / ${record.maxTotal}` : 'غير مكتملة الرصد'}</div>
          </div>
          <div class="summary-pct-box">
            <div class="summary-pct-lbl">النسبة المئوية</div>
            <div class="summary-pct-val">${record.percentage !== null ? `${record.percentageText}%` : '-'}</div>
          </div>
        </div>

        <!-- 5. 3 Signatures -->
        <div class="signatures-row">
          <div class="sig-box">
            <div class="sig-title">مربي الفصل</div>
            <div class="sig-line">............................</div>
          </div>
          <div class="sig-box">
            <div class="sig-title">المرشد الطلابي</div>
            <div class="sig-line">............................</div>
          </div>
          <div class="sig-box">
            <div class="sig-title">مدير المدرسة / الختم</div>
            <div class="sig-line">............................</div>
          </div>
        </div>

        <!-- 6. Watermark Footer -->
        <div class="anwar-footer-watermark">
          <hr class="anwar-watermark-divider" />
          <div class="anwar-watermark-text">تم إصدار هذا الإشعار رسمياً من مدارس أنوار العلى الدولية النموذجية</div>
        </div>

        <!-- 7. Parent Signed Receipt Slip -->
        ${ctx.includeReceiptSlip !== false ? `
          <div class="receipt-slip-container">
            <div class="cut-line">
              <span>✂️ يُقص ويُعاد للمدرسة بعد توقيع ولي الأمر (كعب إيصال استلام ولي الأمر)</span>
            </div>
            <div class="receipt-slip">
              <div class="receipt-header">
                <div class="receipt-school">${escapeHtml(schoolNameAr)}</div>
                <div class="receipt-title">إيصال استلام إشعار نتيجة (${escapeHtml(noticeTitle)})</div>
                <div class="receipt-date">التاريخ: ..... / ..... / 202...م</div>
              </div>
              <div class="receipt-body">
                أقر أنا ولي أمر الطالب/ـة: <strong>${escapeHtml(record.name)}</strong> (الصف: <strong>${escapeHtml(classLabel)}</strong> | رقم القيد: <strong>${escapeHtml(record.code)}</strong>)
                بأني قد استلمت واطلعت على إشعار نتيجة الطالب للفترة المحددة أعلاه، ومجموع درجاته (<strong>${record.total !== null ? `${record.total} / ${record.maxTotal}` : 'غير مكتمل الرصد'}</strong>) بنسبة (<strong>${record.percentage !== null ? `${record.percentageText}%` : '—'}</strong>) والتقدير العام (<strong>${escapeHtml(record.estimate)}</strong>).
              </div>
              <div class="receipt-meta-grid">
                <div><span>اسم ولي الأمر:</span> ............................................</div>
                <div><span>صلة القرابة:</span> .........................</div>
                <div><span>رقم الهاتف:</span> .........................</div>
                <div><span>توقيع ولي الأمر:</span> .........................</div>
              </div>
              <div class="receipt-notes">
                <span>ملاحظات ولي الأمر (إن وجدت):</span> ....................................................................................................................
              </div>
            </div>
          </div>
        ` : ''}
      </div>
    </div>
  `;
}

const buildBilingual2UpCardHtml = (record, ctx) => {
  const { schoolNameAr, classLabel, selectedMonthName } = ctx;
  const basicRows = record.rows.filter((r) => !r.isDescriptive && !r.isSpecialRow);
  const specialRows = record.rows.filter((r) => r.isDescriptive || r.isSpecialRow);

  const basicHtml = basicRows.map((r) => `
    <tr>
      <td class="subj-cell">
        <div class="subj-ar">${escapeHtml(r.subject)}</div>
        ${r.subjectEn ? `<div class="subj-en">${escapeHtml(r.subjectEn)}</div>` : ''}
      </td>
      <td>${r.recorded ? r.homework : '•'}</td>
      <td>${r.recorded ? r.attendance : '•'}</td>
      <td>${r.recorded ? r.behavior : '•'}</td>
      <td>${r.recorded ? r.oral : '•'}</td>
      <td>${r.recorded ? r.written : '•'}</td>
      <td class="tot-cell">${r.recorded ? r.total : '•'}</td>
    </tr>
  `).join('');

  const specialHtml = specialRows.map((r) => `
    <tr class="special-row">
      <td class="subj-cell">
        <div class="subj-ar">${escapeHtml(r.subject)}</div>
        ${r.subjectEn ? `<div class="subj-en">${escapeHtml(r.subjectEn)}</div>` : ''}
      </td>
      <td colspan="6" class="merged-desc">${escapeHtml(r.descriptiveGrade || (r.isDescriptive ? 'لم يُرصد' : (r.estimate && r.recorded ? r.estimate : '—')))}</td>
    </tr>
  `).join('');

  return `
    <div class="b2up-card">
      <div class="b2up-header">
        <img src="${SLOGAN_BASE64}" alt="شعار" class="b2up-logo" />
        <div class="b2up-school-pill">${escapeHtml(schoolNameAr)}</div>
      </div>
      <div class="b2up-meta-row">
        <div class="b2up-student">
          <div class="b2up-class">${escapeHtml(classLabel)}</div>
          <div class="b2up-name">${escapeHtml(record.name)}</div>
        </div>
        <div class="b2up-title-badge">
          <span class="b2up-title-text">نتيجة اختبارات ودرجات أعمال شهر:</span>
          <span class="b2up-month-badge">${escapeHtml(selectedMonthName || '')}</span>
        </div>
      </div>
      <table class="b2up-table">
        <thead>
          <tr>
            <th><div>المادة</div><div class="en-sub">Subject</div></th>
            <th><div>الواجب</div><div class="en-sub">H.W<br/>15</div></th>
            <th><div>المواظبة</div><div class="en-sub">Attu<br/>15</div></th>
            <th><div>السلوك</div><div class="en-sub">Conduct<br/>10</div></th>
            <th><div>الشفهي</div><div class="en-sub">Oral<br/>10</div></th>
            <th><div>التحريري</div><div class="en-sub">Written<br/>50</div></th>
            <th><div>المجموع</div><div class="en-sub">Total<br/>100</div></th>
          </tr>
        </thead>
        <tbody>
          ${basicHtml}
          ${specialHtml}
          <tr class="b2up-footer-row">
            <td colspan="5" class="admin-lbl">ادارة المدرسة</td>
            <td colspan="2" class="grand-tot">${record.total !== null ? `${record.total} / ${record.maxTotal}` : `${record.rawTotal ?? 0} / ${record.maxTotal}`}</td>
          </tr>
        </tbody>
      </table>
    </div>
  `;
};

function buildBatchPrintDocument(records, ctx) {
  if (ctx.isMonthly && ctx.monthlyDetailMode === 'bilingual_2up') {
    const singlePages = records.map(
      (rec) => `<div class="b2up-page">${buildBilingual2UpCardHtml(rec, ctx)}</div>`
    );
    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>كشف أعمال الشهر - ${escapeHtml(ctx.classLabel)}</title>
  <style>
    @page { size: A4 portrait; margin: 8mm; }
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; font-family: 'Cairo', 'Tajawal', Arial, sans-serif; direction: rtl; background: #fff; color: #0f172a; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    .b2up-page { max-width: 190mm; margin: 0 auto; page-break-after: always; break-after: page; }
    .b2up-page:last-child { page-break-after: auto; break-after: auto; }
    .b2up-card { border: 1.5px solid #334155; padding: 10px 12px; background: #fff; width: 100%; }
    .b2up-header { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 8px; }
    .b2up-logo { width: 40px; height: 40px; object-fit: contain; }
    .b2up-school-pill { background: linear-gradient(180deg, #93c5fd, #60a5fa); border: 1px solid #3b82f6; border-radius: 999px; padding: 4px 20px; font-weight: 800; font-size: 14px; color: #0f172a; }
    .b2up-meta-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; font-size: 12px; }
    .b2up-student { text-align: right; }
    .b2up-class { font-weight: 700; font-size: 11.5px; color: #334155; }
    .b2up-name { font-weight: 800; font-size: 13px; }
    .b2up-title-badge { display: inline-flex; align-items: center; background: linear-gradient(135deg, #fdf2f8, #fce7f3); border: 1.5px solid #f472b6; border-radius: 999px; padding: 2px 5px 2px 10px; gap: 6px; box-shadow: 0 1px 2px rgba(0,0,0,0.05); }
    .b2up-title-text { font-weight: 700; font-size: 11px; color: #475569; white-space: nowrap; }
    .b2up-month-badge { font-weight: 900; color: #be185d; font-size: 12px; background: #ffffff; padding: 2px 10px; border-radius: 999px; border: 1px solid #fbcfe8; white-space: nowrap; }
    .b2up-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
    .b2up-table th, .b2up-table td { border: 1px solid #334155; text-align: center; padding: 4px 6px; }
    .b2up-table thead th { background: #94a3b8; color: #0f172a; font-weight: 800; line-height: 1.25; }
    .en-sub { font-size: 9.5px; font-weight: 700; }
    .subj-cell { background: #cbd5e1; font-weight: 700; text-align: center; min-width: 110px; }
    .subj-ar { font-size: 11.5px; color: #0f172a; }
    .subj-en { font-size: 9px; color: #7f1d1d; }
    .tot-cell { font-weight: 800; }
    .merged-desc { font-weight: 800; letter-spacing: 1px; color: #0f172a; background: #f8fafc; }
    .b2up-footer-row td { background: #cbd5e1; font-weight: 800; padding: 5px; }
    .grand-tot { color: #b91c1c; font-size: 12.5px; }
  </style>
</head>
<body>${singlePages.join('\n')}</body>
</html>`;
  }
  const pagesHtml = records.map((rec) => buildNoticeCardHtml(rec, ctx)).join('\n');
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(ctx.noticeTitle)} - ${escapeHtml(ctx.classLabel)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Cairo', 'Tajawal', 'Segoe UI', Tahoma, sans-serif;
      direction: rtl;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .notice-page {
      page-break-after: always;
      break-after: page;
      padding: 6px;
    }
    .notice-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .notice-frame {
      border: 1.5px solid #062A5A;
      border-radius: 12px;
      padding: 16px 18px;
      background: #ffffff;
    }
    .anwar-cert-header {
      background: #f8fafc;
      border: 1.5px solid #062A5A;
      border-radius: 12px;
      padding: 10px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;
    }
    .anwar-logo-box {
      width: 52px;
      height: 52px;
      border-radius: 10px;
      border: 0.8px solid #cbd5e1;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
      background: #ffffff;
    }
    .anwar-logo {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }
    .anwar-header-center {
      text-align: center;
      flex: 1;
      padding: 0 10px;
    }
    .anwar-school-title {
      color: #062A5A;
      font-size: 16.5px;
      font-weight: 800;
      margin-bottom: 4px;
    }
    .anwar-title-pill {
      background: #062A5A;
      color: #ffffff;
      font-size: 11px;
      font-weight: 800;
      padding: 4px 18px;
      border-radius: 20px;
      display: inline-block;
    }
    .anwar-header-spacer {
      width: 52px;
      height: 52px;
    }
    .anwar-student-info {
      background: #f1f5f9;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 10px 14px;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .anwar-info-cell {
      display: flex;
      flex-direction: column;
      text-align: right;
    }
    .name-cell { flex: 4; }
    .grade-cell { flex: 3; }
    .date-cell { flex: 2.2; }
    .info-label {
      font-size: 9.5px;
      color: #475569;
      margin-bottom: 2px;
      font-weight: 600;
    }
    .info-val {
      font-size: 12px;
      font-weight: 800;
      color: #0f172a;
    }
    .name-val {
      font-size: 13.5px;
      font-weight: 900;
    }
    .anwar-info-divider {
      width: 1px;
      height: 32px;
      background: #cbd5e1;
    }
    .grades-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 12px;
      border: 1px solid #cbd5e1;
    }
    .grades-table th {
      background: #062A5A !important;
      color: #ffffff !important;
      border: 1px solid #062A5A;
      padding: 8px 6px;
      font-weight: 800;
      text-align: center;
      font-size: 11.5px;
    }
    .grades-table td {
      border: 1px solid #cbd5e1;
      padding: 6px 6px;
      text-align: center;
      font-weight: 600;
    }
    .anwar-summary-card {
      background: #062A5A;
      color: #ffffff;
      border-radius: 12px;
      padding: 11px 18px;
      margin-bottom: 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .summary-total-col {
      text-align: right;
    }
    .summary-total-lbl {
      font-size: 11px;
      color: #cbd5e1;
      margin-bottom: 3px;
    }
    .summary-total-val {
      font-size: 18px;
      font-weight: 900;
      color: #ffffff;
      direction: ltr;
      display: inline-block;
    }
    .summary-pct-box {
      background: #0B4386;
      border: 1px solid rgba(255, 255, 255, 0.7);
      border-radius: 10px;
      padding: 6px 16px;
      text-align: center;
      min-width: 90px;
    }
    .summary-pct-lbl {
      font-size: 10px;
      color: #ffffff;
      margin-bottom: 2px;
    }
    .summary-pct-val {
      font-size: 16px;
      font-weight: 900;
      color: #ffffff;
      direction: ltr;
    }
    .anwar-footer-watermark {
      margin-top: 8px;
    }
    .anwar-watermark-divider {
      border: 0;
      border-top: 0.8px solid #cbd5e1;
      margin: 8px 0 4px;
    }
    .anwar-watermark-text {
      text-align: center;
      font-size: 9px;
      color: #64748b;
      font-weight: 600;
    }
    .signatures-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 12px;
      text-align: center;
      padding-top: 4px;
      margin-bottom: 8px;
    }
    .sig-title { font-size: 12px; font-weight: 800; color: #062A5A; margin-bottom: 14px; }
    .sig-line { font-size: 11.5px; color: #64748b; }
    .receipt-slip-container {
      margin-top: 10px;
      padding-top: 8px;
      border-top: 2px dashed #062A5A;
      position: relative;
    }
    .cut-line {
      text-align: center;
      margin-top: -16px;
      margin-bottom: 5px;
    }
    .cut-line span {
      background: #ffffff;
      padding: 0 10px;
      font-size: 10px;
      font-weight: 700;
      color: #64748b;
    }
    .receipt-slip {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 7px 10px;
      background: #f8fafc;
      font-size: 11px;
    }
    .receipt-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 4px;
      padding-bottom: 3px;
      border-bottom: 1px solid #e2e8f0;
      font-weight: 800;
    }
    .receipt-school { color: #062A5A; font-size: 11px; }
    .receipt-title { color: #0f172a; font-size: 10.5px; }
    .receipt-date { color: #64748b; font-size: 9.5px; }
    .receipt-body {
      line-height: 1.45;
      color: #334155;
      margin-bottom: 5px;
      font-size: 10.5px;
    }
    .receipt-meta-grid {
      display: grid;
      grid-template-columns: 1.4fr 1fr 1fr 1fr;
      gap: 5px;
      font-size: 10px;
      color: #1e293b;
      margin-bottom: 4px;
      font-weight: 700;
    }
    .receipt-notes {
      font-size: 9.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  ${pagesHtml}
</body>
</html>`;
}

export default function StudentResultsBatchModal({
  isOpen,
  onClose,
  classes = [],
  students = [],
  subjects = [],
  selectedClass: initialClass,
  selectedGradeTerm: initialTerm = 'term1',
  selectedMonth: initialMonth = 'm1',
  initialCalendarMonthName = 'نوفمبر',
  getStudentDetailedGrades,
  fetchClassGrades,
  setToastMessage,
}) {
  const { handleDetailedGradeChange } = useApp();
  const DESCRIPTIVE_OPTIONS = ['ممتاز', 'جيد جداً', 'جيد', 'مقبول', 'ضعيف'];
  const [selectedClass, setSelectedClass] = useState(initialClass || '');
  const [term, setTerm] = useState(initialTerm || 'term1');
  const [mode, setMode] = useState(initialMonth || 'm1'); // 'm1' | 'm2' | 'm3' | 'midyear'
  const [calendarMonthName, setCalendarMonthName] = useState(initialCalendarMonthName || 'نوفمبر');
  const [monthlyDetailMode, setMonthlyDetailMode] = useState('compact'); // 'compact' (4 cols default) | 'detailed' (9 cols)
  const [sortByRank, setSortByRank] = useState(true); // true = الأوائل أولاً (تنازلي بالمجموع), false = أبجدي (أ - ي)
  const [currentIdx, setCurrentIdx] = useState(0);
  const [pageRangeInput, setPageRangeInput] = useState('');
  const [showSendPanel, setShowSendPanel] = useState(false);
  const [studentSearchQuery, setStudentSearchQuery] = useState('');
  const [excludedIds, setExcludedIds] = useState(() => new Set());
  const [suspendIncomplete, setSuspendIncomplete] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [lastSendSummary, setLastSendSummary] = useState(null);
  const [includeReceiptSlip, setIncludeReceiptSlip] = useState(true); // كعب إيصال استلام ولي الأمر الموقّع

  useEffect(() => {
    if (!isOpen) return;
    if (initialClass) setSelectedClass(initialClass);
    if (initialTerm) setTerm(initialTerm);
    if (initialCalendarMonthName) setCalendarMonthName(initialCalendarMonthName);
  }, [isOpen, initialClass, initialTerm, initialCalendarMonthName]);

  const targetClassObj = useMemo(() => {
    if (!selectedClass) return classes[0] || null;
    return (
      classes.find(
        (c) =>
          c.name === selectedClass ||
          `${c.grade} - ${c.section}` === selectedClass ||
          `${c.grade_ar} - ${c.section_ar}` === selectedClass ||
          String(c.id) === String(selectedClass)
      ) || classes[0] || null
    );
  }, [classes, selectedClass]);

  const targetClassId = targetClassObj
    ? targetClassObj.numericId || String(targetClassObj.id).replace(/\D/g, '')
    : null;

  const classLabel = targetClassObj
    ? targetClassObj.name || `${targetClassObj.grade_ar || targetClassObj.grade} - ${targetClassObj.section_ar || targetClassObj.section}`
    : selectedClass;

  useEffect(() => {
    if (isOpen && targetClassId && fetchClassGrades) {
      fetchClassGrades(targetClassId);
    }
  }, [isOpen, targetClassId, fetchClassGrades]);

  const dist = useMemo(() => getGradeDistribution(classLabel), [classLabel]);
  const isMonthly = mode === 'm1' || mode === 'm2' || mode === 'm3';

  const classStudents = useMemo(() => {
    if (!targetClassObj && !selectedClass) return [];
    return students
      .filter((s) => {
        if (targetClassId && s.class_id && Number(s.class_id) === Number(targetClassId)) return true;
        return (
          `${s.grade} - ${s.section}` === classLabel ||
          `${s.grade_ar} - ${s.section_ar}` === classLabel
        );
      })
      .sort((a, b) => compareArabicNames(a.name || a.name_ar || '', b.name || b.name_ar || ''));
  }, [students, targetClassObj, targetClassId, selectedClass, classLabel]);

  const classSubjectNames = useMemo(() => {
    const teacherMap = targetClassObj?.subjectTeachers || targetClassObj?.subject_teachers || {};
    const allowed = new Set([...(targetClassObj?.subjects || []), ...Object.keys(teacherMap)]);
    if (allowed.size > 0) {
      return (subjects || [])
        .map((s) => s.name || s.name_ar)
        .filter((n) => n && allowed.has(n));
    }
    return (subjects || []).map((s) => s.name || s.name_ar).filter(Boolean);
  }, [targetClassObj, subjects]);

  const computedRecords = useMemo(() => {
    const subjectConfigs = targetClassObj?.subjectConfigs || {};
    const subjectEnMap = {};
    const subjectDefaultTypeMap = {};
    (subjects || []).forEach((s) => {
      const ar = s.name || s.name_ar;
      if (ar) {
        subjectEnMap[ar] = s.nameEn || s.name_en || '';
        subjectDefaultTypeMap[ar] = s.default_type || s.defaultType || 'basic';
      }
    });

    const getSubjectType = (subName) => {
      const cfg = subjectConfigs[subName];
      if (cfg?.subject_type) return cfg.subject_type;
      return subjectDefaultTypeMap[subName] || 'basic';
    };
    const isSubjectDescriptive = (subName) => getSubjectType(subName) === 'descriptive';

    const basicSubjectNames = classSubjectNames.filter((subName) => getSubjectType(subName) === 'basic');
    const visibleSubjectNames = classSubjectNames.filter((subName) => {
      const cfg = subjectConfigs[subName];
      const stType = getSubjectType(subName);
      if (stType === 'basic') return true;
      if (stType === 'internal') {
        return isMonthly ? cfg?.show_in_grade_sheet === true : cfg?.show_in_certificate === true;
      }
      return isMonthly ? cfg?.show_in_grade_sheet !== false : cfg?.show_in_certificate !== false;
    });
    const maxPerSubj = isMonthly ? 100 : dist.termMax;
    const maxTotal = Math.max(1, basicSubjectNames.length) * maxPerSubj;

    const raw = classStudents.map((st) => {
      const numericStudentId = Number(st.numericId || String(st.id).replace(/\D/g, '')) || Number(st.id);
      let total = 0;
      const missingSubjects = [];
      let hasIncompleteBasic = false;
      const rows = visibleSubjectNames.map((subName) => {
        const sData = getStudentDetailedGrades?.(st.id, subName, term) || {};
        const isDescriptive = isSubjectDescriptive(subName);
        const subjectEn = subjectEnMap[subName] || '';

        if (isDescriptive) {
          const descGrade = sData?.descriptiveGrade || '';
          const recorded = Boolean(descGrade);
          return {
            subject: subName,
            subjectEn,
            isDescriptive: true,
            isSpecialRow: true,
            recorded,
            descriptiveGrade: descGrade,
            coursework: '-',
            finalExam: '-',
            total: '-',
            pct: 0,
            estimate: descGrade || 'غير مرصود',
          };
        }

        const subType = getSubjectType(subName);
        const isInternal = subType === 'internal';

        if (isMonthly) {
          const mData = sData?.[mode] || {};
          const recordedFlag = sData?.[`${mode}_recorded`];
          const sumVal = calculateMonthTotal(mData);
          const recorded = recordedFlag !== undefined ? Boolean(recordedFlag) : sumVal > 0;
          if (!isInternal && !recorded) {
            missingSubjects.push(subName);
            hasIncompleteBasic = true;
          }
          const cw = calculateMonthCoursework(mData);
          const pct = roundOneDecimal(Math.min(100, (sumVal / 100) * 100));
          if (!isInternal) {
            total += sumVal;
          }
          return {
            subject: subName,
            subjectEn,
            isDescriptive: false,
            isSpecialRow: false,
            recorded,
            homework: roundGrade(mData.homework || 0),
            attendance: roundGrade(mData.attendance || 0),
            behavior: roundGrade(mData.behavior || 0),
            oral: roundGrade(mData.oral || 0),
            written: roundGrade(mData.written || 0),
            total: sumVal,
            coursework: cw,
            pct,
            estimate: getGradeEstimate(pct),
          };
        }

        // Mid-year / Term notice mode
        const tm1 = calculateMonthTotal(sData.m1);
        const tm2 = calculateMonthTotal(sData.m2);
        const tm3 = calculateMonthTotal(sData.m3);
        const hasAnyMonthly = Boolean(sData.m1_recorded || sData.m2_recorded || sData.m3_recorded || tm1 > 0 || tm2 > 0 || tm3 > 0);
        const hasFinal = sData.final_recorded !== undefined
          ? Boolean(sData.final_recorded)
          : (sData.finalExam !== null && sData.finalExam !== undefined && Number(sData.finalExam) > 0);
        const recorded = hasFinal;
        if (!isInternal && !recorded) {
          missingSubjects.push(subName);
          hasIncompleteBasic = true;
        }

        const cw =
          sData.coursework !== undefined && sData.coursework !== null && sData.coursework !== ''
            ? roundGrade(sData.coursework)
            : roundGrade((tm1 + tm2 + tm3) / 15);
        const fe = hasFinal && sData.finalExam !== null && sData.finalExam !== undefined ? roundGrade(sData.finalExam) : 0;
        const subTotal = roundGrade(cw + fe);
        const pct = maxPerSubj > 0 ? roundOneDecimal(Math.min(100, (subTotal / maxPerSubj) * 100)) : 0;
        if (!isInternal && (recorded || hasAnyMonthly)) {
          total += subTotal;
        }
        return {
          subject: subName,
          isDescriptive: false,
          recorded,
          hasFinal,
          coursework: cw,
          finalExam: hasFinal ? fe : '-',
          total: subTotal,
          pct,
          estimate: getGradeEstimate(pct),
        };
      });

      total = roundGrade(total);
      const pct = !hasIncompleteBasic && maxTotal > 0
        ? roundOneDecimal(Math.min(100, (total / maxTotal) * 100))
        : 0;

      return {
        student: st,
        numericStudentId,
        name: st.name || st.name_ar || 'غير معروف',
        code: st.student_code || st.qrCode || String(st.id),
        rows,
        total: hasIncompleteBasic ? null : total,
        maxTotal,
        percentage: hasIncompleteBasic ? null : pct,
        percentageText: hasIncompleteBasic ? 'غير مكتملة' : formatOneDecimal(pct),
        estimate: hasIncompleteBasic ? 'غير مكتملة الرصد' : getGradeEstimate(pct),
        passed: hasIncompleteBasic ? null : pct >= 50,
        missingSubjects,
        isComplete: !hasIncompleteBasic && missingSubjects.length === 0,
      };
    });

    // Assign Dense Ranks only to complete basic-subject results
    const completeRows = raw.filter((r) => r.isComplete);
    const withRanks = assignDenseRanks(completeRows, (r) => r.total, (r) => r.name);
    const rankMap = new Map(withRanks.map((r) => [r.student.id, r.rank]));
    return raw.map((r) => ({ ...r, rank: r.isComplete ? (rankMap.get(r.student.id) || 1) : null }));
  }, [classStudents, classSubjectNames, targetClassObj, isMonthly, dist.termMax, term, mode, getStudentDetailedGrades]);

  // Sort records either by Rank (Highest Total first) or Alphabetical (Arabic name)
  const sortedRecords = useMemo(() => {
    const list = [...computedRecords];
    if (sortByRank) {
      return list.sort((a, b) => {
        if (a.isComplete && !b.isComplete) return -1;
        if (!a.isComplete && b.isComplete) return 1;
        if (a.isComplete && b.isComplete) {
          if ((b.total ?? -1) !== (a.total ?? -1)) {
            return (b.total ?? -1) - (a.total ?? -1);
          }
          if (a.rank !== null && b.rank !== null && a.rank !== b.rank) {
            return a.rank - b.rank;
          }
        }
        return compareArabicNames(a.name || '', b.name || '');
      });
    }
    return list.sort((a, b) => compareArabicNames(a.name || '', b.name || ''));
  }, [computedRecords, sortByRank]);

  // Keep currentIdx in bounds when class or sort changes
  useEffect(() => {
    setCurrentIdx(0);
    setExcludedIds(new Set());
    setLastSendSummary(null);
  }, [selectedClass, mode, term, sortByRank]);

  const currentRecord = sortedRecords[currentIdx] || null;

  const goPrev = useCallback(() => {
    setCurrentIdx((i) => Math.max(0, i - 1));
  }, []);

  const goNext = useCallback(() => {
    setCurrentIdx((i) => Math.min(Math.max(0, sortedRecords.length - 1), i + 1));
  }, [sortedRecords.length]);

  // Keyboard navigation (RTL: ArrowLeft = Next, ArrowRight = Prev) — paused when GlobalPrintPreviewModal is open
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e) => {
      if (document.querySelector('[data-print-preview-open="true"]')) return;
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      if (e.key === 'Escape') onClose?.();
      else if (e.key === 'ArrowLeft') goNext();
      else if (e.key === 'ArrowRight') goPrev();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose, goNext, goPrev]);

  const noticeTitle = useMemo(() => {
    if (isMonthly) {
      const mLabel = mode === 'm1' ? 'المحصلة الأولى' : mode === 'm2' ? 'المحصلة الثانية' : 'المحصلة الثالثة';
      return `نتيجة ${mLabel} — شهر ${calendarMonthName}`;
    }
    return term === 'term2'
      ? 'إشعار نتيجة الفصل الدراسي الثاني'
      : 'إشعار نتيجة منتصف العام الدراسي (الترم الأول)';
  }, [isMonthly, mode, calendarMonthName, term]);

  const schoolMeta = useMemo(() => {
    let cached = null;
    try {
      const raw = localStorage.getItem('school_settings_cache');
      if (raw) cached = JSON.parse(raw);
    } catch { /* ignore */ }
    const y = new Date().getFullYear();
    return {
      schoolNameAr: cached?.school_name_ar || 'رياض ومدارس أنوار العلى الدولية النموذجية',
      schoolNameEn: cached?.school_name_en || 'Anwar Al-Ola International Model Schools',
      ministryNameAr: cached?.ministry_name_ar || 'وزارة التربية والتعليم والبحث العلمي',
      yearLabel: cached?.academic_year || `${y} - ${y + 1}`,
    };
  }, []);

  const printRecords = (list, labelSuffix) => {
    if (!list.length) {
      setToastMessage?.('لا توجد صفحات مطابقة للطباعة.');
      return;
    }
    const html = buildBatchPrintDocument(list, {
      ...schoolMeta,
      classLabel,
      noticeTitle,
      isMonthly,
      monthlyDetailMode,
      selectedMonthName: calendarMonthName,
      dist,
      totalStudents: sortedRecords.length,
      includeReceiptSlip,
    });
    openHtmlPrintPreview(html, {
      title: `${noticeTitle} — ${classLabel}${labelSuffix ? ` (${labelSuffix})` : ''}`,
      landscape: false,
    });
  };

  const handlePrintSelectedRange = () => {
    const indices = parsePageSelection(pageRangeInput, sortedRecords.length);
    if (!indices.length) {
      setToastMessage?.('أدخل أرقام الصفحات بشكل صحيح، مثل: 1-5 أو 2, 7, 12');
      return;
    }
    const subset = indices.map((i) => sortedRecords[i]).filter(Boolean);
    printRecords(subset, `صفحات: ${toWesternDigits(pageRangeInput)}`);
  };

  const toggleExclude = (numericId) => {
    setExcludedIds((prev) => {
      const next = new Set(prev);
      if (next.has(numericId)) next.delete(numericId);
      else next.add(numericId);
      return next;
    });
  };

  const readyRecords = useMemo(
    () => sortedRecords.filter((r) => (suspendIncomplete ? r.isComplete : true)),
    [sortedRecords, suspendIncomplete]
  );

  const incompleteRecords = useMemo(
    () => sortedRecords.filter((r) => !r.isComplete),
    [sortedRecords]
  );

  const willSendCount = useMemo(
    () => readyRecords.filter((r) => !excludedIds.has(r.numericStudentId)).length,
    [readyRecords, excludedIds]
  );

  const filteredReadyRecords = useMemo(() => {
    if (!studentSearchQuery.trim()) return readyRecords;
    const q = studentSearchQuery.trim().toLowerCase();
    return readyRecords.filter((r) => (r.name || '').toLowerCase().includes(q));
  }, [readyRecords, studentSearchQuery]);

  // Send result of a single student directly to their parent
  const [studentReceipts, setStudentReceipts] = useState({});

  const fetchStudentReceipts = useCallback(async () => {
    if (!isOpen || !targetClassId) return;
    try {
      const res = await api.get(`/api/notifications/student-receipts?class_id=${Number(targetClassId)}`);
      if (res?.success && res?.receipts) {
        setStudentReceipts(res.receipts);
      }
    } catch {
      // ignore non-critical receipt fetch error
    }
  }, [isOpen, targetClassId]);

  useEffect(() => {
    fetchStudentReceipts();
  }, [fetchStudentReceipts]);

  const handleSendSingleStudent = async (record) => {
    if (!record || !targetClassId) return;
    const confirmMsg = `هل تريد بالتأكيد إرسال ${noticeTitle} للطالب "${record.name}" فقط إلى ولي أمره؟`;
    if (!window.confirm(confirmMsg)) return;

    setIsSending(true);
    setLastSendSummary(null);
    try {
      const scope = isMonthly ? mode : term;
      const res = await api.post('/api/grades/send-results', {
        class_id: Number(targetClassId),
        scope,
        term,
        month_name: isMonthly ? calendarMonthName : undefined,
        report_format: isMonthly ? monthlyDetailMode : 'term',
        allow_resend: true,
        student_ids: [record.numericStudentId],
        suspend_incomplete: false,
        dry_run: false,
      });
      setLastSendSummary({
        ...res,
        _singleStudentId: record.numericStudentId,
        _singleStudentName: record.name,
      });
      fetchStudentReceipts();
      setToastMessage?.(res?.message || `تم إرسال النتيجة للطالب ${record.name} بنجاح.`);
    } catch (err) {
      setToastMessage?.(err?.message || 'تعذر إرسال النتيجة للطالب.');
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmSend = async () => {
    if (!targetClassId) return;
    setIsSending(true);
    setLastSendSummary(null);
    try {
      const scope = isMonthly ? mode : term;
      const activeToSend = readyRecords.filter((r) => !excludedIds.has(r.numericStudentId));
      const res = await api.post('/api/grades/send-results', {
        class_id: Number(targetClassId),
        scope,
        term,
        month_name: isMonthly ? calendarMonthName : undefined,
        report_format: isMonthly ? monthlyDetailMode : 'term',
        allow_resend: true,
        student_ids: activeToSend.map((r) => r.numericStudentId),
        excluded_student_ids: Array.from(excludedIds),
        suspend_incomplete: suspendIncomplete,
        dry_run: false,
      });
      setLastSendSummary(res);
      fetchStudentReceipts();
      setToastMessage?.(res?.message || 'تم تنفيذ الإرسال بنجاح.');
    } catch (err) {
      setToastMessage?.(err?.message || 'تعذر إرسال النتائج لأولياء الأمور.');
    } finally {
      setIsSending(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99990,
        background: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '1060px',
          maxHeight: '94vh',
          background: '#f8fafc',
          borderRadius: '14px',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.38)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid #cbd5e1',
        }}
      >
        {/* Top Header */}
        <div
          style={{
            background: '#062A5A',
            color: '#ffffff',
            padding: '12px 18px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <FileText size={20} />
            <div>
              <div style={{ fontSize: '15px', fontWeight: 800 }}>
                نتائج وإشعارات الطلاب الفردية (معاينة / طباعة / إرسال)
              </div>
              <div style={{ fontSize: '11.5px', color: '#cbd5e1' }}>
                {classLabel} · {dist.isMinisterial ? 'توزيع وزاري (20 محصلة + 80 نهائي = 100)' : 'توزيع منتظم (20 محصلة + 30 نهائي = 50)'}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            style={{
              background: 'rgba(255,255,255,0.14)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              width: '32px',
              height: '32px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Filter & Controls Toolbar */}
        <div
          style={{
            background: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            padding: '10px 16px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
            <select
              value={classLabel}
              onChange={(e) => setSelectedClass(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '12.5px' }}
            >
              {classes.map((c) => {
                const lbl = c.name || `${c.grade_ar || c.grade} - ${c.section_ar || c.section}`;
                return (
                  <option key={c.id} value={lbl}>
                    {lbl}
                  </option>
                );
              })}
            </select>

            <select
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '12.5px' }}
            >
              <option value="term1">الترم الأول</option>
              <option value="term2">الترم الثاني</option>
            </select>

            <select
              value={mode}
              onChange={(e) => setMode(e.target.value)}
              style={{ padding: '6px 10px', borderRadius: '7px', border: '1px solid #062A5A', fontWeight: 800, fontSize: '12.5px', color: '#062A5A' }}
            >
              <option value="m1">نتيجة شهر — المحصلة الأولى</option>
              <option value="m2">نتيجة شهر — المحصلة الثانية</option>
              <option value="m3">نتيجة شهر — المحصلة الثالثة</option>
              <option value="midyear">إشعار منتصف العام / نهاية الترم</option>
            </select>

            {isMonthly && (
              <>
                <select
                  value={calendarMonthName}
                  onChange={(e) => setCalendarMonthName(e.target.value)}
                  style={{ padding: '6px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontWeight: 700, fontSize: '12.5px' }}
                >
                  {MONTHS_AR.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>

                {/* Report Type Dropdown Selector with clear downward arrow head */}
                <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                  <select
                    value={monthlyDetailMode}
                    onChange={(e) => setMonthlyDetailMode(e.target.value)}
                    title="تغيير نوع وتصميم التقرير الشهري"
                    style={{
                      appearance: 'none',
                      WebkitAppearance: 'none',
                      MozAppearance: 'none',
                      padding: '6px 28px 6px 28px',
                      borderRadius: '7px',
                      border: '1.5px solid #1d4ed8',
                      background: '#2563eb',
                      color: '#ffffff',
                      fontWeight: 800,
                      fontSize: '12px',
                      cursor: 'pointer',
                    }}
                  >
                    <option value="bilingual_2up" style={{ background: '#ffffff', color: '#0f172a', fontWeight: 700 }}>
                      قالب الكشف الشهري المعتمد (صفحة لكل طالب)
                    </option>
                    <option value="detailed" style={{ background: '#ffffff', color: '#0f172a', fontWeight: 700 }}>
                      الكشف الشهري المفصّل (9 أعمدة)
                    </option>
                    <option value="compact" style={{ background: '#ffffff', color: '#0f172a', fontWeight: 700 }}>
                      الكشف الشهري المختصر (4 أعمدة)
                    </option>
                  </select>
                  <LayoutList
                    size={14}
                    style={{ position: 'absolute', right: '9px', color: '#ffffff', pointerEvents: 'none' }}
                  />
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: '9px',
                      color: '#ffffff',
                      fontSize: '12px',
                      fontWeight: 900,
                      pointerEvents: 'none',
                      lineHeight: 1,
                    }}
                  >
                    ▼
                  </span>
                </div>
              </>
            )}

            {/* Guardian Signed Receipt Slip Toggle */}
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 10px',
                borderRadius: '7px',
                border: includeReceiptSlip ? '1.5px solid #062A5A' : '1px solid #cbd5e1',
                background: includeReceiptSlip ? 'rgba(6, 42, 90, 0.08)' : '#ffffff',
                color: includeReceiptSlip ? '#062A5A' : '#64748b',
                fontWeight: 700,
                fontSize: '12px',
                cursor: 'pointer',
                userSelect: 'none',
              }}
              title="إرفاق كعب إيصال استلام موقع من ولي الأمر أسفل إشعار النتيجة"
            >
              <input
                type="checkbox"
                checked={includeReceiptSlip}
                onChange={(e) => setIncludeReceiptSlip(e.target.checked)}
                style={{ cursor: 'pointer' }}
              />
              <span>📝 كعب إيصال استلام ولي الأمر</span>
            </label>

            {/* Sort Order Toggle: الأوائل أولاً vs أبجدي */}
            <button
              type="button"
              onClick={() => {
                setSortByRank((v) => !v);
                setCurrentIdx(0);
              }}
              title="التبديل بين ترتيب الأوائل (المجموع تنازلياً) والترتيب الأبجدي"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '5px 11px',
                borderRadius: '7px',
                border: '1.5px solid #062A5A',
                background: sortByRank ? '#062A5A' : '#ffffff',
                color: sortByRank ? '#ffffff' : '#062A5A',
                fontWeight: 800,
                fontSize: '12px',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
            >
              <ArrowUpDown size={13} />
              <span>{sortByRank ? 'الترتيب: الأوائل أولاً' : 'الترتيب: أبجدي (أ - ي)'}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowSendPanel((v) => !v)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 12px',
              borderRadius: '8px',
              border: 'none',
              background: showSendPanel ? '#047857' : '#059669',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '12.5px',
              cursor: 'pointer',
            }}
          >
            <Send size={14} />
            <span>{showSendPanel ? 'العودة لمعاينة النتيجة' : 'إرسال لأولياء الأمور (استبعاد / تعليق)'}</span>
          </button>
        </div>

        {/* Main Body: Either Preview Mode OR Send Panel */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px' }}>
          {showSendPanel ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '12px 16px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', fontSize: '13px' }}>
                  <span><strong>إجمالي الفصل:</strong> {computedRecords.length}</span>
                  <span style={{ color: '#047857' }}><strong>سيُرسل إلى:</strong> {willSendCount}</span>
                  <span style={{ color: '#b91c1c' }}><strong>مستبعد يدوياً:</strong> {excludedIds.size}</span>
                  <span style={{ color: '#b45309' }}><strong>معلّق تلقائياً (ناقص):</strong> {suspendIncomplete ? incompleteRecords.length : 0}</span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '12.5px', fontWeight: 700, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={suspendIncomplete}
                      onChange={(e) => setSuspendIncomplete(e.target.checked)}
                    />
                    <span>تعليق الطلاب الناقصين تلقائياً</span>
                  </label>
                </div>
              </div>

              {lastSendSummary && (() => {
                const isDry = Boolean(lastSendSummary.dry_run);
                const saved = lastSendSummary.db_saved_count ?? lastSendSummary.details?.processed ?? 0;
                const fcmAccepted = lastSendSummary.fcm_accepted_count ?? lastSendSummary.details?.fcm_accepted ?? 0;
                const noToken = lastSendSummary.no_token_count ?? lastSendSummary.details?.no_token ?? 0;
                const alreadySent = lastSendSummary.already_sent_count ?? lastSendSummary.details?.already_sent ?? 0;
                const suspended = lastSendSummary.suspended_count ?? lastSendSummary.details?.suspended ?? 0;
                const excluded = lastSendSummary.excluded_count ?? lastSendSummary.details?.excluded ?? 0;

                return (
                  <div
                    style={{
                      background: isDry ? '#eff6ff' : '#ecfdf5',
                      border: isDry ? '1px solid #93c5fd' : '1px solid #6ee7b7',
                      color: isDry ? '#1e40af' : '#065f46',
                      borderRadius: '10px',
                      padding: '10px 14px',
                      fontSize: '13px',
                      fontWeight: 700,
                    }}
                  >
                    <div style={{ marginBottom: '6px' }}>
                      {isDry ? '🔍 ' : '✅ '}
                      {lastSendSummary.message}
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '11.5px', marginTop: '6px' }}>
                      <span style={{ background: '#ffffff', padding: '2px 8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                        المعالجة بالنظام: <strong>{saved}</strong>
                      </span>
                      <span style={{ background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '6px', border: '1px solid #86efac' }}>
                        قبول FCM: <strong>{fcmAccepted}</strong>
                      </span>
                      <span style={{ background: '#fef3c7', color: '#92400e', padding: '2px 8px', borderRadius: '6px', border: '1px solid #fde68a' }}>
                        بدون توكن هاتف: <strong>{noToken}</strong>
                      </span>
                      {Number(alreadySent) > 0 && (
                        <span style={{ background: '#f1f5f9', color: '#475569', padding: '2px 8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                          أُرسل مسبقاً (تخطي): <strong>{alreadySent}</strong>
                        </span>
                      )}
                      {Number(suspended) > 0 && (
                        <span style={{ background: '#fff1f2', color: '#9f1239', padding: '2px 8px', borderRadius: '6px', border: '1px solid #fecdd3' }}>
                          معلق لنقص الرصد: <strong>{suspended}</strong>
                        </span>
                      )}
                      {Number(excluded) > 0 && (
                        <span style={{ background: '#f8fafc', color: '#64748b', padding: '2px 8px', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                          مستبعد يدوياً: <strong>{excluded}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Ready Students List with Search and Specific Selection */}
              <div style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '12px' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
                  <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#062A5A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <CheckCircle2 size={16} color="#059669" />
                    <span>الطلاب الجاهزون للإرسال ({willSendCount} من {readyRecords.length}) — يمكنك تحديد طلاب مخصصين أو إرسال للكل</span>
                  </div>

                  {readyRecords.length > 0 && (
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        onClick={() => setExcludedIds(new Set())}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          border: '1px solid #059669',
                          background: '#ecfdf5',
                          color: '#047857',
                          fontWeight: 800,
                          fontSize: '11.5px',
                          cursor: 'pointer',
                        }}
                      >
                        ✓ تحديد الكل ({readyRecords.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setExcludedIds(new Set(readyRecords.map((r) => r.numericStudentId)))}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '6px',
                          border: '1px solid #dc2626',
                          background: '#fef2f2',
                          color: '#b91c1c',
                          fontWeight: 800,
                          fontSize: '11.5px',
                          cursor: 'pointer',
                        }}
                      >
                        ✕ إلغاء تحديد الكل
                      </button>
                    </div>
                  )}
                </div>

                {/* Search Bar for Finding and Selecting Specific Students */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
                  <div style={{ position: 'relative', flex: 1, maxWidth: '320px' }}>
                    <input
                      type="text"
                      value={studentSearchQuery}
                      onChange={(e) => setStudentSearchQuery(e.target.value)}
                      placeholder="بحث باسم الطالب لتحديده..."
                      style={{
                        width: '100%',
                        padding: '6px 28px 6px 10px',
                        borderRadius: '7px',
                        border: '1px solid #cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Search
                      size={14}
                      style={{ position: 'absolute', right: '9px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
                    />
                  </div>
                  {studentSearchQuery && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          // Select all currently filtered students
                          const filteredIds = new Set(filteredReadyRecords.map((r) => r.numericStudentId));
                          setExcludedIds((prev) => {
                            const next = new Set(prev);
                            filteredIds.forEach((id) => next.delete(id));
                            return next;
                          });
                        }}
                        style={{
                          padding: '4px 8px',
                          borderRadius: '6px',
                          border: '1px solid #059669',
                          background: '#ecfdf5',
                          color: '#047857',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        تحديد المطابق بالبحث ({filteredReadyRecords.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setStudentSearchQuery('')}
                        style={{
                          padding: '4px 8px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          background: '#f8fafc',
                          color: '#64748b',
                          fontSize: '11px',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        مسح البحث
                      </button>
                    </>
                  )}
                </div>

                {filteredReadyRecords.length === 0 ? (
                  <div style={{ padding: '14px', textAlign: 'center', color: '#64748b', fontSize: '13px' }}>
                    {readyRecords.length === 0 ? 'لا يوجد طلاب مكتملو الدرجات في هذا النطاق حالياً.' : 'لا يوجد طلاب مطابقون للبحث الحالي.'}
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))', gap: '6px', maxHeight: '230px', overflowY: 'auto' }}>
                    {filteredReadyRecords.map((rec) => {
                      const isExcluded = excludedIds.has(rec.numericStudentId);
                      return (
                        <label
                          key={rec.student.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            padding: '7px 10px',
                            borderRadius: '8px',
                            border: isExcluded ? '1px solid #fca5a5' : '1px solid #86efac',
                            background: isExcluded ? '#fef2f2' : '#f0fdf4',
                            cursor: 'pointer',
                            fontSize: '12.5px',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px', fontWeight: 700, color: isExcluded ? '#64748b' : '#062A5A' }}>
                            <input
                              type="checkbox"
                              checked={!isExcluded}
                              onChange={() => toggleExclude(rec.numericStudentId)}
                              style={{ width: '15px', height: '15px', cursor: 'pointer', accentColor: '#059669' }}
                            />
                            <span>{rec.name}</span>
                            {rec.rank && (
                              <span style={{ fontSize: '10px', padding: '1px 5px', borderRadius: '4px', background: isExcluded ? '#f1f5f9' : '#dcfce7', color: isExcluded ? '#64748b' : '#15803d', fontWeight: 800 }}>
                                #{rec.rank}
                              </span>
                            )}
                          </span>
                          {(() => {
                            const recStatus = studentReceipts?.[rec.numericStudentId]?.receipt_status;
                            const badge = recStatus ? (
                              <span
                                title={
                                  recStatus === 'read'
                                    ? 'قرأه ولي الأمر'
                                    : recStatus === 'delivered'
                                      ? 'وصل إلى جهاز ولي الأمر'
                                      : 'تم الإرسال للنظام'
                                }
                                style={{
                                  fontSize: '10.5px',
                                  fontWeight: 900,
                                  color: recStatus === 'read' ? '#2563eb' : recStatus === 'delivered' ? '#64748b' : '#94a3b8',
                                  background: recStatus === 'read' ? 'rgba(37,99,235,0.08)' : 'rgba(100,116,139,0.08)',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  whiteSpace: 'nowrap',
                                }}
                              >
                                {recStatus === 'sent' ? '✓ أُرسل' : recStatus === 'delivered' ? '✓✓ وصل' : '✓✓ قُرئ'}
                              </span>
                            ) : null;

                            return isExcluded ? (
                              <span style={{ color: '#b91c1c', fontSize: '11px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                {badge}
                                <UserX size={12} /> مستبعد
                              </span>
                            ) : (
                              <span style={{ color: '#047857', fontSize: '11px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                {badge}
                                <CheckCircle2 size={12} /> محدد {rec.percentage !== null ? `(${rec.percentageText}%)` : ''}
                              </span>
                            );
                          })()}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Auto-Suspended Incomplete Students (P4-28) */}
              {incompleteRecords.length > 0 && (
                <div style={{ background: '#fffbeb', border: '1px solid #fcd34d', borderRadius: '10px', padding: '12px' }}>
                  <div style={{ fontWeight: 800, fontSize: '13.5px', color: '#92400e', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertTriangle size={16} color="#d97706" />
                    <span>طلاب لديهم مواد غير مرصودة ({incompleteRecords.length}) — {suspendIncomplete ? 'معلّقون تلقائياً ولن يُرسل لهم' : 'التعليق التلقائي متوقف'}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '180px', overflowY: 'auto' }}>
                    {incompleteRecords.map((rec) => (
                      <div
                        key={rec.student.id}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #fde68a',
                          borderRadius: '7px',
                          padding: '6px 10px',
                          fontSize: '12px',
                          display: 'flex',
                          flexWrap: 'wrap',
                          justifyContent: 'space-between',
                          gap: '6px',
                        }}
                      >
                        <strong>{rec.name}</strong>
                        <span style={{ color: '#b45309' }}>
                          المواد الناقصة: {rec.missingSubjects.slice(0, 5).join('، ')}
                          {rec.missingSubjects.length > 5 ? ` (+${rec.missingSubjects.length - 5})` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setShowSendPanel(false)}
                  style={{ padding: '8px 14px', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', fontWeight: 700, cursor: 'pointer' }}
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={isSending || willSendCount === 0}
                  onClick={handleConfirmSend}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    background: isSending || willSendCount === 0 ? '#94a3b8' : '#059669',
                    color: '#ffffff',
                    fontWeight: 800,
                    cursor: isSending || willSendCount === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Send size={15} />
                  <span>
                    {isSending
                      ? 'جارٍ الإرسال...'
                      : `تأكيد إرسال ${noticeTitle} لـ (${willSendCount}) طالب`}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Student Navigation Bar */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  marginBottom: '12px',
                  background: '#ffffff',
                  padding: '8px 12px',
                  borderRadius: '10px',
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={goPrev}
                    disabled={currentIdx <= 0}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '5px 10px',
                      borderRadius: '7px',
                      border: '1px solid #cbd5e1',
                      background: currentIdx <= 0 ? '#f1f5f9' : '#ffffff',
                      cursor: currentIdx <= 0 ? 'not-allowed' : 'pointer',
                      fontWeight: 700,
                      fontSize: '12.5px',
                    }}
                  >
                    <ChevronRight size={15} /> السابق
                  </button>

                  <span style={{ fontWeight: 800, fontSize: '13px', color: '#062A5A', minWidth: '72px', textAlign: 'center' }}>
                    {sortedRecords.length > 0 ? `${currentIdx + 1} من ${sortedRecords.length}` : '0 من 0'}
                  </span>

                  <button
                    type="button"
                    onClick={goNext}
                    disabled={currentIdx >= sortedRecords.length - 1}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '5px 10px',
                      borderRadius: '7px',
                      border: '1px solid #cbd5e1',
                      background: currentIdx >= sortedRecords.length - 1 ? '#f1f5f9' : '#ffffff',
                      cursor: currentIdx >= sortedRecords.length - 1 ? 'not-allowed' : 'pointer',
                      fontWeight: 700,
                      fontSize: '12.5px',
                    }}
                  >
                    التالي <ChevronLeft size={15} />
                  </button>

                  <select
                    value={currentIdx}
                    onChange={(e) => setCurrentIdx(Number(e.target.value))}
                    style={{ padding: '5px 8px', borderRadius: '7px', border: '1px solid #cbd5e1', fontSize: '12.5px', fontWeight: 700, maxWidth: '280px' }}
                  >
                    {sortedRecords.map((r, i) => (
                      <option key={r.student.id} value={i}>
                        {i + 1}. {r.name} {r.rank ? `(الترتيب: #${r.rank})` : ''} {r.total !== null ? `— [${r.total}/${r.maxTotal}]` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {currentRecord && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {(() => {
                      const recStatus = studentReceipts?.[currentRecord.numericStudentId]?.receipt_status;
                      if (!recStatus) return null;
                      return (
                        <span
                          title={
                            recStatus === 'read'
                              ? 'قرأه ولي الأمر'
                              : recStatus === 'delivered'
                                ? 'وصل إلى جهاز ولي الأمر'
                                : 'تم الإرسال للنظام'
                          }
                          style={{
                            padding: '3px 10px',
                            borderRadius: '999px',
                            background: recStatus === 'read' ? 'rgba(37,99,235,0.1)' : 'rgba(100,116,139,0.12)',
                            color: recStatus === 'read' ? '#2563eb' : recStatus === 'delivered' ? '#475569' : '#64748b',
                            fontSize: '12px',
                            fontWeight: 800,
                          }}
                        >
                          {recStatus === 'sent' ? '✓ أُرسل' : recStatus === 'delivered' ? '✓✓ وصل' : '✓✓ قُرئ'}
                        </span>
                      );
                    })()}
                    {currentRecord.isComplete ? (
                      <span style={{ padding: '3px 10px', borderRadius: '999px', background: '#dcfce7', color: '#166534', fontSize: '12px', fontWeight: 800 }}>
                        ✓ مكتمل الرصد
                      </span>
                    ) : (
                      <span
                        title={`المواد الناقصة: ${currentRecord.missingSubjects.join('، ')}`}
                        style={{ padding: '3px 10px', borderRadius: '999px', background: '#fef3c7', color: '#92400e', fontSize: '12px', fontWeight: 800 }}
                      >
                        ⚠ نقص رصد ({currentRecord.missingSubjects.length} مادة)
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Single-student send result banner (stays in single-student preview) */}
              {lastSendSummary && lastSendSummary._singleStudentId === currentRecord?.numericStudentId && (() => {
                const saved = lastSendSummary.db_saved_count ?? lastSendSummary.details?.processed ?? 0;
                const fcmAccepted = lastSendSummary.fcm_accepted_count ?? lastSendSummary.details?.fcm_accepted ?? 0;
                const noToken = lastSendSummary.no_token_count ?? lastSendSummary.details?.no_token ?? 0;
                return (
                  <div
                    style={{
                      background: '#ecfdf5',
                      border: '1px solid #6ee7b7',
                      color: '#065f46',
                      borderRadius: '10px',
                      padding: '10px 14px',
                      marginBottom: '12px',
                      fontSize: '13px',
                      fontWeight: 700,
                      display: 'flex',
                      flexWrap: 'wrap',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                    }}
                  >
                    <div>
                      <div style={{ marginBottom: '4px' }}>
                        ✅ {lastSendSummary.message}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', fontSize: '11.5px' }}>
                        <span style={{ background: '#ffffff', padding: '2px 8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                          الطالب: <strong>{lastSendSummary._singleStudentName}</strong>
                        </span>
                        <span style={{ background: '#ffffff', padding: '2px 8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                          المعالجة بالنظام: <strong>{saved}</strong>
                        </span>
                        <span style={{ background: '#dcfce7', color: '#166534', padding: '2px 8px', borderRadius: '6px', border: '1px solid #86efac' }}>
                          قبول FCM: <strong>{fcmAccepted}</strong>
                        </span>
                        <span style={{ background: '#fef3c7', color: '#92400e', padding: '2px 8px', borderRadius: '6px', border: '1px solid #fde68a' }}>
                          بدون توكن هاتف: <strong>{noToken}</strong>
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setLastSendSummary(null)}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#065f46',
                        cursor: 'pointer',
                        fontWeight: 900,
                        fontSize: '15px',
                        padding: '2px 6px',
                      }}
                      title="إغلاق التنبيه"
                    >
                      ✕
                    </button>
                  </div>
                );
              })()}

              {/* Notice Sheet Preview Card (Matching Reference PDF Design) */}
              {!currentRecord ? (
                <div style={{ padding: '40px', textAlign: 'center', color: '#64748b', background: '#ffffff', borderRadius: '10px' }}>
                  لا يوجد طلاب في هذا الفصل لعرض نتائجهم.
                </div>
              ) : (
                <div
                  style={{
                    maxWidth: '790px',
                    margin: '0 auto',
                    background: '#ffffff',
                    border: '2.5px solid #062A5A',
                    borderRadius: '10px',
                    padding: '18px 20px',
                    boxShadow: '0 8px 24px rgba(6, 42, 90, 0.08)',
                  }}
                >
                  {/* 1 & 2. Official Header + Student Info Box (hidden in bilingual_2up since the reference card already contains its own header & student name) */}
                  {!(isMonthly && monthlyDetailMode === 'bilingual_2up') && (
                    <>
                      <div
                        style={{
                          background: '#f8fafc',
                          border: '1.5px solid #062A5A',
                          borderRadius: '12px',
                          padding: '10px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: '12px',
                        }}
                      >
                        <div
                          style={{
                            width: '52px',
                            height: '52px',
                            borderRadius: '10px',
                            border: '0.8px solid #cbd5e1',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            overflow: 'hidden',
                            background: '#ffffff',
                          }}
                        >
                          <img src={SLOGAN_BASE64} alt="شعار المدرسة" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        </div>
                        <div style={{ textAlign: 'center', flex: 1, padding: '0 10px' }}>
                          <div style={{ color: '#062A5A', fontSize: '16.5px', fontWeight: 800, marginBottom: '4px' }}>
                            {schoolMeta.schoolNameAr}
                          </div>
                          <div
                            style={{
                              background: '#062A5A',
                              color: '#ffffff',
                              fontSize: '11px',
                              fontWeight: 800,
                              padding: '4px 18px',
                              borderRadius: '20px',
                              display: 'inline-block',
                            }}
                          >
                            {noticeTitle}
                          </div>
                        </div>
                        <div style={{ width: '52px', height: '52px' }} />
                      </div>

                      <div
                        style={{
                          background: '#f1f5f9',
                          border: '1px solid #cbd5e1',
                          borderRadius: '10px',
                          padding: '10px 14px',
                          marginBottom: '12px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                        }}
                      >
                        <div style={{ flex: 4, display: 'flex', flexDirection: 'column', textAlign: 'right' }}>
                          <span style={{ fontSize: '9.5px', color: '#475569', marginBottom: '2px', fontWeight: 600 }}>اسم الطالب:</span>
                          <span style={{ fontSize: '13.5px', fontWeight: 900, color: '#0f172a' }}>{currentRecord.name}</span>
                        </div>
                        <div style={{ width: '1px', height: '32px', background: '#cbd5e1' }} />
                        <div style={{ flex: 3, display: 'flex', flexDirection: 'column', textAlign: 'right' }}>
                          <span style={{ fontSize: '9.5px', color: '#475569', marginBottom: '2px', fontWeight: 600 }}>الصف / المرحلة:</span>
                          <span style={{ fontSize: '12px', fontWeight: 800, color: '#0f172a' }}>{classLabel}</span>
                        </div>
                        <div style={{ width: '1px', height: '32px', background: '#cbd5e1' }} />
                        <div style={{ flex: 2.2, display: 'flex', flexDirection: 'column', textAlign: 'right' }}>
                          <span style={{ fontSize: '9.5px', color: '#475569', marginBottom: '2px', fontWeight: 600 }}>تاريخ الطباعة:</span>
                          <span style={{ fontSize: '11.5px', fontWeight: 800, color: '#0f172a' }}>{new Date().toISOString().slice(0, 10).replace(/-/g, '/')}</span>
                        </div>
                      </div>
                    </>
                  )}

                  {/* 3. Clean Grades Table with Solid Navy Header OR Single-Student Reference Monthly Sheet */}
                  {isMonthly && monthlyDetailMode === 'bilingual_2up' ? (
                    <div style={{ marginBottom: '14px' }}>
                      {[currentRecord].map((rec) => {
                        const basicRows = rec.rows.filter((r) => !r.isDescriptive && !r.isSpecialRow);
                        const specialRows = rec.rows.filter((r) => r.isDescriptive || r.isSpecialRow);
                        return (
                          <div key={rec.numericStudentId} style={{ border: '1.5px solid #334155', padding: '10px 12px', background: '#fff', width: '100%' }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px', marginBottom: '8px' }}>
                              <img src={SLOGAN_BASE64} alt="شعار" style={{ width: '38px', height: '38px', objectFit: 'contain' }} />
                              <div style={{ background: 'linear-gradient(180deg, #93c5fd, #60a5fa)', border: '1px solid #3b82f6', borderRadius: '999px', padding: '4px 18px', fontWeight: 800, fontSize: '13.5px', color: '#0f172a' }}>
                                {schoolMeta.schoolNameAr}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '8px', fontSize: '12px' }}>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontWeight: 700, fontSize: '11.5px', color: '#334155' }}>{classLabel}</div>
                                <div style={{ fontWeight: 800, fontSize: '13px' }}>{rec.name}</div>
                              </div>
                              <div
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  background: 'linear-gradient(135deg, #fdf2f8, #fce7f3)',
                                  border: '1.5px solid #f472b6',
                                  borderRadius: '999px',
                                  padding: '2px 5px 2px 10px',
                                  gap: '6px',
                                  boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                                }}
                              >
                                <span style={{ fontWeight: 700, fontSize: '11px', color: '#475569', whiteSpace: 'nowrap' }}>
                                  نتيجة اختبارات ودرجات أعمال شهر:
                                </span>
                                <span
                                  style={{
                                    fontWeight: 900,
                                    color: '#be185d',
                                    fontSize: '12px',
                                    background: '#ffffff',
                                    padding: '2px 10px',
                                    borderRadius: '999px',
                                    border: '1px solid #fbcfe8',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {calendarMonthName}
                                </span>
                              </div>
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '11.5px' }}>
                              <thead>
                                <tr style={{ background: '#94a3b8', color: '#0f172a' }}>
                                  <th style={{ border: '1px solid #334155', padding: '5px' }}><div>المادة</div><div style={{ fontSize: '9.5px' }}>Subject</div></th>
                                  <th style={{ border: '1px solid #334155', padding: '5px' }}><div>الواجب</div><div style={{ fontSize: '9.5px' }}>H.W<br/>15</div></th>
                                  <th style={{ border: '1px solid #334155', padding: '5px' }}><div>المواظبة</div><div style={{ fontSize: '9.5px' }}>Attu<br/>15</div></th>
                                  <th style={{ border: '1px solid #334155', padding: '5px' }}><div>السلوك</div><div style={{ fontSize: '9.5px' }}>Conduct<br/>10</div></th>
                                  <th style={{ border: '1px solid #334155', padding: '5px' }}><div>الشفهي</div><div style={{ fontSize: '9.5px' }}>Oral<br/>10</div></th>
                                  <th style={{ border: '1px solid #334155', padding: '5px' }}><div>التحريري</div><div style={{ fontSize: '9.5px' }}>Written<br/>50</div></th>
                                  <th style={{ border: '1px solid #334155', padding: '5px' }}><div>المجموع</div><div style={{ fontSize: '9.5px' }}>Total<br/>100</div></th>
                                </tr>
                              </thead>
                              <tbody>
                                {basicRows.map((r) => (
                                  <tr key={r.subject}>
                                    <td style={{ border: '1px solid #334155', background: '#cbd5e1', fontWeight: 700, padding: '4px 6px', textAlign: 'center' }}>
                                      <div>{r.subject}</div>
                                      {r.subjectEn && <div style={{ fontSize: '9px', color: '#7f1d1d' }}>{r.subjectEn}</div>}
                                    </td>
                                    <td style={{ border: '1px solid #334155', textAlign: 'center', padding: '4px' }}>{r.recorded ? r.homework : '•'}</td>
                                    <td style={{ border: '1px solid #334155', textAlign: 'center', padding: '4px' }}>{r.recorded ? r.attendance : '•'}</td>
                                    <td style={{ border: '1px solid #334155', textAlign: 'center', padding: '4px' }}>{r.recorded ? r.behavior : '•'}</td>
                                    <td style={{ border: '1px solid #334155', textAlign: 'center', padding: '4px' }}>{r.recorded ? r.oral : '•'}</td>
                                    <td style={{ border: '1px solid #334155', textAlign: 'center', padding: '4px' }}>{r.recorded ? r.written : '•'}</td>
                                    <td style={{ border: '1px solid #334155', textAlign: 'center', padding: '4px', fontWeight: 800 }}>{r.recorded ? r.total : '•'}</td>
                                  </tr>
                                ))}
                                {specialRows.map((r) => (
                                  <tr key={r.subject}>
                                    <td style={{ border: '1px solid #334155', background: '#cbd5e1', fontWeight: 700, padding: '4px 6px', textAlign: 'center' }}>
                                      <div>{r.subject}</div>
                                      {r.subjectEn && <div style={{ fontSize: '9px', color: '#7f1d1d' }}>{r.subjectEn}</div>}
                                    </td>
                                    <td colSpan={6} style={{ border: '1px solid #334155', textAlign: 'center', padding: '3px 6px', fontWeight: 800, background: '#f8fafc', color: r.descriptiveGrade ? '#065f46' : '#94a3b8' }}>
                                      <select
                                        value={r.descriptiveGrade || ''}
                                        title="اختر التقدير الوصفي للمادة التقديرية (يُحفظ تلقائياً)"
                                        onChange={(e) => {
                                          handleDetailedGradeChange?.(
                                            rec.student.id,
                                            r.subject,
                                            term,
                                            'descriptiveGrade',
                                            'descriptiveGrade',
                                            e.target.value,
                                            students,
                                            subjects
                                          );
                                          setToastMessage?.(`✅ تم حفظ التقدير (${e.target.value || 'غير مرصود'}) لمادة (${r.subject}) للطالب ${rec.name}`);
                                        }}
                                        style={{
                                          border: '1px dashed #cbd5e1',
                                          borderRadius: '6px',
                                          background: 'transparent',
                                          fontWeight: 800,
                                          fontSize: '11.5px',
                                          color: r.descriptiveGrade ? '#065f46' : '#64748b',
                                          padding: '2px 14px',
                                          textAlign: 'center',
                                          cursor: 'pointer',
                                          minWidth: '150px',
                                        }}
                                      >
                                        <option value="">— اختر التقدير (لم يُرصد) —</option>
                                        {DESCRIPTIVE_OPTIONS.map((opt) => (
                                          <option key={opt} value={opt}>{opt}</option>
                                        ))}
                                      </select>
                                    </td>
                                  </tr>
                                ))}
                                <tr style={{ background: '#cbd5e1', fontWeight: 800 }}>
                                  <td colSpan={5} style={{ border: '1px solid #334155', padding: '5px', textAlign: 'center' }}>ادارة المدرسة</td>
                                  <td colSpan={2} style={{ border: '1px solid #334155', padding: '5px', textAlign: 'center', color: '#b91c1c' }}>
                                    {rec.total !== null ? `${rec.total} / ${rec.maxTotal}` : `${rec.rawTotal ?? 0} / ${rec.maxTotal}`}
                                  </td>
                                </tr>
                              </tbody>
                            </table>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                  <div style={{ overflowX: 'auto', marginBottom: '14px' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', border: '1px solid #cbd5e1' }}>
                      <thead>
                        {isMonthly ? (
                          monthlyDetailMode === 'detailed' ? (
                            <tr style={{ background: '#062A5A', color: '#ffffff' }}>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', textAlign: 'right', color: '#ffffff' }}>المادة</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>الواجب (15)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>المواظبة (15)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>السلوك (10)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>الشفهي (10)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>التحريري (50)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>المجموع (100)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>المحصلة (20)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>التقدير</th>
                            </tr>
                          ) : (
                            <tr style={{ background: '#062A5A', color: '#ffffff' }}>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', textAlign: 'right', width: '40%', color: '#ffffff' }}>المادة</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>المحصلة (20)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>المجموع (100)</th>
                              <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>التقدير</th>
                            </tr>
                          )
                        ) : (
                          <tr style={{ background: '#062A5A', color: '#ffffff' }}>
                            <th style={{ border: '1px solid #062A5A', padding: '8px 6px', textAlign: 'right', width: '38%', color: '#ffffff' }}>المادة</th>
                            <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>المحصلة (20)</th>
                            <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>النهائي ({dist.finalExamMax})</th>
                            <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>المجموع ({dist.termMax})</th>
                            <th style={{ border: '1px solid #062A5A', padding: '8px 6px', color: '#ffffff' }}>التقدير</th>
                          </tr>
                        )}
                      </thead>
                      <tbody>
                        {currentRecord.rows.filter((r) => !r.isDescriptive && !r.isSpecialRow).map((r, i) => (
                          <tr key={r.subject} style={{ background: i % 2 === 1 ? '#f8fafc' : '#ffffff' }}>
                            <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>{r.subject}</td>
                            {isMonthly ? (
                              monthlyDetailMode === 'detailed' ? (
                                <>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center' }}>{r.recorded ? r.homework : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center' }}>{r.recorded ? r.attendance : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center' }}>{r.recorded ? r.behavior : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center' }}>{r.recorded ? r.oral : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center' }}>{r.recorded ? r.written : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center', fontWeight: 800, color: '#062A5A' }}>{r.recorded ? r.total : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center', fontWeight: 700, color: '#1e40af' }}>{r.recorded ? r.coursework : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center', fontWeight: 700, color: getGradeEstimateColor(r.pct) }}>{r.recorded ? r.estimate : 'غير مرصود'}</td>
                                </>
                              ) : (
                                <>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center', fontWeight: 700, color: '#1e40af' }}>{r.recorded ? r.coursework : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center', fontWeight: 800, color: '#062A5A' }}>{r.recorded ? r.total : '-'}</td>
                                  <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center', fontWeight: 700, color: getGradeEstimateColor(r.pct) }}>{r.recorded ? r.estimate : 'غير مرصود'}</td>
                                </>
                              )
                            ) : (
                              <>
                                <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center' }}>{r.recorded ? r.coursework : '-'}</td>
                                <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center' }}>{r.recorded ? r.finalExam : '-'}</td>
                                <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center', fontWeight: 800, color: '#062A5A' }}>{r.recorded ? r.total : '-'}</td>
                                <td style={{ border: '1px solid #cbd5e1', padding: '6px', textAlign: 'center', fontWeight: 700, color: getGradeEstimateColor(r.pct) }}>{r.recorded ? r.estimate : 'غير مرصود'}</td>
                              </>
                            )}
                          </tr>
                        ))}
                        {currentRecord.rows.filter((r) => r.isDescriptive || r.isSpecialRow).map((r) => (
                          <tr key={r.subject} style={{ background: '#f8fafc' }}>
                            <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right', fontWeight: 700, background: '#e2e8f0' }}>{r.subject}</td>
                            <td
                              colSpan={isMonthly ? (monthlyDetailMode === 'detailed' ? 8 : 3) : 4}
                              style={{
                                border: '1px solid #cbd5e1',
                                padding: '4px 8px',
                                textAlign: 'center',
                                fontWeight: 800,
                                color: r.descriptiveGrade ? '#065f46' : '#64748b',
                                background: '#f8fafc',
                              }}
                            >
                              <select
                                value={r.descriptiveGrade || ''}
                                title="اختر التقدير الوصفي للمادة التقديرية (يُحفظ تلقائياً)"
                                onChange={(e) => {
                                  handleDetailedGradeChange?.(
                                    currentRecord.student.id,
                                    r.subject,
                                    term,
                                    'descriptiveGrade',
                                    'descriptiveGrade',
                                    e.target.value,
                                    students,
                                    subjects
                                  );
                                  setToastMessage?.(`✅ تم حفظ التقدير (${e.target.value || 'غير مرصود'}) لمادة (${r.subject}) للطالب ${currentRecord.name}`);
                                }}
                                style={{
                                  border: '1px dashed #cbd5e1',
                                  borderRadius: '6px',
                                  background: '#ffffff',
                                  fontWeight: 800,
                                  fontSize: '12px',
                                  color: r.descriptiveGrade ? '#065f46' : '#64748b',
                                  padding: '3px 16px',
                                  textAlign: 'center',
                                  cursor: 'pointer',
                                  minWidth: '170px',
                                }}
                              >
                                <option value="">— اختر التقدير (لم يُرصد) —</option>
                                {DESCRIPTIVE_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  )}

                  {/* 4, 5, 6. Total Summary Box, Signatures & Watermark (hidden in bilingual_2up which already includes its own footer row) */}
                  {!(isMonthly && monthlyDetailMode === 'bilingual_2up') && (
                    <>
                      <div
                        style={{
                          background: '#062A5A',
                          color: '#ffffff',
                          borderRadius: '12px',
                          padding: '11px 18px',
                          marginBottom: '18px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <div style={{ textAlign: 'right' }}>
                          <div style={{ fontSize: '11px', color: '#cbd5e1', marginBottom: '3px' }}>
                            {isMonthly ? `المجموع العام لـ (${noticeTitle})` : (term === 'term2' ? 'المجموع العام لنهاية العام' : 'المجموع العام لمنتصف العام')}
                          </div>
                          <div style={{ fontSize: '18px', fontWeight: 900, color: '#ffffff', direction: 'ltr', display: 'inline-block' }}>
                            {currentRecord.total !== null ? `${currentRecord.total} / ${currentRecord.maxTotal}` : 'غير مكتملة الرصد'}
                          </div>
                        </div>
                        <div
                          style={{
                            background: '#0B4386',
                            border: '1px solid rgba(255, 255, 255, 0.7)',
                            borderRadius: '10px',
                            padding: '6px 16px',
                            textAlign: 'center',
                            minWidth: '90px',
                          }}
                        >
                          <div style={{ fontSize: '10px', color: '#ffffff', marginBottom: '2px' }}>النسبة المئوية</div>
                          <div style={{ fontSize: '16px', fontWeight: 900, color: '#ffffff', direction: 'ltr' }}>
                            {currentRecord.percentage !== null ? `${currentRecord.percentageText}%` : '—'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', textAlign: 'center', fontSize: '12px', fontWeight: 800, color: '#062A5A' }}>
                        <div>مربي الفصل<div style={{ marginTop: '16px', color: '#94a3b8' }}>........................</div></div>
                        <div>المرشد الطلابي<div style={{ marginTop: '16px', color: '#94a3b8' }}>........................</div></div>
                        <div>مدير المدرسة / الختم<div style={{ marginTop: '16px', color: '#94a3b8' }}>........................</div></div>
                      </div>

                      <div style={{ marginTop: '8px' }}>
                        <hr style={{ border: 0, borderTop: '0.8px solid #cbd5e1', margin: '8px 0 4px' }} />
                        <div style={{ textAlign: 'center', fontSize: '9px', color: '#64748b', fontWeight: 600 }}>
                          تم إصدار هذا الإشعار رسمياً من مدارس أنوار العلى الدولية النموذجية
                        </div>
                      </div>
                    </>
                  )}

                  {/* P14: Parent Signed Receipt Slip (Live Visual Card Preview) */}
                  {includeReceiptSlip && (
                    <div
                      style={{
                        marginTop: '16px',
                        paddingTop: '10px',
                        borderTop: '2px dashed #062A5A',
                        position: 'relative',
                      }}
                    >
                      <div
                        style={{
                          textAlign: 'center',
                          marginTop: '-18px',
                          marginBottom: '6px',
                        }}
                      >
                        <span
                          style={{
                            background: '#ffffff',
                            padding: '0 10px',
                            fontSize: '11px',
                            fontWeight: 700,
                            color: '#64748b',
                          }}
                        >
                          ✂️ يُقص ويُعاد للمدرسة بعد توقيع ولي الأمر (كعب إيصال استلام ولي الأمر)
                        </span>
                      </div>
                      <div
                        style={{
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          padding: '10px 14px',
                          background: '#f8fafc',
                          fontSize: '11.5px',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            marginBottom: '6px',
                            paddingBottom: '4px',
                            borderBottom: '1px solid #e2e8f0',
                            fontWeight: 800,
                          }}
                        >
                          <div style={{ color: '#062A5A', fontSize: '12px' }}>{schoolMeta.schoolNameAr}</div>
                          <div style={{ color: '#0f172a', fontSize: '11.5px' }}>إيصال استلام إشعار نتيجة ({noticeTitle})</div>
                          <div style={{ color: '#64748b', fontSize: '10.5px' }}>التاريخ: ..... / ..... / 202...م</div>
                        </div>
                        <div style={{ lineHeight: 1.55, color: '#334155', marginBottom: '8px' }}>
                          أقر أنا ولي أمر الطالب/ـة: <strong>{currentRecord.name}</strong> (الصف: <strong>{classLabel}</strong> | رقم القيد: <strong>{currentRecord.code}</strong>)
                          بأني قد استلمت واطلعت على إشعار نتيجة الطالب للفترة المحددة أعلاه، ومجموع درجاته (<strong>{currentRecord.total !== null ? `${currentRecord.total} / ${currentRecord.maxTotal}` : 'غير مكتمل الرصد'}</strong>) بنسبة (<strong>{currentRecord.percentage !== null ? `${currentRecord.percentageText}%` : '—'}</strong>) والتقدير العام (<strong>{currentRecord.estimate}</strong>).
                        </div>
                        <div
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1.4fr 1fr 1fr 1fr',
                            gap: '6px',
                            fontSize: '11px',
                            color: '#1e293b',
                            marginBottom: '6px',
                            fontWeight: 700,
                          }}
                        >
                          <div>اسم ولي الأمر: ............................................</div>
                          <div>صلة القرابة: .........................</div>
                          <div>رقم الهاتف: .........................</div>
                          <div>توقيع ولي الأمر: .........................</div>
                        </div>
                        <div style={{ fontSize: '10.5px', color: '#64748b' }}>
                          <span>ملاحظات ولي الأمر (إن وجدت):</span> ....................................................................................................................
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Print Bar */}
        {!showSendPanel && (
          <div
            style={{
              background: '#ffffff',
              borderTop: '1px solid #e2e8f0',
              padding: '10px 16px',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                disabled={!currentRecord}
                onClick={() => currentRecord && printRecords([currentRecord], currentRecord.name)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: '1px solid #062A5A',
                  background: '#ffffff',
                  color: '#062A5A',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: currentRecord ? 'pointer' : 'not-allowed',
                }}
              >
                <Printer size={14} /> طباعة الطالب الحالي
              </button>

              <button
                type="button"
                disabled={!currentRecord || isSending}
                onClick={() => currentRecord && handleSendSingleStudent(currentRecord)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 13px',
                  borderRadius: '8px',
                  border: '1px solid #059669',
                  background: '#ecfdf5',
                  color: '#047857',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: currentRecord && !isSending ? 'pointer' : 'not-allowed',
                }}
                title={currentRecord ? `إرسال نتيجة الطالب "${currentRecord.name}" فقط إلى ولي أمره عبر التطبيق` : ''}
              >
                <Send size={14} /> إرسال لهذا الطالب فقط
              </button>

              <button
                type="button"
                disabled={sortedRecords.length === 0}
                onClick={() => printRecords(sortedRecords, `${sortByRank ? 'الأوائل أولاً' : 'أبجدياً'} (${sortedRecords.length})`)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 14px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#062A5A',
                  color: '#ffffff',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: sortedRecords.length > 0 ? 'pointer' : 'not-allowed',
                }}
              >
                <Printer size={14} /> طباعة الكل ({sortedRecords.length})
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <input
                type="text"
                value={pageRangeInput}
                onChange={(e) => setPageRangeInput(e.target.value)}
                placeholder="مثال: 1-5 أو 2, 7, 12"
                style={{
                  padding: '6px 10px',
                  borderRadius: '7px',
                  border: '1px solid #cbd5e1',
                  fontSize: '12.5px',
                  width: '165px',
                }}
              />
              <button
                type="button"
                disabled={!pageRangeInput.trim() || sortedRecords.length === 0}
                onClick={handlePrintSelectedRange}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: '1px solid #2563eb',
                  background: '#eff6ff',
                  color: '#1d4ed8',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  cursor: pageRangeInput.trim() ? 'pointer' : 'not-allowed',
                }}
              >
                <Printer size={14} /> طباعة صفحات محددة
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
