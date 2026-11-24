<?php

namespace App\Models;

use App\Models\Concerns\BelongsToAcademicYear;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FinancialLock extends Model
{
    use BelongsToAcademicYear;

    protected $fillable = [
        'academic_year_id',
        'locked_until_date',
        'is_active',
        'locked_by',
        'locked_at',
        'reason',
    ];

    protected $casts = [
        'locked_until_date' => 'date:Y-m-d',
        'is_active' => 'boolean',
        'locked_at' => 'datetime',
    ];

    public function locker(): BelongsTo
    {
        return $this->belongsTo(User::class, 'locked_by');
    }
}
