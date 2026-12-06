<?php

namespace App\Http\Controllers\Api;

use App\Events\InAppMessagesChanged;
use App\Http\Controllers\Controller;
use App\Models\InAppMessage;
use App\Models\InAppMessageEvent;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\User;
use App\Models\UserFcmToken;
use App\Services\FcmService;
use App\Services\PermissionService;
use Illuminate\Http\Request;
use Illuminate\Routing\Controllers\HasMiddleware;
use Illuminate\Routing\Controllers\Middleware;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Str;

class InAppMessageController extends Controller implements HasMiddleware
{
    public static function middleware(): array
    {
        return [
            new Middleware('check.permission:communications,view', only: ['index', 'show', 'activeForParent', 'recordEvent']),
            new Middleware('check.permission:communications,create', only: ['store', 'dispatchFirebase']),
            new Middleware('check.permission:communications,update', only: ['update', 'toggleStatus']),
            new Middleware('check.permission:communications,delete', only: ['destroy']),
        ];
    }

    /**
     * Admin/Supervisor listing of all In-App Messaging campaigns with KPI stats.
     */
    public function index(Request $request)
    {
        $user = $request->user();
        $query = InAppMessage::query()->with(['schoolClass:id,grade_ar,grade_en,section_ar,section_en', 'creator:id,name']);

        $scopedClassIds = PermissionService::getScopedClassIds($user, 'communications');
        if ($scopedClassIds !== null) {
            $query->where(function ($q) use ($scopedClassIds) {
                $q->whereIn('class_id', $scopedClassIds)
                  ->orWhere('target_type', 'all_parents');
            });
        }

        if ($request->filled('status') && $request->input('status') !== 'all') {
            $query->where('status', $request->input('status'));
        }
        if ($request->filled('layout') && $request->input('layout') !== 'all') {
            $query->where('layout', $request->input('layout'));
        }
        if ($request->filled('target_type') && $request->input('target_type') !== 'all') {
            $query->where('target_type', $request->input('target_type'));
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->input('search'));
            $query->where(function ($q) use ($search) {
                $q->where('title', 'LIKE', "%{$search}%")
                  ->orWhere('body', 'LIKE', "%{$search}%")
                  ->orWhere('primary_button_text', 'LIKE', "%{$search}%");
            });
        }

        $statsQuery = InAppMessage::query();
        if ($scopedClassIds !== null) {
            $statsQuery->where(function ($q) use ($scopedClassIds) {
                $q->whereIn('class_id', $scopedClassIds)
                  ->orWhere('target_type', 'all_parents');
            });
        }

        $stats = [
            'total' => (clone $statsQuery)->count(),
            'active' => (clone $statsQuery)->where('status', 'active')->count(),
            'paused' => (clone $statsQuery)->where('status', 'paused')->count(),
            'draft' => (clone $statsQuery)->where('status', 'draft')->count(),
            'impressions' => (int) (clone $statsQuery)->sum('impressions_count'),
            'clicks' => (int) (clone $statsQuery)->sum('clicks_count'),
            'dismissals' => (int) (clone $statsQuery)->sum('dismissals_count'),
            'firebase_configured' => FcmService::isConfigured(),
        ];

        $perPage = max(1, min(100, (int) $request->input('per_page', 12)));
        $paginator = $query->orderByDesc('id')->paginate($perPage);

        $requestHost = $request->headers->get('host');
        $campaigns = $paginator->getCollection()->map(function (InAppMessage $msg) use ($requestHost) {
            return $this->serializeAdminCampaign($msg, $requestHost);
        })->values();

        return response()->json([
            'success' => true,
            'campaigns' => $campaigns,
            'stats' => $stats,
            'current_page' => $paginator->currentPage(),
            'last_page' => $paginator->lastPage(),
            'per_page' => $paginator->perPage(),
            'total' => $paginator->total(),
        ]);
    }

    /**
     * Create a new In-App Messaging campaign and optionally dispatch via Firebase FCM.
     */
    public function store(Request $request)
    {
        $validated = $this->validateCampaign($request);

        $denied = $this->checkScopePermission($request->user(), $validated);
        if ($denied) {
            return response()->json(['success' => false, 'message' => $denied], 403);
        }

        $portraitUrl = $this->handleImageUpload($request, 'portrait_image', $validated['portrait_image_url'] ?? null);
        $useSame = filter_var($request->input('use_same_image', true), FILTER_VALIDATE_BOOLEAN);
        $landscapeUrl = $useSame
            ? $portraitUrl
            : $this->handleImageUpload($request, 'landscape_image', $validated['landscape_image_url'] ?? null);

        $studentIds = $this->normalizeStudentIds($request);
        if ($validated['target_type'] === 'by_student' && empty($studentIds)) {
            return response()->json(['success' => false, 'message' => 'يرجى تحديد طالب واحد على الأقل.'], 422);
        }

        $campaign = InAppMessage::create([
            'title' => $validated['title'],
            'body' => $validated['body'] ?? null,
            'layout' => $validated['layout'],
            'background_color' => $validated['background_color'] ?? '#FFFFFF',
            'text_color' => $validated['text_color'] ?? '#111827',
            'portrait_image_url' => $portraitUrl,
            'landscape_image_url' => $landscapeUrl,
            'use_same_image' => $useSame,
            'primary_button_text' => $validated['primary_button_text'] ?? null,
            'primary_button_color' => $validated['primary_button_color'] ?? '#1A73E8',
            'primary_button_text_color' => $validated['primary_button_text_color'] ?? '#FFFFFF',
            'primary_action_type' => $validated['primary_action_type'] ?? 'none',
            'primary_action_value' => $validated['primary_action_value'] ?? null,
            'secondary_button_text' => $validated['secondary_button_text'] ?? null,
            'secondary_action_type' => $validated['secondary_action_type'] ?? 'dismiss',
            'secondary_action_value' => $validated['secondary_action_value'] ?? null,
            'target_type' => $validated['target_type'],
            'class_id' => $validated['target_type'] === 'by_class' ? ($validated['class_id'] ?? null) : null,
            'student_ids' => $validated['target_type'] === 'by_student' ? $studentIds : null,
            'trigger_event' => $validated['trigger_event'] ?? 'app_open',
            'frequency' => $validated['frequency'] ?? 'once_per_user',
            'priority' => $validated['priority'] ?? 'normal',
            'status' => $validated['status'] ?? 'active',
            'starts_at' => $validated['starts_at'] ?? null,
            'ends_at' => $validated['ends_at'] ?? null,
            'created_by' => $request->user()->id,
        ]);

        InAppMessagesChanged::safeDispatch('created', $campaign->id);

        $dispatchResult = null;
        $shouldDispatchNow = filter_var($request->input('dispatch_now', true), FILTER_VALIDATE_BOOLEAN);
        if ($campaign->status === 'active' && $shouldDispatchNow) {
            $dispatchResult = $this->sendViaFirebase($campaign, 'dispatch', $request->headers->get('host'));
        }

        $campaign->load(['schoolClass:id,grade_ar,grade_en,section_ar,section_en', 'creator:id,name']);

        return response()->json([
            'success' => true,
            'message' => 'تم إنشاء حملة الرسائل داخل التطبيق بنجاح',
            'campaign' => $this->serializeAdminCampaign($campaign, $request->headers->get('host')),
            'dispatch' => $dispatchResult,
        ], 201);
    }

    /**
     * Update an existing In-App Messaging campaign.
     */
    public function update(Request $request, int $id)
    {
        $campaign = InAppMessage::findOrFail($id);
        $validated = $this->validateCampaign($request);

        $denied = $this->checkScopePermission($request->user(), $validated);
        if ($denied) {
            return response()->json(['success' => false, 'message' => $denied], 403);
        }

        $portraitUrl = $this->handleImageUpload(
            $request,
            'portrait_image',
            $request->has('portrait_image_url') ? ($validated['portrait_image_url'] ?? null) : $campaign->portrait_image_url
        );
        $useSame = filter_var($request->input('use_same_image', $campaign->use_same_image), FILTER_VALIDATE_BOOLEAN);
        $landscapeUrl = $useSame
            ? $portraitUrl
            : $this->handleImageUpload(
                $request,
                'landscape_image',
                $request->has('landscape_image_url') ? ($validated['landscape_image_url'] ?? null) : $campaign->landscape_image_url
            );

        $studentIds = $this->normalizeStudentIds($request);
        if ($validated['target_type'] === 'by_student' && empty($studentIds)) {
            return response()->json(['success' => false, 'message' => 'يرجى تحديد طالب واحد على الأقل.'], 422);
        }

        $campaign->update([
            'title' => $validated['title'],
            'body' => $validated['body'] ?? null,
            'layout' => $validated['layout'],
            'background_color' => $validated['background_color'] ?? '#FFFFFF',
            'text_color' => $validated['text_color'] ?? '#111827',
            'portrait_image_url' => $portraitUrl,
            'landscape_image_url' => $landscapeUrl,
            'use_same_image' => $useSame,
            'primary_button_text' => $validated['primary_button_text'] ?? null,
            'primary_button_color' => $validated['primary_button_color'] ?? '#1A73E8',
            'primary_button_text_color' => $validated['primary_button_text_color'] ?? '#FFFFFF',
            'primary_action_type' => $validated['primary_action_type'] ?? 'none',
            'primary_action_value' => $validated['primary_action_value'] ?? null,
            'secondary_button_text' => $validated['secondary_button_text'] ?? null,
            'secondary_action_type' => $validated['secondary_action_type'] ?? 'dismiss',
            'secondary_action_value' => $validated['secondary_action_value'] ?? null,
            'target_type' => $validated['target_type'],
            'class_id' => $validated['target_type'] === 'by_class' ? ($validated['class_id'] ?? null) : null,
            'student_ids' => $validated['target_type'] === 'by_student' ? $studentIds : null,
            'trigger_event' => $validated['trigger_event'] ?? 'app_open',
            'frequency' => $validated['frequency'] ?? 'once_per_user',
            'priority' => $validated['priority'] ?? 'normal',
            'status' => $validated['status'] ?? $campaign->status,
            'starts_at' => $validated['starts_at'] ?? null,
            'ends_at' => $validated['ends_at'] ?? null,
        ]);

        InAppMessagesChanged::safeDispatch('updated', $campaign->id);

        $dispatchResult = null;
        if ($campaign->status === 'active' && filter_var($request->input('dispatch_now', false), FILTER_VALIDATE_BOOLEAN)) {
            $dispatchResult = $this->sendViaFirebase($campaign, 'dispatch', $request->headers->get('host'));
        }

        $campaign->load(['schoolClass:id,grade_ar,grade_en,section_ar,section_en', 'creator:id,name']);

        return response()->json([
            'success' => true,
            'message' => 'تم تحديث الحملة بنجاح',
            'campaign' => $this->serializeAdminCampaign($campaign, $request->headers->get('host')),
            'dispatch' => $dispatchResult,
        ]);
    }

    /**
     * Toggle campaign status (active <-> paused).
     */
    public function toggleStatus(Request $request, int $id)
    {
        $campaign = InAppMessage::findOrFail($id);
        $nextStatus = $request->input('status');
        if (!in_array($nextStatus, InAppMessage::STATUSES, true)) {
            $nextStatus = $campaign->status === 'active' ? 'paused' : 'active';
        }

        $campaign->update(['status' => $nextStatus]);
        InAppMessagesChanged::safeDispatch('status_changed', $campaign->id);

        $dispatchResult = null;
        if ($nextStatus === 'active' && filter_var($request->input('dispatch_now', false), FILTER_VALIDATE_BOOLEAN)) {
            $dispatchResult = $this->sendViaFirebase($campaign, 'dispatch', $request->headers->get('host'));
        }

        $campaign->load(['schoolClass:id,grade_ar,grade_en,section_ar,section_en', 'creator:id,name']);

        return response()->json([
            'success' => true,
            'message' => $nextStatus === 'active' ? 'تم تفعيل الحملة بنجاح' : 'تم إيقاف الحملة مؤقتاً',
            'campaign' => $this->serializeAdminCampaign($campaign, $request->headers->get('host')),
            'dispatch' => $dispatchResult,
        ]);
    }

    /**
     * Explicitly dispatch an active campaign via Firebase Cloud Messaging Data Message.
     */
    public function dispatchFirebase(Request $request, int $id)
    {
        $campaign = InAppMessage::findOrFail($id);

        if ($campaign->status !== 'active') {
            $campaign->update(['status' => 'active']);
        }

        $result = $this->sendViaFirebase($campaign, 'dispatch', $request->headers->get('host'));
        InAppMessagesChanged::safeDispatch('dispatched', $campaign->id);

        $campaign->refresh()->load(['schoolClass:id,grade_ar,grade_en,section_ar,section_en', 'creator:id,name']);

        return response()->json([
            'success' => true,
            'message' => $result['sent_tokens_count'] > 0
                ? "تم إرسال الحملة عبر Firebase إلى {$result['sent_tokens_count']} جهاز"
                : 'تم نشر الحملة وتفعيلها لتطبيق ولي الأمر (سيتم عرضها عند فتح التطبيق)',
            'dispatch' => $result,
            'campaign' => $this->serializeAdminCampaign($campaign, $request->headers->get('host')),
        ]);
    }

    /**
     * Delete a campaign.
     */
    public function destroy(int $id)
    {
        $campaign = InAppMessage::findOrFail($id);
        $campaignId = $campaign->id;
        $campaign->delete();

        InAppMessagesChanged::safeDispatch('deleted', $campaignId);

        return response()->json([
            'success' => true,
            'message' => 'تم حذف الحملة بنجاح',
        ]);
    }

    /**
     * Parent app endpoint: fetch all active eligible In-App Messages for the authenticated parent.
     */
    public function activeForParent(Request $request)
    {
        $user = $request->user();
        if ($user->role !== 'parent') {
            return response()->json(['success' => true, 'campaigns' => []]);
        }

        $children = Student::where('parent_id', $user->id)->get(['id', 'class_id']);
        $studentIds = $children->pluck('id')->map(fn($v) => (int) $v)->all();
        $classIds = $children->pluck('class_id')->filter()->unique()->map(fn($v) => (int) $v)->all();

        $now = now();
        $candidates = InAppMessage::query()
            ->where('status', 'active')
            ->where(function ($q) use ($now) {
                $q->whereNull('starts_at')->orWhere('starts_at', '<=', $now);
            })
            ->where(function ($q) use ($now) {
                $q->whereNull('ends_at')->orWhere('ends_at', '>=', $now);
            })
            ->orderByRaw("CASE WHEN priority = 'high' THEN 0 ELSE 1 END")
            ->orderByDesc('id')
            ->get();

        // Filter targeting in PHP so JSON student_ids work identically across SQLite & MySQL
        $targeted = $candidates->filter(function (InAppMessage $msg) use ($classIds, $studentIds) {
            return $this->matchesParentScope($msg, $classIds, $studentIds);
        })->values();

        if ($targeted->isEmpty()) {
            return response()->json(['success' => true, 'campaigns' => []]);
        }

        $oncePerUserIds = $targeted
            ->where('frequency', 'once_per_user')
            ->pluck('id')
            ->all();

        $seenIds = empty($oncePerUserIds)
            ? []
            : InAppMessageEvent::where('user_id', $user->id)
                ->whereIn('in_app_message_id', $oncePerUserIds)
                ->whereIn('event_type', ['impression', 'dismiss'])
                ->pluck('in_app_message_id')
                ->unique()
                ->all();

        $requestHost = $request->headers->get('host');
        $eligible = $targeted
            ->reject(fn(InAppMessage $msg) => $msg->frequency === 'once_per_user' && in_array($msg->id, $seenIds, true))
            ->map(fn(InAppMessage $msg) => $msg->toClientPayload($requestHost))
            ->values();

        return response()->json([
            'success' => true,
            'campaigns' => $eligible,
        ]);
    }

    /**
     * Parent app endpoint: record impression, primary/secondary click, or dismissal.
     */
    public function recordEvent(Request $request, int $id)
    {
        $request->validate([
            'event_type' => 'required|string|in:impression,click,dismiss',
            'button_role' => 'nullable|string|in:primary,secondary',
        ]);

        $user = $request->user();
        $campaign = InAppMessage::findOrFail($id);

        if ($user->role === 'parent') {
            $children = Student::where('parent_id', $user->id)->get(['id', 'class_id']);
            $studentIds = $children->pluck('id')->map(fn($v) => (int) $v)->all();
            $classIds = $children->pluck('class_id')->filter()->unique()->map(fn($v) => (int) $v)->all();

            if (!$this->matchesParentScope($campaign, $classIds, $studentIds)) {
                return response()->json(['success' => false, 'message' => 'غير مصرح.'], 403);
            }
        }

        $eventType = $request->input('event_type');
        $buttonRole = $request->input('button_role');

        DB::transaction(function () use ($campaign, $user, $eventType, $buttonRole) {
            if ($eventType === 'impression' && $campaign->frequency === 'once_per_user') {
                $already = InAppMessageEvent::where('in_app_message_id', $campaign->id)
                    ->where('user_id', $user->id)
                    ->where('event_type', 'impression')
                    ->exists();
                if ($already) {
                    return;
                }
            }

            InAppMessageEvent::create([
                'in_app_message_id' => $campaign->id,
                'user_id' => $user->id,
                'event_type' => $eventType,
                'button_role' => $buttonRole,
                'created_at' => now(),
            ]);

            if ($eventType === 'impression') {
                $campaign->increment('impressions_count');
            } elseif ($eventType === 'click') {
                $campaign->increment('clicks_count');
            } elseif ($eventType === 'dismiss') {
                $campaign->increment('dismissals_count');
            }
        });

        return response()->json(['success' => true]);
    }

    private function validateCampaign(Request $request): array
    {
        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'body' => 'nullable|string|max:2000',
            'layout' => 'required|string|in:card,modal,image_only,top_banner',
            'background_color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'text_color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'portrait_image' => 'nullable|image|mimes:jpg,jpeg,png,gif,webp|max:10240',
            'landscape_image' => 'nullable|image|mimes:jpg,jpeg,png,gif,webp|max:10240',
            'portrait_image_url' => 'nullable|string|max:1000',
            'landscape_image_url' => 'nullable|string|max:1000',
            'primary_button_text' => 'nullable|string|max:120',
            'primary_button_color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'primary_button_text_color' => ['nullable', 'string', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'primary_action_type' => 'nullable|string|in:none,route,url,dismiss',
            'primary_action_value' => 'nullable|string|max:1000',
            'secondary_button_text' => 'nullable|string|max:120',
            'secondary_action_type' => 'nullable|string|in:none,route,url,dismiss',
            'secondary_action_value' => 'nullable|string|max:1000',
            'target_type' => 'required|string|in:all_parents,by_class,by_student',
            'class_id' => 'nullable|integer|required_if:target_type,by_class',
            'student_ids' => 'nullable',
            'trigger_event' => 'nullable|string|in:app_open,immediate,dashboard_view',
            'frequency' => 'nullable|string|in:once_per_user,once_per_session,unlimited',
            'priority' => 'nullable|string|in:normal,high',
            'status' => 'nullable|string|in:active,paused,draft',
            'starts_at' => 'nullable|date',
            'ends_at' => 'nullable|date|after_or_equal:starts_at',
        ]);

        if ($validated['target_type'] === 'by_class' && !SchoolClass::whereKey($validated['class_id'])->exists()) {
            abort(response()->json(['success' => false, 'message' => 'الصف المحدد غير موجود.'], 422));
        }

        return $validated;
    }

    private function normalizeStudentIds(Request $request): array
    {
        $raw = $request->input('student_ids');
        if (is_string($raw)) {
            $decoded = json_decode($raw, true);
            $raw = is_array($decoded) ? $decoded : array_filter(explode(',', $raw));
        }
        if (!is_array($raw)) {
            return [];
        }
        $ids = array_values(array_unique(array_filter(array_map('intval', $raw), fn($v) => $v > 0)));
        if (empty($ids)) {
            return [];
        }
        return Student::whereIn('id', $ids)->pluck('id')->map(fn($v) => (int) $v)->all();
    }

    private function handleImageUpload(Request $request, string $field, ?string $fallbackUrl): ?string
    {
        $file = $request->file($field);
        if (!$file) {
            return $fallbackUrl ? trim($fallbackUrl) : null;
        }
        $dest = public_path('uploads/in_app_messages');
        File::ensureDirectoryExists($dest);
        $ext = strtolower($file->getClientOriginalExtension() ?: 'png');
        $filename = Str::uuid() . '.' . $ext;
        $file->move($dest, $filename);
        return url('uploads/in_app_messages/' . $filename);
    }

    private function checkScopePermission(User $user, array $validated): ?string
    {
        $scopedClassIds = PermissionService::getScopedClassIds($user, 'communications');
        if ($scopedClassIds === null) {
            return null;
        }
        if ($validated['target_type'] === 'all_parents') {
            return 'غير مصرح لك بنشر رسائل عامة لجميع أولياء الأمور.';
        }
        if ($validated['target_type'] === 'by_class' && !in_array((int) $validated['class_id'], $scopedClassIds, true)) {
            return 'غير مصرح لك بنشر رسالة لهذا الصف الدراسي.';
        }
        return null;
    }

    private function matchesParentScope(InAppMessage $msg, array $parentClassIds, array $parentStudentIds): bool
    {
        if ($msg->target_type === 'all_parents') {
            return true;
        }
        if ($msg->target_type === 'by_class') {
            return $msg->class_id && in_array((int) $msg->class_id, $parentClassIds, true);
        }
        if ($msg->target_type === 'by_student') {
            $targetedIds = array_map('intval', $msg->student_ids ?? []);
            return !empty(array_intersect($targetedIds, $parentStudentIds));
        }
        return false;
    }

    private function collectTargetedParentIds(InAppMessage $campaign): array
    {
        if ($campaign->target_type === 'all_parents') {
            return User::where('role', 'parent')->pluck('id')->map(fn($v) => (int) $v)->all();
        }
        if ($campaign->target_type === 'by_class' && $campaign->class_id) {
            return Student::where('class_id', $campaign->class_id)
                ->whereNotNull('parent_id')
                ->pluck('parent_id')
                ->unique()
                ->map(fn($v) => (int) $v)
                ->all();
        }
        if ($campaign->target_type === 'by_student' && !empty($campaign->student_ids)) {
            return Student::whereIn('id', $campaign->student_ids)
                ->whereNotNull('parent_id')
                ->pluck('parent_id')
                ->unique()
                ->map(fn($v) => (int) $v)
                ->all();
        }
        return [];
    }

    private function sendViaFirebase(InAppMessage $campaign, string $action, ?string $requestHost = null): array
    {
        $parentIds = $this->collectTargetedParentIds($campaign);
        if (empty($parentIds)) {
            return [
                'firebase_configured' => FcmService::isConfigured(),
                'targeted_parents_count' => 0,
                'targeted_tokens_count' => 0,
                'sent_tokens_count' => 0,
            ];
        }

        $tokens = UserFcmToken::whereIn('user_id', $parentIds)->pluck('fcm_token')->toArray();
        $legacyTokens = User::whereIn('id', $parentIds)
            ->whereNotNull('fcm_token')
            ->where('fcm_token', '!=', '')
            ->pluck('fcm_token')
            ->toArray();
        $tokens = array_values(array_unique(array_filter(array_merge($tokens, $legacyTokens))));

        $clientPayload = $campaign->toClientPayload($requestHost);
        $encoded = json_encode($clientPayload, JSON_UNESCAPED_UNICODE);
        $fcmData = [
            'kind' => 'in_app_message',
            'action' => $action,
            'campaign_id' => (string) $campaign->id,
            'layout' => (string) $campaign->layout,
            'title' => (string) $campaign->title,
            'trigger_event' => (string) $campaign->trigger_event,
            'priority' => (string) $campaign->priority,
        ];
        if (is_string($encoded) && strlen($encoded) <= 3000) {
            $fcmData['payload_json'] = $encoded;
        }

        $sentCount = 0;
        if (FcmService::isConfigured()) {
            foreach ($tokens as $token) {
                if (FcmService::sendDataMessage($token, $fcmData)) {
                    $sentCount++;
                }
            }
        }

        $campaign->update(['last_dispatched_at' => now()]);

        return [
            'firebase_configured' => FcmService::isConfigured(),
            'targeted_parents_count' => count($parentIds),
            'targeted_tokens_count' => count($tokens),
            'sent_tokens_count' => $sentCount,
        ];
    }

    private function serializeAdminCampaign(InAppMessage $msg, ?string $requestHost = null): array
    {
        $impressions = (int) $msg->impressions_count;
        $clicks = (int) $msg->clicks_count;
        $ctr = $impressions > 0 ? round(($clicks / $impressions) * 100, 1) : 0.0;

        $studentNames = [];
        if ($msg->target_type === 'by_student' && !empty($msg->student_ids)) {
            $studentNames = Student::whereIn('id', $msg->student_ids)
                ->get(['id', 'name_ar', 'name_en'])
                ->map(fn($s) => [
                    'id' => $s->id,
                    'name' => $s->name_ar ?: $s->name_en,
                ])->values()->all();
        }

        return array_merge($msg->toClientPayload($requestHost), [
            'class_id' => $msg->class_id,
            'class_name' => $msg->schoolClass
                ? ($msg->schoolClass->name_ar ?: $msg->schoolClass->name_en)
                : null,
            'student_ids' => $msg->student_ids ?? [],
            'students' => $studentNames,
            'status' => $msg->status,
            'impressions_count' => $impressions,
            'clicks_count' => $clicks,
            'dismissals_count' => (int) $msg->dismissals_count,
            'ctr' => $ctr,
            'created_by_name' => $msg->creator?->name,
            'last_dispatched_at' => $msg->last_dispatched_at?->toIso8601String(),
            'created_at' => $msg->created_at?->toIso8601String(),
            'updated_at' => $msg->updated_at?->toIso8601String(),
        ]);
    }
}
