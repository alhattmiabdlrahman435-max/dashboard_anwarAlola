<?php

namespace App\Services;

use App\Models\AcademicYear;
use App\Models\Grade;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\Subject;
use App\Models\TeacherSubject;
use Illuminate\Support\Collection;

/**
 * Central resolver and guard for two-tier subject classification (basic vs descriptive).
 */
class SubjectClassificationService
{
    public const TYPE_BASIC = Subject::TYPE_BASIC;
    public const TYPE_DESCRIPTIVE = Subject::TYPE_DESCRIPTIVE;
    public const TYPE_INTERNAL = Subject::TYPE_INTERNAL;

    public static function normalizeType(?string $type): string
    {
        return match ($type) {
            self::TYPE_DESCRIPTIVE => self::TYPE_DESCRIPTIVE,
            self::TYPE_INTERNAL => self::TYPE_INTERNAL,
            default => self::TYPE_BASIC,
        };
    }

    /**
     * Whether an academic year is archived/closed and must remain immutable.
     */
    public static function isYearProtected(?int $yearId): bool
    {
        if (!$yearId) {
            return false;
        }
        $year = AcademicYear::find($yearId);
        if (!$year) {
            return false;
        }
        return in_array($year->status, ['archived', 'closed'], true);
    }

    /**
     * Return student IDs belonging to a class in a given academic year.
     */
    public static function classStudentIds(int $classId, ?int $yearId): array
    {
        if ($yearId) {
            $enrolled = StudentEnrollment::where('academic_year_id', $yearId)
                ->where('class_id', $classId)
                ->pluck('student_id')
                ->all();
            if (!empty($enrolled)) {
                return $enrolled;
            }
        }
        return Student::where('class_id', $classId)->pluck('id')->all();
    }

    /**
     * Check whether any grade record exists for (class, subject, academic_year).
     */
    public static function assignmentHasGrades(int $classId, int $subjectId, ?int $yearId): bool
    {
        $studentIds = self::classStudentIds($classId, $yearId);
        if (empty($studentIds)) {
            return false;
        }

        return Grade::forAcademicYear($yearId)
            ->where('subject_id', $subjectId)
            ->whereIn('student_id', $studentIds)
            ->where(function ($q) {
                $q->whereNotNull('final_exam')
                    ->orWhereNotNull('coursework')
                    ->orWhereNotNull('descriptive_grade')
                    ->orWhere('homework', '>', 0)
                    ->orWhere('attendance', '>', 0)
                    ->orWhere('behavior', '>', 0)
                    ->orWhere('oral', '>', 0)
                    ->orWhere('written', '>', 0);
            })
            ->exists();
    }

    /**
     * Resolve officially assigned subjects for a class in an academic year.
     * Schedule entries alone never activate a subject for grades/results.
     */
    public static function resolveClassAssignments(int $classId, ?int $yearId): Collection
    {
        $rows = TeacherSubject::forAcademicYear($yearId)
            ->with('subject')
            ->where('class_id', $classId)
            ->get()
            ->filter(fn ($ts) => $ts->subject !== null);

        return $rows->unique('subject_id')->values()->map(function ($ts) {
            $sub = $ts->subject;
            $effectiveType = $ts->is_custom_type
                ? self::normalizeType($ts->subject_type ?: $sub->default_type)
                : self::normalizeType($ts->subject_type ?: $sub->default_type);
            $isBasic = $effectiveType === self::TYPE_BASIC;
            return [
                'assignment_id' => $ts->id,
                'subject_id' => $sub->id,
                'name_ar' => $sub->name_ar,
                'name_en' => $sub->name_en,
                'default_type' => self::normalizeType($sub->default_type),
                'subject_type' => $effectiveType,
                'is_custom_type' => (bool) $ts->is_custom_type,
                'show_in_grade_sheet' => $isBasic ? true : (bool) ($ts->show_in_grade_sheet ?? false),
                'show_in_certificate' => $isBasic ? true : (bool) ($ts->show_in_certificate ?? false),
                'show_in_control' => $isBasic ? true : (bool) ($ts->show_in_control ?? ($effectiveType === self::TYPE_INTERNAL ? false : true)),
                'show_in_parent' => $isBasic ? true : (bool) ($ts->show_in_parent ?? ($effectiveType === self::TYPE_INTERNAL ? false : true)),
            ];
        });
    }

    /**
     * Resolve basic subject IDs officially assigned to a class (or all basic subjects when classId is null).
     */
    public static function resolveBasicSubjectIds(?int $classId, ?int $yearId): array
    {
        if ($classId) {
            return self::resolveClassAssignments($classId, $yearId)
                ->where('subject_type', self::TYPE_BASIC)
                ->pluck('subject_id')
                ->map(fn ($id) => (int) $id)
                ->values()
                ->all();
        }

        $assignedBasic = TeacherSubject::forAcademicYear($yearId)
            ->where('subject_type', self::TYPE_BASIC)
            ->distinct()
            ->pluck('subject_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        if (!empty($assignedBasic)) {
            return $assignedBasic;
        }

        return Subject::where('default_type', self::TYPE_BASIC)
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();
    }

    /**
     * Apply a default_type change on a Subject, optionally propagating to current-year assignments.
     * Preserves custom class overrides unless $forceOverrideCustom is true.
     * Blocks changing any assignment with existing grades unless $confirmWithExistingGrades is true.
     */
    public static function applyDefaultTypeChange(
        Subject $subject,
        string $newType,
        string $scope = 'new_only',
        ?int $yearId = null,
        bool $forceOverrideCustom = false,
        bool $confirmWithExistingGrades = false
    ): array {
        $newType = self::normalizeType($newType);
        if ($scope !== 'current_year') {
            $subject->default_type = $newType;
            $subject->save();
            return ['success' => true, 'updated_assignments' => 0, 'preserved_custom_count' => 0];
        }

        if (self::isYearProtected($yearId)) {
            return [
                'success' => false,
                'status' => 422,
                'message' => 'لا يمكن تعديل تصنيف المواد في عام دراسي مؤرشف أو مغلق.',
            ];
        }

        $assignments = TeacherSubject::forAcademicYear($yearId)
            ->where('subject_id', $subject->id)
            ->get();

        $preservedCustomCount = 0;
        $toUpdate = [];

        foreach ($assignments as $ts) {
            if ($ts->is_custom_type && !$forceOverrideCustom) {
                $preservedCustomCount++;
                continue;
            }
            if (self::normalizeType($ts->subject_type) !== $newType) {
                if (!$confirmWithExistingGrades && self::assignmentHasGrades((int) $ts->class_id, (int) $subject->id, $yearId)) {
                    return [
                        'success' => false,
                        'status' => 422,
                        'requires_grade_confirmation' => true,
                        'message' => 'تحتوي هذه المادة على درجات مسجلة في بعض الفصول للعام الدراسي الحالي، وتغيير نوعها قد يؤثر على النتائج.',
                    ];
                }
                $toUpdate[] = $ts;
            }
        }

        $subject->default_type = $newType;
        $subject->save();

        foreach ($toUpdate as $ts) {
            $ts->subject_type = $newType;
            if ($forceOverrideCustom) {
                $ts->is_custom_type = false;
            }
            $ts->save();
        }

        return [
            'success' => true,
            'updated_assignments' => count($toUpdate),
            'preserved_custom_count' => $preservedCustomCount,
        ];
    }
}
