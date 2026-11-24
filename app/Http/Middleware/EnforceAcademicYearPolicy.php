<?php

namespace App\Http\Middleware;

use App\Services\AcademicYearService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Enforces configurable operational policies when mutating data in an `upcoming` academic year (DEC-02).
 */
class EnforceAcademicYearPolicy
{
    public const DEFAULT_UPCOMING_POLICIES = [
        'allow_enrollment' => true,
        'allow_schedules' => true,
        'allow_assignments' => false,
        'allow_grades' => false,
        'allow_attendance' => false,
        'allow_payments' => true,
        'block_global_student_mutation' => true,
    ];

    public function handle(Request $request, Closure $next): Response
    {
        if (in_array($request->method(), ['GET', 'HEAD', 'OPTIONS'], true)) {
            return $next($request);
        }

        if (AuthorizeAcademicYearAccess::isExemptPath($request->path())) {
            return $next($request);
        }

        $year = AcademicYearService::resolve($request);
        if (!$year || $year->status !== 'upcoming') {
            return $next($request);
        }

        $policies = array_merge(
            self::DEFAULT_UPCOMING_POLICIES,
            is_array($year->policies_json) ? $year->policies_json : []
        );

        $path = ltrim($request->path(), '/');

        // Grades & Control Board
        if (
            (str_starts_with($path, 'api/grades') || str_starts_with($path, 'api/control/') || $path === 'api/academic-years/promotion/second-round')
            && !$policies['allow_grades']
        ) {
            return $this->blocked($year->name, 'allow_grades', 'رصد أو تعديل الدرجات');
        }

        // Attendance & Absence Requests
        if (
            (str_starts_with($path, 'api/attendance') || str_starts_with($path, 'api/absence-requests') || str_contains($path, 'submit-attendance'))
            && !$policies['allow_attendance']
        ) {
            return $this->blocked($year->name, 'allow_attendance', 'تسجيل الحضور والغياب');
        }

        // Assignments
        if (
            (str_starts_with($path, 'api/assignments') || $path === 'api/assignments-delete-all')
            && !$policies['allow_assignments']
        ) {
            return $this->blocked($year->name, 'allow_assignments', 'إدارة الواجبات');
        }

        // Schedules & Exam Schedules
        if (
            (str_starts_with($path, 'api/schedules') || str_starts_with($path, 'api/exam-schedules'))
            && !$policies['allow_schedules']
        ) {
            return $this->blocked($year->name, 'allow_schedules', 'إدارة الجداول الدراسية');
        }

        // Finance / Payments
        if (str_starts_with($path, 'api/finance') && !$policies['allow_payments']) {
            return $this->blocked($year->name, 'allow_payments', 'العمليات المالية');
        }

        // Global Student profile mutation/deletion protection while working in an upcoming year
        if (
            $policies['block_global_student_mutation']
            && preg_match('#^api/students/\d+$#', $path) === 1
            && in_array($request->method(), ['PUT', 'PATCH', 'DELETE'], true)
        ) {
            return response()->json([
                'success' => false,
                'code' => 'UPCOMING_YEAR_GLOBAL_STUDENT_PROTECTED',
                'message' => "لا يمكن تعديل أو حذف البيانات العامة للطالب أثناء العمل على العام القادم ({$year->name}) حمايةً لبيانات العام الحالي.",
                'academic_year_id' => $year->id,
            ], 423);
        }

        // Student creation / enrollment
        if (
            ($path === 'api/students' || str_starts_with($path, 'api/students/import'))
            && !$policies['allow_enrollment']
        ) {
            return $this->blocked($year->name, 'allow_enrollment', 'تسجيل الطلاب في العام القادم');
        }

        return $next($request);
    }

    private function blocked(string $yearName, string $policyKey, string $labelAr): Response
    {
        return response()->json([
            'success' => false,
            'code' => 'UPCOMING_YEAR_POLICY_BLOCKED',
            'policy_key' => $policyKey,
            'message' => "سياسة العام القادم ({$yearName}) تمنع عملية ({$labelAr}) قبل تفعيل العام أو تعديل سياساته التشغيلية من الإدارة.",
        ], 423);
    }
}
