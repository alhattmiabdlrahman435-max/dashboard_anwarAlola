<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Grade;
use App\Models\Notification;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\Subject;
use App\Models\TeacherSubject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class FinalExamNullVsZeroTest extends TestCase
{
    use RefreshDatabase;

    public function test_null_zero_and_positive_final_exam_distinction_and_completion(): void
    {
        $year = AcademicYear::where('is_active', true)->first() ?? AcademicYear::create([
            'name' => '2026-2027-g02',
            'is_active' => true,
        ]);

        $admin = User::create([
            'name' => 'Admin User',
            'username' => 'admin_g02',
            'password' => bcrypt('password'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        $schoolClass = SchoolClass::create([
            'grade_ar' => 'الصف الثامن',
            'grade_en' => 'Grade 8',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);

        $subject = Subject::create([
            'name_ar' => 'الرياضيات',
            'name_en' => 'Mathematics',
        ]);

        TeacherSubject::create([
            'teacher_id' => $admin->id,
            'class_id' => $schoolClass->id,
            'subject_id' => $subject->id,
        ]);

        $stNull = Student::create([
            'student_code' => 'G02-1',
            'name_ar' => 'طالب غير مرصود',
            'name_en' => 'Null Student',
            'class_id' => $schoolClass->id,
        ]);
        $stZero = Student::create([
            'student_code' => 'G02-2',
            'name_ar' => 'طالب صفر فعلي',
            'name_en' => 'Zero Student',
            'class_id' => $schoolClass->id,
        ]);
        $stPos = Student::create([
            'student_code' => 'G02-3',
            'name_ar' => 'طالب درجة موجبة',
            'name_en' => 'Positive Student',
            'class_id' => $schoolClass->id,
        ]);

        Grade::create([
            'academic_year_id' => $year->id,
            'student_id' => $stNull->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 0,
            'is_control' => false,
            'coursework' => 18,
            'final_exam' => null,
        ]);
        Grade::create([
            'academic_year_id' => $year->id,
            'student_id' => $stZero->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 0,
            'is_control' => false,
            'coursework' => 18,
            'final_exam' => 0,
        ]);
        Grade::create([
            'academic_year_id' => $year->id,
            'student_id' => $stPos->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 0,
            'is_control' => false,
            'coursework' => 18,
            'final_exam' => 25.5,
        ]);

        // 1. Check Teacher API (getByClassAndSubject)
        $resTeacher = $this->actingAs($admin)
            ->getJson("/api/grades/class/{$schoolClass->id}/subject/{$subject->id}?academic_year_id={$year->id}");
        $resTeacher->assertStatus(200);
        $byId = collect($resTeacher->json('grades'))->keyBy('studentId');

        $this->assertNull($byId[(string)$stNull->id]['firstTerm']['finalExam']);
        $this->assertFalse($byId[(string)$stNull->id]['firstTerm']['isFinalSaved']);

        $this->assertSame(0, $byId[(string)$stZero->id]['firstTerm']['finalExam']);
        $this->assertTrue($byId[(string)$stZero->id]['firstTerm']['isFinalSaved']);

        $this->assertSame(25.5, $byId[(string)$stPos->id]['firstTerm']['finalExam']);
        $this->assertTrue($byId[(string)$stPos->id]['firstTerm']['isFinalSaved']);

        // 2. Check Admin API (getByClass)
        $resAdmin = $this->actingAs($admin)
            ->getJson("/api/grades/class/{$schoolClass->id}?academic_year_id={$year->id}");
        $resAdmin->assertStatus(200);
        $adminById = collect($resAdmin->json('students'))->keyBy('studentId');

        $mNull = $adminById[(string)$stNull->id]['grades']['term1']['الرياضيات'];
        $this->assertNull($mNull['finalExam']);
        $this->assertFalse($mNull['final_recorded']);

        $mZero = $adminById[(string)$stZero->id]['grades']['term1']['الرياضيات'];
        $this->assertSame(0, $mZero['finalExam']);
        $this->assertTrue($mZero['final_recorded']);

        $mPos = $adminById[(string)$stPos->id]['grades']['term1']['الرياضيات'];
        $this->assertSame(25.5, $mPos['finalExam']);
        $this->assertTrue($mPos['final_recorded']);

        // 3. Check completion notification does NOT fire while stNull has final_exam = NULL
        $this->actingAs($admin)->postJson("/api/grades/detailed/bulk?academic_year_id={$year->id}", [
            'items' => [
                [
                    'student_id' => $stZero->id,
                    'subject_id' => $subject->id,
                    'term' => '1',
                    'month' => 'final',
                    'final_exam' => 0,
                ],
            ],
        ])->assertStatus(200);
        $this->assertEquals(0, Notification::where('title', 'like', '%درجات جاهزة للمراجعة%')->count());

        // 4. Clearing final_exam to NULL via bulk persists NULL in DB
        $this->actingAs($admin)->postJson("/api/grades/detailed/bulk?academic_year_id={$year->id}", [
            'items' => [
                [
                    'student_id' => $stPos->id,
                    'subject_id' => $subject->id,
                    'term' => '1',
                    'month' => 'final',
                    'final_exam' => null,
                ],
            ],
        ])->assertStatus(200);

        $cleared = Grade::where('student_id', $stPos->id)->where('month', 0)->first();
        $this->assertNull($cleared->final_exam);
    }
}
