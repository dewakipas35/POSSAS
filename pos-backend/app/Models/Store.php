<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class Store extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'code',
        'slug',
        'address',
        'phone',
        'logo',
        'payout_bank_name',
        'payout_account_number',
        'payout_account_holder',
        'tax_rate_percent',
        'receipt_footer',
        'status',
    ];

    public function users()
    {
        return $this->hasMany(User::class);
    }

    public function products()
    {
        return $this->hasMany(Product::class);
    }

    public function categories()
    {
        return $this->hasMany(Category::class);
    }

    public function sales()
    {
        return $this->hasMany(Sale::class);
    }

    public function accounts()
    {
        return $this->hasMany(Account::class);
    }

    public function expenses()
    {
        return $this->hasMany(Expense::class);
    }

    public function cashierSessions()
    {
        return $this->hasMany(CashierSession::class);
    }
}
