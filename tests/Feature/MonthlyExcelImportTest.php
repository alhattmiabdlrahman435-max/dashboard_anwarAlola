<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Grade;
use App\Models\GradeLock;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Models\Subject;
use App\Models\TeacherSubject;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Laravel\Sanctum\Sanctum;
use PhpOffice\PhpSpreadsheet\Cell\Coordinate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use Tests\TestCase;

class MonthlyExcelImportTest extends TestCase
{
    use RefreshDatabase;

    private function createAdmin(): User
    {
        return User::create([
            'name' => 'Admin',
            'username' => 'admin_excel_' . uniqid(),
            'password' => bcrypt('password'),
            'role' => 'admin',
            'is_active' => true,
        ]);
    }

    private function seedClassAndSubjects(): array
    {
        $year = AcademicYear::firstOrCreate(
            ['is_current' => true],
            [
                'name' => '2026-2027',
                'start_date' => '2026-09-01',
                'end_date' => '2027-06-30',
                'status' => 'active',
            ]
        );

        $cls = SchoolClass::create([
            'grade_ar' => 'تمهيدي',
            'grade_en' => 'KG',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);

        $parent = User::create([
            'name' => 'Parent',
            'username' => 'parent_excel_' . uniqid(),
            'password' => bcrypt('password'),
            'role' => 'parent',
            'is_active' => true,
        ]);

        $subjects = [
            'quran' => Subject::create(['name_ar' => 'القرآن الكريم', 'name_en' => 'Quran', 'default_type' => 'basic']),
            'islamic' => Subject::create(['name_ar' => 'التربية الإسلامية', 'name_en' => 'Islamic Studies', 'default_type' => 'basic']),
            'arabic' => Subject::create(['name_ar' => 'لغتي', 'name_en' => 'Arabic', 'default_type' => 'basic']),
            'english' => Subject::create(['name_ar' => 'اللغة الإنجليزية', 'name_en' => 'English', 'default_type' => 'basic']),
            'math' => Subject::create(['name_ar' => 'الرياضيات', 'name_en' => 'Mathematics', 'default_type' => 'basic']),
            'science' => Subject::create(['name_ar' => 'العلوم', 'name_en' => 'Science', 'default_type' => 'basic']),
            'social' => Subject::create(['name_ar' => 'الاجتماعيات', 'name_en' => 'Social Studies', 'default_type' => 'basic']),
        ];

        foreach ($subjects as $sub) {
            TeacherSubject::create([
                'academic_year_id' => $year->id,
                'class_id' => $cls->id,
                'subject_id' => $sub->id,
                'subject_type' => 'basic',
            ]);
        }

        $s1 = Student::create([
            'student_code' => 'KG001',
            'name_ar' => 'أمينة مصدق عبدالرحمن سيف محمد',
            'name_en' => 'Amina',
            'class_id' => $cls->id,
            'parent_id' => $parent->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);
        $s2 = Student::create([
            'student_code' => 'KG002',
            'name_ar' => 'حنان محمد أمين عبدالقوى العبسي',
            'name_en' => 'Hanan',
            'class_id' => $cls->id,
            'parent_id' => $parent->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);
        $s3 = Student::create([
            'student_code' => 'KG003',
            'name_ar' => 'إلياس عبده صادق محمد علي المران',
            'name_en' => 'Elias',
            'class_id' => $cls->id,
            'parent_id' => $parent->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);

        foreach ([$s1, $s2, $s3] as $st) {
            StudentEnrollment::create([
                'academic_year_id' => $year->id,
                'student_id' => $st->id,
                'class_id' => $cls->id,
            ]);
        }

        return [$year, $cls, $subjects, [$s1, $s2, $s3]];
    }

    /**
     * Build a workbook matching the real school monthly template (`تمهيدي أ.xlsx`):
     * - Multiple sheets (`بيانات`, `استمارات`, `ورقة3`)
     * - Row 1 banner (`الاسم`, `الماددة`)
     * - Row 2 component sub-headers (`الواجب`, `المواظبه`, `السلوك `, `الشفهي`, `التحريري`) ABOVE Row 3
     * - Row 3 merged subject headers (`القرآن الكريم`, `اسلامية`, `عربي`, `انجليزي`, `رياضيات`, `علوم`, `اجتماعيات`) + `الصف` + `الشهر`
     * - Row 4+ student rows with cross-column formulas (`=D4`, `=I4`) and blank trailing rows
     */
    private function createMonthlyTemplateFile(): UploadedFile
    {
        $spreadsheet = new Spreadsheet();
        $dataSheet = $spreadsheet->getActiveSheet();
        $dataSheet->setTitle('بيانات');

        // Row 1
        $dataSheet->setCellValue('B1', 'الاسم');
        $dataSheet->setCellValue('C1', 'الماددة');

        // Row 3 fixed headers
        $dataSheet->setCellValue('A3', 'م');
        $dataSheet->setCellValue('B3', 'الاسم');

        $excelSubjects = [
            'القرآن الكريم',
            'اسلامية',
            'عربي',
            'انجليزي',
            'رياضيات',
            'علوم',
            'اجتماعيات',
        ];
        $subHeaders = ['الواجب', 'المواظبه', 'السلوك ', 'الشفهي', 'التحريري'];

        $col = 3;
        foreach ($excelSubjects as $subName) {
            $startL = Coordinate::stringFromColumnIndex($col);
            $endL = Coordinate::stringFromColumnIndex($col + 4);
            $dataSheet->mergeCells("{$startL}3:{$endL}3");
            $dataSheet->setCellValue("{$startL}3", $subName);

            foreach ($subHeaders as $i => $sh) {
                $cl = Coordinate::stringFromColumnIndex($col + $i);
                $dataSheet->setCellValue("{$cl}2", $i === 1 && $col > 3 ? 'المواظبة' : $sh);
            }
            $col += 5;
        }
        $dataSheet->setCellValue('AL3', 'الصف');
        $dataSheet->setCellValue('AM3', 'الشهر');

        // Row 4: إلياس (explicit 0 attendance, blank rest, formula =D4 in Islamic attendance)
        $dataSheet->setCellValue('A4', 1);
        $dataSheet->setCellValue('B4', 'إلياس عبده صادق محمد علي المران');
        $dataSheet->setCellValue('D4', 0);
        $dataSheet->setCellValue('I4', '=D4');
        $dataSheet->setCellValue('AL4', 'التمهيدي أ');
        $dataSheet->setCellValue('AM4', 'نوفمبر');

        // Row 5: أمينة (fuzzy name ending العبسي instead of سيف محمد, with formula =D5 -> 15)
        $dataSheet->setCellValue('A5', 2);
        $dataSheet->setCellValue('B5', 'أمينة مصدق عبدالرحمن العبسي');
        $dataSheet->setCellValue('C5', 15);
        $dataSheet->setCellValue('D5', 15);
        $dataSheet->setCellValue('E5', 10);
        $dataSheet->setCellValue('F5', 10);
        $dataSheet->setCellValue('G5', 50);
        $dataSheet->setCellValue('H5', 15);
        $dataSheet->setCellValue('I5', '=D5');
        $dataSheet->setCellValue('J5', 10);
        $dataSheet->setCellValue('K5', 10);
        $dataSheet->setCellValue('L5', 50);
        $dataSheet->setCellValue('M5', 15);
        $dataSheet->setCellValue('N5', '=I5');
        $dataSheet->setCellValue('O5', 10);
        $dataSheet->setCellValue('P5', 10);
        $dataSheet->setCellValue('Q5', 42);
        $dataSheet->setCellValue('AL5', 'التمهيدي أ');
        $dataSheet->setCellValue('AM5', 'نوفمبر');

        // Row 6: حنان (partial grades: written is blank)
        $dataSheet->setCellValue('A6', 3);
        $dataSheet->setCellValue('B6', 'حنان محمد أمين عبدالقوى العبسي');
        $dataSheet->setCellValue('C6', 14);
        $dataSheet->setCellValue('D6', 15);
        $dataSheet->setCellValue('E6', 9);
        $dataSheet->setCellValue('F6', 10);
        $dataSheet->setCellValue('AL6', 'التمهيدي أ');
        $dataSheet->setCellValue('AM6', 'نوفمبر');

        // Row 7: empty template row with formula referencing empty cell D7 (must NOT create student or phantom 0s)
        $dataSheet->setCellValue('A7', 4);
        $dataSheet->setCellValue('I7', '=D7');

        // Additional sheets matching school file
        $formsSheet = $spreadsheet->createSheet();
        $formsSheet->setTitle('استمارات');
        $formsSheet->setCellValue('A1', '=بيانات!$AL$4');

        $emptySheet = $spreadsheet->createSheet();
        $emptySheet->setTitle('ورقة3');

        $path = sys_get_temp_dir() . '/test_monthly_' . uniqid() . '.xlsx';
        (new Xlsx($spreadsheet))->save($path);

        return new UploadedFile($path, 'تمهيدي أ.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);
    }

    public function test_monthly_excel_wizard_inspect_map_reconcile_and_commit_flow(): void
    {
        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);

        [$year, $cls, $subjects, [$s1, $s2, $s3]] = $this->seedClassAndSubjects();
        $uploadedFile = $this->createMonthlyTemplateFile();

        // Step 1: Inspect workbook
        $inspectRes = $this->post('/api/grades/excel/inspect', [
            'file' => $uploadedFile,
            'class_id' => $cls->id,
        ]);
        $inspectRes->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('recommended_sheet', 'بيانات');
        $fileToken = $inspectRes->json('file_token');

        // Step 2: Map columns (auto-detect monthly format, Row 2 components, Row 3 subjects, Row 4 data)
        $mapRes = $this->postJson('/api/grades/excel/map-columns', [
            'file_token' => $fileToken,
            'sheet_name' => 'بيانات',
            'class_id' => $cls->id,
            'term' => 1,
        ]);
        $mapRes->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('template_type', 'monthly')
            ->assertJsonPath('header_row', 3)
            ->assertJsonPath('sub_header_row', 2)
            ->assertJsonPath('data_start_row', 4)
            ->assertJsonPath('name_col', 2)
            ->assertJsonPath('detected_class_label', 'التمهيدي أ')
            ->assertJsonPath('detected_month_name', 'نوفمبر');

        $mappings = $mapRes->json('mappings');
        $this->assertCount(7, $mappings);
        // Verify 'عربي' matched DB subject 'لغتي'
        $arabicMapping = collect($mappings)->firstWhere('header_text', 'عربي');
        $this->assertNotNull($arabicMapping);
        $this->assertEquals($subjects['arabic']->id, $arabicMapping['subject_id']);
        $this->assertTrue($arabicMapping['is_included']);

        // Step 3: Reconcile data into m2 (month = 2)
        $reconRes = $this->postJson('/api/grades/excel/reconcile', [
            'file_token' => $fileToken,
            'sheet_name' => 'بيانات',
            'class_id' => $cls->id,
            'term' => 1,
            'template_type' => 'monthly',
            'month' => 2,
            'mappings' => $mappings,
            'name_col' => $mapRes->json('name_col'),
            'code_col' => $mapRes->json('code_col'),
            'id_col' => $mapRes->json('id_col'),
            'header_row' => $mapRes->json('header_row'),
            'sub_header_row' => $mapRes->json('sub_header_row'),
            'data_start_row' => $mapRes->json('data_start_row'),
        ]);
        $reconRes->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('template_type', 'monthly')
            ->assertJsonPath('month', 2)
            ->assertJsonPath('summary.total_rows', 3)
            ->assertJsonPath('summary.matched_count', 3);

        $rows = $reconRes->json('rows');
        $aminaRow = collect($rows)->firstWhere('matched_student.id', $s1->id);
        $this->assertNotNull($aminaRow);
        // Verify formula =D5 -> 15 and =I5 -> 15 resolved accurately!
        $islamicId = (string) $subjects['islamic']->id;
        $arabicId = (string) $subjects['arabic']->id;
        $this->assertEquals(15.0, $aminaRow['grades'][$islamicId]['attendance']);
        $this->assertEquals(100.0, $aminaRow['grades'][$islamicId]['total']);
        $this->assertEquals(15.0, $aminaRow['grades'][$arabicId]['attendance']);
        $this->assertEquals(42.0, $aminaRow['grades'][$arabicId]['written']);
        $this->assertEquals(92.0, $aminaRow['grades'][$arabicId]['total']);

        // Verify حنان's Quran partial row (written=null, total=48)
        $hananRow = collect($rows)->firstWhere('matched_student.id', $s2->id);
        $quranId = (string) $subjects['quran']->id;
        $this->assertEquals(48.0, $hananRow['grades'][$quranId]['total']);
        $this->assertNull($hananRow['grades'][$quranId]['written']);

        // Step 4: Commit into month 2
        $commitRes = $this->postJson('/api/grades/excel/commit', [
            'class_id' => $cls->id,
            'term' => 1,
            'template_type' => 'monthly',
            'month' => 2,
            'overwrite_existing' => true,
            'rows' => $rows,
        ]);
        $commitRes->assertOk()->assertJsonPath('success', true);

        // Assert DB records saved in month = 2 for current academic year
        $this->assertDatabaseHas('grades', [
            'academic_year_id' => $year->id,
            'student_id' => $s1->id,
            'subject_id' => $subjects['arabic']->id,
            'term' => 1,
            'month' => 2,
            'homework' => 15,
            'attendance' => 15,
            'behavior' => 10,
            'oral' => 10,
            'written' => 42,
        ]);
        $this->assertDatabaseHas('grades', [
            'academic_year_id' => $year->id,
            'student_id' => $s2->id,
            'subject_id' => $subjects['quran']->id,
            'term' => 1,
            'month' => 2,
            'homework' => 14,
            'attendance' => 15,
            'behavior' => 9,
            'oral' => 10,
            'written' => 0,
        ]);

        // Verify lock guard prevents overwriting locked monthly period
        GradeLock::create([
            'academic_year_id' => $year->id,
            'term' => '1',
            'scope_type' => 'month',
            'month' => 2,
            'class_id' => $cls->id,
            'is_locked' => true,
            'reason' => 'اختبار الإقفال',
        ]);
        $lockedRes = $this->postJson('/api/grades/excel/commit', [
            'class_id' => $cls->id,
            'term' => 1,
            'template_type' => 'monthly',
            'month' => 2,
            'overwrite_existing' => true,
            'rows' => $rows,
        ]);
        $lockedRes->assertStatus(423)->assertJsonPath('code', 'GRADE_PERIOD_LOCKED');
    }

    public function test_monthly_component_range_validation_and_template_round_trip(): void
    {
        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);

        [$year, $cls, $subjects, [$s1, $s2, $s3]] = $this->seedClassAndSubjects();

        // Export monthly template
        $exportRes = $this->get("/api/grades/excel/template?class_id={$cls->id}&term=1&template_type=monthly&month=1");
        $exportRes->assertOk();

        $tmpTpl = sys_get_temp_dir() . '/exported_monthly_' . uniqid() . '.xlsx';
        file_put_contents($tmpTpl, $exportRes->getContent());

        // Populate out-of-range written value (55 > 50) for first student to check validation error
        $spreadsheet = \PhpOffice\PhpSpreadsheet\IOFactory::load($tmpTpl);
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setCellValue('C4', 15);
        $sheet->setCellValue('D4', 15);
        $sheet->setCellValue('E4', 10);
        $sheet->setCellValue('F4', 10);
        $sheet->setCellValue('G4', 55); // Invalid (> 50)
        (new Xlsx($spreadsheet))->save($tmpTpl);

        $uploaded = new UploadedFile($tmpTpl, 'exported.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);

        $inspectRes = $this->post('/api/grades/excel/inspect', ['file' => $uploaded, 'class_id' => $cls->id])->assertOk();
        $token = $inspectRes->json('file_token');

        $mapRes = $this->postJson('/api/grades/excel/map-columns', [
            'file_token' => $token,
            'sheet_name' => $inspectRes->json('recommended_sheet'),
            'class_id' => $cls->id,
            'term' => 1,
        ])->assertOk()->assertJsonPath('template_type', 'monthly');

        $reconRes = $this->postJson('/api/grades/excel/reconcile', [
            'file_token' => $token,
            'sheet_name' => $inspectRes->json('recommended_sheet'),
            'class_id' => $cls->id,
            'term' => 1,
            'template_type' => 'monthly',
            'month' => 1,
            'mappings' => $mapRes->json('mappings'),
            'name_col' => $mapRes->json('name_col'),
            'header_row' => $mapRes->json('header_row'),
            'sub_header_row' => $mapRes->json('sub_header_row'),
            'data_start_row' => $mapRes->json('data_start_row'),
        ])->assertOk();

        $firstRow = $reconRes->json('rows.0');
        $firstSubId = (string) $mapRes->json('mappings.0.subject_id');
        $this->assertNotNull($firstRow['grades'][$firstSubId]['written_error']);

        // Attempting to commit out-of-range component directly must fail with 422
        $this->postJson('/api/grades/excel/commit', [
            'class_id' => $cls->id,
            'term' => 1,
            'template_type' => 'monthly',
            'month' => 1,
            'overwrite_existing' => true,
            'rows' => [$firstRow],
        ])->assertStatus(422);

        @unlink($tmpTpl);
    }

    public function test_end_of_term_final_template_remains_fully_compatible(): void
    {
        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);

        [$year, $cls, $subjects, [$s1]] = $this->seedClassAndSubjects();

        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('تمهيدى أ');
        $sheet->setCellValue('A5', 'معرف النظام');
        $sheet->setCellValue('B5', 'رقم الطالب');
        $sheet->setCellValue('C5', 'اسم الطالب');
        $sheet->mergeCells('D5:E5');
        $sheet->setCellValue('D5', 'الرياضيات');
        $sheet->setCellValue('D6', 'أعمال (م1 / 20)');
        $sheet->setCellValue('E6', 'اختبار (ن1 / 30)');

        $sheet->setCellValue('A7', $s1->id);
        $sheet->setCellValue('B7', $s1->student_code);
        $sheet->setCellValue('C7', $s1->name_ar);
        $sheet->setCellValue('D7', 19);
        $sheet->setCellValue('E7', 28);

        $path = sys_get_temp_dir() . '/test_final_' . uniqid() . '.xlsx';
        (new Xlsx($spreadsheet))->save($path);
        $uploaded = new UploadedFile($path, 'final.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);

        $inspectRes = $this->post('/api/grades/excel/inspect', ['file' => $uploaded, 'class_id' => $cls->id])->assertOk();
        $mapRes = $this->postJson('/api/grades/excel/map-columns', [
            'file_token' => $inspectRes->json('file_token'),
            'sheet_name' => $inspectRes->json('recommended_sheet'),
            'class_id' => $cls->id,
            'term' => 1,
        ])->assertOk()->assertJsonPath('template_type', 'final');

        $reconRes = $this->postJson('/api/grades/excel/reconcile', [
            'file_token' => $inspectRes->json('file_token'),
            'sheet_name' => $inspectRes->json('recommended_sheet'),
            'class_id' => $cls->id,
            'term' => 1,
            'template_type' => 'final',
            'mappings' => $mapRes->json('mappings'),
            'name_col' => $mapRes->json('name_col'),
            'code_col' => $mapRes->json('code_col'),
            'id_col' => $mapRes->json('id_col'),
            'header_row' => $mapRes->json('header_row'),
            'sub_header_row' => $mapRes->json('sub_header_row'),
            'data_start_row' => $mapRes->json('data_start_row'),
        ])->assertOk()->assertJsonPath('template_type', 'final');

        $this->postJson('/api/grades/excel/commit', [
            'class_id' => $cls->id,
            'term' => 1,
            'template_type' => 'final',
            'overwrite_existing' => true,
            'rows' => $reconRes->json('rows'),
        ])->assertOk();

        $this->assertDatabaseHas('grades', [
            'academic_year_id' => $year->id,
            'student_id' => $s1->id,
            'subject_id' => $subjects['math']->id,
            'term' => 1,
            'month' => 0,
            'coursework' => 19,
            'final_exam' => 28,
        ]);

        @unlink($path);
    }

    public function test_detects_name_col_from_row1_when_row3_col_b_is_blank_and_preserves_quran_subject(): void
    {
        $admin = $this->createAdmin();
        Sanctum::actingAs($admin);

        [$year, $cls, $subjects] = $this->seedClassAndSubjects();

        $parent = User::create([
            'name' => 'Parent 2',
            'username' => 'parent_match_' . uniqid(),
            'password' => bcrypt('password'),
            'role' => 'parent',
            'is_active' => true,
        ]);

        // Test compound-name spacing + 3-word prefix collision disambiguation
        $ayaWrong = Student::create([
            'student_code' => 'M001',
            'name_ar' => 'اية محمد حسن العمراني',
            'class_id' => $cls->id,
            'parent_id' => $parent->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);
        $ayaRight = Student::create([
            'student_code' => 'M002',
            'name_ar' => 'اية محمد حسن عبدالله الاشول',
            'class_id' => $cls->id,
            'parent_id' => $parent->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);
        $compoundStudent = Student::create([
            'student_code' => 'M003',
            'name_ar' => 'اميرعادل محمد محمد حسين الجرب',
            'class_id' => $cls->id,
            'parent_id' => $parent->id,
            'tuition_fee' => 1000,
            'is_active' => true,
        ]);
        foreach ([$ayaWrong, $ayaRight, $compoundStudent] as $st) {
            StudentEnrollment::create([
                'academic_year_id' => $year->id,
                'student_id' => $st->id,
                'class_id' => $cls->id,
            ]);
        }

        // Build sheet matching real school files (`تعديل الثامن أ.xlsx`):
        // Row 1 has B1='الاسم', C1='الماددة'; Row 2 has components; Row 3 has A3='م' & subjects C3:G3='قرآن كريم' with B3 EMPTY!
        $spreadsheet = new Spreadsheet();
        $sheet = $spreadsheet->getActiveSheet();
        $sheet->setTitle('بيانات');
        $sheet->setCellValue('B1', 'الاسم');
        $sheet->setCellValue('C1', 'الماددة');
        $sheet->setCellValue('A3', 'م');

        $excelSubjects = ['قرآن كريم', 'اسلامية', 'عربي', 'انجليزي', 'رياضيات', 'علوم', 'اجتماعيات'];
        $subHeaders = ['الواجب', 'المواظبة', 'السلوك', 'الشفهي', 'التحريري'];
        $col = 3;
        foreach ($excelSubjects as $subName) {
            $startL = Coordinate::stringFromColumnIndex($col);
            $endL = Coordinate::stringFromColumnIndex($col + 4);
            $sheet->mergeCells("{$startL}3:{$endL}3");
            $sheet->setCellValue("{$startL}3", $subName);
            foreach ($subHeaders as $i => $sh) {
                $cl = Coordinate::stringFromColumnIndex($col + $i);
                $sheet->setCellValue("{$cl}2", $sh);
            }
            $col += 5;
        }
        $sheet->setCellValue('AL3', 'الصف');
        $sheet->setCellValue('AM3', 'الشهر');

        $sheet->setCellValue('A4', 1);
        $sheet->setCellValue('B4', 'أية محمد حسن الاشول');
        $sheet->setCellValue('C4', 15);
        $sheet->setCellValue('D4', 15);
        $sheet->setCellValue('E4', 10);
        $sheet->setCellValue('F4', 10);
        $sheet->setCellValue('G4', 42);
        $sheet->setCellValue('H4', 14);
        $sheet->setCellValue('AL4', 'ثامن أ');
        $sheet->setCellValue('AM4', 'نوفمبر');

        $sheet->setCellValue('A5', 2);
        $sheet->setCellValue('B5', 'أمير عادل محمد محمد الجرب');
        $sheet->setCellValue('C5', 15);
        $sheet->setCellValue('G5', 50);
        $sheet->setCellValue('AL5', 'ثامن أ');
        $sheet->setCellValue('AM5', 'نوفمبر');

        $path = sys_get_temp_dir() . '/test_real_school_layout_' . uniqid() . '.xlsx';
        (new Xlsx($spreadsheet))->save($path);
        $uploaded = new UploadedFile($path, 'تعديل الثامن أ.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);

        $inspectRes = $this->post('/api/grades/excel/inspect', ['file' => $uploaded, 'class_id' => $cls->id])->assertOk();
        $token = $inspectRes->json('file_token');

        $mapRes = $this->postJson('/api/grades/excel/map-columns', [
            'file_token' => $token,
            'sheet_name' => 'بيانات',
            'class_id' => $cls->id,
            'term' => 1,
        ]);
        $mapRes->assertOk()
            ->assertJsonPath('template_type', 'monthly')
            ->assertJsonPath('name_col', 2);

        $mappings = $mapRes->json('mappings');
        $this->assertCount(7, $mappings);
        $quranMapping = collect($mappings)->firstWhere('header_text', 'قرآن كريم');
        $this->assertNotNull($quranMapping);
        $this->assertEquals($subjects['quran']->id, $quranMapping['subject_id']);
        $this->assertEquals(3, $quranMapping['homework_col']);

        $reconRes = $this->postJson('/api/grades/excel/reconcile', [
            'file_token' => $token,
            'sheet_name' => 'بيانات',
            'class_id' => $cls->id,
            'term' => 1,
            'template_type' => 'monthly',
            'month' => 1,
            'mappings' => $mappings,
            'name_col' => $mapRes->json('name_col'),
            'code_col' => $mapRes->json('code_col'),
            'id_col' => $mapRes->json('id_col'),
            'header_row' => $mapRes->json('header_row'),
            'sub_header_row' => $mapRes->json('sub_header_row'),
            'data_start_row' => $mapRes->json('data_start_row'),
        ])->assertOk()
          ->assertJsonPath('summary.total_rows', 2)
          ->assertJsonPath('summary.matched_count', 2);

        $rows = $reconRes->json('rows');
        $ayaRow = collect($rows)->firstWhere('excel_name', 'أية محمد حسن الاشول');
        $this->assertEquals($ayaRight->id, $ayaRow['matched_student']['id']);
        $this->assertEquals(92.0, $ayaRow['grades'][(string) $subjects['quran']->id]['total']);

        $amirRow = collect($rows)->firstWhere('excel_name', 'أمير عادل محمد محمد الجرب');
        $this->assertEquals($compoundStudent->id, $amirRow['matched_student']['id']);

        @unlink($path);
    }
}
