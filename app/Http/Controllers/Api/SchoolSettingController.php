<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SchoolSetting;
use App\Services\SchoolCalendarService;
use Illuminate\Http\Request;

class SchoolSettingController extends Controller
{
    public function publicShow()
    {
        $settings = SchoolSetting::current();

        return response()->json([
            'success' => true,
            'settings' => $this->present($settings),
        ]);
    }

    public function show()
    {
        return $this->publicShow();
    }

    public function update(Request $request)
    {
        $user = $request->user();
        if (!$user || !in_array($user->role, ['admin', 'super_admin'], true)) {
            return response()->json([
                'success' => false,
                'message' => 'غير مصرح لك بتعديل إعدادات المدرسة الرسمية.',
            ], 403);
        }

        $validated = $request->validate([
            'school_name_ar' => 'sometimes|required|string|max:255',
            'school_name_en' => 'sometimes|nullable|string|max:255',
            'slogan_ar' => 'sometimes|nullable|string|max:255',
            'ministry_name_ar' => 'sometimes|nullable|string|max:255',
            'directorate_name_ar' => 'sometimes|nullable|string|max:255',
            'principal_name_ar' => 'sometimes|nullable|string|max:255',
            'phone' => 'sometimes|nullable|string|max:64',
            'email' => 'sometimes|nullable|email|max:128',
            'address_ar' => 'sometimes|nullable|string|max:255',
            'address_en' => 'sometimes|nullable|string|max:255',
            'working_days' => 'sometimes|required|array|min:1',
            'working_days.*' => 'string|in:saturday,sunday,monday,tuesday,wednesday,thursday,friday',
            'periods_per_day' => 'sometimes|required|integer|min:1|max:12',
            'upcoming_policy' => 'sometimes|nullable|array',
            'descriptive_policy' => 'sometimes|nullable|array',
            'descriptive_policy.estimates' => 'sometimes|array|min:1',
            'descriptive_policy.estimates.*.label' => 'required_with:descriptive_policy.estimates|string|max:64',
            'descriptive_policy.estimates.*.label_en' => 'nullable|string|max:64',
            'descriptive_policy.estimates.*.sort_order' => 'sometimes|integer|min:1',
            'descriptive_policy.estimates.*.is_passing' => 'sometimes|boolean',
            'descriptive_policy.affects_promotion' => 'sometimes|boolean',
            'descriptive_policy.require_before_certificate' => 'sometimes|boolean',
            'descriptive_policy.certificate_display_mode' => 'sometimes|in:inline_table,separate_section',
        ]);

        if (isset($validated['working_days'])) {
            $normalized = array_values(array_unique(array_map('strtolower', $validated['working_days'])));
            $validated['working_days'] = $normalized;
            $validated['weekend_days'] = array_values(array_diff(SchoolCalendarService::ALL_DAYS, $normalized));
        }

        $settings = SchoolSetting::current();
        if (array_key_exists('descriptive_policy', $validated)) {
            $extra = is_array($settings->extra_meta) ? $settings->extra_meta : [];
            $extra['descriptive_policy'] = array_merge($settings->getDescriptivePolicy(), $validated['descriptive_policy'] ?? []);
            $validated['extra_meta'] = $extra;
            unset($validated['descriptive_policy']);
        }
        $settings->update($validated);

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث إعدادات المدرسة الرسمية والتقويم الأسبوعي بنجاح.',
            'settings' => $this->present($settings->fresh()),
        ]);
    }

    private function present(SchoolSetting $settings): array
    {
        $working = SchoolCalendarService::workingDays();
        $weekend = SchoolCalendarService::weekendDays();

        return [
            'id' => $settings->id,
            'school_name_ar' => $settings->school_name_ar,
            'school_name_en' => $settings->school_name_en,
            'slogan_ar' => $settings->slogan_ar,
            'ministry_name_ar' => $settings->ministry_name_ar,
            'directorate_name_ar' => $settings->directorate_name_ar,
            'principal_name_ar' => $settings->principal_name_ar,
            'phone' => $settings->phone,
            'email' => $settings->email,
            'address_ar' => $settings->address_ar,
            'address_en' => $settings->address_en,
            'logo_path' => $settings->logo_path,
            'working_days' => $working,
            'weekend_days' => $weekend,
            'periods_per_day' => (int) ($settings->periods_per_day ?: 7),
            'upcoming_policy' => $settings->upcoming_policy,
            'descriptive_policy' => $settings->getDescriptivePolicy(),
        ];
    }
}
