<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class SchoolSetting extends Model
{
    protected $table = 'school_settings';

    protected $fillable = [
        'school_name_ar',
        'school_name_en',
        'slogan_ar',
        'ministry_name_ar',
        'directorate_name_ar',
        'principal_name_ar',
        'phone',
        'email',
        'address_ar',
        'address_en',
        'logo_path',
        'working_days',
        'weekend_days',
        'periods_per_day',
        'upcoming_policy',
        'extra_meta',
    ];

    protected $casts = [
        'working_days' => 'array',
        'weekend_days' => 'array',
        'periods_per_day' => 'integer',
        'upcoming_policy' => 'array',
        'extra_meta' => 'array',
    ];

    public const DEFAULT_WORKING_DAYS = ['saturday', 'sunday', 'monday', 'tuesday', 'wednesday'];
    public const DEFAULT_WEEKEND_DAYS = ['thursday', 'friday'];

    public static function current(): self
    {
        $row = static::query()->orderBy('id')->first();
        if ($row) {
            return $row;
        }

        return static::create([
            'school_name_ar' => 'رياض ومدارس أنوار العلى الدولية النموذجية',
            'school_name_en' => 'Anwar Al-Ola International Model Schools',
            'ministry_name_ar' => 'وزارة التربية والتعليم',
            'working_days' => self::DEFAULT_WORKING_DAYS,
            'weekend_days' => self::DEFAULT_WEEKEND_DAYS,
            'periods_per_day' => 7,
        ]);
    }
}
