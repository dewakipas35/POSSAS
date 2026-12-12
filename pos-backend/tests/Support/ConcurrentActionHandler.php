<?php

namespace Tests\Support;

use App\Models\User;
use Illuminate\Contracts\Http\Kernel as HttpKernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;

/**
 * Menjalankan satu aksi HTTP nyata lewat Laravel HTTP Kernel internal
 * di dalam proses PHP terpisah untuk pengujian konkurensi MySQL.
 */
class ConcurrentActionHandler
{
    public const RESULT_PREFIX = '__CONCURRENT_RESULT__:';

    public static function execute(string $action, array $payload, float $startAt = 0.0): array
    {
        $irisHttpCalls = 0;
        $midtransStatusCalls = 0;

        // Terapkan config tambahan bila diminta test (mis. midtrans.server_key)
        if (!empty($payload['config']) && is_array($payload['config'])) {
            config($payload['config']);
        }

        // Konfigurasi Http::fake() khusus di dalam child process sesuai skenario
        $fakeMode = $payload['http_fake_mode'] ?? null;
        if ($fakeMode === 'midtrans_settlement') {
            $orderId = (string) ($payload['fake_order_id'] ?? '');
            $grossStr = (string) ($payload['fake_gross_amount'] ?? '0.00');
            $txId = (string) ($payload['fake_transaction_id'] ?? 'TRX-FAKE-001');

            Http::fake([
                "https://api.sandbox.midtrans.com/v2/{$orderId}/status" => function () use (&$midtransStatusCalls, $orderId, $grossStr, $txId) {
                    $midtransStatusCalls++;
                    return Http::response([
                        'status_code' => '200',
                        'order_id' => $orderId,
                        'gross_amount' => $grossStr,
                        'transaction_status' => 'settlement',
                        'transaction_id' => $txId,
                        'payment_type' => 'qris',
                    ], 200);
                },
            ]);
        } elseif ($fakeMode === 'midtrans_cancel_ok') {
            $orderId = (string) ($payload['fake_order_id'] ?? '');
            Http::fake([
                "https://api.sandbox.midtrans.com/v2/{$orderId}/cancel" => Http::response([
                    'status_code' => '200',
                    'order_id' => $orderId,
                    'transaction_status' => 'cancel',
                ], 200),
            ]);
        } elseif ($fakeMode === 'iris_queued') {
            $refNo = (string) ($payload['fake_iris_ref'] ?? 'IRIS-CONC-REF-001');
            Http::fake([
                'https://app.sandbox.midtrans.com/iris/api/v1/payouts' => function () use (&$irisHttpCalls, $refNo) {
                    $irisHttpCalls++;
                    // Sedikit jeda jaringan realistis agar proses paralel benar-benar bersaing di window HTTP
                    usleep(50000);
                    return Http::response([
                        'payouts' => [
                            [
                                'status' => 'queued',
                                'reference_no' => $refNo,
                            ],
                        ],
                    ], 201);
                },
            ]);
        }

        // Resolve autentikasi Bearer Sanctum nyata (bila user_id disediakan)
        $headers = [
            'HTTP_ACCEPT' => 'application/json',
            'CONTENT_TYPE' => 'application/json',
        ];
        if (!empty($payload['bearer_token'])) {
            $headers['HTTP_AUTHORIZATION'] = 'Bearer ' . $payload['bearer_token'];
        } elseif (!empty($payload['user_id'])) {
            $user = User::withoutGlobalScopes()->find((int) $payload['user_id']);
            if ($user) {
                $token = $user->createToken('concurrent_test_token')->plainTextToken;
                $headers['HTTP_AUTHORIZATION'] = 'Bearer ' . $token;
            }
        }

        $method = strtoupper((string) ($payload['method'] ?? 'POST'));
        $uri = (string) ($payload['uri'] ?? '/api/v1/sales');
        $body = $payload['body'] ?? [];

        // Sinkronisasi start barrier agar semua proses menembak HTTP kernel secara bersamaan
        if ($startAt > 0.0) {
            while (microtime(true) < $startAt) {
                $remainingUs = (int) (($startAt - microtime(true)) * 1_000_000);
                if ($remainingUs > 2000) {
                    usleep(min($remainingUs - 1000, 10000));
                }
            }
        }

        $t0 = microtime(true);
        try {
            $server = array_merge([
                'REMOTE_ADDR' => (string) ($payload['ip'] ?? '127.0.0.1'),
            ], $headers);

            $request = Request::create(
                $uri,
                $method,
                [],
                [],
                [],
                $server,
                json_encode($body)
            );

            /** @var HttpKernel $kernel */
            $kernel = app(HttpKernel::class);
            $response = $kernel->handle($request);
            $status = $response->getStatusCode();
            $rawContent = (string) $response->getContent();
            $kernel->terminate($request, $response);

            $decoded = json_decode($rawContent, true);
            $shortBody = is_array($decoded)
                ? [
                    'message' => $decoded['message'] ?? null,
                    'status' => $decoded['status'] ?? ($decoded['data']['status'] ?? ($decoded['data']['payment_status'] ?? null)),
                    'id' => $decoded['data']['id'] ?? null,
                    'requires_otp' => $decoded['requires_otp'] ?? null,
                    'errors' => $decoded['errors'] ?? null,
                ]
                : mb_substr($rawContent, 0, 200);

            return [
                'action' => $action,
                'status' => $status,
                'body' => $shortBody,
                'duration_ms' => round((microtime(true) - $t0) * 1000, 2),
                'iris_http_calls' => $irisHttpCalls,
                'midtrans_status_calls' => $midtransStatusCalls,
                'error' => null,
            ];
        } catch (\Throwable $e) {
            return [
                'action' => $action,
                'status' => 500,
                'body' => null,
                'duration_ms' => round((microtime(true) - $t0) * 1000, 2),
                'iris_http_calls' => $irisHttpCalls,
                'midtrans_status_calls' => $midtransStatusCalls,
                'error' => get_class($e) . ': ' . $e->getMessage(),
            ];
        }
    }
}
