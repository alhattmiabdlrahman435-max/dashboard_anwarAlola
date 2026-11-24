<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Student;
use App\Models\User;
use App\Models\SchoolClass;
use App\Models\Attendance;
use App\Models\AbsenceRequest;
use Illuminate\Http\Request;

class DashboardController extends Controller
{
    public function stats(Request $request)
    {
        $today = now()->format('Y-m-d');
        $user = $request->user();
        $yearId = \App\Services\AcademicYearService::resolveId($request);
        $scopedClassIds = $user ? \App\Services\PermissionService::getScopedClassIds($user, 'students') : null;

        $enrollmentQuery = \App\Models\StudentEnrollment::query()
            ->when($yearId, fn($q) => $q->where('academic_year_id', $yearId));
        if ($scopedClassIds !== null) {
            $enrollmentQuery->whereIn('class_id', $scopedClassIds);
        }
        $hasYearEnrollments = $yearId && \App\Models\StudentEnrollment::where('academic_year_id', $yearId)->exists();

        $studentQuery = Student::query();
        $classQuery = SchoolClass::query();
        if ($scopedClassIds !== null) {
            $studentQuery->whereIn('class_id', $scopedClassIds);
            $classQuery->whereIn('id', $scopedClassIds);
        }

        // Basic Aggregates (scoped by academic year enrollments when present)
        $totalStudents = $hasYearEnrollments ? (clone $enrollmentQuery)->count() : (clone $studentQuery)->count();
        $totalClasses = (clone $classQuery)->count();
        $totalTeachers = $scopedClassIds !== null
            ? User::teachers()->whereHas('teacherSubjects', fn($q) => $q->forAcademicYear($yearId)->whereIn('class_id', $scopedClassIds))->count()
            : User::teachers()->count();

        $scopedStudentIds = $hasYearEnrollments
            ? (clone $enrollmentQuery)->pluck('student_id')->toArray()
            : ($scopedClassIds !== null ? (clone $studentQuery)->pluck('id')->toArray() : null);

        // Attendance stats
        $attendanceQuery = Attendance::forAcademicYear($yearId)->where('record_date', $today);
        if ($scopedStudentIds !== null) {
            $attendanceQuery->whereIn('student_id', $scopedStudentIds);
        }
        $presentToday = (clone $attendanceQuery)->where('status', 'present')->count();
        $absentToday = (clone $attendanceQuery)->where('status', 'absent')->count();
        $lateToday = (clone $attendanceQuery)->where('status', 'late')->count();

        // Pending absences (scoped by academic year)
        $absencesQuery = AbsenceRequest::forAcademicYear($yearId)->where('status', 'pending');
        if ($scopedStudentIds !== null) {
            $absencesQuery->whereIn('student_id', $scopedStudentIds);
        }
        $pendingAbsences = $absencesQuery->count();

        // Finance stats (scoped by academic year)
        $totalRequired = $hasYearEnrollments
            ? (float) (clone $enrollmentQuery)->sum('tuition_fee')
            : (float) (clone $studentQuery)->sum('tuition_fee');
        $paymentsQuery = \App\Models\Payment::forAcademicYear($yearId);
        if ($scopedStudentIds !== null) {
            $paymentsQuery->whereIn('student_id', $scopedStudentIds);
        }
        $totalPaid = (float)(clone $paymentsQuery)->sum('amount');
        $collectionRate = $totalRequired > 0 ? round(($totalPaid / $totalRequired) * 100) : 0;
        $paidStudentsCount = (clone $paymentsQuery)->distinct()->count('student_id');

        // Subject averages (from control grades: month = 0, is_control = true)
        $subjectAverages = [];
        $subjects = [
            'math' => 1,
            'science' => 2,
            'arabic' => 3,
            'english' => 4,
        ];
        foreach ($subjects as $name => $id) {
            $gradesQ = \App\Models\Grade::forAcademicYear()
                ->where('is_control', true)
                ->where('month', 0)
                ->where('subject_id', $id);
            if ($scopedStudentIds !== null) {
                $gradesQ->whereIn('student_id', $scopedStudentIds);
            }
            $avg = $gradesQ->avg('final_exam') ?? 0;
            $subjectAverages[$name] = round($avg);
        }

        // Top 3 performing students in control grades
        $topStudentsQuery = Student::with(['schoolClass', 'grades' => function($q) {
            $q->forAcademicYear()->where('is_control', true)->where('month', 0);
        }]);
        if ($scopedClassIds !== null) {
            $topStudentsQuery->whereIn('class_id', $scopedClassIds);
        }
        $topStudentsRaw = $topStudentsQuery->get();

        $topStudents = $topStudentsRaw->map(function($student) {
            $grades = $student->grades;
            $mathVal = $grades->firstWhere('subject_id', 1)?->final_exam;
            $scienceVal = $grades->firstWhere('subject_id', 2)?->final_exam;
            $arabicVal = $grades->firstWhere('subject_id', 3)?->final_exam;
            $englishVal = $grades->firstWhere('subject_id', 4)?->final_exam;

            $vals = array_filter([$mathVal, $scienceVal, $arabicVal, $englishVal], fn($v) => !is_null($v));
            $average = count($vals) > 0 ? round(array_sum($vals) / count($vals)) : 0;

            return [
                'student_id' => $student->id,
                'name' => $student->name_ar,
                'name_ar' => $student->name_ar,
                'name_en' => $student->name_en,
                'nameEn' => $student->name_en,
                'grade' => $student->schoolClass ? $student->schoolClass->grade_ar : '',
                'gradeEn' => $student->schoolClass ? $student->schoolClass->grade_en : '',
                'section' => $student->schoolClass ? $student->schoolClass->section_ar : '',
                'sectionEn' => $student->schoolClass ? $student->schoolClass->section_en : '',
                'average' => $average
            ];
        })
        ->sortByDesc('average')
        ->take(3)
        ->values()
        ->toArray();

        return response()->json([
            'success' => true,
            'stats' => [
                'total_students' => $totalStudents,
                'total_teachers' => $totalTeachers,
                'total_classes' => $totalClasses,
                'present_today' => $presentToday,
                'absent_today' => $absentToday,
                'late_today' => $lateToday,
                'pending_absences' => $pendingAbsences,
                'total_required_fees' => $totalRequired,
                'total_paid_fees' => $totalPaid,
                'collection_rate' => $collectionRate,
                'paid_students_count' => $paidStudentsCount,
                'subject_averages' => $subjectAverages,
                'top_students' => $topStudents,
            ]
        ]);
    }
}
