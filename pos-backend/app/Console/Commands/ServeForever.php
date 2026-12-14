<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

class ServeForever extends Command
{
    protected $signature = 'serve:forever {--port=8000}';
    protected $description = 'Start development server without time limit';

    public function handle()
    {
        set_time_limit(0);
        ini_set('max_execution_time', '0');

        $rawPort = $this->option('port');
        $port = ($rawPort !== null && $rawPort !== '') ? (int) $rawPort : 8000;
        if ($port < 1 || $port > 65535) {
            $this->error("Port tidak valid ({$rawPort}). Gunakan nilai antara 1 hingga 65535.");
            return self::FAILURE;
        }

        $host = '127.0.0.1';

        $this->info("Server running on http://{$host}:{$port}");
        $this->info("Press Ctrl+C to stop.");

        $command = escapeshellarg(PHP_BINARY) . " -d max_execution_time=0 -S {$host}:{$port} -t " . 
            escapeshellarg(public_path()) . ' ' . 
            escapeshellarg(base_path('server.php'));

        if (strtoupper(substr(PHP_OS, 0, 3)) === 'WIN') {
            pclose(popen('start /B "" ' . $command, 'r'));
            // Keep parent alive
            while (true) {
                sleep(60);
            }
        } else {
            passthru($command);
        }
    }
}
