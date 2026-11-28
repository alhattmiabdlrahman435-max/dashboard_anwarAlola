<?php

namespace App\Services;

use App\Http\Controllers\Api\GradeController;
use App\Models\Grade;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\StudentEnrollment;
use Illuminate\Support\Collection;

/**
 * Top 5 Students (الأوائل) extraction service implementing Appendix 3 rules:
 * - Boys branch:
 *     * KG (تمهيدي) through Grade 6 (سادس): Top 5 per section
 *     * Grade 7 (سابع) through Grade 12 (ثالث ثانوي): Top 5 per grade across all boys sections combined
 * - Girls branch:
 *     * KG (تمهيدي): Top 5 per section
 *     * Grade 1 (أول), Grade 2 (ثاني), Grade 10 (عاشر): Top 5 per grade across all girls sections combined
 *     * Grade 3 (ثالث) through Grade 9 (تاسع), Grade 11 (ثاني ثانوي), Grade 12 (ثالث ثانوي): Top 5 per section
 * - Ranking: Dense Ranking (1, 2, 2, 3) descending by total, tie-broken strictly alphabetically (never by ID).
 * - Ties at 5th position: All students tied with the 5th student's total are included.
 * - Completeness: Only complete basic-subject results are eligible; 0 is a valid recorded score (null is missing).
 */
class TopStudentsService
{
    public static function normalizeGradeName(?string $grade): string
    {
        $norm = GradeController::normalizeArabic($grade);
        return preg_replace('/\bالصف\s+/u', '', $norm) ?: $norm;
    }

    /**
     * Determine whether a (branch, grade_ar) group selects Top 5 per-grade (merged sections) or per-section.
     *
     * @return string 'per_grade' | 'per_section'
     */
    public static function getSelectionMode(?string $branch, ?string $gradeAr): string
    {
        $g = self::normalizeGradeName($gradeAr);
        if ($g === '') {
            return 'per_section';
        }

        $isSecondary = str_contains($g, 'ثانوي');
        $isPrep = str_contains($g, 'متوسط');

        if ($branch === 'boys') {
            // Boys: سابع .. ثالث ثانوي => per_grade (merged across sections)
            if (
                $isSecondary ||
                str_contains($g, 'سابع') ||
                str_contains($g, 'ثامن') ||
                str_contains($g, 'تاسع') ||
                str_contains($g, 'عاشر') ||
                ($isPrep && (str_contains($g, 'اول') || str_contains($g, 'ثاني') || str_contains($g, 'ثالث')))
            ) {
                return 'per_grade';
            }
            return 'per_section';
        }

        if ($branch === 'girls') {
            // Girls: أول، ثاني (primary) & عاشر => per_grade (merged across both sections)
            if (str_contains($g, 'عاشر')) {
                return 'per_grade';
            }
            if (!$isSecondary && !$isPrep && (str_contains($g, 'اول') || str_contains($g, 'ثاني'))) {
                return 'per_grade';
            }
            return 'per_section';
        }

        return 'per_section';
    }

    /**
     * Compute Top 5 groups for the given classes, scope ('term1' | 'term2' | 'yearly'), and academic year.
     */
    public static function compute(
        Collection $classes,
        string $scope = 'term1',
        ?int $yearId = null,
        float $passingPct = 50.0
    ): array {
        $termsToCalc = $scope === 'yearly' ? [1, 2] : [$scope === 'term2' ? 2 : 1];

        // Build groups keyed strictly by (branch, normalized_grade, scope_key)
        $groupsMeta = [];
        foreach ($classes as $cls) {
            $branch = $cls->branch ?: 'unspecified';
            $gradeAr = $cls->grade_ar ?: $cls->name ?: '';
            $gradeNorm = self::normalizeGradeName($gradeAr);
            $mode = self::getSelectionMode($branch, $gradeAr);
            $groupKey = $mode === 'per_grade'
                ? "{$branch}|{$gradeNorm}|grade"
                : "{$branch}|{$gradeNorm}|class:{$cls->id}";

            if (!isset($groupsMeta[$groupKey])) {
                $groupsMeta[$groupKey] = [
                    'group_key' => $groupKey,
                    'branch' => $branch,
                    'branch_label' => $branch === 'boys' ? 'فرع البنين' : ($branch === 'girls' ? 'فرع البنات' : 'غير محدد'),
                    'grade_ar' => $gradeAr,
                    'selection_mode' => $mode,
                    'selection_label' => $mode === 'per_grade' ? 'دمج جميع شعب الصف (5 أوائل للصف)' : '5 أوائل من الشعبة',
                    'classes' => [],
                ];
            }
            $groupsMeta[$groupKey]['classes'][] = $cls;
        }

        $results = [];
        foreach ($groupsMeta as $group) {
            $groupClasses = collect($group['classes']);
            $classIds = $groupClasses->pluck('id')->map(fn ($id) => (int) $id)->all();
            $sectionNames = $groupClasses->pluck('section_ar')->filter()->values()->all();

            // Load students for these classes in the resolved academic year
            $students = self::loadGroupStudents($classIds, $yearId);
            $classesById = $groupClasses->keyBy('id');

            $eligible = [];
            $incompleteCount = 0;

            // Cache basic subject IDs and ministerial flag per class_id
            $classConfigCache = [];
            foreach ($students as $st) {
                $cid = (int) ($st->_resolved_class_id ?? $st->class_id);
                if (!isset($classConfigCache[$cid])) {
                    $clsObj = $classesById->get($cid);
                    $basicIds = SubjectClassificationService::resolveBasicSubjectIds($cid, $yearId);
                    $isMin = GradeController::isMinisterialGrade($clsObj?->grade_ar ?? $clsObj?->name ?? '');
                    $maxPerSubj = $scope === 'yearly' ? ($isMin ? 200 : 100) : ($isMin ? 100 : 50);
                    $classConfigCache[$cid] = [
                        'class' => $clsObj,
                        'basic_ids' => $basicIds,
                        'is_ministerial' => $isMin,
                        'max_total' => count($basicIds) * $maxPerSubj,
                    ];
                }

                $cfg = $classConfigCache[$cid];
                $basicIds = $cfg['basic_ids'];
                if (empty($basicIds)) {
                    $incompleteCount++;
                    continue;
                }

                $grades = Grade::forAcademicYear($yearId)
                    ->where('student_id', $st->id)
                    ->whereIn('subject_id', $basicIds)
                    ->where('is_control', false)
                    ->get();

                $sumTotal = 0;
                $isComplete = true;

                foreach ($basicIds as $subId) {
                    foreach ($termsToCalc as $tVal) {
                        $subGrades = $grades->where('subject_id', $subId)->where('term', $tVal);
                        $finalRec = $subGrades->where('month', 0)->first();
                        // final_exam === 0 is valid & complete; only null / missing record is incomplete
                        if (!$finalRec || $finalRec->final_exam === null) {
                            $isComplete = false;
                            break 2;
                        }

                        if ($finalRec->coursework !== null) {
                            $cw = GradeController::roundHalfUpInt((float) $finalRec->coursework);
                        } else {
                            $mSum = $subGrades->whereIn('month', [1, 2, 3])->sum(function ($g) {
                                return (float) $g->homework + (float) $g->attendance + (float) $g->behavior + (float) $g->oral + (float) $g->written;
                            });
                            $cw = GradeController::roundHalfUpInt($mSum / 15);
                        }
                        $fe = GradeController::roundHalfUpInt((float) $finalRec->final_exam);
                        $sumTotal += ($cw + $fe);
                    }
                }

                if (!$isComplete) {
                    $incompleteCount++;
                    continue;
                }

                $maxTotal = $cfg['max_total'];
                $pct = $maxTotal > 0 ? GradeController::roundOneDecimal(min(100, ($sumTotal / $maxTotal) * 100)) : 0.0;

                $clsObj = $cfg['class'];
                $eligible[] = [
                    'student_id' => (int) $st->id,
                    'student_code' => $st->student_code,
                    'name_ar' => $st->name_ar ?? $st->name ?? '',
                    'name_norm' => GradeController::normalizeArabic($st->name_ar ?? $st->name ?? ''),
                    'class_id' => $cid,
                    'grade_ar' => $clsObj?->grade_ar ?? $group['grade_ar'],
                    'section_ar' => $clsObj?->section_ar ?? '',
                    'branch' => $group['branch'],
                    'total' => $sumTotal,
                    'max_total' => $maxTotal,
                    'percentage' => $pct,
                    'passed' => $pct >= $passingPct,
                ];
            }

            // Sort strictly by total DESC, then normalized Arabic name ASC (NEVER by student_id or DB order)
            usort($eligible, function ($a, $b) {
                if ($b['total'] !== $a['total']) {
                    return $b['total'] <=> $a['total'];
                }
                return strcmp($a['name_norm'], $b['name_norm']);
            });

            // Assign Dense Ranks (1, 2, 2, 3, ...)
            $currentRank = 0;
            $lastTotal = null;
            foreach ($eligible as &$row) {
                if ($lastTotal === null || $row['total'] !== $lastTotal) {
                    $currentRank++;
                    $lastTotal = $row['total'];
                }
                $row['rank'] = $currentRank;
            }
            unset($row);

            // Top 5 selection including ALL students tied at the 5th student's total
            $topStudents = [];
            if (!empty($eligible)) {
                if (count($eligible) <= 5) {
                    $topStudents = $eligible;
                } else {
                    $cutoffTotal = $eligible[4]['total'];
                    $topStudents = array_values(array_filter(
                        $eligible,
                        fn ($r) => $r['total'] >= $cutoffTotal
                    ));
                }
            }

            $results[] = [
                'group_key' => $group['group_key'],
                'branch' => $group['branch'],
                'branch_label' => $group['branch_label'],
                'grade_ar' => $group['grade_ar'],
                'sections' => $sectionNames,
                'selection_mode' => $group['selection_mode'],
                'selection_label' => $group['selection_label'],
                'total_students' => $students->count(),
                'eligible_count' => count($eligible),
                'incomplete_count' => $incompleteCount,
                'top_students' => $topStudents,
            ];
        }

        return $results;
    }

    private static function loadGroupStudents(array $classIds, ?int $yearId): Collection
    {
        if (empty($classIds)) {
            return collect();
        }

        if ($yearId) {
            $enrollments = StudentEnrollment::where('academic_year_id', $yearId)
                ->whereIn('class_id', $classIds)
                ->with('student')
                ->get();
            if ($enrollments->isNotEmpty()) {
                return $enrollments
                    ->filter(fn ($e) => $e->student !== null)
                    ->map(function ($e) {
                        $st = $e->student;
                        $st->_resolved_class_id = (int) $e->class_id;
                        return $st;
                    })
                    ->unique('id')
                    ->values();
            }
        }

        return Student::whereIn('class_id', $classIds)->get()->map(function ($st) {
            $st->_resolved_class_id = (int) $st->class_id;
            return $st;
        });
    }
}
