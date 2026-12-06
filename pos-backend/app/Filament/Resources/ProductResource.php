<?php

namespace App\Filament\Resources;

use App\Filament\Resources\ProductResource\Pages;
use App\Models\Product;
use App\Models\Category;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Tables;
use Filament\Tables\Table;
use Filament\Resources\Resource;
use Filament\Tables\Actions\Action;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\HtmlString;

class ProductResource extends Resource
{
    protected static ?string $model = Product::class;
    protected static ?string $navigationIcon = 'heroicon-o-cube';
    protected static ?string $navigationGroup = 'Manajemen Data Master';
    protected static ?string $navigationLabel = 'Produk';
    protected static ?int $navigationSort = 3;

    public static function form(Form $form): Form
    {
        return $form->schema([
            Forms\Components\TextInput::make('name')
                ->label('Nama Produk')
                ->required()
                ->maxLength(255),

            Forms\Components\Textarea::make('description')
                ->label('Deskripsi')
                ->rows(3)
                ->maxLength(500),

            Forms\Components\TextInput::make('price')
                ->label('Harga')
                ->numeric()
                ->prefix('Rp')
                ->required(),

            Forms\Components\TextInput::make('stock')
                ->label('Stok')
                ->numeric()
                ->required(),

            Forms\Components\Select::make('category_id')
                ->label('Kategori')
                ->searchable()
                ->preload() // Preload untuk performa lebih baik
                ->relationship('category', 'name') // Gunakan relationship langsung
                ->createOptionForm([ // Tambahkan opsi create langsung
                    Forms\Components\TextInput::make('name')
                        ->required()
                        ->maxLength(255),
                    Forms\Components\Textarea::make('description')
                        ->maxLength(500),
                ])
                ->getSearchResultsUsing(function (string $search): array {
                    // Cache hasil search untuk mengurangi query database
                    $cacheKey = 'category_search_' . md5($search);
                    
                    return Cache::remember($cacheKey, 300, function () use ($search) {
                        return Category::query()
                            ->where('name', 'like', "%{$search}%")
                            ->limit(50)
                            ->pluck('name', 'id')
                            ->toArray();
                    });
                }),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->modifyQueryUsing(function (Builder $query) {
                return $query->with(['category:id,name']); // Eager loading optimized
            })
            ->defaultPaginationPageOption(25) // Batasi pagination
            ->paginationPageOptions([10, 25, 50]) // Opsi pagination
            ->columns([
                Tables\Columns\TextColumn::make('name')
                    ->label('Nama')
                    ->sortable()
                    ->searchable()
                    ->weight('bold')
                    ->limit(30), // Batasi panjang text

                Tables\Columns\TextColumn::make('category.name')
                    ->label('Kategori')
                    ->badge()
                    ->sortable()
                    ->searchable()
                    ->placeholder('Tidak ada kategori'),

                Tables\Columns\TextColumn::make('price')
                    ->label('Harga')
                    ->money('IDR', true)
                    ->sortable(),

                Tables\Columns\TextColumn::make('stock')
                    ->label('Stok')
                    ->sortable()
                    ->badge()
                    ->color(fn ($state): string => match (true) {
                        $state > 50 => 'success',
                        $state > 10 => 'warning',
                        default => 'danger',
                    }),
            ])
            ->defaultSort('created_at', 'desc')
            ->filters([
                Tables\Filters\SelectFilter::make('category_id')
                    ->label('Kategori')
                    ->relationship('category', 'name')
                    ->searchable()
                    ->preload(),
                    
                Tables\Filters\Filter::make('low_stock')
                    ->label('Stok Rendah')
                    ->query(fn (Builder $query): Builder => $query->where('stock', '<=', 10)),
            ])
            ->actions([
                Action::make('view')
                    ->label('Lihat')
                    ->icon('heroicon-o-eye')
                    ->color('info')
                    ->modalHeading(fn (Product $record): string => "Detail Produk: {$record->name}")
                    ->modalWidth('lg')
                    ->modalContent(function (Product $record) {
                        $record->load('category:id,name');
                                        
                        $category = $record->category->name ?? '-';
                        $price = number_format($record->price, 0, ',', '.');
                        $stockColor = $record->stock > 50 ? 'bg-green-500' : ($record->stock > 10 ? 'bg-yellow-500' : 'bg-red-500');
                        $description = $record->description ?: '-';
                        $created = $record->created_at->format('d M Y H:i');
                                        
                        $html = <<<HTML
                            <div class="space-y-4">
                                <div class="flex items-center space-x-3">
                                    <div class="p-3 bg-blue-100 rounded-full">
                                        <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-blue-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 13V7a2 2 0 00-2-2h-4l-2-2-2 2H6a2 2 0 00-2 2v6" />
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 21h12a2 2 0 002-2v-5H4v5a2 2 0 002 2z" />
                                        </svg>
                                    </div>
                                    <div>
                                        <h3 class="text-lg font-bold">{$record->name}</h3>
                                        <p class="text-sm text-gray-500">Kategori: {$category}</p>
                                    </div>
                                </div>
                                        
                                <div class="grid grid-cols-2 gap-4">
                                    <div class="bg-gray-50 p-3 rounded-lg">
                                        <p class="text-gray-600 text-sm">Harga</p>
                                        <p class="text-lg font-bold text-green-600">Rp {$price}</p>
                                    </div>
                                    <div class="bg-gray-50 p-3 rounded-lg">
                                        <p class="text-gray-600 text-sm">Stok</p>
                                        <span class="px-3 py-1 rounded-full text-black {$stockColor}">
                                            {$record->stock}
                                        </span>
                                    </div>
                                </div>
                                        
                                <div>
                                    <p class="text-gray-600 text-sm">Deskripsi</p>
                                    <p class="text-gray-800">{$description}</p>
                                </div>
                            </div>
                        HTML;
                                        
                        return new HtmlString($html);
                    })
                    ->modalSubmitAction(false) // Hilangkan tombol submit bawaan
                    ->modalFooterActions([      // Gunakan tombol custom
                        Tables\Actions\EditAction::make()
                            ->label('Edit Produk')
                            ->modalWidth('lg'),
                    ]),
                
                Tables\Actions\EditAction::make()
                    ->label('Edit')
                    ->modalWidth('lg'),
                
                Tables\Actions\DeleteAction::make()
                    ->label('Hapus')
                    ->requiresConfirmation(),
            ])
            ->bulkActions([
                Tables\Actions\BulkActionGroup::make([
                    Tables\Actions\DeleteBulkAction::make()
                        ->label('Hapus Terpilih')
                        ->requiresConfirmation(),
                        
                    // Tambahan bulk action untuk update stock
                    Tables\Actions\BulkAction::make('updateStock')
                        ->label('Update Stok')
                        ->icon('heroicon-o-archive-box')
                        ->color('warning')
                        ->form([
                            Forms\Components\TextInput::make('stock')
                                ->label('Stok Baru')
                                ->numeric()
                                ->required(),
                        ])
                        ->action(function (array $data, $records): void {
                            foreach ($records as $record) {
                                $record->update(['stock' => $data['stock']]);
                            }
                        })
                        ->deselectRecordsAfterCompletion(),
                ]),
            ])
            ->recordUrl(null) // Disable default record URL untuk performa
            ->poll('30s'); // Refresh data setiap 30 detik
    }

    // Optimasi query untuk EloquentQuery
    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()
            ->select([
                'id', 
                'name', 
                'description', 
                'price', 
                'stock', 
                'category_id', 
                'created_at', 
                'updated_at'
            ])
            ->withoutGlobalScopes(); // Remove global scopes jika ada
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListProducts::route('/'),
            'create' => Pages\CreateProduct::route('/create'),
            'edit' => Pages\EditProduct::route('/{record}/edit'),
        ];
    }

    // Method untuk clear cache
    public static function clearCache(): void
    {
        Cache::forget('category_search_*');
    }
}