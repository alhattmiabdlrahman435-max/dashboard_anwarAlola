<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SchoolHoliday;
use App\Services\AcademicYearService;
use App\Services\SchoolCalendarService;
use Illuminate\Http\Request;

class SchoolHolidayController extends Controller
{
    public function index(Request $request)
    {
        $yearId = AcademicYearService::resolveId($request);
        $holidays = SchoolHoliday::with('creator:id,name,name_ar')
            ->when($yearId, fn ($q) => $q->where('academic_year_id', $yearId))
            ->orderBy('start_date')
            ->get();

        return response()->json([
            'success' => true,
            'working_days' => SchoolCalendarService::workingDays(),
            'weekend_days' => SchoolCalendarService::weekendDays(),
            'holidays' => $holidays,
        ]);
    }

    public function store(Request $request)
    {
        $user = $request->user();
        if (!$user || !in_array($user->role, ['admin', 'super_admin'], true)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بإدارة الإجازات المدرسية.'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:180',
            'start_date' => 'required|date',
            'end_date' => 'required|date|after_or_equal:start_date',
            'type' => 'nullable|in:official,midterm,emergency,custom',
            'notes' => 'nullable|string|max:1000',
        ]);

        $yearId = AcademicYearService::resolveId($request);
        $holiday = SchoolHoliday::create([
            'academic_year_id' => $yearId,
            'name' => $validated['name'],
            'start_date' => $validated['start_date'],
            'end_date' => $validated['end_date'],
            'type' => $validated['type'] ?? 'official',
            'notes' => $validated['notes'] ?? null,
            'created_by' => $user->id,
        ]);

        return response()->json([
            'success' => true,
            'message' => 'تمت إضافة الإجازة المدرسية بنجاح.',
            'holiday' => $holiday->fresh(),
        ], 201);
    }

    public function update(Request $request, int $id)
    {
        $user = $request->user();
        if (!$user || !in_array($user->role, ['admin', 'super_admin'], true)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بتعديل الإجازات المدرسية.'], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $holiday = SchoolHoliday::where('academic_year_id', $yearId)->findOrFail($id);

        $validated = $request->validate([
            'name' => 'sometimes|required|string|max:180',
            'start_date' => 'sometimes|required|date',
            'end_date' => 'sometimes|required|date|after_or_equal:start_date',
            'type' => 'sometimes|in:official,midterm,emergency,custom',
            'notes' => 'sometimes|nullable|string|max:1000',
        ]);

        $holiday->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث بيانات الإجازة المدرسية.',
            'holiday' => $holiday->fresh(),
        ]);
    }

    public function destroy(Request $request, int $id)
    {
        $user = $request->user();
        if (!$user || !in_array($user->role, ['admin', 'super_admin'], true)) {
            return response()->json(['success' => false, 'message' => 'غير مصرح لك بحذف الإجازات المدرسية.'], 403);
        }

        $yearId = AcademicYearService::resolveId($request);
        $holiday = SchoolHoliday::where('academic_year_id', $yearId)->findOrFail($id);
        $holiday->delete();

        return response()->json([
            'success' => true,
            'message' => 'تم حذف الإجازة المدرسية بنجاح.',
        ]);
    }

    public function checkDate(Request $request)
    {
        $validated = $request->validate(['date' => 'required|date']);
        $yearId = AcademicYearService::resolveId($request);
        $date = $validated['date'];
        $holiday = SchoolCalendarService::findHoliday($date, $yearId);
        $isWeekend = SchoolCalendarService::isWeekend($date);

        return response()->json([
            'success' => true,
            'date' => $date,
            'is_working_day' => !$isWeekend && $holiday === null,
            'is_weekend' => $isWeekend,
            'holiday' => $holiday,
        ]);
    }
}
