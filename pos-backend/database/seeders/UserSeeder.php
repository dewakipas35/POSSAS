<?php

namespace Database\Seeders;

use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Role;

class UserSeeder extends Seeder
{
    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $role = Role::firstOrCreate(['name' => 'Superadmin', 'guard_name' => 'web']);

        $user = User::firstOrCreate(
            ['email' => 'SuperAdmin@gmail.com'],
            [
                'name' => 'SuperAdmin',
                'password' => Hash::make('Super1234'), // ganti!
            ]
        );
        $user->assignRole($role);

        $roleKasir = Role::firstOrCreate(['name' => 'Kasir', 'guard_name' => 'web']);
        $kasir = User::firstOrCreate(
            ['email' => 'kasir@gmail.com'],
            [
                'name' => 'Kasir',
                'password' => Hash::make('password123'),
            ]
        );
        $kasir->assignRole($roleKasir);
    }
}