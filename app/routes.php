<?php
declare(strict_types=1);

use ChalkNorris\Controllers\AdminController;
use ChalkNorris\Controllers\CronController;
use ChalkNorris\Controllers\Api\AccountApiController;
use ChalkNorris\Controllers\Api\AdminApiController;
use ChalkNorris\Controllers\Api\AuthApiController;
use ChalkNorris\Controllers\Api\ClassListApiController;
use ChalkNorris\Controllers\Api\DeckApiController;
use ChalkNorris\Controllers\Api\FolderApiController;
use ChalkNorris\Controllers\Api\LibraryApiController;
use ChalkNorris\Controllers\Api\MediaApiController;
use ChalkNorris\Controllers\Api\PlaybackApiController;
use ChalkNorris\Controllers\Api\HelperApiController;
use ChalkNorris\Controllers\Api\HelperPublicController;
use ChalkNorris\Controllers\Api\PollApiController;
use ChalkNorris\Controllers\Api\ScreenApiController;
use ChalkNorris\Controllers\Api\ShareApiController;
use ChalkNorris\Controllers\Api\TemplateApiController;
use ChalkNorris\Controllers\Api\UpdateApiController;
use ChalkNorris\Controllers\Api\VoteApiController;
use ChalkNorris\Controllers\AuthController;
use ChalkNorris\Controllers\FileController;
use ChalkNorris\Controllers\LibraryController;
use ChalkNorris\Controllers\PageController;
use ChalkNorris\Controllers\VoteController;
use ChalkNorris\Core\Router;

return static function (Router $r): void {
    // Seiten
    $r->get('/', [LibraryController::class, 'index']);
    $r->get('/edit/{id}', [LibraryController::class, 'editor'], ['auth' => 'user']);
    $r->get('/present/{id}', [LibraryController::class, 'present'], ['auth' => 'user']);
    $r->get('/remote/{id}', [LibraryController::class, 'remote'], ['auth' => 'user']);
    $r->get('/media/{id}', [FileController::class, 'media'], ['auth' => 'user']);
    $r->get('/avatar/{id}', [FileController::class, 'avatar'], ['auth' => 'user']);
    $r->get('/thumbs/{id}', [FileController::class, 'thumb'], ['auth' => 'user']);
    $r->get('/datenschutz', [PageController::class, 'privacy']);
    $r->get('/impressum', [PageController::class, 'imprint']);
    $r->get('/cron/{token}', [CronController::class, 'run']);
    $r->get('/konto', [PageController::class, 'account'], ['auth' => 'user']);

    // Abstimmen für Schüler (ohne Login)
    $r->get('/v', [VoteController::class, 'page']);
    $r->get('/v/{code}', [VoteController::class, 'page']);
    $r->get('/api/vote/{code}', [VoteApiController::class, 'show']);
    // Kein CSRF-Token (keine Anmeldung); stattdessen Pflicht-Header X-CN-Device, den fremde Seiten nicht setzen können
    $r->post('/api/vote/{code}', [VoteApiController::class, 'vote'], ['csrf' => false]);
    // Helfersystem für Schüler: Kachel wählen, eigenen Status umschalten (gleiche Absicherung wie beim Abstimmen)
    $r->get('/api/helper/{code}', [HelperPublicController::class, 'show']);
    $r->post('/api/helper/{code}', [HelperPublicController::class, 'update'], ['csrf' => false]);

    $r->get('/login', [AuthController::class, 'login']);
    $r->get('/register', [AuthController::class, 'register']);
    $r->get('/registered', [AuthController::class, 'registered']);
    $r->get('/verify/{token}', [AuthController::class, 'verify']);
    $r->get('/forgot', [AuthController::class, 'forgot']);
    $r->get('/reset/{token}', [AuthController::class, 'reset']);
    $r->get('/pair/{token}', [AuthController::class, 'pair'], ['auth' => 'user']);
    $r->post('/logout', [AuthController::class, 'logout']);

    $r->get('/admin', [AdminController::class, 'index'], ['auth' => 'admin']);

    // API: Konten
    $r->post('/api/auth/register', [AuthApiController::class, 'register']);
    $r->post('/api/auth/verify', [AuthApiController::class, 'verify']);
    $r->post('/api/auth/login', [AuthApiController::class, 'login']);
    $r->post('/api/auth/logout', [AuthApiController::class, 'logout']);
    $r->post('/api/auth/forgot', [AuthApiController::class, 'forgot']);
    $r->post('/api/auth/reset', [AuthApiController::class, 'reset']);
    // Anmeldung am Display per Handy (QR-Code)
    $r->post('/api/auth/pair', [AuthApiController::class, 'pairStart']);
    $r->post('/api/auth/pair/poll', [AuthApiController::class, 'pairPoll']);
    $r->post('/api/auth/pair/approve', [AuthApiController::class, 'pairApprove'], ['auth' => 'user']);
    $r->post('/api/auth/pair/reject', [AuthApiController::class, 'pairReject'], ['auth' => 'user']);
    $r->get('/api/auth/csrf', [AuthApiController::class, 'csrf'], ['auth' => 'user']);
    $r->get('/api/auth/me', [AuthApiController::class, 'me'], ['auth' => 'user']);

    $r->post('/api/account/password', [AccountApiController::class, 'password'], ['auth' => 'user']);
    $r->put('/api/account/profile', [AccountApiController::class, 'profile'], ['auth' => 'user']);
    $r->post('/api/account/avatar', [AccountApiController::class, 'avatar'], ['auth' => 'user']);
    $r->get('/api/account/export', [AccountApiController::class, 'export'], ['auth' => 'user']);
    $r->post('/api/account/delete', [AccountApiController::class, 'delete'], ['auth' => 'user']);

    $r->get('/api/account/preferences', [AccountApiController::class, 'getPreferences'], ['auth' => 'user']);
    $r->put('/api/account/preferences', [AccountApiController::class, 'preferences'], ['auth' => 'user']);

    // API: Bibliothek, Ordner, Abläufe, Screens
    $u = ['auth' => 'user'];
    $r->get('/api/library', [LibraryApiController::class, 'index'], $u);
    $r->post('/api/folders', [FolderApiController::class, 'create'], $u);
    $r->put('/api/folders/order', [FolderApiController::class, 'order'], $u);
    $r->patch('/api/folders/{id}', [FolderApiController::class, 'update'], $u);
    $r->delete('/api/folders/{id}', [FolderApiController::class, 'delete'], $u);
    $r->post('/api/folders/{id}/restore', [FolderApiController::class, 'restore'], $u);
    $r->delete('/api/trash/folders/{id}', [FolderApiController::class, 'destroy'], $u);

    $r->post('/api/decks', [DeckApiController::class, 'create'], $u);
    $r->post('/api/decks/import', [DeckApiController::class, 'import'], $u);
    $r->get('/api/decks/{id}/export', [DeckApiController::class, 'export'], $u);
    $r->get('/api/decks/{id}', [DeckApiController::class, 'show'], $u);
    $r->patch('/api/decks/{id}', [DeckApiController::class, 'update'], $u);
    $r->delete('/api/decks/{id}', [DeckApiController::class, 'delete'], $u);
    $r->post('/api/decks/{id}/touch', [DeckApiController::class, 'touch'], $u);
    $r->post('/api/decks/{id}/duplicate', [DeckApiController::class, 'duplicate'], $u);
    $r->get('/api/decks/{id}/ai-example', [DeckApiController::class, 'aiExample'], $u);
    $r->post('/api/decks/{id}/send', [ShareApiController::class, 'sendDeck'], $u);

    // Teilen: Ordner-Freigaben
    $r->get('/api/folders/{id}/members', [ShareApiController::class, 'members'], $u);
    $r->post('/api/folders/{id}/members', [ShareApiController::class, 'addMember'], $u);
    $r->patch('/api/folders/{id}/members/{userId}', [ShareApiController::class, 'updateMember'], $u);
    $r->delete('/api/folders/{id}/members/{userId}', [ShareApiController::class, 'removeMember'], $u);

    // Vorlagen
    $r->get('/api/templates', [TemplateApiController::class, 'index'], $u);
    $r->post('/api/templates/{id}/use', [TemplateApiController::class, 'use'], $u);
    $r->post('/api/templates', [TemplateApiController::class, 'publish'], ['auth' => 'admin']);
    $r->patch('/api/templates/{id}', [TemplateApiController::class, 'update'], ['auth' => 'admin']);
    $r->delete('/api/templates/{id}', [TemplateApiController::class, 'delete'], ['auth' => 'admin']);
    $r->post('/api/decks/{id}/restore', [DeckApiController::class, 'restore'], $u);
    $r->patch('/api/decks/{id}/order', [DeckApiController::class, 'order'], $u);
    $r->delete('/api/trash/decks/{id}', [DeckApiController::class, 'destroy'], $u);
    $r->delete('/api/trash', [DeckApiController::class, 'emptyTrash'], $u);

    $r->post('/api/decks/{deckId}/screens', [ScreenApiController::class, 'create'], $u);
    $r->patch('/api/screens/{id}', [ScreenApiController::class, 'update'], $u);
    $r->delete('/api/screens/{id}', [ScreenApiController::class, 'delete'], $u);
    $r->post('/api/screens/{id}/restore', [ScreenApiController::class, 'restore'], $u);
    $r->post('/api/screens/{id}/thumbnail', [ScreenApiController::class, 'thumbnail'], $u);
    $r->delete('/api/trash/screens/{id}', [ScreenApiController::class, 'destroy'], $u);

    // Präsentieren: Laufzustand
    $r->get('/api/playback/{deckId}/state', [PlaybackApiController::class, 'show'], $u);
    $r->put('/api/playback/{deckId}/state', [PlaybackApiController::class, 'save'], $u);
    $r->post('/api/playback/{deckId}/state', [PlaybackApiController::class, 'save'], $u);
    $r->delete('/api/playback/{deckId}/state', [PlaybackApiController::class, 'reset'], $u);
    $r->get('/api/playback/{deckId}/commands', [PlaybackApiController::class, 'commands'], $u);
    $r->post('/api/playback/{deckId}/commands', [PlaybackApiController::class, 'command'], $u);

    // Abstimmungen (Lehrkraft)
    $r->post('/api/polls', [PollApiController::class, 'ensure'], $u);
    $r->get('/api/polls/{id}/results', [PollApiController::class, 'results'], $u);
    $r->post('/api/polls/{id}/open', [PollApiController::class, 'open'], $u);
    $r->post('/api/polls/{id}/close', [PollApiController::class, 'close'], $u);
    $r->post('/api/polls/{id}/reset', [PollApiController::class, 'reset'], $u);
    $r->post('/api/polls/{id}/question', [PollApiController::class, 'question'], $u);
    $r->post('/api/polls/{id}/visibility', [PollApiController::class, 'visibility'], $u);
    $r->post('/api/polls/{id}/display-vote', [PollApiController::class, 'displayVote'], $u);
    $r->post('/api/polls/{id}/display-vote/{voteId}/undo', [PollApiController::class, 'undoDisplayVote'], $u);
    $r->patch('/api/polls/{id}/entries/{voteId}', [PollApiController::class, 'moderate'], $u);
    $r->post('/api/helpers', [HelperApiController::class, 'ensure'], $u);
    $r->get('/api/helpers/{id}', [HelperApiController::class, 'show'], $u);
    $r->post('/api/helpers/{id}/open', [HelperApiController::class, 'open'], $u);
    $r->post('/api/helpers/{id}/tiles', [HelperApiController::class, 'tiles'], $u);
    $r->post('/api/helpers/{id}/close', [HelperApiController::class, 'close'], $u);
    $r->post('/api/helpers/{id}/reset', [HelperApiController::class, 'reset'], $u);
    $r->post('/api/helpers/{id}/status', [HelperApiController::class, 'status'], $u);
    $r->post('/api/helpers/{id}/name', [HelperApiController::class, 'name'], $u);
    $r->post('/api/helpers/{id}/release', [HelperApiController::class, 'release'], $u);

    // API: Medien und Klassenlisten
    $r->get('/api/media', [MediaApiController::class, 'index'], $u);
    $r->get('/api/media/backgrounds', [MediaApiController::class, 'backgrounds'], $u);
    $r->post('/api/media', [MediaApiController::class, 'upload'], $u);
    $r->patch('/api/media/{id}', [MediaApiController::class, 'update'], $u);
    $r->get('/api/media/{id}/usage', [MediaApiController::class, 'usage'], $u);
    $r->delete('/api/media/{id}', [MediaApiController::class, 'delete'], $u);
    $r->get('/api/class-lists', [ClassListApiController::class, 'index'], $u);
    $r->post('/api/class-lists', [ClassListApiController::class, 'create'], $u);
    $r->patch('/api/class-lists/{id}', [ClassListApiController::class, 'update'], $u);
    $r->delete('/api/class-lists/{id}', [ClassListApiController::class, 'delete'], $u);

    // API: Admin
    $r->get('/api/admin/users', [AdminApiController::class, 'users'], ['auth' => 'admin']);
    $r->post('/api/admin/users', [AdminApiController::class, 'create'], ['auth' => 'admin']);
    $r->post('/api/admin/users/{id}/approve', [AdminApiController::class, 'approve'], ['auth' => 'admin']);
    $r->post('/api/admin/users/{id}/reject', [AdminApiController::class, 'reject'], ['auth' => 'admin']);
    $r->post('/api/admin/users/{id}/disable', [AdminApiController::class, 'disable'], ['auth' => 'admin']);
    $r->post('/api/admin/users/{id}/enable', [AdminApiController::class, 'enable'], ['auth' => 'admin']);
    $r->post('/api/admin/users/{id}/role', [AdminApiController::class, 'role'], ['auth' => 'admin']);
    $r->post('/api/admin/users/{id}/quota', [AdminApiController::class, 'quota'], ['auth' => 'admin']);
    $r->delete('/api/admin/users/{id}', [AdminApiController::class, 'delete'], ['auth' => 'admin']);
    $r->get('/api/admin/settings', [AdminApiController::class, 'settings'], ['auth' => 'admin']);
    $r->put('/api/admin/settings', [AdminApiController::class, 'saveSettings'], ['auth' => 'admin']);
    $r->get('/api/admin/audit', [AdminApiController::class, 'audit'], ['auth' => 'admin']);
    $r->get('/api/admin/mail', [AdminApiController::class, 'mail'], ['auth' => 'admin']);
    $r->put('/api/admin/mail', [AdminApiController::class, 'saveMail'], ['auth' => 'admin']);
    $r->post('/api/admin/mail/test', [AdminApiController::class, 'testMail'], ['auth' => 'admin']);
    $r->post('/api/admin/mail/use-config', [AdminApiController::class, 'mailUseConfig'], ['auth' => 'admin']);
    $r->get('/api/admin/update', [UpdateApiController::class, 'status'], ['auth' => 'admin']);
    $r->post('/api/admin/update/check', [UpdateApiController::class, 'check'], ['auth' => 'admin']);
    $r->post('/api/admin/update/install', [UpdateApiController::class, 'install'], ['auth' => 'admin']);
    $r->post('/api/admin/update/upload', [UpdateApiController::class, 'upload'], ['auth' => 'admin']);
    $r->post('/api/admin/update/migrate', [UpdateApiController::class, 'migrate'], ['auth' => 'admin']);
};
