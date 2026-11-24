<?php

namespace App\Models;

use App\Models\Concerns\BelongsToAcademicYear;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GradeLock extends Model
{
    use BelongsToAcademicYear;

    protected $fillable = [
        'academic_year_id',
        'term',
        'scope_type',
        'month',
        'class_id',
        'is_locked',
        'locked_by',
        'locked_at',
        'reason',
    ];

    protected $casts = [
        'is_locked' => 'boolean',
        'month' => 'integer',
        'locked_at' => 'datetime',
    ];

    public function schoolClass(): BelongsTo
    {
        return $this->belongsTo(SchoolClass::class, 'class_id');
    }

    public function locker(): BelongsTo
    {
        return $this->belongsTo(User::class, 'locked_by');
    }
}
