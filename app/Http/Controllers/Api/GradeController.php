<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Grade;
use App\Models\Student;
use App\Models\StudentEnrollment;
use App\Services\AcademicYearService;
use Illuminate\Http\Request;

use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Routing\Controllers\Middleware;
use App\Services\PermissionService;

use App\Http\Requests\ListRequest;

class GradeController extends Controller implements HasMiddleware
{
    public $sortableColumns = ['id', 'name_ar', 'name_en', 'secret_code', 'created_at'];

    public static function middleware(): array
    {
        return [
            new Middleware('check.permission:detailedGrades,view', only: ['detailed', 'getByClassAndSubject', 'getByClass']),
            new Middleware('check.permission:detailedGrades,update', only: ['saveDetailed', 'publishMonthGrades', 'clearSheet', 'copySheet', 'copyMonthGrades', 'clearGradeLevel']),
            new Middleware('check.permission:control,view', only: ['control']),
            new Middleware('check.permission:control,generateSecretCodes', only: ['generateSecretCodes']),
            new Middleware('check.permission:control,enterGrades', only: ['updateControl']),
        ];
    }
    /**
     * جلب الدرجات التفصيلية لطالب
     */
    public function detailed(string $studentId)
    {
        $user = request()->user();
        $student = Student::find($studentId);

        if (!$student) {
            return response()->json([
                'success' => false,
                'message' => 'الطالب غير موجود.'
            ], 404);
        }

        // Access Control
        if ($user && $user->role === 'parent') {
            if ($student->parent_id !== $user->id) {
                return response()->json([
                    'success' => false,
                    'message' => 'غير مصرح لك بعرض درجات هذا الطالب.'
                ], 403);
            }
        } elseif ($user && $user->role === 'supervisor') {
            $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
            if ($scopedClassIds !== null && !in_array((int)$student->class_id, $scopedClassIds)) {
                return response()->json([
                    'success' => false,
                    'message' => 'غير مصرح لك بعرض درجات هذا الطالب.'
                ], 403);
            }
        }

        $activeYearId = AcademicYearService::resolveId(request());
        $gradesQuery = Grade::with('subject')
            ->forAcademicYear($activeYearId)
            ->where('student_id', $studentId)
            ->where('is_control', false);
        $grades = $gradesQuery->get();

        if ($user && $user->role === 'parent') {
            // Strict academic_year_id match (AY-02): legacy NULL or previous-year notifications NEVER unlock new-year grades
            $publishedPeriods = \App\Models\Notification::where('academic_year_id', $activeYearId)
                ->where('student_id', $studentId)
                ->where('type', 'like', 'grade_published:%')
                ->pluck('type')
                ->toArray();

            $grades = $grades->filter(function($grade) use ($publishedPeriods) {
                $termKey = $grade->term === 1 ? 'term1' : 'term2';
                $monthKey = $grade->month === 0 ? 'final' : ('m' . $grade->month);
                $expectedType = "grade_published:{$termKey}:{$monthKey}";

                return in_array($expectedType, $publishedPeriods);
            });
        }

        $mappedGrades = $grades->map(function($grade) {
            // Map term and month to frontend keys if necessary
            $termKey = $grade->term === 1 ? 'term1' : 'term2';
            $monthKey = $grade->month === 0 ? 'final' : ('m' . $grade->month);

            return [
                'id' => $grade->id,
                'student_id' => $grade->student_id,
                'subject_id' => $grade->subject_id,
                'subject' => $grade->subject,
                'term' => $termKey,
                'month' => $monthKey,
                'hw_grade' => $grade->homework,
                'att_grade' => $grade->attendance,
                'beh_grade' => $grade->behavior,
                'oral_grade' => $grade->oral,
                'wrt_grade' => $grade->written,
                'final_exam' => $grade->final_exam,
                'coursework' => $grade->coursework,
                'is_control' => $grade->is_control,
                // Calculations mapped for frontend
                'month_total' => $grade->homework + $grade->attendance + $grade->behavior + $grade->oral + $grade->written,
            ];
        })->values();

        return response()->json([
            'success' => true,
            'grades' => $mappedGrades
        ]);
    }

    /**
     * حفظ ورصد الدرجات التفصيلية (حفظ شهري)
     */
    public function saveDetailed(Request $request)
    {
        $request->validate([
            'student_id' => 'required|integer|exists:students,id',
            'subject_id' => 'required|integer|exists:subjects,id',
            'term' => 'required|string|in:term1,term2,1,2',
            'month' => 'required|string|in:m1,m2,m3,final,1,2,3,0',
            'hw_grade' => 'numeric|between:0,15',
            'att_grade' => 'numeric|between:0,15',
            'beh_grade' => 'numeric|between:0,10',
            'oral_grade' => 'numeric|between:0,10',
            'wrt_grade' => 'numeric|between:0,50',
            'final_exam' => 'nullable|numeric|between:0,30',
            'coursework' => 'nullable|numeric|between:0,20',
        ]);

        $student = Student::findOrFail($request->student_id);

        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scopedClassIds !== null && !in_array($student->class_id, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك برصد درجات لطالب خارج فصولك المحددة.',
            ], 403);
        }

        // Mapping from string format (term1/term2) to integer (1/2)
        $termVal = ($request->term === 'term2' || $request->term === '2') ? 2 : 1;

        // Mapping from month string (m1/m2/m3/final) to integer (1/2/3/0)
        $monthVal = match ($request->month) {
            'm1', '1' => 1,
            'm2', '2' => 2,
            'm3', '3' => 3,
            'final', '0', 0 => 0,
            default => 1,
        };

        $yearId = AcademicYearService::resolveId($request);

        $lockSvc = app(\App\Services\OperationLockService::class);
        $scopeType = $monthVal === 0 ? 'final' : 'month';
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $termVal, $scopeType, $monthVal, $student->class_id))) {
            return $lockResp;
        }

        $updatePayload = [
            'homework' => $request->hw_grade ?: 0,
            'attendance' => $request->att_grade ?: 0,
            'behavior' => $request->beh_grade ?: 0,
            'oral' => $request->oral_grade ?: 0,
            'written' => $request->wrt_grade ?: 0,
        ];
        if ($request->has('final_exam')) {
            $updatePayload['final_exam'] = $request->final_exam;
        }
        if ($request->has('coursework')) {
            $updatePayload['coursework'] = $request->coursework;
        }

        $grade = Grade::updateOrCreate(
            [
                'academic_year_id' => $yearId,
                'student_id' => $request->student_id,
                'subject_id' => $request->subject_id,
                'term' => $termVal,
                'month' => $monthVal,
                'is_control' => false,
            ],
            $updatePayload
        );

        $grade->load(['student.schoolClass', 'subject']);
        $student = $grade->student;

        if ($student && $student->class_id) {
            $classId = $student->class_id;

            // 1. Get all student IDs in this class
            $studentsInClass = Student::where('class_id', $classId)->get();
            $studentIds = $studentsInClass->pluck('id')->toArray();
            $totalStudentsInClass = count($studentIds);

            // 2. Get subject IDs assigned to this class
            $subjectIds = \App\Models\TeacherSubject::where('class_id', $classId)->pluck('subject_id')->unique()->toArray();
            if (empty($subjectIds)) {
                $subjectIds = \App\Models\Subject::pluck('id')->toArray();
            }
            $totalSubjectsInClass = count($subjectIds);

            // 3. Count existing grade records for these students and subjects for this term/month
            $gradesCount = Grade::forAcademicYear($yearId)
                ->whereIn('student_id', $studentIds)
                ->whereIn('subject_id', $subjectIds)
                ->where('term', $termVal)
                ->where('month', $monthVal)
                ->where('is_control', false)
                ->count();

            // 4. Check if all grades are recorded
            if ($gradesCount >= ($totalStudentsInClass * $totalSubjectsInClass)) {
                $className = $student->schoolClass ? ($student->schoolClass->grade_ar . ' - ' . $student->schoolClass->section_ar) : 'غير معروف';
                $monthNames = [
                    'm1' => 'للمحصلة الأولى',
                    'm2' => 'للمحصلة الثانية',
                    'm3' => 'للمحصلة الثالثة',
                    '1' => 'للمحصلة الأولى',
                    '2' => 'للمحصلة الثانية',
                    '3' => 'للمحصلة الثالثة',
                    'final' => 'للاختبار النهائي',
                    '0' => 'للاختبار النهائي',
                ];
                $monthText = $monthNames[$request->month] ?? $request->month;

                $notifTitle = "📊 درجات جاهزة للمراجعة: {$className}";
                $notifContent = "تم اكتمال رصد درجات جميع المواد لجميع الطلاب في {$className} {$monthText} (الترم {$termVal}). يمكنك مراجعتها واعتمادها الآن.";

                $alreadyNotified = \App\Models\Notification::where('academic_year_id', $yearId)
                    ->where('title', $notifTitle)
                    ->where('content', $notifContent)
                    ->exists();

                if (!$alreadyNotified) {
                    \App\Models\Notification::create([
                        'academic_year_id' => $yearId,
                        'title' => $notifTitle,
                        'content' => $notifContent,
                        'type' => 'info',
                        'is_read' => false,
                        'student_id' => null,
                        'class_id' => null,
                        'teacher_id' => null,
                    ]);
                }
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'تم رصد الدرجات التفصيلية بنجاح',
            'grade' => $grade
        ]);
    }

    /**
     * إرسال إشعارات مجمعة بدرجات الشهر لأولياء أمور صف معين
     */
    public function publishMonthGrades(Request $request)
    {
        $request->validate([
            'class_id' => 'required|integer',
            'term' => 'required|string',
            'month' => 'required|string',
        ]);

        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');

        if ($scopedClassIds !== null && !in_array((int)$request->class_id, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك بإرسال إشعارات درجات هذا الفصل.'
            ], 403);
        }

        // Normalize term and month keys
        $termNorm = ($request->term === 'term2' || $request->term === '2') ? 'term2' : 'term1';
        $monthNorm = $request->month;
        if ($monthNorm === '0' || $monthNorm === 'final') {
            $monthNorm = 'final';
        } elseif ($monthNorm === '1' || $monthNorm === 'm1') {
            $monthNorm = 'm1';
        } elseif ($monthNorm === '2' || $monthNorm === 'm2') {
            $monthNorm = 'm2';
        } elseif ($monthNorm === '3' || $monthNorm === 'm3') {
            $monthNorm = 'm3';
        }

        $students = Student::with('parentUser')->where('class_id', $request->class_id)->get();
        
        $monthNamesMap = [
            'm1' => 'للمحصلة الأولى',
            'm2' => 'للمحصلة الثانية',
            'm3' => 'للمحصلة الثالثة',
            'final' => 'النهائية',
        ];
        $monthName = $monthNamesMap[$monthNorm] ?? ('للمحصلة ' . $monthNorm);

        $sentCount = 0;

        foreach ($students as $student) {
            if ($student->parentUser) {
                // Create database notification with explicit academic_year_id for publication tracking
                \App\Models\Notification::create([
                    'academic_year_id' => AcademicYearService::resolveId($request),
                    'title' => 'اعتماد درجات جديدة',
                    'content' => 'تم اعتماد درجات ابنكم ' . ($student->name_ar ?? '') . ' ' . $monthName . '. يمكنكم الاطلاع عليها الآن.',
                    'type' => "grade_published:{$termNorm}:{$monthNorm}",
                    'is_read' => false,
                    'student_id' => $student->id,
                ]);

                \App\Services\FcmService::sendToUser(
                    $student->parentUser,
                    'اعتماد الدرجات 📊',
                    'تم اعتماد درجات ابنكم ' . ($student->name_ar ?? '') . ' ' . $monthName . '.',
                    [
                        'type' => 'grade',
                        'student_id' => (string)$student->id,
                        'month' => (string)$request->month,
                    ]
                );
                $sentCount++;
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'تم إرسال إشعارات الدرجات لـ ' . $sentCount . ' من أولياء الأمور بنجاح.',
        ]);
    }

    /**
     * جلب درجات الكنترول العام
     */
    public function control(ListRequest $request)
    {
        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'control');

        $query = Student::query();
        if ($scopedClassIds !== null) {
            $query->whereIn('class_id', $scopedClassIds);
        }

        // Apply filters
        if ($request->filled('class_id')) {
            $query->where('class_id', $request->input('class_id'));
        }

        // Apply search
        $search = $request->input('search');
        if (!empty($search)) {
            $query->where(function($q) use ($search) {
                $q->where('name_ar', 'LIKE', "%{$search}%")
                  ->orWhere('name_en', 'LIKE', "%{$search}%")
                  ->orWhere('student_code', 'LIKE', "%{$search}%")
                  ->orWhere('secret_code', 'LIKE', "%{$search}%");
            });
        }

        // Apply sorting
        $sortBy = $request->input('sort', 'created_at');
        $direction = strtolower($request->input('direction', 'desc'));
        $query->orderBy($sortBy, $direction);
        // ترتيب ثابت عند تساوي القيم (منع تكرار/اختفاء صفوف بين الصفحات)
        if ($sortBy !== 'id') $query->orderBy($query->getModel()->getQualifiedKeyName(), $direction);

        // Safe Column Selection
        $query->select([
            'id', 'name_ar', 'name_en', 'student_code', 'secret_code', 'class_id', 'created_at'
        ]);

        $query->with(['grades' => function($q) {
            $q->forAcademicYear()->where('is_control', true)->where('month', 0);
        }, 'schoolClass']);

        $perPage = (int) $request->input('per_page', 20);
        $paginator = $query->paginate($perPage);
        $students = $paginator->getCollection();

        $controlGrades = $students->map(function($student) {
            $mathGrade = $student->grades->firstWhere('subject_id', 1);
            $scienceGrade = $student->grades->firstWhere('subject_id', 2);
            $arabicGrade = $student->grades->firstWhere('subject_id', 3);
            $englishGrade = $student->grades->firstWhere('subject_id', 4);

            $mathVal = $mathGrade ? $mathGrade->final_exam : null;
            $scienceVal = $scienceGrade ? $scienceGrade->final_exam : null;
            $arabicVal = $arabicGrade ? $arabicGrade->final_exam : null;
            $englishVal = $englishGrade ? $englishGrade->final_exam : null;

            $total = ($mathVal ?? 0) + ($scienceVal ?? 0) + ($arabicVal ?? 0) + ($englishVal ?? 0);

            return [
                'id' => $student->id,
                'student_id' => $student->id,
                'student' => [
                    'id' => $student->id,
                    'name_ar' => $student->name_ar,
                    'name_en' => $student->name_en,
                ],
                'secret_code' => $student->secret_code,
                'class_name_ar' => $student->schoolClass ? $student->schoolClass->grade_ar . ' - ' . $student->schoolClass->section_ar : '',
                'class_name_en' => $student->schoolClass ? $student->schoolClass->grade_en . ' - ' . $student->schoolClass->section_en : '',
                'math' => $mathVal,
                'science' => $scienceVal,
                'arabic' => $arabicVal,
                'english' => $englishVal,
                'total' => $total,
            ];
        });

        return response()->json([
            'success' => true,
            'control_grades' => $controlGrades,
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total()
        ]);
    }

    /**
     * تحديث رصد درجات الكنترول لطالب
     */
    public function updateControl(Request $request, string $studentId)
    {
        $request->validate([
            'math' => 'nullable|numeric',
            'science' => 'nullable|numeric',
            'arabic' => 'nullable|numeric',
            'english' => 'nullable|numeric',
        ]);

        $student = Student::findOrFail($studentId);

        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'control');
        if ($scopedClassIds !== null && !in_array($student->class_id, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك برصد درجات الكنترول لطالب خارج فصولك المحددة.',
            ], 403);
        }

        $subjectsMapping = [
            'math' => 1,
            'science' => 2,
            'arabic' => 3,
            'english' => 4
        ];

        $yearId = AcademicYearService::resolveId($request);

        $lockSvc = app(\App\Services\OperationLockService::class);
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, 1, 'control', 0, $student->class_id))) {
            return $lockResp;
        }

        foreach ($subjectsMapping as $inputName => $subId) {
            if ($request->has($inputName)) {
                Grade::updateOrCreate(
                    [
                        'academic_year_id' => $yearId,
                        'student_id' => $student->id,
                        'subject_id' => $subId,
                        'term' => 1, // Default to Term 1
                        'month' => 0, // Final Exam indicaiton
                        'is_control' => true
                    ],
                    [
                        'homework' => 0,
                        'attendance' => 0,
                        'behavior' => 0,
                        'oral' => 0,
                        'written' => 0,
                        'final_exam' => $request->$inputName
                    ]
                );
            }
        }

        $student->load('schoolClass');
        if ($student->class_id) {
            $classId = $student->class_id;

            // 1. Get all student IDs in this class
            $studentsInClass = Student::where('class_id', $classId)->get();
            $studentIds = $studentsInClass->pluck('id')->toArray();
            $totalStudentsInClass = count($studentIds);

            // 2. Control subjects are exactly 4
            $subjectIds = [1, 2, 3, 4];
            $totalSubjectsInClass = count($subjectIds);

            // 3. Count existing control grade records
            $gradesCount = Grade::forAcademicYear($yearId)
                ->whereIn('student_id', $studentIds)
                ->whereIn('subject_id', $subjectIds)
                ->where('term', 1) // Default to term 1
                ->where('month', 0) // Month 0 for control final exam
                ->where('is_control', true)
                ->count();

            // 4. Check if complete
            if ($gradesCount >= ($totalStudentsInClass * $totalSubjectsInClass)) {
                $className = $student->schoolClass ? ($student->schoolClass->grade_ar . ' - ' . $student->schoolClass->section_ar) : 'غير معروف';
                $notifTitle = "📊 درجات الكنترول جاهزة للمراجعة: {$className}";
                $notifContent = "تم اكتمال رصد درجات الكنترول النهائي لجميع الطلاب في {$className} (الترم 1). يمكنك مراجعتها واعتمادها الآن.";

                $alreadyNotified = \App\Models\Notification::where('academic_year_id', $yearId)
                    ->where('title', $notifTitle)
                    ->where('content', $notifContent)
                    ->exists();

                if (!$alreadyNotified) {
                    \App\Models\Notification::create([
                        'academic_year_id' => $yearId,
                        'title' => $notifTitle,
                        'content' => $notifContent,
                        'type' => 'info',
                        'is_read' => false,
                        'student_id' => null,
                        'class_id' => null,
                        'teacher_id' => null,
                    ]);
                }
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'تم رصد درجات الكنترول الرقمي بنجاح'
        ]);
    }

    /**
     * توليد الأرقام السرية للكنترول الرقمي
     */
    public function generateSecretCodes(Request $request)
    {
        $request->validate([
            'prefix' => 'nullable|string',
            'multiplier' => 'required|numeric',
            'offset' => 'required|numeric',
            'modulo' => 'required|numeric',
        ]);

        $prefix = $request->prefix ?: 'SEC-';
        
        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'control');

        $query = Student::query();
        if ($scopedClassIds !== null) {
            $query->whereIn('class_id', $scopedClassIds);
        }
        $students = $query->get();

        foreach ($students as $student) {
            $reg = $student->id;
            $numVal = ($reg * $request->multiplier + $request->offset) % $request->modulo;
            $code = $prefix . str_pad($numVal, 4, '0', STR_PAD_LEFT);

            $student->update(['secret_code' => $code]);
        }

        return response()->json([
            'success' => true,
            'message' => 'تم توليد وتطبيق الأرقام السرية بنجاح لجميع الطلاب'
        ]);
    }

    /**
     * تطبيع النص العربي للبحث والترتيب وكشف الصفوف الوزارية
     */
    public static function normalizeArabic(?string $text): string
    {
        $s = trim((string) ($text ?? ''));
        $s = str_replace(['أ', 'إ', 'آ'], 'ا', $s);
        $s = str_replace('ة', 'ه', $s);
        $s = str_replace('ى', 'ي', $s);
        return preg_replace('/\s+/u', ' ', $s) ?? $s;
    }

    /**
     * كشف الصفوف الوزارية (التاسع، الثالث الثانوي): توزيع 20 محصلة + 80 نهائي = 100 للترم
     */
    public static function isMinisterialGrade(?string $gradeOrClassName): bool
    {
        $norm = self::normalizeArabic($gradeOrClassName);
        if ($norm === '') {
            return false;
        }
        return str_contains($norm, 'تاسع')
            || str_contains($norm, 'ثالث ثانوي')
            || str_contains($norm, 'الثالث الثانوي')
            || str_contains($norm, 'الثالث ثانوي')
            || str_contains($norm, 'ثالث الثانوي');
    }

    /**
     * تقريب الدرجات والمحصلات لأقرب عدد صحيح (Round Half Up: 15.5 -> 16, 15.4 -> 15, 16.48 -> 16, 16.50 -> 17)
     */
    public static function roundHalfUpInt(float|int|null $val): int
    {
        $num = (float) ($val ?? 0);
        if ($num < 0) {
            return -(int) floor(abs($num) + 0.5 + 1e-9);
        }
        return (int) floor($num + 0.5 + 1e-9);
    }

    /**
     * تقريب النسب والمعدلات إلى منزلة عشرية واحدة (Round Half Up: 74.4%)
     */
    public static function roundOneDecimal(float|int|null $val): float
    {
        $num = (float) ($val ?? 0);
        $scaled = floor(abs($num) * 10 + 0.5 + 1e-9) / 10;
        return $num < 0 ? -$scaled : $scaled;
    }

    /**
     * سلم التقديرات المعتمد: ممتاز >= 90 | جيد جداً >= 80 | جيد >= 65 | مقبول >= 50 | ضعيف < 50
     */
    public static function getGradeEstimate(float $pct): string
    {
        if ($pct >= 90) return 'ممتاز';
        if ($pct >= 80) return 'جيد جداً';
        if ($pct >= 65) return 'جيد';
        if ($pct >= 50) return 'مقبول';
        return 'ضعيف';
    }

    /**
     * جلب جميع درجات جميع الطلاب في فصل معين (كل المواد)
     */
    public function getByClass(Request $request, string $classId)
    {
        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');

        if ($scopedClassIds !== null && !in_array((int)$classId, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك بالوصول لدرجات هذا الفصل.'
            ], 403);
        }

        $schoolClass = \App\Models\SchoolClass::find($classId);
        $isMinisterial = self::isMinisterialGrade($schoolClass?->grade_ar ?? $schoolClass?->name ?? '');

        $yearId = AcademicYearService::resolveId($request);
        $enrolledIds = null;
        if ($yearId) {
            $enrolledIds = StudentEnrollment::where('academic_year_id', $yearId)
                ->where('class_id', $classId)
                ->pluck('student_id');
        }

        if ($enrolledIds !== null && $enrolledIds->isNotEmpty()) {
            $students = Student::whereIn('id', $enrolledIds)->orderBy('name_ar')->orderBy('id')->get();
        } else {
            $students = Student::where('class_id', $classId)->orderBy('name_ar')->orderBy('id')->get();
        }

        $subjects = \App\Models\Subject::all();

        $result = [];

        foreach ($students as $student) {
            $dbGrades = Grade::with('subject')
                ->forAcademicYear($yearId)
                ->where('student_id', $student->id)
                ->where('is_control', false)
                ->get();

            // Build same structure as frontend expects in detailedGrades state
            $gradesMap = [];
            foreach (['term1', 'term2'] as $termKey) {
                $termVal = $termKey === 'term1' ? 1 : 2;
                $gradesMap[$termKey] = [];
                foreach ($subjects as $subject) {
                    $subjectName = $subject->name_ar;
                    $gradesMap[$termKey][$subjectName] = [
                        'm1' => ['homework' => 0, 'attendance' => 0, 'behavior' => 0, 'oral' => 0, 'written' => 0],
                        'm2' => ['homework' => 0, 'attendance' => 0, 'behavior' => 0, 'oral' => 0, 'written' => 0],
                        'm3' => ['homework' => 0, 'attendance' => 0, 'behavior' => 0, 'oral' => 0, 'written' => 0],
                        'finalExam' => 0,
                        'coursework' => null,
                        'm1_recorded' => false,
                        'm2_recorded' => false,
                        'm3_recorded' => false,
                        'final_recorded' => false,
                    ];

                    $termGrades = $dbGrades->filter(fn($g) => $g->term === $termVal && $g->subject && $g->subject->name_ar === $subjectName);

                    foreach ($termGrades as $g) {
                        $monthKey = $g->month === 0 ? null : ('m' . $g->month);
                        if ($monthKey) {
                            $gradesMap[$termKey][$subjectName][$monthKey] = [
                                'homework'   => (float)$g->homework,
                                'attendance' => (float)$g->attendance,
                                'behavior'   => (float)$g->behavior,
                                'oral'       => (float)$g->oral,
                                'written'    => (float)$g->written,
                            ];
                            $gradesMap[$termKey][$subjectName][$monthKey . '_recorded'] = true;
                        } else {
                            // month === 0 means final exam & term coursework
                            $gradesMap[$termKey][$subjectName]['finalExam'] = (float)$g->final_exam;
                            $gradesMap[$termKey][$subjectName]['coursework'] = $g->coursework !== null ? (float)$g->coursework : null;
                            $gradesMap[$termKey][$subjectName]['final_recorded'] = true;
                        }
                    }
                }
            }

            $result[] = [
                'studentId'   => (string)$student->id,
                'studentName' => $student->name_ar ?? $student->name ?? 'غير معروف',
                'grades'      => $gradesMap,
            ];
        }

        return response()->json([
            'success'      => true,
            'classId'      => (string)$classId,
            'distribution' => [
                'is_ministerial' => $isMinisterial,
                'coursework_max' => 20,
                'final_exam_max' => $isMinisterial ? 80 : 30,
                'term_max'       => $isMinisterial ? 100 : 50,
                'monthly_max'    => 100,
            ],
            'students'     => $result,
        ]);
    }

    public function getByClassAndSubject(Request $request, string $classId, string $subjectId)
    {
        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');

        if ($scopedClassIds !== null && !in_array((int)$classId, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك بالوصول لدرجات هذا الفصل.'
            ], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $enrolledIds = null;
        if ($yearId) {
            $enrolledIds = StudentEnrollment::where('academic_year_id', $yearId)
                ->where('class_id', $classId)
                ->pluck('student_id');
        }

        if ($enrolledIds !== null && $enrolledIds->isNotEmpty()) {
            $students = Student::whereIn('id', $enrolledIds)->orderBy('name_ar')->orderBy('id')->get();
        } else {
            $students = Student::where('class_id', $classId)->orderBy('name_ar')->orderBy('id')->get();
        }

        $grades = $students->map(function($student) use ($subjectId, $yearId) {
            $dbGrades = Grade::forAcademicYear($yearId)
                ->where('student_id', $student->id)
                ->where('subject_id', $subjectId)
                ->where('is_control', false)
                ->get();

            $termRecords = [];
            for ($term = 1; $term <= 2; $term++) {
                $termGrades = $dbGrades->where('term', $term);
                
                $months = [];
                for ($month = 1; $month <= 3; $month++) {
                    $mGrade = $termGrades->where('month', $month)->first();
                    $months[] = [
                        'monthIndex' => $month,
                        'attendance' => $mGrade ? (float) $mGrade->attendance : 0.0,
                        'behavior' => $mGrade ? (float) $mGrade->behavior : 0.0,
                        'oral' => $mGrade ? (float) $mGrade->oral : 0.0,
                        'homework' => $mGrade ? (float) $mGrade->homework : 0.0,
                        'written' => $mGrade ? (float) $mGrade->written : 0.0,
                        'isSaved' => $mGrade != null,
                    ];
                }

                $finalGrade = $termGrades->where('month', 0)->first();
                $termRecords[$term] = [
                    'termIndex' => $term,
                    'months' => $months,
                    'coursework' => ($finalGrade && $finalGrade->coursework !== null) ? (float) $finalGrade->coursework : null,
                    'finalExam' => $finalGrade ? (float) $finalGrade->final_exam : 0.0,
                    'isFinalSaved' => $finalGrade != null,
                ];
            }

            return [
                'studentId' => (string) $student->id,
                'studentName' => $student->name_ar ?? $student->name ?? 'غير معروف',
                'studentPhotoUrl' => $student->photo_url,
                'subjectId' => (string) $subjectId,
                'firstTerm' => $termRecords[1],
                'secondTerm' => $termRecords[2],
            ];
        });

        return response()->json([
            'success' => true,
            'classId' => (string) $classId,
            'subjectId' => (string) $subjectId,
            'grades' => $grades,
        ]);
    }

    /**
     * ترحيل المحصلة الشهرية (م1 + م2 + م3 ÷ 15 = من 20) إلى سجل المحصلة النهائية للفصل
     */
    public function transferCoursework(Request $request)
    {
        $request->validate([
            'class_id' => 'required|exists:classes,id',
            'term' => 'required|string|in:term1,term2,1,2',
            'subject_id' => 'nullable|integer|exists:subjects,id',
        ]);

        $user = $request->user();
        $classId = (int) $request->class_id;
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scopedClassIds !== null && !in_array($classId, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك بترحيل درجات هذا الفصل.',
            ], 403);
        }

        $termVal = ($request->term === 'term2' || $request->term === '2') ? 2 : 1;
        $yearId = AcademicYearService::resolveId($request);
        $lockSvc = app(\App\Services\OperationLockService::class);
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $termVal, 'final', 0, $classId))) {
            return $lockResp;
        }

        $students = Student::where('class_id', $classId)->get(['id']);
        $subjectIds = $request->filled('subject_id')
            ? [(int) $request->subject_id]
            : \App\Models\TeacherSubject::where('class_id', $classId)->pluck('subject_id')->unique()->toArray();

        if (empty($subjectIds)) {
            $subjectIds = \App\Models\Subject::pluck('id')->toArray();
        }

        $transferredCount = 0;

        foreach ($students as $student) {
            foreach ($subjectIds as $subId) {
                $monthlyGrades = Grade::forAcademicYear($yearId)
                    ->where('student_id', $student->id)
                    ->where('subject_id', $subId)
                    ->where('term', $termVal)
                    ->where('is_control', false)
                    ->whereIn('month', [1, 2, 3])
                    ->get();

                $sum300 = $monthlyGrades->sum(function ($g) {
                    return (float)$g->homework + (float)$g->attendance + (float)$g->behavior + (float)$g->oral + (float)$g->written;
                });

                $coursework = min(20, max(0, self::roundHalfUpInt($sum300 / 15)));

                $existingFinal = Grade::forAcademicYear($yearId)
                    ->where('student_id', $student->id)
                    ->where('subject_id', $subId)
                    ->where('term', $termVal)
                    ->where('month', 0)
                    ->where('is_control', false)
                    ->first();

                if ($existingFinal) {
                    $existingFinal->update(['coursework' => $coursework]);
                } else {
                    Grade::create([
                        'academic_year_id' => $yearId,
                        'student_id' => $student->id,
                        'subject_id' => $subId,
                        'term' => $termVal,
                        'month' => 0,
                        'is_control' => false,
                        'homework' => 0,
                        'attendance' => 0,
                        'behavior' => 0,
                        'oral' => 0,
                        'written' => 0,
                        'coursework' => $coursework,
                        'final_exam' => 0,
                    ]);
                }

                $transferredCount++;
            }
        }

        $termLabel = $termVal === 1 ? 'الترم الأول' : 'الترم الثاني';
        return response()->json([
            'success' => true,
            'transferred_count' => $transferredCount,
            'message' => "تم ترحيل المحصلة (من 20) لـ {$transferredCount} سجل في {$termLabel} بنجاح.",
        ]);
    }

    /**
     * إرسال النتائج الشهرية / الفصلية / النهائية إلى أولياء الأمور
     * يدعم:
     * - النطاقات: m1, m2, m3, term1, term2, yearly
     * - التوزيع الوزاري (التاسع والثالث الثانوي: 20 محصلة + 80 نهائي = 100 للترم)
     * - التقريب الموحد (Round Half Up للأقرب الصحيح للدرجات، منزلة عشرية واحدة للنسبة)
     * - الترتيب الكثيف (Dense Ranking: 1, 2, 2, 3) مع الترتيب الأبجدي عند التساوي
     * - الاستبعاد اليدوي قبل الإرسال (excluded_student_ids) [P4-27]
     * - تعليق الطلاب ذوي الدرجات الناقصة تلقائياً (suspend_incomplete) مع ذكر المواد الناقصة [P4-28]
     */
    public function sendResultsToParents(Request $request)
    {
        $request->validate([
            'class_id' => 'required|exists:classes,id',
            'scope' => 'required|string|in:m1,m2,m3,term1,term2,yearly',
            'term' => 'nullable|string|in:term1,term2,1,2',
            'month_name' => 'nullable|string|max:40',
            'passing_score' => 'nullable|numeric|between:1,100',
            'excluded_student_ids' => 'nullable|array',
            'excluded_student_ids.*' => 'integer',
            'suspend_incomplete' => 'nullable|boolean',
            'dry_run' => 'nullable|boolean',
            'allow_resend' => 'nullable|boolean',
        ]);

        $user = $request->user();
        $classId = (int) $request->class_id;
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scopedClassIds !== null && !in_array($classId, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك بإرسال نتائج هذا الفصل.',
            ], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $scope = (string) $request->scope;
        $isMonthlyScope = in_array($scope, ['m1', 'm2', 'm3'], true);
        $monthNum = $isMonthlyScope ? (int) substr($scope, 1) : 0;
        $termParam = (string) $request->input('term', 'term1');
        $selectedTermVal = ($termParam === 'term2' || $termParam === '2') ? 2 : 1;
        $monthName = trim((string) $request->input('month_name', ''));
        $passingPct = (float) ($request->input('passing_score', 50));
        $excludedIds = array_map('intval', $request->input('excluded_student_ids', []));
        $suspendIncomplete = $request->boolean('suspend_incomplete', true);
        $dryRun = $request->boolean('dry_run', false);
        $allowResend = $request->boolean('allow_resend', false);

        // 1. In-flight double-click lock (Debounce / In-flight race condition prevention)
        $lockKey = "send_results_lock_{$classId}_{$scope}_{$selectedTermVal}";
        $lock = \Illuminate\Support\Facades\Cache::lock($lockKey, 15);
        if (!$lock->get()) {
            return response()->json([
                'success' => false,
                'message' => 'عملية إرسال نتائج جارية بالفعل لهذا الفصل، يُرجى الانتظار حتى تكتمل.',
            ], 429);
        }

        try {
            $schoolClass = \App\Models\SchoolClass::find($classId);
            $classLabel = $schoolClass ? "{$schoolClass->grade_ar} - {$schoolClass->section_ar}" : '';
            $isMinisterial = self::isMinisterialGrade($schoolClass?->grade_ar ?? $schoolClass?->name ?? '');

            $enrolledIds = $yearId
                ? StudentEnrollment::where('academic_year_id', $yearId)->where('class_id', $classId)->pluck('student_id')
                : null;
            if ($enrolledIds !== null && $enrolledIds->isNotEmpty()) {
                $students = Student::whereIn('id', $enrolledIds)->orderBy('name_ar')->orderBy('id')->get();
            } else {
                $students = Student::where('class_id', $classId)->orderBy('name_ar')->orderBy('id')->get();
            }

            $subjectIds = \App\Models\TeacherSubject::where('class_id', $classId)->pluck('subject_id')->unique()->toArray();
            if (empty($subjectIds)) {
                $subjectIds = \App\Models\Subject::pluck('id')->toArray();
            }
            $subjectNamesMap = \App\Models\Subject::whereIn('id', $subjectIds)->pluck('name_ar', 'id')->toArray();

            $subjectsCount = max(1, count($subjectIds));
            if ($isMonthlyScope) {
                $maxPerSubject = 100;
            } elseif ($scope === 'yearly') {
                $maxPerSubject = $isMinisterial ? 200 : 100;
            } else {
                // term1 or term2 (Mid-year / Term notice)
                $maxPerSubject = $isMinisterial ? 100 : 50;
            }
            $maxTotal = $subjectsCount * $maxPerSubject;

            $rankedList = [];
            foreach ($students as $student) {
                $grades = Grade::forAcademicYear($yearId)
                    ->where('student_id', $student->id)
                    ->whereIn('subject_id', $subjectIds)
                    ->where('is_control', false)
                    ->get();

                $sumTotal = 0;
                $missingSubjects = [];

                if ($isMonthlyScope) {
                    foreach ($subjectIds as $subId) {
                        $mRec = $grades->where('subject_id', $subId)
                            ->where('term', $selectedTermVal)
                            ->where('month', $monthNum)
                            ->first();
                        if (!$mRec) {
                            $missingSubjects[] = $subjectNamesMap[$subId] ?? "مادة #{$subId}";
                            continue;
                        }
                        $mSum = (float)$mRec->homework + (float)$mRec->attendance + (float)$mRec->behavior + (float)$mRec->oral + (float)$mRec->written;
                        $sumTotal += self::roundHalfUpInt($mSum);
                    }
                } else {
                    $termsToCalc = $scope === 'yearly' ? [1, 2] : [$scope === 'term1' ? 1 : 2];
                    foreach ($subjectIds as $subId) {
                        $subMissing = false;
                        foreach ($termsToCalc as $tVal) {
                            $subGrades = $grades->where('subject_id', $subId)->where('term', $tVal);
                            $finalRec = $subGrades->where('month', 0)->first();
                            $monthlyRecs = $subGrades->whereIn('month', [1, 2, 3]);

                            if (!$finalRec && $monthlyRecs->isEmpty()) {
                                $subMissing = true;
                                continue;
                            }

                            if ($finalRec && $finalRec->coursework !== null) {
                                $cw = self::roundHalfUpInt((float) $finalRec->coursework);
                            } else {
                                $mSum = $monthlyRecs->sum(function ($g) {
                                    return (float)$g->homework + (float)$g->attendance + (float)$g->behavior + (float)$g->oral + (float)$g->written;
                                });
                                $cw = self::roundHalfUpInt($mSum / 15);
                            }
                            $fe = $finalRec ? self::roundHalfUpInt((float) ($finalRec->final_exam ?? 0)) : 0;
                            $sumTotal += ($cw + $fe);
                        }
                        if ($subMissing) {
                            $missingSubjects[] = $subjectNamesMap[$subId] ?? "مادة #{$subId}";
                        }
                    }
                }

                $pct = $maxTotal > 0 ? self::roundOneDecimal(min(100, ($sumTotal / $maxTotal) * 100)) : 0.0;
                $rankedList[] = [
                    'student' => $student,
                    'name_norm' => self::normalizeArabic($student->name_ar ?? $student->name ?? ''),
                    'total' => $sumTotal,
                    'percentage' => $pct,
                    'passed' => $pct >= $passingPct,
                    'missing_subjects' => $missingSubjects,
                ];
            }

            // Dense Ranking (1, 2, 2, 3) descending by total, tie-broken alphabetically
            usort($rankedList, function ($a, $b) {
                if ($b['total'] !== $a['total']) {
                    return $b['total'] <=> $a['total'];
                }
                return strcmp($a['name_norm'], $b['name_norm']);
            });

            $currentRank = 0;
            $lastTotal = null;
            foreach ($rankedList as &$entryRef) {
                if ($lastTotal === null || $entryRef['total'] !== $lastTotal) {
                    $currentRank++;
                    $lastTotal = $entryRef['total'];
                }
                $entryRef['rank'] = $currentRank;
            }
            unset($entryRef);

            $scopeLabel = match ($scope) {
                'm1' => 'نتيجة المحصلة الأولى' . ($monthName !== '' ? " (شهر {$monthName})" : ''),
                'm2' => 'نتيجة المحصلة الثانية' . ($monthName !== '' ? " (شهر {$monthName})" : ''),
                'm3' => 'نتيجة المحصلة الثالثة' . ($monthName !== '' ? " (شهر {$monthName})" : ''),
                'term1' => 'إشعار نصف العام (الترم الأول)',
                'term2' => 'إشعار الترم الثاني',
                default => 'النتيجة النهائية للعام الدراسي',
            };

            $notifType = match ($scope) {
                'm1', 'm2', 'm3' => "grade_published:term{$selectedTermVal}:{$scope}",
                'term1' => 'grade_published:term1:final',
                'term2' => 'grade_published:term2:final',
                default => 'grade_published:yearly',
            };

            $dbSavedCount = 0;
            $fcmAcceptedCount = 0;
            $fcmFailedCount = 0;
            $noTokenCount = 0;
            $alreadySentCount = 0;
            $excludedStudents = [];
            $suspendedStudents = [];
            $noParentCount = 0;
            $recipientDetails = [];

            foreach ($rankedList as $entry) {
                $student = $entry['student'];
                $sid = (int) $student->id;

                // P4-27: Manual exclusion before batch send
                if (in_array($sid, $excludedIds, true)) {
                    $excludedStudents[] = [
                        'student_id' => $sid,
                        'student_name' => $student->name_ar ?? $student->name ?? '',
                        'reason' => 'مستبعد يدوياً قبل الإرسال',
                    ];
                    continue;
                }

                // P4-28: Auto-suspend incomplete students
                if ($suspendIncomplete && !empty($entry['missing_subjects'])) {
                    $suspendedStudents[] = [
                        'student_id' => $sid,
                        'student_name' => $student->name_ar ?? $student->name ?? '',
                        'missing_subjects' => $entry['missing_subjects'],
                        'reason' => 'معلّق تلقائياً لنقص رصد: ' . implode('، ', $entry['missing_subjects']),
                    ];
                    continue;
                }

                // Student parent user resolution
                $parentUser = $student->parentUser ?? ($student->parent_id ? \App\Models\User::find($student->parent_id) : null);
                if (!$parentUser) {
                    $noParentCount++;
                    $recipientDetails[] = [
                        'student_id' => $sid,
                        'student_name' => $student->name_ar ?? $student->name ?? '',
                        'parent_id' => null,
                        'parent_name' => null,
                        'status' => 'no_parent',
                        'details' => 'لا يوجد حساب ولي أمر مسجل مرتبط بهذا الطالب',
                    ];
                    continue;
                }

                // Deduplication check: check if already sent for this academic year & student & scope
                $existingNotif = \App\Models\Notification::where('academic_year_id', $yearId)
                    ->where('student_id', $student->id)
                    ->where('type', $notifType)
                    ->first();

                if ($existingNotif && !$allowResend) {
                    $alreadySentCount++;
                    $recipientDetails[] = [
                        'student_id' => $sid,
                        'student_name' => $student->name_ar ?? $student->name ?? '',
                        'parent_id' => $parentUser->id,
                        'parent_name' => $parentUser->name ?? '',
                        'notification_id' => $existingNotif->id,
                        'status' => 'already_sent',
                        'details' => 'تم إرسال هذا الإشعار مسبقاً وتخطي التكرار (يمكن تفعيل خيار إعادة الإرسال للتحديث)',
                    ];
                    continue;
                }

                $rank = $entry['rank'];
                $pct = $entry['percentage'];
                $pctText = fmod($pct, 1.0) === 0.0 ? (string) (int) $pct : number_format($pct, 1, '.', '');
                $estimate = self::getGradeEstimate($pct);
                $statusAr = $entry['passed'] ? 'ناجح' : 'راسب';

                $notifTitle = "{$scopeLabel} — {$student->name_ar}";
                $notifContent = "السيد ولي أمر الطالب/ـة {$student->name_ar} ({$classLabel}):\n"
                              . "المجموع: {$entry['total']} / {$maxTotal} | النسبة: {$pctText}% | التقدير: {$estimate} | الترتيب: {$rank} | الحالة: {$statusAr}.";

                $hasToken = \App\Models\UserFcmToken::where('user_id', $parentUser->id)->exists() || !empty($parentUser->fcm_token);

                if ($dryRun) {
                    $dbSavedCount++;
                    if ($hasToken) {
                        $fcmAcceptedCount++;
                    } else {
                        $noTokenCount++;
                    }
                    $recipientDetails[] = [
                        'student_id' => $sid,
                        'student_name' => $student->name_ar ?? $student->name ?? '',
                        'parent_id' => $parentUser->id,
                        'parent_name' => $parentUser->name ?? '',
                        'status' => 'dry_run_ready',
                        'has_token' => $hasToken,
                        'details' => $hasToken ? 'جاهز للإرسال (يوجد توكن FCM مسجل لدى ولي الأمر)' : 'جاهز للتسجيل بالنظام فقط (لا يوجد تطبيق ولي أمر نشط)',
                    ];
                    continue;
                }

                // Real DB insertion using exact valid schema
                if ($existingNotif && $allowResend) {
                    $existingNotif->update([
                        'title' => $notifTitle,
                        'content' => $notifContent,
                        'edited_at' => now(),
                    ]);
                    $notifId = $existingNotif->id;
                } else {
                    $notif = \App\Models\Notification::create([
                        'academic_year_id' => $yearId,
                        'title' => $notifTitle,
                        'content' => $notifContent,
                        'type' => $notifType,
                        'source' => \App\Models\Notification::SOURCE_GRADES,
                        'is_read' => false,
                        'student_id' => $student->id,
                        'class_id' => $classId,
                    ]);
                    $notifId = $notif->id;
                }
                $dbSavedCount++;

                // Real FCM dispatch via FcmService::sendToUser
                $fcmDispatched = false;
                $fcmStatus = 'db_saved_no_token';

                if ($hasToken) {
                    try {
                        $fcmDispatched = \App\Services\FcmService::sendToUser(
                            $parentUser,
                            "📊 {$scopeLabel}",
                            "تم اعتماد نتيجة ابنكم {$student->name_ar}: المجموع {$entry['total']} / {$maxTotal} (النسبة: {$pctText}%).",
                            [
                                'type' => 'grade',
                                'student_id' => (string) $student->id,
                                'notification_id' => (string) $notifId,
                                'scope' => (string) $scope,
                                'class_id' => (string) $classId,
                            ]
                        );
                        if ($fcmDispatched) {
                            $fcmAcceptedCount++;
                            $fcmStatus = 'fcm_accepted';
                        } else {
                            $fcmFailedCount++;
                            $fcmStatus = 'fcm_failed';
                        }
                    } catch (\Throwable $e) {
                        \Illuminate\Support\Facades\Log::warning("FCM dispatch exception for parent {$parentUser->id}: " . $e->getMessage());
                        $fcmFailedCount++;
                        $fcmStatus = 'fcm_failed';
                    }
                } else {
                    $noTokenCount++;
                }

                $recipientDetails[] = [
                    'student_id' => $sid,
                    'student_name' => $student->name_ar ?? $student->name ?? '',
                    'parent_id' => $parentUser->id,
                    'parent_name' => $parentUser->name ?? '',
                    'notification_id' => $notifId,
                    'status' => $fcmStatus,
                    'has_token' => $hasToken,
                    'fcm_accepted' => $fcmDispatched,
                    'details' => match ($fcmStatus) {
                        'fcm_accepted' => 'تم قبول طلب الإرسال من خوادم Google FCM بنجاح',
                        'fcm_failed' => 'تم حفظ الإشعار بالنظام ولكن تعذر تسليم Push لـ FCM',
                        default => 'تم حفظ الإشعار بالنظام (ولي الأمر ليس لديه تطبيق نشط مسجل)',
                    },
                ];
            }

            $msgParts = [];
            if ($dryRun) {
                $msgParts[] = $dbSavedCount > 0
                    ? "[وضع اختبار آمن] تم تأهيل {$dbSavedCount} طالب للإرسال ({$fcmAcceptedCount} لديهم توكن FCM مسجل، {$noTokenCount} بدون توكن)"
                    : "[وضع اختبار آمن] لم يتأهل أي طالب للإرسال";
            } else {
                $msgParts[] = $dbSavedCount > 0
                    ? "تم تسجيل نتائج {$dbSavedCount} طالب بالنظام بنجاح (قُبل طلب FCM لـ {$fcmAcceptedCount} ولي أمر، و{$noTokenCount} مسجل بالنظام فقط بدون تطبيق)"
                    : "لم يتم إنشاء أي إشعارات جديدة";
            }
            if ($alreadySentCount > 0) {
                $msgParts[] = "تم تخطي تكرار {$alreadySentCount} طالب أُرسلت نتيجتهم مسبقاً";
            }
            if (count($excludedStudents) > 0) {
                $msgParts[] = "تم استبعاد " . count($excludedStudents) . " طالب يدوياً";
            }
            if (count($suspendedStudents) > 0) {
                $msgParts[] = "تم تعليق " . count($suspendedStudents) . " طالب لنقص الدرجات";
            }
            if ($noParentCount > 0) {
                $msgParts[] = "{$noParentCount} طالب بدون حساب ولي أمر مرتبط";
            }

            return response()->json([
                'success' => true,
                'dry_run' => $dryRun,
                'sent_count' => $dbSavedCount,
                'db_saved_count' => $dbSavedCount,
                'fcm_accepted_count' => $fcmAcceptedCount,
                'fcm_failed_count' => $fcmFailedCount,
                'no_token_count' => $noTokenCount,
                'already_sent_count' => $alreadySentCount,
                'excluded_count' => count($excludedStudents),
                'suspended_count' => count($suspendedStudents),
                'no_parent_count' => $noParentCount,
                'excluded_students' => $excludedStudents,
                'suspended_students' => $suspendedStudents,
                'recipients' => $recipientDetails,
                'distribution' => [
                    'is_ministerial' => $isMinisterial,
                    'max_per_subject' => $maxPerSubject,
                    'max_total' => $maxTotal,
                ],
                'message' => implode(' | ', $msgParts) . '.',
            ]);
        } finally {
            optional($lock)->release();
        }
    }

    /** يحوّل مدخلات الترم والشهر إلى القيم الرقمية المخزنة */
    private function sheetKeys(Request $request): array
    {
        $term = ($request->term === 'term2' || $request->term === '2') ? 2 : 1;
        $month = match ((string) $request->month) {
            'm1', '1' => 1, 'm2', '2' => 2, 'm3', '3' => 3, default => 0,
        };
        return [$term, $month];
    }

    /** يتحقق من أن المستخدم إدارة مخوّلة بالمسح/النقل وأن الصف ضمن صلاحياته */
    private function denySheetActionIfUnauthorized(Request $request, int $classId)
    {
        $user = $request->user();
        if (!$user || $user->role === 'teacher') {
            return response()->json(['success' => false, 'message' => 'مسح أو نقل الكشف متاح للإدارة فقط.'], 403);
        }
        $scoped = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scoped !== null && !in_array($classId, array_map('intval', $scoped), true)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بالتعديل على درجات هذا الصف.'], 403);
        }
        return null;
    }

    /** يجلب معرّفات طلاب صف أو مجموعة صفوف في العام الدراسي المحدد (باحترام قيود العام عند وجودها) */
    private function classStudentIdsForYear(int|array $classIds, ?int $yearId)
    {
        $ids = is_array($classIds) ? $classIds : [$classIds];
        if ($yearId && StudentEnrollment::where('academic_year_id', $yearId)->exists()) {
            return StudentEnrollment::where('academic_year_id', $yearId)
                ->whereIn('class_id', $ids)
                ->pluck('student_id');
        }
        return Student::whereIn('class_id', $ids)->pluck('id');
    }

    /** POST /grades/clear-sheet — مسح كل درجات مادة في صف لشهر وترم محددين */
    public function clearSheet(Request $request)
    {
        $request->validate([
            'class_id' => 'required|integer|exists:classes,id',
            'subject_id' => 'required|integer|exists:subjects,id',
            'term' => 'required|string|in:term1,term2,1,2',
            'month' => 'required|string|in:m1,m2,m3,1,2,3',
        ]);
        if ($deny = $this->denySheetActionIfUnauthorized($request, (int) $request->class_id)) {
            return $deny;
        }
        [$term, $month] = $this->sheetKeys($request);
        $yearId = AcademicYearService::resolveId($request);
        $lockSvc = app(\App\Services\OperationLockService::class);
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $term, $month === 0 ? 'final' : 'month', $month, (int) $request->class_id))) {
            return $lockResp;
        }
        $studentIds = $this->classStudentIdsForYear((int) $request->class_id, $yearId);
        $deleted = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $studentIds)
            ->where('subject_id', $request->subject_id)
            ->where('term', $term)->where('month', $month)
            ->where('is_control', false)
            ->delete();

        return response()->json(['success' => true, 'deleted' => $deleted, 'message' => "تم مسح درجات $deleted طالب من الكشف."]);
    }

    /** POST /grades/copy-sheet — نسخ (أو نقل) درجات كشف مادة إلى كشف مادة أخرى لنفس الصف والشهر والترم */
    public function copySheet(Request $request)
    {
        $request->validate([
            'class_id' => 'required|integer|exists:classes,id',
            'from_subject_id' => 'required|integer|exists:subjects,id',
            'to_subject_id' => 'required|integer|exists:subjects,id|different:from_subject_id',
            'term' => 'required|string|in:term1,term2,1,2',
            'month' => 'required|string|in:m1,m2,m3,1,2,3',
            'move' => 'sometimes|boolean',
        ]);
        if ($deny = $this->denySheetActionIfUnauthorized($request, (int) $request->class_id)) {
            return $deny;
        }
        [$term, $month] = $this->sheetKeys($request);
        $yearId = AcademicYearService::resolveId($request);
        $studentIds = $this->classStudentIdsForYear((int) $request->class_id, $yearId);

        $sources = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $studentIds)
            ->where('subject_id', $request->from_subject_id)
            ->where('term', $term)->where('month', $month)
            ->where('is_control', false)->get();

        $count = 0;
        \DB::transaction(function () use ($sources, $request, $term, $month, $yearId, &$count) {
            foreach ($sources as $src) {
                Grade::updateOrCreate(
                    [
                        'academic_year_id' => $yearId,
                        'student_id' => $src->student_id,
                        'subject_id' => $request->to_subject_id,
                        'term' => $term,
                        'month' => $month,
                        'is_control' => false,
                    ],
                    [
                        'homework' => $src->homework,
                        'attendance' => $src->attendance,
                        'behavior' => $src->behavior,
                        'oral' => $src->oral,
                        'written' => $src->written,
                    ]
                );
                $count++;
                if ($request->boolean('move')) {
                    $src->delete();
                }
            }
        });

        $verb = $request->boolean('move') ? 'نقل' : 'نسخ';
        return response()->json(['success' => true, 'count' => $count, 'message' => "تم $verb درجات $count طالب إلى الكشف الجديد."]);
    }

    /** POST /grades/copy-month — نسخ درجات شهر سابق إلى شهر لاحق للشعبة (مع احترام قفل الدرجات) (P5) */
    public function copyMonthGrades(Request $request)
    {
        $request->validate([
            'class_id' => 'required|integer|exists:classes,id',
            'term' => 'required|string|in:term1,term2,1,2',
            'from_month' => 'required|string|in:m1,m2,1,2',
            'to_month' => 'required|string|in:m2,m3,2,3',
            'subject_id' => 'nullable|integer|exists:subjects,id',
            'overwrite' => 'nullable|boolean',
        ]);

        if ($deny = $this->denySheetActionIfUnauthorized($request, (int) $request->class_id)) {
            return $deny;
        }

        $term = in_array((string)$request->term, ['term1', '1'], true) ? 1 : 2;
        $fromMonth = in_array((string)$request->from_month, ['m1', '1'], true) ? 1 : 2;
        $toMonth = in_array((string)$request->to_month, ['m2', '2'], true) ? 2 : 3;

        if ($fromMonth >= $toMonth) {
            return response()->json(['success' => false, 'message' => 'يجب أن يكون الشهر المنسوخ منه سابقاً للشهر المنسوخ إليه.'], 422);
        }

        $yearId = AcademicYearService::resolveId($request);
        $lockSvc = app(\App\Services\OperationLockService::class);
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $term, 'month', $toMonth, (int) $request->class_id))) {
            return $lockResp;
        }

        $studentIds = $this->classStudentIdsForYear((int) $request->class_id, $yearId);
        $query = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $studentIds)
            ->where('term', $term)
            ->where('month', $fromMonth)
            ->where('is_control', false);

        if ($request->filled('subject_id')) {
            $query->where('subject_id', (int) $request->subject_id);
        }

        $sources = $query->get();
        if ($sources->isEmpty()) {
            return response()->json(['success' => false, 'message' => 'لا توجد درجات مسجلة في الشهر السابق لنسخها.'], 404);
        }

        $overwrite = $request->boolean('overwrite', false);
        $copiedCount = 0;

        \DB::transaction(function () use ($sources, $term, $toMonth, $yearId, $overwrite, &$copiedCount) {
            foreach ($sources as $src) {
                $targetGrade = Grade::firstOrNew([
                    'academic_year_id' => $yearId,
                    'student_id' => $src->student_id,
                    'subject_id' => $src->subject_id,
                    'term' => $term,
                    'month' => $toMonth,
                    'is_control' => false,
                ]);

                if (!$overwrite && $targetGrade->exists && ($targetGrade->homework > 0 || $targetGrade->attendance > 0 || $targetGrade->behavior > 0 || $targetGrade->oral > 0 || $targetGrade->written > 0)) {
                    continue;
                }

                $targetGrade->homework = $src->homework;
                $targetGrade->attendance = $src->attendance;
                $targetGrade->behavior = $src->behavior;
                $targetGrade->oral = $src->oral;
                $targetGrade->written = $src->written;
                $targetGrade->save();
                $copiedCount++;
            }
        });

        $monthNames = [1 => 'الأول', 2 => 'الثاني', 3 => 'الثالث'];
        return response()->json([
            'success' => true,
            'message' => "تم نسخ درجات الشهر {$monthNames[$fromMonth]} إلى الشهر {$monthNames[$toMonth]} بنجاح (تم تحديث {$copiedCount} سجل).",
            'copied_count' => $copiedCount,
        ]);
    }

    /** POST /grades/clear-grade-level — مسح جميع درجات صف دراسي كامل بكل شعبه ومواده وأشهره (للمدير فقط) */
    public function clearGradeLevel(Request $request)
    {
        $user = $request->user();
        if (!$user || $user->role !== 'admin') {
            return response()->json(['success' => false, 'message' => 'مسح درجات صف دراسي كامل متاح لمدير النظام فقط.'], 403);
        }

        $request->validate([
            'grade_ar' => 'required|string|max:120',
            'include_control' => 'sometimes|boolean',
        ]);

        $gradeAr = trim((string) $request->input('grade_ar'));
        $classIds = \App\Models\SchoolClass::where('grade_ar', $gradeAr)->pluck('id')->toArray();
        if (empty($classIds)) {
            return response()->json(['success' => false, 'message' => "لم يتم العثور على شعب للصف ({$gradeAr})."], 404);
        }

        $yearId = AcademicYearService::resolveId($request);
        $studentIds = $this->classStudentIdsForYear($classIds, $yearId)->unique()->values();

        $query = Grade::forAcademicYear($yearId)->whereIn('student_id', $studentIds);
        if (!$request->boolean('include_control')) {
            $query->where('is_control', false);
        }
        $deleted = $query->delete();

        return response()->json([
            'success' => true,
            'deleted' => $deleted,
            'students_count' => $studentIds->count(),
            'grade_ar' => $gradeAr,
            'message' => "تم مسح {$deleted} سجل درجة لطلاب ({$gradeAr}) في العام الدراسي المحدد.",
        ]);
    }
}

