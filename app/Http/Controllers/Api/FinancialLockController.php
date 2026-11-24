<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FinancialLock;
use App\Services\AcademicYearService;
use App\Services\PermissionService;
use Illuminate\Http\Request;

class FinancialLockController extends Controller
{
    public function index(Request $request)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'financialLocks', 'manage')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك باستعراض الأقفال المالية.'], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $locks = FinancialLock::with(['locker:id,name,name_ar'])
            ->where('academic_year_id', $yearId)
            ->orderByDesc('locked_until_date')
            ->get();

        return response()->json([
            'success' => true,
            'financial_locks' => $locks,
        ]);
    }

    public function store(Request $request)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'financialLocks', 'manage')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإنشاء قفل مالي بالتاريخ.'], 403);
        }

        $validated = $request->validate([
            'locked_until_date' => 'required|date',
            'reason' => 'nullable|string|max:500',
        ]);

        $yearId = AcademicYearService::resolveId($request);
        $lock = FinancialLock::create([
            'academic_year_id' => $yearId,
            'locked_until_date' => $validated['locked_until_date'],
            'is_active' => true,
            'locked_by' => $user->id,
            'locked_at' => now(),
            'reason' => $validated['reason'] ?? null,
        ]);

        return response()->json([
            'success' => true,
            'message' => "تم قفل العمليات المالية حتى تاريخ {$validated['locked_until_date']} بنجاح.",
            'financial_lock' => $lock->fresh(),
        ], 201);
    }

    public function destroy(Request $request, int $id)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'financialLocks', 'manage')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بفك القفل المالي.'], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $lock = FinancialLock::where('academic_year_id', $yearId)->findOrFail($id);
        $lock->update(['is_active' => false]);

        return response()->json([
            'success' => true,
            'message' => 'تم إلغاء تفعيل القفل المالي بنجاح.',
        ]);
    }
}
