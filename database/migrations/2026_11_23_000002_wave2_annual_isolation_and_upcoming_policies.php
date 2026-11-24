<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. academic_years.policies_json (configurable upcoming year operational policies)
        if (Schema::hasTable('academic_years') && !Schema::hasColumn('academic_years', 'policies_json')) {
            Schema::table('academic_years', function (Blueprint $table) {
                $table->json('policies_json')->nullable()->after('reopened_by');
            });
        }

        // 2. student_enrollments.origin (promoted | direct | imported)
        if (Schema::hasTable('student_enrollments') && !Schema::hasColumn('student_enrollments', 'origin')) {
            Schema::table('student_enrollments', function (Blueprint $table) {
                $table->string('origin', 20)->default('direct')->after('status');
            });
        }

        $currentYearId = Schema::hasTable('academic_years')
            ? (DB::table('academic_years')->where('is_current', true)->value('id')
                ?? DB::table('academic_years')->orderByDesc('id')->value('id'))
            : null;

        // 3. schedules -> academic_year_id + composite unique index
        if (Schema::hasTable('schedules')) {
            if (!Schema::hasColumn('schedules', 'academic_year_id')) {
                Schema::table('schedules', function (Blueprint $table) {
                    $table->foreignId('academic_year_id')
                        ->nullable()
                        ->after('id')
                        ->constrained('academic_years')
                        ->nullOnDelete();
                });
            }
            if ($currentYearId) {
                DB::table('schedules')->whereNull('academic_year_id')->update(['academic_year_id' => $currentYearId]);
            }
            $indexes = collect(Schema::getIndexes('schedules'))->pluck('name')->unique()->all();
            if (in_array('schedules_class_id_day_of_week_period_unique', $indexes, true)) {
                Schema::table('schedules', function (Blueprint $table) use ($indexes) {
                    if (!in_array('schedules_class_id_idx', $indexes, true)) {
                        $table->index('class_id', 'schedules_class_id_idx');
                    }
                    $table->dropUnique('schedules_class_id_day_of_week_period_unique');
                    $table->unique(
                        ['academic_year_id', 'class_id', 'day_of_week', 'period'],
                        'schedules_year_class_day_period_unique'
                    );
                });
            }
        }

        // 4. teacher_subjects -> academic_year_id + composite unique index
        if (Schema::hasTable('teacher_subjects')) {
            if (!Schema::hasColumn('teacher_subjects', 'academic_year_id')) {
                Schema::table('teacher_subjects', function (Blueprint $table) {
                    $table->foreignId('academic_year_id')
                        ->nullable()
                        ->after('id')
                        ->constrained('academic_years')
                        ->nullOnDelete();
                });
            }
            if ($currentYearId) {
                DB::table('teacher_subjects')->whereNull('academic_year_id')->update(['academic_year_id' => $currentYearId]);
            }
            $indexes = collect(Schema::getIndexes('teacher_subjects'))->pluck('name')->unique()->all();
            if (in_array('teacher_subjects_class_id_subject_id_unique', $indexes, true)) {
                Schema::table('teacher_subjects', function (Blueprint $table) use ($indexes) {
                    if (!in_array('teacher_subjects_class_id_idx', $indexes, true)) {
                        $table->index('class_id', 'teacher_subjects_class_id_idx');
                    }
                    $table->dropUnique('teacher_subjects_class_id_subject_id_unique');
                    $table->unique(
                        ['academic_year_id', 'class_id', 'subject_id'],
                        'teacher_subjects_year_class_subject_unique'
                    );
                });
            }
        }

        // 5. supervisor_classes -> academic_year_id + composite unique index
        if (Schema::hasTable('supervisor_classes')) {
            if (!Schema::hasColumn('supervisor_classes', 'academic_year_id')) {
                Schema::table('supervisor_classes', function (Blueprint $table) {
                    $table->foreignId('academic_year_id')
                        ->nullable()
                        ->after('id')
                        ->constrained('academic_years')
                        ->nullOnDelete();
                });
            }
            if ($currentYearId) {
                DB::table('supervisor_classes')->whereNull('academic_year_id')->update(['academic_year_id' => $currentYearId]);
            }
            $indexes = collect(Schema::getIndexes('supervisor_classes'))->pluck('name')->unique()->all();
            if (in_array('supervisor_classes_supervisor_id_class_id_unique', $indexes, true)) {
                Schema::table('supervisor_classes', function (Blueprint $table) use ($indexes) {
                    if (!in_array('supervisor_classes_supervisor_id_idx', $indexes, true)) {
                        $table->index('supervisor_id', 'supervisor_classes_supervisor_id_idx');
                    }
                    $table->dropUnique('supervisor_classes_supervisor_id_class_id_unique');
                    $table->unique(
                        ['academic_year_id', 'supervisor_id', 'class_id'],
                        'supervisor_classes_year_sup_class_unique'
                    );
                });
            }
        }

        // 6. exam_committees -> academic_year_id + composite unique index
        if (Schema::hasTable('exam_committees')) {
            if (!Schema::hasColumn('exam_committees', 'academic_year_id')) {
                Schema::table('exam_committees', function (Blueprint $table) {
                    $table->foreignId('academic_year_id')
                        ->nullable()
                        ->after('id')
                        ->constrained('academic_years')
                        ->nullOnDelete();
                });
            }
            if ($currentYearId) {
                DB::table('exam_committees')->whereNull('academic_year_id')->update(['academic_year_id' => $currentYearId]);
            }
            $indexes = collect(Schema::getIndexes('exam_committees'))->pluck('name')->unique()->all();
            if (in_array('exam_committees_number_unique', $indexes, true)) {
                Schema::table('exam_committees', function (Blueprint $table) {
                    $table->dropUnique('exam_committees_number_unique');
                    $table->unique(
                        ['academic_year_id', 'number'],
                        'exam_committees_year_number_unique'
                    );
                });
            }
        }
    }

    public function down(): void
    {
        $revertTable = function (string $tableName, string $newUnique, array $oldCols, string $oldUnique): void {
            if (!Schema::hasTable($tableName)) {
                return;
            }
            $hasCol = Schema::hasColumn($tableName, 'academic_year_id');
            $indexes = collect(Schema::getIndexes($tableName))->pluck('name')->unique()->all();

            Schema::table($tableName, function (Blueprint $table) use ($hasCol, $indexes, $newUnique, $oldCols, $oldUnique) {
                // In MySQL, FK must be dropped BEFORE dropping any composite index starting with academic_year_id
                if ($hasCol) {
                    $table->dropForeign(['academic_year_id']);
                }
                if (in_array($newUnique, $indexes, true)) {
                    $table->dropUnique($newUnique);
                    $table->unique($oldCols, $oldUnique);
                }
                if ($hasCol) {
                    $table->dropColumn('academic_year_id');
                }
            });
        };

        $revertTable('exam_committees', 'exam_committees_year_number_unique', ['number'], 'exam_committees_number_unique');
        $revertTable('supervisor_classes', 'supervisor_classes_year_sup_class_unique', ['supervisor_id', 'class_id'], 'supervisor_classes_supervisor_id_class_id_unique');
        $revertTable('teacher_subjects', 'teacher_subjects_year_class_subject_unique', ['class_id', 'subject_id'], 'teacher_subjects_class_id_subject_id_unique');
        $revertTable('schedules', 'schedules_year_class_day_period_unique', ['class_id', 'day_of_week', 'period'], 'schedules_class_id_day_of_week_period_unique');

        if (Schema::hasTable('student_enrollments') && Schema::hasColumn('student_enrollments', 'origin')) {
            Schema::table('student_enrollments', function (Blueprint $table) {
                $table->dropColumn('origin');
            });
        }

        if (Schema::hasTable('academic_years') && Schema::hasColumn('academic_years', 'policies_json')) {
            Schema::table('academic_years', function (Blueprint $table) {
                $table->dropColumn('policies_json');
            });
        }
    }
};
