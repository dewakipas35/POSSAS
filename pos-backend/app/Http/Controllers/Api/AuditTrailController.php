<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Spatie\Activitylog\Models\Activity;

class AuditTrailController extends Controller
{
    public function index()
    {
        // Ambil 50 log aktivitas terakhir
        $logs = Activity::with('causer:id,name')->latest()->get();

        return response()->json($logs);
    }
}
