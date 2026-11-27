<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Grade;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\Subject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class TransferCourseworkTest extends TestCase
{
    use RefreshDatabase;

    public function test_transfer_coursework_does_not_overwrite_or_default_final_exam_to_zero(): void
    {
        $year = AcademicYear::where('is_active', true)->first() ?? AcademicYear::create([
            'name' => '2026-2027-test',
            'is_active' => true,
        ]);

        $admin = User::create([
            'name' => 'Admin User',
            'username' => 'admin_test',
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

        // Case 1: Student with monthly grades (sum = 150 -> coursework = 10) and NO month=0 row
        $studentNoFinal = Student::create([
            'student_code' => 'TEST-CW-001',
            'name_ar' => 'طالب بدون نهائي',
            'name_en' => 'Student No Final',
            'class_id' => $schoolClass->id,
        ]);

        // Case 2: Student with monthly grades and existing month=0 row where final_exam is NULL
        $studentNullFinal = Student::create([
            'student_code' => 'TEST-CW-002',
            'name_ar' => 'طالب بنهائي NULL',
            'name_en' => 'Student Null Final',
            'class_id' => $schoolClass->id,
        ]);

        // Case 3: Student with monthly grades and existing month=0 row where final_exam is 24.50
        $studentExistingFinal = Student::create([
            'student_code' => 'TEST-CW-003',
            'name_ar' => 'طالب بنهائي مرصود',
            'name_en' => 'Student Existing Final',
            'class_id' => $schoolClass->id,
        ]);

        foreach ([$studentNoFinal, $studentNullFinal, $studentExistingFinal] as $st) {
            Grade::create([
                'academic_year_id' => $year->id,
                'student_id' => $st->id,
                'subject_id' => $subject->id,
                'term' => 1,
                'month' => 1,
                'is_control' => false,
                'homework' => 15,
                'attendance' => 15,
                'behavior' => 10,
                'oral' => 10,
                'written' => 100 - 50, // 50 -> total 100
            ]);
            Grade::create([
                'academic_year_id' => $year->id,
                'student_id' => $st->id,
                'subject_id' => $subject->id,
                'term' => 1,
                'month' => 2,
                'is_control' => false,
                'written' => 50, // total 50 -> sum300 = 150 -> cw = 10
            ]);
        }

        Grade::create([
            'academic_year_id' => $year->id,
            'student_id' => $studentNullFinal->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 0,
            'is_control' => false,
            'coursework' => 5,
            'final_exam' => null,
        ]);

        Grade::create([
            'academic_year_id' => $year->id,
            'student_id' => $studentExistingFinal->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 0,
            'is_control' => false,
            'coursework' => 5,
            'final_exam' => 24.50,
        ]);

        $response = $this->actingAs($admin)->postJson('/api/grades/transfer-coursework?academic_year_id=' . $year->id, [
            'class_id' => $schoolClass->id,
            'term' => '1',
            'subject_id' => $subject->id,
        ]);

        $response->assertStatus(200)->assertJson(['success' => true]);

        // Case 1: Newly created month=0 row MUST have coursework=10 and final_exam=NULL (NOT 0)
        $g1 = Grade::where('student_id', $studentNoFinal->id)->where('month', 0)->first();
        $this->assertNotNull($g1);
        $this->assertEquals(10.0, (float) $g1->coursework);
        $this->assertNull($g1->final_exam);

        // Case 2: Existing month=0 row with NULL final_exam MUST remain NULL
        $g2 = Grade::where('student_id', $studentNullFinal->id)->where('month', 0)->first();
        $this->assertNotNull($g2);
        $this->assertEquals(10.0, (float) $g2->coursework);
        $this->assertNull($g2->final_exam);

        // Case 3: Existing month=0 row with final_exam=24.50 MUST remain 24.50
        $g3 = Grade::where('student_id', $studentExistingFinal->id)->where('month', 0)->first();
        $this->assertNotNull($g3);
        $this->assertEquals(10.0, (float) $g3->coursework);
        $this->assertEquals(24.5, (float) $g3->final_exam);
    }
}
