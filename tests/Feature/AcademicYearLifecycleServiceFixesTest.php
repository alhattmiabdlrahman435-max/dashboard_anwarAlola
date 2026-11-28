<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\AcademicYearAuditLog;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AcademicYearLifecycleServiceFixesTest extends TestCase
{
    use RefreshDatabase;

    private function createUser(string $role = 'admin', array $permissions = []): User
    {
        return User::create([
            'name' => 'User ' . uniqid(),
            'name_ar' => 'مستخدم اختبار',
            'username' => 'usr_' . uniqid(),
            'password' => Hash::make('password123'),
            'role' => $role,
            'permissions' => $permissions ?: null,
            'is_active' => true,
        ]);
    }

    public function test_archived_year_cannot_be_edited_via_update_until_reopened(): void
    {
        $admin = $this->createUser('admin');
        Sanctum::actingAs($admin);

        $archived = AcademicYear::create([
            'name' => '2024-2025',
            'hijri_year' => '1446-1447هـ',
            'start_date' => '2024-09-01',
            'end_date' => '2025-06-30',
            'status' => 'archived',
            'is_current' => false,
        ]);

        // Mutating archived year metadata must be blocked with 423 ARCHIVED_YEAR_READONLY
        $this->putJson("/api/academic-years/{$archived->id}", [
            'name' => '2024-2025-edited',
            'hijri_year' => '1446-1447',
        ])->assertStatus(423)
          ->assertJsonPath('code', 'ARCHIVED_YEAR_READONLY');

        $this->assertSame('2024-2025', $archived->fresh()->name);

        // Attempting to change status off archived via update still points to reopen endpoint
        $this->putJson("/api/academic-years/{$archived->id}", [
            'status' => 'active',
        ])->assertStatus(422)
          ->assertJsonPath('code', 'USE_REOPEN_ENDPOINT');

        // Reopening with documented reason allows subsequent edit
        $this->postJson("/api/academic-years/{$archived->id}/reopen", [
            'reason' => 'إعادة فتح مؤقتة لتصحيح اسم العام الهجري في الأرشيف',
        ])->assertOk();

        $this->putJson("/api/academic-years/{$archived->id}", [
            'hijri_year' => '1446-1447هـ المعدل',
        ])->assertOk()
          ->assertJsonPath('academic_year.hijri_year', '1446-1447هـ المعدل');
    }

    public function test_single_date_update_validates_against_existing_opposite_boundary(): void
    {
        $admin = $this->createUser('admin');
        Sanctum::actingAs($admin);

        $upcoming = AcademicYear::create([
            'name' => '2028-2029',
            'start_date' => '2028-09-01',
            'end_date' => '2029-06-30',
            'status' => 'upcoming',
            'is_current' => false,
        ]);

        // Valid single end_date update (without sending start_date in payload)
        $this->putJson("/api/academic-years/{$upcoming->id}", [
            'end_date' => '2029-07-15',
        ])->assertOk()
          ->assertJsonPath('academic_year.end_date', '2029-07-15');

        // Invalid single end_date <= existing start_date
        $this->putJson("/api/academic-years/{$upcoming->id}", [
            'end_date' => '2028-08-15',
        ])->assertStatus(422);

        // Invalid single start_date >= existing end_date
        $this->putJson("/api/academic-years/{$upcoming->id}", [
            'start_date' => '2029-08-01',
        ])->assertStatus(422);
    }

    public function test_hijri_year_changes_are_recorded_in_audit_log_diff(): void
    {
        $admin = $this->createUser('admin');
        Sanctum::actingAs($admin);

        $year = AcademicYear::create([
            'name' => '2029-2030',
            'hijri_year' => '1451-1452هـ',
            'start_date' => '2029-09-01',
            'end_date' => '2030-06-30',
            'status' => 'upcoming',
            'is_current' => false,
        ]);

        $this->putJson("/api/academic-years/{$year->id}", [
            'hijri_year' => '1451-1452',
        ])->assertOk();

        $log = AcademicYearAuditLog::where('academic_year_id', $year->id)
            ->where('action', 'updated')
            ->latest('id')
            ->firstOrFail();

        $this->assertSame('1451-1452هـ', $log->meta['before']['hijri_year'] ?? null);
        $this->assertSame('1451-1452', $log->meta['after']['hijri_year'] ?? null);
    }

    public function test_audit_logs_endpoint_matches_audit_permission_consistently(): void
    {
        $year = AcademicYear::where('is_current', true)->firstOrFail();

        $supWithAudit = $this->createUser('supervisor', [
            'academicYears' => ['actions' => ['audit']],
        ]);
        Sanctum::actingAs($supWithAudit);
        $this->getJson("/api/academic-years/{$year->id}/audit-logs")
            ->assertOk()
            ->assertJsonPath('success', true);

        $supWithoutAudit = $this->createUser('supervisor', [
            'academicYears' => ['actions' => ['view_archived']],
        ]);
        Sanctum::actingAs($supWithoutAudit);
        $this->getJson("/api/academic-years/{$year->id}/audit-logs")
            ->assertForbidden();
    }
}
