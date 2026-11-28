<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SchoolClass;
use Illuminate\Http\Request;
use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Routing\Controllers\Middleware;
use App\Services\PermissionService;

class ClassController extends Controller implements HasMiddleware
{
    public static function middleware(): array
    {
        return [
            new Middleware('check.permission:classes,view', only: ['index', 'show']),
            new Middleware('check.permission:classes,create', only: ['store']),
            new Middleware('check.permission:classes,update', only: ['update', 'syncSubjects']),
            new Middleware('check.permission:classes,delete', only: ['destroy']),
        ];
    }

    public function index(Request $request)
    {
        $user = $request->user();
        
        // Scope classes automatically for non-admin scoped roles or when explicitly requested
        $scopedClassIds = null;
        if ($user && $user->role !== 'admin') {
            $scopedClassIds = PermissionService::getScopedClassIds($user, 'classes');
        } elseif ($request->boolean('scoped')) {
            $scopedClassIds = PermissionService::getScopedClassIds($user, 'classes');
        }

        $query = SchoolClass::query();
        if ($scopedClassIds !== null) {
            $query->whereIn('id', $scopedClassIds);
        }

        $orderedIds = ArchiveController::orderedClassIds();
        if (!empty($orderedIds)) {
            $cases = [];
            foreach (array_values($orderedIds) as $idx => $cid) {
                $cases[] = 'WHEN ' . (int) $cid . ' THEN ' . $idx;
            }
            $query->orderByRaw('CASE id ' . implode(' ', $cases) . ' ELSE ' . count($cases) . ' END');
        }

        $yearId = \App\Services\AcademicYearService::resolveId($request);
        $classes = $query->with([
            'gradeLevel',
            'subjects',
            'teacherSubjects' => fn($q) => $q->forAcademicYear($yearId)->with(['teacher', 'subject']),
        ])->withCount('students')->get();
        
        foreach ($classes as $class) {
            // الإسناد الرسمي للمادة في العام الدراسي هو المصدر الوحيد لتفعيلها للرصد والنتائج (لا تُفعّل من جدول الحصص وحده)
            $assignedSubjects = $class->teacherSubjects
                ->map(fn($ts) => $ts->subject)
                ->filter()
                ->unique('id')
                ->values();
            $class->setRelation('subjects', $assignedSubjects);

            // بناء خريطة المادة -> اسم المعلم وخريطة تصنيف كل مادة للفصل
            $subjectTeachers = [];
            $subjectConfigs = [];
            foreach ($class->teacherSubjects as $ts) {
                if ($ts->subject) {
                    $subName = $ts->subject->name_ar ?? $ts->subject->name;
                    if ($ts->teacher && $subName) {
                        $tName = $ts->teacher->name_ar ?? $ts->teacher->name;
                        if ($tName) {
                            $subjectTeachers[$subName] = $tName;
                        }
                    }
                    if ($subName && !isset($subjectConfigs[$subName])) {
                        $effectiveType = \App\Services\SubjectClassificationService::normalizeType($ts->subject_type ?: $ts->subject->default_type);
                        $isBasic = $effectiveType === 'basic';
                        $subjectConfigs[$subName] = [
                            'assignment_id' => $ts->id,
                            'subject_id' => $ts->subject->id,
                            'default_type' => \App\Services\SubjectClassificationService::normalizeType($ts->subject->default_type),
                            'subject_type' => $effectiveType,
                            'is_custom_type' => (bool) $ts->is_custom_type,
                            'show_in_grade_sheet' => $isBasic ? true : (bool) ($ts->show_in_grade_sheet ?? false),
                            'show_in_certificate' => $isBasic ? true : (bool) ($ts->show_in_certificate ?? false),
                            'show_in_control' => $isBasic ? true : (bool) ($ts->show_in_control ?? ($effectiveType === 'internal' ? false : true)),
                            'show_in_parent' => $isBasic ? true : (bool) ($ts->show_in_parent ?? ($effectiveType === 'internal' ? false : true)),
                        ];
                    }
                }
            }
            $class->setAttribute('subject_teachers', $subjectTeachers);
            $class->setAttribute('subject_configs', $subjectConfigs);
        }

        return response()->json([
            'success' => true,
            'classes' => $classes
        ]);
    }

    public function store(Request $request)
    {
        $request->validate([
            'grade_ar' => 'required|string',
            'grade_en' => 'required|string',
            'section_ar' => 'required|string',
            'section_en' => 'required|string',
            'grade_level_id' => 'nullable|integer',
            'branch' => 'nullable|in:boys,girls',
        ]);

        $class = SchoolClass::create($request->only([
            'grade_ar', 'grade_en',
            'section_ar', 'section_en',
            'grade_level_id', 'branch'
        ]));

        return response()->json([
            'success' => true,
            'message' => 'تم إنشاء الفصل بنجاح',
            'class' => $class
        ], 201);
    }

    public function show(Request $request, string $id)
    {
        $yearId = \App\Services\AcademicYearService::resolveId($request);
        $class = SchoolClass::with([
            'gradeLevel',
            'teacherSubjects' => fn($q) => $q->forAcademicYear($yearId)->with('subject'),
        ])->find($id);
        if (!$class) {
            return response()->json(['success' => false, 'message' => 'الفصل غير موجود'], 404);
        }

        $assignedSubjects = $class->teacherSubjects
            ->map(fn($ts) => $ts->subject)
            ->filter()
            ->unique('id')
            ->values();
        $class->setRelation('subjects', $assignedSubjects);

        $subjectConfigs = [];
        foreach ($class->teacherSubjects as $ts) {
            if ($ts->subject) {
                $subName = $ts->subject->name_ar ?? $ts->subject->name;
                $effectiveType = \App\Services\SubjectClassificationService::normalizeType($ts->subject_type ?: $ts->subject->default_type);
                $isBasic = $effectiveType === 'basic';
                $subjectConfigs[$subName] = [
                    'assignment_id' => $ts->id,
                    'subject_id' => $ts->subject->id,
                    'default_type' => \App\Services\SubjectClassificationService::normalizeType($ts->subject->default_type),
                    'subject_type' => $effectiveType,
                    'is_custom_type' => (bool) $ts->is_custom_type,
                    'show_in_grade_sheet' => $isBasic ? true : (bool) ($ts->show_in_grade_sheet ?? false),
                    'show_in_certificate' => $isBasic ? true : (bool) ($ts->show_in_certificate ?? false),
                    'show_in_control' => $isBasic ? true : (bool) ($ts->show_in_control ?? ($effectiveType === 'internal' ? false : true)),
                    'show_in_parent' => $isBasic ? true : (bool) ($ts->show_in_parent ?? ($effectiveType === 'internal' ? false : true)),
                ];
            }
        }
        $class->setAttribute('subject_configs', $subjectConfigs);

        return response()->json(['success' => true, 'class' => $class]);
    }

    public function update(Request $request, string $id)
    {
        $class = SchoolClass::find($id);
        if (!$class) {
            return response()->json(['success' => false, 'message' => 'الفصل غير موجود'], 404);
        }

        $user = $request->user();
        if ($user && !PermissionService::isClassAllowed($user, 'classes', (int)$id)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بتعديل فصل خارج نطاق إشرافك'], 403);
        }

        $request->validate([
            'grade_ar' => 'nullable|string',
            'grade_en' => 'nullable|string',
            'section_ar' => 'nullable|string',
            'section_en' => 'nullable|string',
            'grade_level_id' => 'nullable|integer',
            'branch' => 'nullable|in:boys,girls',
        ]);

        $class->update($request->only([
            'grade_ar', 'grade_en',
            'section_ar', 'section_en',
            'grade_level_id', 'branch'
        ]));

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث الفصل بنجاح',
            'class' => $class
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $class = SchoolClass::find($id);
        if (!$class) {
            return response()->json(['success' => false, 'message' => 'الفصل غير موجود'], 404);
        }

        $user = $request->user();
        if ($user && !PermissionService::isClassAllowed($user, 'classes', (int)$id)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بحذف فصل خارج نطاق إشرافك'], 403);
        }

        $class->delete();
        return response()->json(['success' => true, 'message' => 'تم حذف الفصل بنجاح']);
    }

    public function syncSubjects(Request $request, $id)
    {
        $class = SchoolClass::find($id);
        if (!$class) {
            return response()->json(['success' => false, 'message' => 'الفصل غير موجود'], 404);
        }

        $user = $request->user();
        if ($user && !PermissionService::isClassAllowed($user, 'classes', (int)$id)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإدارة مواد فصل خارج نطاق إشرافك'], 403);
        }

        $request->validate([
            'subjects' => 'required|array',
            'subject_configs' => 'sometimes|array',
            'confirm_with_existing_grades' => 'sometimes|boolean',
        ]);

        $yearId = \App\Services\AcademicYearService::resolveId($request);
        if (\App\Services\SubjectClassificationService::isYearProtected($yearId)) {
            return response()->json([
                'success' => false,
                'message' => 'لا يمكن تعديل إسناد المواد وتصنيفاتها في عام دراسي مؤرشف أو مغلق.',
            ], 422);
        }

        $subjectsByName = \App\Models\Subject::whereIn('name_ar', $request->subjects)->get()->keyBy('name_ar');
        $subjectIds = $subjectsByName->pluck('id')->toArray();
        $configsInput = is_array($request->input('subject_configs')) ? $request->input('subject_configs') : [];
        $confirmWithExistingGrades = (bool) $request->input('confirm_with_existing_grades', false);

        // التحقق المسبق من تغييرات النوع لإسنادات تحتوي على درجات
        foreach ($subjectsByName as $subName => $subObj) {
            $cfg = is_array($configsInput[$subName] ?? null) ? $configsInput[$subName] : [];
            $existingRows = \App\Models\TeacherSubject::forAcademicYear($yearId)
                ->where('class_id', $class->id)
                ->where('subject_id', $subObj->id)
                ->get();

            if ($existingRows->isNotEmpty() && isset($cfg['subject_type'])) {
                $newType = \App\Services\SubjectClassificationService::normalizeType($cfg['subject_type']);
                $currentType = \App\Services\SubjectClassificationService::normalizeType($existingRows->first()->subject_type ?: $subObj->default_type);
                if ($newType !== $currentType && !$confirmWithExistingGrades) {
                    if (\App\Services\SubjectClassificationService::assignmentHasGrades($class->id, $subObj->id, $yearId)) {
                        return response()->json([
                            'success' => false,
                            'requires_grade_confirmation' => true,
                            'subject_name' => $subName,
                            'message' => "تحتوي مادة ({$subName}) على درجات مسجلة في هذا الفصل والعام الدراسي، وتغيير نوعها قد يؤثر على النتائج.",
                        ], 422);
                    }
                }
            }
        }

        \App\Models\TeacherSubject::forAcademicYear($yearId)
            ->where('class_id', $class->id)
            ->whereNotIn('subject_id', $subjectIds)
            ->delete();

        $defaultTeacher = \App\Models\User::where('role', 'teacher')->first() ?? \App\Models\User::where('role', 'admin')->first();
        $defaultTeacherId = $defaultTeacher ? $defaultTeacher->id : 1;

        foreach ($subjectsByName as $subName => $subObj) {
            $subId = $subObj->id;
            $cfg = is_array($configsInput[$subName] ?? null) ? $configsInput[$subName] : [];
            $defaultType = \App\Services\SubjectClassificationService::normalizeType($subObj->default_type);
            $requestedType = isset($cfg['subject_type'])
                ? \App\Services\SubjectClassificationService::normalizeType($cfg['subject_type'])
                : $defaultType;
            $defaultFlag = $requestedType !== 'internal';
            $showInGradeSheet = array_key_exists('show_in_grade_sheet', $cfg)
                ? (bool) $cfg['show_in_grade_sheet']
                : ($subObj->show_in_grade_sheet ?? $defaultFlag);
            $showInCertificate = array_key_exists('show_in_certificate', $cfg)
                ? (bool) $cfg['show_in_certificate']
                : ($subObj->show_in_certificate ?? $defaultFlag);
            $showInControl = array_key_exists('show_in_control', $cfg)
                ? (bool) $cfg['show_in_control']
                : ($subObj->show_in_control ?? ($requestedType === 'basic'));
            $showInParent = array_key_exists('show_in_parent', $cfg)
                ? (bool) $cfg['show_in_parent']
                : ($subObj->show_in_parent ?? $defaultFlag);

            $existingRows = \App\Models\TeacherSubject::forAcademicYear($yearId)
                ->where('class_id', $class->id)
                ->where('subject_id', $subId)
                ->get();

            if ($existingRows->isEmpty()) {
                $otherAssign = \App\Models\TeacherSubject::forAcademicYear($yearId)
                    ->where('subject_id', $subId)
                    ->whereNotNull('teacher_id')
                    ->first();
                $tId = $otherAssign ? $otherAssign->teacher_id : $defaultTeacherId;

                \App\Models\TeacherSubject::create([
                    'academic_year_id' => $yearId,
                    'class_id' => $class->id,
                    'subject_id' => $subId,
                    'teacher_id' => $tId,
                    'subject_type' => $requestedType,
                    'is_custom_type' => $requestedType !== $defaultType,
                    'show_in_grade_sheet' => $showInGradeSheet,
                    'show_in_certificate' => $showInCertificate,
                    'show_in_control' => $showInControl,
                    'show_in_parent' => $showInParent,
                ]);
            } else {
                foreach ($existingRows as $ts) {
                    $updatedType = isset($cfg['subject_type']) ? $requestedType : \App\Services\SubjectClassificationService::normalizeType($ts->subject_type ?: $defaultType);
                    $ts->update([
                        'subject_type' => $updatedType,
                        'is_custom_type' => $updatedType !== $defaultType,
                        'show_in_grade_sheet' => array_key_exists('show_in_grade_sheet', $cfg) ? $showInGradeSheet : $ts->show_in_grade_sheet,
                        'show_in_certificate' => array_key_exists('show_in_certificate', $cfg) ? $showInCertificate : $ts->show_in_certificate,
                        'show_in_control' => array_key_exists('show_in_control', $cfg) ? $showInControl : $ts->show_in_control,
                        'show_in_parent' => array_key_exists('show_in_parent', $cfg) ? $showInParent : $ts->show_in_parent,
                    ]);
                }
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث مواد الفصل بنجاح'
        ]);
    }
}
