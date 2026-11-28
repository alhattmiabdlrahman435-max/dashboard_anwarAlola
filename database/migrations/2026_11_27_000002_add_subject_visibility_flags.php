<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('subjects', function (Blueprint $table) {
            if (!Schema::hasColumn('subjects', 'show_in_control')) {
                $table->boolean('show_in_control')->default(true)->after('show_in_certificate');
            }
            if (!Schema::hasColumn('subjects', 'show_in_parent')) {
                $table->boolean('show_in_parent')->default(true)->after('show_in_control');
            }
        });

        Schema::table('teacher_subjects', function (Blueprint $table) {
            if (!Schema::hasColumn('teacher_subjects', 'show_in_control')) {
                $table->boolean('show_in_control')->default(true)->after('show_in_certificate');
            }
            if (!Schema::hasColumn('teacher_subjects', 'show_in_parent')) {
                $table->boolean('show_in_parent')->default(true)->after('show_in_control');
            }
        });
    }

    public function down(): void
    {
        Schema::table('teacher_subjects', function (Blueprint $table) {
            foreach (['show_in_parent', 'show_in_control'] as $col) {
                if (Schema::hasColumn('teacher_subjects', $col)) {
                    $table->dropColumn($col);
                }
            }
        });

        Schema::table('subjects', function (Blueprint $table) {
            foreach (['show_in_parent', 'show_in_control'] as $col) {
                if (Schema::hasColumn('subjects', $col)) {
                    $table->dropColumn($col);
                }
            }
        });
    }
};
