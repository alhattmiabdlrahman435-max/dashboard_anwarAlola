<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AcademicYear;
use App\Models\AcademicYearAuditLog;
use App\Models\Attendance;
use App\Models\Payment;
use App\Models\StudentEnrollment;
use App\Services\AcademicYearLifecycleService;
use App\Services\AcademicYearService;
use App\Services\PermissionService;
use Illuminate\Http\Request;

class AcademicYearController extends Controller
{
    public function __construct(private readonly AcademicYearLifecycleService $lifecycle)
    {
    }

    public function index(Request $request)
    {
        $user = $request->user();
        $canViewArchived = $user && PermissionService::can($user, 'academicYears', 'view_archived');

        $query = AcademicYear::withCount('enrollments')
            ->orderByDesc('is_current')
            ->orderByDesc('name');

        if (!$canViewArchived) {
            $query->where('status', '!=', 'archived');
        }

        $years = $query->get();
        $current = AcademicYearService::current();
        $resolved = AcademicYearService::resolve($request);
        if ($resolved && $resolved->status === 'archived' && !$canViewArchived) {
            $resolved = $current;
        }

        return response()->json([
            'success' => true,
            'academic_years' => $years,
            'current_year' => $current,
            'active_year' => $resolved,
        ]);
    }

    public function store(Request $request)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'create')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإنشاء عام دراسي'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:50|unique:academic_years,name',
            'hijri_year' => 'nullable|string|max:32',
            'start_date' => 'required|date',
            'end_date' => 'required|date|after:start_date',
            'status' => 'nullable|in:active,archived,upcoming',
            'is_current' => 'nullable|boolean',
        ]);

        if ($overlap = $this->findOverlappingYear($validated['start_date'], $validated['end_date'])) {
            return response()->json([
                'success' => false,
                'code' => 'ACADEMIC_YEAR_DATE_OVERLAP',
                'message' => "تواريخ العام الدراسي تتداخل مع العام ({$overlap->name}) ({$overlap->start_date?->format('Y-m-d')} إلى {$overlap->end_date?->format('Y-m-d')}).",
            ], 422);
        }

        $year = $this->lifecycle->create($validated, $user, $request->ip());

        return response()->json([
            'success' => true,
            'message' => 'تم إنشاء العام الدراسي بنجاح',
            'academic_year' => $year,
        ], 201);
    }

    public function update(Request $request, $id)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'update')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بتعديل العام الدراسي'], 403);
        }

        $year = AcademicYear::findOrFail($id);

        $validated = $request->validate([
            'name' => 'sometimes|string|max:50|unique:academic_years,name,' . $year->id,
            'hijri_year' => 'sometimes|nullable|string|max:32',
            'start_date' => 'sometimes|required|date',
            'end_date' => 'sometimes|required|date',
            'status' => 'nullable|in:active,archived,upcoming',
        ]);

        // Prevent bypassing dedicated close/reopen permissions & audit logging via generic update()
        if (isset($validated['status'])) {
            if ($validated['status'] === 'archived' && $year->status !== 'archived') {
                return response()->json([
                    'success' => false,
                    'code' => 'USE_CLOSE_ENDPOINT',
                    'message' => 'يرجى استخدام إجراء إقفال العام الدراسي المخصص لضمان الانتقال الذري والتوثيق في سجل التدقيق.',
                ], 422);
            }
            if ($year->status === 'archived' && $validated['status'] !== 'archived') {
                return response()->json([
                    'success' => false,
                    'code' => 'USE_REOPEN_ENDPOINT',
                    'message' => 'لا يمكن إعادة فتح عام مؤرشف عبر التعديل العادي؛ يرجى استخدام إجراء إعادة الفتح بصلاحية خاصة وسبب موثّق.',
                ], 422);
            }
        }

        if ($year->status === 'archived') {
            return response()->json([
                'success' => false,
                'code' => 'ARCHIVED_YEAR_READONLY',
                'message' => "العام الدراسي ({$year->name}) مؤرشف ومغلق للقراءة فقط؛ يجب إعادة فتحه أولاً عبر إجراء إعادة الفتح لتعديل بياناته.",
            ], 423);
        }

        if (isset($validated['start_date'])) {
            $validated['start_date'] = \Carbon\Carbon::parse($validated['start_date'])->format('Y-m-d');
        }
        if (isset($validated['end_date'])) {
            $validated['end_date'] = \Carbon\Carbon::parse($validated['end_date'])->format('Y-m-d');
        }
        if (array_key_exists('hijri_year', $validated)) {
            $validated['hijri_year'] = $validated['hijri_year'] !== null && trim((string) $validated['hijri_year']) !== ''
                ? trim((string) $validated['hijri_year'])
                : null;
        }

        $rawStart = $validated['start_date'] ?? $year->start_date?->format('Y-m-d');
        $rawEnd = $validated['end_date'] ?? $year->end_date?->format('Y-m-d');
        if ($rawStart && $rawEnd) {
            $checkStart = \Carbon\Carbon::parse($rawStart)->format('Y-m-d');
            $checkEnd = \Carbon\Carbon::parse($rawEnd)->format('Y-m-d');
            if ($checkEnd <= $checkStart) {
                return response()->json([
                    'success' => false,
                    'message' => 'يجب أن يكون تاريخ نهاية العام الدراسي بعد تاريخ البداية.',
                ], 422);
            }
            if ($overlap = $this->findOverlappingYear($checkStart, $checkEnd, $year->id)) {
                return response()->json([
                    'success' => false,
                    'code' => 'ACADEMIC_YEAR_DATE_OVERLAP',
                    'message' => "تواريخ العام الدراسي تتداخل مع العام ({$overlap->name}).",
                ], 422);
            }
        }

        $before = $year->only(['name', 'hijri_year', 'start_date', 'end_date', 'status']);
        $year->update($validated);
        $this->lifecycle->log($year->id, 'updated', $user, null, [
            'before' => $before,
            'after' => $year->fresh()->only(['name', 'hijri_year', 'start_date', 'end_date', 'status']),
        ], $request->ip());

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث بيانات العام الدراسي',
            'academic_year' => $year->fresh(),
        ]);
    }

    public function setCurrent(Request $request, $id)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'set_current')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بتغيير العام الدراسي الحالي'], 403);
        }

        $year = AcademicYear::findOrFail($id);
        $updated = $this->lifecycle->setCurrent($year, $user, $request->ip(), $request->input('reason'));

        return response()->json([
            'success' => true,
            'message' => "تم تعيين العام الدراسي ({$updated->name}) كعام حالي للنظام",
            'academic_year' => $updated,
        ]);
    }

    /**
     * إقفال / أرشفة العام الدراسي (مع دعم الانتقال الذري عبر replacement_year_id عند إقفال العام الحالي)
     */
    public function close(Request $request, $id)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'close')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإقفال العام الدراسي.'], 403);
        }

        $validated = $request->validate([
            'replacement_year_id' => 'nullable|integer|exists:academic_years,id',
            'reason' => 'nullable|string|max:1000',
        ]);

        $year = AcademicYear::findOrFail($id);
        $closed = $this->lifecycle->close(
            $year,
            $user,
            isset($validated['replacement_year_id']) ? (int) $validated['replacement_year_id'] : null,
            $validated['reason'] ?? null,
            $request->ip()
        );

        return response()->json([
            'success' => true,
            'message' => "تم قفل وأرشفة العام الدراسي ({$closed->name}) للقراءة فقط.",
            'academic_year' => $closed,
        ]);
    }

    /**
     * إعادة فتح عام دراسي مؤرشف بصلاحية خاصة وسبب إلزامي موثّق في سجل التدقيق
     */
    public function reopen(Request $request, $id)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'reopen')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإعادة فتح عام دراسي مؤرشف.'], 403);
        }

        $validated = $request->validate([
            'reason' => 'required|string|min:10|max:1000',
        ]);

        $year = AcademicYear::findOrFail($id);
        $reopened = $this->lifecycle->reopen($year, $user, $validated['reason'], $request->ip());

        return response()->json([
            'success' => true,
            'message' => "تمت إعادة فتح العام الدراسي ({$reopened->name}) وتوثيق السبب في سجل التدقيق.",
            'academic_year' => $reopened,
        ]);
    }

    /**
     * مسار توافق خلفي يُفوّض بصرامة إلى close() أو reopen() دون تجاوز أي صلاحية أو سبب
     */
    public function toggleArchive(Request $request, $id)
    {
        $year = AcademicYear::findOrFail($id);

        return $year->status === 'archived'
            ? $this->reopen($request, $id)
            : $this->close($request, $id);
    }

    /**
     * تحديث السياسات التشغيلية للعام الدراسي (خاصة العام القادم upcoming — DEC-02)
     */
    public function updatePolicies(Request $request, $id)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'update')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بتعديل سياسات العام الدراسي.'], 403);
        }

        $year = AcademicYear::findOrFail($id);
        $validated = $request->validate([
            'allow_enrollment' => 'sometimes|boolean',
            'allow_schedules' => 'sometimes|boolean',
            'allow_assignments' => 'sometimes|boolean',
            'allow_grades' => 'sometimes|boolean',
            'allow_attendance' => 'sometimes|boolean',
            'allow_payments' => 'sometimes|boolean',
            'block_global_student_mutation' => 'sometimes|boolean',
        ]);

        $before = $year->policies_json ?? [];
        $merged = array_merge(
            \App\Http\Middleware\EnforceAcademicYearPolicy::DEFAULT_UPCOMING_POLICIES,
            is_array($before) ? $before : [],
            $validated
        );

        $year->update(['policies_json' => $merged]);
        $this->lifecycle->log($year->id, 'updated', $user, 'تحديث السياسات التشغيلية للعام الدراسي', [
            'policies_before' => $before,
            'policies_after' => $merged,
        ], $request->ip());

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث السياسات التشغيلية للعام الدراسي بنجاح.',
            'academic_year' => $year->fresh(),
        ]);
    }

    public function copySetupPreview(Request $request, int $targetId)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'copy_setup')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بنسخ تجهيزات العام الدراسي.'], 403);
        }

        $validated = $request->validate([
            'source_year_id' => 'required|integer|exists:academic_years,id',
            'modules' => 'required|array|min:1',
            'modules.*' => 'string',
        ]);

        $preview = app(\App\Services\AcademicYearSetupCopyService::class)
            ->preview((int) $validated['source_year_id'], $targetId, $validated['modules']);

        return response()->json(['success' => true, 'preview' => $preview]);
    }

    public function copySetupExecute(Request $request, int $targetId)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'copy_setup')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بنسخ تجهيزات العام الدراسي.'], 403);
        }

        $validated = $request->validate([
            'source_year_id' => 'required|integer|exists:academic_years,id',
            'modules' => 'required|array|min:1',
            'modules.*' => 'string',
        ]);

        $result = app(\App\Services\AcademicYearSetupCopyService::class)
            ->copy((int) $validated['source_year_id'], $targetId, $validated['modules'], $user, $request->ip());

        return response()->json([
            'success' => true,
            'message' => 'تم تنفيذ النسخ الانتقائي لتجهيزات العام الدراسي بنجاح.',
            'result' => $result,
        ]);
    }

    private function findOverlappingYear(string $startDate, string $endDate, ?int $ignoreId = null): ?AcademicYear
    {
        return AcademicYear::query()
            ->when($ignoreId, fn ($q) => $q->where('id', '!=', $ignoreId))
            ->whereNotNull('start_date')
            ->whereNotNull('end_date')
            ->whereDate('start_date', '<=', $endDate)
            ->whereDate('end_date', '>=', $startDate)
            ->first();
    }

    public function auditLogs(Request $request, $id)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'audit')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك باستعراض سجل تدقيق العام الدراسي.'], 403);
        }

        AcademicYear::findOrFail($id);

        $logs = AcademicYearAuditLog::with('actor:id,name,name_ar,role')
            ->where('academic_year_id', $id)
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'success' => true,
            'audit_logs' => $logs,
        ]);
    }

    /**
     * مقارنة الإحصائيات الأكاديمية والمالية والحضور عبر الأعوام الدراسية (مع تطبيق الصلاحية ونطاق الفصول)
     */
    public function compare(Request $request)
    {
        $user = $request->user();
        if (!$user || !PermissionService::can($user, 'academicYears', 'compare')) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بالوصول لتقرير مقارنة الأعوام الدراسية'], 403);
        }

        $canViewArchived = PermissionService::can($user, 'academicYears', 'view_archived');
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'students');

        $yearsQuery = AcademicYear::orderByDesc('name');
        if (!$canViewArchived) {
            $yearsQuery->where('status', '!=', 'archived');
        }
        $years = $yearsQuery->get();

        $comparison = [];

        foreach ($years as $yr) {
            $enrollmentsQuery = StudentEnrollment::where('academic_year_id', $yr->id);
            if ($scopedClassIds !== null) {
                $enrollmentsQuery->whereIn('class_id', $scopedClassIds);
            }
            $enrollments = $enrollmentsQuery->get();
            $studentIds = $enrollments->pluck('student_id')->all();

            $totalStudents = $enrollments->count();
            $statusCounts = $enrollments->groupBy('status')->map->count();

            $totalRequired = (float) $enrollments->sum(fn ($e) => (float) $e->tuition_fee + (float) ($e->previous_balance ?? 0));
            $paymentQuery = Payment::forAcademicYear($yr->id);
            if ($scopedClassIds !== null) {
                $paymentQuery->whereIn('student_id', $studentIds ?: [-1]);
            }
            $totalPaid = (float) $paymentQuery->sum('amount');
            $collectionRate = $totalRequired > 0 ? round(($totalPaid / $totalRequired) * 100, 1) : 0.0;

            $attBase = Attendance::forAcademicYear($yr->id);
            if ($scopedClassIds !== null) {
                $attBase->whereIn('class_id', $scopedClassIds);
            }
            $attTotal = (clone $attBase)->count();
            $attPresent = (clone $attBase)->whereIn('status', ['present', 'late'])->count();
            $attendanceRate = $attTotal > 0 ? round(($attPresent / $attTotal) * 100, 1) : 0.0;

            $comparison[] = [
                'id' => $yr->id,
                'name' => $yr->name,
                'status' => $yr->status,
                'is_current' => (bool) $yr->is_current,
                'students_count' => $totalStudents,
                'active_count' => (int) ($statusCounts['active'] ?? 0),
                'promoted_count' => (int) ($statusCounts['promoted'] ?? 0),
                'retained_count' => (int) ($statusCounts['retained'] ?? 0),
                'supplementary_count' => (int) ($statusCounts['supplementary'] ?? 0),
                'graduated_count' => (int) ($statusCounts['graduated'] ?? 0),
                'withdrawn_count' => (int) ($statusCounts['withdrawn'] ?? 0),
                'total_required' => round($totalRequired, 2),
                'total_paid' => round($totalPaid, 2),
                'remaining' => round(max(0, $totalRequired - $totalPaid), 2),
                'collection_rate' => $collectionRate,
                'attendance_rate' => $attendanceRate,
            ];
        }

        return response()->json([
            'success' => true,
            'comparison' => $comparison,
        ]);
    }
}
