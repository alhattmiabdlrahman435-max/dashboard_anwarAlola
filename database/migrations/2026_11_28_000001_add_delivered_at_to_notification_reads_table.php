<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('notification_reads')) {
            if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
                DB::statement('ALTER TABLE notification_reads MODIFY read_at TIMESTAMP NULL DEFAULT NULL');
            }
            if (!Schema::hasColumn('notification_reads', 'delivered_at')) {
                Schema::table('notification_reads', function (Blueprint $table) {
                    $table->timestamp('delivered_at')->nullable()->after('user_id');
                });
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('notification_reads') && Schema::hasColumn('notification_reads', 'delivered_at')) {
            Schema::table('notification_reads', function (Blueprint $table) {
                $table->dropColumn('delivered_at');
            });
        }
    }
};
