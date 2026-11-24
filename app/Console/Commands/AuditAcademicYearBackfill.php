<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AuditAcademicYearBackfill extends Command
{
    protected $signature = 'academic-year:audit-backfill {--json : Output report as JSON}';

    protected $description = 'فحص للقراءة فقط للسجلات التاريخية التي تفتقر إلى academic_year_id وتصنيف القابل للإسناد الحتمي مقابل الغامض (بلا أي تعديل على البيانات).';

    public function handle(): int
    {
        $report = [
            'read_only' => true,
            'academic_years' => $this->auditAcademicYears(),
            'attendance_submissions' => $this->auditAttendanceSubmissions(),
            'notifications' => $this->auditNotifications(),
        ];

        if ($this->option('json')) {
            $this->line(json_encode($report, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
            return self::SUCCESS;
        }

        $this->info('=== تقرير فحص الترحيل التاريخي للعام الدراسي (للقراءة فقط — صفر تخمين) ===');

        $ay = $report['academic_years'];
        $this->line(sprintf(
            'الأعوام الدراسية: الإجمالي=%d | الحالي=%d | حالي+مؤرشف=%d | بدون تواريخ=%d',
            $ay['total'],
            $ay['current_count'],
            $ay['current_and_archived_count'],
            $ay['missing_dates_count']
        ));

        $att = $report['attendance_submissions'];
        $this->line(sprintf(
            'attendance_submissions: الإجمالي=%d | بدون عام (NULL)=%d | قابل للإسناد الحتمي (المستوى 1=%d، المستوى 2=%d) | غامض غير محسوم=%d',
            $att['total'],
            $att['null_count'],
            $att['tier1_attendance_match'],
            $att['tier2_unique_date_match'],
            $att['ambiguous_count']
        ));
        if (!empty($att['ambiguous_sample_ids'])) {
            $this->warn('  عينة معرفات غامضة في attendance_submissions: ' . implode(', ', $att['ambiguous_sample_ids']));
        }

        $notif = $report['notifications'];
        $this->line(sprintf(
            'notifications: الإجمالي=%d | بدون عام (NULL)=%d | قابل للإسناد الحتمي (المستوى 1=%d، المستوى 2=%d، المستوى 3=%d) | غامض غير محسوم=%d',
            $notif['total'],
            $notif['null_count'],
            $notif['tier1_assignment_match'],
            $notif['tier2_single_enrollment_match'],
            $notif['tier3_unique_date_match'],
            $notif['ambiguous_count']
        ));
        if (!empty($notif['ambiguous_grade_published_count'])) {
            $this->warn('  منها إشعارات نشر درجات (grade_published:%) غامضة: ' . $notif['ambiguous_grade_published_count']);
        }
        if (!empty($notif['ambiguous_by_type'])) {
            $this->line('  توزيع الإشعارات الغامضة حسب النوع: ' . json_encode($notif['ambiguous_by_type'], JSON_UNESCAPED_UNICODE));
        }

        return self::SUCCESS;
    }

    private function auditAcademicYears(): array
    {
        if (!Schema::hasTable('academic_years')) {
            return [
                'table_exists' => false,
                'total' => 0,
                'current_count' => 0,
                'current_and_archived_count' => 0,
                'missing_dates_count' => 0,
            ];
        }

        return [
            'table_exists' => true,
            'total' => DB::table('academic_years')->count(),
            'current_count' => DB::table('academic_years')->where('is_current', true)->count(),
            'current_and_archived_count' => DB::table('academic_years')
                ->where('is_current', true)
                ->where('status', 'archived')
                ->count(),
            'missing_dates_count' => DB::table('academic_years')
                ->where(function ($q) {
                    $q->whereNull('start_date')->orWhereNull('end_date');
                })
                ->count(),
        ];
    }

    private function auditAttendanceSubmissions(): array
    {
        $base = [
            'table_exists' => Schema::hasTable('attendance_submissions'),
            'column_exists' => Schema::hasTable('attendance_submissions') && Schema::hasColumn('attendance_submissions', 'academic_year_id'),
            'total' => 0,
            'null_count' => 0,
            'tier1_attendance_match' => 0,
            'tier2_unique_date_match' => 0,
            'ambiguous_count' => 0,
            'ambiguous_sample_ids' => [],
        ];

        if (!$base['table_exists']) {
            return $base;
        }

        $base['total'] = DB::table('attendance_submissions')->count();
        if (!$base['column_exists']) {
            $base['null_count'] = $base['total'];
            $base['ambiguous_count'] = $base['total'];
            return $base;
        }

        $years = Schema::hasTable('academic_years')
            ? DB::table('academic_years')->whereNotNull('start_date')->whereNotNull('end_date')->get(['id', 'start_date', 'end_date'])
            : collect();

        $nullRows = DB::table('attendance_submissions')
            ->whereNull('academic_year_id')
            ->get(['id', 'class_id', 'record_date']);

        $base['null_count'] = $nullRows->count();

        foreach ($nullRows as $row) {
            // Tier 1: exact relational match via attendance rows for same (class_id, record_date)
            $attYearIds = Schema::hasTable('attendance') && Schema::hasColumn('attendance', 'academic_year_id')
                ? DB::table('attendance')
                    ->where('class_id', $row->class_id)
                    ->where('record_date', $row->record_date)
                    ->whereNotNull('academic_year_id')
                    ->distinct()
                    ->pluck('academic_year_id')
                : collect();

            if ($attYearIds->count() === 1) {
                $base['tier1_attendance_match']++;
                continue;
            }
            if ($attYearIds->count() > 1) {
                $base['ambiguous_count']++;
                if (count($base['ambiguous_sample_ids']) < 20) {
                    $base['ambiguous_sample_ids'][] = $row->id;
                }
                continue;
            }

            // Tier 2: unique date-range match
            $dateStr = substr((string) $row->record_date, 0, 10);
            $matchedYears = $years->filter(fn ($y) => $dateStr >= substr((string) $y->start_date, 0, 10) && $dateStr <= substr((string) $y->end_date, 0, 10));

            if ($matchedYears->count() === 1) {
                $base['tier2_unique_date_match']++;
                continue;
            }

            $base['ambiguous_count']++;
            if (count($base['ambiguous_sample_ids']) < 20) {
                $base['ambiguous_sample_ids'][] = $row->id;
            }
        }

        return $base;
    }

    private function auditNotifications(): array
    {
        $base = [
            'table_exists' => Schema::hasTable('notifications'),
            'column_exists' => Schema::hasTable('notifications') && Schema::hasColumn('notifications', 'academic_year_id'),
            'total' => 0,
            'null_count' => 0,
            'tier1_assignment_match' => 0,
            'tier2_single_enrollment_match' => 0,
            'tier3_unique_date_match' => 0,
            'ambiguous_count' => 0,
            'ambiguous_grade_published_count' => 0,
            'ambiguous_by_type' => [],
            'ambiguous_sample_ids' => [],
        ];

        if (!$base['table_exists']) {
            return $base;
        }

        $base['total'] = DB::table('notifications')->count();
        $hasAssignmentCol = Schema::hasColumn('notifications', 'assignment_id');

        $years = Schema::hasTable('academic_years')
            ? DB::table('academic_years')->whereNotNull('start_date')->whereNotNull('end_date')->get(['id', 'start_date', 'end_date'])
            : collect();
        $yearsById = $years->keyBy('id');

        $query = DB::table('notifications');
        if ($base['column_exists']) {
            $query->whereNull('academic_year_id');
        }
        $selectCols = ['id', 'type', 'student_id', 'class_id', 'created_at'];
        if ($hasAssignmentCol) {
            $selectCols[] = 'assignment_id';
        }
        $nullRows = $query->get($selectCols);
        $base['null_count'] = $nullRows->count();

        $enrollmentsByStudent = Schema::hasTable('student_enrollments')
            ? DB::table('student_enrollments')->get(['student_id', 'academic_year_id'])->groupBy('student_id')
            : collect();

        $assignmentYears = ($hasAssignmentCol && Schema::hasTable('assignments') && Schema::hasColumn('assignments', 'academic_year_id'))
            ? DB::table('assignments')->whereNotNull('academic_year_id')->pluck('academic_year_id', 'id')
            : collect();

        foreach ($nullRows as $row) {
            $type = (string) ($row->type ?? 'null');
            $createdDate = $row->created_at ? substr((string) $row->created_at, 0, 10) : null;

            // Tier 1: Direct assignment FK
            if ($hasAssignmentCol && !empty($row->assignment_id) && $assignmentYears->has($row->assignment_id)) {
                $base['tier1_assignment_match']++;
                continue;
            }

            // Tier 2: Single enrollment for student + created_at inside that year's date range
            if (!empty($row->student_id) && $createdDate) {
                $stuEnrs = $enrollmentsByStudent->get($row->student_id);
                if ($stuEnrs && $stuEnrs->count() === 1) {
                    $enrYear = $yearsById->get($stuEnrs->first()->academic_year_id);
                    if ($enrYear && $createdDate >= substr((string) $enrYear->start_date, 0, 10) && $createdDate <= substr((string) $enrYear->end_date, 0, 10)) {
                        $base['tier2_single_enrollment_match']++;
                        continue;
                    }
                }
            }

            // Tier 3: Unique date-range match (with grade corroboration for grade_published:%)
            if ($createdDate) {
                $matchedYears = $years->filter(fn ($y) => $createdDate >= substr((string) $y->start_date, 0, 10) && $createdDate <= substr((string) $y->end_date, 0, 10));
                if ($matchedYears->count() === 1) {
                    $candidateYearId = $matchedYears->first()->id;
                    if (str_starts_with($type, 'grade_published:') && !empty($row->student_id) && Schema::hasTable('grades')) {
                        $hasGradeInYear = DB::table('grades')
                            ->where('student_id', $row->student_id)
                            ->where('academic_year_id', $candidateYearId)
                            ->exists();
                        if ($hasGradeInYear) {
                            $base['tier3_unique_date_match']++;
                            continue;
                        }
                    } else {
                        $base['tier3_unique_date_match']++;
                        continue;
                    }
                }
            }

            // Ambiguous — zero guessing!
            $base['ambiguous_count']++;
            $base['ambiguous_by_type'][$type] = ($base['ambiguous_by_type'][$type] ?? 0) + 1;
            if (str_starts_with($type, 'grade_published:')) {
                $base['ambiguous_grade_published_count']++;
            }
            if (count($base['ambiguous_sample_ids']) < 20) {
                $base['ambiguous_sample_ids'][] = $row->id;
            }
        }

        return $base;
    }
}
