<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers\Api;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\AuditLog;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\MailConfig;
use ChalkNorris\Services\Mailer;
use ChalkNorris\Services\Settings;

final class AdminApiController
{
    private const STATUS_FILTER = [
        'pending' => "u.status IN ('pending_email','email_verified')",
        'active' => "u.status = 'active'",
        'rejected' => "u.status = 'rejected'",
        'disabled' => "u.status = 'disabled'",
        'all' => '1=1',
    ];

    public function users(Request $req): Response
    {
        $filter = self::STATUS_FILTER[(string) ($req->query['status'] ?? 'all')] ?? '1=1';
        $q = trim((string) ($req->query['q'] ?? ''));
        $params = [];
        $where = $filter;
        if ($q !== '') {
            $where .= ' AND (u.name LIKE ? OR u.email LIKE ?)';
            $like = '%' . addcslashes($q, '%_\\') . '%';
            $params = [$like, $like];
        }
        $rows = Database::all(
            "SELECT u.id, u.name, u.email, u.role, u.status, u.status_reason, u.created_at, u.email_verified_at,
                    u.approved_at, u.last_login_at, u.storage_quota_mb, a.name AS approved_by_name,
                    (SELECT COALESCE(SUM(size_bytes),0) FROM media m WHERE m.user_id = u.id) AS storage_used
             FROM users u LEFT JOIN users a ON a.id = u.approved_by
             WHERE $where ORDER BY (u.status IN ('pending_email','email_verified')) DESC, u.created_at DESC LIMIT 500",
            $params
        );
        $counts = Database::one(
            "SELECT SUM(status IN ('pending_email','email_verified')) AS pending, SUM(status='active') AS active,
                    SUM(status='rejected') AS rejected, SUM(status='disabled') AS disabled, COUNT(*) AS `all` FROM users"
        );
        return Response::json([
            'users' => $rows,
            'counts' => array_map('intval', $counts ?? []),
            'default_quota_mb' => Settings::int('default_quota_mb'),
            'me' => Auth::id(),
        ]);
    }

    /** Admin legt ein Konto direkt an (sofort aktiv), z. B. für Kolleginnen ohne Selbstregistrierung. */
    public function create(Request $req): Response
    {
        $name = $req->str('name', 120);
        $email = AccountService::normalizeEmail($req->str('email', 190));
        $password = (string) $req->input('password', '');
        $errors = [];
        if (mb_strlen($name) < 2) {
            $errors['name'] = 'Bitte gib einen Namen an.';
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $errors['email'] = 'Bitte gib eine gültige E-Mail-Adresse an.';
        } elseif (Database::value('SELECT id FROM users WHERE email = ?', [$email]) !== null) {
            $errors['email'] = 'Diese Adresse ist bereits registriert.';
        }
        if (mb_strlen($password) < AccountService::MIN_PASSWORD) {
            $errors['password'] = 'Mindestens ' . AccountService::MIN_PASSWORD . ' Zeichen.';
        }
        if ($errors) {
            throw new HttpException(422, 'Bitte prüfe die Eingaben.', $errors);
        }
        $role = $req->str('role', 10) === 'admin' ? 'admin' : 'teacher';
        $id = Database::insert('users', [
            'name' => $name, 'email' => $email, 'password_hash' => AccountService::hash($password),
            'role' => $role, 'status' => 'active', 'approved_by' => Auth::id(), 'approved_at' => now(),
            'email_verified_at' => now(),
        ]);
        AuditLog::log(Auth::id(), 'admin.user_created', 'user', $id, ['email' => $email, 'role' => $role]);
        return Response::json(['ok' => true, 'id' => $id], 201);
    }

    public function approve(Request $req, string $id): Response
    {
        AccountService::approve((int) Auth::id(), (int) $id);
        return Response::json(['ok' => true, 'message' => 'Konto freigeschaltet, Mail verschickt.']);
    }

    public function reject(Request $req, string $id): Response
    {
        AccountService::reject((int) Auth::id(), (int) $id, $req->str('reason', 500));
        return Response::json(['ok' => true, 'message' => 'Anfrage abgelehnt, Mail verschickt.']);
    }

    public function disable(Request $req, string $id): Response
    {
        AccountService::disable((int) Auth::id(), (int) $id, $req->str('reason', 500));
        return Response::json(['ok' => true, 'message' => 'Konto gesperrt.']);
    }

    public function enable(Request $req, string $id): Response
    {
        AccountService::enable((int) Auth::id(), (int) $id);
        return Response::json(['ok' => true, 'message' => 'Konto entsperrt.']);
    }

    public function role(Request $req, string $id): Response
    {
        AccountService::setRole((int) Auth::id(), (int) $id, $req->str('role', 10));
        return Response::json(['ok' => true, 'message' => 'Rolle geändert.']);
    }

    public function quota(Request $req, string $id): Response
    {
        $v = $req->input('quota_mb');
        $quota = ($v === null || $v === '') ? null : max(0, min(1_000_000, (int) $v));
        AccountService::setQuota((int) Auth::id(), (int) $id, $quota);
        return Response::json(['ok' => true, 'message' => 'Speicherkontingent gespeichert.']);
    }

    public function delete(Request $req, string $id): Response
    {
        if ((int) $id === Auth::id()) {
            throw new HttpException(409, 'Dein eigenes Konto löschst du unter „Mein Konto“.');
        }
        AccountService::delete((int) Auth::id(), (int) $id);
        return Response::json(['ok' => true, 'message' => 'Konto und alle Daten gelöscht.']);
    }

    public function settings(Request $req): Response
    {
        // Mail-Einstellungen haben einen eigenen Endpunkt (Passwort nie ausliefern)
        return Response::json(array_filter(Settings::all(), static fn ($k) => !str_starts_with((string) $k, 'mail_'), ARRAY_FILTER_USE_KEY));
    }

    public function mail(Request $req): Response
    {
        return Response::json(MailConfig::forAdmin());
    }

    public function saveMail(Request $req): Response
    {
        $cfg = MailConfig::fromInput($req->all());
        MailConfig::save($cfg);
        AuditLog::log(Auth::id(), 'admin.mail_changed', null, null, ['transport' => $cfg['transport'], 'host' => $cfg['host']]);
        return Response::json(['ok' => true, 'message' => 'Mail-Einstellungen gespeichert.', 'mail' => MailConfig::forAdmin()]);
    }

    /** Testmail an die eigene Adresse – mit den Werten aus dem Formular (auch ungespeichert). */
    public function testMail(Request $req): Response
    {
        $in = $req->all();
        $cfg = !empty($in['use_saved']) ? MailConfig::effective() : MailConfig::fromInput($in);
        $to = (string) (Auth::user()['email'] ?? '');
        $error = Mailer::test($cfg, $to);
        AuditLog::log(Auth::id(), 'admin.mail_test', null, null, ['ok' => $error === null]);
        if ($error !== null) {
            return Response::json(['ok' => false, 'error' => $error], 422);
        }
        return Response::json(['ok' => true, 'message' => $cfg['transport'] === 'log'
            ? 'Testmail in storage/logs/mail.log geschrieben (kein echter Versand).'
            : "Testmail an $to gesendet. Schau in dein Postfach (auch in den Spam-Ordner)."]);
    }

    public function mailUseConfig(Request $req): Response
    {
        MailConfig::useConfigFile();
        AuditLog::log(Auth::id(), 'admin.mail_changed', null, null, ['source' => 'config']);
        return Response::json(['ok' => true, 'message' => 'Es gelten wieder die Werte aus config/config.php.', 'mail' => MailConfig::forAdmin()]);
    }

    public function saveSettings(Request $req): Response
    {
        $in = $req->all();
        $changed = [];
        foreach (Settings::DEFAULTS as $key => $_) {
            if (!array_key_exists($key, $in) || str_starts_with($key, 'mail_')) {
                continue;
            }
            $value = $in[$key];
            $value = match ($key) {
                'registration_enabled', 'video_youtube', 'video_vimeo', 'video_any_https', 'html_external' => $value ? '1' : '0',
                'default_quota_mb', 'max_upload_mb' => (string) max(1, min(1_000_000, (int) $value)),
                'privacy_text', 'imprint_text' => mb_substr((string) $value, 0, 50_000),
                'update_repo' => preg_match('#^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$#', trim((string) $value)) ? trim((string) $value) : '',
                default => mb_substr(trim((string) $value), 0, 5_000),
            };
            if ($value !== Settings::get($key)) {
                Settings::set($key, $value);
                $changed[] = $key;
            }
        }
        if ($changed) {
            AuditLog::log(Auth::id(), 'admin.settings_changed', null, null, ['keys' => $changed]);
        }
        return Response::json(['ok' => true, 'message' => 'Einstellungen gespeichert.', 'settings' => Settings::all()]);
    }

    public function audit(Request $req): Response
    {
        $rows = Database::all(
            'SELECT l.id, l.action, l.target_type, l.target_id, l.details, l.created_at, u.name AS user_name
             FROM audit_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 300'
        );
        foreach ($rows as &$r) {
            $r['details'] = $r['details'] ? json_decode($r['details'], true) : null;
        }
        return Response::json(['entries' => $rows]);
    }
}
