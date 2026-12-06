<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreExpenseCategoryRequest;
use App\Http\Requests\UpdateExpenseCategoryRequest;
use App\Http\Resources\ExpenseCategoryResource;
use App\Models\ExpenseCategory;
use App\Support\StoreBroadcaster;
use Illuminate\Http\Response;
use OpenApi\Annotations as OA;

class ExpenseCategoryController extends Controller
{
    /** @OA\Get(path="/api/v1/expense-categories", summary="Get list of expense categories", tags={"Expense Categories"}, security={{"bearerAuth":{}}}, @OA\Response(response=200, description="Successful operation")) */
    public function index()
    {
        return ExpenseCategoryResource::collection(ExpenseCategory::latest()->get());
    }
    /** @OA\Post(path="/api/v1/expense-categories", summary="Create a new expense category", tags={"Expense Categories"}, security={{"bearerAuth":{}}}, @OA\RequestBody(required=true, @OA\JsonContent(ref="#/components/schemas/ExpenseCategory")), @OA\Response(response=201, description="Category created successfully")) */
    public function store(StoreExpenseCategoryRequest $request)
    {
        $category = ExpenseCategory::create($request->validated());

        StoreBroadcaster::dispatch(
            $category->store_id,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'expense_categories',
            'created',
            $category->id
        );

        return (new ExpenseCategoryResource($category))->response()->setStatusCode(Response::HTTP_CREATED);
    }
    /** @OA\Get(path="/api/v1/expense-categories/{id}", summary="Get a single expense category", tags={"Expense Categories"}, security={{"bearerAuth":{}}}, @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")), @OA\Response(response=200, description="Successful operation"), @OA\Response(response=404, description="Category not found")) */
    public function show(ExpenseCategory $expenseCategory)
    {
        return new ExpenseCategoryResource($expenseCategory);
    }
    /** @OA\Put(path="/api/v1/expense-categories/{id}", summary="Update an existing expense category", tags={"Expense Categories"}, security={{"bearerAuth":{}}}, @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")), @OA\RequestBody(required=true, @OA\JsonContent(ref="#/components/schemas/ExpenseCategory")), @OA\Response(response=200, description="Category updated successfully")) */
    public function update(UpdateExpenseCategoryRequest $request, ExpenseCategory $expenseCategory)
    {
        $expenseCategory->update($request->validated());

        StoreBroadcaster::dispatch(
            $expenseCategory->store_id,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'expense_categories',
            'updated',
            $expenseCategory->id
        );

        return new ExpenseCategoryResource($expenseCategory);
    }
    /** @OA\Delete(path="/api/v1/expense-categories/{id}", summary="Delete an expense category", tags={"Expense Categories"}, security={{"bearerAuth":{}}}, @OA\Parameter(name="id", in="path", required=true, @OA\Schema(type="integer")), @OA\Response(response=204, description="Category deleted successfully")) */
    public function destroy(ExpenseCategory $expenseCategory)
    {
        if ($expenseCategory->expenses()->exists()) {
            return response()->json(['message' => 'Kategori biaya tidak bisa dihapus karena masih memiliki riwayat pengeluaran.'], 422);
        }

        $storeId = $expenseCategory->store_id;
        $categoryId = $expenseCategory->id;
        $expenseCategory->delete();

        StoreBroadcaster::dispatch(
            $storeId,
            StoreBroadcaster::EVENT_FINANCE_UPDATED,
            'expense_categories',
            'deleted',
            $categoryId
        );

        return response()->noContent();
    }
}
