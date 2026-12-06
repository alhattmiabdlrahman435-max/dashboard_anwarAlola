<?php

namespace App\Models;

use App\Models\Concerns\BelongsToAcademicYear;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class InAppMessage extends Model
{
    use BelongsToAcademicYear;

    protected $guarded = [];

    protected $casts = [
        'use_same_image' => 'boolean',
        'student_ids' => 'array',
        'starts_at' => 'datetime',
        'ends_at' => 'datetime',
        'last_dispatched_at' => 'datetime',
        'impressions_count' => 'integer',
        'clicks_count' => 'integer',
        'dismissals_count' => 'integer',
    ];

    public const LAYOUTS = ['card', 'modal', 'image_only', 'top_banner'];
    public const TARGET_TYPES = ['all_parents', 'by_class', 'by_student'];
    public const TRIGGER_EVENTS = ['app_open', 'immediate', 'dashboard_view'];
    public const FREQUENCIES = ['once_per_user', 'once_per_session', 'unlimited'];
    public const PRIORITIES = ['normal', 'high'];
    public const STATUSES = ['active', 'paused', 'draft'];
    public const ACTION_TYPES = ['none', 'route', 'url', 'dismiss'];

    public function schoolClass(): BelongsTo
    {
        return $this->belongsTo(SchoolClass::class, 'class_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function events(): HasMany
    {
        return $this->hasMany(InAppMessageEvent::class);
    }

    /**
     * Normalize stored asset URL so mobile devices on LAN/host receive a reachable host.
     */
    public static function normalizeAssetUrl(?string $url, ?string $requestHost = null): ?string
    {
        if (!$url) {
            return null;
        }
        if ($requestHost) {
            return str_replace(['127.0.0.1:8000', 'localhost:8000'], $requestHost, $url);
        }
        return $url;
    }

    /**
     * Compact payload suitable for mobile client rendering & Firebase FCM data delivery.
     */
    public function toClientPayload(?string $requestHost = null): array
    {
        $portrait = self::normalizeAssetUrl($this->portrait_image_url, $requestHost);
        $landscape = $this->use_same_image
            ? $portrait
            : self::normalizeAssetUrl($this->landscape_image_url, $requestHost);

        return [
            'id' => $this->id,
            'title' => $this->title,
            'body' => $this->body,
            'layout' => $this->layout ?: 'card',
            'background_color' => $this->background_color ?: '#FFFFFF',
            'text_color' => $this->text_color ?: '#111827',
            'portrait_image_url' => $portrait,
            'landscape_image_url' => $landscape ?: $portrait,
            'use_same_image' => (bool) $this->use_same_image,
            'primary_button_text' => $this->primary_button_text,
            'primary_button_color' => $this->primary_button_color ?: '#1A73E8',
            'primary_button_text_color' => $this->primary_button_text_color ?: '#FFFFFF',
            'primary_action_type' => $this->primary_action_type ?: 'none',
            'primary_action_value' => $this->primary_action_value,
            'secondary_button_text' => $this->secondary_button_text,
            'secondary_action_type' => $this->secondary_action_type ?: 'dismiss',
            'secondary_action_value' => $this->secondary_action_value,
            'target_type' => $this->target_type ?: 'all_parents',
            'trigger_event' => $this->trigger_event ?: 'app_open',
            'frequency' => $this->frequency ?: 'once_per_user',
            'priority' => $this->priority ?: 'normal',
            'starts_at' => $this->starts_at?->toIso8601String(),
            'ends_at' => $this->ends_at?->toIso8601String(),
        ];
    }
}
