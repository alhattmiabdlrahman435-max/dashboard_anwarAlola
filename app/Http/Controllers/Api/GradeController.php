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
            new Middleware('check.permission:detailedGrades,view', only: ['detailed', 'getByClassAndSubject', 'getByClass', 'topStudents']),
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

        $assignmentsBySubject = \App\Services\SubjectClassificationService::resolveClassAssignments((int) $student->class_id, $activeYearId)
            ->keyBy('subject_id');

        if ($user && $user->role === 'parent') {
            // Strict academic_year_id match (AY-02): legacy NULL or previous-year notifications NEVER unlock new-year grades
            $publishedPeriods = \App\Models\Notification::where('academic_year_id', $activeYearId)
                ->where('student_id', $studentId)
                ->where('type', 'like', 'grade_published:%')
                ->pluck('type')
                ->toArray();

            $grades = $grades->filter(function($grade) use ($publishedPeriods, $assignmentsBySubject) {
                $termKey = $grade->term === 1 ? 'term1' : 'term2';
                $cfg = $assignmentsBySubject->get($grade->subject_id);
                $isDesc = ($cfg['subject_type'] ?? ($grade->subject?->default_type ?? 'basic')) === 'descriptive';

                if ($isDesc) {
                    if ($grade->month !== 0) {
                        return false;
                    }
                    foreach ($publishedPeriods as $period) {
                        if (str_starts_with($period, "grade_published:{$termKey}:") || $period === 'grade_published:yearly') {
                            return true;
                        }
                    }
                    return false;
                }

                $monthKey = $grade->month === 0 ? 'final' : ('m' . $grade->month);
                $expectedPrefix = "grade_published:{$termKey}:{$monthKey}";

                foreach ($publishedPeriods as $period) {
                    if ($period === $expectedPrefix || str_starts_with($period, $expectedPrefix . ':') || $period === 'grade_published:yearly') {
                        return true;
                    }
                    // When any monthly period in a term is published and the student only has term summary (month=0) rows, allow viewing the subject list
                    if ($grade->month === 0 && str_starts_with($period, "grade_published:{$termKey}:")) {
                        return true;
                    }
                }
                return false;
            });
        } else {
            // For non-parent callers, also suppress stale monthly rows on descriptive subjects so numeric fields never leak
            $grades = $grades->filter(function($grade) use ($assignmentsBySubject) {
                $cfg = $assignmentsBySubject->get($grade->subject_id);
                $isDesc = ($cfg['subject_type'] ?? ($grade->subject?->default_type ?? 'basic')) === 'descriptive';
                return !$isDesc || $grade->month === 0;
            });
        }

        $isParentCaller = $user && $user->role === 'parent';
        $mappedGrades = $grades->filter(function ($grade) use ($assignmentsBySubject, $isParentCaller) {
            if (!$isParentCaller) {
                return true;
            }
            $cfg = $assignmentsBySubject->get($grade->subject_id);
            $subjectType = $cfg['subject_type'] ?? ($grade->subject?->default_type ?? 'basic');
            $showInParent = (bool) ($cfg['show_in_parent'] ?? ($grade->subject?->show_in_parent ?? ($subjectType !== 'internal')));
            if ($subjectType === 'internal' && !$showInParent) {
                return false;
            }
            return true;
        })->map(function($grade) use ($assignmentsBySubject) {
            // Map term and month to frontend keys if necessary
            $termKey = $grade->term === 1 ? 'term1' : 'term2';
            $monthKey = $grade->month === 0 ? 'final' : ('m' . $grade->month);
            $cfg = $assignmentsBySubject->get($grade->subject_id);
            $subjectType = $cfg['subject_type'] ?? ($grade->subject?->default_type ?? 'basic');
            $isDesc = $subjectType === 'descriptive';

            return [
                'id' => $grade->id,
                'student_id' => $grade->student_id,
                'subject_id' => $grade->subject_id,
                'subject' => $grade->subject,
                'subject_type' => $subjectType,
                'show_in_grade_sheet' => (bool) ($cfg['show_in_grade_sheet'] ?? ($grade->subject?->show_in_grade_sheet ?? true)),
                'show_in_certificate' => (bool) ($cfg['show_in_certificate'] ?? ($grade->subject?->show_in_certificate ?? true)),
                'show_in_control' => (bool) ($cfg['show_in_control'] ?? ($grade->subject?->show_in_control ?? ($subjectType === 'basic'))),
                'show_in_parent' => (bool) ($cfg['show_in_parent'] ?? ($grade->subject?->show_in_parent ?? ($subjectType !== 'internal'))),
                'term' => $termKey,
                'month' => $isDesc ? 'final' : $monthKey,
                'hw_grade' => $isDesc ? null : $grade->homework,
                'att_grade' => $isDesc ? null : $grade->attendance,
                'beh_grade' => $isDesc ? null : $grade->behavior,
                'oral_grade' => $isDesc ? null : $grade->oral,
                'wrt_grade' => $isDesc ? null : $grade->written,
                'final_exam' => $isDesc ? null : $grade->final_exam,
                'coursework' => $isDesc ? null : $grade->coursework,
                'descriptive_grade' => $grade->descriptive_grade,
                'is_control' => $grade->is_control,
                // Calculations mapped for frontend
                'month_total' => $isDesc ? null : ($grade->homework + $grade->attendance + $grade->behavior + $grade->oral + $grade->written),
            ];
        })->values()->all();

        // Ensure assigned class subjects (especially descriptive subjects, and basic subjects in an unlocked term)
        // appear in the payload whenever the student has published grades in that term (for parents) or for staff callers.
        $assignmentsToSynthesize = ($user && $user->role === 'parent')
            ? $assignmentsBySubject->filter(function ($cfg) {
                $st = $cfg['subject_type'] ?? 'basic';
                return !($st === 'internal' && !($cfg['show_in_parent'] ?? false));
            })
            : $assignmentsBySubject->filter(fn($cfg) => ($cfg['subject_type'] ?? 'basic') === 'descriptive');
        if ($assignmentsToSynthesize->isNotEmpty()) {
            $subjModels = \App\Models\Subject::whereIn('id', $assignmentsToSynthesize->keys()->all())->get()->keyBy('id');
            $existingKeys = collect($mappedGrades)->map(fn($g) => $g['subject_id'] . ':' . $g['term'])->flip();
            $unlockedTerms = ['term1', 'term2'];
            if ($user && $user->role === 'parent') {
                $unlockedTerms = [];
                foreach (['term1', 'term2'] as $tk) {
                    foreach ($publishedPeriods ?? [] as $p) {
                        if (str_starts_with($p, "grade_published:{$tk}:") || $p === 'grade_published:yearly') {
                            $unlockedTerms[] = $tk;
                            break;
                        }
                    }
                }
            }
            foreach ($assignmentsToSynthesize as $subId => $cfg) {
                $subModel = $subjModels->get($subId);
                if (!$subModel) {
                    continue;
                }
                $subType = $cfg['subject_type'] ?? ($subModel->default_type ?? 'basic');
                $isDesc = $subType === 'descriptive';
                foreach ($unlockedTerms as $tk) {
                    if (!$existingKeys->has("{$subId}:{$tk}")) {
                        $mappedGrades[] = [
                            'id' => null,
                            'student_id' => (int) $student->id,
                            'subject_id' => (int) $subId,
                            'subject' => $subModel,
                            'subject_type' => $subType,
                            'show_in_grade_sheet' => (bool) ($cfg['show_in_grade_sheet'] ?? true),
                            'show_in_certificate' => (bool) ($cfg['show_in_certificate'] ?? true),
                            'term' => $tk,
                            'month' => 'final',
                            'hw_grade' => null,
                            'att_grade' => null,
                            'beh_grade' => null,
                            'oral_grade' => null,
                            'wrt_grade' => null,
                            'final_exam' => null,
                            'coursework' => $isDesc ? null : 0,
                            'descriptive_grade' => null,
                            'is_control' => false,
                            'month_total' => $isDesc ? null : 0,
                        ];
                    }
                }
            }
        }

        return response()->json([
            'success' => true,
            'grades' => $mappedGrades,
            'descriptive_policy' => \App\Models\SchoolSetting::current()->getDescriptivePolicy(),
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
            'hw_grade' => 'nullable|numeric|between:0,15',
            'att_grade' => 'nullable|numeric|between:0,15',
            'beh_grade' => 'nullable|numeric|between:0,10',
            'oral_grade' => 'nullable|numeric|between:0,10',
            'wrt_grade' => 'nullable|numeric|between:0,50',
            'final_exam' => 'nullable|numeric|between:0,80',
            'coursework' => 'nullable|numeric|between:0,20',
            'descriptive_grade' => 'nullable|string|max:100',
        ]);

        $student = Student::with('schoolClass')->findOrFail($request->student_id);
        $isMinisterial = self::isMinisterialGrade($student->schoolClass?->grade_ar ?? $student->schoolClass?->name ?? '');
        $finalMax = $isMinisterial ? 80 : 30;
        if ($request->filled('final_exam') && (float) $request->final_exam > $finalMax) {
            return response()->json([
                'success' => false,
                'message' => "درجة الاختبار النهائي لهذا الصف يجب أن لا تتجاوز {$finalMax}.",
            ], 422);
        }

        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($scopedClassIds !== null && !in_array($student->class_id, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك برصد درجات لطالب خارج فصولك المحددة.',
            ], 403);
        }

        $termVal = ($request->term === 'term2' || $request->term === '2') ? 2 : 1;
        $monthVal = $this->normalizeDetailedMonth($request->month);
        $yearId = AcademicYearService::resolveId($request);

        $subCfg = \App\Services\SubjectClassificationService::resolveClassAssignments((int) $student->class_id, $yearId)
            ->firstWhere('subject_id', (int) $request->subject_id);
        if (($subCfg['subject_type'] ?? 'basic') === 'descriptive' && !$request->exists('descriptive_grade')) {
            return response()->json([
                'success' => false,
                'message' => 'المادة تقديرية في هذا الفصل ولا تقبل رصد درجات رقمية.',
            ], 422);
        }

        $lockSvc = app(\App\Services\OperationLockService::class);
        $scopeType = $monthVal === 0 ? 'final' : 'month';
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $termVal, $scopeType, $monthVal, $student->class_id))) {
            return $lockResp;
        }

        $grade = $this->persistDetailedGrade($request->all(), $yearId, $termVal, $monthVal);

        if ($student->class_id) {
            $this->notifyIfClassGradesCompleted($yearId, (int)$student->class_id, $termVal, $monthVal, (string)$request->month);
        }

        return response()->json([
            'success' => true,
            'message' => 'تم رصد الدرجات التفصيلية بنجاح',
            'grade' => $grade
        ]);
    }

    /**
     * حفظ مجمع لدرجات تفصيلية لمجموعة طلاب في طلب واحد مع معالجة مستقلة لكل عنصر
     */
    public function saveDetailedBulk(Request $request)
    {
        $request->validate([
            'items' => 'required|array|min:1|max:500',
        ]);

        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        $yearId = AcademicYearService::resolveId($request);
        $lockSvc = app(\App\Services\OperationLockService::class);

        $items = $request->input('items', []);
        $studentIds = collect($items)->pluck('student_id')->filter()->unique()->values()->all();
        $studentsMap = Student::with('schoolClass')->whereIn('id', $studentIds)->get()->keyBy('id');

        $subjectIds = collect($items)->pluck('subject_id')->filter()->unique()->values()->all();
        $validSubjectIds = \App\Models\Subject::whereIn('id', $subjectIds)->pluck('id')->flip();

        $lockCache = [];
        $completionChecks = [];
        $results = [];
        $succeededCount = 0;
        $failedCount = 0;

        $rules = [
            'student_id' => 'required|integer',
            'subject_id' => 'required|integer',
            'term' => 'required|string|in:term1,term2,1,2',
            'month' => 'required|string|in:m1,m2,m3,final,1,2,3,0',
            'hw_grade' => 'nullable|numeric|between:0,15',
            'att_grade' => 'nullable|numeric|between:0,15',
            'beh_grade' => 'nullable|numeric|between:0,10',
            'oral_grade' => 'nullable|numeric|between:0,10',
            'wrt_grade' => 'nullable|numeric|between:0,50',
            'final_exam' => 'nullable|numeric|between:0,80',
            'coursework' => 'nullable|numeric|between:0,20',
            'descriptive_grade' => 'nullable|string|max:100',
        ];

        foreach ($items as $idx => $item) {
            if (!is_array($item)) {
                $failedCount++;
                $results[] = [
                    'index' => $idx,
                    'student_id' => null,
                    'term' => null,
                    'month' => null,
                    'success' => false,
                    'status' => 422,
                    'message' => 'صيغة عنصر الدرجة غير صالحة.',
                ];
                continue;
            }

            $validator = \Illuminate\Support\Facades\Validator::make($item, $rules);
            $sId = $item['student_id'] ?? null;
            $termRaw = $item['term'] ?? null;
            $monthRaw = $item['month'] ?? null;

            if ($validator->fails() || !isset($validSubjectIds[(int)($item['subject_id'] ?? 0)])) {
                $failedCount++;
                $results[] = [
                    'index' => $idx,
                    'student_id' => $sId,
                    'term' => $termRaw,
                    'month' => $monthRaw,
                    'success' => false,
                    'status' => 422,
                    'message' => $validator->errors()->first() ?: 'بيانات الدرجة أو المادة غير صالحة.',
                ];
                continue;
            }

            $student = $studentsMap->get((int)$sId);
            if (!$student) {
                $failedCount++;
                $results[] = [
                    'index' => $idx,
                    'student_id' => $sId,
                    'term' => $termRaw,
                    'month' => $monthRaw,
                    'success' => false,
                    'status' => 404,
                    'message' => 'الطالب غير موجود.',
                ];
                continue;
            }

            $isMinisterial = self::isMinisterialGrade($student->schoolClass?->grade_ar ?? $student->schoolClass?->name ?? '');
            $finalMax = $isMinisterial ? 80 : 30;
            if (isset($item['final_exam']) && $item['final_exam'] !== '' && $item['final_exam'] !== null && (float) $item['final_exam'] > $finalMax) {
                $failedCount++;
                $results[] = [
                    'index' => $idx,
                    'student_id' => $sId,
                    'term' => $termRaw,
                    'month' => $monthRaw,
                    'success' => false,
                    'status' => 422,
                    'message' => "درجة الاختبار النهائي لهذا الصف يجب أن لا تتجاوز {$finalMax}.",
                ];
                continue;
            }

            $classAssignments = \App\Services\SubjectClassificationService::resolveClassAssignments((int) $student->class_id, $yearId)
                ->keyBy('subject_id');
            $subCfg = $classAssignments->get((int) $item['subject_id']);
            if (($subCfg['subject_type'] ?? 'basic') === 'descriptive' && !array_key_exists('descriptive_grade', $item)) {
                $failedCount++;
                $results[] = [
                    'index' => $idx,
                    'student_id' => $sId,
                    'term' => $termRaw,
                    'month' => $monthRaw,
                    'success' => false,
                    'status' => 422,
                    'message' => 'المادة تقديرية في هذا الفصل ولا تقبل رصد درجات رقمية.',
                ];
                continue;
            }

            if ($scopedClassIds !== null && !in_array($student->class_id, $scopedClassIds)) {
                $failedCount++;
                $results[] = [
                    'index' => $idx,
                    'student_id' => $sId,
                    'term' => $termRaw,
                    'month' => $monthRaw,
                    'success' => false,
                    'status' => 403,
                    'message' => 'غير مصرح لك برصد درجات لطالب خارج فصولك المحددة.',
                ];
                continue;
            }

            $termVal = ($termRaw === 'term2' || $termRaw === '2') ? 2 : 1;
            $monthVal = $this->normalizeDetailedMonth((string)$monthRaw);
            $scopeType = $monthVal === 0 ? 'final' : 'month';
            $lockKey = "{$termVal}_{$scopeType}_{$monthVal}_{$student->class_id}";

            if (!array_key_exists($lockKey, $lockCache)) {
                $lockCache[$lockKey] = $lockSvc->findGradeLock($yearId, $termVal, $scopeType, $monthVal, $student->class_id);
            }
            $lock = $lockCache[$lockKey];
            if ($lock) {
                $failedCount++;
                $reasonSuffix = $lock->reason ? " (السبب: {$lock->reason})" : '';
                $results[] = [
                    'index' => $idx,
                    'student_id' => $sId,
                    'term' => $termRaw,
                    'month' => $monthRaw,
                    'success' => false,
                    'status' => 423,
                    'code' => 'GRADE_PERIOD_LOCKED',
                    'message' => "عمليات الدرجات مقفلة لهذه الفترة{$reasonSuffix}.",
                ];
                continue;
            }

            try {
                \Illuminate\Support\Facades\DB::transaction(function () use ($item, $yearId, $termVal, $monthVal) {
                    $this->persistDetailedGrade($item, $yearId, $termVal, $monthVal);
                });

                $succeededCount++;
                $results[] = [
                    'index' => $idx,
                    'student_id' => $sId,
                    'term' => $termRaw,
                    'month' => $monthRaw,
                    'success' => true,
                    'status' => 200,
                ];

                if ($student->class_id) {
                    $cKey = "{$student->class_id}_{$termVal}_{$monthVal}";
                    $completionChecks[$cKey] = [
                        'class_id' => (int)$student->class_id,
                        'term' => $termVal,
                        'month' => $monthVal,
                        'month_raw' => (string)$monthRaw,
                    ];
                }
            } catch (\Throwable $e) {
                $failedCount++;
                $results[] = [
                    'index' => $idx,
                    'student_id' => $sId,
                    'term' => $termRaw,
                    'month' => $monthRaw,
                    'success' => false,
                    'status' => 500,
                    'message' => 'تعذر حفظ الدرجة في قاعدة البيانات.',
                ];
            }
        }

        foreach ($completionChecks as $chk) {
            $this->notifyIfClassGradesCompleted(
                $yearId,
                $chk['class_id'],
                $chk['term'],
                $chk['month'],
                $chk['month_raw']
            );
        }

        return response()->json([
            'success' => $failedCount === 0,
            'message' => $failedCount === 0
                ? 'تم حفظ جميع الدرجات بنجاح'
                : "تم حفظ {$succeededCount} درجة، وفشل {$failedCount} درجة",
            'summary' => [
                'total' => count($items),
                'succeeded' => $succeededCount,
                'failed' => $failedCount,
            ],
            'results' => $results,
        ], $succeededCount === 0 && $failedCount > 0 ? 422 : 200);
    }

    private function normalizeDetailedMonth(string|int $month): int
    {
        return match ((string)$month) {
            'm1', '1' => 1,
            'm2', '2' => 2,
            'm3', '3' => 3,
            'final', '0' => 0,
            default => 1,
        };
    }

    private function persistDetailedGrade(array $data, ?int $yearId, int $termVal, int $monthVal): Grade
    {
        $student = Student::find($data['student_id']);
        $subCfg = $student
            ? \App\Services\SubjectClassificationService::resolveClassAssignments((int) $student->class_id, $yearId)
                ->firstWhere('subject_id', (int) $data['subject_id'])
            : null;
        $isDescriptive = ($subCfg['subject_type'] ?? 'basic') === 'descriptive';

        if ($isDescriptive) {
            return Grade::updateOrCreate(
                [
                    'academic_year_id' => $yearId,
                    'student_id' => $data['student_id'],
                    'subject_id' => $data['subject_id'],
                    'term' => $termVal,
                    'month' => 0,
                    'is_control' => false,
                ],
                [
                    'descriptive_grade' => $data['descriptive_grade'] ?? null,
                ]
            );
        }

        $updatePayload = [
            'homework' => $data['hw_grade'] ?? 0,
            'attendance' => $data['att_grade'] ?? 0,
            'behavior' => $data['beh_grade'] ?? 0,
            'oral' => $data['oral_grade'] ?? 0,
            'written' => $data['wrt_grade'] ?? 0,
        ];
        if (array_key_exists('final_exam', $data)) {
            $updatePayload['final_exam'] = $data['final_exam'];
        }
        if (array_key_exists('coursework', $data)) {
            $updatePayload['coursework'] = $data['coursework'];
        }
        if (array_key_exists('descriptive_grade', $data)) {
            $updatePayload['descriptive_grade'] = $data['descriptive_grade'];
        }

        return Grade::updateOrCreate(
            [
                'academic_year_id' => $yearId,
                'student_id' => $data['student_id'],
                'subject_id' => $data['subject_id'],
                'term' => $termVal,
                'month' => $monthVal,
                'is_control' => false,
            ],
            $updatePayload
        );
    }

    private function notifyIfClassGradesCompleted(?int $yearId, int $classId, int $termVal, int $monthVal, string $monthRaw): void
    {
        $studentIds = Student::where('class_id', $classId)->pluck('id')->all();
        $totalStudentsInClass = count($studentIds);
        if ($totalStudentsInClass === 0) {
            return;
        }

        $subjectIds = \App\Services\SubjectClassificationService::resolveBasicSubjectIds($classId, $yearId);
        if (empty($subjectIds)) {
            return;
        }
        $totalSubjectsInClass = count($subjectIds);

        $gradesCountQuery = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $studentIds)
            ->whereIn('subject_id', $subjectIds)
            ->where('term', $termVal)
            ->where('month', $monthVal)
            ->where('is_control', false);
        if ($monthVal === 0) {
            $gradesCountQuery->whereNotNull('final_exam');
        }
        $gradesCount = $gradesCountQuery->count();

        if ($gradesCount >= ($totalStudentsInClass * $totalSubjectsInClass)) {
            $schoolClass = \App\Models\SchoolClass::find($classId);
            $className = $schoolClass ? ($schoolClass->grade_ar . ' - ' . $schoolClass->section_ar) : 'غير معروف';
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
            $monthText = $monthNames[$monthRaw] ?? $monthRaw;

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

        $yearId = AcademicYearService::resolveId($request);
        $classIdFilter = $request->filled('class_id') && $request->input('class_id') !== 'all' ? (int) $request->input('class_id') : null;
        $basicSubjectIds = \App\Services\SubjectClassificationService::resolveBasicSubjectIds($classIdFilter, $yearId);
        $controlSubjects = \App\Models\Subject::whereIn('id', $basicSubjectIds)->orderBy('id')->get();

        $controlGrades = $students->map(function($student) use ($yearId, $controlSubjects) {
            $studentBasicIds = \App\Services\SubjectClassificationService::resolveBasicSubjectIds((int) $student->class_id, $yearId);
            $scores = [];
            $total = 0;

            foreach ($studentBasicIds as $subId) {
                $g = $student->grades->firstWhere('subject_id', $subId);
                $val = $g && $g->final_exam !== null ? (float) $g->final_exam : null;
                $scores[(string) $subId] = $val;
                $total += ($val ?? 0);
            }

            // التوافق الخلفي مع المفاتيح النصية القديمة مع الاعتماد على الأسماء الفعلية لا المعرفات الثابتة
            $nameMap = ['math' => 'الرياضيات', 'science' => 'العلوم', 'arabic' => 'اللغة العربية', 'english' => 'اللغة الإنجليزية'];
            $legacy = [];
            foreach ($nameMap as $key => $arName) {
                $sub = $controlSubjects->firstWhere('name_ar', $arName);
                $legacy[$key] = $sub ? ($scores[(string) $sub->id] ?? null) : null;
            }

            return array_merge([
                'id' => $student->id,
                'student_id' => $student->id,
                'student' => [
                    'id' => $student->id,
                    'name_ar' => $student->name_ar,
                    'name_en' => $student->name_en,
                ],
                'secret_code' => $student->secret_code,
                'class_id' => $student->class_id,
                'class_name_ar' => $student->schoolClass ? $student->schoolClass->grade_ar . ' - ' . $student->schoolClass->section_ar : '',
                'class_name_en' => $student->schoolClass ? $student->schoolClass->grade_en . ' - ' . $student->schoolClass->section_en : '',
                'scores' => $scores,
                'total' => $total,
            ], $legacy);
        });

        return response()->json([
            'success' => true,
            'control_subjects' => $controlSubjects->map(fn($s) => [
                'id' => $s->id,
                'name_ar' => $s->name_ar,
                'name_en' => $s->name_en,
            ])->values(),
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
            'scores' => 'sometimes|array',
            'scores.*' => 'nullable|numeric',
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

        $yearId = AcademicYearService::resolveId($request);

        $lockSvc = app(\App\Services\OperationLockService::class);
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, 1, 'control', 0, $student->class_id))) {
            return $lockResp;
        }

        $allowedBasicIds = \App\Services\SubjectClassificationService::resolveBasicSubjectIds((int) $student->class_id, $yearId);
        $incomingScores = [];

        if ($request->has('scores') && is_array($request->scores)) {
            foreach ($request->scores as $subId => $val) {
                $id = (int) $subId;
                if (in_array($id, $allowedBasicIds, true)) {
                    $incomingScores[$id] = $val;
                }
            }
        }

        // دعم الحقول النصية القديمة عبر الاسم الفعلي للمادة وليس رقمًا ثابتًا
        $legacyNameMap = [
            'math' => 'الرياضيات',
            'science' => 'العلوم',
            'arabic' => 'اللغة العربية',
            'english' => 'اللغة الإنجليزية',
        ];
        $subjectsByName = \App\Models\Subject::whereIn('id', $allowedBasicIds)->get()->keyBy('name_ar');
        foreach ($legacyNameMap as $inputName => $arName) {
            if ($request->has($inputName) && $subjectsByName->has($arName)) {
                $incomingScores[$subjectsByName->get($arName)->id] = $request->$inputName;
            }
        }

        foreach ($incomingScores as $subId => $val) {
            Grade::updateOrCreate(
                [
                    'academic_year_id' => $yearId,
                    'student_id' => $student->id,
                    'subject_id' => $subId,
                    'term' => 1, // Default to Term 1
                    'month' => 0, // Final Exam indication
                    'is_control' => true
                ],
                [
                    'homework' => 0,
                    'attendance' => 0,
                    'behavior' => 0,
                    'oral' => 0,
                    'written' => 0,
                    'final_exam' => $val
                ]
            );
        }

        $student->load('schoolClass');
        if ($student->class_id) {
            $classId = $student->class_id;

            // 1. Get all student IDs in this class
            $studentsInClass = Student::where('class_id', $classId)->get();
            $studentIds = $studentsInClass->pluck('id')->toArray();
            $totalStudentsInClass = count($studentIds);

            // 2. Dynamic basic control subjects for this class and academic year
            $subjectIds = $allowedBasicIds;
            $totalSubjectsInClass = count($subjectIds);

            // 3. Count existing control grade records (with non-null final_exam)
            $gradesCount = $totalSubjectsInClass > 0
                ? Grade::forAcademicYear($yearId)
                    ->whereIn('student_id', $studentIds)
                    ->whereIn('subject_id', $subjectIds)
                    ->where('term', 1)
                    ->where('month', 0)
                    ->where('is_control', true)
                    ->whereNotNull('final_exam')
                    ->count()
                : 0;

            // 4. Check if complete
            if ($totalStudentsInClass > 0 && $totalSubjectsInClass > 0 && $gradesCount >= ($totalStudentsInClass * $totalSubjectsInClass)) {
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
                        'finalExam' => null,
                        'coursework' => null,
                        'descriptiveGrade' => null,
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
                            // month === 0 means final exam & term coursework / descriptive grade
                            $gradesMap[$termKey][$subjectName]['finalExam'] = $g->final_exam !== null ? (float)$g->final_exam : null;
                            $gradesMap[$termKey][$subjectName]['coursework'] = $g->coursework !== null ? (float)$g->coursework : null;
                            $gradesMap[$termKey][$subjectName]['descriptiveGrade'] = $g->descriptive_grade;
                            $gradesMap[$termKey][$subjectName]['final_recorded'] = $g->final_exam !== null;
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

        $classAssignments = \App\Services\SubjectClassificationService::resolveClassAssignments((int) $classId, $yearId)
            ->keyBy('name_ar');
        $descriptivePolicy = \App\Models\SchoolSetting::current()->getDescriptivePolicy();

        return response()->json([
            'success'            => true,
            'classId'            => (string)$classId,
            'subjectConfigs'     => $classAssignments,
            'descriptivePolicy'  => $descriptivePolicy,
            'distribution'       => [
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

        $studentIds = $students->pluck('id')->all();
        $gradesByStudent = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $studentIds)
            ->where('subject_id', $subjectId)
            ->where('is_control', false)
            ->get()
            ->groupBy('student_id');

        $grades = $students->map(function($student) use ($subjectId, $gradesByStudent) {
            $dbGrades = $gradesByStudent->get($student->id, collect());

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
                    'finalExam' => ($finalGrade && $finalGrade->final_exam !== null) ? (float) $finalGrade->final_exam : null,
                    'descriptiveGrade' => $finalGrade ? $finalGrade->descriptive_grade : null,
                    'isFinalSaved' => $finalGrade !== null && ($finalGrade->final_exam !== null || $finalGrade->descriptive_grade !== null),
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

        $assign = \App\Services\SubjectClassificationService::resolveClassAssignments((int) $classId, $yearId)
            ->firstWhere('subject_id', (int) $subjectId);
        $subjObj = \App\Models\Subject::find($subjectId);
        $subjectType = $assign['subject_type']
            ?? \App\Services\SubjectClassificationService::normalizeType($subjObj?->default_type);
        $descriptivePolicy = \App\Models\SchoolSetting::current()->getDescriptivePolicy();

        return response()->json([
            'success' => true,
            'classId' => (string) $classId,
            'subjectId' => (string) $subjectId,
            'subjectType' => $subjectType,
            'showInGradeSheet' => $assign['show_in_grade_sheet'] ?? ($subjObj?->show_in_grade_sheet ?? true),
            'showInCertificate' => $assign['show_in_certificate'] ?? ($subjObj?->show_in_certificate ?? true),
            'descriptivePolicy' => $descriptivePolicy,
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
        $assignments = \App\Services\SubjectClassificationService::resolveClassAssignments($classId, $yearId);
        $basicIds = $assignments->isNotEmpty()
            ? $assignments->where('subject_type', 'basic')->pluck('subject_id')->map(fn($id) => (int) $id)->values()->all()
            : \App\Models\Subject::where('default_type', '!=', 'descriptive')->pluck('id')->map(fn($id) => (int) $id)->values()->all();

        if ($request->filled('subject_id')) {
            $reqSubId = (int) $request->subject_id;
            if (!in_array($reqSubId, $basicIds, true)) {
                return response()->json([
                    'success' => false,
                    'message' => 'لا يمكن ترحيل محصلة رقمية لمادة تقديرية.',
                ], 422);
            }
            $subjectIds = [$reqSubId];
        } else {
            $subjectIds = $basicIds;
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
                        'final_exam' => null,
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
            'student_ids' => 'nullable|array',
            'student_ids.*' => 'integer',
            'excluded_student_ids' => 'nullable|array',
            'excluded_student_ids.*' => 'integer',
            'suspend_incomplete' => 'nullable|boolean',
            'dry_run' => 'nullable|boolean',
            'allow_resend' => 'nullable|boolean',
            'report_format' => 'nullable|string|in:bilingual_2up,detailed,compact,all_three,term',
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
        $explicitStudentIds = $request->has('student_ids') && is_array($request->input('student_ids'))
            ? array_map('intval', $request->input('student_ids'))
            : null;
        $suspendIncomplete = $request->boolean('suspend_incomplete', true);
        $dryRun = $request->boolean('dry_run', false);
        $allowResend = $request->boolean('allow_resend', true);
        $reportFormat = (string) $request->input('report_format', $isMonthlyScope ? 'bilingual_2up' : 'term');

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

            $subjectIds = \App\Services\SubjectClassificationService::resolveBasicSubjectIds($classId, $yearId);
            if (empty($subjectIds)) {
                $subjectIds = \App\Models\Subject::where('default_type', '!=', 'descriptive')->pluck('id')->toArray();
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

            $baseScopeLabel = match ($scope) {
                'm1' => 'نتيجة المحصلة الأولى' . ($monthName !== '' ? " (شهر {$monthName})" : ''),
                'm2' => 'نتيجة المحصلة الثانية' . ($monthName !== '' ? " (شهر {$monthName})" : ''),
                'm3' => 'نتيجة المحصلة الثالثة' . ($monthName !== '' ? " (شهر {$monthName})" : ''),
                'term1' => 'إشعار نصف العام (الترم الأول)',
                'term2' => 'إشعار الترم الثاني',
                default => 'النتيجة النهائية للعام الدراسي',
            };

            $baseNotifType = match ($scope) {
                'm1', 'm2', 'm3' => "grade_published:term{$selectedTermVal}:{$scope}",
                'term1' => 'grade_published:term1:final',
                'term2' => 'grade_published:term2:final',
                default => 'grade_published:yearly',
            };

            $formatsToSend = ($isMonthlyScope && $reportFormat === 'all_three')
                ? ['bilingual_2up', 'detailed', 'compact']
                : [$isMonthlyScope ? $reportFormat : 'term'];

            $formatLabels = [
                'bilingual_2up' => 'الكشف الشهري المعتمد',
                'detailed' => 'الكشف المفصّل (9 أعمدة)',
                'compact' => 'الكشف المختصر (4 أعمدة)',
                'term' => '',
            ];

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

                // Specific student IDs targeted (if provided)
                if ($explicitStudentIds !== null && !in_array($sid, $explicitStudentIds, true)) {
                    continue;
                }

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

                $rank = $entry['rank'];
                $pct = $entry['percentage'];
                $pctText = fmod($pct, 1.0) === 0.0 ? (string) (int) $pct : number_format($pct, 1, '.', '');
                $estimate = self::getGradeEstimate($pct);
                $statusAr = $entry['passed'] ? 'ناجح' : 'راسب';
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

                $lastNotifId = null;
                $studentSavedAny = false;
                foreach ($formatsToSend as $fmt) {
                    $fmtLabel = $formatLabels[$fmt] ?? '';
                    $scopeLabel = ($isMonthlyScope && $fmtLabel !== '')
                        ? "{$baseScopeLabel} [{$fmtLabel}]"
                        : $baseScopeLabel;
                    $notifType = ($isMonthlyScope && count($formatsToSend) > 1)
                        ? "{$baseNotifType}:{$fmt}"
                        : ($isMonthlyScope ? "{$baseNotifType}:{$fmt}" : $baseNotifType);

                    $existingNotif = \App\Models\Notification::where('academic_year_id', $yearId)
                        ->where('student_id', $student->id)
                        ->whereIn('type', count($formatsToSend) > 1 ? [$notifType] : [$notifType, $baseNotifType])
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
                            'details' => 'تم إرسال هذا الإشعار مسبقاً وتخطي التكرار',
                        ];
                        continue;
                    }

                    $notifTitle = "{$scopeLabel} — {$student->name_ar}";
                    $notifContent = "السيد ولي أمر الطالب/ـة {$student->name_ar} ({$classLabel}):\n"
                                  . "المجموع: {$entry['total']} / {$maxTotal} | النسبة: {$pctText}% | التقدير: {$estimate} | الترتيب: {$rank} | الحالة: {$statusAr}.";

                    if ($existingNotif && $allowResend) {
                        $existingNotif->update([
                            'title' => $notifTitle,
                            'content' => $notifContent,
                            'type' => $notifType,
                            'is_read' => false,
                            'edited_at' => now(),
                        ]);
                        $existingNotif->reads()->delete();
                        $lastNotifId = $existingNotif->id;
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
                        $lastNotifId = $notif->id;
                    }
                    $studentSavedAny = true;
                }

                if (!$studentSavedAny) {
                    continue;
                }
                $notifId = $lastNotifId;
                $scopeLabel = $baseScopeLabel;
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

    /** يتحقق من نوع المادة داخل فصل معين (numeric أم descriptive) */
    private function resolveClassSubjectType(int $classId, int $subjectId): string
    {
        $pivot = \DB::table('teacher_subjects')
            ->where('class_id', $classId)
            ->where('subject_id', $subjectId)
            ->whereNotNull('subject_type')
            ->first();
        if ($pivot && !empty($pivot->subject_type)) {
            return \App\Services\SubjectClassificationService::normalizeType($pivot->subject_type);
        }
        $subject = \App\Models\Subject::find($subjectId);
        return \App\Services\SubjectClassificationService::normalizeType($subject->default_type ?? 'basic');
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
            'overwrite' => 'sometimes|boolean',
        ]);
        if ($deny = $this->denySheetActionIfUnauthorized($request, (int) $request->class_id)) {
            return $deny;
        }
        [$term, $month] = $this->sheetKeys($request);
        $yearId = AcademicYearService::resolveId($request);
        $classId = (int) $request->class_id;
        $fromSubjId = (int) $request->from_subject_id;
        $toSubjId = (int) $request->to_subject_id;

        $lockSvc = app(\App\Services\OperationLockService::class);
        if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $term, $month === 0 ? 'final' : 'month', $month, $classId))) {
            return $lockResp;
        }

        $fromType = $this->resolveClassSubjectType($classId, $fromSubjId);
        $toType = $this->resolveClassSubjectType($classId, $toSubjId);
        $fromIsDesc = ($fromType === 'descriptive');
        $toIsDesc = ($toType === 'descriptive');
        if ($fromIsDesc !== $toIsDesc) {
            return response()->json([
                'success' => false,
                'message' => 'لا يمكن نسخ الدرجات بين مادة رقمية ومادة تقديرية غير متوافقة.',
            ], 422);
        }

        $studentIds = $this->classStudentIdsForYear($classId, $yearId);
        $sources = Grade::forAcademicYear($yearId)
            ->whereIn('student_id', $studentIds)
            ->where('subject_id', $fromSubjId)
            ->where('term', $term)->where('month', $month)
            ->where('is_control', false)->get();

        if ($sources->isEmpty()) {
            return response()->json([
                'success' => false,
                'message' => 'لا توجد درجات في المادة المصدر لنسخها.',
            ], 404);
        }

        $overwrite = $request->boolean('overwrite', true);
        $move = $request->boolean('move', false);
        $count = 0;
        $skippedExisting = 0;

        \DB::transaction(function () use ($sources, $toSubjId, $term, $month, $yearId, $overwrite, $move, $fromIsDesc, &$count, &$skippedExisting) {
            foreach ($sources as $src) {
                $targetGrade = Grade::firstOrNew([
                    'academic_year_id' => $yearId,
                    'student_id' => $src->student_id,
                    'subject_id' => $toSubjId,
                    'term' => $term,
                    'month' => $month,
                    'is_control' => false,
                ]);

                if (!$overwrite && $targetGrade->exists) {
                    $skippedExisting++;
                    continue;
                }

                if ($fromIsDesc) {
                    $targetGrade->descriptive_grade = $src->descriptive_grade;
                } else {
                    $targetGrade->homework = $src->homework;
                    $targetGrade->attendance = $src->attendance;
                    $targetGrade->behavior = $src->behavior;
                    $targetGrade->oral = $src->oral;
                    $targetGrade->written = $src->written;
                }
                $targetGrade->save();
                $count++;
                if ($move) {
                    $src->delete();
                }
            }
        });

        $verb = $move ? 'نقل' : 'نسخ';
        return response()->json([
            'success' => true,
            'count' => $count,
            'skipped_existing' => $skippedExisting,
            'message' => "تم $verb درجات $count طالب إلى الكشف الجديد" . ($skippedExisting > 0 ? " (وتجاوز $skippedExisting سجل موجود)." : "."),
        ]);
    }

    /** POST /grades/copy-month — نسخ درجات شهر سابق إلى شهر لاحق (كشف واحد أو جميع المواد وجميع الشعب) */
    public function copyMonthGrades(Request $request)
    {
        $request->validate([
            'scope' => 'nullable|string|in:single_sheet,class_all_subjects,all_classes_subject,all_classes_all_subjects',
            'class_id' => 'nullable|integer|exists:classes,id',
            'term' => 'required|string|in:term1,term2,1,2',
            'from_month' => 'required|string|in:m1,m2,1,2',
            'to_month' => 'required|string|in:m2,m3,2,3',
            'subject_id' => 'nullable|integer|exists:subjects,id',
            'overwrite' => 'nullable|boolean',
            'dry_run' => 'nullable|boolean',
        ]);

        $scope = $request->input('scope');
        if (!$scope) {
            if ($request->filled('class_id') && $request->filled('subject_id')) {
                $scope = 'single_sheet';
            } elseif ($request->filled('class_id')) {
                $scope = 'class_all_subjects';
            } elseif ($request->filled('subject_id')) {
                $scope = 'all_classes_subject';
            } else {
                $scope = 'all_classes_all_subjects';
            }
        }

        $needsClassId = in_array($scope, ['single_sheet', 'class_all_subjects'], true);
        if ($needsClassId && !$request->filled('class_id')) {
            return response()->json(['success' => false, 'message' => 'يرجى تحديد الفصل الدراسي المطلوب.'], 422);
        }
        $needsSubjectId = in_array($scope, ['single_sheet', 'all_classes_subject'], true);
        if ($needsSubjectId && !$request->filled('subject_id')) {
            return response()->json(['success' => false, 'message' => 'يرجى تحديد المادة المطلوبة.'], 422);
        }

        $user = $request->user();
        if (!$user || $user->role === 'teacher') {
            return response()->json(['success' => false, 'message' => 'نسخ درجات الشهر السابق متاح للإدارة فقط.'], 403);
        }

        $term = in_array((string)$request->term, ['term1', '1'], true) ? 1 : 2;
        $fromMonth = in_array((string)$request->from_month, ['m1', '1'], true) ? 1 : 2;
        $toMonth = in_array((string)$request->to_month, ['m2', '2'], true) ? 2 : 3;

        if ($fromMonth >= $toMonth) {
            return response()->json(['success' => false, 'message' => 'يجب أن يكون الشهر المنسوخ منه سابقاً للشهر المنسوخ إليه.'], 422);
        }

        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        if ($needsClassId) {
            $reqClassId = (int) $request->class_id;
            if ($scopedClassIds !== null && !in_array($reqClassId, array_map('intval', $scopedClassIds), true)) {
                return response()->json(['success' => false, 'message' => 'غير مصرح لك بالتعديل على درجات هذا الصف.'], 403);
            }
            $targetClassIds = [$reqClassId];
        } else {
            $allClassIds = \App\Models\SchoolClass::pluck('id')->map(fn($id) => (int)$id)->toArray();
            $targetClassIds = $scopedClassIds !== null
                ? array_values(array_intersect($allClassIds, array_map('intval', $scopedClassIds)))
                : $allClassIds;
        }

        if (empty($targetClassIds)) {
            return response()->json(['success' => false, 'message' => 'لا توجد شعب متاحة ضمن صلاحياتك.'], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $lockSvc = app(\App\Services\OperationLockService::class);
        $overwrite = $request->boolean('overwrite', false);
        $dryRun = $request->boolean('dry_run', false);
        $filterSubjectId = $needsSubjectId ? (int) $request->subject_id : null;

        // If single class is explicitly requested and locked, return the lock response immediately
        if ($needsClassId && count($targetClassIds) === 1) {
            if ($lockResp = $lockSvc->gradeLockResponse($lockSvc->findGradeLock($yearId, $term, 'month', $toMonth, $targetClassIds[0]))) {
                return $lockResp;
            }
        }

        // Preload descriptive subject map per class & subject defaults
        $subjectDefaults = \App\Models\Subject::pluck('default_type', 'id')->toArray();
        $classPivotTypes = [];
        \DB::table('teacher_subjects')->whereIn('class_id', $targetClassIds)->whereNotNull('subject_type')->get()->each(function ($row) use (&$classPivotTypes) {
            if (!empty($row->subject_type)) {
                $classPivotTypes[(int)$row->class_id][(int)$row->subject_id] = \App\Services\SubjectClassificationService::normalizeType($row->subject_type);
            }
        });

        $copiedCount = 0;
        $overwrittenCount = 0;
        $skippedExisting = 0;
        $skippedLocked = 0;
        $skippedIncompatible = 0;
        $skippedReasons = [];
        $affectedClasses = [];
        $affectedSubjects = [];
        $sourceTotal = 0;

        $runCopy = function () use (
            $targetClassIds, $yearId, $term, $fromMonth, $toMonth, $filterSubjectId,
            $overwrite, $dryRun, $lockSvc, $subjectDefaults, $classPivotTypes,
            &$copiedCount, &$overwrittenCount, &$skippedExisting, &$skippedLocked,
            &$skippedIncompatible, &$skippedReasons, &$affectedClasses, &$affectedSubjects, &$sourceTotal
        ) {
            foreach ($targetClassIds as $cid) {
                if ($lockSvc->findGradeLock($yearId, $term, 'month', $toMonth, $cid)) {
                    $skippedLocked++;
                    $skippedReasons[] = "الشعبة #{$cid} مغلقة للتعديل في هذا الشهر";
                    continue;
                }

                $studentIds = $this->classStudentIdsForYear($cid, $yearId);
                if ($studentIds->isEmpty()) {
                    continue;
                }

                $query = Grade::forAcademicYear($yearId)
                    ->whereIn('student_id', $studentIds)
                    ->where('term', $term)
                    ->where('month', $fromMonth)
                    ->where('is_control', false);

                if ($filterSubjectId !== null) {
                    $query->where('subject_id', $filterSubjectId);
                }

                $sources = $query->get();
                if ($sources->isEmpty()) {
                    continue;
                }

                $existingTargets = Grade::forAcademicYear($yearId)
                    ->whereIn('student_id', $studentIds)
                    ->when($filterSubjectId !== null, fn($q) => $q->where('subject_id', $filterSubjectId))
                    ->where('term', $term)
                    ->where('month', $toMonth)
                    ->where('is_control', false)
                    ->get()
                    ->keyBy(fn($g) => "{$g->student_id}:{$g->subject_id}");

                foreach ($sources as $src) {
                    $sid = (int) $src->subject_id;
                    $type = $classPivotTypes[$cid][$sid] ?? ($subjectDefaults[$sid] ?? 'basic');
                    if ($type === 'descriptive') {
                        $skippedIncompatible++;
                        continue;
                    }

                    $sourceTotal++;
                    $key = "{$src->student_id}:{$sid}";
                    $targetGrade = $existingTargets->get($key);

                    if ($targetGrade) {
                        if (!$overwrite) {
                            $skippedExisting++;
                            continue;
                        }
                        $overwrittenCount++;
                    } else {
                        $targetGrade = new Grade([
                            'academic_year_id' => $yearId,
                            'student_id' => $src->student_id,
                            'subject_id' => $sid,
                            'term' => $term,
                            'month' => $toMonth,
                            'is_control' => false,
                        ]);
                    }

                    if (!$dryRun) {
                        $targetGrade->homework = $src->homework;
                        $targetGrade->attendance = $src->attendance;
                        $targetGrade->behavior = $src->behavior;
                        $targetGrade->oral = $src->oral;
                        $targetGrade->written = $src->written;
                        $targetGrade->save();
                    }

                    $copiedCount++;
                    $affectedClasses[$cid] = true;
                    $affectedSubjects[$sid] = true;
                }
            }
        };

        if ($dryRun) {
            $runCopy();
        } else {
            \DB::transaction($runCopy);
        }

        if (!$dryRun && $sourceTotal === 0 && $skippedLocked === 0) {
            return response()->json([
                'success' => false,
                'message' => 'لا توجد درجات مسجلة في الشهر السابق ضمن النطاق المحدد لنسخها.',
            ], 404);
        }

        $monthNames = [1 => 'الأول', 2 => 'الثاني', 3 => 'الثالث'];
        $msg = $dryRun
            ? "معاينة: سيتم نسخ {$copiedCount} سجل"
            : "تم نسخ درجات الشهر {$monthNames[$fromMonth]} إلى الشهر {$monthNames[$toMonth]} بنجاح ({$copiedCount} سجل).";

        return response()->json([
            'success' => true,
            'dry_run' => $dryRun,
            'scope' => $scope,
            'message' => $msg,
            'copied_count' => $copiedCount,
            'overwritten_count' => $overwrittenCount,
            'skipped_existing' => $skippedExisting,
            'skipped_locked' => $skippedLocked,
            'skipped_incompatible' => $skippedIncompatible,
            'classes_affected' => count($affectedClasses),
            'subjects_affected' => count($affectedSubjects),
            'skipped_reasons' => array_slice(array_values(array_unique($skippedReasons)), 0, 10),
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

    /**
     * GET /grades/top-students — استخراج الخمسة الأوائل حسب قواعد الفرع والصف والشعب (ملحق 3)
     */
    public function topStudents(Request $request)
    {
        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'detailedGrades');
        $yearId = AcademicYearService::resolveId($request);

        $scope = (string) $request->input('scope', 'term1');
        if (!in_array($scope, ['term1', 'term2', 'yearly'], true)) {
            $scope = 'term1';
        }
        $passingPct = (float) $request->input('passing_pct', 50);

        $query = \App\Models\SchoolClass::query()->orderBy('id');
        if ($scopedClassIds !== null) {
            $query->whereIn('id', $scopedClassIds);
        }
        if ($request->filled('branch') && in_array($request->input('branch'), ['boys', 'girls'], true)) {
            $query->where('branch', $request->input('branch'));
        }
        if ($request->filled('class_id')) {
            $cls = \App\Models\SchoolClass::find((int) $request->input('class_id'));
            if ($cls) {
                $mode = \App\Services\TopStudentsService::getSelectionMode($cls->branch, $cls->grade_ar);
                if ($mode === 'per_grade') {
                    $query->where('branch', $cls->branch)->where('grade_ar', $cls->grade_ar);
                } else {
                    $query->where('id', $cls->id);
                }
            }
        }

        $classes = $query->get();
        $groups = \App\Services\TopStudentsService::compute($classes, $scope, $yearId, $passingPct);

        return response()->json([
            'success' => true,
            'scope' => $scope,
            'academic_year_id' => $yearId,
            'groups' => $groups,
        ]);
    }
}

