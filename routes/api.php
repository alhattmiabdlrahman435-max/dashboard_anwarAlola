<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\StudentController;
use App\Http\Controllers\Api\StudentTranscriptController;
use App\Http\Controllers\Api\TeacherController;
use App\Http\Controllers\Api\ParentController;
use App\Http\Controllers\Api\ClassController;
use App\Http\Controllers\Api\SubjectController;
use App\Http\Controllers\Api\AttendanceController;
use App\Http\Controllers\Api\AbsenceRequestController;
use App\Http\Controllers\Api\AssignmentController;
use App\Http\Controllers\Api\HomeworkReportController;
use App\Http\Controllers\Api\GradeController;
use App\Http\Controllers\Api\ExamScheduleController;
use App\Http\Controllers\Api\FinanceController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\InAppMessageController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\ContactMessageController;
use App\Http\Controllers\Api\ScheduleController;
use App\Http\Controllers\Api\PrepSupervisorController;
use App\Http\Controllers\Api\VicePrincipalController;
use App\Http\Controllers\Api\ExportImportController;
use App\Http\Controllers\Api\BackupController;
use App\Http\Controllers\Api\GradeExcelController;
use App\Http\Controllers\Api\GradeLockController;
use App\Http\Controllers\Api\FinancialLockController;


/*
|--------------------------------------------------------------------------
| API Routes - مدارس انوار العلى
|--------------------------------------------------------------------------
*/

// ===== Public Routes - مسارات عامة (بدون مصادقة) =====
Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
Route::post('/forgot-password-reset', [AuthController::class, 'forgotPasswordReset'])->middleware('throttle:10,1');
Route::get('/school-settings/public', [\App\Http\Controllers\Api\SchoolSettingController::class, 'publicShow']);

// ===== Protected Routes - مسارات محمية (تحتاج Token) =====
Route::middleware(['auth:sanctum', 'year.access', 'year.writable', 'year.policy'])->group(function () {

    require __DIR__ . '/school-reports.php';

    // Export / Import - استيراد وتصدير البيانات (MUST BE BEFORE RESOURCES)
    Route::get('/{module}/export', [ExportImportController::class, 'export'])
        ->where('module', 'students|teachers|parents|grades|supervisors|classes');
    Route::post('/{module}/import', [ExportImportController::class, 'import'])
        ->where('module', 'students|teachers|parents|supervisors|classes');
    Route::get('/{module}/template', [ExportImportController::class, 'template'])
        ->where('module', 'students|teachers|parents|supervisors|classes');

    // Auth
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::post('/user/update-photo', [AuthController::class, 'updatePhoto']);
    Route::post('/user/update-password', [AuthController::class, 'updatePassword']);
    Route::post('/user/fcm-token', [AuthController::class, 'updateFcmToken']);
    Route::delete('/user/fcm-token', [AuthController::class, 'deleteFcmToken']);

    // Dashboard - الرئيسية
    Route::get('/dashboard/stats', [DashboardController::class, 'stats']);

    // Students - الطلاب
    Route::post('/students/photos-bulk', [StudentController::class, 'bulkPhotos'])->middleware('check.permission:students,update');
    Route::apiResource('students', StudentController::class);
    Route::get('/students/{id}/card', [StudentController::class, 'card']);       // بطاقة QR
    Route::get('/students/{id}/transcript', [StudentTranscriptController::class, 'show']);
    Route::post('/students/{id}/prior-records', [StudentTranscriptController::class, 'storePriorRecord']);
    Route::delete('/students/{id}/prior-records/{recordId}', [StudentTranscriptController::class, 'destroyPriorRecord']);
    Route::post('/students/{id}/scan', [StudentController::class, 'scanQr']);    // مسح QR للحضور

    // Teachers - المعلمون
    Route::apiResource('teachers', TeacherController::class);

    // Prep Supervisors - مشرفو التحضير
    Route::apiResource('supervisors', PrepSupervisorController::class);

    // Parents - أولياء الأمور
    Route::apiResource('parents', ParentController::class);
    Route::post('/parents/{id}/reset-password', [ParentController::class, 'resetPassword']); // إعادة تعيين كلمة المرور
    Route::get('/parents/{id}/students', [ParentController::class, 'children']); // أبناء ولي الأمر

    // Classes - الفصول الدراسية
    Route::apiResource('classes', ClassController::class);
    Route::post('/classes/{id}/subjects', [ClassController::class, 'syncSubjects']);

    // Subjects - المواد الدراسية
    Route::apiResource('subjects', SubjectController::class);
    Route::post('/subjects/{id}/classes', [SubjectController::class, 'syncClasses']);

    // Attendance - الحضور والغياب
    Route::get('/attendance', [AttendanceController::class, 'index']);
    Route::post('/attendance', [AttendanceController::class, 'store']);
    Route::put('/attendance/{id}', [AttendanceController::class, 'update']);
    Route::get('/attendance/today', [AttendanceController::class, 'today']);
    Route::get('/attendance/student/{studentId}', [AttendanceController::class, 'byStudent']);

    // Absence Requests - طلبات الغياب
    Route::apiResource('absence-requests', AbsenceRequestController::class);
    Route::post('/absence-requests/{id}/approve', [AbsenceRequestController::class, 'approve']);
    Route::post('/absence-requests/{id}/reject', [AbsenceRequestController::class, 'reject']);

    // Assignments - الواجبات
    Route::apiResource('assignments', AssignmentController::class);
    Route::delete('/assignments-delete-all', [AssignmentController::class, 'deleteAll']);
    Route::get('/assignments/{id}/submissions', [AssignmentController::class, 'submissions']);
    Route::put('/assignments/{id}/submissions', [AssignmentController::class, 'updateSubmissions']);
    // التقرير الشهري لمتابعة إرسال الواجبات (قبل apiResource('reports') لتفادي التعارض مع reports/{id})
    Route::get('/reports/homework-monthly', [HomeworkReportController::class, 'monthly']);

    // Grades - الدرجات
    Route::get('/grades/detailed/{studentId}', [GradeController::class, 'detailed']);
    Route::post('/grades/detailed', [GradeController::class, 'saveDetailed']);
    Route::post('/grades/detailed/bulk', [GradeController::class, 'saveDetailedBulk']);
    Route::post('/grades/publish-month', [GradeController::class, 'publishMonthGrades']);
    Route::post('/grades/transfer-coursework', [GradeController::class, 'transferCoursework']);
    Route::post('/grades/clear-sheet', [GradeController::class, 'clearSheet']);
    Route::post('/grades/copy-sheet', [GradeController::class, 'copySheet']);
    Route::post('/grades/copy-month', [GradeController::class, 'copyMonthGrades']);
    Route::post('/grades/clear-grade-level', [GradeController::class, 'clearGradeLevel']);
    Route::post('/grades/send-results', [GradeController::class, 'sendResultsToParents']);
    Route::get('/grades/class/{classId}/subject/{subjectId}', [GradeController::class, 'getByClassAndSubject']);
    Route::get('/grades/class/{classId}', [GradeController::class, 'getByClass']);
    Route::get('/grades/control', [GradeController::class, 'control']);
    // الكنترول حسب ملحق المدرسة: أرقام الجلوس، الأرقام السرية، اللجان، التوزيع
    Route::get('/control/board/students', [\App\Http\Controllers\Api\ControlBoardController::class, 'students']);
    Route::post('/control/board/number', [\App\Http\Controllers\Api\ControlBoardController::class, 'autoNumber']);
    Route::put('/control/board/students/{id}', [\App\Http\Controllers\Api\ControlBoardController::class, 'updateStudent'])->whereNumber('id');
    Route::get('/control/board/committees', [\App\Http\Controllers\Api\ControlBoardController::class, 'committees']);
    Route::post('/control/board/committees', [\App\Http\Controllers\Api\ControlBoardController::class, 'saveCommittees']);
    Route::put('/control/board/committee-assignments', [\App\Http\Controllers\Api\ControlBoardController::class, 'saveAssignments']);
    Route::put('/grades/control/{studentId}', [GradeController::class, 'updateControl']);
    // أُلغي مسار /grades/generate-codes: كان يكتب فوق الأرقام السرية لكل الطلاب بمعادلة ثابتة.
    // الأرقام السرية تُنشأ وتُعدَّل من نافذة «الارقام السرية» فقط (/control/board/number).
    Route::get('/grades/excel/template', [GradeExcelController::class, 'exportTemplate']);
    Route::post('/grades/excel/preview', [GradeExcelController::class, 'previewImport']);
    Route::post('/grades/excel/confirm', [GradeExcelController::class, 'confirmImport']);
    // Data Mapping & Reconciliation Wizard
    Route::post('/grades/excel/inspect', [GradeExcelController::class, 'inspectWorkbook']);
    Route::post('/grades/excel/map-columns', [GradeExcelController::class, 'mapColumns']);
    Route::post('/grades/excel/reconcile', [GradeExcelController::class, 'reconcileData']);
    Route::post('/grades/excel/commit', [GradeExcelController::class, 'commitReconciliation']);
    Route::get('/grades/top-students', [GradeController::class, 'topStudents']);

    // قسم الأرشيف: الاحصائية + بيانات الطلاب
    Route::get('/archive/statistics', [\App\Http\Controllers\Api\ArchiveController::class, 'statistics']);
    Route::get('/archive/students', [\App\Http\Controllers\Api\ArchiveController::class, 'students']);
    Route::put('/archive/students', [\App\Http\Controllers\Api\ArchiveController::class, 'saveStudents']);
    Route::put('/archive/genders', [\App\Http\Controllers\Api\ArchiveController::class, 'saveGenders']);

    // Reports - البلاغات والتقارير
    Route::apiResource('reports', ReportController::class);

    // Contact Messages - اتصل بنا
    Route::post('/contact-messages', [ContactMessageController::class, 'store']);

    // Exam Schedules - جداول الاختبارات
    Route::post('/exam-schedules/{id}/duplicate', [ExamScheduleController::class, 'duplicate']);
    Route::apiResource('exam-schedules', ExamScheduleController::class);

    // Weekly Schedules - الجداول الدراسية الأسبوعية
    Route::get('/schedules', [ScheduleController::class, 'index']);
    Route::post('/schedules', [ScheduleController::class, 'store']);

    // Finance - المالية
    Route::get('/finance/students', [FinanceController::class, 'index']);
    Route::get('/finance/student/{studentId}', [FinanceController::class, 'show']);
    Route::post('/finance/payment', [FinanceController::class, 'addPayment']);
    Route::get('/finance/stats', [FinanceController::class, 'stats']);

    // Notifications - الإشعارات
    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::get('/notifications/student-receipts', [NotificationController::class, 'studentReceipts']);
    Route::post('/notifications/send', [NotificationController::class, 'send']);
    Route::put('/notifications/read-all', [NotificationController::class, 'readAll']);
    Route::put('/notifications/{id}/delivered', [NotificationController::class, 'delivered']);
    Route::put('/notifications/{id}/read', [NotificationController::class, 'read']);
    Route::put('/notifications/{id}', [NotificationController::class, 'update'])->whereNumber('id');
    Route::delete('/notifications-delete-all', [NotificationController::class, 'deleteAll']);
    Route::delete('/notifications/{id}', [NotificationController::class, 'destroy']);

    // In-App Messaging - الرسائل داخل التطبيق (عبر Firebase ولوحة التحكم)
    Route::get('/in-app-messages/active', [InAppMessageController::class, 'activeForParent']);
    Route::post('/in-app-messages/{id}/event', [InAppMessageController::class, 'recordEvent'])->whereNumber('id');
    Route::get('/in-app-messages', [InAppMessageController::class, 'index']);
    Route::post('/in-app-messages', [InAppMessageController::class, 'store']);
    Route::put('/in-app-messages/{id}', [InAppMessageController::class, 'update'])->whereNumber('id');
    Route::post('/in-app-messages/{id}/toggle-status', [InAppMessageController::class, 'toggleStatus'])->whereNumber('id');
    Route::post('/in-app-messages/{id}/dispatch', [InAppMessageController::class, 'dispatchFirebase'])->whereNumber('id');
    Route::delete('/in-app-messages/{id}', [InAppMessageController::class, 'destroy'])->whereNumber('id');
    Route::delete('/reports-delete-all', [ReportController::class, 'deleteAll']);

    // --- المعلم (Teacher) ---
    Route::group(['prefix' => 'teacher'], function () {
        Route::get('/classes', [TeacherController::class, 'getClasses']);
        Route::get('/classes/{classId}/subjects', [TeacherController::class, 'getSubjectsByClass']);
        Route::get('/classes/{classId}/students', [TeacherController::class, 'getStudents']);
        Route::put('/students/{studentId}/attendance', [TeacherController::class, 'markAttendance']);
        Route::get('/classes/{classId}/attendance-history', [TeacherController::class, 'getClassAttendanceHistory']);
        Route::get('/attendance-history', [TeacherController::class, 'getTeacherAttendanceHistory']);
        Route::get('/schedule', [TeacherController::class, 'getSchedule']);
    });

    // --- مشرفة الأدوار (Floor Supervisor) ---
    Route::group(['prefix' => 'supervisor'], function () {
        Route::get('/classes', [TeacherController::class, 'getClasses']);
        Route::get('/classes/{classId}/students', [TeacherController::class, 'getStudents']);
        Route::put('/students/{studentId}/attendance', [TeacherController::class, 'markAttendance']);
        Route::post('/classes/{classId}/submit-attendance', [TeacherController::class, 'submitClassAttendance']);
        Route::get('/classes/{classId}/attendance-history', [TeacherController::class, 'getClassAttendanceHistory']);
        Route::get('/attendance-history', [TeacherController::class, 'getTeacherAttendanceHistory']);
        Route::get('/reports', [TeacherController::class, 'getSupervisorReports']);
    });

    // Vice Principals (Supervisors) - وكلاء المدرسة
    Route::apiResource('vice-principals', VicePrincipalController::class);

    // Academic Years Foundation
    Route::get('/academic-years', [\App\Http\Controllers\Api\AcademicYearController::class, 'index']);
    Route::get('/academic-years/compare', [\App\Http\Controllers\Api\AcademicYearController::class, 'compare']);
    Route::post('/academic-years', [\App\Http\Controllers\Api\AcademicYearController::class, 'store']);
    Route::put('/academic-years/{id}', [\App\Http\Controllers\Api\AcademicYearController::class, 'update']);
    Route::post('/academic-years/{id}/set-current', [\App\Http\Controllers\Api\AcademicYearController::class, 'setCurrent']);
    Route::post('/academic-years/{id}/close', [\App\Http\Controllers\Api\AcademicYearController::class, 'close']);
    Route::post('/academic-years/{id}/reopen', [\App\Http\Controllers\Api\AcademicYearController::class, 'reopen']);
    Route::get('/academic-years/{id}/audit-logs', [\App\Http\Controllers\Api\AcademicYearController::class, 'auditLogs']);
    Route::put('/academic-years/{id}/policies', [\App\Http\Controllers\Api\AcademicYearController::class, 'updatePolicies']);
    Route::post('/academic-years/{targetId}/copy-setup/preview', [\App\Http\Controllers\Api\AcademicYearController::class, 'copySetupPreview']);
    Route::post('/academic-years/{targetId}/copy-setup/execute', [\App\Http\Controllers\Api\AcademicYearController::class, 'copySetupExecute']);
    Route::put('/academic-years/{yearId}/classes', [\App\Http\Controllers\Api\AcademicStructureController::class, 'syncYearClasses']);
    Route::post('/academic-years/{id}/toggle-archive', [\App\Http\Controllers\Api\AcademicYearController::class, 'toggleArchive']);

    // Central School Settings, Calendar & Holidays (DEC-01 & DEC-04)
    Route::get('/school-settings', [\App\Http\Controllers\Api\SchoolSettingController::class, 'show']);
    Route::put('/school-settings', [\App\Http\Controllers\Api\SchoolSettingController::class, 'update']);
    Route::get('/school-holidays/check-date', [\App\Http\Controllers\Api\SchoolHolidayController::class, 'checkDate']);
    Route::get('/school-holidays', [\App\Http\Controllers\Api\SchoolHolidayController::class, 'index']);
    Route::post('/school-holidays', [\App\Http\Controllers\Api\SchoolHolidayController::class, 'store']);
    Route::put('/school-holidays/{id}', [\App\Http\Controllers\Api\SchoolHolidayController::class, 'update']);
    Route::delete('/school-holidays/{id}', [\App\Http\Controllers\Api\SchoolHolidayController::class, 'destroy']);

    // Dynamic Academic Structure (DEC-06)
    Route::get('/academic-structure', [\App\Http\Controllers\Api\AcademicStructureController::class, 'structure']);
    Route::get('/academic-stages', [\App\Http\Controllers\Api\AcademicStructureController::class, 'listStages']);
    Route::post('/academic-stages', [\App\Http\Controllers\Api\AcademicStructureController::class, 'storeStage']);
    Route::put('/academic-stages/{id}', [\App\Http\Controllers\Api\AcademicStructureController::class, 'updateStage']);
    Route::delete('/academic-stages/{id}', [\App\Http\Controllers\Api\AcademicStructureController::class, 'destroyStage']);
    Route::get('/grade-levels', [\App\Http\Controllers\Api\AcademicStructureController::class, 'listGradeLevels']);
    Route::post('/grade-levels', [\App\Http\Controllers\Api\AcademicStructureController::class, 'storeGradeLevel']);
    Route::put('/grade-levels/{id}', [\App\Http\Controllers\Api\AcademicStructureController::class, 'updateGradeLevel']);
    Route::get('/academic-years/promotion/preview', [\App\Http\Controllers\Api\AcademicYearPromotionController::class, 'preview']);
    Route::post('/academic-years/promotion/execute', [\App\Http\Controllers\Api\AcademicYearPromotionController::class, 'execute']);
    Route::post('/academic-years/promotion/rollback', [\App\Http\Controllers\Api\AcademicYearPromotionController::class, 'rollback']);
    Route::post('/academic-years/promotion/second-round', [\App\Http\Controllers\Api\AcademicYearPromotionController::class, 'saveSecondRound']);

    // Independent Operation Locks (Grade Locks & Financial Date Locks — DEC-03)
    Route::get('/grade-locks', [GradeLockController::class, 'index']);
    Route::post('/grade-locks', [GradeLockController::class, 'store']);
    Route::delete('/grade-locks/{id}', [GradeLockController::class, 'destroy']);
    Route::get('/financial-locks', [FinancialLockController::class, 'index']);
    Route::post('/financial-locks', [FinancialLockController::class, 'store']);
    Route::delete('/financial-locks/{id}', [FinancialLockController::class, 'destroy']);

    // System Backups - إدارة النسخ الاحتياطي (Admin Only)
    Route::get('/backups', [BackupController::class, 'index']);
    Route::post('/backups', [BackupController::class, 'store']);
    Route::post('/backups/restore', [BackupController::class, 'restore']);
    Route::post('/backups/clean', [BackupController::class, 'clean']);
    Route::delete('/backups/{fileName}', [BackupController::class, 'destroy']);
    Route::post('/backups/academic-year-archive', [BackupController::class, 'exportAcademicYearArchive']);
});

// Backup archive download (supports Bearer token or ?token= in query string)
Route::get('/backups/{fileName}/download', [BackupController::class, 'download']);
