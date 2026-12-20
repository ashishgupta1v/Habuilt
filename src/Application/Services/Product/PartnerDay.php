<?php

declare(strict_types=1);

namespace App\Services\Product;

use DateTimeZone;
use Illuminate\Support\Facades\DB;

final class PartnerDay
{
    /** @return array{date: string, status: string} */
    public static function current(string $partnerId): array
    {
        $zone = DB::table('user_settings')->where('user_id', $partnerId)->value('time_zone');
        if (!is_string($zone) || !in_array($zone, DateTimeZone::listIdentifiers(DateTimeZone::ALL_WITH_BC), true)) {
            $zone = 'UTC';
        }
        $date = now($zone)->toDateString();
        $query = DB::table('habit_check_ins')
            ->where('user_id', $partnerId)
            ->where('completed_on', $date);
        if (\Illuminate\Support\Facades\Schema::hasColumn('habit_check_ins', 'completion_tier')) {
            $query->whereRaw("COALESCE(completion_tier, 'full') <> 'partial'");
        }
        $kept = $query->exists();

        return ['date' => $date, 'status' => $kept ? 'kept' : 'not_yet'];
    }
}
