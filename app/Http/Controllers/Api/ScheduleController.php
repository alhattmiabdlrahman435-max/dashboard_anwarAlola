<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SchoolClass;
use App\Models\Subject;
use App\Models\Schedule;
use App\Models\TeacherSubject;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Routing\Controllers\Middleware;
use App\Services\AcademicYearService;
use App\Services\PermissionService;

use App\Http\Requests\ListRequest;

class ScheduleController extends Controller implements HasMiddleware
{
    public $sortableColumns = ['id', 'grade_ar', 'section_ar', 'created_at'];

    public static function middleware(): array
    {
        return [
            new Middleware('check.permission:schedule,view', only: ['index']),
            new Middleware('check.permission:schedule,update', only: ['store']),
        ];
    }

    public function index(ListRequest $request)
    {
        $user = $request->user();
        $yearId = AcademicYearService::resolveId($request);
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'schedule');

        $scheduleQuery = Schedule::query()->forAcademicYear($yearId);
        $classQuery = SchoolClass::query();

        if ($scopedClassIds !== null) {
            $scheduleQuery->whereIn('class_id', $scopedClassIds);
            $classQuery->whereIn('id', $scopedClassIds);
        }

        // Support direct class_id filter if provided
        if ($request->filled('class_id')) {
            $classId = (int) $request->input('class_id');
            $classQuery->where('id', $classId);
            $scheduleQuery->where('class_id', $classId);
        }

        // Apply search on classes
        $search = $request->input('search');
        if (!empty($search)) {
            $classQuery->where(function($q) use ($search) {
                $q->where('grade_ar', 'LIKE', "%{$search}%")
                  ->orWhere('section_ar', 'LIKE', "%{$search}%")
                  ->orWhere('grade_en', 'LIKE', "%{$search}%")
                  ->orWhere('section_en', 'LIKE', "%{$search}%");
            });
        }

        // Apply sorting on classes
        $sortBy = $request->input('sort', 'id');
        $direction = strtolower($request->input('direction', 'asc'));
        if (in_array($sortBy, $this->sortableColumns)) {
            $classQuery->orderBy($sortBy, $direction);
            // ترتيب ثابت عند تساوي القيم (منع تكرار/اختفاء صفوف بين الصفحات)
            if ($sortBy !== 'id') $classQuery->orderBy($classQuery->getModel()->getQualifiedKeyName(), $direction);
        } else {
            $classQuery->orderBy('id', 'asc');
        }

        // Fetch all classes by default (up to 100) or as requested to prevent truncating timetable
        $perPageInput = $request->input('per_page');
        if ($perPageInput === 'all' || $request->boolean('all')) {
            $perPage = 1000;
        } else {
            $perPage = $perPageInput ? (int) $perPageInput : 100;
        }

        $paginator = $classQuery->with([
            'teacherSubjects' => fn($q) => $q->forAcademicYear($yearId)->with(['teacher', 'subject']),
        ])->paginate($perPage);
        $classes = $paginator->getCollection();

        // Get only the schedules for the paginated classes
        $classIds = $classes->pluck('id')->toArray();
        $schedules = $scheduleQuery->whereIn('class_id', $classIds)
                                   ->with(['schoolClass', 'subject'])
                                   ->get();
        
        // Group by class name using central working days & periods per day (DEC-01)
        $workingDays = \App\Services\SchoolCalendarService::workingDays();
        $periodsPerDay = \App\Services\SchoolCalendarService::periodsPerDay();
        $grouped = [];
        $teachersMapping = [];
        
        foreach ($classes as $cls) {
            $className = $cls->grade_ar . ' - ' . $cls->section_ar;
            
            $grouped[$className] = [];
            foreach ($workingDays as $wd) {
                $grouped[$className][$wd] = array_fill(0, $periodsPerDay, '');
            }

            // Build teachers mapping for subjects in this class
            $teachersMapping[$className] = [];
            foreach ($cls->teacherSubjects as $ts) {
                if ($ts->subject && $ts->teacher) {
                    $teachersMapping[$className][$ts->subject->name_ar] = $ts->teacher->name_ar ?? $ts->teacher->name;
                }
            }
            if (empty($teachersMapping[$className])) {
                $teachersMapping[$className] = (object)[];
            }
        }
        
        foreach ($schedules as $sch) {
            $cls = $sch->schoolClass;
            if (!$cls) continue;
            
            $className = $cls->grade_ar . ' - ' . $cls->section_ar;
            $day = strtolower($sch->day_of_week);
            $periodIdx = $sch->period - 1; // 0-indexed for frontend
            
            if (isset($grouped[$className][$day]) && $periodIdx >= 0 && $periodIdx < 7) {
                $grouped[$className][$day][$periodIdx] = $sch->subject ? $sch->subject->name_ar : '';
            }
        }
        
        return response()->json([
            'success' => true,
            'schedules' => $grouped,
            'teachers' => $teachersMapping,
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total()
        ]);
    }

    public function store(Request $request)
    {
        $request->validate([
            'class_id' => 'nullable|integer',
            'class_name' => 'required_without:class_id|string',
            'schedule' => 'required|array', // e.g. { sunday: [...], monday: [...] }
        ]);

        $cls = null;
        if ($request->filled('class_id')) {
            $cls = SchoolClass::find($request->class_id);
        }

        if (!$cls && $request->filled('class_name')) {
            $className = trim($request->class_name);
            $parts = explode(' - ', $className);
            $grade = trim($parts[0] ?? '');
            $section = trim($parts[1] ?? '');
            $cls = SchoolClass::where('grade_ar', $grade)->where('section_ar', $section)->first();
        }

        if (!$cls) {
            return response()->json(['success' => false, 'message' => 'الفصل غير موجود'], 404);
        }

        $className = $cls->grade_ar . ' - ' . $cls->section_ar;

        $user = $request->user();
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'schedule');
        if ($scopedClassIds !== null && !in_array($cls->id, $scopedClassIds)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك بتعديل جدول هذا الفصل الدراسي.',
            ], 403);
        }

        // Check for teacher conflicts before saving
        $conflictsByTeacher = [];
        $dayNamesAr = [
            'saturday' => 'السبت',
            'sunday' => 'الأحد',
            'monday' => 'الاثنين',
            'tuesday' => 'الثلاثاء',
            'wednesday' => 'الأربعاء',
            'thursday' => 'الخميس',
            'friday' => 'الجمعة',
        ];
        $periodNamesAr = [
            1 => 'الأولى',
            2 => 'الثانية',
            3 => 'الثالثة',
            4 => 'الرابعة',
            5 => 'الخامسة',
            6 => 'السادسة',
            7 => 'السابعة',
        ];

        // Preload subjects
        $allSubjectNames = [];
        foreach ($request->schedule as $day => $periods) {
            foreach ($periods as $idx => $subjName) {
                if (!empty($subjName)) {
                    $allSubjectNames[] = trim($subjName);
                }
            }
        }
        $allSubjectNames = array_unique($allSubjectNames);
        
        $subjectsList = Subject::whereIn('name_ar', $allSubjectNames)
            ->orWhereIn('name_en', $allSubjectNames)
            ->get();
        $subjectsByAr = $subjectsList->keyBy('name_ar');
        $subjectsByEn = $subjectsList->keyBy('name_en');

        $yearId = AcademicYearService::resolveId($request);

        // Preload teacher subject assignments for this class (scoped to active academic year)
        $teacherSubjects = TeacherSubject::forAcademicYear($yearId)
            ->where('class_id', $cls->id)
            ->with('teacher')
            ->get()
            ->keyBy('subject_id');

        $teacherIds = $teacherSubjects->pluck('teacher_id')->filter()->unique()->toArray();
        $schedulesByTeacherAndSlot = [];

        if (!empty($teacherIds)) {
            $allSchedules = DB::table('schedules')
                ->join('teacher_subjects', function($join) use ($yearId) {
                    $join->on('schedules.class_id', '=', 'teacher_subjects.class_id')
                         ->on('schedules.subject_id', '=', 'teacher_subjects.subject_id');
                    if ($yearId) {
                        $join->where('teacher_subjects.academic_year_id', '=', $yearId);
                    }
                })
                ->join('classes', 'schedules.class_id', '=', 'classes.id')
                ->join('subjects', 'schedules.subject_id', '=', 'subjects.id')
                ->when($yearId, fn($q) => $q->where('schedules.academic_year_id', $yearId))
                ->where('schedules.class_id', '!=', $cls->id)
                ->whereIn('teacher_subjects.teacher_id', $teacherIds)
                ->select(
                    'schedules.day_of_week',
                    'schedules.period',
                    'teacher_subjects.teacher_id',
                    'classes.grade_ar',
                    'classes.section_ar',
                    'subjects.name_ar as subject_name'
                )
                ->get();

            foreach ($allSchedules as $schObj) {
                $key = $schObj->teacher_id . '-' . strtolower($schObj->day_of_week) . '-' . $schObj->period;
                $schedulesByTeacherAndSlot[$key] = $schObj;
            }
        }

        foreach ($request->schedule as $day => $periods) {
            foreach ($periods as $idx => $subjName) {
                if (empty($subjName)) continue;
                
                $dayKey = strtolower($day);
                $periodNumber = $idx + 1;
                
                $subj = $subjectsByAr->get(trim($subjName)) ?: $subjectsByEn->get(trim($subjName));
                if (!$subj) continue;

                $ts = $teacherSubjects->get($subj->id);
                if (!$ts || !$ts->teacher) continue;
                
                $teacherId = $ts->teacher_id;
                $teacherName = $ts->teacher->name_ar ?? $ts->teacher->name;

                $key = $teacherId . '-' . $dayKey . '-' . $periodNumber;
                if (isset($schedulesByTeacherAndSlot[$key])) {
                    $conflict = $schedulesByTeacherAndSlot[$key];
                    $conflictClassName = $conflict->grade_ar . ' - ' . $conflict->section_ar;
                    $dayAr = $dayNamesAr[$dayKey] ?? $day;
                    $periodAr = $periodNamesAr[$periodNumber] ?? "الحصة {$periodNumber}";
                    
                    $conflictsByTeacher[$teacherName][] = "يوم {$dayAr} الحصة {$periodAr} (مادة {$conflict->subject_name} في {$conflictClassName})";
                }
            }
        }

        if (!empty($conflictsByTeacher)) {
            $messageLines = ["توجد تعارضات في جدول المعلمين:"];
            foreach ($conflictsByTeacher as $teacher => $list) {
                $messageLines[] = "👤 " . $teacher . ":";
                foreach ($list as $item) {
                    $messageLines[] = "  • " . $item;
                }
            }
            return response()->json([
                'success' => false,
                'message' => implode("\n", $messageLines)
            ], 400);
        }

        $teacherFcmToSend = [];
        $parentsToNotify = [];

        $response = DB::transaction(function() use ($request, $yearId, $cls, $className, $dayNamesAr, $periodNamesAr, $subjectsByAr, $subjectsByEn, $teacherSubjects, &$teacherFcmToSend, &$parentsToNotify) {
            // 1. Get old schedules for comparison (scoped by academic year)
            $oldSchedules = Schedule::forAcademicYear($yearId)->where('class_id', $cls->id)->get();
            $oldPeriods = [];
            foreach ($oldSchedules as $sch) {
                $oldPeriods[strtolower($sch->day_of_week) . '-' . $sch->period] = $sch->subject_id;
            }

            // 2. Build new periods mapping from request
            $newPeriods = [];
            foreach ($request->schedule as $day => $periods) {
                foreach ($periods as $idx => $subjName) {
                    if (empty($subjName)) continue;
                    $subj = $subjectsByAr->get(trim($subjName)) ?: $subjectsByEn->get(trim($subjName));
                    if ($subj) {
                        $newPeriods[strtolower($day) . '-' . ($idx + 1)] = $subj->id;
                    }
                }
            }

            // 3. Preload all subject details for change notifications
            $allSubjectIds = array_unique(array_merge(
                array_values($oldPeriods),
                array_values($newPeriods)
            ));
            $subjectsById = Subject::whereIn('id', $allSubjectIds)->get()->keyBy('id');

            // 4. Delete old schedules for this class in this academic year ONLY
            Schedule::forAcademicYear($yearId)->where('class_id', $cls->id)->delete();
            
            // 5. Create new schedules tagged with active academic year
            foreach ($newPeriods as $key => $subjectId) {
                list($day, $period) = explode('-', $key);
                Schedule::create([
                    'academic_year_id' => $yearId,
                    'class_id' => $cls->id,
                    'subject_id' => $subjectId,
                    'day_of_week' => $day,
                    'period' => $period,
                ]);
            }

            // 6. Calculate changes and prepare notifications
            $notificationsToSend = []; // array of ['teacher_id' => ..., 'title' => ..., 'body' => ...]

            // Helper to get teacher from subject
            $getTeacherId = function($subjectId) use ($teacherSubjects) {
                $ts = $teacherSubjects->get($subjectId);
                return $ts ? $ts->teacher_id : null;
            };

            // Detect deleted periods
            foreach ($oldPeriods as $key => $oldSubjId) {
                list($day, $period) = explode('-', $key);
                $newSubjId = $newPeriods[$key] ?? null;

                if ($newSubjId !== $oldSubjId) {
                    $oldTeacherId = $getTeacherId($oldSubjId);
                    if ($oldTeacherId) {
                        $subjObj = $subjectsById->get($oldSubjId);
                        $subjName = $subjObj ? $subjObj->name_ar : '';
                        $dayAr = $dayNamesAr[$day] ?? $day;
                        $periodAr = $periodNamesAr[$period] ?? "الحصة {$period}";
                        
                        $notificationsToSend[] = [
                            'teacher_id' => $oldTeacherId,
                            'title' => '❌ حذف حصة من جدولك',
                            'body' => "تم إزالة حصتك (مادة {$subjName}) من جدول فصل {$className} ليوم {$dayAr} {$periodAr}.",
                        ];
                    }
                }
            }

            // Detect added periods
            foreach ($newPeriods as $key => $newSubjId) {
                list($day, $period) = explode('-', $key);
                $oldSubjId = $oldPeriods[$key] ?? null;

                if ($oldSubjId !== $newSubjId) {
                    $newTeacherId = $getTeacherId($newSubjId);
                    if ($newTeacherId) {
                        $subjObj = $subjectsById->get($newSubjId);
                        $subjName = $subjObj ? $subjObj->name_ar : '';
                        $dayAr = $dayNamesAr[$day] ?? $day;
                        $periodAr = $periodNamesAr[$period] ?? "الحصة {$period}";
                        
                        $notificationsToSend[] = [
                            'teacher_id' => $newTeacherId,
                            'title' => '➕ إضافة حصة جديدة لجدولك',
                            'body' => "تم إضافة حصة جديدة لك (مادة {$subjName}) في جدول فصل {$className} ليوم {$dayAr} {$periodAr}.",
                        ];
                    }
                }
            }

            // Send calculated notifications (DB insertions inside transaction)
            foreach ($notificationsToSend as $notif) {
                \App\Models\Notification::create([
                    'title' => $notif['title'],
                    'content' => $notif['body'],
                    'type' => 'general',
                    'is_read' => false,
                    'teacher_id' => $notif['teacher_id'],
                ]);

                $teacherUser = \App\Models\User::find($notif['teacher_id']);
                if ($teacherUser) {
                    $teacherFcmToSend[] = [
                        'user' => $teacherUser,
                        'title' => $notif['title'] . ' 📅',
                        'body' => $notif['body']
                    ];
                }
            }
            // 7. Notify parents of the class as usual (DB insertions inside transaction)
            \App\Models\Notification::create([
                'title' => 'تحديث الجدول الدراسي الأسبوعي',
                'content' => 'تم تحديث الجدول الدراسي الأسبوعي للفصل ' . $className,
                'type' => 'general',
                'is_read' => false,
                'class_id' => $cls->id,
            ]);

            $students = \App\Models\Student::with('parentUser')->where('class_id', $cls->id)->get();
            $parentUsers = $students->pluck('parentUser')->filter()->unique('id');
            foreach ($parentUsers as $parentUser) {
                $parentsToNotify[] = [
                    'user' => $parentUser,
                    'title' => 'تحديث الجدول الدراسي الأسبوعي 📅',
                    'body' => 'تم تحديث الجدول الدراسي الأسبوعي لصف ابنكم: ' . $className
                ];
            }

            // 8. Register post-commit hook to dispatch synchronous FCM requests ONLY after transaction commits successfully
            DB::afterCommit(function() use ($teacherFcmToSend, $parentsToNotify, $cls) {
                try {
                    foreach ($teacherFcmToSend as $item) {
                        \App\Services\FcmService::sendToUser(
                            $item['user'],
                            $item['title'],
                            $item['body'],
                            [
                                'type' => 'weekly_schedule',
                                'class_id' => (string)$cls->id
                            ]
                        );
                    }

                    foreach ($parentsToNotify as $item) {
                        \App\Services\FcmService::sendToUser(
                            $item['user'],
                            $item['title'],
                            $item['body'],
                            [
                                'type' => 'weekly_schedule',
                                'class_id' => (string)$cls->id
                            ]
                        );
                    }
                } catch (\Throwable $e) {
                    \Illuminate\Support\Facades\Log::warning('FCM schedule notification error: ' . $e->getMessage());
                }
            });

            return response()->json([
                'success' => true,
                'message' => 'تم حفظ جدول الفصل بنجاح'
            ]);
        });

        return $response;
    }
}
