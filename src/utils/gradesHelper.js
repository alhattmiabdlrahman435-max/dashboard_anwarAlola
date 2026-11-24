/**
 * Unified Grade Calculation, Rounding, Numeral Formatting, Ministerial Distribution & Dense Ranking Helpers
 * - Grades / Coursework: Round Half Up to integer (15.5 -> 16, 15.4 -> 15, 16.50 -> 17, 16.48 -> 16)
 * - Percentages / Averages: 1 decimal place (e.g. 74.4%)
 * - Numerals: Western/English digits (0-9) everywhere
 * - Ministerial Grades (تاسع، ثالث ثانوي): 20 coursework + 80 final = 100 per term
 * - Regular Grades: 20 coursework + 30 final = 50 per term, 100 yearly
 * - Estimates: ممتاز >= 90, جيد جداً >= 80, جيد >= 65, مقبول >= 50, ضعيف < 50
 * - Ranking: Dense Ranking (1, 2, 2, 3) with Arabic alphabetical tie-order
 */

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export const toWesternDigits = (value) => {
  if (value === null || value === undefined) return '';
  let str = String(value);
  for (let i = 0; i < 10; i++) {
    str = str.replaceAll(ARABIC_INDIC_DIGITS[i], String(i)).replaceAll(PERSIAN_DIGITS[i], String(i));
  }
  return str;
};

/** Round Half Up to nearest integer (15.5 -> 16, 12.5 -> 13, 15.4 -> 15, 16.48 -> 16, 16.50 -> 17) */
export const roundGrade = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  if (num < 0) return -Math.floor(Math.abs(num) + 0.5 + 1e-9);
  return Math.floor(num + 0.5 + 1e-9);
};

/** Format percentages & averages to 1 decimal place with Western digits (e.g. 74.4) */
export const roundOneDecimal = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return 0;
  const scaled = Math.floor(Math.abs(num) * 10 + 0.5 + 1e-9) / 10;
  return num < 0 ? -scaled : scaled;
};

export const formatOneDecimal = (val) => {
  const r = roundOneDecimal(val);
  return Number.isInteger(r) ? `${r}` : r.toFixed(1);
};

/** Normalize Arabic text for reliable ministerial detection & alphabetical sorting */
export const normalizeArabic = (str) =>
  String(str || '')
    .trim()
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ');

/** Detect Ministerial grades: الصف التاسع & الصف الثالث الثانوي */
export const isMinisterialGrade = (gradeOrClassName) => {
  const norm = normalizeArabic(gradeOrClassName);
  if (!norm) return false;
  return (
    norm.includes('تاسع') ||
    norm.includes('ثالث ثانوي') ||
    norm.includes('الثالث الثانوي') ||
    norm.includes('الثالث ثانوي') ||
    norm.includes('ثالث الثانوي')
  );
};

export const getGradeDistribution = (gradeOrClassName) => {
  const ministerial = isMinisterialGrade(gradeOrClassName);
  return {
    isMinisterial: ministerial,
    courseworkMax: 20,
    finalExamMax: ministerial ? 80 : 30,
    termMax: ministerial ? 100 : 50,
    yearlyMax: ministerial ? 100 : 100,
    monthlyMax: 100,
  };
};

export const getGradeEstimate = (pct) => {
  const n = Number(pct);
  if (!Number.isFinite(n)) return '-';
  if (n >= 90) return 'ممتاز';
  if (n >= 80) return 'جيد جداً';
  if (n >= 65) return 'جيد';
  if (n >= 50) return 'مقبول';
  return 'ضعيف';
};

export const getGradeEstimateColor = (pct) => {
  const n = Number(pct);
  if (n >= 90) return '#059669';
  if (n >= 80) return '#0284c7';
  if (n >= 65) return '#d97706';
  if (n >= 50) return '#ea580c';
  return '#dc2626';
};

export const compareArabicNames = (a, b) =>
  normalizeArabic(a).localeCompare(normalizeArabic(b), 'ar');

/**
 * Assign Dense Ranks (1, 2, 2, 3) descending by total, with Arabic alphabetical tie order.
 * Returns a new sorted array with `rank` attached to each item.
 */
export const assignDenseRanks = (rows, getTotal = (r) => r.total, getName = (r) => r.name) => {
  const sorted = [...rows].sort((a, b) => {
    const diff = Number(getTotal(b) || 0) - Number(getTotal(a) || 0);
    if (Math.abs(diff) > 1e-6) return diff;
    return compareArabicNames(getName(a), getName(b));
  });
  let currentRank = 0;
  let lastTotal = null;
  sorted.forEach((item) => {
    const tot = Number(getTotal(item) || 0);
    if (lastTotal === null || Math.abs(tot - lastTotal) > 1e-6) {
      currentRank += 1;
      lastTotal = tot;
    }
    item.rank = currentRank;
  });
  return sorted;
};

export const calculateMonthTotal = (monthObj) => {
  if (!monthObj) return 0;
  return roundGrade(
    (Number(monthObj.homework) || 0) +
    (Number(monthObj.attendance) || 0) +
    (Number(monthObj.behavior) || 0) +
    (Number(monthObj.oral) || 0) +
    (Number(monthObj.written) || 0)
  );
};

export const calculateMonthCoursework = (monthObj) => {
  return roundGrade(calculateMonthTotal(monthObj) / 5);
};

export const getSubjectPeriodGrade = (studentId, subject, term, period, getStudentDetailedGrades) => {
  const data = getStudentDetailedGrades(studentId, subject, term);
  if (period === 'm1' || period === 'm2' || period === 'm3') {
    return calculateMonthTotal(data?.[period]);
  } else if (period === 'termTotal') {
    let avg = 0;
    if (data && data.coursework !== undefined && data.coursework !== null && data.coursework !== '') {
      avg = roundGrade(data.coursework);
    } else if (data) {
      const m1_tot = calculateMonthTotal(data.m1);
      const m2_tot = calculateMonthTotal(data.m2);
      const m3_tot = calculateMonthTotal(data.m3);
      avg = roundGrade((m1_tot + m2_tot + m3_tot) / 15);
    }
    return roundGrade(avg + (Number(data?.finalExam) || 0));
  } else if (period === 'yearlyTotal') {
    const d1 = getStudentDetailedGrades(studentId, subject, 'term1');
    let t1_avg = 0;
    if (d1 && d1.coursework !== undefined && d1.coursework !== null && d1.coursework !== '') {
      t1_avg = roundGrade(d1.coursework);
    } else if (d1) {
      const t1_tot = calculateMonthTotal(d1.m1) + calculateMonthTotal(d1.m2) + calculateMonthTotal(d1.m3);
      t1_avg = roundGrade(t1_tot / 15);
    }
    const t1_final = roundGrade(t1_avg + (Number(d1?.finalExam) || 0));

    const d2 = getStudentDetailedGrades(studentId, subject, 'term2');
    let t2_avg = 0;
    if (d2 && d2.coursework !== undefined && d2.coursework !== null && d2.coursework !== '') {
      t2_avg = roundGrade(d2.coursework);
    } else if (d2) {
      const t2_tot = calculateMonthTotal(d2.m1) + calculateMonthTotal(d2.m2) + calculateMonthTotal(d2.m3);
      t2_avg = roundGrade(t2_tot / 15);
    }
    const t2_final = roundGrade(t2_avg + (Number(d2?.finalExam) || 0));

    return roundGrade(t1_final + t2_final);
  }
  return 0;
};

export const calculateStudentClassRowTotal = (mathVal, scienceVal, arabicVal, englishVal, period) => {
  const sum = roundGrade(mathVal + scienceVal + arabicVal + englishVal);
  if (period === 'm1' || period === 'm2' || period === 'm3') {
    const percentage = roundOneDecimal(sum / 4);
    return { val: percentage, text: `${formatOneDecimal(percentage)}% (${sum} / 400)` };
  } else if (period === 'termTotal') {
    const percentage = roundOneDecimal(sum / 2);
    return { val: percentage, text: `${formatOneDecimal(percentage)}% (${sum} / 200)` };
  } else if (period === 'yearlyTotal') {
    const percentage = roundOneDecimal(sum / 4);
    return { val: percentage, text: `${formatOneDecimal(percentage)}% (${sum} / 400)` };
  }
  return { val: 0, text: '0' };
};
