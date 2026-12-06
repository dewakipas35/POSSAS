<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Support\Facades\Auth;
use Spatie\Activitylog\Models\Activity;

class AuditTrailController extends Controller
{
    public function index()
    {
        $user = Auth::user();
        $query = Activity::with('causer:id,name,store_id')->latest();

        if ($user && !$user->hasRole('Developer') && !empty($user->store_id)) {
            $query->whereHas('causer', fn ($q) => $q->where('store_id', $user->store_id));
        }

        $logs = $query->limit(100)->get();

        return response()->json($logs);
    }
}
