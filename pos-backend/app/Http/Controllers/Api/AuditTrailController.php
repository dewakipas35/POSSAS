<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Support\Facades\Auth;
use Spatie\Activitylog\Models\Activity;

class AuditTrailController extends Controller
{
    public function index()
    {
        $user = Auth::user();
        if (!$user) {
            abort(401, 'Unauthorized');
        }

        $isDeveloper = $user->hasRole('Developer');
        if (!$isDeveloper && empty($user->store_id)) {
            abort(403, 'Akun Anda tidak terikat dengan toko manapun.');
        }

        $query = Activity::with([
            'causer' => function (MorphTo $morphTo) {
                $morphTo->constrain([
                    User::class => fn ($q) => $q->withTrashed()
                        ->select('id', 'name', 'store_id')
                        ->with('roles'),
                ]);
            },
        ])->latest();

        if (!$isDeveloper) {
            $storeId = $user->store_id;
            $query->whereHasMorph(
                'causer',
                [User::class],
                fn ($q) => $q->withTrashed()->where('store_id', $storeId)
            );
        }

        $logs = $query->limit(100)->get();

        return response()->json($logs);
    }
}
