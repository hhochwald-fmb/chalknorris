<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Integration;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;
use ChalkNorris\Services\AccountService;
use ChalkNorris\Services\Mailer;
use ChalkNorris\Services\Settings;
use ChalkNorris\Tests\DatabaseTestCase;

/** Abnahme Phase 2: Neue Registrierung kann sich erst nach Freischaltung anmelden; Ablehnung löst Mail aus. */
final class AccountFlowTest extends DatabaseTestCase
{
    private const PW = 'sehr-geheimes-passwort';
    private const IP = '10.0.0.1';

    private function admin(): int
    {
        return Database::insert('users', [
            'name' => 'Ada Admin', 'email' => 'admin@schule.de', 'password_hash' => AccountService::hash(self::PW),
            'role' => 'admin', 'status' => 'active',
        ]);
    }

    private function assertLoginFails(string $email, int $status, string $contains): void
    {
        try {
            AccountService::attemptLogin($email, self::PW, self::IP);
            $this->fail('Login hätte scheitern müssen');
        } catch (HttpException $e) {
            $this->assertSame($status, $e->status);
            $this->assertStringContainsString($contains, $e->getMessage());
        }
    }

    public function testRegistrationNeedsVerificationAndApproval(): void
    {
        $adminId = $this->admin();
        $id = AccountService::register('Lena Lehrerin', 'Lena@Schule.de', self::PW, true);

        $this->assertSame('pending_email', Database::value('SELECT status FROM users WHERE id = ?', [$id]));
        $this->assertLoginFails('lena@schule.de', 403, 'bestätige');

        // Bestätigungslink aus der Mail
        $user = AccountService::verifyEmail($this->tokenFromMail('lena@schule.de', 'verify'));
        $this->assertSame('email_verified', $user['status']);
        $this->assertTrue(
            (bool) array_filter(Mailer::$sent, fn ($m) => $m['to'] === 'admin@schule.de' && str_contains($m['subject'], 'wartet auf Freischaltung')),
            'Admin wurde nicht benachrichtigt'
        );
        $this->assertLoginFails('lena@schule.de', 403, 'Freischaltung');

        // Freischaltung
        AccountService::approve($adminId, $id);
        $this->assertTrue((bool) array_filter(Mailer::$sent, fn ($m) => $m['to'] === 'lena@schule.de' && str_contains($m['subject'], 'freigeschaltet')));
        $row = AccountService::attemptLogin('lena@schule.de', self::PW, self::IP);
        $this->assertSame($id, (int) $row['id']);
        $this->assertSame($adminId, (int) Database::value('SELECT approved_by FROM users WHERE id = ?', [$id]));
    }

    public function testRejectionSendsMailAndBlocksLogin(): void
    {
        $adminId = $this->admin();
        $id = AccountService::register('Max Muster', 'max@schule.de', self::PW, true);
        AccountService::verifyEmail($this->tokenFromMail('max@schule.de', 'verify'));
        Mailer::$sent = [];

        AccountService::reject($adminId, $id, 'Keine Lehrkraft an unserer Schule');

        $this->assertCount(1, Mailer::$sent);
        $this->assertSame('max@schule.de', Mailer::$sent[0]['to']);
        $this->assertStringContainsString('Keine Lehrkraft an unserer Schule', Mailer::$sent[0]['body']);
        $this->assertLoginFails('max@schule.de', 403, 'abgelehnt');
    }

    public function testVerifyTokenIsSingleUse(): void
    {
        AccountService::register('Eva', 'eva@schule.de', self::PW, true);
        $token = $this->tokenFromMail('eva@schule.de', 'verify');
        AccountService::verifyEmail($token);
        $this->expectException(HttpException::class);
        AccountService::verifyEmail($token);
    }

    public function testValidation(): void
    {
        try {
            AccountService::register('X', 'kein-mail', 'kurz', false);
            $this->fail('Validierung fehlt');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->status);
            $this->assertEqualsCanonicalizing(['name', 'email', 'password', 'privacy'], array_keys($e->errors));
        }
    }

    public function testAllowedDomainAndClosedRegistration(): void
    {
        Settings::set('allowed_email_domains', 'schickhardt-gymnasium.de');
        try {
            AccountService::register('Tim Test', 'tim@gmail.com', self::PW, true);
            $this->fail('Fremde Domain akzeptiert');
        } catch (HttpException $e) {
            $this->assertArrayHasKey('email', $e->errors);
        }
        $this->assertGreaterThan(0, AccountService::register('Tim Test', 'tim@schickhardt-gymnasium.de', self::PW, true));

        Settings::set('registration_enabled', '0');
        $this->expectExceptionMessage('geschlossen');
        AccountService::register('Ina', 'ina@schickhardt-gymnasium.de', self::PW, true);
    }

    public function testThrottleLocksAfterFiveFailures(): void
    {
        $this->admin();
        for ($i = 0; $i < 5; $i++) {
            try {
                AccountService::attemptLogin('admin@schule.de', 'falsch-falsch-falsch', self::IP);
            } catch (HttpException $e) {
                $this->assertSame(401, $e->status);
            }
        }
        // Auch mit richtigem Passwort jetzt gesperrt
        $this->assertLoginFails('admin@schule.de', 429, 'Fehlversuche');
        // Von einem anderen Gerät/IP geht es weiter (gemeinsame Schul-IP soll nicht alle aussperren)
        $row = AccountService::attemptLogin('admin@schule.de', self::PW, '10.0.0.2');
        $this->assertSame('admin@schule.de', $row['email']);
    }

    public function testPasswordReset(): void
    {
        $this->admin();
        AccountService::requestReset('admin@schule.de');
        $token = $this->tokenFromMail('admin@schule.de', 'reset');
        AccountService::resetPassword($token, 'ein-ganz-neues-passwort');
        $this->assertNotEmpty(AccountService::attemptLogin('admin@schule.de', 'ein-ganz-neues-passwort', self::IP));
        // Unbekannte Adresse: keine Mail, kein Fehler
        Mailer::$sent = [];
        AccountService::requestReset('gibtsnicht@schule.de');
        $this->assertSame([], Mailer::$sent);
    }

    public function testLastAdminCannotBeRemoved(): void
    {
        $adminId = $this->admin();
        $this->expectExceptionMessage('letzte aktive Admin');
        AccountService::setRole($adminId, $adminId, 'teacher');
    }

    public function testDeleteRemovesUserData(): void
    {
        $adminId = $this->admin();
        $id = AccountService::register('Del Ete', 'del@schule.de', self::PW, true);
        AccountService::approve($adminId, $id);
        Database::insert('decks', ['user_id' => $id, 'title' => 'Physik 9b']);
        AccountService::delete($adminId, $id);
        $this->assertSame(0, (int) Database::value('SELECT COUNT(*) FROM decks WHERE user_id = ?', [$id]));
        $this->assertNull(Database::one('SELECT id FROM users WHERE id = ?', [$id]));
    }
}
