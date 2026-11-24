<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('academic_years')) {
            Schema::table('academic_years', function (Blueprint $table) {
                if (!Schema::hasColumn('academic_years', 'closed_at')) {
                    $table->timestamp('closed_at')->nullable()->after('created_by');
                }
                if (!Schema::hasColumn('academic_years', 'closed_by')) {
                    $table->unsignedBigInteger('closed_by')->nullable()->after('closed_at');
                }
                if (!Schema::hasColumn('academic_years', 'reopened_at')) {
                    $table->timestamp('reopened_at')->nullable()->after('closed_by');
                }
                if (!Schema::hasColumn('academic_years', 'reopened_by')) {
                    $table->unsignedBigInteger('reopened_by')->nullable()->after('reopened_at');
                }
            });
        }

        if (!Schema::hasTable('academic_year_audit_logs')) {
            Schema::create('academic_year_audit_logs', function (Blueprint $table) {
                $table->id();
                $table->foreignId('academic_year_id')
                    ->nullable()
                    ->constrained('academic_years')
                    ->nullOnDelete();
                $table->string('action', 50)->index();
                $table->text('reason')->nullable();
                $table->foreignId('actor_id')
                    ->nullable()
                    ->constrained('users')
                    ->nullOnDelete();
                $table->json('meta')->nullable();
                $table->string('ip_address', 45)->nullable();
                $table->timestamp('created_at')->useCurrent()->index();
            });
        }

        if (!Schema::hasTable('grade_locks')) {
            Schema::create('grade_locks', function (Blueprint $table) {
                $table->id();
                $table->foreignId('academic_year_id')
                    ->constrained('academic_years')
                    ->cascadeOnDelete();
                $table->string('term', 10)->default('all'); // 1 | 2 | all
                $table->string('scope_type', 20)->default('all'); // month | term_exam | final | control | all
                $table->unsignedTinyInteger('month')->nullable(); // 1 | 2 | 3 | 0 | null
                $table->foreignId('class_id')
                    ->nullable()
                    ->constrained('classes')
                    ->cascadeOnDelete();
                $table->boolean('is_locked')->default(true);
                $table->foreignId('locked_by')
                    ->nullable()
                    ->constrained('users')
                    ->nullOnDelete();
                $table->timestamp('locked_at')->nullable();
                $table->text('reason')->nullable();
                $table->timestamps();

                $table->index(['academic_year_id', 'is_locked', 'term', 'scope_type'], 'grade_locks_lookup_idx');
            });
        }

        if (!Schema::hasTable('financial_locks')) {
            Schema::create('financial_locks', function (Blueprint $table) {
                $table->id();
                $table->foreignId('academic_year_id')
                    ->constrained('academic_years')
                    ->cascadeOnDelete();
                $table->date('locked_until_date');
                $table->boolean('is_active')->default(true);
                $table->foreignId('locked_by')
                    ->nullable()
                    ->constrained('users')
                    ->nullOnDelete();
                $table->timestamp('locked_at')->nullable();
                $table->text('reason')->nullable();
                $table->timestamps();

                $table->index(['academic_year_id', 'is_active', 'locked_until_date'], 'financial_locks_lookup_idx');
            });
        }

        // Zero-guessing policy: column is added nullable; historical rows are NOT blindly assigned here.
        if (Schema::hasTable('notifications') && !Schema::hasColumn('notifications', 'academic_year_id')) {
            Schema::table('notifications', function (Blueprint $table) {
                $table->foreignId('academic_year_id')
                    ->nullable()
                    ->after('id')
                    ->constrained('academic_years')
                    ->nullOnDelete();
                $table->index(['academic_year_id', 'type'], 'notifications_year_type_idx');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('notifications') && Schema::hasColumn('notifications', 'academic_year_id')) {
            Schema::table('notifications', function (Blueprint $table) {
                // Must drop FK constraint BEFORE dropping the index it uses
                $table->dropForeign(['academic_year_id']);
                $table->dropIndex('notifications_year_type_idx');
                $table->dropColumn('academic_year_id');
            });
        }

        Schema::dropIfExists('financial_locks');
        Schema::dropIfExists('grade_locks');
        Schema::dropIfExists('academic_year_audit_logs');

        if (Schema::hasTable('academic_years')) {
            Schema::table('academic_years', function (Blueprint $table) {
                $cols = array_values(array_filter(
                    ['reopened_by', 'reopened_at', 'closed_by', 'closed_at'],
                    fn (string $col) => Schema::hasColumn('academic_years', $col)
                ));
                if (!empty($cols)) {
                    $table->dropColumn($cols);
                }
            });
        }
    }
};
