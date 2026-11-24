<?php

namespace App\Services;

use App\Models\FinancialLock;
use App\Models\GradeLock;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Schema;

class OperationLockService
{
    public function findGradeLock(
        ?int $academicYearId,
        int|string $term,
        string $scopeType,
        ?int $month = null,
        ?int $classId = null
    ): ?GradeLock {
        if (!$academicYearId || !Schema::hasTable('grade_locks')) {
            return null;
        }

        $termStr = (string) $term;

        return GradeLock::where('academic_year_id', $academicYearId)
            ->where('is_locked', true)
            ->whereIn('term', ['all', $termStr])
            ->whereIn('scope_type', ['all', $scopeType])
            ->where(function ($q) use ($month) {
                $q->whereNull('month');
                if ($month !== null) {
                    $q->orWhere('month', $month);
                }
            })
            ->where(function ($q) use ($classId) {
                $q->whereNull('class_id');
                if ($classId !== null) {
                    $q->orWhere('class_id', $classId);
                }
            })
            ->first();
    }

    public function gradeLockResponse(?GradeLock $lock): ?JsonResponse
    {
        if (!$lock) {
            return null;
        }

        $reasonSuffix = $lock->reason ? " (السبب: {$lock->reason})" : '';

        return response()->json([
            'success' => false,
            'code' => 'GRADE_PERIOD_LOCKED',
            'lock_id' => $lock->id,
            'message' => "عمليات الدرجات مقفلة لهذه الفترة ولا يمكن التعديل أو الإدخال أو الحذف{$reasonSuffix}.",
        ], 423);
    }

    public function findFinancialLock(?int $academicYearId, string $date): ?FinancialLock
    {
        if (!$academicYearId || !Schema::hasTable('financial_locks')) {
            return null;
        }

        $dateStr = substr($date, 0, 10);

        return FinancialLock::where('academic_year_id', $academicYearId)
            ->where('is_active', true)
            ->whereDate('locked_until_date', '>=', $dateStr)
            ->orderByDesc('locked_until_date')
            ->first();
    }

    public function financialLockResponse(?FinancialLock $lock, string $date): ?JsonResponse
    {
        if (!$lock) {
            return null;
        }

        $until = $lock->locked_until_date?->format('Y-m-d') ?? (string) $lock->locked_until_date;
        $reasonSuffix = $lock->reason ? " (السبب: {$lock->reason})" : '';

        return response()->json([
            'success' => false,
            'code' => 'FINANCE_DATE_LOCKED',
            'lock_id' => $lock->id,
            'locked_until_date' => $until,
            'message' => "العمليات المالية مقفلة حتى تاريخ {$until}؛ لا يمكن تسجيل أو تعديل حركة بتاريخ {$date}{$reasonSuffix}.",
        ], 423);
    }
}
