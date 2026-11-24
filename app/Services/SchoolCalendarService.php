<?php

namespace App\Services;

use App\Models\SchoolHoliday;
use App\Models\SchoolSetting;
use Carbon\Carbon;
use Illuminate\Support\Collection;

/**
 * Single Source of Truth for working days, weekends, periods per day, and holidays (DEC-01).
 */
class SchoolCalendarService
{
    public const ALL_DAYS = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday'];

    public static function workingDays(): array
    {
        $settings = SchoolSetting::current();
        $days = is_array($settings->working_days) && !empty($settings->working_days)
            ? array_values(array_intersect(self::ALL_DAYS, array_map('strtolower', $settings->working_days)))
            : SchoolSetting::DEFAULT_WORKING_DAYS;

        return !empty($days) ? $days : SchoolSetting::DEFAULT_WORKING_DAYS;
    }

    public static function weekendDays(): array
    {
        $working = self::workingDays();

        return array_values(array_diff(self::ALL_DAYS, $working));
    }

    public static function periodsPerDay(): int
    {
        $settings = SchoolSetting::current();

        return max(1, min(12, (int) ($settings->periods_per_day ?: 7)));
    }

    public static function holidaysForYear(?int $yearId = null): Collection
    {
        $resolvedId = $yearId ?? AcademicYearService::resolveId();

        return SchoolHoliday::query()
            ->when($resolvedId, fn ($q) => $q->where('academic_year_id', $resolvedId))
            ->orderBy('start_date')
            ->get();
    }

    public static function isWeekend(string $date): bool
    {
        $dayName = strtolower(Carbon::parse($date)->englishDayOfWeek);

        return in_array($dayName, self::weekendDays(), true);
    }

    public static function findHoliday(string $date, ?int $yearId = null): ?SchoolHoliday
    {
        $resolvedId = $yearId ?? AcademicYearService::resolveId();
        $d = Carbon::parse($date)->toDateString();

        return SchoolHoliday::query()
            ->when($resolvedId, fn ($q) => $q->where('academic_year_id', $resolvedId))
            ->whereDate('start_date', '<=', $d)
            ->whereDate('end_date', '>=', $d)
            ->first();
    }

    public static function isWorkingDay(string $date, ?int $yearId = null): bool
    {
        if (self::isWeekend($date)) {
            return false;
        }

        return self::findHoliday($date, $yearId) === null;
    }
}
