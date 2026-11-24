<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class AcademicStage extends Model
{
    protected $table = 'academic_stages';

    protected $fillable = [
        'code',
        'name_ar',
        'name_en',
        'sort_order',
        'is_active',
    ];

    protected $casts = [
        'sort_order' => 'integer',
        'is_active' => 'boolean',
    ];

    public function gradeLevels(): HasMany
    {
        return $this->hasMany(GradeLevel::class, 'stage_id')->orderBy('order_no');
    }
}
