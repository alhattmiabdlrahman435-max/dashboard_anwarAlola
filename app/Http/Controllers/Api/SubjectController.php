<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Subject;
use Illuminate\Http\Request;

use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Routing\Controllers\Middleware;

class SubjectController extends Controller implements HasMiddleware
{
    public static function middleware(): array
    {
        return [
            new Middleware('check.permission:subjects,view', only: ['index', 'show']),
            new Middleware('check.permission:subjects,create', only: ['store']),
            new Middleware('check.permission:subjects,update', only: ['update']),
            new Middleware('check.permission:subjects,delete', only: ['destroy']),
        ];
    }

    public function index()
    {
        $subjects = Subject::all();
        return response()->json([
            'success' => true,
            'subjects' => $subjects
        ]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'name_ar' => 'required|string',
            'name_en' => 'required|string',
            'default_type' => 'nullable|in:basic,descriptive,internal',
            'show_in_grade_sheet' => 'nullable|boolean',
            'show_in_certificate' => 'nullable|boolean',
            'show_in_control' => 'nullable|boolean',
            'show_in_parent' => 'nullable|boolean',
        ]);

        $type = $validated['default_type'] ?? Subject::TYPE_BASIC;
        $defaultVisible = $type !== Subject::TYPE_INTERNAL;

        $subject = Subject::create([
            'name_ar' => $validated['name_ar'],
            'name_en' => $validated['name_en'],
            'default_type' => $type,
            'show_in_grade_sheet' => $validated['show_in_grade_sheet'] ?? $defaultVisible,
            'show_in_certificate' => $validated['show_in_certificate'] ?? $defaultVisible,
            'show_in_control' => $validated['show_in_control'] ?? ($type === Subject::TYPE_BASIC),
            'show_in_parent' => $validated['show_in_parent'] ?? $defaultVisible,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'تم إضافة المادة الدراسية بنجاح',
            'subject' => $subject
        ], 201);
    }

    public function show(string $id)
    {
        $subject = Subject::find($id);
        if (!$subject) {
            return response()->json(['success' => false, 'message' => 'المادة الدراسية غير موجودة'], 404);
        }
        return response()->json(['success' => true, 'subject' => $subject]);
    }

    public function update(Request $request, string $id)
    {
        $subject = Subject::find($id);
        if (!$subject) {
            return response()->json(['success' => false, 'message' => 'المادة الدراسية غير موجودة'], 404);
        }

        $validated = $request->validate([
            'name_ar' => 'sometimes|required|string',
            'name_en' => 'sometimes|required|string',
            'default_type' => 'sometimes|in:basic,descriptive,internal',
            'show_in_grade_sheet' => 'sometimes|boolean',
            'show_in_certificate' => 'sometimes|boolean',
            'show_in_control' => 'sometimes|boolean',
            'show_in_parent' => 'sometimes|boolean',
            'apply_scope' => 'sometimes|in:new_only,current_year',
            'force_override_custom' => 'sometimes|boolean',
            'confirm_with_existing_grades' => 'sometimes|boolean',
        ]);

        $yearId = \App\Services\AcademicYearService::resolveId($request);
        $meta = ['updated_assignments' => 0, 'preserved_custom_count' => 0];

        if (isset($validated['default_type'])) {
            $scope = $validated['apply_scope'] ?? 'new_only';
            $result = \App\Services\SubjectClassificationService::applyDefaultTypeChange(
                $subject,
                $validated['default_type'],
                $scope,
                $yearId,
                (bool) ($validated['force_override_custom'] ?? false),
                (bool) ($validated['confirm_with_existing_grades'] ?? false)
            );
            if (!$result['success']) {
                return response()->json([
                    'success' => false,
                    'message' => $result['message'],
                    'requires_grade_confirmation' => $result['requires_grade_confirmation'] ?? false,
                ], $result['status'] ?? 422);
            }
            $meta = [
                'updated_assignments' => $result['updated_assignments'] ?? 0,
                'preserved_custom_count' => $result['preserved_custom_count'] ?? 0,
            ];
        }

        $subject->fill(collect($validated)->only(['name_ar', 'name_en', 'show_in_grade_sheet', 'show_in_certificate', 'show_in_control', 'show_in_parent'])->all());
        $subject->save();

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث المادة الدراسية بنجاح',
            'subject' => $subject->fresh(),
            'classification_sync' => $meta,
        ]);
    }

    public function destroy(string $id)
    {
        $subject = Subject::find($id);
        if (!$subject) {
            return response()->json(['success' => false, 'message' => 'المادة الدراسية غير موجودة'], 404);
        }
        $subject->delete();
        return response()->json(['success' => true, 'message' => 'تم حذف المادة الدراسية بنجاح']);
    }

    public function syncClasses(Request $request, $id)
    {
        $subject = Subject::find($id);
        if (!$subject) {
            return response()->json(['success' => false, 'message' => 'المادة الدراسية غير موجودة'], 404);
        }

        $request->validate([
            'classes' => 'present|array',
        ]);

        // Look up class IDs by their grade_ar - section_ar (name_ar)
        $classNames = $request->classes;
        $classIds = [];
        foreach ($classNames as $name) {
            $parts = explode(' - ', $name);
            if (count($parts) === 2) {
                $cls = \App\Models\SchoolClass::where('grade_ar', $parts[0])
                    ->where('section_ar', $parts[1])
                    ->first();
                if ($cls) {
                    $classIds[] = $cls->id;
                }
            }
        }

        $yearId = \App\Services\AcademicYearService::resolveId($request);

        // Delete relations for classes not in the list (active academic year ONLY)
        \App\Models\TeacherSubject::forAcademicYear($yearId)
            ->where('subject_id', $subject->id)
            ->whereNotIn('class_id', $classIds)
            ->delete();

        // Assign to new classes
        $defaultTeacher = \App\Models\User::where('role', 'teacher')->first() ?? \App\Models\User::where('role', 'admin')->first();
        $defaultTeacherId = $defaultTeacher ? $defaultTeacher->id : null;

        foreach ($classIds as $clsId) {
            $exists = \App\Models\TeacherSubject::forAcademicYear($yearId)
                ->where('class_id', $clsId)
                ->where('subject_id', $subject->id)
                ->exists();
            if (!$exists) {
                $otherAssign = \App\Models\TeacherSubject::forAcademicYear($yearId)
                    ->where('subject_id', $subject->id)
                    ->whereNotNull('teacher_id')
                    ->first();
                $tId = $otherAssign ? $otherAssign->teacher_id : $defaultTeacherId;

                \App\Models\TeacherSubject::create([
                    'academic_year_id' => $yearId,
                    'class_id' => $clsId,
                    'subject_id' => $subject->id,
                    'teacher_id' => $tId,
                    'subject_type' => $subject->default_type ?: \App\Models\Subject::TYPE_BASIC,
                    'is_custom_type' => false,
                    'show_in_grade_sheet' => $subject->show_in_grade_sheet ?? true,
                    'show_in_certificate' => $subject->show_in_certificate ?? true,
                ]);
            }
        }

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث فصول المادة بنجاح'
        ]);
    }
}
