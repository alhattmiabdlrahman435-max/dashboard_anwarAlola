<?php

namespace App\Services;

use App\Models\AcademicYear;
use App\Models\SchoolHoliday;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Selective non-destructive copy of annual setup data from a source academic year to a target year (DEC-05).
 */
class AcademicYearSetupCopyService
{
    public const ALLOWED_MODULES = [
        'schedules',
        'teacher_subjects',
        'supervisor_classes',
        'exam_committees',
        'academic_year_classes',
        'holidays',
    ];

    public function preview(int $sourceYearId, int $targetYearId, array $modules): array
    {
        $this->validateYears($sourceYearId, $targetYearId);
        $selected = array_values(array_intersect(self::ALLOWED_MODULES, $modules));

        $counts = [];
        foreach ($selected as $mod) {
            $table = $mod === 'holidays' ? 'school_holidays' : $mod;
            $counts[$mod] = [
                'source_count' => DB::table($table)->where('academic_year_id', $sourceYearId)->count(),
                'target_existing_count' => DB::table($table)->where('academic_year_id', $targetYearId)->count(),
            ];
        }

        return [
            'source_year_id' => $sourceYearId,
            'target_year_id' => $targetYearId,
            'modules' => $counts,
        ];
    }

    public function copy(int $sourceYearId, int $targetYearId, array $modules, User $actor, ?string $ip = null): array
    {
        [$source, $target] = $this->validateYears($sourceYearId, $targetYearId);

        if ($target->status === 'archived') {
            throw ValidationException::withMessages([
                'target_year_id' => ["لا يمكن النسخ إلى العام ({$target->name}) لأنه مؤرشف ومغلق للقراءة فقط."],
            ]);
        }

        $selected = array_values(array_intersect(self::ALLOWED_MODULES, $modules));
        if (empty($selected)) {
            throw ValidationException::withMessages([
                'modules' => ['يرجى اختيار عنصر واحد على الأقل للنسخ.'],
            ]);
        }

        $copied = [];
        $now = now();

        DB::transaction(function () use ($source, $target, $selected, $actor, $ip, $now, &$copied) {
            foreach ($selected as $mod) {
                $copied[$mod] = 0;

                if ($mod === 'schedules') {
                    $rows = DB::table('schedules')->where('academic_year_id', $source->id)->get();
                    foreach ($rows as $row) {
                        $exists = DB::table('schedules')
                            ->where('academic_year_id', $target->id)
                            ->where('class_id', $row->class_id)
                            ->where('day_of_week', $row->day_of_week)
                            ->where('period', $row->period)
                            ->exists();
                        if (!$exists) {
                            DB::table('schedules')->insert([
                                'academic_year_id' => $target->id,
                                'class_id' => $row->class_id,
                                'subject_id' => $row->subject_id,
                                'day_of_week' => $row->day_of_week,
                                'period' => $row->period,
                                'created_at' => $now,
                                'updated_at' => $now,
                            ]);
                            $copied[$mod]++;
                        }
                    }
                } elseif ($mod === 'teacher_subjects') {
                    $rows = DB::table('teacher_subjects')->where('academic_year_id', $source->id)->get();
                    foreach ($rows as $row) {
                        $exists = DB::table('teacher_subjects')
                            ->where('academic_year_id', $target->id)
                            ->where('class_id', $row->class_id)
                            ->where('subject_id', $row->subject_id)
                            ->exists();
                        if (!$exists) {
                            DB::table('teacher_subjects')->insert([
                                'academic_year_id' => $target->id,
                                'teacher_id' => $row->teacher_id,
                                'subject_id' => $row->subject_id,
                                'class_id' => $row->class_id,
                                'created_at' => $now,
                                'updated_at' => $now,
                            ]);
                            $copied[$mod]++;
                        }
                    }
                } elseif ($mod === 'supervisor_classes') {
                    $rows = DB::table('supervisor_classes')->where('academic_year_id', $source->id)->get();
                    foreach ($rows as $row) {
                        $exists = DB::table('supervisor_classes')
                            ->where('academic_year_id', $target->id)
                            ->where('supervisor_id', $row->supervisor_id)
                            ->where('class_id', $row->class_id)
                            ->exists();
                        if (!$exists) {
                            DB::table('supervisor_classes')->insert([
                                'academic_year_id' => $target->id,
                                'supervisor_id' => $row->supervisor_id,
                                'class_id' => $row->class_id,
                                'created_at' => $now,
                                'updated_at' => $now,
                            ]);
                            $copied[$mod]++;
                        }
                    }
                } elseif ($mod === 'exam_committees') {
                    $rows = DB::table('exam_committees')->where('academic_year_id', $source->id)->get();
                    foreach ($rows as $row) {
                        $exists = DB::table('exam_committees')
                            ->where('academic_year_id', $target->id)
                            ->where('number', $row->number)
                            ->exists();
                        if (!$exists) {
                            DB::table('exam_committees')->insert([
                                'academic_year_id' => $target->id,
                                'number' => $row->number,
                                'created_at' => $now,
                                'updated_at' => $now,
                            ]);
                            $copied[$mod]++;
                        }
                    }
                } elseif ($mod === 'academic_year_classes') {
                    $rows = DB::table('academic_year_classes')->where('academic_year_id', $source->id)->get();
                    foreach ($rows as $row) {
                        $exists = DB::table('academic_year_classes')
                            ->where('academic_year_id', $target->id)
                            ->where('class_id', $row->class_id)
                            ->exists();
                        if (!$exists) {
                            DB::table('academic_year_classes')->insert([
                                'academic_year_id' => $target->id,
                                'class_id' => $row->class_id,
                                'is_active' => $row->is_active,
                                'capacity' => $row->capacity,
                                'homeroom_teacher_id' => $row->homeroom_teacher_id,
                                'created_at' => $now,
                                'updated_at' => $now,
                            ]);
                            $copied[$mod]++;
                        }
                    }
                } elseif ($mod === 'holidays') {
                    $rows = SchoolHoliday::where('academic_year_id', $source->id)->get();
                    foreach ($rows as $row) {
                        $exists = SchoolHoliday::where('academic_year_id', $target->id)
                            ->where('name', $row->name)
                            ->whereDate('start_date', $row->start_date)
                            ->exists();
                        if (!$exists) {
                            SchoolHoliday::create([
                                'academic_year_id' => $target->id,
                                'name' => $row->name,
                                'start_date' => $row->start_date,
                                'end_date' => $row->end_date,
                                'type' => $row->type,
                                'notes' => $row->notes,
                                'created_by' => $actor->id,
                            ]);
                            $copied[$mod]++;
                        }
                    }
                }
            }

            app(AcademicYearLifecycleService::class)->log(
                $target->id,
                'setup_copied',
                $actor,
                "نسخ انتقائي للتجهيزات من العام ({$source->name}) إلى العام ({$target->name})",
                [
                    'source_year_id' => $source->id,
                    'target_year_id' => $target->id,
                    'copied_counts' => $copied,
                ],
                $ip
            );
        });

        return [
            'source_year_id' => $source->id,
            'target_year_id' => $target->id,
            'copied' => $copied,
        ];
    }

    private function validateYears(int $sourceYearId, int $targetYearId): array
    {
        if ($sourceYearId === $targetYearId) {
            throw ValidationException::withMessages([
                'source_year_id' => ['يجب أن يكون العام المصدر مختلفاً عن العام الهدف.'],
            ]);
        }

        return [
            AcademicYear::findOrFail($sourceYearId),
            AcademicYear::findOrFail($targetYearId),
        ];
    }
}
