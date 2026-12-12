<?php

namespace Tests\Support;

use Symfony\Component\Process\Process;

/**
 * Menjalankan N proses PHP terpisah (`php artisan test:concurrent-action`) secara paralel
 * dengan sinkronisasi start barrier berbasis microtime.
 */
class ParallelRunner
{
    /**
     * @param  array<int, array{action: string, payload: array}>  $tasks
     * @return array<int, array<string, mixed>>
     */
    public static function run(array $tasks, float $barrierLeadSeconds = 1.8): array
    {
        $phpBinary = PHP_BINARY;
        $artisanPath = base_path('artisan');
        $startAt = microtime(true) + $barrierLeadSeconds;

        $conn = (string) config('database.default');
        $dbConfig = (array) config("database.connections.{$conn}", []);

        $env = array_merge($_ENV, [
            'APP_ENV' => 'testing',
            'BROADCAST_CONNECTION' => 'null',
            'CACHE_STORE' => (string) config('cache.default', 'database'),
            'DB_CONNECTION' => $conn,
            'DB_HOST' => (string) ($dbConfig['host'] ?? '127.0.0.1'),
            'DB_PORT' => (string) ($dbConfig['port'] ?? '3306'),
            'DB_DATABASE' => (string) ($dbConfig['database'] ?? ''),
            'DB_USERNAME' => (string) ($dbConfig['username'] ?? 'root'),
            'DB_PASSWORD' => (string) ($dbConfig['password'] ?? ''),
            'MAIL_MAILER' => 'array',
            'QUEUE_CONNECTION' => 'sync',
            'SESSION_DRIVER' => 'array',
        ]);

        /** @var array<int, Process> $processes */
        $processes = [];
        foreach ($tasks as $idx => $task) {
            $encodedPayload = base64_encode(json_encode($task['payload']));
            $process = new Process([
                $phpBinary,
                $artisanPath,
                'test:concurrent-action',
                (string) $task['action'],
                $encodedPayload,
                '--start-at=' . sprintf('%.6f', $startAt),
            ], base_path(), $env);
            $process->setTimeout(45);
            $process->start();
            $processes[$idx] = $process;
        }

        $results = [];
        foreach ($processes as $idx => $process) {
            $process->wait();
            $stdout = trim($process->getOutput());
            $stderr = trim($process->getErrorOutput());

            $parsed = null;
            foreach (explode("\n", $stdout) as $line) {
                $trimmed = trim($line);
                if (str_starts_with($trimmed, ConcurrentActionHandler::RESULT_PREFIX)) {
                    $jsonStr = substr($trimmed, strlen(ConcurrentActionHandler::RESULT_PREFIX));
                    $decoded = json_decode($jsonStr, true);
                    if (is_array($decoded)) {
                        $parsed = $decoded;
                    }
                }
            }

            if ($parsed === null) {
                $parsed = [
                    'action' => $tasks[$idx]['action'],
                    'status' => 500,
                    'body' => null,
                    'duration_ms' => 0,
                    'iris_http_calls' => 0,
                    'midtrans_status_calls' => 0,
                    'error' => "Child process failed (exit={$process->getExitCode()}): " . ($stderr !== '' ? $stderr : $stdout),
                ];
            }

            $results[$idx] = $parsed;
        }

        return $results;
    }
}
