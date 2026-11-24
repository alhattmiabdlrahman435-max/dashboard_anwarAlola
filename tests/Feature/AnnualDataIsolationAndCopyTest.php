<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Schedule;
use App\Models\SchoolClass;
use App\Models\Subject;
use App\Models\SupervisorClass;
use App\Models\TeacherSubject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AnnualDataIsolationAndCopyTest extends TestCase
{
    use RefreshDatabase;

    private function createUser(string $role = 'admin'): User
    {
        return User::create([
            'name' => 'User ' . uniqid(),
            'name_ar' => 'مستخدم',
            'username' => 'u_' . uniqid(),
            'email' => 'u_' . uniqid() . '@test.local',
            'password' => bcrypt('password'),
            'role' => $role,
            'is_active' => true,
        ]);
    }

    public function test_schedules_teacher_subjects_supervisor_classes_and_exam_committees_are_isolated_per_academic_year(): void
    {
        $admin = $this->createUser('admin');
        $teacher1 = $this->createUser('teacher');
        $teacher2 = $this->createUser('teacher');
        $supervisor = $this->createUser('supervisor');
        Sanctum::actingAs($admin);

        $y1 = AcademicYear::where('is_current', true)->firstOrFail();
        $y2 = AcademicYear::create([
            'name' => '2027-2028',
            'start_date' => '2027-09-01',
            'end_date' => '2028-06-30',
            'is_current' => false,
            'status' => 'upcoming',
        ]);

        $cls = SchoolClass::create(['grade_ar' => 'السابع', 'grade_en' => 'Grade 7', 'section_ar' => 'أ', 'section_en' => 'A']);
        $math = Subject::create(['name_ar' => 'الرياضيات', 'name_en' => 'Math']);
        $science = Subject::create(['name_ar' => 'العلوم', 'name_en' => 'Science']);

        // 1. teacher_subjects composite unique allows same (class_id, subject_id) across different years
        TeacherSubject::create(['academic_year_id' => $y1->id, 'teacher_id' => $teacher1->id, 'class_id' => $cls->id, 'subject_id' => $math->id]);
        TeacherSubject::create(['academic_year_id' => $y2->id, 'teacher_id' => $teacher2->id, 'class_id' => $cls->id, 'subject_id' => $math->id]);
        $this->assertEquals(2, TeacherSubject::where('class_id', $cls->id)->where('subject_id', $math->id)->count());

        // 2. supervisor_classes composite unique allows same (supervisor_id, class_id) across different years
        SupervisorClass::create(['academic_year_id' => $y1->id, 'supervisor_id' => $supervisor->id, 'class_id' => $cls->id]);
        SupervisorClass::create(['academic_year_id' => $y2->id, 'supervisor_id' => $supervisor->id, 'class_id' => $cls->id]);
        $this->assertEquals(2, SupervisorClass::where('supervisor_id', $supervisor->id)->where('class_id', $cls->id)->count());

        // 3. ScheduleController::store & index isolate schedules per year (saving Y2 NEVER deletes Y1!)
        $this->withHeader('X-Academic-Year-Id', (string) $y1->id)
            ->postJson('/api/schedules', [
                'class_id' => $cls->id,
                'schedule' => ['saturday' => ['الرياضيات']],
            ])->assertOk();

        $this->withHeader('X-Academic-Year-Id', (string) $y2->id)
            ->postJson('/api/schedules', [
                'class_id' => $cls->id,
                'schedule' => ['saturday' => ['العلوم']],
            ])->assertOk();

        $this->assertEquals($math->id, Schedule::where('academic_year_id', $y1->id)->where('class_id', $cls->id)->where('day_of_week', 'saturday')->where('period', 1)->value('subject_id'));
        $this->assertEquals($science->id, Schedule::where('academic_year_id', $y2->id)->where('class_id', $cls->id)->where('day_of_week', 'saturday')->where('period', 1)->value('subject_id'));

        $y1Res = $this->withHeader('X-Academic-Year-Id', (string) $y1->id)->getJson('/api/schedules')->assertOk();
        $y2Res = $this->withHeader('X-Academic-Year-Id', (string) $y2->id)->getJson('/api/schedules')->assertOk();
        $this->assertEquals('الرياضيات', $y1Res->json('schedules.السابع - أ.saturday.0'));
        $this->assertEquals('العلوم', $y2Res->json('schedules.السابع - أ.saturday.0'));

        // 4. ControlBoardController::saveCommittees & committees isolate exam_committees per year
        $this->withHeader('X-Academic-Year-Id', (string) $y1->id)
            ->postJson('/api/control/board/committees', ['count' => 3])
            ->assertOk()
            ->assertJsonCount(3, 'committees');

        // Enable grades/control policy on y2 so control board write is allowed
        $this->putJson("/api/academic-years/{$y2->id}/policies", ['allow_grades' => true])->assertOk();

        $this->withHeader('X-Academic-Year-Id', (string) $y2->id)
            ->postJson('/api/control/board/committees', ['count' => 5])
            ->assertOk()
            ->assertJsonCount(5, 'committees');

        // Year 1 still has 3 committees; Year 2 has 5
        $this->assertEquals(3, DB::table('exam_committees')->where('academic_year_id', $y1->id)->count());
        $this->assertEquals(5, DB::table('exam_committees')->where('academic_year_id', $y2->id)->count());
    }
}
