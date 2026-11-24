<?php

namespace App\Http\Middleware;

use App\Services\AcademicYearService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\Response;

class PreventArchivedYearMutation
{
    /**
     * Block write operations (POST/PUT/PATCH/DELETE) when the active request targets an archived academic year.
     * NOTE (DEC-03): Silent `force_archived_edit` bypass has been permanently removed.
     * Modifying an archived year requires explicit `reopen` with special permission & audit reason.
     */
    public function handle(Request $request, Closure $next): Response
    {
        if (!in_array($request->method(), ['POST', 'PUT', 'PATCH', 'DELETE'], true)) {
            return $next($request);
        }

        if (!Schema::hasTable('academic_years')) {
            return $next($request);
        }

        $path = ltrim($request->path(), '/');
        if (AuthorizeAcademicYearAccess::isExemptPath($path)) {
            return $next($request);
        }

        $year = AcademicYearService::resolve($request);
        if (!$year) {
            return response()->json([
                'success' => false,
                'code' => 'NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED',
                'message' => 'لم يتم تهيئة عام دراسي حالي في النظام بعد؛ لا يمكن تنفيذ عمليات تشغيلية قبل إنشاء العام الأول.',
            ], 409);
        }

        if ($year->status === 'archived') {
            return response()->json([
                'success' => false,
                'code' => 'ARCHIVED_YEAR_READONLY',
                'message' => "العام الدراسي ({$year->name}) مؤرشف ومغلق للقراءة فقط؛ لا يمكن إضافة أو تعديل أو حذف بياناته.",
            ], 423);
        }

        return $next($request);
    }
}
