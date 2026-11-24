<?php

namespace App\Services;

use App\Models\AcademicYear;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;

class AcademicYearService
{
    /**
     * Extract explicit academic_year_id requested via input, query string, or X-Academic-Year-Id header.
     */
    public static function requestedYearId(?Request $request = null): ?int
    {
        $req = $request ?? request();
        $requestedId = $req?->input('academic_year_id')
            ?? $req?->query('academic_year_id')
            ?? $req?->header('X-Academic-Year-Id');

        if ($requestedId === null || $requestedId === '' || $requestedId === 'all') {
            return null;
        }

        return is_numeric($requestedId) ? (int) $requestedId : null;
    }

    /**
     * Resolve the active AcademicYear for the current request:
     * 1. Explicit `academic_year_id` (input/query) or `X-Academic-Year-Id` header
     * 2. The single year marked `is_current = true`
     * NOTE: No silent fallback to `orderByDesc('id')` — prevents accidentally falling back to an archived year.
     */
    public static function resolve(?Request $request = null): ?AcademicYear
    {
        if (!Schema::hasTable('academic_years')) {
            return null;
        }

        $requestedId = self::requestedYearId($request);
        if ($requestedId !== null) {
            $year = AcademicYear::find($requestedId);
            if ($year) {
                return $year;
            }
        }

        return self::current();
    }

    public static function resolveId(?Request $request = null): ?int
    {
        return self::resolve($request)?->id;
    }

    public static function current(): ?AcademicYear
    {
        if (!Schema::hasTable('academic_years')) {
            return null;
        }

        return AcademicYear::where('is_current', true)->first();
    }

    public static function currentId(): ?int
    {
        return self::current()?->id;
    }

    public static function hasAnyYear(): bool
    {
        return Schema::hasTable('academic_years') && AcademicYear::query()->exists();
    }
}
