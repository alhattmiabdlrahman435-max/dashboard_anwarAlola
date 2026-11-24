<?php

namespace Tests\Feature;

use App\Models\AcademicStage;
use App\Models\AcademicYear;
use App\Models\GradeLevel;
use App\Models\SchoolClass;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class DynamicAcademicStructureAndScopeTest extends TestCase
{
    use RefreshDatabase;

    private function createAdmin(): User
    {
        return User::create([
            'name' => 'Admin ' . uniqid(),
            'name_ar' => 'مدير',
            'username' => 'adm_' . uniqid(),
            'email' => 'a_' . uniqid() . '@test.local',
            'password' => bcrypt('password'),
            'role' => 'admin',
            'is_active' => true,
        ]);
    }

    public function test_dynamic_stages_grade_levels_progression_and_academic_year_classes(): void
    {
        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);

        // 1. Seeded structure has 4 stages and 13 grade levels with linked progression
        $structureRes = $this->getJson('/api/academic-structure')->assertOk();
        $this->assertCount(4, $structureRes->json('stages'));
        $this->assertEquals(13, GradeLevel::count());
        $this->assertTrue((bool) GradeLevel::where('name_ar', 'الصف الثالث الثانوي')->value('is_terminal'));
        $this->assertNotNull(GradeLevel::where('name_ar', 'تمهيدي')->value('next_grade_level_id'));

        // 2. Create a new stage & grade level dynamically
        $stageRes = $this->postJson('/api/academic-stages', [
            'code' => 'diploma',
            'name_ar' => 'مرحلة الدبلوم الدولي',
            'name_en' => 'International Diploma',
        ])->assertStatus(201);
        $stageId = $stageRes->json('stage.id');

        $gradeRes = $this->postJson('/api/grade-levels', [
            'stage_id' => $stageId,
            'name_ar' => 'الدبلوم السنة الأولى',
            'track_type' => 'scientific',
        ])->assertStatus(201);
        $gradeId = $gradeRes->json('grade_level.id');

        // Stage with grade levels cannot be deleted (422)
        $this->deleteJson("/api/academic-stages/{$stageId}")->assertStatus(422);

        // Self-linking next_grade_level_id rejected (422)
        $this->putJson("/api/grade-levels/{$gradeId}", [
            'next_grade_level_id' => $gradeId,
        ])->assertStatus(422);

        // 3. Per-year class activation via academic_year_classes
        $year = AcademicYear::where('is_current', true)->firstOrFail();
        $cls1 = SchoolClass::create(['grade_ar' => 'السابع', 'grade_en' => 'Grade 7', 'section_ar' => 'أ', 'section_en' => 'A']);
        $cls2 = SchoolClass::create(['grade_ar' => 'السابع', 'grade_en' => 'Grade 7', 'section_ar' => 'ب', 'section_en' => 'B']);

        $this->putJson("/api/academic-years/{$year->id}/classes", [
            'class_ids' => [$cls1->id],
        ])->assertOk()->assertJsonPath('active_class_ids', [$cls1->id]);

        $this->assertDatabaseHas('academic_year_classes', [
            'academic_year_id' => $year->id,
            'class_id' => $cls1->id,
            'is_active' => true,
        ]);
        $this->assertDatabaseMissing('academic_year_classes', [
            'academic_year_id' => $year->id,
            'class_id' => $cls2->id,
            'is_active' => true,
        ]);
    }
}
