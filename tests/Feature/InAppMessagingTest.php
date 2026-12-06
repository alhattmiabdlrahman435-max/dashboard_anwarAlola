<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\InAppMessage;
use App\Models\SchoolClass;
use App\Models\Student;
use App\Models\User;
use App\Models\UserFcmToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class InAppMessagingTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;
    private User $parentA;
    private User $parentB;
    private SchoolClass $classA;
    private SchoolClass $classB;
    private Student $studentA;
    private Student $studentB;

    protected function setUp(): void
    {
        parent::setUp();

        AcademicYear::firstOrCreate(
            ['name' => '2026-2027'],
            [
                'start_date' => '2026-09-01',
                'end_date' => '2027-06-30',
                'is_current' => true,
                'status' => 'active',
            ]
        );

        $this->admin = User::create([
            'name' => 'Admin Test',
            'role' => 'admin',
            'username' => 'admin_test',
            'phone' => '777000001',
            'password' => Hash::make('password'),
        ]);

        $this->parentA = User::create([
            'name' => 'Parent A',
            'role' => 'parent',
            'username' => 'parent_a',
            'phone' => '777000002',
            'password' => Hash::make('password'),
            'fcm_token' => 'fcm-token-parent-a',
        ]);

        $this->parentB = User::create([
            'name' => 'Parent B',
            'role' => 'parent',
            'username' => 'parent_b',
            'phone' => '777000003',
            'password' => Hash::make('password'),
        ]);

        UserFcmToken::create([
            'user_id' => $this->parentB->id,
            'fcm_token' => 'fcm-token-parent-b',
            'device_name' => 'Android',
        ]);

        $this->classA = SchoolClass::create([
            'grade_ar' => 'الأول',
            'grade_en' => 'Grade 1',
            'section_ar' => 'أ',
            'section_en' => 'A',
        ]);

        $this->classB = SchoolClass::create([
            'grade_ar' => 'الثاني',
            'grade_en' => 'Grade 2',
            'section_ar' => 'ب',
            'section_en' => 'B',
        ]);

        $this->studentA = Student::create([
            'name_ar' => 'أحمد علي',
            'name_en' => 'Ahmed Ali',
            'student_code' => 'ST-A1',
            'parent_id' => $this->parentA->id,
            'class_id' => $this->classA->id,
        ]);

        $this->studentB = Student::create([
            'name_ar' => 'سارة محمد',
            'name_en' => 'Sara Mohammed',
            'student_code' => 'ST-B1',
            'parent_id' => $this->parentB->id,
            'class_id' => $this->classB->id,
        ]);
    }

    public function test_admin_can_create_list_update_toggle_and_delete_campaigns(): void
    {
        $response = $this->actingAs($this->admin)->postJson('/api/in-app-messages', [
            'title' => 'تحديث الرسوم المدرسية',
            'body' => 'يرجى مراجعة صفحة الرسوم للاطلاع على الدفعة الجديدة',
            'layout' => 'card',
            'background_color' => '#FFFFFF',
            'text_color' => '#111827',
            'portrait_image_url' => 'https://example.com/banner.png',
            'use_same_image' => true,
            'primary_button_text' => 'فتح الرسوم',
            'primary_button_color' => '#1A73E8',
            'primary_button_text_color' => '#FFFFFF',
            'primary_action_type' => 'route',
            'primary_action_value' => '/fees',
            'target_type' => 'all_parents',
            'trigger_event' => 'app_open',
            'frequency' => 'once_per_user',
            'priority' => 'high',
            'status' => 'active',
            'dispatch_now' => false,
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('success', true)
            ->assertJsonPath('campaign.layout', 'card')
            ->assertJsonPath('campaign.primary_action_value', '/fees');

        $id = $response->json('campaign.id');

        $this->actingAs($this->admin)->getJson('/api/in-app-messages')
            ->assertOk()
            ->assertJsonPath('stats.total', 1)
            ->assertJsonPath('stats.active', 1);

        $this->actingAs($this->admin)->putJson("/api/in-app-messages/{$id}", [
            'title' => 'تنبيه محدث',
            'body' => 'نص محدث',
            'layout' => 'top_banner',
            'target_type' => 'by_class',
            'class_id' => $this->classA->id,
        ])->assertOk()
          ->assertJsonPath('campaign.layout', 'top_banner')
          ->assertJsonPath('campaign.class_id', $this->classA->id);

        $this->actingAs($this->admin)->postJson("/api/in-app-messages/{$id}/toggle-status")
            ->assertOk()
            ->assertJsonPath('campaign.status', 'paused');

        $this->actingAs($this->admin)->deleteJson("/api/in-app-messages/{$id}")
            ->assertOk();

        $this->assertDatabaseMissing('in_app_messages', ['id' => $id]);
    }

    public function test_targeting_schedule_and_once_per_user_frequency_for_parents(): void
    {
        // Active for class A only
        $classACampaign = InAppMessage::create([
            'title' => 'إعلان للصف الأول',
            'body' => 'خاص بطلاب الصف الأول',
            'layout' => 'modal',
            'target_type' => 'by_class',
            'class_id' => $this->classA->id,
            'frequency' => 'once_per_user',
            'status' => 'active',
        ]);

        // Active for student B only
        $studentBCampaign = InAppMessage::create([
            'title' => 'إشعار خاص للطالبة سارة',
            'layout' => 'image_only',
            'portrait_image_url' => 'https://example.com/sara.png',
            'target_type' => 'by_student',
            'student_ids' => [$this->studentB->id],
            'frequency' => 'unlimited',
            'status' => 'active',
        ]);

        // Expired campaign (must not appear)
        InAppMessage::create([
            'title' => 'حملة منتهية',
            'layout' => 'top_banner',
            'target_type' => 'all_parents',
            'status' => 'active',
            'ends_at' => now()->subDay(),
        ]);

        // Paused campaign (must not appear)
        InAppMessage::create([
            'title' => 'حملة متوقفة',
            'layout' => 'card',
            'target_type' => 'all_parents',
            'status' => 'paused',
        ]);

        // Parent A sees only Class A campaign
        $resA = $this->actingAs($this->parentA)->getJson('/api/in-app-messages/active')->assertOk();
        $this->assertCount(1, $resA->json('campaigns'));
        $this->assertEquals($classACampaign->id, $resA->json('campaigns.0.id'));

        // Parent B sees only Student B campaign
        $resB = $this->actingAs($this->parentB)->getJson('/api/in-app-messages/active')->assertOk();
        $this->assertCount(1, $resB->json('campaigns'));
        $this->assertEquals($studentBCampaign->id, $resB->json('campaigns.0.id'));

        // Parent B cannot log events for Class A campaign
        $this->actingAs($this->parentB)->postJson("/api/in-app-messages/{$classACampaign->id}/event", [
            'event_type' => 'impression',
        ])->assertStatus(403);

        // Parent A logs impression + click -> counters increment & once_per_user hides it afterward
        $this->actingAs($this->parentA)->postJson("/api/in-app-messages/{$classACampaign->id}/event", [
            'event_type' => 'impression',
        ])->assertOk();
        $this->actingAs($this->parentA)->postJson("/api/in-app-messages/{$classACampaign->id}/event", [
            'event_type' => 'impression', // duplicate impression must not double count for once_per_user
        ])->assertOk();
        $this->actingAs($this->parentA)->postJson("/api/in-app-messages/{$classACampaign->id}/event", [
            'event_type' => 'click',
            'button_role' => 'primary',
        ])->assertOk();

        $classACampaign->refresh();
        $this->assertEquals(1, $classACampaign->impressions_count);
        $this->assertEquals(1, $classACampaign->clicks_count);

        // Now Parent A should no longer see the once_per_user campaign
        $resA2 = $this->actingAs($this->parentA)->getJson('/api/in-app-messages/active')->assertOk();
        $this->assertCount(0, $resA2->json('campaigns'));
    }

    public function test_firebase_fcm_data_dispatch_and_image_upload(): void
    {
        $credentialsPath = storage_path('app/firebase-service-account.json');
        $hadRealCredentials = file_exists($credentialsPath);
        $originalCredentials = $hadRealCredentials ? file_get_contents($credentialsPath) : null;

        // Generate a temporary RSA keypair so FcmService signs JWT cleanly in test without touching real keys
        $res = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($res, $privateKey);
        File::ensureDirectoryExists(dirname($credentialsPath));
        file_put_contents($credentialsPath, json_encode([
            'project_id' => 'anwaralola-test',
            'private_key' => $privateKey,
            'client_email' => 'firebase-adminsdk@anwaralola-test.iam.gserviceaccount.com',
        ]));

        Cache::forget('fcm_access_token');

        Http::fake([
            'oauth2.googleapis.com/token' => Http::response(['access_token' => 'mock-oauth-token'], 200),
            'fcm.googleapis.com/v1/projects/anwaralola-test/messages:send' => Http::response(['name' => 'projects/anwaralola-test/messages/1'], 200),
        ]);

        try {
            $image = UploadedFile::fake()->image('campaign.png', 600, 400);

            $createRes = $this->actingAs($this->admin)->post('/api/in-app-messages', [
                'title' => 'إعلان عبر Firebase',
                'body' => 'اختبار الإرسال الفوري',
                'layout' => 'card',
                'target_type' => 'all_parents',
                'portrait_image' => $image,
                'use_same_image' => '1',
                'dispatch_now' => '1',
            ], ['Accept' => 'application/json']);

            $createRes->assertStatus(201)
                ->assertJsonPath('dispatch.firebase_configured', true)
                ->assertJsonPath('dispatch.targeted_tokens_count', 2)
                ->assertJsonPath('dispatch.sent_tokens_count', 2);

            Http::assertSent(function ($request) {
                if (!str_contains($request->url(), 'fcm.googleapis.com/v1/projects/anwaralola-test/messages:send')) {
                    return false;
                }
                $data = $request->data()['message']['data'] ?? [];
                return ($data['kind'] ?? null) === 'in_app_message'
                    && ($data['layout'] ?? null) === 'card'
                    && ($data['title'] ?? null) === 'إعلان عبر Firebase';
            });

            // Clean up uploaded test image
            $uploadedUrl = $createRes->json('campaign.portrait_image_url');
            if ($uploadedUrl && str_contains($uploadedUrl, '/uploads/in_app_messages/')) {
                $relPath = 'uploads/in_app_messages/' . basename($uploadedUrl);
                @unlink(public_path($relPath));
            }
        } finally {
            Cache::forget('fcm_access_token');
            if ($hadRealCredentials && $originalCredentials !== null) {
                file_put_contents($credentialsPath, $originalCredentials);
            } else {
                @unlink($credentialsPath);
            }
        }
    }
}
