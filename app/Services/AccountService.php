<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/** Registrierung, Bestätigung, Freischaltung, Login-Prüfung und Passwort-Reset. */
final class AccountService
{
    public const MIN_PASSWORD = 12;
    /** Gültiger Hash eines Zufallspassworts – nur für gleichmäßige Antwortzeiten. */
    private const DUMMY_HASH = '$argon2id$v=19$m=65536,t=4,p=1$b08yZmlsQk5KUnc1MnhEVg$CKMfJvbha9cFvWVRYpXQfg5Qq/4jyBimCGaGpBj6KEs';

    public static function hash(string $password): string
    {
        return defined('PASSWORD_ARGON2ID')
            ? password_hash($password, PASSWORD_ARGON2ID)
            : password_hash($password, PASSWORD_BCRYPT);
    }

    public static function normalizeEmail(string $email): string
    {
        return mb_strtolower(trim($email));
    }

    /** Schritt 1: Registrierung → Status pending_email, Bestätigungsmail. */
    public static function register(string $name, string $email, string $password, bool $privacyAccepted, string $ip = ''): int
    {
        if (!Settings::bool('registration_enabled')) {
            throw new HttpException(403, 'Die Registrierung ist derzeit geschlossen.');
        }
        $email = self::normalizeEmail($email);
        $name = trim(preg_replace('/\s+/u', ' ', $name) ?? '');
        $errors = [];
        if (mb_strlen($name) < 2 || mb_strlen($name) > 120) {
            $errors['name'] = 'Bitte gib deinen Namen an (2–120 Zeichen).';
        }
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen($email) > 190) {
            $errors['email'] = 'Bitte gib eine gültige E-Mail-Adresse an.';
        } elseif (!self::domainAllowed($email)) {
            $errors['email'] = 'Bitte nutze deine dienstliche Adresse (' . implode(', ', array_map(fn ($d) => '@' . $d, Settings::list('allowed_email_domains'))) . ').';
        }
        if (mb_strlen($password) < self::MIN_PASSWORD) {
            $errors['password'] = 'Das Passwort muss mindestens ' . self::MIN_PASSWORD . ' Zeichen lang sein.';
        }
        if (!$privacyAccepted) {
            $errors['privacy'] = 'Bitte stimme der Datenschutzerklärung zu.';
        }
        if ($errors) {
            throw new HttpException(422, 'Bitte prüfe deine Eingaben.', $errors);
        }

        // Jede Registrierung verschickt eine Mail: Drosselung gegen Mail-Fluten an fremde Adressen
        if (!Throttle::allowMail('register', $email, $ip)) {
            throw new HttpException(429, 'Zu viele Registrierungen in kurzer Zeit. Bitte versuche es in 15 Minuten erneut.');
        }
        $existing = Database::one('SELECT id, name, status FROM users WHERE email = ?', [$email]);
        if ($existing !== null) {
            // Unbestätigte Registrierung: nur den Bestätigungslink neu senden. Name und Passwort werden NICHT
            // überschrieben – sonst könnte jemand eine fremde offene Registrierung mit eigenem Passwort kapern.
            // Wer sein Passwort nicht mehr weiß, nutzt nach der Bestätigung „Passwort vergessen“.
            if ($existing['status'] === 'pending_email') {
                self::sendVerification((int) $existing['id'], $email, (string) $existing['name']);
                return (int) $existing['id'];
            }
            throw new HttpException(422, 'Bitte prüfe deine Eingaben.', ['email' => 'Für diese Adresse gibt es bereits ein Konto. Nutze „Passwort vergessen“, falls nötig.']);
        }

        $id = Database::insert('users', [
            'name' => $name,
            'email' => $email,
            'password_hash' => self::hash($password),
            'role' => 'teacher',
            'status' => 'pending_email',
            'privacy_accepted_at' => now(),
        ]);
        AuditLog::log($id, 'user.registered', 'user', $id);
        self::sendVerification($id, $email, $name);
        return $id;
    }

    public static function domainAllowed(string $email): bool
    {
        $domains = Settings::list('allowed_email_domains');
        if (!$domains) {
            return true;
        }
        $domain = substr(strrchr($email, '@') ?: '', 1);
        foreach ($domains as $d) {
            if ($domain === ltrim($d, '@')) {
                return true;
            }
        }
        return false;
    }

    private static function sendVerification(int $userId, string $email, string $name): void
    {
        $token = Tokens::create($userId, 'verify');
        Mailer::sendTemplate($email, 'verify', ['name' => $name, 'link' => url('/verify/' . $token)]);
    }

    /** Schritt 2: Bestätigungslink → email_verified, Admins werden benachrichtigt. */
    public static function verifyEmail(string $token): array
    {
        $userId = Tokens::consume($token, 'verify');
        if ($userId === null) {
            throw new HttpException(400, 'Der Bestätigungslink ist ungültig oder abgelaufen. Registriere dich bitte erneut.');
        }
        $user = Database::one('SELECT * FROM users WHERE id = ?', [$userId]);
        if ($user === null) {
            throw new HttpException(400, 'Konto nicht gefunden.');
        }
        if ($user['status'] === 'pending_email') {
            Database::run("UPDATE users SET status = 'email_verified', email_verified_at = NOW() WHERE id = ?", [$userId]);
            AuditLog::log($userId, 'user.email_verified', 'user', $userId);
            foreach (Database::all("SELECT email, name FROM users WHERE role = 'admin' AND status = 'active'") as $admin) {
                Mailer::sendTemplate($admin['email'], 'admin_new_registration', [
                    'admin' => $admin['name'], 'name' => $user['name'], 'email' => $user['email'], 'link' => url('/admin'),
                ]);
            }
            $user['status'] = 'email_verified';
        }
        return $user;
    }

    /** Prüft die Anmeldedaten inkl. Drosselung und Kontostatus; liefert die Nutzerzeile. */
    public static function attemptLogin(string $email, string $password, string $ip): array
    {
        $email = self::normalizeEmail($email);
        $keys = Throttle::keys($email, $ip);
        $locked = Throttle::lockedFor($keys);
        if ($locked > 0) {
            throw new HttpException(429, sprintf('Zu viele Fehlversuche. Bitte versuche es in %d Minute(n) erneut.', (int) ceil($locked / 60)));
        }
        $user = Database::one('SELECT * FROM users WHERE email = ?', [$email]);
        // Auch bei unbekannter Adresse hashen, damit die Antwortzeit nichts verrät
        $ok = $user !== null
            ? password_verify($password, $user['password_hash'])
            : password_verify($password, self::DUMMY_HASH);
        if (!$ok) {
            Throttle::fail($keys);
            throw new HttpException(401, 'E-Mail oder Passwort ist falsch.');
        }
        Throttle::clear($keys);

        $msg = match ($user['status']) {
            'active' => null,
            'pending_email' => 'Bitte bestätige zuerst deine E-Mail-Adresse über den Link in der Mail.',
            'email_verified' => 'Dein Konto wartet noch auf die Freischaltung durch die Administration.',
            'rejected' => 'Deine Registrierung wurde abgelehnt.',
            'disabled' => 'Dein Konto ist gesperrt. Wende dich an die Administration.',
            default => 'Anmeldung nicht möglich.',
        };
        if ($msg !== null) {
            throw new HttpException(403, $msg);
        }
        if (password_needs_rehash($user['password_hash'], defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_BCRYPT)) {
            Database::run('UPDATE users SET password_hash = ? WHERE id = ?', [self::hash($password), $user['id']]);
        }
        return $user;
    }

    /** Passwort vergessen: Mail mit Link (1 h). Antwort ist immer gleich, um Konten nicht zu verraten. */
    public static function requestReset(string $email, string $ip = ''): void
    {
        // Gedrosselt, aber ohne Fehlermeldung (verrät nicht, ob es das Konto gibt)
        if (!Throttle::allowMail('reset', self::normalizeEmail($email), $ip)) {
            return;
        }
        $user = Database::one("SELECT id, name, email FROM users WHERE email = ? AND status IN ('active','email_verified')", [self::normalizeEmail($email)]);
        if ($user === null) {
            return;
        }
        $token = Tokens::create((int) $user['id'], 'reset');
        Mailer::sendTemplate($user['email'], 'reset', ['name' => $user['name'], 'link' => url('/reset/' . $token)]);
    }

    public static function resetPassword(string $token, string $password): void
    {
        if (mb_strlen($password) < self::MIN_PASSWORD) {
            throw new HttpException(422, 'Bitte prüfe deine Eingaben.', ['password' => 'Das Passwort muss mindestens ' . self::MIN_PASSWORD . ' Zeichen lang sein.']);
        }
        $userId = Tokens::consume($token, 'reset');
        if ($userId === null) {
            throw new HttpException(400, 'Der Link ist ungültig oder abgelaufen. Fordere bitte einen neuen an.');
        }
        Database::run('UPDATE users SET password_hash = ? WHERE id = ?', [self::hash($password), $userId]);
        // Alle „Angemeldet bleiben“-Tokens ungültig machen; offene Sitzungen erkennen das geänderte Passwort (Auth)
        Tokens::deleteForUser($userId, 'remember');
        AuditLog::log($userId, 'user.password_reset', 'user', $userId);
    }

    // ---- Admin-Aktionen -------------------------------------------------

    private static function target(int $id): array
    {
        $u = Database::one('SELECT * FROM users WHERE id = ?', [$id]);
        if ($u === null) {
            throw new HttpException(404, 'Konto nicht gefunden.');
        }
        return $u;
    }

    public static function approve(int $adminId, int $id): void
    {
        $u = self::target($id);
        if (!in_array($u['status'], ['pending_email', 'email_verified', 'rejected'], true)) {
            throw new HttpException(409, 'Dieses Konto wartet nicht auf Freischaltung.');
        }
        Database::run("UPDATE users SET status = 'active', approved_by = ?, approved_at = NOW(), status_reason = NULL,
                       email_verified_at = COALESCE(email_verified_at, NOW()) WHERE id = ?", [$adminId, $id]);
        Tokens::deleteForUser($id, 'verify');
        AuditLog::log($adminId, 'admin.user_approved', 'user', $id, ['email' => $u['email']]);
        Mailer::sendTemplate($u['email'], 'approved', ['name' => $u['name'], 'link' => url('/login')]);
    }

    public static function reject(int $adminId, int $id, string $reason): void
    {
        $u = self::target($id);
        if (!in_array($u['status'], ['pending_email', 'email_verified'], true)) {
            throw new HttpException(409, 'Nur offene Anfragen können abgelehnt werden.');
        }
        $reason = mb_substr(trim($reason), 0, 500);
        Database::run("UPDATE users SET status = 'rejected', status_reason = ? WHERE id = ?", [$reason ?: null, $id]);
        AuditLog::log($adminId, 'admin.user_rejected', 'user', $id, ['email' => $u['email'], 'reason' => $reason]);
        Mailer::sendTemplate($u['email'], 'rejected', ['name' => $u['name'], 'reason' => $reason]);
    }

    public static function disable(int $adminId, int $id, string $reason = ''): void
    {
        if ($adminId === $id) {
            throw new HttpException(409, 'Du kannst dein eigenes Konto nicht sperren.');
        }
        $u = self::target($id);
        self::guardLastAdmin($u);
        Database::run("UPDATE users SET status = 'disabled', status_reason = ? WHERE id = ?", [mb_substr(trim($reason), 0, 500) ?: null, $id]);
        Tokens::deleteForUser($id, 'remember');
        AuditLog::log($adminId, 'admin.user_disabled', 'user', $id, ['email' => $u['email']]);
    }

    public static function enable(int $adminId, int $id): void
    {
        $u = self::target($id);
        if ($u['status'] !== 'disabled') {
            throw new HttpException(409, 'Dieses Konto ist nicht gesperrt.');
        }
        Database::run("UPDATE users SET status = 'active', status_reason = NULL WHERE id = ?", [$id]);
        AuditLog::log($adminId, 'admin.user_enabled', 'user', $id, ['email' => $u['email']]);
    }

    public static function setRole(int $adminId, int $id, string $role): void
    {
        if (!in_array($role, ['admin', 'teacher'], true)) {
            throw new HttpException(422, 'Unbekannte Rolle.');
        }
        $u = self::target($id);
        if ($role === 'teacher') {
            self::guardLastAdmin($u);
        }
        Database::run('UPDATE users SET role = ? WHERE id = ?', [$role, $id]);
        AuditLog::log($adminId, 'admin.user_role', 'user', $id, ['email' => $u['email'], 'role' => $role]);
    }

    public static function setQuota(int $adminId, int $id, ?int $quotaMb): void
    {
        $u = self::target($id);
        Database::run('UPDATE users SET storage_quota_mb = ? WHERE id = ?', [$quotaMb, $id]);
        AuditLog::log($adminId, 'admin.user_quota', 'user', $id, ['email' => $u['email'], 'quota_mb' => $quotaMb]);
    }

    /** Löscht das Konto samt aller Daten (Fremdschlüssel mit CASCADE) und hochgeladener Dateien. */
    /** Ersten Admin anlegen oder ein bestehendes Konto zum aktiven Admin machen (Setup). @return bool true = neu angelegt */
    public static function ensureAdmin(string $name, string $email, string $password, string $via): bool
    {
        $name = trim($name);
        $email = self::normalizeEmail($email);
        $existing = Database::one('SELECT id FROM users WHERE email = ?', [$email]);
        if ($existing) {
            Database::run("UPDATE users SET name = ?, password_hash = ?, role = 'admin', status = 'active',
                           email_verified_at = COALESCE(email_verified_at, NOW()), approved_at = COALESCE(approved_at, NOW()) WHERE id = ?",
                [$name, self::hash($password), $existing['id']]);
            AuditLog::log(null, 'admin.user_role', 'user', (int) $existing['id'], ['email' => $email, 'role' => 'admin', 'via' => $via]);
            return false;
        }
        $id = Database::insert('users', [
            'name' => $name, 'email' => $email, 'password_hash' => self::hash($password),
            'role' => 'admin', 'status' => 'active', 'email_verified_at' => now(), 'approved_at' => now(),
            'privacy_accepted_at' => now(),
        ]);
        AuditLog::log(null, 'admin.user_created', 'user', $id, ['email' => $email, 'role' => 'admin', 'via' => $via]);
        return true;
    }

    public static function delete(?int $actorId, int $id): void
    {
        $u = self::target($id);
        self::guardLastAdmin($u);
        $files = Database::all('SELECT path FROM media WHERE user_id = ?', [$id]);
        Avatar::deleteFiles($id);
        Database::run('DELETE FROM users WHERE id = ?', [$id]);
        AuditLog::forgetDeletedUsers($id);
        foreach ($files as $f) {
            $path = CN_ROOT . '/storage/uploads/' . basename((string) $f['path']);
            if (is_file($path)) {
                unlink($path);
            }
        }
        AuditLog::log($actorId === $id ? null : $actorId, $actorId === $id ? 'user.self_deleted' : 'admin.user_deleted', 'user', $id, ['email_domain' => substr(strrchr($u['email'], '@') ?: '', 1)]);
    }

    private static function guardLastAdmin(array $u): void
    {
        if ($u['role'] === 'admin' && $u['status'] === 'active') {
            $count = (int) Database::value("SELECT COUNT(*) FROM users WHERE role = 'admin' AND status = 'active'");
            if ($count <= 1) {
                throw new HttpException(409, 'Das ist der letzte aktive Admin – lege zuerst einen weiteren Admin an.');
            }
        }
    }
}
