<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\AcademicYearAuditLog;
use App\Models\Grade;
use App\Models\Notification;
use App\Models\Report;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\Subject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use LogicException;
use Tests\TestCase;

class AcademicYearInvariantsAndLocksTest extends TestCase
{
    use RefreshDatabase;

    private function createUser(string $role = 'admin', array $permissions = []): User
    {
        return User::create([
            'name' => 'User ' . uniqid(),
            'name_ar' => 'مستخدم تجريبي',
            'username' => 'usr_' . uniqid(),
            'email' => 'u_' . uniqid() . '@test.local',
            'password' => bcrypt('password'),
            'role' => $role,
            'permissions' => $permissions ?: null,
            'is_active' => true,
        ]);
    }

    private function seedClassSubjectStudent(AcademicYear $year): array
    {
        $cls = SchoolClass::first() ?? SchoolClass::create([
            'grade_ar' => 'الصف الأول',
            'grade_en' => 'Grade 1',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);
        $subject = Subject::first() ?? Subject::create([
            'name_ar' => 'الرياضيات',
            'name_en' => 'Math',
        ]);
        $parent = $this->createUser('parent');
        $student = Student::create([
            'student_code' => 'ST-' . uniqid(),
            'name_ar' => 'طالب اختبار',
            'name_en' => 'Test Student',
            'class_id' => $cls->id,
            'parent_id' => $parent->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);
        StudentEnrollment::create([
            'student_id' => $student->id,
            'academic_year_id' => $year->id,
            'class_id' => $cls->id,
            'status' => 'active',
            'tuition_fee' => 1000,
        ]);

        return [$cls, $subject, $student, $parent];
    }

    public function test_bootstrap_state_blocks_operational_routes_and_forces_first_year_active_current(): void
    {
        // Wipe seeded default academic year to simulate empty bootstrap DB
        DB::table('academic_years')->delete();

        $admin = $this->createUser('admin');
        Sanctum::actingAs($admin);

        // Operational route returns 409 NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED
        $this->getJson('/api/students')
            ->assertStatus(409)
            ->assertJsonPath('code', 'NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED');

        // Cannot create first year as archived
        $this->postJson('/api/academic-years', [
            'name' => '2026-2027',
            'status' => 'archived',
        ])->assertStatus(422);

        // First created year is automatically active + is_current = true
        $res = $this->postJson('/api/academic-years', [
            'name' => '2026-2027',
            'start_date' => '2026-09-01',
            'end_date' => '2027-06-30',
            'status' => 'upcoming',
            'is_current' => false,
        ])->assertStatus(201);

        $res->assertJsonPath('academic_year.status', 'active')
            ->assertJsonPath('academic_year.is_current', true);

        // Operational route now succeeds
        $this->getJson('/api/students')->assertOk();
    }

    public function test_atomic_close_of_current_year_requires_replacement_and_maintains_single_current_invariant(): void
    {
        $admin = $this->createUser('admin');
        Sanctum::actingAs($admin);

        $y1 = AcademicYear::where('is_current', true)->firstOrFail();
        $y2 = AcademicYear::create([
            'name' => '2027-2028',
            'start_date' => '2027-09-01',
            'end_date' => '2028-06-30',
            'status' => 'upcoming',
            'is_current' => false,
        ]);

        // Closing current year without replacement fails with 422
        $this->postJson("/api/academic-years/{$y1->id}/close", [
            'reason' => 'نهاية العام',
        ])->assertStatus(422);

        // Atomic close WITH replacement succeeds
        $this->postJson("/api/academic-years/{$y1->id}/close", [
            'replacement_year_id' => $y2->id,
            'reason' => 'إغلاق العام 2026-2027 والانتقال إلى 2027-2028',
        ])->assertOk()
          ->assertJsonPath('academic_year.status', 'archived')
          ->assertJsonPath('academic_year.is_current', false);

        $this->assertEquals(1, AcademicYear::where('is_current', true)->count());
        $this->assertTrue($y2->fresh()->is_current);
        $this->assertEquals('active', $y2->fresh()->status);
        $this->assertNotNull($y1->fresh()->closed_at);
        $this->assertEquals($admin->id, $y1->fresh()->closed_by);
    }

    public function test_force_archived_edit_bypass_is_removed_and_reopen_requires_reason_and_immutable_audit_log(): void
    {
        $admin = $this->createUser('admin');
        Sanctum::actingAs($admin);

        $yCurrent = AcademicYear::where('is_current', true)->firstOrFail();
        $yArchived = AcademicYear::create([
            'name' => '2025-2026',
            'start_date' => '2025-09-01',
            'end_date' => '2026-06-30',
            'status' => 'archived',
            'is_current' => false,
        ]);
        [$cls, $subject, $student] = $this->seedClassSubjectStudent($yArchived);

        // force_archived_edit=1 MUST NOT bypass archived lock
        $this->withHeader('X-Academic-Year-Id', (string) $yArchived->id)
            ->postJson('/api/grades/detailed', [
                'student_id' => $student->id,
                'subject_id' => $subject->id,
                'term' => 'term1',
                'month' => 'm1',
                'hw_grade' => 10,
                'att_grade' => 10,
                'beh_grade' => 10,
                'oral_grade' => 10,
                'wrt_grade' => 40,
                'force_archived_edit' => true,
            ])->assertStatus(423)
              ->assertJsonPath('code', 'ARCHIVED_YEAR_READONLY');

        // Second-round grading also rejects force_archived_edit=1
        $this->postJson('/api/academic-years/promotion/second-round', [
            'academic_year_id' => $yArchived->id,
            'student_id' => $student->id,
            'scores' => [['subject_id' => $subject->id, 'second_round_score' => 60]],
            'force_archived_edit' => true,
        ])->assertStatus(423);

        // Reopen without valid reason fails 422
        $this->postJson("/api/academic-years/{$yArchived->id}/reopen", [
            'reason' => 'قصير',
        ])->assertStatus(422);

        // Reopen with valid reason succeeds, keeps is_current = false, and writes immutable audit log
        $this->postJson("/api/academic-years/{$yArchived->id}/reopen", [
            'reason' => 'تصحيح خطأ رصد موثّق بقرار مدير المدرسة رقم 14',
        ])->assertOk()
          ->assertJsonPath('academic_year.status', 'active')
          ->assertJsonPath('academic_year.is_current', false);

        $this->assertTrue($yCurrent->fresh()->is_current);

        $log = AcademicYearAuditLog::where('academic_year_id', $yArchived->id)
            ->where('action', 'reopened')
            ->firstOrFail();

        $this->assertStringContainsString('تصحيح خطأ رصد', $log->reason);

        // Audit log immutability check
        $this->expectException(LogicException::class);
        $log->delete();
    }

    public function test_independent_grade_locks_and_financial_date_locks(): void
    {
        $admin = $this->createUser('admin');
        Sanctum::actingAs($admin);

        $year = AcademicYear::where('is_current', true)->firstOrFail();
        [$cls, $subject, $student] = $this->seedClassSubjectStudent($year);

        // 1. Lock Term 1 Month 1 grades only
        $lockRes = $this->postJson('/api/grade-locks', [
            'term' => '1',
            'scope_type' => 'month',
            'month' => 1,
            'class_id' => $cls->id,
            'reason' => 'اعتماد نتائج الشهر الأول',
        ])->assertStatus(201);
        $gradeLockId = $lockRes->json('grade_lock.id');

        // Saving Term 1 Month 1 is blocked with 423 GRADE_PERIOD_LOCKED
        $this->postJson('/api/grades/detailed', [
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'term' => 'term1',
            'month' => 'm1',
            'hw_grade' => 10, 'att_grade' => 10, 'beh_grade' => 10, 'oral_grade' => 10, 'wrt_grade' => 40,
        ])->assertStatus(423)->assertJsonPath('code', 'GRADE_PERIOD_LOCKED');

        // Saving Term 1 Month 2 is NOT blocked
        $this->postJson('/api/grades/detailed', [
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'term' => 'term1',
            'month' => 'm2',
            'hw_grade' => 10, 'att_grade' => 10, 'beh_grade' => 10, 'oral_grade' => 10, 'wrt_grade' => 40,
        ])->assertOk();

        // Financial payments are NOT blocked by grade lock
        $this->postJson('/api/finance/payment', [
            'student_id' => $student->id,
            'amount' => 100,
            'payment_date' => '2026-10-05',
        ])->assertOk();

        // 2. Create independent Financial Date Lock until 2026-10-15
        $this->postJson('/api/financial-locks', [
            'locked_until_date' => '2026-10-15',
            'reason' => 'إقفال حسابات منتصف أكتوبر',
        ])->assertStatus(201);

        // Payment on or before 2026-10-15 is blocked with 423 FINANCE_DATE_LOCKED
        $this->postJson('/api/finance/payment', [
            'student_id' => $student->id,
            'amount' => 50,
            'payment_date' => '2026-10-10',
        ])->assertStatus(423)->assertJsonPath('code', 'FINANCE_DATE_LOCKED');

        // Payment after 2026-10-15 is allowed
        $this->postJson('/api/finance/payment', [
            'student_id' => $student->id,
            'amount' => 50,
            'payment_date' => '2026-10-20',
        ])->assertOk();

        // Unlocking grade lock restores Month 1 entry
        $this->deleteJson("/api/grade-locks/{$gradeLockId}")->assertOk();
        $this->postJson('/api/grades/detailed', [
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'term' => 'term1',
            'month' => 'm1',
            'hw_grade' => 12, 'att_grade' => 12, 'beh_grade' => 10, 'oral_grade' => 10, 'wrt_grade' => 45,
        ])->assertOk();
    }

    public function test_grade_excel_commit_and_report_delete_all_and_attendance_submission_respect_academic_year(): void
    {
        $admin = $this->createUser('admin');
        Sanctum::actingAs($admin);

        $y1 = AcademicYear::create([
            'name' => '2025-2026',
            'start_date' => '2025-09-01',
            'end_date' => '2026-06-30',
            'status' => 'archived',
            'is_current' => false,
        ]);
        $y2 = AcademicYear::where('is_current', true)->firstOrFail();
        [$cls, $subject, $student] = $this->seedClassSubjectStudent($y2);

        // Seed archived Year 1 final grade
        $y1Grade = Grade::create([
            'academic_year_id' => $y1->id,
            'student_id' => $student->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 0,
            'is_control' => false,
            'coursework' => 18,
            'final_exam' => 27,
        ]);

        // Commit reconciliation in Year 2 (AY-01): must NOT overwrite Year 1 grade
        $this->postJson('/api/grades/excel/commit', [
            'class_id' => $cls->id,
            'term' => 1,
            'overwrite_existing' => true,
            'rows' => [
                [
                    'is_included' => true,
                    'matched_student' => ['id' => $student->id, 'name_ar' => $student->name_ar],
                    'grades' => [
                        (string) $subject->id => ['work' => 10, 'exam' => 15],
                    ],
                ],
            ],
        ])->assertOk();

        $this->assertEquals(27.0, (float) $y1Grade->fresh()->final_exam);
        $this->assertEquals(15.0, (float) Grade::where('academic_year_id', $y2->id)
            ->where('student_id', $student->id)
            ->where('subject_id', $subject->id)
            ->where('term', 1)
            ->where('month', 0)
            ->value('final_exam'));

        // Report::deleteAll (AY-05): must preserve Year 1 archived reports
        $r1 = Report::create([
            'academic_year_id' => $y1->id,
            'student_id' => $student->id,
            'teacher_id' => $admin->id,
            'type' => 'academic',
            'description' => 'بلاغ عام سابق',
        ]);
        $r2 = Report::create([
            'academic_year_id' => $y2->id,
            'student_id' => $student->id,
            'teacher_id' => $admin->id,
            'type' => 'academic',
            'description' => 'بلاغ العام الحالي',
        ]);

        $this->deleteJson('/api/reports-delete-all')->assertOk();
        $this->assertDatabaseHas('reports', ['id' => $r1->id]);
        $this->assertDatabaseMissing('reports', ['id' => $r2->id]);

        // Attendance submission (AY-03): must populate academic_year_id
        $sup = $this->createUser('preparation_supervisor');
        DB::table('supervisor_classes')->insert(['supervisor_id' => $sup->id, 'class_id' => $cls->id]);
        Sanctum::actingAs($sup);

        $todayStr = today()->toDateString();
        $this->postJson("/api/supervisor/classes/{$cls->id}/submit-attendance", [
            'attendance' => [
                ['student_id' => $student->id, 'status' => 'present'],
            ],
        ])->assertOk();

        $this->assertDatabaseHas('attendance_submissions', [
            'class_id' => $cls->id,
            'record_date' => $todayStr,
            'academic_year_id' => $y2->id,
        ]);
    }

    public function test_audit_backfill_command_is_read_only_and_detects_ambiguous_records_without_guessing(): void
    {
        $y2 = AcademicYear::where('is_current', true)->firstOrFail();
        $admin = $this->createUser('admin');
        [$cls, , $student] = $this->seedClassSubjectStudent($y2);

        // Insert 1 ambiguous attendance_submission (outside any year date range, no attendance rows)
        DB::table('attendance_submissions')->insert([
            'academic_year_id' => null,
            'class_id' => $cls->id,
            'record_date' => '2020-01-15',
            'submitted_by' => $admin->id,
            'created_at' => '2020-01-15 08:00:00',
            'updated_at' => '2020-01-15 08:00:00',
        ]);

        // Insert 1 ambiguous grade_published notification (outside any year date range)
        DB::table('notifications')->insert([
            'academic_year_id' => null,
            'title' => 'إشعار قديم غامض',
            'content' => 'محتوى قديم',
            'type' => 'grade_published:term1:m1',
            'is_read' => 0,
            'student_id' => $student->id,
            'created_at' => '2020-01-15 08:00:00',
            'updated_at' => '2020-01-15 08:00:00',
        ]);

        Artisan::call('academic-year:audit-backfill', ['--json' => true]);
        $report = json_decode(Artisan::output(), true);

        $this->assertTrue($report['read_only']);
        $this->assertEquals(1, $report['attendance_submissions']['ambiguous_count']);
        $this->assertEquals(1, $report['notifications']['ambiguous_count']);
        $this->assertEquals(1, $report['notifications']['ambiguous_grade_published_count']);

        // Confirm read-only: rows remain NULL (zero guessing, zero mutation)
        $this->assertEquals(1, DB::table('attendance_submissions')->whereNull('academic_year_id')->count());
        $this->assertEquals(1, DB::table('notifications')->whereNull('academic_year_id')->count());
    }
}
