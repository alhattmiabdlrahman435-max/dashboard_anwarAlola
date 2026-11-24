<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // 1. academic_years.hijri_year (DEC-04)
        if (Schema::hasTable('academic_years') && !Schema::hasColumn('academic_years', 'hijri_year')) {
            Schema::table('academic_years', function (Blueprint $table) {
                $table->string('hijri_year', 32)->nullable()->after('name');
            });
        }

        // 2. school_settings — Central Single Source of Truth (DEC-01 & DEC-04)
        if (!Schema::hasTable('school_settings')) {
            Schema::create('school_settings', function (Blueprint $table) {
                $table->id();
                $table->string('school_name_ar', 255)->default('رياض ومدارس أنوار العلى الدولية النموذجية');
                $table->string('school_name_en', 255)->default('Anwar Al-Ola International Model Schools');
                $table->string('slogan_ar', 255)->nullable();
                $table->string('ministry_name_ar', 255)->nullable()->default('وزارة التربية والتعليم');
                $table->string('directorate_name_ar', 255)->nullable();
                $table->string('principal_name_ar', 255)->nullable();
                $table->string('phone', 64)->nullable();
                $table->string('email', 128)->nullable();
                $table->string('address_ar', 255)->nullable();
                $table->string('address_en', 255)->nullable();
                $table->string('logo_path', 255)->nullable();
                $table->json('working_days')->nullable();
                $table->json('weekend_days')->nullable();
                $table->unsignedTinyInteger('periods_per_day')->default(7);
                $table->json('upcoming_policy')->nullable();
                $table->json('extra_meta')->nullable();
                $table->timestamps();
            });

            DB::table('school_settings')->insert([
                'school_name_ar' => 'رياض ومدارس أنوار العلى الدولية النموذجية',
                'school_name_en' => 'Anwar Al-Ola International Model Schools',
                'ministry_name_ar' => 'وزارة التربية والتعليم',
                'working_days' => json_encode(['saturday', 'sunday', 'monday', 'tuesday', 'wednesday']),
                'weekend_days' => json_encode(['thursday', 'friday']),
                'periods_per_day' => 7,
                'upcoming_policy' => json_encode([
                    'allow_enrollment' => true,
                    'allow_schedules' => true,
                    'allow_assignments' => false,
                    'allow_grades' => false,
                    'allow_attendance' => false,
                    'allow_payments' => true,
                    'block_global_student_mutation' => true,
                ]),
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        // 3. school_holidays — Official Holidays per Academic Year (DEC-01)
        if (!Schema::hasTable('school_holidays')) {
            Schema::create('school_holidays', function (Blueprint $table) {
                $table->id();
                $table->foreignId('academic_year_id')
                    ->constrained('academic_years')
                    ->cascadeOnDelete();
                $table->string('name', 180);
                $table->date('start_date');
                $table->date('end_date');
                $table->string('type', 32)->default('official'); // official | midterm | emergency | custom
                $table->text('notes')->nullable();
                $table->foreignId('created_by')
                    ->nullable()
                    ->constrained('users')
                    ->nullOnDelete();
                $table->timestamps();

                $table->index(['academic_year_id', 'start_date', 'end_date'], 'school_holidays_year_dates_idx');
            });
        }

        // 4. academic_stages — Dynamic Educational Stages (DEC-06)
        if (!Schema::hasTable('academic_stages')) {
            Schema::create('academic_stages', function (Blueprint $table) {
                $table->id();
                $table->string('code', 32)->unique();
                $table->string('name_ar', 120);
                $table->string('name_en', 120)->nullable();
                $table->unsignedSmallInteger('sort_order')->default(1);
                $table->boolean('is_active')->default(true);
                $table->timestamps();
            });
        }

        // 5. Upgrade grade_levels with stage_id, next_grade_level_id, track_type, is_terminal, is_active
        if (Schema::hasTable('grade_levels')) {
            Schema::table('grade_levels', function (Blueprint $table) {
                if (!Schema::hasColumn('grade_levels', 'stage_id')) {
                    $table->foreignId('stage_id')
                        ->nullable()
                        ->after('id')
                        ->constrained('academic_stages')
                        ->nullOnDelete();
                }
                if (!Schema::hasColumn('grade_levels', 'next_grade_level_id')) {
                    $table->foreignId('next_grade_level_id')
                        ->nullable()
                        ->after('order_no')
                        ->constrained('grade_levels')
                        ->nullOnDelete();
                }
                if (!Schema::hasColumn('grade_levels', 'track_type')) {
                    $table->string('track_type', 32)->default('general')->after('next_grade_level_id');
                }
                if (!Schema::hasColumn('grade_levels', 'is_terminal')) {
                    $table->boolean('is_terminal')->default(false)->after('track_type');
                }
                if (!Schema::hasColumn('grade_levels', 'is_active')) {
                    $table->boolean('is_active')->default(true)->after('is_terminal');
                }
            });
        }

        // 6. academic_year_classes — Per-year active classes activation table (DEC-06)
        if (!Schema::hasTable('academic_year_classes')) {
            Schema::create('academic_year_classes', function (Blueprint $table) {
                $table->id();
                $table->foreignId('academic_year_id')
                    ->constrained('academic_years')
                    ->cascadeOnDelete();
                $table->foreignId('class_id')
                    ->constrained('classes')
                    ->cascadeOnDelete();
                $table->boolean('is_active')->default(true);
                $table->unsignedSmallInteger('capacity')->nullable();
                $table->foreignId('homeroom_teacher_id')
                    ->nullable()
                    ->constrained('users')
                    ->nullOnDelete();
                $table->timestamps();

                $table->unique(['academic_year_id', 'class_id'], 'academic_year_classes_year_class_unique');
            });
        }

        // 7. Seed default stages & grade_levels progression and auto-link existing classes.grade_level_id
        $this->seedStagesGradesAndLinkClasses();
    }

    private function seedStagesGradesAndLinkClasses(): void
    {
        if (!Schema::hasTable('academic_stages') || !Schema::hasTable('grade_levels')) {
            return;
        }

        $now = now();
        $stages = [
            ['code' => 'kg', 'name_ar' => 'مرحلة التمهيدي (رياض الأطفال)', 'name_en' => 'Kindergarten', 'sort_order' => 1],
            ['code' => 'elementary', 'name_ar' => 'المرحلة الابتدائية', 'name_en' => 'Elementary', 'sort_order' => 2],
            ['code' => 'middle', 'name_ar' => 'المرحلة الإعدادية / المتوسطة', 'name_en' => 'Middle School', 'sort_order' => 3],
            ['code' => 'secondary', 'name_ar' => 'المرحلة الثانوية', 'name_en' => 'Secondary School', 'sort_order' => 4],
        ];

        $stageIds = [];
        foreach ($stages as $st) {
            $existing = DB::table('academic_stages')->where('code', $st['code'])->first();
            if ($existing) {
                $stageIds[$st['code']] = (int) $existing->id;
            } else {
                $stageIds[$st['code']] = (int) DB::table('academic_stages')->insertGetId(
                    $st + ['is_active' => true, 'created_at' => $now, 'updated_at' => $now]
                );
            }
        }

        $gradeCatalog = [
            ['stage' => 'kg', 'name_ar' => 'تمهيدي', 'name_en' => 'KG', 'order_no' => 1, 'is_terminal' => false],
            ['stage' => 'elementary', 'name_ar' => 'الصف الأول', 'name_en' => 'Grade 1', 'order_no' => 2, 'is_terminal' => false],
            ['stage' => 'elementary', 'name_ar' => 'الصف الثاني', 'name_en' => 'Grade 2', 'order_no' => 3, 'is_terminal' => false],
            ['stage' => 'elementary', 'name_ar' => 'الصف الثالث', 'name_en' => 'Grade 3', 'order_no' => 4, 'is_terminal' => false],
            ['stage' => 'elementary', 'name_ar' => 'الصف الرابع', 'name_en' => 'Grade 4', 'order_no' => 5, 'is_terminal' => false],
            ['stage' => 'elementary', 'name_ar' => 'الصف الخامس', 'name_en' => 'Grade 5', 'order_no' => 6, 'is_terminal' => false],
            ['stage' => 'elementary', 'name_ar' => 'الصف السادس', 'name_en' => 'Grade 6', 'order_no' => 7, 'is_terminal' => false],
            ['stage' => 'middle', 'name_ar' => 'الصف السابع', 'name_en' => 'Grade 7', 'order_no' => 8, 'is_terminal' => false],
            ['stage' => 'middle', 'name_ar' => 'الصف الثامن', 'name_en' => 'Grade 8', 'order_no' => 9, 'is_terminal' => false],
            ['stage' => 'middle', 'name_ar' => 'الصف التاسع', 'name_en' => 'Grade 9', 'order_no' => 10, 'is_terminal' => false],
            ['stage' => 'secondary', 'name_ar' => 'الصف العاشر', 'name_en' => 'Grade 10', 'order_no' => 11, 'is_terminal' => false],
            ['stage' => 'secondary', 'name_ar' => 'الصف الثاني الثانوي', 'name_en' => 'Grade 11', 'order_no' => 12, 'is_terminal' => false],
            ['stage' => 'secondary', 'name_ar' => 'الصف الثالث الثانوي', 'name_en' => 'Grade 12', 'order_no' => 13, 'is_terminal' => true],
        ];

        $gradeIdsByName = [];
        $orderedIds = [];
        foreach ($gradeCatalog as $g) {
            $existing = DB::table('grade_levels')->where('name_ar', $g['name_ar'])->first();
            if ($existing) {
                DB::table('grade_levels')->where('id', $existing->id)->update([
                    'stage_id' => $stageIds[$g['stage']],
                    'order_no' => $g['order_no'],
                    'is_terminal' => $g['is_terminal'],
                    'updated_at' => $now,
                ]);
                $id = (int) $existing->id;
            } else {
                $id = (int) DB::table('grade_levels')->insertGetId([
                    'stage_id' => $stageIds[$g['stage']],
                    'name_ar' => $g['name_ar'],
                    'name_en' => $g['name_en'],
                    'order_no' => $g['order_no'],
                    'track_type' => 'general',
                    'is_terminal' => $g['is_terminal'],
                    'is_active' => true,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
            $gradeIdsByName[$g['name_ar']] = $id;
            $orderedIds[] = $id;
        }

        // Link progression chain next_grade_level_id
        for ($i = 0; $i < count($orderedIds) - 1; $i++) {
            DB::table('grade_levels')
                ->where('id', $orderedIds[$i])
                ->whereNull('next_grade_level_id')
                ->update(['next_grade_level_id' => $orderedIds[$i + 1]]);
        }

        // Auto-link existing classes.grade_level_id
        if (Schema::hasTable('classes') && Schema::hasColumn('classes', 'grade_level_id')) {
            foreach ($gradeIdsByName as $gradeAr => $levelId) {
                DB::table('classes')
                    ->where('grade_ar', $gradeAr)
                    ->whereNull('grade_level_id')
                    ->update(['grade_level_id' => $levelId]);
            }

            // Activate all existing classes for the current academic year
            $currentYearId = Schema::hasTable('academic_years')
                ? DB::table('academic_years')->where('is_current', true)->value('id')
                : null;
            if ($currentYearId && Schema::hasTable('academic_year_classes')) {
                $classIds = DB::table('classes')->pluck('id')->all();
                foreach ($classIds as $cid) {
                    DB::table('academic_year_classes')->updateOrInsert(
                        ['academic_year_id' => $currentYearId, 'class_id' => $cid],
                        ['is_active' => true, 'created_at' => $now, 'updated_at' => $now]
                    );
                }
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('academic_year_classes');

        if (Schema::hasTable('grade_levels')) {
            Schema::table('grade_levels', function (Blueprint $table) {
                if (Schema::hasColumn('grade_levels', 'next_grade_level_id')) {
                    $table->dropForeign(['next_grade_level_id']);
                    $table->dropColumn('next_grade_level_id');
                }
                if (Schema::hasColumn('grade_levels', 'stage_id')) {
                    $table->dropForeign(['stage_id']);
                    $table->dropColumn('stage_id');
                }
                $cols = array_values(array_filter(
                    ['is_active', 'is_terminal', 'track_type'],
                    fn (string $c) => Schema::hasColumn('grade_levels', $c)
                ));
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }

        Schema::dropIfExists('academic_stages');
        Schema::dropIfExists('school_holidays');
        Schema::dropIfExists('school_settings');

        if (Schema::hasTable('academic_years') && Schema::hasColumn('academic_years', 'hijri_year')) {
            Schema::table('academic_years', function (Blueprint $table) {
                $table->dropColumn('hijri_year');
            });
        }
    }
};
