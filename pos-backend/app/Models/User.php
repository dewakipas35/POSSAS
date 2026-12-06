<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens; // <-- PASTIKAN BARIS INI ADA
use Spatie\Permission\Traits\HasRoles;
use Spatie\Activitylog\Traits\LogsActivity;
use Spatie\Activitylog\LogOptions;
use OpenApi\Annotations as OA;
use Filament\Models\Contracts\FilamentUser;
use Filament\Panel;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * @OA\Schema(
 * schema="User",
 * type="object",
 * title="User",
 * @OA\Property(property="id", type="integer", readOnly=true, example=1),
 * @OA\Property(property="name", type="string", example="Kasir Tono"),
 * @OA\Property(property="email", type="string", format="email", example="kasir.tono@example.com"),
 * @OA\Property(
 * property="roles",
 * type="array",
 * @OA\Items(type="string"),
 * example={"Kasir"}
 * )
 * )
 * @mixin \Spatie\Permission\Traits\HasRoles
 */
class User extends Authenticatable
{
    /**
     * The "booted" method of the model.
     */
    use HasApiTokens, HasFactory, Notifiable, HasRoles, LogsActivity, SoftDeletes;

    /**
     * The attributes that are mass assignable.
     *
     * @var array<int, string>
     */

    public function canAccessPanel(Panel $panel): bool
    {
        return $this->hasRole('SuperAdmin'); // pastikan nama role konsisten
    }
    protected $fillable = [
        'store_id',
        'name',
        'username',
        'email',
        'phone',
        'password',
    ];

    public function store()
    {
        return $this->belongsTo(Store::class);
    }

    /**
     * The attributes that should be hidden for serialization.
     *
     * @var array<int, string>
     */
    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $appends = ['role'];

    public function getRoleAttribute()
    {
        return $this->roles->first()?->name;
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'password' => 'hashed',
        ];
    }
    public function cashierSessions()
    {
        return $this->hasMany(CashierSession::class);
    }
    public function stockAdjustments()
    {
        return $this->hasMany(StockAdjustment::class);
    }
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['name', 'email'])
            ->setDescriptionForEvent(fn(string $eventName) => "User ini telah di-{$eventName}")
            ->useLogName('User');
    }
    public function capitalDeposits()
    {
        return $this->hasMany(CapitalDeposit::class);
    }
}