<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicStage;
use App\Models\AcademicYearClass;
use App\Models\GradeLevel;
use App\Services\AcademicYearService;
use Illuminate\Http\Request;

class AcademicStructureController extends Controller
{
    public function structure(Request $request)
    {
        $yearId = AcademicYearService::resolveId($request);
        $stages = AcademicStage::with([
            'gradeLevels' => fn ($q) => $q->orderBy('order_no')->with(['nextGradeLevel:id,name_ar', 'classes:id,grade_level_id,grade_ar,section_ar,branch']),
        ])->orderBy('sort_order')->get();

        $activeClassIds = $yearId
            ? AcademicYearClass::where('academic_year_id', $yearId)->where('is_active', true)->pluck('class_id')->all()
            : [];

        return response()->json([
            'success' => true,
            'academic_year_id' => $yearId,
            'stages' => $stages,
            'active_class_ids' => $activeClassIds,
        ]);
    }

    public function listStages()
    {
        return response()->json([
            'success' => true,
            'stages' => AcademicStage::withCount('gradeLevels')->orderBy('sort_order')->get(),
        ]);
    }

    public function storeStage(Request $request)
    {
        if (!$this->isAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإدارة المراحل الدراسية.'], 403);
        }

        $validated = $request->validate([
            'code' => 'required|string|max:32|unique:academic_stages,code',
            'name_ar' => 'required|string|max:120',
            'name_en' => 'nullable|string|max:120',
            'sort_order' => 'nullable|integer|min:1',
            'is_active' => 'nullable|boolean',
        ]);

        $stage = AcademicStage::create([
            'code' => strtolower(trim($validated['code'])),
            'name_ar' => trim($validated['name_ar']),
            'name_en' => $validated['name_en'] ?? null,
            'sort_order' => $validated['sort_order'] ?? ((int) AcademicStage::max('sort_order') + 1),
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return response()->json(['success' => true, 'stage' => $stage], 201);
    }

    public function updateStage(Request $request, int $id)
    {
        if (!$this->isAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بتعديل المراحل الدراسية.'], 403);
        }

        $stage = AcademicStage::findOrFail($id);
        $validated = $request->validate([
            'name_ar' => 'sometimes|required|string|max:120',
            'name_en' => 'sometimes|nullable|string|max:120',
            'sort_order' => 'sometimes|integer|min:1',
            'is_active' => 'sometimes|boolean',
        ]);

        $stage->update($validated);

        return response()->json(['success' => true, 'stage' => $stage->fresh()]);
    }

    public function destroyStage(Request $request, int $id)
    {
        if (!$this->isAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بحذف المراحل الدراسية.'], 403);
        }

        $stage = AcademicStage::findOrFail($id);
        if ($stage->gradeLevels()->exists()) {
            return response()->json([
                'success' => false,
                'message' => 'لا يمكن حذف مرحلة مرتبطة بصفوف دراسية؛ قم بنقل الصفوف أو تعطيل المرحلة أولاً.',
            ], 422);
        }

        $stage->delete();

        return response()->json(['success' => true, 'message' => 'تم حذف المرحلة الدراسية.']);
    }

    public function listGradeLevels()
    {
        return response()->json([
            'success' => true,
            'grade_levels' => GradeLevel::with(['stage:id,code,name_ar', 'nextGradeLevel:id,name_ar'])
                ->withCount('classes')
                ->orderBy('order_no')
                ->get(),
        ]);
    }

    public function storeGradeLevel(Request $request)
    {
        if (!$this->isAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإدارة الصفوف الدراسية.'], 403);
        }

        $validated = $request->validate([
            'stage_id' => 'required|integer|exists:academic_stages,id',
            'name_ar' => 'required|string|max:120|unique:grade_levels,name_ar',
            'name_en' => 'nullable|string|max:120',
            'order_no' => 'nullable|integer|min:1',
            'next_grade_level_id' => 'nullable|integer|exists:grade_levels,id',
            'track_type' => 'nullable|in:general,scientific,literary',
            'is_terminal' => 'nullable|boolean',
            'is_active' => 'nullable|boolean',
        ]);

        $level = GradeLevel::create([
            'stage_id' => $validated['stage_id'],
            'name_ar' => trim($validated['name_ar']),
            'name_en' => !empty($validated['name_en']) ? trim($validated['name_en']) : trim($validated['name_ar']),
            'order_no' => $validated['order_no'] ?? ((int) GradeLevel::max('order_no') + 1),
            'next_grade_level_id' => $validated['next_grade_level_id'] ?? null,
            'track_type' => $validated['track_type'] ?? 'general',
            'is_terminal' => $validated['is_terminal'] ?? false,
            'is_active' => $validated['is_active'] ?? true,
        ]);

        return response()->json(['success' => true, 'grade_level' => $level->load('stage:id,code,name_ar')], 201);
    }

    public function updateGradeLevel(Request $request, int $id)
    {
        if (!$this->isAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بتعديل الصفوف الدراسية.'], 403);
        }

        $level = GradeLevel::findOrFail($id);
        $validated = $request->validate([
            'stage_id' => 'sometimes|integer|exists:academic_stages,id',
            'name_ar' => 'sometimes|required|string|max:120|unique:grade_levels,name_ar,' . $level->id,
            'name_en' => 'sometimes|nullable|string|max:120',
            'order_no' => 'sometimes|integer|min:1',
            'next_grade_level_id' => 'sometimes|nullable|integer|exists:grade_levels,id',
            'track_type' => 'sometimes|in:general,scientific,literary',
            'is_terminal' => 'sometimes|boolean',
            'is_active' => 'sometimes|boolean',
        ]);

        if (isset($validated['next_grade_level_id']) && (int) $validated['next_grade_level_id'] === $level->id) {
            return response()->json(['success' => false, 'message' => 'لا يمكن ربط الصف بنفسه كصف تالٍ.'], 422);
        }

        $level->update($validated);

        return response()->json(['success' => true, 'grade_level' => $level->fresh()->load(['stage:id,code,name_ar', 'nextGradeLevel:id,name_ar'])]);
    }

    public function syncYearClasses(Request $request, int $yearId)
    {
        if (!$this->isAdmin($request)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بتفعيل شعب العام الدراسي.'], 403);
        }

        $validated = $request->validate([
            'class_ids' => 'required|array',
            'class_ids.*' => 'integer|exists:classes,id',
        ]);

        $selectedIds = array_values(array_unique(array_map('intval', $validated['class_ids'])));

        AcademicYearClass::where('academic_year_id', $yearId)
            ->whereNotIn('class_id', $selectedIds)
            ->update(['is_active' => false]);

        foreach ($selectedIds as $cid) {
            AcademicYearClass::updateOrCreate(
                ['academic_year_id' => $yearId, 'class_id' => $cid],
                ['is_active' => true]
            );
        }

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث الشعب المفعّلة للعام الدراسي بنجاح.',
            'active_class_ids' => $selectedIds,
        ]);
    }

    private function isAdmin(Request $request): bool
    {
        return $request->user() && in_array($request->user()->role, ['admin', 'super_admin'], true);
    }
}
