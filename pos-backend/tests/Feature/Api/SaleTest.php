<?php

namespace Tests\Feature\Api;

use App\Models\CashierSession;
use App\Models\Product;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\Test;
use Tests\TestCase;

class SaleTest extends TestCase
{
    use RefreshDatabase;

    protected User $cashier;
    protected Product $product;
    protected CashierSession $session;

    protected function setUp(): void
    {
        parent::setUp();

        // Persiapan data yang dibutuhkan untuk setiap tes
        $this->seed(\Database\Seeders\RoleSeeder::class);

        // Buat produk dengan stok awal 10
        $this->product = Product::factory()->create(['stock' => 10]);

        // Buat user kasir
        $this->cashier = User::factory()->create();
        $this->cashier->assignRole('Kasir');

        // Buka sesi kasir untuk user tersebut
        $this->session = CashierSession::create([
            'user_id' => $this->cashier->id,
            'opening_balance' => 500000
        ]);
    }

    #[Test]
    public function cashier_can_create_sale_if_stock_is_sufficient(): void
    {
        // 1. Arrange: Siapkan data request (menjual 3 buah)
        $saleData = [
            'products' => [
                ['product_id' => $this->product->id, 'quantity' => 3]
            ]
        ];

        // 2. Act: Lakukan API call sebagai kasir
        $response = $this->actingAs($this->cashier)->postJson('/api/v1/sales', $saleData);

        // 3. Assert: Periksa hasilnya
        $response->assertCreated(); // Pastikan status 201 Created
        $this->assertDatabaseHas('sales', ['cashier_session_id' => $this->session->id]); // Pastikan penjualan tercatat
        $this->assertDatabaseHas('stock_movements', ['movement_type' => 'OUT', 'quantity' => 3]); // Pastikan pergerakan stok tercatat
        $this->assertEquals(7, $this->product->fresh()->stock); // Pastikan stok produk berkurang (10 - 3 = 7)
    }

    #[Test]
    public function cannot_create_sale_if_stock_is_insufficient(): void
    {
        // 1. Arrange: Siapkan data request (mencoba menjual 15 buah, padahal stok hanya 10)
        $saleData = [
            'products' => [
                ['product_id' => $this->product->id, 'quantity' => 15]
            ]
        ];

        // 2. Act
        $response = $this->actingAs($this->cashier)->postJson('/api/v1/sales', $saleData);

        // 3. Assert
        $response->assertStatus(422); // Pastikan mendapat error validasi (422)
        $response->assertJsonValidationErrors('products.0.quantity'); // Pastikan errornya ada di field kuantitas
        $this->assertEquals(10, $this->product->fresh()->stock); // Pastikan stok produk TIDAK berkurang
        $this->assertDatabaseCount('sales', 0); // Pastikan tidak ada data penjualan yang dibuat
    }
}
