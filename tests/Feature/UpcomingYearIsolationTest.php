<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\AcademicYearAuditLog;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\Subject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class UpcomingYearIsolationTest extends TestCase
{
    use RefreshDatabase;

    private function createAdmin(): User
    {
        return User::create([
            'name' => 'Admin ' . uniqid(),
            'name_ar' => 'مدير تجريبي',
            'username' => 'adm_' . uniqid(),
            'email' => 'a_' . uniqid() . '@test.local',
            'password' => bcrypt('password'),
            'role' => 'admin',
            'is_active' => true,
        ]);
    }

    public function test_upcoming_year_blocks_disallowed_operations_and_protects_global_students(): void
    {
        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);

        $current = AcademicYear::where('is_current', true)->firstOrFail();
        $upcoming = AcademicYear::create([
            'name' => '2027-2028',
            'start_date' => '2027-09-01',
            'end_date' => '2028-06-30',
            'is_current' => false,
            'status' => 'upcoming',
        ]);

        $cls = SchoolClass::create([
            'grade_ar' => 'السابع',
            'grade_en' => 'Grade 7',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);
        $subject = Subject::create(['name_ar' => 'الرياضيات', 'name_en' => 'Math']);
        $student = Student::create([
            'student_code' => 'STU-UP-1',
            'name_ar' => 'طالب عام حالي',
            'class_id' => $cls->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);
        StudentEnrollment::create([
            'student_id' => $student->id,
            'academic_year_id' => $current->id,
            'class_id' => $cls->id,
            'status' => 'active',
            'origin' => 'direct',
            'tuition_fee' => 1000,
        ]);

        // 1. Default upcoming policy blocks grades with 423 UPCOMING_YEAR_POLICY_BLOCKED
        $this->withHeader('X-Academic-Year-Id', (string) $upcoming->id)
            ->postJson('/api/grades/detailed', [
                'student_id' => $student->id,
                'subject_id' => $subject->id,
                'term' => 'term1',
                'month' => 'm1',
                'hw_grade' => 10, 'att_grade' => 10, 'beh_grade' => 10, 'oral_grade' => 10, 'wrt_grade' => 40,
            ])
            ->assertStatus(423)
            ->assertJsonPath('code', 'UPCOMING_YEAR_POLICY_BLOCKED')
            ->assertJsonPath('policy_key', 'allow_grades');

        // 2. Default upcoming policy protects global student record from PUT/DELETE
        $this->withHeader('X-Academic-Year-Id', (string) $upcoming->id)
            ->putJson("/api/students/{$student->id}", ['name_ar' => 'تعديل غير مصرح'])
            ->assertStatus(423)
            ->assertJsonPath('code', 'UPCOMING_YEAR_GLOBAL_STUDENT_PROTECTED');

        $this->withHeader('X-Academic-Year-Id', (string) $upcoming->id)
            ->deleteJson("/api/students/{$student->id}")
            ->assertStatus(423)
            ->assertJsonPath('code', 'UPCOMING_YEAR_GLOBAL_STUDENT_PROTECTED');

        $this->assertEquals('طالب عام حالي', $student->fresh()->name_ar);

        // 3. Admin updates upcoming year policy to enable grades -> logged in audit log & grades allowed
        $this->putJson("/api/academic-years/{$upcoming->id}/policies", [
            'allow_grades' => true,
        ])->assertOk()->assertJsonPath('academic_year.policies_json.allow_grades', true);

        $this->assertDatabaseHas('academic_year_audit_logs', [
            'academic_year_id' => $upcoming->id,
            'action' => 'updated',
        ]);

        $this->withHeader('X-Academic-Year-Id', (string) $upcoming->id)
            ->postJson('/api/grades/detailed', [
                'student_id' => $student->id,
                'subject_id' => $subject->id,
                'term' => 'term1',
                'month' => 'm1',
                'hw_grade' => 10, 'att_grade' => 10, 'beh_grade' => 10, 'oral_grade' => 10, 'wrt_grade' => 40,
            ])
            ->assertOk();
    }
}
