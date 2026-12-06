<?php

namespace App\Filament\Resources;

use App\Filament\Resources\MaterialResource\Pages;
use App\Models\Material;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Tables;
use Filament\Tables\Table;
use Filament\Resources\Resource;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\HtmlString;

class MaterialResource extends Resource
{
    protected static ?string $model = Material::class;

    protected static ?string $navigationIcon = 'heroicon-o-archive-box';
    protected static ?string $navigationGroup = 'Manajemen Data Master';
    protected static ?string $navigationLabel = 'Bahan Baku';
    protected static ?int $navigationSort = 5;

    public static function form(Form $form): Form
    {
        return $form->schema([
            Forms\Components\TextInput::make('name')
                ->label('Nama Bahan Baku')
                ->required()
                ->maxLength(255),

            Forms\Components\TextInput::make('unit')
                ->label('Satuan')
                ->required()
                ->maxLength(50),

            Forms\Components\TextInput::make('cost')
                ->label('Harga per Unit')
                ->numeric()
                ->prefix('Rp')
                ->required(),

            Forms\Components\TextInput::make('stock')
                ->label('Stok Awal')
                ->numeric()
                ->required(),

            Forms\Components\Select::make('supplier_id')
                ->label('Supplier')
                ->relationship('supplier', 'name')
                ->searchable()
                ->preload(),
        ])->columns(2);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->modifyQueryUsing(function (Builder $query) {
                // Pilih kolom yang dipakai dan eager load supplier
                return $query->select(['id', 'name', 'unit', 'cost', 'stock', 'supplier_id', 'created_at'])
                            ->with(['supplier:id,name']);
            })
            ->columns([
                Tables\Columns\TextColumn::make('name')
                    ->label('Nama Bahan')
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('unit')
                    ->label('Satuan')
                    ->badge()
                    ->color('info'),

                Tables\Columns\TextColumn::make('cost')
                    ->label('Harga/Unit')
                    ->money('IDR', true)
                    ->sortable(),

                Tables\Columns\TextColumn::make('stock')
                    ->label('Stok')
                    ->badge()
                    ->color(fn ($state) => $state > 50 ? 'success' : ($state > 10 ? 'warning' : 'danger'))
                    ->sortable(),

                Tables\Columns\TextColumn::make('supplier.name')
                    ->label('Supplier')
                    ->placeholder('-'),
            ])
            ->defaultSort('created_at', 'desc')
            ->actions([
                Tables\Actions\ViewAction::make()
                    ->label('Lihat')
                    ->color('info')
                    ->modalHeading(fn (Material $record) => "Detail Bahan: {$record->name}")
                    ->modalWidth('lg')
                    ->modalContent(function (Material $record) {
                        // Semua data sudah di-load, jadi tidak query ulang
                        $supplier = $record->supplier->name ?? '-';
                        $cost = number_format($record->cost, 2, ',', '.');
                        $stock = number_format($record->stock, 2, ',', '.');
                        $stockColor = $record->stock > 50 ? 'bg-green-500' : ($record->stock > 10 ? 'bg-yellow-500' : 'bg-red-500');

                        $html = <<<HTML
                            <div class="space-y-4">
                                <div class="flex items-center space-x-3">
                                    <div class="p-3 bg-indigo-100 rounded-full">
                                        <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6 text-indigo-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 13V7a2 2 0 00-2-2h-4l-2-2-2 2H6a2 2 0 00-2 2v6" />
                                            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 21h12a2 2 0 002-2v-5H4v5a2 2 0 002 2z" />
                                        </svg>
                                    </div>
                                    <div>
                                        <h3 class="text-lg font-bold">{$record->name}</h3>
                                        <p class="text-sm text-gray-500">Supplier: {$supplier}</p>
                                    </div>
                                </div>

                                <div class="grid grid-cols-2 gap-4">
                                    <div class="bg-gray-50 p-3 rounded-lg">
                                        <p class="text-gray-600 text-sm">Harga/Unit</p>
                                        <p class="text-lg font-bold text-green-600">Rp {$cost}</p>
                                    </div>
                                    <div class="bg-gray-50 p-3 rounded-lg">
                                        <p class="text-gray-600 text-sm">Stok</p>
                                        <span class="px-3 py-1 rounded-full text-black {$stockColor}">
                                            {$stock}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        HTML;

                        return new HtmlString($html);
                    }),

                Tables\Actions\EditAction::make()->label('Edit'),
                Tables\Actions\DeleteAction::make()->label('Hapus'),
            ])
            ->bulkActions([
                Tables\Actions\DeleteBulkAction::make()->label('Hapus Terpilih'),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListMaterials::route('/'),
            'create' => Pages\CreateMaterial::route('/create'),
            'edit' => Pages\EditMaterial::route('/{record}/edit'),
        ];
    }
}