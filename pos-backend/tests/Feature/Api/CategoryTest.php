<?php

namespace Tests\Feature\Api;

use App\Models\Category;
use App\Models\Store;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use PHPUnit\Framework\Attributes\Test; // <-- 1. Tambahkan import ini

class CategoryTest extends TestCase
{
    use RefreshDatabase;

    protected Store $store;
    protected User $user;

    protected function setUp(): void
    {
        parent::setUp();

        // 2. Jalankan RoleSeeder terlebih dahulu
        $this->seed(\Database\Seeders\RoleSeeder::class);

        $this->store = Store::create([
            'name' => 'Toko Category Test',
            'slug' => 'toko-category-test',
            'code' => 'CATT01',
            'status' => 'active',
        ]);

        // Baru buat user dan berikan role
        $this->user = User::factory()->create(['store_id' => $this->store->id]);
        $this->user->assignRole('Superadmin');
    }

    // 3. Gunakan attribute #[Test] (gaya baru)
    #[Test]
    public function superadmin_can_get_all_categories(): void
    {
        // ... isi test tetap sama ...
        Category::factory()->count(3)->create(['store_id' => $this->store->id]);
        $response = $this->actingAs($this->user)->getJson('/api/v1/categories');
        $response->assertOk();
        $response->assertJsonCount(3, 'data');
    }

    // 4. Gunakan attribute #[Test] (gaya baru)
    #[Test]
    public function superadmin_can_create_a_category(): void
    {
        // ... isi test tetap sama ...
        $categoryData = [
            'name' => 'Minuman Baru',
            'description' => 'Deskripsi minuman baru.'
        ];
        $response = $this->actingAs($this->user)->postJson('/api/v1/categories', $categoryData);
        $response->assertCreated();
        $response->assertJsonFragment(['name' => 'Minuman Baru']);
        $this->assertDatabaseHas('categories', ['name' => 'Minuman Baru']);
    }
}
