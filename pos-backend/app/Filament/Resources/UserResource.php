<?php

namespace App\Filament\Resources;

use App\Filament\Resources\UserResource\Pages;
use App\Models\User;
use Filament\Forms;
use Filament\Forms\Form;
use Filament\Tables;
use Filament\Tables\Table;
use Illuminate\Support\Facades\Hash;
use Spatie\Permission\Models\Role;

class UserResource extends \Filament\Resources\Resource
{
    protected static ?string $model = User::class;

    protected static ?string $navigationIcon = 'heroicon-o-users';
    protected static ?string $navigationGroup = 'Manajemen Data Master';
    protected static ?string $navigationLabel = 'Kasir';
    protected static ?int $navigationSort = 1;

    // Eager load relasi roles agar tidak looping
    public static function getEloquentQuery(): \Illuminate\Database\Eloquent\Builder
    {
        return parent::getEloquentQuery()->with('roles');
    }

    public static function form(Form $form): Form
    {
        return $form
            ->schema([
                Forms\Components\TextInput::make('name')
                    ->label('Nama Lengkap')
                    ->required()
                    ->maxLength(255)
                    ->placeholder('Nama kasir...')
                    ->columnSpanFull(),

                Forms\Components\TextInput::make('email')
                    ->label('Email')
                    ->email()
                    ->unique(ignoreRecord: true)
                    ->required()
                    ->placeholder('kasir@example.com'),

                Forms\Components\TextInput::make('password')
                    ->label('Password')
                    ->password()
                    ->revealable()
                    ->dehydrateStateUsing(fn($state) => filled($state) ? Hash::make($state) : null)
                    ->required(fn(string $context): bool => $context === 'create')
                    ->minLength(6)
                    ->maxLength(255),

                Forms\Components\Select::make('roles')
                    ->label('Role')
                    // hanya load role Kasir, tidak query semua role
                    ->options(fn() => Role::where('name', 'Kasir')->pluck('name', 'name')->toArray())
                    ->default('Kasir')
                    ->required()
                    ->disabled(fn(string $context) => $context !== 'create')
                    ->helperText('Role default: Kasir'),
            ])
            ->columns(2);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->columns([
                Tables\Columns\TextColumn::make('name')
                    ->label('Nama')
                    ->searchable()
                    ->sortable()
                    ->weight('bold'),

                Tables\Columns\TextColumn::make('email')
                    ->label('Email')
                    ->searchable()
                    ->sortable(),

                // Tidak langsung akses roles.name (bisa looping & boros memory)
                Tables\Columns\BadgeColumn::make('roles_display')
                    ->label('Role')
                    ->colors([
                        'success' => 'Kasir',
                        'warning' => 'SuperAdmin',
                    ])
                    ->getStateUsing(fn($record) => $record->roles->pluck('name')->implode(', ') ?: '-'),

                Tables\Columns\TextColumn::make('created_at')
                    ->label('Dibuat')
                    ->dateTime('d M Y H:i')
                    ->sortable(),
            ])
            ->filters([])
            ->actions([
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
            'index' => Pages\ListUsers::route('/'),
        ];
    }
}