<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

class FcmService
{
    /**
     * Send a push notification to a specific user's FCM token
     */
    public static function sendNotification($fcmToken, $title, $body, array $data = [])
    {
        if (empty($fcmToken)) {
            return false;
        }

        $credentialsPath = storage_path('app/firebase-service-account.json');

        if (!file_exists($credentialsPath)) {
            Log::warning("FCM Warning: Firebase credentials file not found at [{$credentialsPath}]. Push notifications will not be sent.");
            return false;
        }

        try {
            $credentials = json_decode(file_get_contents($credentialsPath), true);
            if (!$credentials || !isset($credentials['project_id'], $credentials['private_key'], $credentials['client_email'])) {
                Log::error("FCM Error: Invalid structure in firebase-service-account.json.");
                return false;
            }

            $projectId = $credentials['project_id'];
            $accessToken = self::getAccessToken($credentials);

            if (!$accessToken) {
                return false;
            }

            $url = "https://fcm.googleapis.com/v1/projects/{$projectId}/messages:send";

            // Prepare custom payload data
            $dataPayload = array_merge([
                'click_action' => 'FLUTTER_NOTIFICATION_CLICK',
            ], $data);

            // Ensure all data values are string types (required by Firebase v1 API)
            foreach ($dataPayload as $key => $value) {
                $dataPayload[$key] = (string)$value;
            }

            $response = Http::withToken($accessToken)
                ->post($url, [
                    'message' => [
                        'token' => $fcmToken,
                        'notification' => [
                            'title' => $title,
                            'body' => $body,
                        ],
                        'android' => [
                            'priority' => 'HIGH',
                            'notification' => [
                                'channel_id' => 'high_importance_channel_v2',
                                'sound' => 'default',
                                'icon' => 'ic_launcher',
                            ],
                        ],
                        'apns' => [
                            'headers' => [
                                'apns-priority' => '10',
                            ],
                            'payload' => [
                                'aps' => [
                                    'alert' => [
                                        'title' => $title,
                                        'body' => $body,
                                    ],
                                    'sound' => 'default',
                                    'badge' => 1,
                                    'content-available' => 1,
                                    'mutable-content' => 1,
                                ],
                            ],
                        ],
                        'data' => $dataPayload,
                    ]
                ]);

            if ($response->successful()) {
                Log::info("FCM Notification sent successfully to token: " . substr($fcmToken, 0, 15) . "...");
                return true;
            }

            $responseBody = $response->body();
            Log::error("FCM Send Error: " . $responseBody);

            // Automatically clean up invalid or unregistered tokens
            if (str_contains($responseBody, 'UNREGISTERED') || str_contains($responseBody, 'INVALID_ARGUMENT') || $response->status() === 404 || $response->status() === 410) {
                Log::info("FCM: Automatically removing invalid token: " . substr($fcmToken, 0, 15) . "...");
                \App\Models\UserFcmToken::where('fcm_token', $fcmToken)->delete();
                \App\Models\User::where('fcm_token', $fcmToken)->update(['fcm_token' => null]);
            }
            return false;

        } catch (\Exception $e) {
            Log::error("FCM Exception: " . $e->getMessage());
            return false;
        }
    }

    /**
     * رسالة صامتة (بيانات فقط، بدون تنبيه ظاهر) لتحديث التطبيق، مثل حذف إشعار.
     */
    public static function sendDataMessage($fcmToken, array $data)
    {
        if (empty($fcmToken)) {
            return false;
        }

        $credentialsPath = storage_path('app/firebase-service-account.json');
        if (!file_exists($credentialsPath)) {
            Log::warning("FCM Warning: Firebase credentials file not found at [{$credentialsPath}].");
            return false;
        }

        try {
            $credentials = json_decode(file_get_contents($credentialsPath), true);
            if (!$credentials || !isset($credentials['project_id'], $credentials['private_key'], $credentials['client_email'])) {
                Log::error("FCM Error: Invalid structure in firebase-service-account.json.");
                return false;
            }

            $accessToken = self::getAccessToken($credentials);
            if (!$accessToken) {
                return false;
            }

            $dataPayload = array_map(fn($v) => (string) $v, $data);

            $response = Http::withToken($accessToken)
                ->post("https://fcm.googleapis.com/v1/projects/{$credentials['project_id']}/messages:send", [
                    'message' => [
                        'token' => $fcmToken,
                        'data' => $dataPayload,
                        'android' => ['priority' => 'HIGH'],
                        'apns' => [
                            'headers' => ['apns-priority' => '5', 'apns-push-type' => 'background'],
                            'payload' => ['aps' => ['content-available' => 1]],
                        ],
                    ],
                ]);

            if ($response->successful()) {
                return true;
            }
            $responseBody = $response->body();
            Log::error("FCM Data Send Error: " . $responseBody);

            if (str_contains($responseBody, 'UNREGISTERED') || str_contains($responseBody, 'INVALID_ARGUMENT') || $response->status() === 404 || $response->status() === 410) {
                \App\Models\UserFcmToken::where('fcm_token', $fcmToken)->delete();
                \App\Models\User::where('fcm_token', $fcmToken)->update(['fcm_token' => null]);
            }
            return false;
        } catch (\Exception $e) {
            Log::error("FCM Data Exception: " . $e->getMessage());
            return false;
        }
    }

    /**
     * Check whether Firebase Service Account credentials are configured on the server.
     */
    public static function isConfigured(): bool
    {
        $credentialsPath = storage_path('app/firebase-service-account.json');
        if (!file_exists($credentialsPath)) {
            return false;
        }
        $credentials = json_decode(file_get_contents($credentialsPath), true);
        return is_array($credentials)
            && isset($credentials['project_id'], $credentials['private_key'], $credentials['client_email']);
    }

    /**
     * Send push notification to all active devices of a user
     */
    public static function sendToUser($user, $title, $body, array $data = [])
    {
        if (!$user) {
            return false;
        }

        $tokens = [];
        try {
            $tokens = \App\Models\UserFcmToken::where('user_id', $user->id)
                ->pluck('fcm_token')
                ->toArray();
        } catch (\Throwable $e) {
            Log::warning("FCM sendToUser query error: " . $e->getMessage());
        }

        // Compatibility fallback
        if ($user->fcm_token && !in_array($user->fcm_token, $tokens)) {
            $tokens[] = $user->fcm_token;
        }

        if (empty($tokens)) {
            return false;
        }

        $success = false;
        foreach ($tokens as $token) {
            $res = self::sendNotification($token, $title, $body, $data);
            if ($res) {
                $success = true;
            }
        }
        return $success;
    }

    /**
     * Get OAuth2 access token for Google Firebase API (cached for performance)
     */
    private static function getAccessToken($credentials)
    {
        return Cache::remember('fcm_access_token', 3000, function () use ($credentials) {
            try {
                $privateKey = $credentials['private_key'];
                $clientEmail = $credentials['client_email'];

                $header = json_encode(['alg' => 'RS256', 'typ' => 'JWT']);
                $now = time();
                $payload = json_encode([
                    'iss' => $clientEmail,
                    'scope' => 'https://www.googleapis.com/auth/firebase.messaging',
                    'aud' => 'https://oauth2.googleapis.com/token',
                    'iat' => $now,
                    'exp' => $now + 3600,
                ]);

                $base64UrlHeader = self::base64UrlEncode($header);
                $base64UrlPayload = self::base64UrlEncode($payload);

                $signatureInput = $base64UrlHeader . "." . $base64UrlPayload;
                
                $signature = '';
                openssl_sign($signatureInput, $signature, $privateKey, OPENSSL_ALGO_SHA256);
                
                $base64UrlSignature = self::base64UrlEncode($signature);
                $jwt = $signatureInput . "." . $base64UrlSignature;

                $response = Http::asForm()->post('https://oauth2.googleapis.com/token', [
                    'grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer',
                    'assertion' => $jwt,
                ]);

                if ($response->successful()) {
                    return $response->json()['access_token'] ?? null;
                }

                Log::error("Google OAuth token request failed: " . $response->body());
                return null;
            } catch (\Exception $e) {
                Log::error("Google OAuth token generation exception: " . $e->getMessage());
                return null;
            }
        });
    }

    private static function base64UrlEncode($data)
    {
        return str_replace(['+', '/', '='], ['-', '_', ''], base64_encode($data));
    }
}
