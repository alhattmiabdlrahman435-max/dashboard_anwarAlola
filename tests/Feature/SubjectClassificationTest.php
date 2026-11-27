<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Grade;
use App\Models\Schedule;
use App\Models\SchoolClass;
use App\Models\SchoolSetting;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\Subject;
use App\Models\TeacherSubject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class SubjectClassificationTest extends TestCase
{
    use RefreshDatabase;

    private function seedBase(): array
    {
        $year = AcademicYear::where('is_current', true)->first() ?? AcademicYear::create([
            'name' => '2026-2027-sc',
            'is_active' => true,
            'is_current' => true,
            'status' => 'active',
        ]);

        $admin = User::create([
            'name' => 'Admin SC',
            'username' => 'admin_sc',
            'password' => bcrypt('password'),
            'role' => 'admin',
            'is_active' => true,
        ]);

        $teacher = User::create([
            'name' => 'Teacher SC',
            'username' => 'teacher_sc',
            'password' => bcrypt('password'),
            'role' => 'teacher',
            'is_active' => true,
        ]);

        $classA = SchoolClass::create([
            'grade_ar' => 'الصف السابع',
            'grade_en' => 'Grade 7',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);

        $classB = SchoolClass::create([
            'grade_ar' => 'الصف الثامن',
            'grade_en' => 'Grade 8',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);

        return compact('year', 'admin', 'teacher', 'classA', 'classB');
    }

    public function test_basic_and_descriptive_creation_and_per_class_override_and_default_sync(): void
    {
        $base = $this->seedBase();
        $this->actingAs($base['admin']);

        // 1. Create basic and descriptive subjects
        $resBasic = $this->postJson('/api/subjects', [
            'name_ar' => 'الفيزياء الحديثة',
            'name_en' => 'Modern Physics',
            'default_type' => 'basic',
        ])->assertStatus(201);

        $resDesc = $this->postJson('/api/subjects', [
            'name_ar' => 'التربية الرياضية',
            'name_en' => 'PE',
            'default_type' => 'descriptive',
            'show_in_grade_sheet' => true,
            'show_in_certificate' => false,
        ])->assertStatus(201);

        $physics = Subject::find($resBasic->json('subject.id'));
        $pe = Subject::find($resDesc->json('subject.id'));
        $this->assertEquals('basic', $physics->default_type);
        $this->assertEquals('descriptive', $pe->default_type);
        $this->assertTrue((bool) $pe->show_in_grade_sheet);
        $this->assertFalse((bool) $pe->show_in_certificate);

        // 2. Same subject basic in classA and descriptive in classB with independent visibility
        $this->postJson("/api/classes/{$base['classA']->id}/subjects", [
            'subjects' => [$physics->name_ar, $pe->name_ar],
            'subject_configs' => [
                $physics->name_ar => ['subject_type' => 'basic'],
                $pe->name_ar => [
                    'subject_type' => 'descriptive',
                    'show_in_grade_sheet' => false,
                    'show_in_certificate' => true,
                ],
            ],
        ])->assertOk();

        $this->postJson("/api/classes/{$base['classB']->id}/subjects", [
            'subjects' => [$pe->name_ar],
            'subject_configs' => [
                $pe->name_ar => ['subject_type' => 'basic'], // custom override for classB
            ],
        ])->assertOk();

        $tsA = TeacherSubject::where('class_id', $base['classA']->id)->where('subject_id', $pe->id)->first();
        $tsB = TeacherSubject::where('class_id', $base['classB']->id)->where('subject_id', $pe->id)->first();
        $this->assertEquals('descriptive', $tsA->subject_type);
        $this->assertFalse((bool) $tsA->is_custom_type);
        $this->assertFalse((bool) $tsA->show_in_grade_sheet);
        $this->assertTrue((bool) $tsA->show_in_certificate);

        $this->assertEquals('basic', $tsB->subject_type);
        $this->assertTrue((bool) $tsB->is_custom_type);

        // 3. Change default_type on PE with apply_scope=current_year -> preserves classB custom override
        $this->putJson("/api/subjects/{$pe->id}", [
            'default_type' => 'basic',
            'apply_scope' => 'current_year',
        ])->assertOk()
          ->assertJsonPath('classification_sync.updated_assignments', 1)
          ->assertJsonPath('classification_sync.preserved_custom_count', 1);

        $this->assertEquals('basic', $tsA->fresh()->subject_type);
        $this->assertEquals('basic', $tsB->fresh()->subject_type);
    }

    public function test_blocks_changing_type_when_grades_exist_unless_confirmed_and_preserves_grades(): void
    {
        $base = $this->seedBase();
        $this->actingAs($base['admin']);

        $math = Subject::create(['name_ar' => 'الرياضيات', 'name_en' => 'Math', 'default_type' => 'basic']);
        TeacherSubject::create([
            'academic_year_id' => $base['year']->id,
            'teacher_id' => $base['teacher']->id,
            'class_id' => $base['classA']->id,
            'subject_id' => $math->id,
            'subject_type' => 'basic',
        ]);
        $student = Student::create([
            'name_ar' => 'طالب اختبار',
            'name_en' => 'Test Student',
            'class_id' => $base['classA']->id,
            'student_code' => 'SC-100',
        ]);
        Grade::create([
            'academic_year_id' => $base['year']->id,
            'student_id' => $student->id,
            'subject_id' => $math->id,
            'term' => 1,
            'month' => 0,
            'coursework' => 18,
            'final_exam' => 26,
            'is_control' => false,
        ]);

        // 4a. Direct change blocked with 422
        $this->postJson("/api/classes/{$base['classA']->id}/subjects", [
            'subjects' => [$math->name_ar],
            'subject_configs' => [
                $math->name_ar => ['subject_type' => 'descriptive'],
            ],
        ])->assertStatus(422)
          ->assertJsonPath('requires_grade_confirmation', true);

        // 4b. Explicit administrative confirmation allowed and grades preserved
        $this->postJson("/api/classes/{$base['classA']->id}/subjects", [
            'subjects' => [$math->name_ar],
            'subject_configs' => [
                $math->name_ar => ['subject_type' => 'descriptive'],
            ],
            'confirm_with_existing_grades' => true,
        ])->assertOk();

        $grade = Grade::where('student_id', $student->id)->where('subject_id', $math->id)->first();
        $this->assertEquals(26.0, (float) $grade->final_exam);
        $this->assertEquals(18.0, (float) $grade->coursework);
    }

    public function test_schedule_only_subject_is_not_activated_for_grades_or_results(): void
    {
        $base = $this->seedBase();
        $this->actingAs($base['admin']);

        $assigned = Subject::create(['name_ar' => 'العلوم', 'name_en' => 'Science', 'default_type' => 'basic']);
        $scheduleOnly = Subject::create(['name_ar' => 'الرياضة', 'name_en' => 'Sports', 'default_type' => 'descriptive']);

        TeacherSubject::create([
            'academic_year_id' => $base['year']->id,
            'teacher_id' => $base['teacher']->id,
            'class_id' => $base['classA']->id,
            'subject_id' => $assigned->id,
            'subject_type' => 'basic',
        ]);

        Schedule::create([
            'academic_year_id' => $base['year']->id,
            'class_id' => $base['classA']->id,
            'subject_id' => $scheduleOnly->id,
            'day_of_week' => 'sunday',
            'period' => 1,
        ]);

        $res = $this->getJson("/api/classes/{$base['classA']->id}")->assertOk();
        $cls = $res->json('class');
        $subjectNames = collect($cls['subjects'])->pluck('name_ar')->all();

        $this->assertContains('العلوم', $subjectNames);
        $this->assertNotContains('الرياضة', $subjectNames);
    }

    public function test_null_vs_zero_and_incomplete_basic_and_dynamic_control_and_historical_protection(): void
    {
        $this->withoutExceptionHandling();
        $base = $this->seedBase();
        $this->actingAs($base['admin']);

        // Create subjects with IDs well beyond 1..4 to prove zero hardcoded IDs in Control
        for ($i = 1; $i <= 4; $i++) {
            Subject::create(['name_ar' => "مادة قديمة {$i}", 'name_en' => "Old {$i}", 'default_type' => 'basic']);
        }
        $basicSub = Subject::create(['name_ar' => 'مادة أساسية ديناميكية', 'name_en' => 'Dynamic Basic', 'default_type' => 'basic']);
        $descSub = Subject::create(['name_ar' => 'التربية الفنية', 'name_en' => 'Art', 'default_type' => 'descriptive']);

        TeacherSubject::create([
            'academic_year_id' => $base['year']->id,
            'teacher_id' => $base['teacher']->id,
            'class_id' => $base['classA']->id,
            'subject_id' => $basicSub->id,
            'subject_type' => 'basic',
        ]);
        TeacherSubject::create([
            'academic_year_id' => $base['year']->id,
            'teacher_id' => $base['teacher']->id,
            'class_id' => $base['classA']->id,
            'subject_id' => $descSub->id,
            'subject_type' => 'descriptive',
            'show_in_grade_sheet' => true,
            'show_in_certificate' => true,
        ]);

        $stZero = Student::create([
            'name_ar' => 'أحمد صفر',
            'name_en' => 'Zero Student',
            'class_id' => $base['classA']->id,
            'student_code' => 'SC-Z',
            'secret_code' => '9001',
        ]);
        $stNull = Student::create([
            'name_ar' => 'باسم ناقص',
            'name_en' => 'Null Student',
            'class_id' => $base['classA']->id,
            'student_code' => 'SC-N',
            'secret_code' => '9002',
        ]);

        // 10. Dynamic Control accepts basicSub (ID > 4) and ignores descSub
        $this->putJson("/api/grades/control/{$stZero->id}", [
            'scores' => [
                (string) $basicSub->id => 0,
                (string) $descSub->id => 25,
            ],
        ])->assertOk();

        $this->withoutExceptionHandling();
        $ctrlRes = $this->getJson("/api/grades/control?class_id={$base['classA']->id}")->assertOk();
        $ctrlSubIds = collect($ctrlRes->json('control_subjects'))->pluck('id')->all();
        $this->assertContains($basicSub->id, $ctrlSubIds);
        $this->assertNotContains($descSub->id, $ctrlSubIds);

        // Save detailed grades: stZero has final_exam=0 + descriptive_grade='ممتاز'; stNull has final_exam=NULL
        // Descriptive subject rejects numeric-only payload and never stores numeric scores
        $this->postJson('/api/grades/detailed/bulk', [
            'items' => [
                [
                    'student_id' => $stZero->id,
                    'subject_id' => $descSub->id,
                    'term' => '1',
                    'month' => 'm1',
                    'hw_grade' => 15,
                    'wrt_grade' => 50,
                ],
            ],
        ])->assertStatus(422);

        $this->postJson('/api/grades/detailed/bulk', [
            'items' => [
                [
                    'student_id' => $stZero->id,
                    'subject_id' => $basicSub->id,
                    'term' => '1',
                    'month' => 'final',
                    'coursework' => 15,
                    'final_exam' => 0,
                ],
                [
                    'student_id' => $stZero->id,
                    'subject_id' => $descSub->id,
                    'term' => '1',
                    'month' => 'final',
                    'descriptive_grade' => 'ممتاز',
                ],
                [
                    'student_id' => $stNull->id,
                    'subject_id' => $basicSub->id,
                    'term' => '1',
                    'month' => 'final',
                    'coursework' => 15,
                    'final_exam' => null,
                ],
            ],
        ])->assertOk();

        // 6. Verify NULL vs 0 in getByClass
        $classGrades = $this->getJson("/api/grades/class/{$base['classA']->id}")->assertOk();
        $zRow = collect($classGrades->json('students'))->firstWhere('studentId', (string) $stZero->id);
        $nRow = collect($classGrades->json('students'))->firstWhere('studentId', (string) $stNull->id);

        $this->assertSame(0, $zRow['grades']['term1'][$basicSub->name_ar]['finalExam']);
        $this->assertTrue($zRow['grades']['term1'][$basicSub->name_ar]['final_recorded']);
        $this->assertSame('ممتاز', $zRow['grades']['term1'][$descSub->name_ar]['descriptiveGrade']);

        $this->assertNull($nRow['grades']['term1'][$basicSub->name_ar]['finalExam']);
        $this->assertFalse($nRow['grades']['term1'][$basicSub->name_ar]['final_recorded']);

        // 6b. Verify detailed endpoint never exposes numeric fields for descriptive subjects & transferCoursework blocks descriptive
        $detRes = $this->getJson("/api/grades/detailed/{$stZero->id}")->assertOk();
        $descItem = collect($detRes->json('grades'))->firstWhere('subject_id', $descSub->id);
        $this->assertNotNull($descItem);
        $this->assertEquals('descriptive', $descItem['subject_type']);
        $this->assertSame('ممتاز', $descItem['descriptive_grade']);
        $this->assertNull($descItem['hw_grade']);
        $this->assertNull($descItem['wrt_grade']);
        $this->assertNull($descItem['final_exam']);
        $this->assertNull($descItem['coursework']);
        $this->assertNull($descItem['month_total']);

        $this->postJson('/api/grades/transfer-coursework', [
            'class_id' => $base['classA']->id,
            'term' => 'term1',
            'subject_id' => $descSub->id,
        ])->assertStatus(422);

        // 7. Promotion preview marks stNull as 'incomplete' (not promoted/passed)
        $nextYear = AcademicYear::create([
            'name' => '2027-2028-sc',
            'is_active' => false,
            'is_current' => false,
            'status' => 'upcoming',
        ]);
        $promo = $this->getJson("/api/academic-years/promotion/preview?from_year_id={$base['year']->id}&to_year_id={$nextYear->id}")
            ->assertOk();
        $nPromo = collect($promo->json('items'))->firstWhere('student_id', $stNull->id);
        $this->assertEquals('incomplete', $nPromo['recommended_action']);

        // 9. Historical year protection: archive base['year'], verify transcript keeps descriptive vs basic & blocks type edit
        $base['year']->update(['status' => 'archived', 'is_current' => false, 'is_active' => false]);
        $nextYear->update(['status' => 'active', 'is_current' => true, 'is_active' => true]);

        $this->putJson("/api/subjects/{$descSub->id}", [
            'default_type' => 'basic',
            'apply_scope' => 'current_year',
            'academic_year_id' => $base['year']->id,
        ])->assertStatus(422);

        $transcript = $this->getJson("/api/students/{$stZero->id}/transcript?academic_year_id={$base['year']->id}")
            ->assertOk();
        $yrRec = $transcript->json('years.0');
        // Grand max only counts basicSub (50), NOT descSub!
        $this->assertEquals(50, $yrRec['grand_max']);
        $this->assertEquals(15, $yrRec['grand_total']);
    }
}
