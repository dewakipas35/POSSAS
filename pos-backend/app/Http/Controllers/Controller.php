<?php

namespace App\Http\Controllers;

use OpenApi\Annotations as OA; // <-- Tambahkan ini

/**
 * @OA\Info(
 * version="1.0.0",
 * title="API Dokumentasi untuk POS Backend",
 * description="Dokumentasi lengkap untuk backend sistem Point of Sale"
 * )
 * @OA\SecurityScheme(
 * securityScheme="bearerAuth",
 * type="http",
 * scheme="bearer"
 * )
 */
abstract class Controller
{
    // ...
}
