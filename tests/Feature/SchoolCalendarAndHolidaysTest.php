<?php

namespace Tests\Feature;

use App\Models\SchoolClass;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SchoolCalendarAndHolidaysTest extends TestCase
{
    use RefreshDatabase;

    private function createAdmin(): User
    {
        return User::create([
            'name' => 'Admin ' . uniqid(),
            'name_ar' => 'مدير',
            'username' => 'adm_' . uniqid(),
            'email' => 'a_' . uniqid() . '@test.local',
            'password' => bcrypt('password'),
            'role' => 'admin',
            'is_active' => true,
        ]);
    }

    public function test_default_saturday_to_wednesday_working_days_dynamic_updates_and_holidays(): void
    {
        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);

        // 1. Default working days = Saturday..Wednesday, weekend = Thursday..Friday
        $this->getJson('/api/school-settings')
            ->assertOk()
            ->assertJsonPath('settings.working_days', ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday'])
            ->assertJsonPath('settings.weekend_days', ['thursday', 'friday'])
            ->assertJsonPath('settings.periods_per_day', 7);

        // 2026-10-08 is Thursday (weekend), 2026-10-10 is Saturday (working day)
        $this->getJson('/api/school-holidays/check-date?date=2026-10-08')
            ->assertOk()
            ->assertJsonPath('is_weekend', true)
            ->assertJsonPath('is_working_day', false);

        $this->getJson('/api/school-holidays/check-date?date=2026-10-10')
            ->assertOk()
            ->assertJsonPath('is_weekend', false)
            ->assertJsonPath('is_working_day', true);

        // 2. Add official holiday covering 2026-10-10..2026-10-12 -> Saturday becomes non-working day
        $holRes = $this->postJson('/api/school-holidays', [
            'name' => 'إجازة رسمية تجريبية',
            'start_date' => '2026-10-10',
            'end_date' => '2026-10-12',
            'type' => 'official',
        ])->assertStatus(201);
        $holId = $holRes->json('holiday.id');

        $this->getJson('/api/school-holidays/check-date?date=2026-10-10')
            ->assertOk()
            ->assertJsonPath('is_working_day', false)
            ->assertJsonPath('holiday.id', $holId);

        // 3. Updating working days reflects immediately in ScheduleController::index
        $cls = SchoolClass::create(['grade_ar' => 'السابع', 'grade_en' => 'Grade 7', 'section_ar' => 'أ', 'section_en' => 'A']);
        $this->putJson('/api/school-settings', [
            'working_days' => ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'],
            'periods_per_day' => 6,
        ])->assertOk()
            ->assertJsonPath('settings.weekend_days', ['saturday', 'friday'])
            ->assertJsonPath('settings.periods_per_day', 6);

        $schRes = $this->getJson('/api/schedules?class_id=' . $cls->id)->assertOk();
        $days = array_keys($schRes->json('schedules.السابع - أ'));
        $this->assertEquals(['sunday', 'monday', 'tuesday', 'wednesday', 'thursday'], $days);
        $this->assertCount(6, $schRes->json('schedules.السابع - أ.sunday'));

        // Delete holiday restores working day
        $this->deleteJson("/api/school-holidays/{$holId}")->assertOk();
    }
}
