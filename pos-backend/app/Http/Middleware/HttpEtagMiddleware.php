<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\BinaryFileResponse;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpFoundation\StreamedResponse;

class HttpEtagMiddleware
{
    /**
     * Tambahkan HTTP ETag otomatis pada response GET/HEAD API yang sukses (200 OK)
     * dan kembalikan 304 Not Modified saat header If-None-Match cocok.
     *
     * Tidak mengubah struktur payload JSON maupun aturan bisnis.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if (! $request->isMethod('GET') && ! $request->isMethod('HEAD')) {
            return $response;
        }

        if ($response->getStatusCode() !== Response::HTTP_OK) {
            return $response;
        }

        if ($response instanceof StreamedResponse || $response instanceof BinaryFileResponse) {
            return $response;
        }

        $content = $response->getContent();
        if (! is_string($content)) {
            return $response;
        }

        // Gunakan ETag yang sudah ada bila controller menentukannya secara eksplisit
        $etag = $response->headers->get('ETag');
        if (! $etag) {
            $etag = '"' . md5($content) . '"';
            $response->headers->set('ETag', $etag);
        }

        // Pastikan browser / Axios selalu merevalidasi dengan ETag (tidak serve stale data)
        if (! $response->headers->has('Cache-Control') || str_contains((string) $response->headers->get('Cache-Control'), 'no-store')) {
            $response->headers->set('Cache-Control', 'private, no-cache, must-revalidate');
        }

        // Pastikan cache HTTP tidak pernah tertukar antar user/token/tenant
        $existingVary = array_filter(array_map('trim', explode(',', (string) $response->headers->get('Vary', ''))));
        if (! in_array('Authorization', $existingVary, true)) {
            $existingVary[] = 'Authorization';
        }
        $response->headers->set('Vary', implode(', ', $existingVary));

        $ifNoneMatch = $request->headers->get('If-None-Match');
        if ($ifNoneMatch && $this->matchesEtag($ifNoneMatch, $etag)) {
            $response->setNotModified();
            // Pastikan ETag, Cache-Control, dan Vary tetap dipertahankan pada 304 Not Modified
            $response->headers->set('ETag', $etag);
            $response->headers->set('Cache-Control', 'private, no-cache, must-revalidate');
            $response->headers->set('Vary', implode(', ', $existingVary));
        }

        return $response;
    }

    /**
     * Evaluasi kecocokan header If-None-Match sesuai RFC 9110 (mendukung wildcard *,
     * daftar comma-separated, serta weak ETag prefix W/).
     */
    private function matchesEtag(string $ifNoneMatchHeader, string $currentEtag): bool
    {
        $trimmedHeader = trim($ifNoneMatchHeader);
        if ($trimmedHeader === '*') {
            return true;
        }

        $normalizedCurrent = $this->normalizeEtag($currentEtag);

        foreach (explode(',', $trimmedHeader) as $candidate) {
            if ($this->normalizeEtag($candidate) === $normalizedCurrent) {
                return true;
            }
        }

        return false;
    }

    private function normalizeEtag(string $etag): string
    {
        $etag = trim($etag);
        if (str_starts_with($etag, 'W/') || str_starts_with($etag, 'w/')) {
            $etag = substr($etag, 2);
        }

        return trim($etag, "\" \t\n\r\0\x0B");
    }
}
