<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('subjects', function (Blueprint $table) {
            if (!Schema::hasColumn('subjects', 'default_type')) {
                $table->string('default_type', 20)->default('basic')->after('name_en');
            }
            if (!Schema::hasColumn('subjects', 'show_in_grade_sheet')) {
                $table->boolean('show_in_grade_sheet')->default(true)->after('default_type');
            }
            if (!Schema::hasColumn('subjects', 'show_in_certificate')) {
                $table->boolean('show_in_certificate')->default(true)->after('show_in_grade_sheet');
            }
        });

        Schema::table('teacher_subjects', function (Blueprint $table) {
            if (!Schema::hasColumn('teacher_subjects', 'subject_type')) {
                $table->string('subject_type', 20)->default('basic')->after('class_id');
            }
            if (!Schema::hasColumn('teacher_subjects', 'is_custom_type')) {
                $table->boolean('is_custom_type')->default(false)->after('subject_type');
            }
            if (!Schema::hasColumn('teacher_subjects', 'show_in_grade_sheet')) {
                $table->boolean('show_in_grade_sheet')->default(true)->after('is_custom_type');
            }
            if (!Schema::hasColumn('teacher_subjects', 'show_in_certificate')) {
                $table->boolean('show_in_certificate')->default(true)->after('show_in_grade_sheet');
            }
        });

        Schema::table('grades', function (Blueprint $table) {
            if (!Schema::hasColumn('grades', 'descriptive_grade')) {
                $table->string('descriptive_grade', 100)->nullable()->after('final_exam');
            }
        });
    }

    public function down(): void
    {
        Schema::table('grades', function (Blueprint $table) {
            if (Schema::hasColumn('grades', 'descriptive_grade')) {
                $table->dropColumn('descriptive_grade');
            }
        });

        Schema::table('teacher_subjects', function (Blueprint $table) {
            foreach (['show_in_certificate', 'show_in_grade_sheet', 'is_custom_type', 'subject_type'] as $col) {
                if (Schema::hasColumn('teacher_subjects', $col)) {
                    $table->dropColumn($col);
                }
            }
        });

        Schema::table('subjects', function (Blueprint $table) {
            foreach (['show_in_certificate', 'show_in_grade_sheet', 'default_type'] as $col) {
                if (Schema::hasColumn('subjects', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
