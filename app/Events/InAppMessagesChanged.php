<?php

namespace App\Events;

use Illuminate\Broadcasting\Channel;
use Illuminate\Contracts\Broadcasting\ShouldBroadcastNow;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * يُبث عبر WebSocket (Reverb) عند إنشاء حملة In-App Messaging أو تحديثها أو تفعيلها أو حذفها.
 */
class InAppMessagesChanged implements ShouldBroadcastNow
{
    use Dispatchable;

    public function __construct(
        public string $action, // created | updated | dispatched | status_changed | deleted
        public int $campaignId,
    ) {}

    public function broadcastOn(): array
    {
        return [new Channel('public-in-app-messages')];
    }

    public function broadcastAs(): string
    {
        return 'in_app_messages_changed';
    }

    public function broadcastWith(): array
    {
        return [
            'action' => $this->action,
            'id' => $this->campaignId,
        ];
    }

    public static function safeDispatch(string $action, int $id): void
    {
        try {
            broadcast(new self($action, $id));
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::warning("Reverb broadcast failed (in-app {$action} #{$id}): " . $e->getMessage());
        }
    }
}
