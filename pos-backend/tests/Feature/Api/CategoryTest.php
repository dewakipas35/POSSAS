<?php

namespace Tests\Feature\Api;

use App\Models\Category;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;
use PHPUnit\Framework\Attributes\Test; // <-- 1. Tambahkan import ini

class CategoryTest extends TestCase
{
    use RefreshDatabase;

    protected User $user;

    protected function setUp(): void
    {
        parent::setUp();

        // 2. Jalankan RoleSeeder terlebih dahulu
        $this->seed(\Database\Seeders\RoleSeeder::class);

        // Baru buat user dan berikan role
        $this->user = User::factory()->create();
        $this->user->assignRole('Superadmin');
    }

    // 3. Gunakan attribute #[Test] (gaya baru)
    #[Test]
    public function superadmin_can_get_all_categories(): void
    {
        // ... isi test tetap sama ...
        Category::factory()->count(3)->create();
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
