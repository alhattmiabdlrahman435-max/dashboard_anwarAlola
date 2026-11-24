<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\AcademicYearAuditLog;
use App\Models\Report;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AcademicYearPromotionAndRollbackTest extends TestCase
{
    use RefreshDatabase;

    private function createUser(string $role = 'admin', array $permissions = []): User
    {
        return User::create([
            'name' => 'User ' . uniqid(),
            'name_ar' => 'مستخدم',
            'username' => 'u_' . uniqid(),
            'email' => 'u_' . uniqid() . '@test.local',
            'password' => bcrypt('password'),
            'role' => $role,
            'permissions' => $permissions ?: null,
            'is_active' => true,
        ]);
    }

    public function test_rollback_preserves_direct_enrollments_checks_reports_logs_audit_and_keeps_single_current_invariant(): void
    {
        $admin = $this->createUser('admin');
        $teacher = $this->createUser('teacher');

        $fromYear = AcademicYear::where('is_current', true)->firstOrFail();
        $toYear = AcademicYear::create([
            'name' => '2027-2028',
            'start_date' => '2027-09-01',
            'end_date' => '2028-06-30',
            'is_current' => false,
            'status' => 'upcoming',
        ]);

        $cls7 = SchoolClass::create(['grade_ar' => 'السابع', 'grade_en' => 'Grade 7', 'section_ar' => 'أ', 'section_en' => 'A']);
        $cls8 = SchoolClass::create(['grade_ar' => 'الثامن', 'grade_en' => 'Grade 8', 'section_ar' => 'أ', 'section_en' => 'A']);

        $promotedStudent = Student::create([
            'student_code' => 'STU-PRO-1',
            'name_ar' => 'طالب مرحّل',
            'class_id' => $cls7->id,
            'tuition_fee' => 1500,
            'is_active' => true,
        ]);
        StudentEnrollment::create([
            'student_id' => $promotedStudent->id,
            'academic_year_id' => $fromYear->id,
            'class_id' => $cls7->id,
            'status' => 'promoted',
            'origin' => 'direct',
            'tuition_fee' => 1500,
        ]);
        // Promoted enrollment in toYear
        StudentEnrollment::create([
            'student_id' => $promotedStudent->id,
            'academic_year_id' => $toYear->id,
            'class_id' => $cls8->id,
            'status' => 'active',
            'origin' => 'promoted',
            'tuition_fee' => 1800,
        ]);

        // Direct new student registered directly in toYear (MUST survive rollback!)
        $directStudent = Student::create([
            'student_code' => 'STU-DIR-1',
            'name_ar' => 'طالب مسجل مباشرة',
            'class_id' => $cls8->id,
            'tuition_fee' => 1800,
            'is_active' => true,
        ]);
        StudentEnrollment::create([
            'student_id' => $directStudent->id,
            'academic_year_id' => $toYear->id,
            'class_id' => $cls8->id,
            'status' => 'active',
            'origin' => 'direct',
            'tuition_fee' => 1800,
        ]);

        // 1. Unauthorized user cannot rollback
        Sanctum::actingAs($teacher);
        $this->postJson('/api/academic-years/promotion/rollback', [
            'from_year_id' => $fromYear->id,
            'to_year_id' => $toYear->id,
        ])->assertStatus(403);

        // 2. Rollback is blocked if toYear already has a Report
        Sanctum::actingAs($admin);
        $rep = Report::create([
            'academic_year_id' => $toYear->id,
            'student_id' => $promotedStudent->id,
            'teacher_id' => $admin->id,
            'type' => 'academic',
            'description' => 'بلاغ في العام الهدف',
        ]);
        $this->postJson('/api/academic-years/promotion/rollback', [
            'from_year_id' => $fromYear->id,
            'to_year_id' => $toYear->id,
        ])->assertStatus(422);
        $rep->delete();

        // 3. Rollback succeeds: removes promoted enrollment, preserves direct enrollment, logs audit, keeps single current
        $this->postJson('/api/academic-years/promotion/rollback', [
            'from_year_id' => $fromYear->id,
            'to_year_id' => $toYear->id,
        ])->assertOk()
            ->assertJsonPath('removed_count', 1)
            ->assertJsonPath('preserved_direct_count', 1);

        $this->assertDatabaseMissing('student_enrollments', [
            'student_id' => $promotedStudent->id,
            'academic_year_id' => $toYear->id,
        ]);
        $this->assertDatabaseHas('student_enrollments', [
            'student_id' => $directStudent->id,
            'academic_year_id' => $toYear->id,
            'origin' => 'direct',
        ]);
        $this->assertEquals(1, AcademicYear::where('is_current', true)->count());
        $this->assertTrue((bool) $fromYear->fresh()->is_current);
        $this->assertDatabaseHas('academic_year_audit_logs', [
            'academic_year_id' => $toYear->id,
            'action' => 'promotion_rolled_back',
        ]);

        // 4. Dashboard stats isolates student count & required tuition per academic year
        $this->withHeader('X-Academic-Year-Id', (string) $fromYear->id)
            ->getJson('/api/dashboard/stats')
            ->assertOk()
            ->assertJsonPath('stats.total_students', 1)
            ->assertJsonPath('stats.total_required_fees', 1500);

        $this->withHeader('X-Academic-Year-Id', (string) $toYear->id)
            ->getJson('/api/dashboard/stats')
            ->assertOk()
            ->assertJsonPath('stats.total_students', 1)
            ->assertJsonPath('stats.total_required_fees', 1800);
    }
}
