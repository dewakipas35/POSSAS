<?php

namespace App\Support;

use App\Models\User;

class PasswordPolicy
{
    public const MIN_LENGTH_PRIVILEGED = 8;
    public const MIN_LENGTH_DEFAULT = 6;

    /**
     * Role istimewa yang wajib memakai kata sandi minimal 8 karakter.
     */
    public const PRIVILEGED_ROLES = ['superadmin', 'developer'];

    /**
     * Tentukan panjang minimal kata sandi berdasarkan daftar nama role.
     *
     * @param  array<int, mixed>  $roles
     */
    public static function minLengthFor(array $roles): int
    {
        foreach ($roles as $role) {
            if (is_object($role)) {
                $rawName = $role->name ?? '';
                $name = is_scalar($rawName) ? (string) $rawName : '';
            } elseif (is_scalar($role)) {
                $name = (string) $role;
            } else {
                continue;
            }

            if (in_array(strtolower(trim($name)), self::PRIVILEGED_ROLES, true)) {
                return self::MIN_LENGTH_PRIVILEGED;
            }
        }

        return self::MIN_LENGTH_DEFAULT;
    }

    /**
     * Tentukan panjang minimal kata sandi untuk model User tertentu.
     */
    public static function minLengthForUser(?User $user): int
    {
        if (!$user) {
            return self::MIN_LENGTH_DEFAULT;
        }

        return self::minLengthFor($user->getRoleNames()->all());
    }
}
