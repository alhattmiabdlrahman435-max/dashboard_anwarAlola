<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('in_app_messages', function (Blueprint $table) {
            $table->id();
            $table->foreignId('academic_year_id')->nullable()->constrained('academic_years')->nullOnDelete();
            $table->string('title');
            $table->text('body')->nullable();
            $table->string('layout', 32)->default('card'); // card | modal | image_only | top_banner
            $table->string('background_color', 20)->default('#FFFFFF');
            $table->string('text_color', 20)->default('#111827');
            $table->text('portrait_image_url')->nullable();
            $table->text('landscape_image_url')->nullable();
            $table->boolean('use_same_image')->default(true);

            // Primary CTA Button
            $table->string('primary_button_text', 120)->nullable();
            $table->string('primary_button_color', 20)->default('#1A73E8');
            $table->string('primary_button_text_color', 20)->default('#FFFFFF');
            $table->string('primary_action_type', 32)->default('none'); // none | route | url | dismiss
            $table->text('primary_action_value')->nullable();

            // Optional Secondary Button
            $table->string('secondary_button_text', 120)->nullable();
            $table->string('secondary_action_type', 32)->default('dismiss'); // none | route | url | dismiss
            $table->text('secondary_action_value')->nullable();

            // Targeting & Delivery
            $table->string('target_type', 32)->default('all_parents'); // all_parents | by_class | by_student
            $table->unsignedBigInteger('class_id')->nullable();
            $table->json('student_ids')->nullable();
            $table->string('trigger_event', 32)->default('app_open'); // app_open | immediate | dashboard_view
            $table->string('frequency', 32)->default('once_per_user'); // once_per_user | once_per_session | unlimited
            $table->string('priority', 20)->default('normal'); // normal | high
            $table->string('status', 20)->default('active'); // active | paused | draft

            // Scheduling
            $table->timestamp('starts_at')->nullable();
            $table->timestamp('ends_at')->nullable();

            // Analytics Counters
            $table->unsignedInteger('impressions_count')->default(0);
            $table->unsignedInteger('clicks_count')->default(0);
            $table->unsignedInteger('dismissals_count')->default(0);

            $table->unsignedBigInteger('created_by')->nullable();
            $table->timestamp('last_dispatched_at')->nullable();
            $table->timestamps();

            $table->index(['status', 'target_type']);
            $table->index(['starts_at', 'ends_at']);
            $table->index('class_id');
        });

        Schema::create('in_app_message_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('in_app_message_id')->constrained('in_app_messages')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->string('event_type', 24); // impression | click | dismiss
            $table->string('button_role', 24)->nullable(); // primary | secondary
            $table->timestamp('created_at')->useCurrent();

            $table->index(['in_app_message_id', 'user_id', 'event_type'], 'iam_events_msg_user_type_idx');
            $table->index('user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('in_app_message_events');
        Schema::dropIfExists('in_app_messages');
    }
};
