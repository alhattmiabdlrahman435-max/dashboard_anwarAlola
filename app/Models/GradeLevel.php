<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class GradeLevel extends Model
{
    protected $fillable = [
        'stage_id',
        'name_ar',
        'name_en',
        'order_no',
        'next_grade_level_id',
        'track_type',
        'is_terminal',
        'is_active',
    ];

    protected $casts = [
        'order_no' => 'integer',
        'is_terminal' => 'boolean',
        'is_active' => 'boolean',
    ];

    public function stage(): BelongsTo
    {
        return $this->belongsTo(AcademicStage::class, 'stage_id');
    }

    public function nextGradeLevel(): BelongsTo
    {
        return $this->belongsTo(self::class, 'next_grade_level_id');
    }

    public function classes(): HasMany
    {
        return $this->hasMany(SchoolClass::class, 'grade_level_id');
    }
}
