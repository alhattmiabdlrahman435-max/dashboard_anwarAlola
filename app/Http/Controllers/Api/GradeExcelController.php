<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Grade;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\Subject;
use App\Models\TeacherSubject;
use App\Services\AcademicYearService;
use App\Services\OperationLockService;
use App\Services\PermissionService;
use App\Services\SubjectClassificationService;
use Illuminate\Http\Request;
use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Routing\Controllers\Middleware;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Cell\DataValidation;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Style\Alignment;
use PhpOffice\PhpSpreadsheet\Style\Border;
use PhpOffice\PhpSpreadsheet\Style\Fill;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Symfony\Component\HttpFoundation\StreamedResponse;

class GradeExcelController extends Controller implements HasMiddleware
{
    public static function middleware(): array
    {
        return [
            new Middleware('check.permission:detailedGrades,view', only: ['exportTemplate', 'inspectWorkbook', 'mapColumns', 'reconcileData']),
            new Middleware('check.permission:detailedGrades,update', only: ['previewImport', 'confirmImport', 'commitReconciliation']),
        ];
    }

    private const MONTHLY_COMPONENT_MAX = [
        'homework'   => 15.0,
        'attendance' => 15.0,
        'behavior'   => 10.0,
        'oral'       => 10.0,
        'written'    => 50.0,
    ];

    /**
     * Normalize Arabic string for accurate matching
     */
    private function normalizeArabic(?string $text): string
    {
        if (!$text) return '';
        $text = str_replace("\xC2\xA0", ' ', $text); // non-breaking space
        $text = preg_replace('/[\x{0640}]/u', '', $text); // strip tatweel ـ
        $text = preg_replace('/[إأآا]/u', 'ا', $text);
        $text = preg_replace('/[ىي]/u', 'ي', $text);
        $text = preg_replace('/[ةه]/u', 'ه', $text);
        $text = preg_replace('/[\x{064B}-\x{065F}]/u', '', $text); // tashkeel
        // Compound name spacing normalization (all عبد + name / ابو + name forms)
        $text = preg_replace('/\bعبد\s+/u', 'عبد', $text);
        $text = preg_replace('/\bابو\s+/u', 'ابو', $text);
        $text = str_replace('ايلين', 'الين', $text);
        $text = preg_replace('/\s+/u', ' ', $text);
        return trim($text);
    }

    /**
     * Match a sub-header cell to one of the 5 monthly assessment components
     */
    private function matchMonthlyComponent(?string $headerText): ?string
    {
        if ($headerText === null) return null;
        $rawLower = mb_strtolower(trim($headerText));
        if ($rawLower === '') return null;

        $norm = $this->normalizeArabic($rawLower);
        if ($norm === '' || str_contains($norm, 'مجموع') || $norm === 'مج' || str_contains($rawLower, 'total')) {
            return null;
        }

        if (str_contains($norm, 'واجب') || $rawLower === 'hw' || $rawLower === 'h.w' || str_contains($rawLower, 'homework')) {
            return 'homework';
        }
        if (str_contains($norm, 'مواظب') || str_contains($norm, 'حضور') || $rawLower === 'att' || str_contains($rawLower, 'attendance')) {
            return 'attendance';
        }
        if (str_contains($norm, 'سلوك') || str_contains($rawLower, 'conduct') || str_contains($rawLower, 'behavior') || $rawLower === 'beh') {
            return 'behavior';
        }
        if (str_contains($norm, 'شفه') || str_contains($norm, 'شفو') || str_contains($rawLower, 'oral')) {
            return 'oral';
        }
        if (str_contains($norm, 'تحرير') || str_contains($rawLower, 'written') || $rawLower === 'wrt') {
            return 'written';
        }

        return null;
    }

    /**
     * Determine whether a header text denotes a metadata/non-subject column
     */
    private function isIgnoredHeaderColumn(?string $headerText): bool
    {
        if (!$headerText) return true;
        $norm = $this->normalizeArabic(mb_strtolower(trim($headerText)));
        if ($norm === '') return true;

        $exactIgnored = [
            'م', 'ت', 'الرقم', 'تسلسل', 'مسلسل', 'no', '#',
            'الاسم', 'اسم', 'اسم الطالب', 'اسم التلميذ', 'student name', 'name',
            'معرف النظام', 'رقم الطالب', 'كود الطالب', 'كود', 'رقم الجلوس', 'الرقم السري', 'id', 'code',
            'الصف', 'الفصل', 'الشعبه', 'الصف والشعبه', 'class', 'grade',
            'الشهر', 'اسم الشهر', 'month',
            'الماده', 'المادده', 'subject',
            'المجموع', 'مجموع', 'مجموع الدرجات', 'المجموع الكلي', 'المعدل', 'النسبه', 'التقدير', 'النتيجه', 'الترتيب',
            'ملاحظات', 'الملاحظات', 'الملاحضات', 'notes',
        ];
        if (in_array($norm, $exactIgnored, true)) {
            return true;
        }

        return str_contains($norm, 'المجموع') || str_contains($norm, 'الرقم السري');
    }

    /**
     * Read scalar or formula-evaluated cell value; direct cell refs to empty cells return null (not 0)
     */
    private function readCellValue($sheet, int $col, int $row, int $depth = 0): mixed
    {
        $cell = $sheet->getCell([$col, $row]);
        $val = $cell->getValue();
        if ($val === null || $val === '') {
            return null;
        }

        if (is_string($val)) {
            $trimmed = trim($val);
            if ($trimmed === '') {
                return null;
            }
            if (str_starts_with($trimmed, '=')) {
                if (preg_match('/^=\$?([A-Z]+)\$?(\d+)$/i', $trimmed, $m) && $depth < 10) {
                    $refCol = Coordinate::columnIndexFromString(strtoupper($m[1]));
                    $refRow = (int) $m[2];
                    return $this->readCellValue($sheet, $refCol, $refRow, $depth + 1);
                }
                try {
                    $calc = $cell->getCalculatedValue();
                    return ($calc === '' || $calc === null) ? null : $calc;
                } catch (\Throwable $e) {
                    $old = $cell->getOldCalculatedValue();
                    return ($old === '' || $old === null) ? null : $old;
                }
            }
        }

        return $val;
    }

    /**
     * Fetch active students in class for the resolved academic year
     */
    private function getClassStudentsForYear(int $classId, ?int $yearId)
    {
        if ($yearId) {
            $enrolledIds = StudentEnrollment::where('academic_year_id', $yearId)
                ->where('class_id', $classId)
                ->pluck('student_id');
            if ($enrolledIds->isNotEmpty()) {
                return Student::whereIn('id', $enrolledIds)
                    ->where('is_active', true)
                    ->orderBy('name_ar', 'asc')
                    ->get();
            }
        }

        return Student::where('class_id', $classId)
            ->where('is_active', true)
            ->orderBy('name_ar', 'asc')
            ->get();
    }

    /**
     * Detect workbook layout (monthly 5-component vs end-of-term 2-column) and header coordinates
     */
    private function detectWorkbookStructure($sheet, int $highestRow, int $highestCol, int $term, $allSubjects, string $requestedType = 'auto'): array
    {
        $scanRows = min(25, $highestRow);
        $scanCols = min(80, $highestCol);
        $rowStats = [];

        for ($r = 1; $r <= $scanRows; $r++) {
            $compCount = 0;
            $subCount = 0;
            $finalSubCount = 0;
            $hasStudentName = false;
            $hasCodeOrId = false;

            for ($c = 1; $c <= $scanCols; $c++) {
                $rawVal = trim((string) $sheet->getCell([$c, $r])->getValue());
                if ($rawVal === '') continue;

                $norm = $this->normalizeArabic(mb_strtolower($rawVal));
                $rawLower = mb_strtolower($rawVal);

                if ($this->matchMonthlyComponent($rawVal) !== null) {
                    $compCount++;
                }

                if (
                    str_contains($norm, 'اعمال') || str_contains($norm, 'اختبار') || str_contains($norm, 'نهائي') ||
                    $norm === ('م' . $term) || $norm === ('ن' . $term) ||
                    str_contains($rawLower, 'work') || str_contains($rawLower, 'exam')
                ) {
                    $finalSubCount++;
                }

                if ((str_contains($norm, 'اسم') && !str_contains($norm, 'اسم الشهر')) || str_contains($rawLower, 'student')) {
                    $hasStudentName = true;
                }

                if (str_contains($norm, 'معرف') || str_contains($norm, 'كود') || str_contains($norm, 'رقم الطالب') || str_contains($norm, 'رقم الجلوس') || $rawLower === 'id' || $rawLower === 'code') {
                    $hasCodeOrId = true;
                }

                if (!$this->isIgnoredHeaderColumn($rawVal) && $this->matchMonthlyComponent($rawVal) === null) {
                    if ($this->matchSubjectByHeader($rawVal, $allSubjects) !== null) {
                        $subCount++;
                    }
                }
            }

            $rowStats[$r] = [
                'comp' => $compCount,
                'sub' => $subCount,
                'final_sub' => $finalSubCount,
                'has_name' => $hasStudentName,
                'has_code' => $hasCodeOrId,
            ];
        }

        // Locate strongest monthly component row
        $bestCompRow = null;
        $bestCompCount = 0;
        foreach ($rowStats as $r => $st) {
            if ($st['comp'] > $bestCompCount) {
                $bestCompCount = $st['comp'];
                $bestCompRow = $r;
            }
        }

        $isMonthly = ($requestedType === 'monthly')
            || ($requestedType !== 'final' && $bestCompCount >= 3);

        if ($isMonthly && $bestCompRow !== null) {
            // Check whether subject names row is right below ($bestCompRow + 1) or right above ($bestCompRow - 1)
            $candidates = [];
            foreach ([$bestCompRow + 1, $bestCompRow - 1] as $candRow) {
                if ($candRow >= 1 && $candRow <= $scanRows && isset($rowStats[$candRow])) {
                    $st = $rowStats[$candRow];
                    $score = ($st['sub'] * 10) + ($st['has_name'] ? 2 : 0) + ($st['has_code'] ? 2 : 0);
                    $candidates[] = ['row' => $candRow, 'sub' => $st['sub'], 'score' => $score];
                }
            }
            usort($candidates, fn($a, $b) => $b['score'] <=> $a['score']);

            $headerRow = (!empty($candidates) && $candidates[0]['score'] > 0) ? $candidates[0]['row'] : $bestCompRow;
            $subHeaderRow = $bestCompRow;
            $dataStartRow = max($headerRow, $subHeaderRow) + 1;

            return [
                'template_type' => 'monthly',
                'header_row' => $headerRow,
                'sub_header_row' => $subHeaderRow,
                'data_start_row' => $dataStartRow,
            ];
        }

        // End-of-term (final) structure detection
        $headerRow = null;
        $bestFinalScore = -1;
        foreach ($rowStats as $r => $st) {
            if ($st['has_name']) {
                $nextFinalSub = $rowStats[$r + 1]['final_sub'] ?? 0;
                $score = ($st['sub'] * 10) + ($st['has_code'] ? 5 : 0) + ($nextFinalSub > 0 ? 5 : 0);
                if ($score > $bestFinalScore) {
                    $bestFinalScore = $score;
                    $headerRow = $r;
                }
            }
        }

        if (!$headerRow) {
            return [
                'template_type' => 'final',
                'header_row' => null,
                'sub_header_row' => null,
                'data_start_row' => null,
            ];
        }

        return [
            'template_type' => $requestedType === 'monthly' ? 'monthly' : 'final',
            'header_row' => $headerRow,
            'sub_header_row' => $headerRow + 1,
            'data_start_row' => $headerRow + 2,
        ];
    }

    /**
     * Match a normalized Arabic student name against class students using scored ranking
     * so compound spacing and 3-word prefix collisions resolve to the true best match.
     *
     * @return array{0: ?Student, 1: string}
     */
    private function matchStudentByName(string $normRawName, array $studentsByNormName): array
    {
        if ($normRawName === '') {
            return [null, 'none'];
        }

        if (isset($studentsByNormName[$normRawName])) {
            return [$studentsByNormName[$normRawName], 'high'];
        }

        $inputNoSpace = str_replace(' ', '', $normRawName);
        foreach ($studentsByNormName as $dbNorm => $dbStud) {
            if (str_replace(' ', '', $dbNorm) === $inputNoSpace) {
                return [$dbStud, 'high'];
            }
        }

        $inputParts = array_values(array_filter(explode(' ', $normRawName)));
        if (count($inputParts) < 2) {
            return [null, 'none'];
        }

        $firstWord = $inputParts[0];
        $firstTwoJoined = $inputParts[0] . $inputParts[1];
        $lastWord = end($inputParts);

        $bestStudent = null;
        $bestScore = 0;

        foreach ($studentsByNormName as $dbNorm => $dbStud) {
            $dbParts = array_values(array_filter(explode(' ', $dbNorm)));
            if (count($dbParts) < 2) {
                continue;
            }

            $dbFirst = $dbParts[0];
            $dbFirstTwoJoined = $dbParts[0] . $dbParts[1];
            $dbLast = end($dbParts);

            // Tolerate missing/extra space in compound first names (e.g. بدرالدين vs بدر الدين, اميرعادل vs أمير عادل)
            $firstMatches = ($firstWord === $dbFirst)
                || ($firstTwoJoined === $dbFirst)
                || ($firstWord === $dbFirstTwoJoined);

            if (!$firstMatches) {
                continue;
            }

            $lastExact = ($lastWord === $dbLast);
            $lastContained = !$lastExact && str_contains($dbNorm, $lastWord);

            // Count ordered matching tokens between Excel name and DB name
            $orderedMatches = 0;
            $dbIdx = 0;
            $dbCount = count($dbParts);
            foreach ($inputParts as $part) {
                for ($j = $dbIdx; $j < $dbCount; $j++) {
                    if ($part === $dbParts[$j]) {
                        $orderedMatches++;
                        $dbIdx = $j + 1;
                        break;
                    }
                }
            }

            $prefixThreeMatch = (
                count($inputParts) >= 3 && count($dbParts) >= 3 &&
                $inputParts[0] === $dbParts[0] &&
                $inputParts[1] === $dbParts[1] &&
                $inputParts[2] === $dbParts[2]
            );

            if (!$lastExact && !$lastContained && !$prefixThreeMatch) {
                continue;
            }

            $score = 0;
            if ($lastExact) {
                $score += 120;
            } elseif ($lastContained) {
                $score += 70;
            }
            if ($prefixThreeMatch) {
                $score += 35;
            }
            $score += ($orderedMatches * 15);
            if ($firstWord === $dbFirst) {
                $score += 10;
            }

            if ($score > $bestScore) {
                $bestScore = $score;
                $bestStudent = $dbStud;
            }
        }

        return $bestStudent ? [$bestStudent, 'fuzzy'] : [null, 'none'];
    }

    /**
     * Identify student ID/Code/Name and optional Class/Month metadata columns
     */
    private function identifyMetaColumns($sheet, int $headerRow, int $subHeaderRow, int $highestCol, int $dataStartRow): array
    {
        $idCol = null;
        $codeCol = null;
        $nameCol = null;
        $classCol = null;
        $monthCol = null;

        // Scan headerRow, subHeaderRow, and ALL banner rows above them down to row 1
        // (Many school templates put "الاسم" in B1 and leave B3 empty above subject headers)
        $rowsToCheck = [$headerRow, $subHeaderRow];
        for ($r = max(1, min($headerRow, $subHeaderRow)) - 1; $r >= 1; $r--) {
            $rowsToCheck[] = $r;
        }
        $rowsToCheck = array_values(array_unique(array_filter($rowsToCheck)));

        foreach ($rowsToCheck as $r) {
            for ($c = 1; $c <= $highestCol; $c++) {
                $rawStr = trim((string) $sheet->getCell([$c, $r])->getValue());
                if ($rawStr === '') continue;
                $val = $this->normalizeArabic($rawStr);
                $rawLower = strtolower($rawStr);

                if (!$idCol && (str_contains($val, 'معرف') || $rawLower === 'id')) {
                    $idCol = $c;
                } elseif (!$codeCol && (str_contains($val, 'رقم الطالب') || str_contains($val, 'كود') || $rawLower === 'code')) {
                    $codeCol = $c;
                } elseif (!$codeCol && str_contains($val, 'رقم الجلوس')) {
                    $codeCol = $c;
                } elseif (!$nameCol && ((str_contains($val, 'اسم') && !str_contains($val, 'اسم الشهر') && !str_contains($val, 'مدرس')) || str_contains($rawLower, 'student') || $rawLower === 'name')) {
                    $nameCol = $c;
                } elseif (!$classCol && in_array($val, ['الصف', 'الفصل', 'الشعبه', 'الصف والشعبه'], true)) {
                    $classCol = $c;
                } elseif (!$monthCol && in_array($val, ['الشهر', 'اسم الشهر'], true)) {
                    $monthCol = $c;
                }
            }
        }

        // If header cells omit the "الاسم" label, infer the name column from actual Arabic text in data rows
        if (!$nameCol) {
            $knownMeta = array_filter([$idCol, $codeCol, $classCol, $monthCol]);
            $highestRow = $sheet->getHighestRow();
            $probeLimit = min($dataStartRow + 5, $highestRow);
            for ($c = 1; $c <= min(10, $highestCol); $c++) {
                if (in_array($c, $knownMeta, true)) continue;
                $subHdr = trim((string) $sheet->getCell([$c, $subHeaderRow])->getValue());
                if ($this->matchMonthlyComponent($subHdr) !== null) continue;

                $textHits = 0;
                for ($r = $dataStartRow; $r <= $probeLimit; $r++) {
                    $sample = trim((string) $this->readCellValue($sheet, $c, $r));
                    if ($sample !== '' && !is_numeric($sample) && preg_match('/\p{Arabic}{3,}/u', $sample)) {
                        $textHits++;
                    }
                }
                if ($textHits >= 2) {
                    $nameCol = $c;
                    break;
                }
            }
        }

        if (!$nameCol) {
            $nameCol = 3;
        }

        $detectedClassLabel = null;
        $detectedMonthName = null;
        $maxSampleR = min($dataStartRow + 5, $sheet->getHighestRow());
        for ($r = $dataStartRow; $r <= $maxSampleR; $r++) {
            if (!$detectedClassLabel && $classCol) {
                $cv = trim((string) $this->readCellValue($sheet, $classCol, $r));
                if ($cv !== '') $detectedClassLabel = $cv;
            }
            if (!$detectedMonthName && $monthCol) {
                $mv = trim((string) $this->readCellValue($sheet, $monthCol, $r));
                if ($mv !== '') $detectedMonthName = $mv;
            }
            if ($detectedClassLabel && $detectedMonthName) break;
        }

        return [
            'id_col' => $idCol,
            'code_col' => $codeCol,
            'name_col' => $nameCol,
            'class_col' => $classCol,
            'month_col' => $monthCol,
            'detected_class_label' => $detectedClassLabel,
            'detected_month_name' => $detectedMonthName,
        ];
    }

    /**
     * Determine if a text cell represents a footer/summary row or repeated header,
     * without false positives on student names containing words like 'اسماعيل', 'قاسم', 'باسم'.
     */
    private function isLikelyFooterOrHeaderRow(?string $rawText): bool
    {
        if (!$rawText) return false;
        $clean = trim($rawText);
        if ($clean === '') return false;

        $norm = $this->normalizeArabic(mb_strtolower($clean));

        // 1. Exact match with common headers
        $exactHeaders = [
            'اسم الطالب', 'اسم التلميذ', 'الاسم', 'اسم', 'student name', 'name',
            'رقم الطالب', 'كود الطالب', 'معرف النظام', 'student code', 'code', 'id',
            'م', 'ت', 'الرقم', 'تسلسل', 'مسلسل', 'no', '#'
        ];
        if (in_array($norm, $exactHeaders, true)) {
            return true;
        }

        // 2. Exact or prefix match with footer/summary labels
        $footerKeywords = [
            'المجموع', 'مجموع', 'مجموع الدرجات', 'المجموع الكلي', 'المحصلة',
            'نسبة النجاح', 'نسبة الرسوب', 'النسبة المئوية', 'النسبة', 'نسبه',
            'عدد الطلاب', 'عدد الطلبة', 'العدد الكلي', 'عدد الحضور', 'عدد الغياب', 'اجمالي الطلاب',
            'الراسبين', 'الراسبون', 'الناجحين', 'الناجحون', 'المكملين',
            'توقيع المعلم', 'توقيع المدرس', 'اسم المعلم', 'مدرس المادة', 'معلم المادة',
            'مدير المدرسة', 'وكيل المدرسة', 'رئيس الكنترول', 'لجنة الرصد', 'يعتمد',
            'المتوسط', 'معدل الدرجات', 'المعدل', 'اعلى درجة', 'اقل درجة'
        ];

        foreach ($footerKeywords as $kw) {
            $kwNorm = $this->normalizeArabic($kw);
            if ($norm === $kwNorm || str_starts_with($norm, $kwNorm . ' ') || str_starts_with($norm, $kwNorm . ':')) {
                return true;
            }
        }

        return false;
    }

    /**
     * Smart subject recognition from Excel header text
     */
    private function matchSubjectByHeader(string $headerText, $allSubjects): ?Subject
    {
        $cleanH = $this->normalizeArabic($headerText);
        $lowerRaw = strtolower(trim($headerText));

        if ($cleanH === '') return null;

        // 1. Exact normalized match
        foreach ($allSubjects as $sub) {
            $subNorm = $this->normalizeArabic($sub->name_ar);
            if ($subNorm === $cleanH || ($lowerRaw !== '' && strtolower(trim((string)$sub->name_en)) === $lowerRaw)) {
                return $sub;
            }
        }

        // 2. Keyword root rules (handles both Arabic and English DB/Excel names)
        foreach ($allSubjects as $sub) {
            $subNorm = $this->normalizeArabic($sub->name_ar);
            $subLowerEn = strtolower(trim((string)$sub->name_en));

            // Quran
            if ((str_contains($cleanH, 'قران') || str_contains($lowerRaw, 'quran')) && (str_contains($subNorm, 'قران') || str_contains($subLowerEn, 'quran'))) {
                return $sub;
            }

            // Islamic Studies
            if ((str_contains($cleanH, 'اسلام') || str_contains($cleanH, 'دين') || str_contains($lowerRaw, 'islam')) && (str_contains($subNorm, 'اسلام') || str_contains($subNorm, 'دين') || str_contains($subLowerEn, 'islam'))) {
                return $sub;
            }

            // Arabic Language (includes 'عربي' / 'اللغة العربية' / 'لغتي')
            $hIsArabic = str_contains($cleanH, 'عرب') || str_contains($cleanH, 'لغت') || str_contains($lowerRaw, 'arabic');
            $subIsArabic = str_contains($subNorm, 'عرب') || str_contains($subNorm, 'لغت') || str_contains($subLowerEn, 'arabic');
            if ($hIsArabic && $subIsArabic) {
                return $sub;
            }

            // English Language
            if ((str_contains($cleanH, 'انجليز') || str_contains($cleanH, 'انقليز') || str_contains($lowerRaw, 'english')) && (str_contains($subNorm, 'انجليز') || str_contains($subNorm, 'انقليز') || str_contains($subLowerEn, 'english'))) {
                return $sub;
            }

            // Physical Education vs Mathematics
            if (str_contains($cleanH, 'تربيه رياضيه') || str_contains($cleanH, 'بدني') || str_contains($cleanH, 'رياضه') || str_contains($lowerRaw, 'sport') || str_contains($lowerRaw, 'physical')) {
                if (str_contains($subNorm, 'تربيه رياضيه') || str_contains($subNorm, 'بدني') || str_contains($subLowerEn, 'sport') || str_contains($subLowerEn, 'physical')) return $sub;
            } elseif ((str_contains($cleanH, 'رياض') && !str_contains($cleanH, 'تربي')) || str_contains($lowerRaw, 'math')) {
                if (str_contains($subNorm, 'رياضيات') || str_contains($subLowerEn, 'math')) return $sub;
            }

            // Art Education
            if ((str_contains($cleanH, 'فني') || str_contains($cleanH, 'رسم') || str_contains($lowerRaw, 'art')) && (str_contains($subNorm, 'فني') || str_contains($subNorm, 'رسم') || str_contains($subLowerEn, 'art'))) {
                return $sub;
            }

            // Science
            if ((str_contains($cleanH, 'علوم') || str_contains($lowerRaw, 'science')) && (str_contains($subNorm, 'علوم') || str_contains($subLowerEn, 'science'))) {
                return $sub;
            }

            // Social Studies
            if ((str_contains($cleanH, 'اجتماع') || str_contains($lowerRaw, 'social')) && (str_contains($subNorm, 'اجتماع') || str_contains($subLowerEn, 'social'))) {
                return $sub;
            }

            // Computer
            if ((str_contains($cleanH, 'حاسوب') || str_contains($cleanH, 'كمبيوتر') || str_contains($cleanH, 'حاسب') || str_contains($lowerRaw, 'computer')) && (str_contains($subNorm, 'حاسوب') || str_contains($subNorm, 'حاسب') || str_contains($subLowerEn, 'computer'))) {
                return $sub;
            }

            // Physics
            if ((str_contains($cleanH, 'فيزيا') || str_contains($lowerRaw, 'physics')) && (str_contains($subNorm, 'فيزيا') || str_contains($subLowerEn, 'physics'))) {
                return $sub;
            }

            // Chemistry
            if ((str_contains($cleanH, 'كيميا') || str_contains($lowerRaw, 'chem')) && (str_contains($subNorm, 'كيميا') || str_contains($subLowerEn, 'chem'))) {
                return $sub;
            }

            // Biology
            if ((str_contains($cleanH, 'احيا') || str_contains($lowerRaw, 'bio')) && (str_contains($subNorm, 'احيا') || str_contains($subLowerEn, 'bio'))) {
                return $sub;
            }

            // History
            if ((str_contains($cleanH, 'تاريخ') || str_contains($lowerRaw, 'history')) && (str_contains($subNorm, 'تاريخ') || str_contains($subLowerEn, 'history'))) {
                return $sub;
            }

            // Geography
            if ((str_contains($cleanH, 'جغرافي') || str_contains($lowerRaw, 'geo')) && (str_contains($subNorm, 'جغرافي') || str_contains($subLowerEn, 'geo'))) {
                return $sub;
            }

            // Yemeni Society / National Education
            if ((str_contains($cleanH, 'مجتمع') && str_contains($subNorm, 'مجتمع')) || (str_contains($cleanH, 'وطن') && str_contains($subNorm, 'وطن'))) {
                return $sub;
            }
        }

        // 3. Substring match fallback
        foreach ($allSubjects as $sub) {
            $subNorm = $this->normalizeArabic($sub->name_ar);
            if ($subNorm !== '' && (str_contains($subNorm, $cleanH) || str_contains($cleanH, $subNorm))) {
                return $sub;
            }
        }

        return null;
    }

    /**
     * تصدير قالب رصد الدرجات لشعبة وفصل معين (نهاية الترم أو المحصلة الشهرية)
     */
    public function exportTemplate(Request $request)
    {
        $user = $request->user();
        $classId = (int) $request->input('class_id');
        $term = (int) $request->input('term', 1);
        if (!in_array($term, [1, 2])) $term = 1;

        $templateType = $request->input('template_type', 'final');
        if (!in_array($templateType, ['final', 'monthly'], true)) {
            $templateType = 'final';
        }
        $month = (int) $request->input('month', 1);
        if (!in_array($month, [1, 2, 3], true)) $month = 1;

        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scopedClassIds !== null && !in_array($classId, $scopedClassIds)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بالوصول لهذه الشعبة.'], 403);
        }

        $schoolClass = SchoolClass::find($classId);
        if (!$schoolClass) {
            return response()->json(['success' => false, 'message' => 'الشعبة غير موجودة.'], 404);
        }

        $yearId = AcademicYearService::resolveId($request);

        // 1. Fetch Students alphabetically sorted (من أول حرف إلى آخر حرف)
        $students = $this->getClassStudentsForYear($classId, $yearId);

        if ($students->isEmpty()) {
            return response()->json(['success' => false, 'message' => 'لا يوجد طلاب مسجلين في هذه الشعبة.'], 422);
        }

        // 2. Fetch Subjects for this class
        $assignedSubjectIds = TeacherSubject::forAcademicYear($yearId)
            ->where('class_id', $classId)
            ->pluck('subject_id')
            ->unique()
            ->toArray();

        if (!empty($assignedSubjectIds)) {
            $subjects = Subject::whereIn('id', $assignedSubjectIds)->orderBy('id')->get();
        } else {
            $subjects = Subject::orderBy('id')->get();
        }

        // Monthly template branch
        if ($templateType === 'monthly') {
            return $this->exportMonthlyTemplate($schoolClass, $students, $subjects, $term, $month, $yearId);
        }

        // 3. Fetch existing grades for pre-filling
        $existingGrades = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $students->pluck('id'))
            ->whereIn('subject_id', $subjects->pluck('id'))
            ->where('term', $term)
            ->where('is_control', false)
            ->get();

        $gradesMap = [];
        foreach ($existingGrades as $g) {
            $sid = $g->student_id;
            $subid = $g->subject_id;
            $m = (int) $g->month;

            if ($m === 0) {
                $gradesMap[$sid][$subid]['final_exam'] = $g->final_exam !== null ? (float)$g->final_exam : null;
                if ($g->coursework !== null) {
                    $gradesMap[$sid][$subid]['coursework'] = (float)$g->coursework;
                }
            } else {
                $sum = (float)$g->homework + (float)$g->attendance + (float)$g->behavior + (float)$g->oral + (float)$g->written;
                $gradesMap[$sid][$subid]['months'][$m] = $sum;
            }
        }

        // Calculate coursework out of 20 from months only if direct coursework is not set
        foreach ($gradesMap as $sid => $subs) {
            foreach ($subs as $subid => $info) {
                if (!isset($info['coursework']) && isset($info['months']) && count($info['months']) > 0) {
                    $mSum = array_sum($info['months']);
                    $mCount = count($info['months']);
                    $coursework = round(($mSum / ($mCount * 100)) * 20, 2);
                    $gradesMap[$sid][$subid]['coursework'] = $coursework;
                }
            }
        }

        // 4. Create Spreadsheet
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('كشف رصد الدرجات');
        $sheet->setRightToLeft(true);

        // Styling definitions
        $navyStyle = [
            'font' => ['bold' => true, 'color' => ['argb' => 'FFFFFFFF'], 'size' => 11],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['argb' => 'FF1E3A8A']], // Navy blue
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER],
            'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => 'FFCBD5E1']]],
        ];

        $subHeaderStyle = [
            'font' => ['bold' => true, 'color' => ['argb' => 'FF1E293B'], 'size' => 10],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['argb' => 'FFE2E8F0']], // Slate 200
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER],
            'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => 'FFCBD5E1']]],
        ];

        $titleStyle = [
            'font' => ['bold' => true, 'color' => ['argb' => 'FF1E3A8A'], 'size' => 16],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER],
        ];

        $subTitleStyle = [
            'font' => ['bold' => true, 'color' => ['argb' => 'FF475569'], 'size' => 12],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER],
        ];

        // Title Block
        $termText = $term === 1 ? 'الأول' : 'الثاني';
        $classNameText = $schoolClass->grade_ar . ' - شعبة ' . $schoolClass->section_ar;

        $sheet->setCellValue('A1', 'مدارس أنوار العُلى الأهلية النموذجية');
        $activeYearModel = \App\Services\AcademicYearService::resolve();
        $yearPrintLabel = $activeYearModel
            ? ($activeYearModel->hijri_year ? "{$activeYearModel->hijri_year} ({$activeYearModel->name}م)" : "{$activeYearModel->name}م")
            : date('Y') . 'م';
        $sheet->setCellValue('A2', "كشف رصد درجات الفصل الدراسي {$termText} - العام الدراسي {$yearPrintLabel}");
        $sheet->setCellValue('A3', "الصف والشعبة: {$classNameText} | عدد الطلاب: {$students->count()} طالب");

        // Calculate total columns needed
        $fixedColsCount = 3; // ID, Code, Name
        $subjectColsCount = $subjects->count() * 2;
        $totalCols = $fixedColsCount + $subjectColsCount;
        $lastColLetter = Coordinate::stringFromColumnIndex($totalCols);

        $sheet->mergeCells("A1:{$lastColLetter}1");
        $sheet->mergeCells("A2:{$lastColLetter}2");
        $sheet->mergeCells("A3:{$lastColLetter}3");
        $sheet->getStyle('A1')->applyFromArray($titleStyle);
        $sheet->getStyle('A2')->applyFromArray($subTitleStyle);
        $sheet->getStyle('A3')->applyFromArray($subTitleStyle);

        // Header Row 5 & 6
        // Fixed Columns
        $sheet->setCellValue('A5', 'معرف النظام');
        $sheet->setCellValue('A6', '[مخفي - لا تعدل]');
        $sheet->setCellValue('B5', 'رقم الطالب');
        $sheet->setCellValue('B6', 'Code');
        $sheet->setCellValue('C5', 'اسم الطالب (مرتب أبجدياً)');
        $sheet->setCellValue('C6', 'Student Name');

        $sheet->getStyle('A5:A6')->applyFromArray($navyStyle);
        $sheet->getStyle('B5:B6')->applyFromArray($navyStyle);
        $sheet->getStyle('C5:C6')->applyFromArray($navyStyle);

        // Subject Columns
        $currentCol = 4;
        foreach ($subjects as $sub) {
            $col1Letter = Coordinate::stringFromColumnIndex($currentCol);
            $col2Letter = Coordinate::stringFromColumnIndex($currentCol + 1);

            // Row 5: Subject Name merged
            $sheet->mergeCells("{$col1Letter}5:{$col2Letter}5");
            $sheet->setCellValue("{$col1Letter}5", $sub->name_ar);
            $sheet->getStyle("{$col1Letter}5:{$col2Letter}5")->applyFromArray($navyStyle);

            // Row 6: Sub-headers
            $sheet->setCellValue("{$col1Letter}6", "أعمال (م{$term} / 20)");
            $sheet->setCellValue("{$col2Letter}6", "اختبار (ن{$term} / 30)");
            $sheet->getStyle("{$col1Letter}6")->applyFromArray($subHeaderStyle);
            $sheet->getStyle("{$col2Letter}6")->applyFromArray($subHeaderStyle);

            $currentCol += 2;
        }

        // Data Rows starting at Row 7
        $currentRow = 7;
        foreach ($students as $student) {
            $sheet->setCellValue("A{$currentRow}", $student->id);
            $sheet->setCellValue("B{$currentRow}", $student->student_code);
            $sheet->setCellValue("C{$currentRow}", $student->name_ar);

            $colIdx = 4;
            foreach ($subjects as $sub) {
                $c1 = Coordinate::stringFromColumnIndex($colIdx);
                $c2 = Coordinate::stringFromColumnIndex($colIdx + 1);

                $workVal = $gradesMap[$student->id][$sub->id]['coursework'] ?? '';
                $examVal = $gradesMap[$student->id][$sub->id]['final_exam'] ?? '';

                if ($workVal !== '') {
                    $sheet->setCellValue("{$c1}{$currentRow}", $workVal);
                }
                if ($examVal !== '') {
                    $sheet->setCellValue("{$c2}{$currentRow}", $examVal);
                }

                $colIdx += 2;
            }

            // Alternating Row Styling
            $rowBg = ($currentRow % 2 === 0) ? 'FFF8FAFC' : 'FFFFFFFF';
            $sheet->getStyle("A{$currentRow}:{$lastColLetter}{$currentRow}")->applyFromArray([
                'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['argb' => $rowBg]],
                'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => 'FFE2E8F0']]],
                'alignment' => ['vertical' => Alignment::VERTICAL_CENTER],
            ]);

            // Alignment: Student info
            $sheet->getStyle("A{$currentRow}:B{$currentRow}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);
            $sheet->getStyle("C{$currentRow}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_RIGHT);
            // Grade columns centered
            $sheet->getStyle("D{$currentRow}:{$lastColLetter}{$currentRow}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_CENTER);

            $currentRow++;
        }

        // Auto-size columns
        foreach (range(1, $totalCols) as $colIndex) {
            $colLetter = Coordinate::stringFromColumnIndex($colIndex);
            if ($colLetter === 'A') {
                $sheet->getColumnDimension('A')->setWidth(14);
            } elseif ($colLetter === 'B') {
                $sheet->getColumnDimension('B')->setWidth(15);
            } elseif ($colLetter === 'C') {
                $sheet->getColumnDimension('C')->setWidth(38);
            } else {
                $sheet->getColumnDimension($colLetter)->setWidth(16);
            }
        }

        // Set row heights
        $sheet->getRowDimension(1)->setRowHeight(28);
        $sheet->getRowDimension(2)->setRowHeight(24);
        $sheet->getRowDimension(3)->setRowHeight(22);
        $sheet->getRowDimension(5)->setRowHeight(26);
        $sheet->getRowDimension(6)->setRowHeight(24);

        $filename = "قالب_رصد_درجات_{$schoolClass->grade_ar}_{$schoolClass->section_ar}_فصل_{$term}.xlsx";
        return $this->streamSpreadsheetResponse($spreadsheet, $filename);
    }

    /**
     * تصدير قالب المحصلة الشهرية (15 واجبات، 15 مواظبة، 10 سلوك، 10 شفهي، 50 تحريري)
     */
    private function exportMonthlyTemplate(SchoolClass $schoolClass, $students, $subjects, int $term, int $month, ?int $yearId)
    {
        $assignmentsBySubId = SubjectClassificationService::resolveClassAssignments($schoolClass->id, $yearId)->keyBy('subject_id');
        $basicSubjects = $subjects->filter(function ($sub) use ($assignmentsBySubId) {
            $type = $assignmentsBySubId->get($sub->id)['subject_type'] ?? $sub->default_type ?? 'basic';
            return $type !== Subject::TYPE_DESCRIPTIVE;
        })->values();
        if ($basicSubjects->isEmpty()) {
            $basicSubjects = $subjects->values();
        }

        $existingGrades = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $students->pluck('id'))
            ->whereIn('subject_id', $basicSubjects->pluck('id'))
            ->where('term', $term)
            ->where('month', $month)
            ->where('is_control', false)
            ->get()
            ->groupBy(fn($g) => "{$g->student_id}_{$g->subject_id}");

        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('بيانات');
        $sheet->setRightToLeft(true);

        $navyStyle = [
            'font' => ['bold' => true, 'color' => ['argb' => 'FFFFFFFF'], 'size' => 11],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['argb' => 'FF1E3A8A']],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER],
            'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => 'FFCBD5E1']]],
        ];
        $subHeaderStyle = [
            'font' => ['bold' => true, 'color' => ['argb' => 'FF1E293B'], 'size' => 10],
            'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['argb' => 'FFE2E8F0']],
            'alignment' => ['horizontal' => Alignment::HORIZONTAL_CENTER, 'vertical' => Alignment::VERTICAL_CENTER],
            'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => 'FFCBD5E1']]],
        ];

        $classLabel = trim(($schoolClass->grade_ar ?? '') . ' ' . ($schoolClass->section_ar ?? ''));
        $monthLabel = match ($month) { 1 => 'المحصلة الأولى', 2 => 'المحصلة الثانية', default => 'المحصلة الثالثة' };

        // Row 1 banner + Row 2 components + Row 3 subjects (matches school monthly sheet structure)
        $sheet->setCellValue('A1', 'م');
        $sheet->setCellValue('B1', 'الاسم');
        $sheet->setCellValue('C1', 'المادة');

        $sheet->setCellValue('A3', 'م');
        $sheet->setCellValue('B3', 'الاسم');
        $sheet->getStyle('A2:A3')->applyFromArray($navyStyle);
        $sheet->getStyle('B2:B3')->applyFromArray($navyStyle);

        $compLabels = ['الواجب', 'المواظبة', 'السلوك', 'الشفهي', 'التحريري'];
        $currentCol = 3; // Starts at C
        foreach ($basicSubjects as $sub) {
            $startLetter = Coordinate::stringFromColumnIndex($currentCol);
            $endLetter = Coordinate::stringFromColumnIndex($currentCol + 4);
            $sheet->mergeCells("{$startLetter}3:{$endLetter}3");
            $sheet->setCellValue("{$startLetter}3", $sub->name_ar);
            $sheet->getStyle("{$startLetter}3:{$endLetter}3")->applyFromArray($navyStyle);

            foreach ($compLabels as $offset => $label) {
                $colLetter = Coordinate::stringFromColumnIndex($currentCol + $offset);
                $sheet->setCellValue("{$colLetter}2", $label);
                $sheet->getStyle("{$colLetter}2")->applyFromArray($subHeaderStyle);
                $sheet->getColumnDimension($colLetter)->setWidth(11);
            }
            $currentCol += 5;
        }

        // Metadata columns (الصف & الشهر) at the end
        $classColLetter = Coordinate::stringFromColumnIndex($currentCol);
        $monthColLetter = Coordinate::stringFromColumnIndex($currentCol + 1);
        $sheet->setCellValue("{$classColLetter}3", 'الصف');
        $sheet->setCellValue("{$monthColLetter}3", 'الشهر');
        $sheet->getStyle("{$classColLetter}2:{$monthColLetter}3")->applyFromArray($subHeaderStyle);
        $sheet->getColumnDimension($classColLetter)->setWidth(16);
        $sheet->getColumnDimension($monthColLetter)->setWidth(14);

        $lastColLetter = $monthColLetter;
        $rowNum = 4;
        foreach ($students as $idx => $student) {
            $sheet->setCellValue("A{$rowNum}", $idx + 1);
            $sheet->setCellValue("B{$rowNum}", $student->name_ar);

            $colIdx = 3;
            foreach ($basicSubjects as $sub) {
                $rec = $existingGrades->get("{$student->id}_{$sub->id}")?->first();
                if ($rec) {
                    $vals = [(float)$rec->homework, (float)$rec->attendance, (float)$rec->behavior, (float)$rec->oral, (float)$rec->written];
                    foreach ($vals as $offset => $val) {
                        $cLetter = Coordinate::stringFromColumnIndex($colIdx + $offset);
                        $sheet->setCellValue("{$cLetter}{$rowNum}", $val);
                    }
                }
                $colIdx += 5;
            }

            $sheet->setCellValue("{$classColLetter}{$rowNum}", $classLabel);
            $sheet->setCellValue("{$monthColLetter}{$rowNum}", $monthLabel);

            $rowBg = ($rowNum % 2 === 0) ? 'FFF8FAFC' : 'FFFFFFFF';
            $sheet->getStyle("A{$rowNum}:{$lastColLetter}{$rowNum}")->applyFromArray([
                'fill' => ['fillType' => Fill::FILL_SOLID, 'startColor' => ['argb' => $rowBg]],
                'borders' => ['allBorders' => ['borderStyle' => Border::BORDER_THIN, 'color' => ['argb' => 'FFE2E8F0']]],
                'alignment' => ['vertical' => Alignment::VERTICAL_CENTER, 'horizontal' => Alignment::HORIZONTAL_CENTER],
            ]);
            $sheet->getStyle("B{$rowNum}")->getAlignment()->setHorizontal(Alignment::HORIZONTAL_RIGHT);
            $rowNum++;
        }

        $sheet->getColumnDimension('A')->setWidth(6);
        $sheet->getColumnDimension('B')->setWidth(36);
        $sheet->getRowDimension(2)->setRowHeight(24);
        $sheet->getRowDimension(3)->setRowHeight(26);

        $filename = "قالب_محصلة_{$month}_{$schoolClass->grade_ar}_{$schoolClass->section_ar}_فصل_{$term}.xlsx";
        return $this->streamSpreadsheetResponse($spreadsheet, $filename);
    }

    private function streamSpreadsheetResponse(Spreadsheet $spreadsheet, string $filename)
    {
        $filename = preg_replace('/\s+/', '_', $filename);
        $tempPath = tempnam(sys_get_temp_dir(), 'tpl_');
        $writer = new Xlsx($spreadsheet);
        $writer->save($tempPath);
        $content = file_get_contents($tempPath);
        @unlink($tempPath);

        return response($content, 200, [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition' => "attachment; filename=\"{$filename}\"",
            'Content-Length' => strlen($content),
            'Cache-Control' => 'no-cache, no-store, must-revalidate',
            'Pragma' => 'no-cache',
            'Expires' => '0',
        ]);
    }

    /**
     * معاينة ملف الإكسل والتحقق من صحة البيانات قبل الحفظ
     */
    public function previewImport(Request $request)
    {
        $request->validate([
            'file' => 'required|file|mimes:xlsx,xls',
            'class_id' => 'required|integer',
            'term' => 'required|in:1,2',
        ]);

        $user = $request->user();
        $classId = (int) $request->input('class_id');
        $term = (int) $request->input('term');

        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scopedClassIds !== null && !in_array($classId, $scopedClassIds)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك باستيراد درجات لهذه الشعبة.'], 403);
        }

        $schoolClass = SchoolClass::find($classId);
        if (!$schoolClass) {
            return response()->json(['success' => false, 'message' => 'الشعبة غير موجودة.'], 404);
        }

        // Fetch students in this class
        $classStudents = Student::where('class_id', $classId)
            ->where('is_active', true)
            ->get();

        $studentsById = $classStudents->keyBy('id');
        $studentsByCode = $classStudents->keyBy('student_code');
        $studentsByNormName = [];
        foreach ($classStudents as $s) {
            $studentsByNormName[$this->normalizeArabic($s->name_ar)] = $s;
        }

        // Fetch assigned subjects
        $assignedSubjectIds = TeacherSubject::where('class_id', $classId)->pluck('subject_id')->unique()->toArray();
        if (!empty($assignedSubjectIds)) {
            $subjects = Subject::whereIn('id', $assignedSubjectIds)->get();
        } else {
            $subjects = Subject::all();
        }

        $allSubjects = Subject::all();
        $subjectsByNormName = [];
        foreach ($allSubjects as $sub) {
            $subjectsByNormName[$this->normalizeArabic($sub->name_ar)] = $sub;
        }

        // Load Excel File
        $uploadedFile = $request->file('file');
        $filePath = $uploadedFile->getRealPath();

        try {
            $reader = IOFactory::createReaderForFile($filePath);
            $reader->setReadDataOnly(true);

            // Instant sheet discovery without loading all 23 sheets data
            $sheetNames = $reader->listWorksheetNames($filePath);
            $targetSheetName = null;

            if (count($sheetNames) > 1) {
                $gClean = $this->normalizeArabic($schoolClass->grade_ar);
                $sClean = $this->normalizeArabic($schoolClass->section_ar);

                foreach ($sheetNames as $name) {
                    $tClean = $this->normalizeArabic($name);
                    if (str_contains($tClean, $sClean)) {
                        foreach (['اول', 'ثاني', 'ثالث', 'رابع', 'خامس', 'سادس', 'سابع', 'ثامن', 'تاسع', 'عاشر', 'تمهيدي'] as $lvl) {
                            if (str_contains($gClean, $lvl) && str_contains($tClean, $lvl)) {
                                $targetSheetName = $name;
                                break 2;
                            }
                        }
                    }
                }
            }

            if ($targetSheetName) {
                // Load ONLY the relevant class sheet (e.g. 'اول أ')
                $reader->setLoadSheetsOnly([$targetSheetName]);
            }

            $spreadsheet = $reader->load($filePath);
            $sheet = $spreadsheet->getActiveSheet();
        } catch (\Exception $e) {
            return response()->json(['success' => false, 'message' => 'تعذر قراءة ملف الإكسل: ' . $e->getMessage()], 422);
        }

        $highestRow = $sheet->getHighestRow();
        $highestCol = Coordinate::columnIndexFromString($sheet->getHighestColumn());

        // Find header row (either row 5, 6, 7, 8 or scan for 'اسم' or 'name')
        $headerRow = null;
        $subHeaderRow = null;
        for ($r = 1; $r <= min(15, $highestRow); $r++) {
            for ($c = 1; $c <= min(15, $highestCol); $c++) {
                $rawVal = (string) $sheet->getCell([$c, $r])->getValue();
                $valNorm = $this->normalizeArabic($rawVal);
                if (str_contains($valNorm, 'اسم') || str_contains(strtolower($rawVal), 'student')) {
                    $headerRow = $r;
                    $subHeaderRow = $r + 1;
                    break 2;
                }
            }
        }

        if (!$headerRow) {
            return response()->json(['success' => false, 'message' => 'لم يتم العثور على ترويسة الأعمدة (اسم الطالب) في ورقة العمل المختارة (' . $sheet->getTitle() . ').'], 422);
        }

        // Map Columns to Subjects
        $idCol = null;
        $codeCol = null;
        $nameCol = null;
        $subjectColMap = []; // colIndex => ['subject_id' => X, 'type' => 'work'|'exam']

        // Scan header row to identify ID, Code, Name
        for ($c = 1; $c <= $highestCol; $c++) {
            $val = $this->normalizeArabic((string) $sheet->getCell([$c, $headerRow])->getValue());
            $rawVal = strtolower(trim((string) $sheet->getCell([$c, $headerRow])->getValue()));

            if (str_contains($val, 'معرف') || $rawVal === 'id') {
                $idCol = $c;
            } elseif (str_contains($val, 'رقم الطالب') || str_contains($val, 'كود') || str_contains($rawVal, 'code')) {
                $codeCol = $c;
            } elseif (str_contains($val, 'رقم الجلوس')) {
                // If there's a seat number column, use as secondary code
                if (!$codeCol) $codeCol = $c;
            } elseif (str_contains($val, 'اسم') || str_contains($rawVal, 'name')) {
                $nameCol = $c;
            }
        }

        if (!$nameCol) {
            $nameCol = 3; // Default fallback
        }

        // Now map Subjects
        for ($c = 1; $c <= $highestCol; $c++) {
            if ($c === $idCol || $c === $codeCol || $c === $nameCol) {
                continue;
            }

            $hVal = trim((string) $sheet->getCell([$c, $headerRow])->getValue());
            $subHVal = trim((string) $sheet->getCell([$c, $subHeaderRow])->getValue());

            // If header cell is empty (e.g. merged across 2 or 3 cols in Excel), inherit from previous column
            if ($hVal === '' && $c > 1) {
                for ($back = $c - 1; $back >= 1; $back--) {
                    $prevH = trim((string) $sheet->getCell([$back, $headerRow])->getValue());
                    if ($prevH !== '') {
                        $hVal = $prevH;
                        break;
                    }
                }
            }

            if ($hVal === '' || str_contains($hVal, 'المجموع') || str_contains($hVal, 'الرقم السري')) {
                continue;
            }

            // Match Subject using smart recognition
            $matchedSubject = $this->matchSubjectByHeader($hVal, $allSubjects);

            if ($matchedSubject) {
                $normSubH = $this->normalizeArabic($subHVal);
                $type = 'work';

                // Check if this sub-column is exam or coursework or total
                if (str_contains($normSubH, 'مج') || str_contains($normSubH, 'مجموع')) {
                    // Ignore the 'مج1' column, as it's a sum formula!
                    continue;
                } elseif (str_contains($normSubH, 'ن' . $term) || str_contains($normSubH, 'اختبار') || str_contains($normSubH, 'نهائي') || str_contains(strtolower($subHVal), 'exam')) {
                    $type = 'exam';
                } elseif (str_contains($normSubH, 'م' . $term) || str_contains($normSubH, 'اعمال') || str_contains(strtolower($subHVal), 'work')) {
                    $type = 'work';
                } else {
                    // Check if previous column was already work for this subject
                    if (isset($subjectColMap[$c - 1]) && $subjectColMap[$c - 1]['subject_id'] === $matchedSubject->id && $subjectColMap[$c - 1]['type'] === 'work') {
                        $type = 'exam';
                    } else {
                        $type = 'work';
                    }
                }

                $subjectColMap[$c] = [
                    'subject_id' => $matchedSubject->id,
                    'subject_name' => $matchedSubject->name_ar,
                    'type' => $type,
                ];
            }
        }

        if (empty($subjectColMap)) {
            return response()->json(['success' => false, 'message' => 'لم يتم التعرف على أي أعمدة مواد دراسية في الملف. تأكد من مطابقة أسماء المواد.'], 422);
        }

        // Fetch existing grades in DB for comparison
        $existingGrades = Grade::whereIn('student_id', $classStudents->pluck('id'))
            ->where('term', $term)
            ->where('is_control', false)
            ->get();

        $existingGradesIndex = [];
        foreach ($existingGrades as $eg) {
            $sid = $eg->student_id;
            $subid = $eg->subject_id;
            $m = (int) $eg->month;
            if ($m === 0) {
                if ($eg->final_exam !== null) {
                    $existingGradesIndex["{$sid}_{$subid}_exam"] = true;
                }
                if ($eg->coursework !== null) {
                    $existingGradesIndex["{$sid}_{$subid}_work"] = true;
                }
            } else {
                $existingGradesIndex["{$sid}_{$subid}_work"] = true;
            }
        }

        // Process Data Rows
        $dataStartRow = $subHeaderRow + 1;
        if ($subHeaderRow <= $highestRow) {
            $candidateName = $nameCol ? trim((string) $sheet->getCell([$nameCol, $subHeaderRow])->getValue()) : '';
            $candidateCode = $codeCol ? trim((string) $sheet->getCell([$codeCol, $subHeaderRow])->getValue()) : '';
            $candidateId = $idCol ? trim((string) $sheet->getCell([$idCol, $subHeaderRow])->getValue()) : '';
            $candidateNorm = $this->normalizeArabic($candidateName);

            $isKnownStudent = ($candidateId !== '' && is_numeric($candidateId) && isset($studentsById[(int)$candidateId]))
                || ($candidateCode !== '' && isset($studentsByCode[$candidateCode]))
                || ($candidateName !== '' && isset($studentsByNormName[$candidateNorm]));

            if ($isKnownStudent) {
                $dataStartRow = $subHeaderRow;
            }
        }

        $previewRows = [];
        $errors = [];
        $warnings = [];
        $totalGradesFound = 0;
        $newGradesCount = 0;
        $updateGradesCount = 0;
        $matchedStudentsCount = 0;
        $unmatchedRowsCount = 0;

        for ($r = $dataStartRow; $r <= $highestRow; $r++) {
            $rawId = $idCol ? trim((string) $sheet->getCell([$idCol, $r])->getValue()) : '';
            $rawCode = $codeCol ? trim((string) $sheet->getCell([$codeCol, $r])->getValue()) : '';
            $rawName = $nameCol ? trim((string) $sheet->getCell([$nameCol, $r])->getValue()) : '';

            // Check if row is completely empty
            if ($rawId === '' && $rawCode === '' && $rawName === '') {
                continue;
            }

            // Student Matching
            $student = null;
            if ($rawId !== '' && is_numeric($rawId) && isset($studentsById[(int)$rawId])) {
                $student = $studentsById[(int)$rawId];
            } elseif ($rawCode !== '' && isset($studentsByCode[$rawCode])) {
                $student = $studentsByCode[$rawCode];
            } elseif ($rawName !== '') {
                $normName = $this->normalizeArabic($rawName);
                [$student] = $this->matchStudentByName($normName, $studentsByNormName);
            }

            if (!$student) {
                if ($rawName !== '' && !$this->isLikelyFooterOrHeaderRow($rawName)) {
                    $unmatchedRowsCount++;
                    $warnings[] = "السطر {$r}: الطالب ({$rawName}) غير مسجل في هذه الشعبة بالنظام وتم تخطيه.";
                }
                continue;
            }

            $matchedStudentsCount++;
            $rowGrades = [];
            $rowHasError = false;

            foreach ($subjectColMap as $colIdx => $colInfo) {
                $subId = $colInfo['subject_id'];
                $type = $colInfo['type'];
                $cellVal = $sheet->getCell([$colIdx, $r])->getValue();

                if ($cellVal === null || trim((string)$cellVal) === '' || trim((string)$cellVal) === '-') {
                    continue; // Skip empty
                }

                if (!is_numeric($cellVal)) {
                    $errors[] = "السطر {$r} ({$student->name_ar}): قيمة غير رقمية '{$cellVal}' في مادة {$colInfo['subject_name']}.";
                    $rowHasError = true;
                    continue;
                }

                $numericVal = (float) $cellVal;
                $maxVal = ($type === 'work') ? 20.0 : 30.0;

                if ($numericVal < 0 || $numericVal > $maxVal) {
                    $errors[] = "السطر {$r} ({$student->name_ar}): الدرجة ({$numericVal}) في مادة {$colInfo['subject_name']} تتجاوز الحد المسموح (0 - {$maxVal}).";
                    $rowHasError = true;
                    continue;
                }

                // Check if existing
                $isUpdate = isset($existingGradesIndex["{$student->id}_{$subId}_{$type}"]);
                if ($isUpdate) {
                    $updateGradesCount++;
                } else {
                    $newGradesCount++;
                }
                $totalGradesFound++;

                if (!isset($rowGrades[$subId])) {
                    $rowGrades[$subId] = [
                        'subject_id' => $subId,
                        'subject_name' => $colInfo['subject_name'],
                        'work' => null,
                        'exam' => null,
                        'is_work_update' => false,
                        'is_exam_update' => false,
                    ];
                }

                if ($type === 'work') {
                    $rowGrades[$subId]['work'] = $numericVal;
                    $rowGrades[$subId]['is_work_update'] = $isUpdate;
                } else {
                    $rowGrades[$subId]['exam'] = $numericVal;
                    $rowGrades[$subId]['is_exam_update'] = $isUpdate;
                }
            }

            $previewRows[] = [
                'row_index' => $r,
                'student_id' => $student->id,
                'student_code' => $student->student_code,
                'student_name' => $student->name_ar,
                'status' => $rowHasError ? 'error' : 'ready',
                'grades' => array_values($rowGrades),
            ];
        }

        // Generate cache token for confirm step
        $importToken = Str::random(40);
        Cache::put("grade_import_{$importToken}", [
            'class_id' => $classId,
            'term' => $term,
            'rows' => $previewRows,
            'user_id' => $user->id,
        ], now()->addMinutes(45));

        // Group detected subjects for table header
        $detectedSubjects = [];
        foreach ($subjectColMap as $info) {
            $detectedSubjects[$info['subject_id']] = [
                'id' => $info['subject_id'],
                'name_ar' => $info['subject_name'],
            ];
        }

        return response()->json([
            'success' => true,
            'import_token' => $importToken,
            'summary' => [
                'total_rows_processed' => count($previewRows) + $unmatchedRowsCount,
                'matched_students' => $matchedStudentsCount,
                'unmatched_rows' => $unmatchedRowsCount,
                'total_grades' => $totalGradesFound,
                'new_grades' => $newGradesCount,
                'update_grades' => $updateGradesCount,
                'errors_count' => count($errors),
                'warnings_count' => count($warnings),
            ],
            'subjects' => array_values($detectedSubjects),
            'rows' => $previewRows,
            'errors' => $errors,
            'warnings' => $warnings,
        ]);
    }

    /**
     * تأكيد وحفظ الدرجات بعد المعاينة داخل Transaction آمن
     */
    public function confirmImport(Request $request)
    {
        $request->validate([
            'import_token' => 'required|string',
            'overwrite_existing' => 'required|boolean',
        ]);

        $user = $request->user();
        $token = $request->input('import_token');
        $overwriteExisting = (bool) $request->input('overwrite_existing');

        $cachedData = Cache::get("grade_import_{$token}");
        if (!$cachedData) {
            return response()->json(['success' => false, 'message' => 'انتهت صلاحية جلسة المعاينة، يرجى إعادة رفع الملف.'], 422);
        }

        $classId = (int) $cachedData['class_id'];
        $term = (int) $cachedData['term'];
        $rows = $cachedData['rows'];

        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scopedClassIds !== null && !in_array($classId, $scopedClassIds)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك باستيراد درجات لهذه الشعبة.'], 403);
        }

        $yearId = \App\Services\AcademicYearService::resolveId($request);
        $lockSvc = app(\App\Services\OperationLockService::class);
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $term, 'final', 0, $classId))) {
            return $lockResp;
        }

        $insertedCount = 0;
        $updatedCount = 0;
        $skippedCount = 0;

        DB::beginTransaction();
        try {
            foreach ($rows as $row) {
                if ($row['status'] === 'error') {
                    continue; // Skip any rows with errors
                }

                $studentId = $row['student_id'];

                foreach ($row['grades'] as $g) {
                    $subId = (int) $g['subject_id'];
                    $workVal = $g['work'] !== null ? (float)$g['work'] : null;
                    $examVal = $g['exam'] !== null ? (float)$g['exam'] : null;

                    // Process Final Exam and Coursework directly in month = 0 (strictly scoped by academic_year_id — AY-01)
                    if ($examVal !== null || $workVal !== null) {
                        $existingTermGrade = Grade::where([
                            'academic_year_id' => $yearId,
                            'student_id' => $studentId,
                            'subject_id' => $subId,
                            'term' => $term,
                            'month' => 0,
                            'is_control' => false,
                        ])->first();

                        if ($existingTermGrade && !$overwriteExisting) {
                            $skippedCount++;
                        } else {
                            $updateData = [
                                'homework' => 0,
                                'attendance' => 0,
                                'behavior' => 0,
                                'oral' => 0,
                                'written' => 0,
                            ];
                            if ($examVal !== null) {
                                $updateData['final_exam'] = $examVal;
                            }
                            if ($workVal !== null) {
                                $updateData['coursework'] = $workVal;
                            }

                            Grade::updateOrCreate(
                                [
                                    'academic_year_id' => $yearId,
                                    'student_id' => $studentId,
                                    'subject_id' => $subId,
                                    'term' => $term,
                                    'month' => 0,
                                    'is_control' => false,
                                ],
                                $updateData
                            );
                            if ($existingTermGrade) $updatedCount++; else $insertedCount++;
                        }
                    }
                }
            }

            DB::commit();

            // Clear cache token
            Cache::forget("grade_import_{$token}");

            return response()->json([
                'success' => true,
                'message' => 'تم استيراد وحفظ الدرجات بنجاح تام وبأمان كامل في قاعدة البيانات.',
                'stats' => [
                    'inserted' => $insertedCount,
                    'updated' => $updatedCount,
                    'skipped' => $skippedCount,
                ],
            ]);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'success' => false,
                'message' => 'حدث خطأ أثناء الحفظ، تم التراجع عن جميع التغييرات: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * WIZARD STEP 1: فحص الملف واكتشاف الشيتات المتاحة
     */
    public function inspectWorkbook(Request $request)
    {
        $request->validate([
            'file' => 'required|file|mimes:xlsx,xls',
            'class_id' => 'nullable|integer',
        ]);

        $user = $request->user();
        $classId = (int) $request->input('class_id');

        $file = $request->file('file');
        $token = Str::random(40);

        // Store file in storage/app/temp_imports
        $tempDir = storage_path('app/temp_imports');
        if (!is_dir($tempDir)) {
            mkdir($tempDir, 0755, true);
        }
        $ext = $file->getClientOriginalExtension() ?: 'xlsx';
        $tempFilename = "{$token}.{$ext}";
        $fullPath = "{$tempDir}/{$tempFilename}";
        copy($file->getRealPath(), $fullPath);

        try {
            $reader = IOFactory::createReaderForFile($fullPath);
            $sheetNames = $reader->listWorksheetNames($fullPath);
        } catch (\Exception $e) {
            @unlink($fullPath);
            return response()->json(['success' => false, 'message' => 'تعذر قراءة ملف الإكسل: ' . $e->getMessage()], 422);
        }

        $recommendedSheet = null;
        if ($classId) {
            $schoolClass = SchoolClass::find($classId);
            if ($schoolClass) {
                $gClean = $this->normalizeArabic($schoolClass->grade_ar);
                $sClean = $this->normalizeArabic($schoolClass->section_ar);

                foreach ($sheetNames as $shName) {
                    $tClean = $this->normalizeArabic($shName);
                    if ($sClean !== '' && str_contains($tClean, $sClean)) {
                        foreach (['اول', 'ثاني', 'ثالث', 'رابع', 'خامس', 'سادس', 'سابع', 'ثامن', 'تاسع', 'عاشر', 'تمهيدي'] as $lvl) {
                            if (str_contains($gClean, $lvl) && str_contains($tClean, $lvl)) {
                                $recommendedSheet = $shName;
                                break 2;
                            }
                        }
                    }
                }
            }
        }

        // For monthly multi-sheet workbooks (e.g. 'بيانات', 'استمارات', 'ورقة3'), prefer 'بيانات'
        if (!$recommendedSheet && !empty($sheetNames)) {
            foreach ($sheetNames as $shName) {
                $tClean = $this->normalizeArabic($shName);
                if ($tClean === 'بيانات' || str_contains($tClean, 'بيانات') || str_contains($tClean, 'رصد')) {
                    $recommendedSheet = $shName;
                    break;
                }
            }
        }

        if (!$recommendedSheet && !empty($sheetNames)) {
            $recommendedSheet = $sheetNames[0];
        }

        // Cache file metadata for 60 minutes
        Cache::put("excel_wizard_{$token}", [
            'path' => $fullPath,
            'original_name' => $file->getClientOriginalName(),
            'sheets' => $sheetNames,
            'user_id' => $user->id,
        ], now()->addMinutes(60));

        return response()->json([
            'success' => true,
            'file_token' => $token,
            'filename' => $file->getClientOriginalName(),
            'sheets' => $sheetNames,
            'recommended_sheet' => $recommendedSheet,
        ]);
    }

    /**
     * WIZARD STEP 2: اكتشاف نوع القالب وترويسات الأعمدة واقتراح مطابقة المواد
     */
    public function mapColumns(Request $request)
    {
        $request->validate([
            'file_token' => 'required|string',
            'sheet_name' => 'required|string',
            'class_id' => 'required|integer',
            'term' => 'required|in:1,2',
            'template_type' => 'nullable|in:auto,final,monthly',
        ]);

        $token = $request->input('file_token');
        $sheetName = $request->input('sheet_name');
        $classId = (int) $request->input('class_id');
        $term = (int) $request->input('term');
        $requestedType = $request->input('template_type', 'auto') ?: 'auto';

        $fileData = Cache::get("excel_wizard_{$token}");
        if (!$fileData || !file_exists($fileData['path'])) {
            return response()->json(['success' => false, 'message' => 'انتهت صلاحية الملف المؤقت، يرجى إعادة رفعه.'], 422);
        }

        $filePath = $fileData['path'];

        try {
            $reader = IOFactory::createReaderForFile($filePath);
            $reader->setReadDataOnly(true);
            $reader->setLoadSheetsOnly([$sheetName]);
            $spreadsheet = $reader->load($filePath);
            $sheet = $spreadsheet->getActiveSheet();
        } catch (\Exception $e) {
            return response()->json(['success' => false, 'message' => 'تعذر قراءة الورقة المختارة: ' . $e->getMessage()], 422);
        }

        $highestRow = $sheet->getHighestRow();
        $highestCol = Coordinate::columnIndexFromString($sheet->getHighestColumn());
        $yearId = AcademicYearService::resolveId($request);

        $schoolClass = SchoolClass::find($classId);
        $isMinisterial = GradeController::isMinisterialGrade($schoolClass?->grade_ar ?? $schoolClass?->name ?? '');
        $finalExamMax = $isMinisterial ? 80 : 30;

        // Fetch subjects and class assignments
        $assignments = SubjectClassificationService::resolveClassAssignments($classId, $yearId);
        $assignmentsBySubId = $assignments->keyBy('subject_id');
        $assignedSubjectIds = TeacherSubject::forAcademicYear($yearId)
            ->where('class_id', $classId)
            ->pluck('subject_id')
            ->unique()
            ->toArray();

        $allSubjects = Subject::orderBy('name_ar')->get();
        $availableSubjects = $allSubjects->map(function ($sub) use ($assignedSubjectIds, $assignmentsBySubId) {
            $assign = $assignmentsBySubId->get($sub->id);
            $subType = $assign['subject_type'] ?? SubjectClassificationService::normalizeType($sub->default_type);
            return [
                'id' => $sub->id,
                'name_ar' => $sub->name_ar,
                'name_en' => $sub->name_en,
                'is_assigned' => in_array($sub->id, $assignedSubjectIds),
                'is_descriptive' => $subType === Subject::TYPE_DESCRIPTIVE,
            ];
        });

        // Detect workbook structure (monthly vs final)
        $structure = $this->detectWorkbookStructure($sheet, $highestRow, $highestCol, $term, $allSubjects, $requestedType);
        $templateType = $structure['template_type'];
        $headerRow = $structure['header_row'];
        $subHeaderRow = $structure['sub_header_row'];
        $dataStartRow = $structure['data_start_row'];

        if (!$headerRow) {
            return response()->json(['success' => false, 'message' => 'لم يتم العثور على ترويسة الأسماء في هذه الورقة.'], 422);
        }

        // Identify ID, Code, Name, Class, Month columns
        $meta = $this->identifyMetaColumns($sheet, $headerRow, $subHeaderRow, $highestCol, $dataStartRow);
        $idCol = $meta['id_col'];
        $codeCol = $meta['code_col'];
        $nameCol = $meta['name_col'];
        $classCol = $meta['class_col'];
        $monthCol = $meta['month_col'];

        $skipCols = array_filter([$idCol, $codeCol, $nameCol, $classCol, $monthCol]);

        $detectedSubjectMappings = [];

        if ($templateType === 'monthly') {
            $groupMap = [];
            for ($c = 1; $c <= $highestCol; $c++) {
                if (in_array($c, $skipCols, true)) continue;

                $subHVal = trim((string) $sheet->getCell([$c, $subHeaderRow])->getValue());
                $component = $this->matchMonthlyComponent($subHVal);
                if (!$component) continue;

                if ($headerRow === $subHeaderRow) {
                    $hVal = trim((string) $sheet->getTitle()) ?: 'مادة الكشف';
                    $groupKey = 'single';
                } else {
                    $groupCol = $c;
                    $hVal = trim((string) $sheet->getCell([$c, $headerRow])->getValue());
                    if ($hVal === '' && $c > 1) {
                        for ($back = $c - 1; $back >= 1; $back--) {
                            if (in_array($back, $skipCols, true)) break;
                            $prevH = trim((string) $sheet->getCell([$back, $headerRow])->getValue());
                            if ($prevH !== '') {
                                $hVal = $prevH;
                                $groupCol = $back;
                                break;
                            }
                        }
                    }
                    if ($hVal === '' || $this->isIgnoredHeaderColumn($hVal)) continue;
                    $groupKey = 'col_' . $groupCol;
                }

                if (!isset($groupMap[$groupKey])) {
                    $matchedSub = $this->matchSubjectByHeader($hVal, $allSubjects);
                    $assign = $matchedSub ? $assignmentsBySubId->get($matchedSub->id) : null;
                    $subType = $matchedSub
                        ? ($assign['subject_type'] ?? SubjectClassificationService::normalizeType($matchedSub->default_type))
                        : Subject::TYPE_BASIC;
                    $isDescriptive = ($subType === Subject::TYPE_DESCRIPTIVE);

                    $groupMap[$groupKey] = [
                        'mapping_key' => $groupKey,
                        'subject_id' => $matchedSub?->id,
                        'subject_name' => $matchedSub ? $matchedSub->name_ar : $hVal,
                        'header_text' => $hVal,
                        'is_matched_subject' => $matchedSub !== null,
                        'is_descriptive' => $isDescriptive,
                        'is_included' => $matchedSub !== null && !$isDescriptive,
                        'homework_col' => null,
                        'attendance_col' => null,
                        'behavior_col' => null,
                        'oral_col' => null,
                        'written_col' => null,
                        'work_col' => null,
                        'exam_col' => null,
                    ];
                }

                if (!$groupMap[$groupKey]["{$component}_col"]) {
                    $groupMap[$groupKey]["{$component}_col"] = $c;
                }
            }
            $detectedSubjectMappings = array_values($groupMap);
        } else {
            // End-of-term (final) 2-column detection
            $bySubjectId = [];
            for ($c = 1; $c <= $highestCol; $c++) {
                if (in_array($c, $skipCols, true)) continue;

                $hVal = trim((string) $sheet->getCell([$c, $headerRow])->getValue());
                $subHVal = trim((string) $sheet->getCell([$c, $subHeaderRow])->getValue());

                if ($hVal === '' && $c > 1) {
                    for ($back = $c - 1; $back >= 1; $back--) {
                        if (in_array($back, $skipCols, true)) break;
                        $prevH = trim((string) $sheet->getCell([$back, $headerRow])->getValue());
                        if ($prevH !== '') { $hVal = $prevH; break; }
                    }
                }

                if ($hVal === '' || $this->isIgnoredHeaderColumn($hVal)) continue;

                $matchedSub = $this->matchSubjectByHeader($hVal, $allSubjects);
                if ($matchedSub) {
                    $subId = $matchedSub->id;
                    $normSubH = $this->normalizeArabic($subHVal);

                    if (str_contains($normSubH, 'مج') || str_contains($normSubH, 'مجموع')) {
                        continue; // Skip formula sum column
                    }

                    $type = 'work';
                    if (str_contains($normSubH, 'ن' . $term) || str_contains($normSubH, 'اختبار') || str_contains($normSubH, 'نهائي') || str_contains(strtolower($subHVal), 'exam')) {
                        $type = 'exam';
                    } elseif (str_contains($normSubH, 'م' . $term) || str_contains($normSubH, 'اعمال') || str_contains(strtolower($subHVal), 'work')) {
                        $type = 'work';
                    } else {
                        if (isset($bySubjectId[$subId]['work_col']) && !isset($bySubjectId[$subId]['exam_col'])) {
                            $type = 'exam';
                        } else {
                            $type = 'work';
                        }
                    }

                    if (!isset($bySubjectId[$subId])) {
                        $bySubjectId[$subId] = [
                            'mapping_key' => 'sub_' . $subId,
                            'subject_id' => $subId,
                            'subject_name' => $matchedSub->name_ar,
                            'work_col' => null,
                            'exam_col' => null,
                            'homework_col' => null,
                            'attendance_col' => null,
                            'behavior_col' => null,
                            'oral_col' => null,
                            'written_col' => null,
                            'header_text' => $hVal,
                            'is_matched_subject' => true,
                            'is_descriptive' => false,
                            'is_included' => true,
                        ];
                    }

                    if ($type === 'work' && !$bySubjectId[$subId]['work_col']) {
                        $bySubjectId[$subId]['work_col'] = $c;
                    } elseif ($type === 'exam' && !$bySubjectId[$subId]['exam_col']) {
                        $bySubjectId[$subId]['exam_col'] = $c;
                    }
                }
            }
            $detectedSubjectMappings = array_values($bySubjectId);
        }

        // Get up to 3 sample preview rows
        $sampleRows = [];
        for ($r = $dataStartRow; $r <= min($dataStartRow + 8, $highestRow) && count($sampleRows) < 3; $r++) {
            $nameVal = trim((string) $this->readCellValue($sheet, $nameCol, $r));
            if ($nameVal === '' || $this->isLikelyFooterOrHeaderRow($nameVal)) continue;

            $rowSample = [
                'excel_name' => $nameVal,
                'excel_code' => $codeCol ? trim((string) $this->readCellValue($sheet, $codeCol, $r)) : '',
                'cells' => [],
            ];
            foreach ($detectedSubjectMappings as $subMap) {
                $cellKey = $subMap['mapping_key'] ?? (string) $subMap['subject_id'];
                if ($templateType === 'monthly') {
                    $hw = $subMap['homework_col'] ? $this->readCellValue($sheet, (int)$subMap['homework_col'], $r) : null;
                    $att = $subMap['attendance_col'] ? $this->readCellValue($sheet, (int)$subMap['attendance_col'], $r) : null;
                    $beh = $subMap['behavior_col'] ? $this->readCellValue($sheet, (int)$subMap['behavior_col'], $r) : null;
                    $oral = $subMap['oral_col'] ? $this->readCellValue($sheet, (int)$subMap['oral_col'], $r) : null;
                    $wrt = $subMap['written_col'] ? $this->readCellValue($sheet, (int)$subMap['written_col'], $r) : null;
                    $hasAny = $hw !== null || $att !== null || $beh !== null || $oral !== null || $wrt !== null;
                    $tot = $hasAny ? ((is_numeric($hw) ? (float)$hw : 0) + (is_numeric($att) ? (float)$att : 0) + (is_numeric($beh) ? (float)$beh : 0) + (is_numeric($oral) ? (float)$oral : 0) + (is_numeric($wrt) ? (float)$wrt : 0)) : null;

                    $cellData = [
                        'homework' => $hw,
                        'attendance' => $att,
                        'behavior' => $beh,
                        'oral' => $oral,
                        'written' => $wrt,
                        'total' => $tot,
                    ];
                    $rowSample['cells'][$cellKey] = $cellData;
                    if ($subMap['subject_id']) {
                        $rowSample['cells'][$subMap['subject_id']] = $cellData;
                    }
                } else {
                    $w = $subMap['work_col'] ? $this->readCellValue($sheet, (int)$subMap['work_col'], $r) : null;
                    $e = $subMap['exam_col'] ? $this->readCellValue($sheet, (int)$subMap['exam_col'], $r) : null;
                    $cellData = ['work' => $w, 'exam' => $e];
                    $rowSample['cells'][$cellKey] = $cellData;
                    if ($subMap['subject_id']) {
                        $rowSample['cells'][$subMap['subject_id']] = $cellData;
                    }
                }
            }
            $sampleRows[] = $rowSample;
        }

        return response()->json([
            'success' => true,
            'template_type' => $templateType,
            'final_exam_max' => $finalExamMax,
            'header_row' => $headerRow,
            'sub_header_row' => $subHeaderRow,
            'data_start_row' => $dataStartRow,
            'name_col' => $nameCol,
            'code_col' => $codeCol,
            'id_col' => $idCol,
            'detected_class_label' => $meta['detected_class_label'],
            'detected_month_name' => $meta['detected_month_name'],
            'mappings' => $detectedSubjectMappings,
            'available_subjects' => $availableSubjects,
            'sample_rows' => $sampleRows,
        ]);
    }

    /**
     * WIZARD STEP 3: محرك تسوية الطلاب والمطابقة الذكية اللحظية
     */
    public function reconcileData(Request $request)
    {
        $request->validate([
            'file_token' => 'required|string',
            'sheet_name' => 'required|string',
            'class_id' => 'required|integer',
            'term' => 'required|in:1,2',
            'template_type' => 'nullable|in:final,monthly',
            'month' => 'nullable|integer|in:0,1,2,3',
            'mappings' => 'required|array',
            'name_col' => 'required|integer',
            'code_col' => 'nullable|integer',
            'id_col' => 'nullable|integer',
            'header_row' => 'nullable|integer',
            'sub_header_row' => 'nullable|integer',
            'data_start_row' => 'nullable|integer',
        ]);

        $token = $request->input('file_token');
        $sheetName = $request->input('sheet_name');
        $classId = (int) $request->input('class_id');
        $term = (int) $request->input('term');
        $templateType = $request->input('template_type', 'final') ?: 'final';
        $month = (int) $request->input('month', $templateType === 'monthly' ? 1 : 0);
        if ($templateType === 'monthly' && !in_array($month, [1, 2, 3], true)) {
            $month = 1;
        }

        $mappings = $request->input('mappings');
        $nameCol = (int) $request->input('name_col');
        $codeCol = $request->input('code_col') ? (int) $request->input('code_col') : null;
        $idCol = $request->input('id_col') ? (int) $request->input('id_col') : null;

        $fileData = Cache::get("excel_wizard_{$token}");
        if (!$fileData || !file_exists($fileData['path'])) {
            return response()->json(['success' => false, 'message' => 'انتهت صلاحية الملف المؤقت، يرجى إعادة رفعه.'], 422);
        }

        $filePath = $fileData['path'];

        try {
            $reader = IOFactory::createReaderForFile($filePath);
            $reader->setReadDataOnly(true);
            $reader->setLoadSheetsOnly([$sheetName]);
            $spreadsheet = $reader->load($filePath);
            $sheet = $spreadsheet->getActiveSheet();
        } catch (\Exception $e) {
            return response()->json(['success' => false, 'message' => 'تعذر قراءة الورقة المختارة: ' . $e->getMessage()], 422);
        }

        $yearId = AcademicYearService::resolveId($request);
        $schoolClass = SchoolClass::find($classId);
        $isMinisterial = GradeController::isMinisterialGrade($schoolClass?->grade_ar ?? $schoolClass?->name ?? '');
        $finalExamMax = $isMinisterial ? 80.0 : 30.0;

        // Fetch students in class for the academic year
        $classStudents = $this->getClassStudentsForYear($classId, $yearId);

        $studentsById = $classStudents->keyBy('id');
        $studentsByCode = $classStudents->keyBy('student_code');
        $studentsByNormName = [];
        foreach ($classStudents as $s) {
            $studentsByNormName[$this->normalizeArabic($s->name_ar)] = $s;
        }

        // Fetch existing grades in DB for comparison (scoped by academic_year_id)
        $existingQuery = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $classStudents->pluck('id'))
            ->where('term', $term)
            ->where('is_control', false);
        if ($templateType === 'monthly') {
            $existingQuery->where('month', $month);
        }
        $existingGrades = $existingQuery->get();

        $existingGradesIndex = [];
        foreach ($existingGrades as $eg) {
            $sid = $eg->student_id;
            $subid = $eg->subject_id;
            $m = (int) $eg->month;
            if ($templateType === 'monthly') {
                if ($m === $month) {
                    $existingGradesIndex["{$sid}_{$subid}_monthly"] = true;
                }
            } else {
                if ($m === 0) {
                    if ($eg->final_exam !== null) {
                        $existingGradesIndex["{$sid}_{$subid}_exam"] = true;
                    }
                    if ($eg->coursework !== null) {
                        $existingGradesIndex["{$sid}_{$subid}_work"] = true;
                    }
                } else {
                    $existingGradesIndex["{$sid}_{$subid}_work"] = true;
                }
            }
        }

        // Filter active mappings (must be included and linked to a valid subject_id)
        $activeMappings = array_values(array_filter(
            $mappings,
            fn($m) => !empty($m['is_included']) && !empty($m['subject_id'])
        ));

        // Determine data start row cleanly for both above-subject and below-subject subheaders
        $headerRow = (int) $request->input('header_row', 7);
        $subHeaderRow = (int) $request->input('sub_header_row', $headerRow + 1);
        $highestRow = $sheet->getHighestRow();

        if ($request->filled('data_start_row')) {
            $dataStartRow = (int) $request->input('data_start_row');
        } else {
            $dataStartRow = max($headerRow, $subHeaderRow) + 1;
            $probeRow = $headerRow + 1;
            if ($probeRow < $dataStartRow && $probeRow <= $highestRow) {
                $candidateName = $nameCol ? trim((string) $this->readCellValue($sheet, $nameCol, $probeRow)) : '';
                $candidateCode = $codeCol ? trim((string) $this->readCellValue($sheet, $codeCol, $probeRow)) : '';
                $candidateId = $idCol ? trim((string) $this->readCellValue($sheet, $idCol, $probeRow)) : '';
                $candidateNorm = $this->normalizeArabic($candidateName);

                $isKnownStudent = ($candidateId !== '' && is_numeric($candidateId) && isset($studentsById[(int)$candidateId]))
                    || ($candidateCode !== '' && isset($studentsByCode[$candidateCode]))
                    || ($candidateName !== '' && isset($studentsByNormName[$candidateNorm]));

                $isSubHeader = $this->isLikelyFooterOrHeaderRow($candidateName)
                    || in_array(strtolower($candidateName), ['student name', 'name', 'code', 'id'], true)
                    || str_contains($candidateNorm, 'اعمال')
                    || str_contains($candidateNorm, 'اختبار')
                    || str_contains($candidateNorm, 'مخفي');

                if ($isKnownStudent || !$isSubHeader) {
                    $dataStartRow = $probeRow;
                }
            }
        }

        $reconciledRows = [];
        $matchedSystemStudentIds = [];
        $totalGradesFound = 0;

        for ($r = $dataStartRow; $r <= $highestRow; $r++) {
            $rawId = $idCol ? trim((string) $this->readCellValue($sheet, $idCol, $r)) : '';
            $rawCode = $codeCol ? trim((string) $this->readCellValue($sheet, $codeCol, $r)) : '';
            $rawName = $nameCol ? trim((string) $this->readCellValue($sheet, $nameCol, $r)) : '';

            if ($rawId === '' && $rawCode === '' && $rawName === '') continue;

            $normRawName = $this->normalizeArabic($rawName);

            // Student Entity Resolution (TRY MATCHING FIRST)
            $matchedStudent = null;
            $confidence = 'none';

            if ($rawId !== '' && is_numeric($rawId) && isset($studentsById[(int)$rawId])) {
                $matchedStudent = $studentsById[(int)$rawId];
                $confidence = 'exact';
            } elseif ($rawCode !== '' && isset($studentsByCode[$rawCode])) {
                $matchedStudent = $studentsByCode[$rawCode];
                $confidence = 'exact';
            } elseif ($rawName !== '') {
                [$matchedStudent, $confidence] = $this->matchStudentByName($normRawName, $studentsByNormName);
            }

            // Only if NOT matched, check if it's a footer row or repeated header
            if (!$matchedStudent && $this->isLikelyFooterOrHeaderRow($rawName)) {
                continue;
            }

            if ($matchedStudent) {
                $matchedSystemStudentIds[$matchedStudent->id] = true;
            }

            // Extract grades for this row
            $rowGrades = [];
            foreach ($activeMappings as $m) {
                $subId = (int) $m['subject_id'];

                if ($templateType === 'monthly') {
                    $compData = [];
                    $compErrors = [];
                    $hasAnyVal = false;
                    $rowSum = 0.0;

                    foreach (self::MONTHLY_COMPONENT_MAX as $compKey => $compMax) {
                        $colKey = "{$compKey}_col";
                        $colIdx = !empty($m[$colKey]) ? (int) $m[$colKey] : null;
                        $rawCell = $colIdx ? $this->readCellValue($sheet, $colIdx, $r) : null;

                        if ($rawCell === null || trim((string)$rawCell) === '' || trim((string)$rawCell) === '-') {
                            $compData[$compKey] = null;
                            $compErrors["{$compKey}_error"] = null;
                        } elseif (!is_numeric($rawCell)) {
                            $compData[$compKey] = null;
                            $compErrors["{$compKey}_error"] = 'قيمة غير رقمية';
                        } else {
                            $numVal = (float) $rawCell;
                            $compData[$compKey] = $numVal;
                            $hasAnyVal = true;
                            $rowSum += $numVal;
                            $compErrors["{$compKey}_error"] = ($numVal < 0 || $numVal > $compMax)
                                ? "يجب أن تكون الدرجة بين 0 و {$compMax}"
                                : null;
                        }
                    }

                    if ($hasAnyVal) {
                        $totalGradesFound++;
                    }

                    $isMonthlyUpdate = ($matchedStudent && isset($existingGradesIndex["{$matchedStudent->id}_{$subId}_monthly"]));

                    $rowGrades[$subId] = array_merge([
                        'subject_id' => $subId,
                        'subject_name' => $m['subject_name'],
                        'total' => $hasAnyVal ? round($rowSum, 2) : null,
                        'is_monthly_update' => $isMonthlyUpdate,
                    ], $compData, $compErrors);
                } else {
                    $wCol = !empty($m['work_col']) ? (int) $m['work_col'] : null;
                    $eCol = !empty($m['exam_col']) ? (int) $m['exam_col'] : null;

                    $wVal = $wCol ? $this->readCellValue($sheet, $wCol, $r) : null;
                    $eVal = $eCol ? $this->readCellValue($sheet, $eCol, $r) : null;

                    $numWork = is_numeric($wVal) ? (float)$wVal : null;
                    $numExam = is_numeric($eVal) ? (float)$eVal : null;

                    if ($numWork !== null || $numExam !== null) {
                        $totalGradesFound++;
                    }

                    $isWorkUpdate = ($matchedStudent && isset($existingGradesIndex["{$matchedStudent->id}_{$subId}_work"]));
                    $isExamUpdate = ($matchedStudent && isset($existingGradesIndex["{$matchedStudent->id}_{$subId}_exam"]));

                    $rowGrades[$subId] = [
                        'subject_id' => $subId,
                        'subject_name' => $m['subject_name'],
                        'work' => $numWork,
                        'exam' => $numExam,
                        'is_work_update' => $isWorkUpdate,
                        'is_exam_update' => $isExamUpdate,
                        'work_error' => ($numWork !== null && ($numWork < 0 || $numWork > 20)) ? 'يجب أن تكون الدرجة بين 0 و 20' : null,
                        'exam_error' => ($numExam !== null && ($numExam < 0 || $numExam > $finalExamMax)) ? "يجب أن تكون الدرجة بين 0 و {$finalExamMax}" : null,
                    ];
                }
            }

            $reconciledRows[] = [
                'row_id' => $r,
                'excel_name' => $rawName,
                'excel_code' => $rawCode,
                'matched_student' => $matchedStudent ? [
                    'id' => $matchedStudent->id,
                    'student_code' => $matchedStudent->student_code,
                    'name_ar' => $matchedStudent->name_ar,
                ] : null,
                'match_confidence' => $confidence,
                'is_included' => $matchedStudent !== null,
                'grades' => $rowGrades,
            ];
        }

        // Identify Missing Students in Class
        $missingStudents = [];
        foreach ($classStudents as $s) {
            if (!isset($matchedSystemStudentIds[$s->id])) {
                $missingStudents[] = [
                    'id' => $s->id,
                    'student_code' => $s->student_code,
                    'name_ar' => $s->name_ar,
                ];
            }
        }

        $allClassStudentsSimple = $classStudents->map(function ($s) {
            return [
                'id' => $s->id,
                'student_code' => $s->student_code,
                'name_ar' => $s->name_ar,
            ];
        })->values();

        $reconToken = Str::random(40);
        Cache::put("grade_recon_{$reconToken}", [
            'class_id' => $classId,
            'term' => $term,
            'template_type' => $templateType,
            'month' => $templateType === 'monthly' ? $month : 0,
            'rows' => $reconciledRows,
        ], now()->addMinutes(45));

        return response()->json([
            'success' => true,
            'template_type' => $templateType,
            'month' => $templateType === 'monthly' ? $month : 0,
            'final_exam_max' => $finalExamMax,
            'reconciliation_token' => $reconToken,
            'summary' => [
                'total_rows' => count($reconciledRows),
                'matched_count' => count(array_filter($reconciledRows, fn($r) => $r['matched_student'] !== null)),
                'unmatched_count' => count(array_filter($reconciledRows, fn($r) => $r['matched_student'] === null)),
                'missing_students_count' => count($missingStudents),
                'total_grades' => $totalGradesFound,
            ],
            'rows' => $reconciledRows,
            'missing_students' => $missingStudents,
            'all_class_students' => $allClassStudentsSimple,
            'active_subjects' => $activeMappings,
        ]);
    }

    /**
     * WIZARD STEP 4: الاعتماد والحفظ النهائي للدرجات بعد التسوية والتعديل
     */
    public function commitReconciliation(Request $request)
    {
        $request->validate([
            'class_id' => 'required|integer',
            'term' => 'required|in:1,2',
            'template_type' => 'nullable|in:final,monthly',
            'month' => 'nullable|integer|in:0,1,2,3',
            'overwrite_existing' => 'required|boolean',
            'rows' => 'required|array',
        ]);

        $user = $request->user();
        $classId = (int) $request->input('class_id');
        $term = (int) $request->input('term');
        $templateType = $request->input('template_type', 'final') ?: 'final';
        $monthVal = $templateType === 'monthly' ? (int) $request->input('month', 0) : 0;
        $overwriteExisting = (bool) $request->input('overwrite_existing');
        $rows = $request->input('rows');

        if ($templateType === 'monthly' && !in_array($monthVal, [1, 2, 3], true)) {
            return response()->json([
                'success' => false,
                'message' => 'يرجى تحديد المحصلة الشهرية المستهدفة (الأولى أو الثانية أو الثالثة).',
            ], 422);
        }

        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scopedClassIds !== null && !in_array($classId, $scopedClassIds)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك باستيراد درجات لهذه الشعبة.'], 403);
        }

        // Validate uniqueness of matched student IDs to prevent duplicate collisions
        $assignedIds = [];
        foreach ($rows as $row) {
            if (!empty($row['is_included']) && !empty($row['matched_student']['id'])) {
                $sid = (int) $row['matched_student']['id'];
                if (isset($assignedIds[$sid])) {
                    $dupName = $row['matched_student']['name_ar'] ?? "ID {$sid}";
                    return response()->json([
                        'success' => false,
                        'message' => "تم ربط الطالب ({$dupName}) بأكثر من سطر واحد في الكشف. يرجى إزالة التكرار قبل الحفظ.",
                    ], 422);
                }
                $assignedIds[$sid] = true;
            }
        }

        $yearId = AcademicYearService::resolveId($request);
        $lockSvc = app(OperationLockService::class);
        $scopeType = $templateType === 'monthly' ? 'month' : 'final';
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $term, $scopeType, $monthVal, $classId))) {
            return $lockResp;
        }

        $assignmentsBySubId = SubjectClassificationService::resolveClassAssignments($classId, $yearId)->keyBy('subject_id');

        $insertedCount = 0;
        $updatedCount = 0;
        $skippedCount = 0;
        $savedStudentsCount = 0;

        DB::beginTransaction();
        try {
            foreach ($rows as $row) {
                if (empty($row['is_included']) || empty($row['matched_student']['id'])) {
                    continue; // Skip excluded or unlinked rows
                }

                $studentId = (int) $row['matched_student']['id'];
                $savedStudentsCount++;

                foreach ($row['grades'] ?? [] as $subIdKey => $g) {
                    $subId = (int) ($g['subject_id'] ?? $subIdKey);
                    if ($subId <= 0) continue;

                    if ($templateType === 'monthly') {
                        $assign = $assignmentsBySubId->get($subId);
                        if (($assign['subject_type'] ?? 'basic') === Subject::TYPE_DESCRIPTIVE) {
                            $skippedCount++;
                            continue;
                        }

                        $components = [];
                        $hasAny = false;
                        foreach (self::MONTHLY_COMPONENT_MAX as $compKey => $compMax) {
                            $raw = $g[$compKey] ?? null;
                            if ($raw !== null && $raw !== '') {
                                if (!is_numeric($raw) || (float)$raw < 0 || (float)$raw > $compMax) {
                                    throw new \InvalidArgumentException("قيمة غير صالحة لحقل {$compKey} (الحد المسموح 0 - {$compMax}).");
                                }
                                $components[$compKey] = (float) $raw;
                                $hasAny = true;
                            } else {
                                $components[$compKey] = 0.0;
                            }
                        }

                        if (!$hasAny) {
                            continue;
                        }

                        $existingMonthlyGrade = Grade::where([
                            'academic_year_id' => $yearId,
                            'student_id' => $studentId,
                            'subject_id' => $subId,
                            'term' => $term,
                            'month' => $monthVal,
                            'is_control' => false,
                        ])->first();

                        if ($existingMonthlyGrade && !$overwriteExisting) {
                            $skippedCount++;
                        } else {
                            Grade::updateOrCreate(
                                [
                                    'academic_year_id' => $yearId,
                                    'student_id' => $studentId,
                                    'subject_id' => $subId,
                                    'term' => $term,
                                    'month' => $monthVal,
                                    'is_control' => false,
                                ],
                                $components
                            );
                            if ($existingMonthlyGrade) $updatedCount++; else $insertedCount++;
                        }
                    } else {
                        $workVal = (isset($g['work']) && $g['work'] !== null && $g['work'] !== '') ? (float)$g['work'] : null;
                        $examVal = (isset($g['exam']) && $g['exam'] !== null && $g['exam'] !== '') ? (float)$g['exam'] : null;

                        // Process Final Exam and Coursework directly in month = 0 (strictly scoped by academic_year_id — AY-01)
                        if ($examVal !== null || $workVal !== null) {
                            $existingTermGrade = Grade::where([
                                'academic_year_id' => $yearId,
                                'student_id' => $studentId,
                                'subject_id' => $subId,
                                'term' => $term,
                                'month' => 0,
                                'is_control' => false,
                            ])->first();

                            if ($existingTermGrade && !$overwriteExisting) {
                                $skippedCount++;
                            } else {
                                $updateData = [
                                    'homework' => 0,
                                    'attendance' => 0,
                                    'behavior' => 0,
                                    'oral' => 0,
                                    'written' => 0,
                                ];
                                if ($examVal !== null) {
                                    $updateData['final_exam'] = $examVal;
                                }
                                if ($workVal !== null) {
                                    $updateData['coursework'] = $workVal;
                                }

                                Grade::updateOrCreate(
                                    [
                                        'academic_year_id' => $yearId,
                                        'student_id' => $studentId,
                                        'subject_id' => $subId,
                                        'term' => $term,
                                        'month' => 0,
                                        'is_control' => false,
                                    ],
                                    $updateData
                                );
                                if ($existingTermGrade) $updatedCount++; else $insertedCount++;
                            }
                        }
                    }
                }
            }

            DB::commit();

            return response()->json([
                'success' => true,
                'message' => 'تم استيراد وحفظ الدرجات بنجاح تام وفق التسوية المعتمدة.',
                'stats' => [
                    'students_count' => $savedStudentsCount,
                    'inserted' => $insertedCount,
                    'updated' => $updatedCount,
                    'skipped' => $skippedCount,
                ],
            ]);
        } catch (\InvalidArgumentException $e) {
            DB::rollBack();
            return response()->json([
                'success' => false,
                'message' => $e->getMessage(),
            ], 422);
        } catch (\Exception $e) {
            DB::rollBack();
            return response()->json([
                'success' => false,
                'message' => 'حدث خطأ أثناء الحفظ، تم التراجع عن جميع التغييرات: ' . $e->getMessage(),
            ], 500);
        }
    }
}
