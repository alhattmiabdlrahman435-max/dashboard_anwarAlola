<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AuditFixesVerificationTest extends TestCase
{
    use RefreshDatabase;

    private function createActiveYear(): AcademicYear
    {
        return AcademicYear::firstOrCreate(
            ['name' => '2026-2027'],
            [
                'start_date' => '2026-09-01',
                'end_date' => '2027-06-30',
                'status' => 'active',
                'is_current' => true,
            ]
        );
    }

    public function test_parent_can_view_own_child_finance_even_when_class_id_is_null_and_blocked_for_other_parent(): void
    {
        $this->createActiveYear();

        $parent1 = User::create([
            'name' => 'ولي أمر 1',
            'name_ar' => 'ولي أمر 1',
            'username' => 'parent1_audit',
            'password' => Hash::make('secret123'),
            'role' => 'parent',
            'is_active' => true,
        ]);

        $parent2 = User::create([
            'name' => 'ولي أمر 2',
            'name_ar' => 'ولي أمر 2',
            'username' => 'parent2_audit',
            'password' => Hash::make('secret123'),
            'role' => 'parent',
            'is_active' => true,
        ]);

        $student = Student::create([
            'name_ar' => 'طالب بدون فصل',
            'name_en' => 'Unassigned Student',
            'student_code' => 'AUD-001',
            'parent_id' => $parent1->id,
            'class_id' => null,
            'tuition_fee' => 5000,
            'is_active' => true,
        ]);

        Sanctum::actingAs($parent1);
        $this->getJson("/api/finance/student/{$student->id}")
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('tuition.total_fees', 5000);

        Sanctum::actingAs($parent2);
        $this->getJson("/api/finance/student/{$student->id}")
            ->assertForbidden();
    }

    public function test_add_payment_rejects_duplicate_reference_no_with_422(): void
    {
        $this->createActiveYear();

        $admin = User::create([
            'name' => 'مدير النظام',
            'name_ar' => 'مدير النظام',
            'username' => 'admin_audit',
            'password' => Hash::make('secret123'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        $class = SchoolClass::create([
            'grade_ar' => 'الأول',
            'grade_en' => 'Grade 1',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);

        $student = Student::create([
            'name_ar' => 'طالب مالية',
            'name_en' => 'Finance Student',
            'student_code' => 'AUD-002',
            'class_id' => $class->id,
            'tuition_fee' => 3000,
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin);

        $this->postJson('/api/finance/payment', [
            'student_id' => $student->id,
            'amount' => 1000,
            'payment_date' => '2026-10-01',
            'reference_no' => 'REF-UNIQ-100',
        ])->assertOk()->assertJsonPath('success', true);

        $this->postJson('/api/finance/payment', [
            'student_id' => $student->id,
            'amount' => 500,
            'payment_date' => '2026-10-02',
            'reference_no' => 'REF-UNIQ-100',
        ])->assertStatus(422);
    }

    public function test_class_index_orders_without_mysql_field_error_on_sqlite(): void
    {
        $this->createActiveYear();

        $admin = User::create([
            'name' => 'مدير الفصول',
            'name_ar' => 'مدير الفصول',
            'username' => 'admin_classes',
            'password' => Hash::make('secret123'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        Sanctum::actingAs($admin);

        $this->getJson('/api/classes')
            ->assertOk()
            ->assertJsonPath('success', true);
    }

    public function test_backup_restore_enforces_admin_and_returns_404_for_missing_archive(): void
    {
        $this->createActiveYear();

        $teacher = User::create([
            'name' => 'معلم',
            'name_ar' => 'معلم',
            'username' => 'teacher_backup',
            'password' => Hash::make('secret123'),
            'role' => 'teacher',
            'is_active' => true,
        ]);

        $admin = User::create([
            'name' => 'مدير النسخ',
            'name_ar' => 'مدير النسخ',
            'username' => 'admin_backup',
            'password' => Hash::make('secret123'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        Sanctum::actingAs($teacher);
        $this->postJson('/api/backups/restore', [
            'file_name' => 'non_existent_backup.zip',
        ])->assertForbidden();

        Sanctum::actingAs($admin);
        $this->postJson('/api/backups/restore', [
            'file_name' => 'non_existent_backup.zip',
        ])->assertStatus(404);
    }
}
