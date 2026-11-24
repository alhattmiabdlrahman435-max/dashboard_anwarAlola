<?php

namespace App\Http\Middleware;

use App\Models\AcademicYear;
use App\Services\AcademicYearService;
use App\Services\PermissionService;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;
use Symfony\Component\HttpFoundation\Response;

class AuthorizeAcademicYearAccess
{
    /**
     * Group A (Global/System) & Group B (Cross-Year) routes exempt from single-year archive access blocking.
     */
    public static function isExemptPath(string $path): bool
    {
        $path = ltrim($path, '/');

        // Second-round grading IS an annual Grade mutation (Group C) -> NOT exempt!
        if (str_starts_with($path, 'api/academic-years/promotion/second-round')) {
            return false;
        }

        // Group B: Cross-year routes governed by dedicated controller authorization
        if (preg_match('#^api/students/\d+/(transcript|prior-records)#', $path)) {
            return true;
        }
        if (str_starts_with($path, 'api/academic-years/compare')) {
            return true;
        }

        // Group A: Global / Auth / Settings / Reference / Academic Year Management / Backups
        $exemptPrefixes = [
            'api/login',
            'api/logout',
            'api/forgot-password-reset',
            'api/auth',
            'api/me',
            'api/user/update-photo',
            'api/user/update-password',
            'api/user/fcm-token',
            'api/school-settings',
            'api/academic-stages',
            'api/grade-levels',
            'api/academic-structure',
            'api/subjects',
            'api/vice-principals',
            'api/contact-messages',
            'api/academic-years',
            'api/backups',
        ];

        foreach ($exemptPrefixes as $prefix) {
            if ($path === $prefix || str_starts_with($path, $prefix . '/')) {
                return true;
            }
        }

        return false;
    }

    public function handle(Request $request, Closure $next): Response
    {
        if (!Schema::hasTable('academic_years')) {
            return $next($request);
        }

        $path = ltrim($request->path(), '/');
        if (self::isExemptPath($path)) {
            return $next($request);
        }

        // Bootstrap / unconfigured state: no current academic year exists at all
        $currentYear = AcademicYearService::current();
        $requestedId = AcademicYearService::requestedYearId($request);

        if (!$currentYear && $requestedId === null) {
            return response()->json([
                'success' => false,
                'code' => 'NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED',
                'message' => 'لم يتم تهيئة عام دراسي حالي في النظام بعد؛ يرجى إنشاء العام الدراسي الأول من إدارة الأعوام.',
            ], 409);
        }

        $targetYear = $requestedId !== null ? AcademicYear::find($requestedId) : $currentYear;
        if (!$targetYear) {
            return response()->json([
                'success' => false,
                'code' => 'NO_ACTIVE_ACADEMIC_YEAR_CONFIGURED',
                'message' => 'العام الدراسي المحدد غير موجود أو لم يتم تهيئة عام دراسي حالي.',
            ], 409);
        }

        $user = $request->user();

        // Enforce archive-view permission on archived years (and block non-current year spoofing by mobile/non-admin roles)
        $requiresArchivePermission = $targetYear->status === 'archived'
            || (!$targetYear->is_current && $user && in_array($user->role, ['teacher', 'parent', 'preparation_supervisor'], true));

        if ($requiresArchivePermission) {
            if (!$user || !PermissionService::can($user, 'academicYears', 'view_archived')) {
                return response()->json([
                    'success' => false,
                    'code' => 'ARCHIVED_YEAR_ACCESS_DENIED',
                    'message' => "غير مصرح لك باستعراض بيانات العام الدراسي ({$targetYear->name}).",
                ], 403);
            }
        }

        return $next($request);
    }
}
