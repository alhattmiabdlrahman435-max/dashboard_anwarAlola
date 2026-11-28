<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Grade;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\Subject;
use App\Models\TeacherSubject;
use App\Models\User;
use App\Services\TopStudentsService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TopStudentsSelectionTest extends TestCase
{
    use RefreshDatabase;

    private AcademicYear $year;
    private Subject $math;
    private User $teacher;
    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $this->year = AcademicYear::firstOrCreate(
            ['name' => '2026-2027'],
            [
                'start_date' => '2026-09-01',
                'end_date' => '2027-06-30',
                'is_current' => true,
                'status' => 'active',
            ]
        );
        $this->math = Subject::firstOrCreate(
            ['name_ar' => 'الرياضيات'],
            [
                'name_en' => 'Math',
                'default_type' => 'basic',
            ]
        );
        $this->teacher = User::create([
            'name' => 'معلم',
            'username' => 't_top_test',
            'password' => bcrypt('123456'),
            'role' => 'teacher',
        ]);
        $this->admin = User::create([
            'name' => 'مدير',
            'username' => 'admin_top_test',
            'password' => bcrypt('123456'),
            'role' => 'admin',
        ]);
    }

    private function makeClass(string $gradeAr, string $sectionAr, string $branch): SchoolClass
    {
        $cls = SchoolClass::create([
            'grade_ar' => $gradeAr,
            'grade_en' => $gradeAr,
            'section_ar' => $sectionAr,
            'section_en' => $sectionAr,
            'branch' => $branch,
        ]);
        TeacherSubject::create([
            'academic_year_id' => $this->year->id,
            'class_id' => $cls->id,
            'subject_id' => $this->math->id,
            'teacher_id' => $this->teacher->id,
            'subject_type' => 'basic',
        ]);
        return $cls;
    }

    private function makeStudentWithScore(SchoolClass $cls, string $nameAr, ?float $finalExam, float $coursework = 20): Student
    {
        $st = Student::create([
            'student_code' => 'ST-' . random_int(10000, 99999),
            'name_ar' => $nameAr,
            'name_en' => $nameAr,
            'class_id' => $cls->id,
            'tuition_fee' => 0,
        ]);
        StudentEnrollment::create([
            'academic_year_id' => $this->year->id,
            'student_id' => $st->id,
            'class_id' => $cls->id,
            'status' => 'active',
        ]);
        if ($finalExam !== null) {
            Grade::create([
                'academic_year_id' => $this->year->id,
                'student_id' => $st->id,
                'subject_id' => $this->math->id,
                'term' => 1,
                'month' => 0,
                'coursework' => $coursework,
                'final_exam' => $finalExam,
                'is_control' => false,
            ]);
        }
        return $st;
    }

    public function test_boys_kg_to_grade_6_picks_top_5_per_section(): void
    {
        $c1 = $this->makeClass('الصف الثالث', 'أ', 'boys');
        $c2 = $this->makeClass('الصف الثالث', 'ب', 'boys');

        foreach ([30, 29, 28, 27, 26, 20] as $idx => $fe) {
            $this->makeStudentWithScore($c1, "طالب أ {$idx}", $fe);
            $this->makeStudentWithScore($c2, "طالب ب {$idx}", $fe);
        }

        $groups = TopStudentsService::compute(collect([$c1, $c2]), 'term1', $this->year->id);
        $this->assertCount(2, $groups);
        $this->assertSame('per_section', $groups[0]['selection_mode']);
        $this->assertCount(5, $groups[0]['top_students']);
        $this->assertCount(5, $groups[1]['top_students']);
    }

    public function test_boys_grade_7_to_12_merges_sections_for_top_5_per_grade(): void
    {
        $b1 = $this->makeClass('الصف السابع', 'أ', 'boys');
        $b2 = $this->makeClass('الصف السابع', 'ب', 'boys');
        $g1 = $this->makeClass('الصف السابع', 'ج', 'girls');

        // Section أ has 4 top students, Section ب has 2 top students -> combined top 5 = 4 from أ + 1 from ب
        $this->makeStudentWithScore($b1, 'أ1', 30); // 50
        $this->makeStudentWithScore($b1, 'أ2', 29); // 49
        $this->makeStudentWithScore($b1, 'أ3', 27); // 47
        $this->makeStudentWithScore($b1, 'أ4', 25); // 45
        $this->makeStudentWithScore($b2, 'ب1', 28); // 48
        $this->makeStudentWithScore($b2, 'ب2', 24); // 44 -> 6th overall, excluded!
        // Girls section ج must NEVER mix with boys!
        $this->makeStudentWithScore($g1, 'طالبة ج', 30);

        $groups = TopStudentsService::compute(collect([$b1, $b2, $g1]), 'term1', $this->year->id);
        $boysGroup = collect($groups)->firstWhere('branch', 'boys');
        $girlsGroup = collect($groups)->firstWhere('branch', 'girls');

        $this->assertSame('per_grade', $boysGroup['selection_mode']);
        $this->assertCount(5, $boysGroup['top_students']);
        $this->assertSame(['أ1', 'أ2', 'ب1', 'أ3', 'أ4'], array_column($boysGroup['top_students'], 'name_ar'));

        $this->assertSame('per_section', $girlsGroup['selection_mode']);
        $this->assertCount(1, $girlsGroup['top_students']);
        $this->assertSame('طالبة ج', $girlsGroup['top_students'][0]['name_ar']);
    }

    public function test_girls_branch_merges_grade_1_grade_2_grade_10_and_keeps_others_per_section(): void
    {
        $g1a = $this->makeClass('الصف الأول', 'ب', 'girls');
        $g1b = $this->makeClass('الصف الأول', 'ج', 'girls');
        $g10a = $this->makeClass('الصف العاشر', 'ج', 'girls');
        $g10b = $this->makeClass('الصف العاشر', 'د', 'girls');
        $g12 = $this->makeClass('الصف الثالث الثانوي', 'ج', 'girls');

        foreach ([$g1a, $g1b, $g10a, $g10b] as $cls) {
            $this->makeStudentWithScore($cls, "طالبة {$cls->section_ar} 1", 30);
            $this->makeStudentWithScore($cls, "طالبة {$cls->section_ar} 2", 28);
            $this->makeStudentWithScore($cls, "طالبة {$cls->section_ar} 3", 25);
        }
        $this->makeStudentWithScore($g12, 'ثانوية 1', 80); // Ministerial 20+80=100

        $groups = TopStudentsService::compute(collect([$g1a, $g1b, $g10a, $g10b, $g12]), 'term1', $this->year->id);
        $this->assertCount(3, $groups); // Grade 1 merged, Grade 10 merged, Grade 12 per_section
        $this->assertSame('per_grade', $groups[0]['selection_mode']);
        $this->assertCount(6, $groups[0]['top_students']); // 2 at 50 + 2 at 48 + 2 at 45 (tie at 5th!)
        $this->assertSame('per_grade', $groups[1]['selection_mode']);
        $this->assertSame('per_section', $groups[2]['selection_mode']);
        $this->assertCount(1, $groups[2]['top_students']); // < 5 eligible students
    }

    public function test_ties_at_fifth_alphabetical_order_zero_score_valid_and_incomplete_excluded(): void
    {
        $cls = $this->makeClass('الصف التاسع', 'أ', 'boys');

        // Created out of alphabetical order; IDs must NOT determine rank order
        $this->makeStudentWithScore($cls, 'يوسف', 70); // 90 -> rank 1
        $this->makeStudentWithScore($cls, 'احمد', 70); // 90 -> rank 1 (before يوسف alphabetically)
        $this->makeStudentWithScore($cls, 'باسم', 65); // 85 -> rank 2
        $this->makeStudentWithScore($cls, 'جهاد', 60); // 80 -> rank 3
        $this->makeStudentWithScore($cls, 'وليد', 55); // 75 -> rank 4 (5th slot, tied!)
        $this->makeStudentWithScore($cls, 'خالد', 55); // 75 -> rank 4 (6th slot, tied at 5th cutoff!)
        $this->makeStudentWithScore($cls, 'سالم', 50); // 70 -> excluded
        $this->makeStudentWithScore($cls, 'ناقص', null); // null final_exam -> excluded incomplete
        $this->makeStudentWithScore($cls, 'صفر مسجل', 0, 0); // 0 is recorded, NOT incomplete!

        $groups = TopStudentsService::compute(collect([$cls]), 'term1', $this->year->id);
        $top = $groups[0]['top_students'];

        $this->assertSame(8, $groups[0]['eligible_count']); // 'صفر مسجل' IS eligible, 'ناقص' is NOT
        $this->assertSame(1, $groups[0]['incomplete_count']);
        $this->assertCount(6, $top); // Includes both خالد and وليد tied at cutoff!
        $this->assertSame(['احمد', 'يوسف', 'باسم', 'جهاد', 'خالد', 'وليد'], array_column($top, 'name_ar'));
        $this->assertSame([1, 1, 2, 3, 4, 4], array_column($top, 'rank'));
    }

    public function test_top_students_api_endpoint_returns_groups(): void
    {
        $cls = $this->makeClass('الصف الخامس', 'أ', 'boys');
        $this->makeStudentWithScore($cls, 'طالب تجريبي', 30);

        $response = $this->actingAs($this->admin)->getJson("/api/grades/top-students?scope=term1&branch=boys&class_id={$cls->id}");
        $response->assertStatus(200)
            ->assertJsonPath('success', true)
            ->assertJsonPath('groups.0.branch', 'boys')
            ->assertJsonPath('groups.0.top_students.0.name_ar', 'طالب تجريبي');
    }
}
