<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Subject extends Model
{
    public const TYPE_BASIC = 'basic';
    public const TYPE_DESCRIPTIVE = 'descriptive';

    protected $fillable = [
        'name_ar',
        'name_en',
        'default_type',
        'show_in_grade_sheet',
        'show_in_certificate',
    ];

    protected $casts = [
        'show_in_grade_sheet' => 'boolean',
        'show_in_certificate' => 'boolean',
    ];
}
