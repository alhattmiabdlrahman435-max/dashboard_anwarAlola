<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\GradeLock;
use App\Services\AcademicYearService;
use App\Services\PermissionService;
use Illuminate\Http\Request;

class GradeLockController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'gradeLocks', 'manage')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك باستعراض أقفال الدرجات.'], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $locks = GradeLock::with(['schoolClass:id,grade_ar,section_ar', 'locker:id,name,name_ar'])
            ->where('academic_year_id', $yearId)
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'success' => true,
            'grade_locks' => $locks,
        ]);
    }

    public function store(Request $request)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'gradeLocks', 'manage')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإدارة أقفال الدرجات.'], 403);
        }

        $validated = $request->validate([
            'term' => 'required|in:1,2,all',
            'scope_type' => 'required|in:month,term_exam,final,control,all',
            'month' => 'nullable|integer|in:0,1,2,3',
            'class_id' => 'nullable|integer|exists:classes,id',
            'reason' => 'nullable|string|max:500',
        ]);

        $yearId = AcademicYearService::resolveId($request);
        $lock = GradeLock::create([
            'academic_year_id' => $yearId,
            'term' => $validated['term'],
            'scope_type' => $validated['scope_type'],
            'month' => $validated['month'] ?? null,
            'class_id' => $validated['class_id'] ?? null,
            'is_locked' => true,
            'locked_by' => $user->id,
            'locked_at' => now(),
            'reason' => $validated['reason'] ?? null,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'تم تفعيل قفل عمليات الدرجات بنجاح.',
            'grade_lock' => $lock->fresh(),
        ], 201);
    }

    public function destroy(Request $request, int $id)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'gradeLocks', 'manage')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بفك قفل الدرجات.'], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $lock = GradeLock::where('academic_year_id', $yearId)->findOrFail($id);
        $lock->update(['is_locked' => false]);

        return response()->json([
            'success' => true,
            'message' => 'تم فك قفل عمليات الدرجات بنجاح.',
        ]);
    }
}
