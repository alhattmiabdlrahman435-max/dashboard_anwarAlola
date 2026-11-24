<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

class AcademicYearAuditLog extends Model
{
    public const UPDATED_AT = null;

    protected $fillable = [
        'academic_year_id',
        'action',
        'reason',
        'actor_id',
        'meta',
        'ip_address',
        'created_at',
    ];

    protected $casts = [
        'meta' => 'array',
        'created_at' => 'datetime',
    ];

    protected static function booted(): void
    {
        static::updating(function () {
            throw new LogicException('سجل تدقيق الأعوام الدراسية للقراءة والإضافة فقط ولا يمكن تعديله.');
        });

        static::deleting(function () {
            throw new LogicException('سجل تدقيق الأعوام الدراسية محمي ولا يمكن حذفه.');
        });
    }

    public function academicYear(): BelongsTo
    {
        return $this->belongsTo(AcademicYear::class, 'academic_year_id');
    }

    public function actor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'actor_id');
    }
}
