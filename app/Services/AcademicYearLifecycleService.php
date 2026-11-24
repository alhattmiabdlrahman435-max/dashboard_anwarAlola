<?php

namespace App\Services;

use App\Models\AcademicYear;
use App\Models\AcademicYearAuditLog;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class AcademicYearLifecycleService
{
    /**
     * Verify strict academic year invariants inside a transaction:
     * - Either 0 years exist (bootstrap), OR exactly 1 year has is_current = true
     * - No year can ever have is_current = true AND status = 'archived'
     */
    public function assertInvariants(): void
    {
        $total = AcademicYear::query()->count();
        if ($total === 0) {
            return;
        }

        $currentCount = AcademicYear::where('is_current', true)->count();
        if ($currentCount !== 1) {
            throw ValidationException::withMessages([
                'academic_year' => ["انتهاك ثابت النظام: يجب وجود عام دراسي حالي واحد فقط (العدد الحالي: {$currentCount})."],
            ]);
        }

        $invalidArchivedCurrent = AcademicYear::where('is_current', true)
            ->where('status', 'archived')
            ->count();
        if ($invalidArchivedCurrent > 0) {
            throw ValidationException::withMessages([
                'academic_year' => ['انتهاك ثابت النظام: لا يمكن أن يكون العام الدراسي حالياً ومؤرشفاً في الوقت نفسه.'],
            ]);
        }
    }

    public function create(array $data, User $actor, ?string $ip = null): AcademicYear
    {
        return DB::transaction(function () use ($data, $actor, $ip) {
            $existing = AcademicYear::query()->lockForUpdate()->get();
            $isBootstrap = $existing->isEmpty();

            $requestedStatus = $data['status'] ?? null;
            $makeCurrent = (bool) ($data['is_current'] ?? false);

            if ($isBootstrap) {
                if ($requestedStatus === 'archived') {
                    throw ValidationException::withMessages([
                        'status' => ['في التهيئة الأولى للنظام لا يمكن إنشاء أول عام دراسي بحالة مؤرشف.'],
                    ]);
                }
                $makeCurrent = true;
                $status = 'active';
            } else {
                $status = $requestedStatus ?? ($makeCurrent ? 'active' : 'upcoming');
                if ($makeCurrent && $status === 'archived') {
                    throw ValidationException::withMessages([
                        'status' => ['لا يمكن إنشاء عام دراسي حالي بحالة مؤرشف في الوقت نفسه.'],
                    ]);
                }
            }

            if ($makeCurrent) {
                AcademicYear::where('is_current', true)->update(['is_current' => false]);
            }

            $year = AcademicYear::create([
                'name' => trim((string) $data['name']),
                'hijri_year' => isset($data['hijri_year']) && trim((string) $data['hijri_year']) !== '' ? trim((string) $data['hijri_year']) : null,
                'start_date' => $data['start_date'] ?? null,
                'end_date' => $data['end_date'] ?? null,
                'status' => $status,
                'is_current' => $makeCurrent,
                'created_by' => $actor->id,
            ]);

            $this->log($year->id, 'created', $actor, $isBootstrap ? 'التهيئة الأولى للنظام (أول عام دراسي)' : null, [
                'is_bootstrap' => $isBootstrap,
                'status' => $year->status,
                'is_current' => $year->is_current,
            ], $ip);

            $this->assertInvariants();

            return $year->fresh();
        });
    }

    public function setCurrent(AcademicYear $target, User $actor, ?string $ip = null, ?string $reason = null): AcademicYear
    {
        return DB::transaction(function () use ($target, $actor, $ip, $reason) {
            AcademicYear::query()->lockForUpdate()->get();
            $freshTarget = AcademicYear::findOrFail($target->id);

            if ($freshTarget->status === 'archived') {
                throw ValidationException::withMessages([
                    'academic_year_id' => ['لا يمكن تعيين عام دراسي مؤرشف كعام حالي؛ يجب إعادة فتحه أولاً بصلاحية خاصة وسبب موثّق.'],
                ]);
            }

            $previousCurrent = AcademicYear::where('is_current', true)->first();

            AcademicYear::where('is_current', true)->update(['is_current' => false]);
            $freshTarget->update([
                'is_current' => true,
                'status' => 'active',
            ]);

            $this->log($freshTarget->id, 'set_current', $actor, $reason, [
                'previous_current_year_id' => $previousCurrent?->id,
                'new_current_year_id' => $freshTarget->id,
            ], $ip);

            $this->assertInvariants();

            return $freshTarget->fresh();
        });
    }

    /**
     * Atomically close (archive) an academic year.
     * If closing the current year, a valid non-archived replacement_year_id MUST be provided
     * so current-year swap + archiving happen atomically inside one DB transaction.
     */
    public function close(
        AcademicYear $year,
        User $actor,
        ?int $replacementYearId = null,
        ?string $reason = null,
        ?string $ip = null
    ): AcademicYear {
        return DB::transaction(function () use ($year, $actor, $replacementYearId, $reason, $ip) {
            AcademicYear::query()->lockForUpdate()->get();
            $freshYear = AcademicYear::findOrFail($year->id);

            if ($freshYear->status === 'archived') {
                throw ValidationException::withMessages([
                    'academic_year_id' => ["العام الدراسي ({$freshYear->name}) مغلق ومؤرشف بالفعل."],
                ]);
            }

            if ($freshYear->is_current) {
                if (!$replacementYearId || $replacementYearId === (int) $freshYear->id) {
                    throw ValidationException::withMessages([
                        'replacement_year_id' => ['لا يمكن إقفال العام الدراسي الحالي دون تحديد عام بديل نشط أو قادم للانتقال الذري إليه.'],
                    ])->errorBag('CANNOT_CLOSE_CURRENT_YEAR_WITHOUT_REPLACEMENT');
                }

                $replacement = AcademicYear::find($replacementYearId);
                if (!$replacement || $replacement->status === 'archived') {
                    throw ValidationException::withMessages([
                        'replacement_year_id' => ['العام البديل المحدد غير موجود أو مؤرشف؛ يجب اختيار عام نشط أو قادم.'],
                    ]);
                }

                AcademicYear::where('is_current', true)->update(['is_current' => false]);
                $replacement->update([
                    'is_current' => true,
                    'status' => 'active',
                ]);

                $this->log($replacement->id, 'set_current', $actor, $reason ?: 'انتقال ذري عند إقفال العام السابق', [
                    'replaced_year_id' => $freshYear->id,
                    'atomic_close_transition' => true,
                ], $ip);
            }

            $freshYear->update([
                'is_current' => false,
                'status' => 'archived',
                'closed_at' => now(),
                'closed_by' => $actor->id,
            ]);

            $this->log($freshYear->id, 'closed', $actor, $reason, [
                'replacement_year_id' => $replacementYearId,
                'closed_at' => $freshYear->closed_at?->toIso8601String(),
            ], $ip);

            $this->assertInvariants();

            return $freshYear->fresh();
        });
    }

    /**
     * Reopen an archived academic year with a mandatory audit reason.
     * Reopening sets status = 'active' while keeping is_current = false.
     */
    public function reopen(AcademicYear $year, User $actor, string $reason, ?string $ip = null): AcademicYear
    {
        $cleanReason = trim($reason);
        if (mb_strlen($cleanReason) < 10) {
            throw ValidationException::withMessages([
                'reason' => ['يجب إدخال سبب واضح لإعادة فتح العام الدراسي (10 أحرف على الأقل) ليُوثّق في سجل التدقيق.'],
            ]);
        }

        return DB::transaction(function () use ($year, $actor, $cleanReason, $ip) {
            AcademicYear::query()->lockForUpdate()->get();
            $freshYear = AcademicYear::findOrFail($year->id);

            if ($freshYear->status !== 'archived') {
                throw ValidationException::withMessages([
                    'academic_year_id' => ["العام الدراسي ({$freshYear->name}) ليس مؤرشفاً."],
                ]);
            }

            $freshYear->update([
                'status' => 'active',
                'is_current' => false,
                'reopened_at' => now(),
                'reopened_by' => $actor->id,
            ]);

            $this->log($freshYear->id, 'reopened', $actor, $cleanReason, [
                'reopened_at' => $freshYear->reopened_at?->toIso8601String(),
            ], $ip);

            $this->assertInvariants();

            return $freshYear->fresh();
        });
    }

    public function log(
        ?int $academicYearId,
        string $action,
        ?User $actor,
        ?string $reason = null,
        array $meta = [],
        ?string $ip = null
    ): AcademicYearAuditLog {
        return AcademicYearAuditLog::create([
            'academic_year_id' => $academicYearId,
            'action' => $action,
            'reason' => $reason,
            'actor_id' => $actor?->id,
            'meta' => $meta ?: null,
            'ip_address' => $ip,
            'created_at' => now(),
        ]);
    }
}
