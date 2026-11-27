<?php

namespace Tests\Feature;

use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\Subject;
use App\Models\User;
use App\Models\Grade;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class SendResultsSpecificStudentsTest extends TestCase
{
    use RefreshDatabase;

    public function test_send_results_to_specific_students_only(): void
    {
        $admin = User::create([
            'name' => 'Admin Test',
            'username' => 'admin_test',
            'password' => Hash::make('password'),
            'role' => 'admin',
        ]);

        $parent = User::create([
            'name' => 'Parent Test',
            'username' => 'parent_test',
            'password' => Hash::make('password'),
            'role' => 'parent',
        ]);

        $schoolClass = SchoolClass::create([
            'grade_ar' => 'السادس',
            'grade_en' => 'Grade 6',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);

        $st1 = Student::create([
            'name_ar' => 'أحمد علي',
            'name_en' => 'Ahmed Ali',
            'student_code' => 'ST-001',
            'class_id' => $schoolClass->id,
            'parent_id' => $parent->id,
        ]);

        $st2 = Student::create([
            'name_ar' => 'باسم محمد',
            'name_en' => 'Basem Mohammed',
            'student_code' => 'ST-002',
            'class_id' => $schoolClass->id,
            'parent_id' => $parent->id,
        ]);

        $subject = Subject::create([
            'name_ar' => 'القرآن الكريم',
            'name_en' => 'Holy Quran',
            'default_type' => 'basic',
        ]);

        Grade::create([
            'student_id' => $st1->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 1,
            'homework' => 10,
            'attendance' => 15,
            'behavior' => 10,
            'oral' => 15,
            'written' => 45,
            'is_control' => false,
        ]);

        Grade::create([
            'student_id' => $st2->id,
            'subject_id' => $subject->id,
            'term' => 1,
            'month' => 1,
            'homework' => 10,
            'attendance' => 15,
            'behavior' => 10,
            'oral' => 15,
            'written' => 40,
            'is_control' => false,
        ]);

        // 1. Send only to $st1 using student_ids
        $response = $this->actingAs($admin)->postJson('/api/grades/send-results', [
            'class_id' => $schoolClass->id,
            'scope' => 'm1',
            'term' => 'term1',
            'student_ids' => [$st1->id],
            'dry_run' => true,
        ]);

        $response->assertStatus(200);
        $json = $response->json();
        $this->assertTrue($json['success']);
        $this->assertEquals(1, $json['sent_count']);
        $this->assertEquals($st1->id, $json['recipients'][0]['student_id']);

        // 2. Send with excluded_student_ids excluding $st2
        $response2 = $this->actingAs($admin)->postJson('/api/grades/send-results', [
            'class_id' => $schoolClass->id,
            'scope' => 'm1',
            'term' => 'term1',
            'excluded_student_ids' => [$st2->id],
            'dry_run' => true,
        ]);

        $response2->assertStatus(200);
        $json2 = $response2->json();
        $this->assertTrue($json2['success']);
        $this->assertEquals(1, $json2['sent_count']);
        $this->assertEquals($st1->id, $json2['recipients'][0]['student_id']);
    }
}
