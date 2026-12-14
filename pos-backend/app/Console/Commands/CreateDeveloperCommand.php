<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Support\PasswordPolicy;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Role;

class CreateDeveloperCommand extends Command
{
    protected $signature = 'app:create-developer
        {email : Alamat email akun Developer}
        {name : Nama lengkap akun Developer}';

    protected $description = 'Buat akun Developer awal secara aman dengan password interaktif (mengikuti PasswordPolicy).';

    public function handle(): int
    {
        $email = strtolower(trim((string) $this->argument('email')));
        $name = trim((string) $this->argument('name'));

        if ($email === '' || filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            $this->error('Alamat email tidak valid.');
            return self::FAILURE;
        }

        if ($name === '' || mb_strlen($name) > 255) {
            $this->error('Nama Developer wajib diisi (maksimal 255 karakter).');
            return self::FAILURE;
        }

        $exists = User::withoutGlobalScopes()
            ->withTrashed()
            ->whereRaw('LOWER(email) = ?', [$email])
            ->exists();

        if ($exists) {
            $this->error("Email '{$email}' sudah terdaftar (termasuk akun yang dihapus/soft-deleted). Gunakan email lain.");
            return self::FAILURE;
        }

        $minLength = PasswordPolicy::minLengthFor(['Developer']);
        $password = (string) $this->secret("Masukkan password Developer (minimal {$minLength} karakter)");

        if (mb_strlen($password) < $minLength) {
            $this->error("Password terlalu pendek. Akun Developer wajib menggunakan minimal {$minLength} karakter (PasswordPolicy).");
            return self::FAILURE;
        }

        $confirm = (string) $this->secret('Konfirmasi password Developer');
        if ($password !== $confirm) {
            $this->error('Konfirmasi password tidak cocok.');
            return self::FAILURE;
        }

        $user = DB::transaction(function () use ($email, $name, $password) {
            $developerRole = Role::firstOrCreate([
                'name' => 'Developer',
                'guard_name' => 'web',
            ]);

            $user = User::withoutGlobalScopes()->create([
                'name' => $name,
                'email' => $email,
                'password' => Hash::make($password),
                'store_id' => null,
            ]);

            $user->email_verified_at = now();
            $user->save();
            $user->assignRole($developerRole);

            return $user;
        });

        $this->info("Akun Developer berhasil dibuat: #{$user->id} ({$user->name} <{$user->email}>).");

        return self::SUCCESS;
    }
}
