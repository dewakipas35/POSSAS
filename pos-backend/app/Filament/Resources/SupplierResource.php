<?php

namespace App\Filament\Resources;

use App\Filament\Resources\SupplierResource\Pages;
use App\Models\Supplier;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Tables;
use Filament\Tables\Table;
use Filament\Resources\Resource;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\HtmlString;

class SupplierResource extends Resource
{
    protected static ?string $model = Supplier::class;

    protected static ?string $navigationIcon = 'heroicon-o-truck';
    protected static ?string $navigationGroup = 'Manajemen Data Master';
    protected static ?string $navigationLabel = 'Supplier';
    protected static ?int $navigationSort = 4;

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()
            ->select(['id', 'name', 'contact_person', 'phone', 'address', 'created_at']);
    }

    public static function form(Form $form): Form
    {
        return $form->schema([
            Forms\Components\TextInput::make('name')->label('Nama Supplier')->required(),
            Forms\Components\TextInput::make('contact_person')->label('Contact Person'),
            Forms\Components\TextInput::make('phone')->label('Telepon')->tel()->maxLength(13),
            Forms\Components\Textarea::make('address')->label('Alamat')->rows(3),
        ])->columns(2);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultPaginationPageOption(10)
            ->paginationPageOptions([10, 25])
            ->columns([
                Tables\Columns\TextColumn::make('name')->label('Nama Supplier')->searchable()->sortable(),
                Tables\Columns\TextColumn::make('contact_person')->label('Contact Person')->placeholder('-'),
                Tables\Columns\TextColumn::make('phone')->label('Telepon')->placeholder('-'),
                Tables\Columns\TextColumn::make('address')->label('Alamat')->limit(30),
            ])
            ->actions([
                Tables\Actions\ViewAction::make()
                    ->modalHeading(fn (Supplier $record) => "Detail Supplier: {$record->name}")
                    ->modalWidth('lg')
                    ->modalContent(fn (Supplier $record) => new HtmlString(
                        "<div><strong>Nama:</strong> {$record->name}</div>" .
                        "<div><strong>Kontak:</strong> {$record->contact_person}</div>" .
                        "<div><strong>Telepon:</strong> {$record->phone}</div>" .
                        "<div><strong>Alamat:</strong> {$record->address}</div>"
                    )),
                Tables\Actions\EditAction::make(),
                Tables\Actions\DeleteAction::make(),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => Pages\ListSuppliers::route('/'),
            'create' => Pages\CreateSupplier::route('/create'),
            'edit' => Pages\EditSupplier::route('/{record}/edit'),
        ];
    }
}