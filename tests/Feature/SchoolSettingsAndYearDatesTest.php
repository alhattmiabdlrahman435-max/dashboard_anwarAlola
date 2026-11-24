<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Schedule;
use App\Models\SchoolClass;
use App\Models\SchoolHoliday;
use App\Models\Subject;
use App\Models\TeacherSubject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SchoolSettingsAndYearDatesTest extends TestCase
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

    public function test_public_school_settings_hijri_year_overlap_prevention_dynamic_student_code_and_selective_copy(): void
    {
        // 1. Public school settings works without auth
        $this->getJson('/api/school-settings/public')
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonStructure(['settings' => ['school_name_ar', 'working_days', 'weekend_days', 'periods_per_day']]);

        $admin = $this->createUser('admin');
        $teacher = $this->createUser('teacher');

        // Non-admin cannot update settings
        Sanctum::actingAs($teacher);
        $this->putJson('/api/school-settings', ['school_name_ar' => 'تعديل غير مصرح'])->assertStatus(403);

        // Admin updates official settings
        Sanctum::actingAs($admin);
        $this->putJson('/api/school-settings', [
            'school_name_ar' => 'مدارس أنوار العلى الرسمية',
            'principal_name_ar' => 'أ. مدير المدرسة',
        ])->assertOk()->assertJsonPath('settings.school_name_ar', 'مدارس أنوار العلى الرسمية');

        // 2. Academic year requires start_date & end_date and rejects overlap
        $y1 = AcademicYear::where('is_current', true)->firstOrFail();
        $y1->update(['start_date' => '2026-09-01', 'end_date' => '2027-06-30', 'hijri_year' => '1448-1449هـ']);

        $this->postJson('/api/academic-years', ['name' => '2027-2028'])->assertStatus(422);

        // Overlapping range rejected with 422 ACADEMIC_YEAR_DATE_OVERLAP
        $this->postJson('/api/academic-years', [
            'name' => '2027-2028-overlap',
            'hijri_year' => '1449هـ',
            'start_date' => '2027-05-01',
            'end_date' => '2028-04-30',
            'status' => 'upcoming',
        ])->assertStatus(422)->assertJsonPath('code', 'ACADEMIC_YEAR_DATE_OVERLAP');

        // Non-overlapping upcoming year with hijri_year succeeds
        $y2Res = $this->postJson('/api/academic-years', [
            'name' => '2028-2029',
            'hijri_year' => '1450-1451هـ',
            'start_date' => '2028-09-01',
            'end_date' => '2029-06-30',
            'status' => 'upcoming',
        ])->assertStatus(201)->assertJsonPath('academic_year.hijri_year', '1450-1451هـ');
        $y2Id = $y2Res->json('academic_year.id');

        // 3. Dynamic student_code uses active year prefix (2028 instead of hardcoded 2026)
        $parent = $this->createUser('parent');
        $cls = SchoolClass::create(['grade_ar' => 'السابع', 'grade_en' => 'Grade 7', 'section_ar' => 'أ', 'section_en' => 'A']);
        $studentRes = $this->withHeader('X-Academic-Year-Id', (string) $y2Id)
            ->postJson('/api/students', [
                'name_ar' => 'طالب 2028',
                'class_id' => $cls->id,
                'parent_id' => $parent->id,
                'tuition_fee' => 1000,
            ])->assertStatus(201);
        $this->assertStringStartsWith('2028', (string) $studentRes->json('student.student_code'));

        // 4. Selective setup copy preview + execute without modifying source year
        $sub = Subject::create(['name_ar' => 'الرياضيات', 'name_en' => 'Math']);
        Schedule::create(['academic_year_id' => $y1->id, 'class_id' => $cls->id, 'subject_id' => $sub->id, 'day_of_week' => 'saturday', 'period' => 1]);
        TeacherSubject::create(['academic_year_id' => $y1->id, 'teacher_id' => $teacher->id, 'class_id' => $cls->id, 'subject_id' => $sub->id]);
        SchoolHoliday::create(['academic_year_id' => $y1->id, 'name' => 'إجازة العيد', 'start_date' => '2027-03-20', 'end_date' => '2027-03-25', 'type' => 'official']);

        $this->postJson("/api/academic-years/{$y2Id}/copy-setup/preview", [
            'source_year_id' => $y1->id,
            'modules' => ['schedules', 'teacher_subjects', 'holidays'],
        ])->assertOk()
            ->assertJsonPath('preview.modules.schedules.source_count', 1)
            ->assertJsonPath('preview.modules.teacher_subjects.source_count', 1)
            ->assertJsonPath('preview.modules.holidays.source_count', 1);

        $this->postJson("/api/academic-years/{$y2Id}/copy-setup/execute", [
            'source_year_id' => $y1->id,
            'modules' => ['schedules', 'teacher_subjects', 'holidays'],
        ])->assertOk()
            ->assertJsonPath('result.copied.schedules', 1)
            ->assertJsonPath('result.copied.teacher_subjects', 1)
            ->assertJsonPath('result.copied.holidays', 1);

        // Source year intact, target year populated, audit log recorded
        $this->assertEquals(1, Schedule::where('academic_year_id', $y1->id)->count());
        $this->assertEquals(1, Schedule::where('academic_year_id', $y2Id)->count());
        $this->assertDatabaseHas('academic_year_audit_logs', [
            'academic_year_id' => $y2Id,
            'action' => 'setup_copied',
        ]);
    }
}
