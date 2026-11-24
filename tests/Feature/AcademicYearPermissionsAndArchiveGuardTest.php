<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Grade;
use App\Models\Payment;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\Subject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AcademicYearPermissionsAndArchiveGuardTest extends TestCase
{
    use RefreshDatabase;

    private function createUser(string $role = 'admin', array $permissions = []): User
    {
        return User::create([
            'name' => 'User ' . uniqid(),
            'name_ar' => 'مستخدم',
            'username' => 'usr_' . uniqid(),
            'email' => 'u_' . uniqid() . '@test.local',
            'password' => bcrypt('password'),
            'role' => $role,
            'permissions' => $permissions ?: null,
            'is_active' => true,
        ]);
    }

    public function test_group_a_routes_are_exempt_while_group_c_routes_block_unauthorized_archive_access(): void
    {
        $yArchived = AcademicYear::create([
            'name' => '2025-2026',
            'start_date' => '2025-09-01',
            'end_date' => '2026-06-30',
            'status' => 'archived',
            'is_current' => false,
        ]);

        // Teacher cannot view archived year via forged header (Group C -> 403)
        $teacher = $this->createUser('teacher');
        Sanctum::actingAs($teacher);

        $this->withHeader('X-Academic-Year-Id', (string) $yArchived->id)
            ->getJson('/api/students')
            ->assertStatus(403)
            ->assertJsonPath('code', 'ARCHIVED_YEAR_ACCESS_DENIED');

        // Group A routes remain accessible even if archived header is present
        $this->withHeader('X-Academic-Year-Id', (string) $yArchived->id)
            ->getJson('/api/me')
            ->assertOk();

        $this->withHeader('X-Academic-Year-Id', (string) $yArchived->id)
            ->postJson('/api/user/fcm-token', ['fcm_token' => 'tok_1234567890'])
            ->assertOk();

        // /api/academic-years hides archived years from users lacking view_archived
        $listRes = $this->getJson('/api/academic-years')->assertOk();
        $ids = collect($listRes->json('academic_years'))->pluck('id')->all();
        $this->assertNotContains($yArchived->id, $ids);

        // Supervisor WITH view_archived can READ archived year (200), still blocked on WRITE (423), and blocked on reopen (403)
        $supWithView = $this->createUser('supervisor', [
            'students' => ['actions' => ['view', 'create'], 'scope' => 'all'],
            'academicYears' => ['actions' => ['view_archived']],
        ]);
        Sanctum::actingAs($supWithView);

        $this->withHeader('X-Academic-Year-Id', (string) $yArchived->id)
            ->getJson('/api/students')
            ->assertOk();

        $this->withHeader('X-Academic-Year-Id', (string) $yArchived->id)
            ->postJson('/api/students', ['name_ar' => 'محاولة كتابة'])
            ->assertStatus(423)
            ->assertJsonPath('code', 'ARCHIVED_YEAR_READONLY');

        $this->postJson("/api/academic-years/{$yArchived->id}/reopen", [
            'reason' => 'محاولة فتح بدون صلاحية إعادة الفتح',
        ])->assertStatus(403);
    }

    public function test_legacy_null_or_previous_year_notifications_never_leak_unpublished_new_year_grades(): void
    {
        $y1 = AcademicYear::create([
            'name' => '2025-2026',
            'start_date' => '2025-09-01',
            'end_date' => '2026-06-30',
            'status' => 'archived',
            'is_current' => false,
        ]);
        $y2 = AcademicYear::where('is_current', true)->firstOrFail();

        $cls = SchoolClass::create([
            'grade_ar' => 'الصف الثاني', 'grade_en' => 'Grade 2',
            'section_ar' => 'أ', 'section_en' => 'A',
        ]);
        $subject = Subject::create(['name_ar' => 'العلوم', 'name_en' => 'Science']);
        $parent = $this->createUser('parent');
        $student = Student::create([
            'student_code' => 'ST-LEAK-1',
            'name_ar' => 'أحمد',
            'name_en' => 'Ahmed',
            'class_id' => $cls->id,
            'parent_id' => $parent->id,
            'is_active' => true,
        ]);

        // Draft unpublished grade in Year 2
        Grade::create([
            'academic_year_id' => $y2->id,
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 1,
            'is_control' => false,
            'written' => 45,
        ]);

        // Published notification from Year 1 AND a legacy NULL-year notification
        DB::table('notifications')->insert([
            [
                'academic_year_id' => $y1->id,
                'title' => 'اعتماد درجات العام الماضي',
                'content' => 'تم الاعتماد',
                'type' => 'grade_published:term1:m1',
                'is_read' => 0,
                'student_id' => $student->id,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'academic_year_id' => null,
                'title' => 'إشعار قديم بلا عام',
                'content' => 'تم الاعتماد',
                'type' => 'grade_published:term1:m1',
                'is_read' => 0,
                'student_id' => $student->id,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);

        Sanctum::actingAs($parent);

        // Parent MUST see 0 grades in Year 2 until Year 2 itself is published (AY-02)
        $this->getJson("/api/grades/detailed/{$student->id}")
            ->assertOk()
            ->assertJsonCount(0, 'grades');
    }

    public function test_student_transcript_enforces_strict_authorization_and_school_reports_isolate_years(): void
    {
        $y1 = AcademicYear::create([
            'name' => '2025-2026',
            'start_date' => '2025-09-01',
            'end_date' => '2026-06-30',
            'status' => 'archived',
            'is_current' => false,
        ]);
        $y2 = AcademicYear::where('is_current', true)->firstOrFail();

        $cls = SchoolClass::create([
            'grade_ar' => 'الصف الثالث', 'grade_en' => 'Grade 3',
            'section_ar' => 'أ', 'section_en' => 'A',
        ]);
        $parentA = $this->createUser('parent');
        $parentB = $this->createUser('parent');
        $teacher = $this->createUser('teacher');
        $admin = $this->createUser('admin');

        $student = Student::create([
            'student_code' => 'ST-TR-1',
            'name_ar' => 'خالد',
            'name_en' => 'Khaled',
            'class_id' => $cls->id,
            'parent_id' => $parentA->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);

        // Transcript authorization (AY-09)
        Sanctum::actingAs($parentB);
        $this->getJson("/api/students/{$student->id}/transcript")->assertStatus(403);

        Sanctum::actingAs($teacher);
        $this->getJson("/api/students/{$student->id}/transcript")->assertStatus(403);

        Sanctum::actingAs($parentA);
        $this->getJson("/api/students/{$student->id}/transcript")->assertOk();

        // SchoolReportController year isolation (AY-08): payment in Year 1 MUST NOT appear in Year 2 report
        Payment::create([
            'academic_year_id' => $y1->id,
            'student_id' => $student->id,
            'amount' => 700,
            'payment_date' => '2025-10-01',
            'reference_no' => 'PAY-Y1-001',
            'recorded_by' => $admin->id,
        ]);
        Payment::create([
            'academic_year_id' => $y2->id,
            'student_id' => $student->id,
            'amount' => 250,
            'payment_date' => '2026-10-01',
            'reference_no' => 'PAY-Y2-001',
            'recorded_by' => $admin->id,
        ]);

        Sanctum::actingAs($admin);
        $this->getJson("/api/school-reports/finance?class_ids[]={$cls->id}")
            ->assertOk()
            ->assertJsonPath('totals.paid', 250);

        $this->withHeader('X-Academic-Year-Id', (string) $y1->id)
            ->getJson("/api/school-reports/finance?class_ids[]={$cls->id}")
            ->assertOk()
            ->assertJsonPath('totals.paid', 700);
    }

    public function test_compare_endpoint_requires_compare_permission_and_scopes_by_class(): void
    {
        $y2 = AcademicYear::where('is_current', true)->firstOrFail();
        $cls1 = SchoolClass::create(['grade_ar' => 'الأول', 'grade_en' => 'G1', 'section_ar' => 'أ', 'section_en' => 'A']);
        $cls2 = SchoolClass::create(['grade_ar' => 'الأول', 'grade_en' => 'G1', 'section_ar' => 'ب', 'section_en' => 'B']);
        $parent = $this->createUser('parent');

        $s1 = Student::create(['student_code' => 'C1', 'name_ar' => 'س1', 'name_en' => 'S1', 'class_id' => $cls1->id, 'parent_id' => $parent->id, 'is_active' => true]);
        $s2 = Student::create(['student_code' => 'C2', 'name_ar' => 'س2', 'name_en' => 'S2', 'class_id' => $cls2->id, 'parent_id' => $parent->id, 'is_active' => true]);

        StudentEnrollment::create(['student_id' => $s1->id, 'academic_year_id' => $y2->id, 'class_id' => $cls1->id, 'status' => 'active', 'tuition_fee' => 500]);
        StudentEnrollment::create(['student_id' => $s2->id, 'academic_year_id' => $y2->id, 'class_id' => $cls2->id, 'status' => 'active', 'tuition_fee' => 900]);

        // Supervisor without academicYears.compare -> 403
        $supNoCompare = $this->createUser('supervisor', [
            'students' => ['actions' => ['view'], 'scope' => 'class', 'scope_ids' => [$cls1->id]],
        ]);
        Sanctum::actingAs($supNoCompare);
        $this->getJson('/api/academic-years/compare')->assertStatus(403);

        // Supervisor with compare + class scope -> sees ONLY cls1 totals (500, 1 student)
        $supScoped = $this->createUser('supervisor', [
            'students' => ['actions' => ['view'], 'scope' => 'class', 'scope_ids' => [$cls1->id]],
            'academicYears' => ['actions' => ['compare']],
        ]);
        Sanctum::actingAs($supScoped);
        $this->getJson('/api/academic-years/compare')
            ->assertOk()
            ->assertJsonPath('comparison.0.students_count', 1)
            ->assertJsonPath('comparison.0.total_required', 500);
    }
}
