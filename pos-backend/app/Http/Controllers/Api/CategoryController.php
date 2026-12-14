<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreCategoryRequest;
use App\Http\Requests\UpdateCategoryRequest;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;
use OpenApi\Annotations as OA;

class CategoryController extends Controller
{
    /**
     * @OA\Get(
     * path="/api/v1/categories",
     * summary="Get list of categories",
     * tags={"Categories"},
     * security={{"bearerAuth":{}}},
     * @OA\Response(response=200, description="Successful operation")
     * )
     */
    public function index()
    {
        return CategoryResource::collection(Category::latest()->get());
    }
    /**
     * @OA\Post(
     * path="/api/v1/categories",
     * summary="Create a new category",
     * tags={"Categories"},
     * security={{"bearerAuth":{}}},
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(ref="#/components/schemas/Category")
     * ),
     * @OA\Response(response=201, description="Category created successfully")
     * )
     */
    public function store(StoreCategoryRequest $request)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint kategori hanya tersedia untuk akun toko.');
        }

        $category = Category::create($request->validated());

        StoreBroadcaster::dispatch(
            $category->store_id,
            StoreBroadcaster::EVENT_CATEGORY_UPDATED,
            'categories',
            'created',
            $category->id
        );

        return (new CategoryResource($category))->response()->setStatusCode(Response::HTTP_CREATED);
    }
    /**
     * @OA\Get(
     * path="/api/v1/categories/{id}",
     * summary="Get a single category",
     * tags={"Categories"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\Response(response=200, description="Successful operation"),
     * @OA\Response(response=404, description="Category not found")
     * )
     */
    public function show(Category $category)
    {
        return new CategoryResource($category);
    }
    /**
     * @OA\Put(
     * path="/api/v1/categories/{id}",
     * summary="Update an existing category",
     * tags={"Categories"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\RequestBody(
     * required=true,
     * @OA\JsonContent(ref="#/components/schemas/Category")
     * ),
     * @OA\Response(response=200, description="Category updated successfully")
     * )
     */
    public function update(UpdateCategoryRequest $request, Category $category)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint kategori hanya tersedia untuk akun toko.');
        }

        $category->update($request->validated());

        StoreBroadcaster::dispatch(
            $category->store_id,
            StoreBroadcaster::EVENT_CATEGORY_UPDATED,
            'categories',
            'updated',
            $category->id
        );

        return new CategoryResource($category);
    }
    /**
     * @OA\Delete(
     * path="/api/v1/categories/{id}",
     * summary="Delete a category",
     * tags={"Categories"},
     * security={{"bearerAuth":{}}},
     * @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")),
     * @OA\Response(response=204, description="Category deleted successfully")
     * )
     */
    public function destroy(Request $request, Category $category)
    {
        if (empty($request->user()?->store_id)) {
            abort(403, 'Endpoint kategori hanya tersedia untuk akun toko.');
        }

        $result = DB::transaction(function () use ($category) {
            $locked = Category::lockForUpdate()->findOrFail($category->id);

            if ($locked->products()->exists()) {
                return ['error' => 'Kategori tidak bisa dihapus karena masih digunakan oleh produk.'];
            }

            $storeId = $locked->store_id;
            $categoryId = $locked->id;
            $locked->delete();

            return ['store_id' => $storeId, 'category_id' => $categoryId];
        });

        if (isset($result['error'])) {
            return response()->json(['message' => $result['error']], 422);
        }

        StoreBroadcaster::dispatch(
            $result['store_id'],
            StoreBroadcaster::EVENT_CATEGORY_UPDATED,
            'categories',
            'deleted',
            $result['category_id']
        );

        return response()->noContent();
    }
}
