<?php
declare(strict_types=1);

namespace ChalkNorris\Services;

use ChalkNorris\Core\Config;
use ChalkNorris\Core\Database;
use ChalkNorris\Core\HttpException;

/**
 * Abstimmungen: Fragen bereinigen, Sitzung öffnen/schließen, Stimmen prüfen und auswerten.
 *
 * Quelle der Fragen ist das Umfrage-Widget im Screen; beim Starten und bei jeder Änderung schickt
 * das Display sie mit, hier werden sie bereinigt in polls.questions abgelegt.
 * Stimmen sind anonym: gespeichert wird nur ein HMAC-Hash der zufälligen Geräte-ID (keine IP, kein Name).
 */
final class PollService
{
    public const TYPES = ['mc', 'tf', 'smiley', 'scale', 'words', 'open'];
    public const MAX_QUESTIONS = 20;
    public const WORDS_PER_DEVICE = 3;
    public const WORD_MAX = 25;
    public const OPEN_MAX = 280;
    public const SCALE_MIN = 1;
    public const SCALE_MAX = 10;
    // TODO(Entscheidung): Code nur aus Ziffern 2–9 (Zahlentastatur am Handy, keine Verwechslung 0/O, 1/I).
    private const CODE_ALPHABET = '23456789';

    public const SMILEYS = [
        3 => ['Schlecht', 'Geht so', 'Gut'],
        5 => ['Sehr schlecht', 'Schlecht', 'Geht so', 'Gut', 'Sehr gut'],
    ];

    // ---------------------------------------------------------------- Fragen

    /** Bereinigt die Fragen aus dem Widget. Ungültige Einträge fallen weg. */
    public static function sanitizeQuestions(mixed $raw): array
    {
        $out = [];
        foreach (is_array($raw) ? array_values($raw) : [] as $q) {
            if (!is_array($q) || count($out) >= self::MAX_QUESTIONS) {
                continue;
            }
            $type = in_array($q['type'] ?? '', self::TYPES, true) ? $q['type'] : null;
            if ($type === null) {
                continue;
            }
            $clean = [
                'id' => is_string($q['id'] ?? null) && preg_match('/^[A-Za-z0-9_-]{1,24}$/', $q['id']) ? $q['id'] : 'q' . (count($out) + 1),
                'type' => $type,
                'text' => self::str($q['text'] ?? '', 300),
                'duration' => isset($q['duration']) && is_numeric($q['duration']) && (int) $q['duration'] > 0 ? min(3600, (int) $q['duration']) : null,
            ];
            if ($type === 'mc') {
                $opts = array_values(array_filter(
                    array_map(static fn ($o) => self::str($o, 100), is_array($q['options'] ?? null) ? $q['options'] : []),
                    static fn ($o) => $o !== ''
                ));
                if (count($opts) < 2) {
                    continue;
                }
                $clean['options'] = array_slice($opts, 0, 6);
                $clean['multi'] = (bool) ($q['multi'] ?? false);
            } elseif ($type === 'smiley') {
                $clean['faces'] = (int) ($q['faces'] ?? 5) === 3 ? 3 : 5;
            } elseif ($type === 'scale') {
                $clean['minLabel'] = self::str($q['minLabel'] ?? '', 40);
                $clean['maxLabel'] = self::str($q['maxLabel'] ?? '', 40);
            }
            $out[] = $clean;
        }
        return $out;
    }

    public static function sanitizeSettings(mixed $raw): array
    {
        $raw = is_array($raw) ? $raw : [];
        return [
            'moderate' => (bool) ($raw['moderate'] ?? false),
            'keepResults' => (bool) ($raw['keepResults'] ?? false),
        ];
    }

    /** Antwortmöglichkeiten einer Frage (für Auswahl-Typen). */
    public static function labels(array $q): array
    {
        return match ($q['type']) {
            'mc' => $q['options'],
            'tf' => ['Wahr', 'Falsch'],
            'smiley' => self::SMILEYS[$q['faces'] ?? 5],
            'scale' => array_map('strval', range(self::SCALE_MIN, self::SCALE_MAX)),
            default => [],
        };
    }

    // ---------------------------------------------------------------- Lebenszyklus

    /** Legt die Abstimmung zum Widget an oder aktualisiert Fragen und Einstellungen. */
    public static function ensure(int $screenId, string $widgetUid, array $questions, array $settings): array
    {
        if (!preg_match('/^[A-Za-z0-9_-]{1,40}$/', $widgetUid)) {
            throw new HttpException(422, 'Ungültiges Widget.');
        }
        $qJson = json_encode($questions, JSON_UNESCAPED_UNICODE);
        $sJson = json_encode($settings, JSON_UNESCAPED_UNICODE);
        Database::run(
            'INSERT INTO polls (screen_id, widget_uid, questions, settings) VALUES (?, ?, ?, ?)
             ON DUPLICATE KEY UPDATE questions = VALUES(questions), settings = VALUES(settings)',
            [$screenId, $widgetUid, $qJson, $sJson]
        );
        $poll = Database::one('SELECT * FROM polls WHERE screen_id = ? AND widget_uid = ?', [$screenId, $widgetUid]);
        // Frage-Index im gültigen Bereich halten, falls Fragen gelöscht wurden
        $max = max(0, count($questions) - 1);
        if ((int) $poll['current_question'] > $max) {
            Database::run('UPDATE polls SET current_question = ? WHERE id = ?', [$max, $poll['id']]);
            $poll['current_question'] = $max;
        }
        return $poll;
    }

    public static function open(array $poll): void
    {
        if (count(self::questions($poll)) === 0) {
            throw new HttpException(422, 'Lege zuerst mindestens eine Frage an.');
        }
        $code = $poll['join_code'] ?: self::newCode();
        Database::run(
            "UPDATE polls SET status = 'open', join_code = ?, opened_at = NOW(), closed_at = NULL WHERE id = ?",
            [$code, $poll['id']]
        );
    }

    public static function close(array $poll): void
    {
        $snapshot = null;
        if (self::settings($poll)['keepResults']) {
            $all = [];
            foreach (self::questions($poll) as $i => $q) {
                $all[] = ['question' => $q['text'], 'type' => $q['type'], 'results' => self::results($poll, $i, false)];
            }
            $snapshot = json_encode($all, JSON_UNESCAPED_UNICODE);
        }
        Database::run(
            "UPDATE polls SET status = 'closed', closed_at = NOW(), results_snapshot = COALESCE(?, results_snapshot) WHERE id = ?",
            [$snapshot, $poll['id']]
        );
    }

    /** Alle Stimmen löschen und zurück zur ersten Frage. */
    public static function reset(array $poll): void
    {
        Database::transaction(static function () use ($poll): void {
            Database::run('DELETE FROM poll_votes WHERE poll_id = ?', [$poll['id']]);
            Database::run("UPDATE polls SET current_question = 0, status = IF(status = 'closed', 'draft', status), results_snapshot = NULL WHERE id = ?", [$poll['id']]);
        });
    }

    /** Kennung einer Display-Stimme (Zufallswert je Berührung, kein Bezug zu einem Gerät). */
    public static function displayHash(): string
    {
        return 'display:' . bin2hex(random_bytes(16));
    }

    /**
     * Tafel-Modus: einen Tipp am Display zurücknehmen. Nur Display-Stimmen der laufenden Frage,
     * Stimmen von Schülergeräten bleiben unangetastet.
     */
    public static function undoDisplayVote(array $poll, int $voteId): void
    {
        if ($poll['status'] !== 'open') {
            throw new HttpException(409, 'Die Abstimmung ist beendet.');
        }
        $deleted = Database::run(
            "DELETE FROM poll_votes WHERE id = ? AND poll_id = ? AND question_index = ? AND device_hash LIKE 'display:%'",
            [$voteId, $poll['id'], (int) $poll['current_question']]
        )->rowCount();
        if ($deleted === 0) {
            throw new HttpException(404, 'Dieser Tipp lässt sich nicht mehr zurücknehmen.');
        }
    }

    public static function setQuestion(array $poll, int $index): void
    {
        $n = count(self::questions($poll));
        if ($index < 0 || $index >= $n) {
            throw new HttpException(422, 'Diese Frage gibt es nicht.');
        }
        Database::run('UPDATE polls SET current_question = ? WHERE id = ?', [$index, $poll['id']]);
    }

    public static function setResultsVisible(array $poll, bool $visible): void
    {
        Database::run('UPDATE polls SET results_visible = ? WHERE id = ?', [$visible ? 1 : 0, $poll['id']]);
    }

    private static function newCode(): string
    {
        for ($try = 0; $try < 50; $try++) {
            $code = '';
            for ($i = 0; $i < 6; $i++) {
                $code .= self::CODE_ALPHABET[random_int(0, strlen(self::CODE_ALPHABET) - 1)];
            }
            if (Database::value('SELECT 1 FROM polls WHERE join_code = ?', [$code]) === null) {
                return $code;
            }
        }
        throw new HttpException(503, 'Es konnte kein freier Code erzeugt werden. Bitte versuche es erneut.');
    }

    // ---------------------------------------------------------------- Stimmen

    /** Gerätekennung → Hash pro Abstimmung (gleiches Gerät, andere Abstimmung = anderer Hash). */
    public static function deviceHash(int $pollId, string $deviceKey): string
    {
        return hash_hmac('sha256', 'vote:' . $pollId . ':' . $deviceKey, (string) Config::get('app_secret'));
    }

    /**
     * Prüft und speichert eine Stimme. $display = Stimme am Display (jede Berührung zählt).
     * @return int Anzahl der Antworten dieses Geräts zur aktuellen Frage danach
     */
    public static function vote(array $poll, int $questionIndex, mixed $answer, string $deviceHash, bool $display = false): int
    {
        if ($poll['status'] !== 'open') {
            throw new HttpException(409, 'Die Abstimmung ist beendet.');
        }
        $cur = (int) $poll['current_question'];
        if ($questionIndex !== $cur) {
            throw new HttpException(409, 'Die Frage hat gewechselt. Bitte antworte auf die neue Frage.');
        }
        $q = self::questions($poll)[$cur] ?? null;
        if ($q === null) {
            throw new HttpException(409, 'Diese Frage gibt es nicht mehr.');
        }
        if ($display && in_array($q['type'], ['words', 'open'], true)) {
            throw new HttpException(422, 'Texteingaben gehen nur über den QR-Code.');
        }
        $clean = self::validateAnswer($q, $answer);
        $approved = 1;
        if (isset($clean['text'])) {
            if (self::filtered($clean['text'])) {
                throw new HttpException(422, 'Bitte formuliere deine Antwort anders.');
            }
            $approved = self::settings($poll)['moderate'] ? 0 : 1;
        }

        $limit = $q['type'] === 'words' ? self::WORDS_PER_DEVICE : 1;
        $used = (int) Database::value(
            'SELECT COUNT(*) FROM poll_votes WHERE poll_id = ? AND question_index = ? AND device_hash = ?',
            [$poll['id'], $cur, $deviceHash]
        );
        if ($used >= $limit) {
            throw new HttpException(409, $limit === 1 ? 'Du hast bei dieser Frage schon abgestimmt.' : 'Du hast schon ' . $limit . ' Wörter geschickt.');
        }
        try {
            Database::insert('poll_votes', [
                'poll_id' => $poll['id'],
                'question_index' => $cur,
                'device_hash' => $deviceHash,
                'slot' => $used,
                'answer' => json_encode($clean, JSON_UNESCAPED_UNICODE),
                'approved' => $approved,
            ]);
        } catch (\PDOException $e) {
            // Eindeutiger Schlüssel: gleichzeitige zweite Stimme desselben Geräts
            if ($e->getCode() === '23000') {
                throw new HttpException(409, 'Du hast bei dieser Frage schon abgestimmt.');
            }
            throw $e;
        }
        return $used + 1;
    }

    /** Antwort je Fragetyp prüfen und normalisieren. */
    public static function validateAnswer(array $q, mixed $a): array
    {
        $a = is_array($a) ? $a : [];
        $bad = static fn () => new HttpException(422, 'Ungültige Antwort.');
        switch ($q['type']) {
            case 'mc':
                $n = count($q['options']);
                $choices = $a['choices'] ?? (isset($a['choice']) ? [$a['choice']] : []);
                if (!is_array($choices)) {
                    throw $bad();
                }
                $choices = array_values(array_unique(array_map('intval', array_filter($choices, 'is_numeric'))));
                sort($choices);
                if (!$choices || ($choices[0] < 0) || end($choices) >= $n || (!$q['multi'] && count($choices) > 1)) {
                    throw $bad();
                }
                return ['choices' => $choices];
            case 'tf':
            case 'smiley':
                $n = count(self::labels($q));
                $c = $a['choice'] ?? null;
                if (!is_numeric($c) || (int) $c < 0 || (int) $c >= $n) {
                    throw $bad();
                }
                return ['choice' => (int) $c];
            case 'scale':
                $v = $a['value'] ?? null;
                if (!is_numeric($v) || (int) $v < self::SCALE_MIN || (int) $v > self::SCALE_MAX) {
                    throw $bad();
                }
                return ['value' => (int) $v];
            case 'words':
            case 'open':
                $max = $q['type'] === 'words' ? self::WORD_MAX : self::OPEN_MAX;
                $text = is_string($a['text'] ?? null) ? trim(preg_replace('/\s+/u', ' ', $a['text']) ?? '') : '';
                // Steuerzeichen entfernen
                $text = preg_replace('/[\x00-\x1F\x7F]/u', '', $text) ?? '';
                if ($text === '') {
                    throw new HttpException(422, 'Bitte schreib etwas.');
                }
                if (mb_strlen($text) > $max) {
                    throw new HttpException(422, "Höchstens $max Zeichen.");
                }
                return ['text' => $text];
        }
        throw $bad();
    }

    /** Wortfilter des Admins: ganze Wörter; Eintrag mit * am Ende = Wortanfang. */
    public static function filtered(string $text): bool
    {
        $words = preg_split('/[^\p{L}\p{N}]+/u', mb_strtolower($text)) ?: [];
        foreach (Settings::list('word_filter') as $f) {
            $prefix = str_ends_with($f, '*');
            $f = rtrim($f, '*');
            if ($f === '') {
                continue;
            }
            foreach ($words as $w) {
                if ($w === $f || ($prefix && str_starts_with($w, $f))) {
                    return true;
                }
            }
        }
        return false;
    }

    /** Einzelnen Freitext-Eintrag ausblenden/freigeben. */
    public static function moderate(array $poll, int $voteId, ?bool $hidden, ?bool $approved): void
    {
        $sets = [];
        $params = [];
        if ($hidden !== null) {
            $sets[] = 'hidden = ?';
            $params[] = $hidden ? 1 : 0;
        }
        if ($approved !== null) {
            $sets[] = 'approved = ?';
            $params[] = $approved ? 1 : 0;
        }
        if (!$sets) {
            return;
        }
        $params[] = $voteId;
        $params[] = $poll['id'];
        $n = Database::run('UPDATE poll_votes SET ' . implode(', ', $sets) . ' WHERE id = ? AND poll_id = ?', $params)->rowCount();
        if ($n === 0 && Database::value('SELECT 1 FROM poll_votes WHERE id = ? AND poll_id = ?', [$voteId, $poll['id']]) === null) {
            throw new HttpException(404, 'Eintrag nicht gefunden.');
        }
    }

    // ---------------------------------------------------------------- Auswertung

    /** Kennung des Stands: ändert sich bei jeder neuen Stimme, Moderation oder Statusänderung. */
    public static function version(array $poll): string
    {
        $v = Database::one(
            'SELECT COUNT(*) n, COALESCE(MAX(id), 0) m, COALESCE(SUM(hidden), 0) h, COALESCE(SUM(approved), 0) a
             FROM poll_votes WHERE poll_id = ? AND question_index = ?',
            [$poll['id'], (int) $poll['current_question']]
        );
        return substr(md5(implode('|', [
            $poll['status'], $poll['current_question'], $poll['results_visible'], $poll['join_code'],
            md5((string) $poll['questions']), $v['n'], $v['m'], $v['h'], $v['a'],
        ])), 0, 16);
    }

    /** Ergebnisse einer Frage. $withEntries: Freitexte einzeln (nur für die Lehrkraft). */
    public static function results(array $poll, int $index, bool $withEntries = true): array
    {
        $q = self::questions($poll)[$index] ?? null;
        if ($q === null) {
            return ['kind' => 'none', 'total' => 0];
        }
        $rows = Database::all(
            'SELECT id, answer, hidden, approved FROM poll_votes WHERE poll_id = ? AND question_index = ? ORDER BY id',
            [$poll['id'], $index]
        );
        $total = count($rows);
        switch ($q['type']) {
            case 'mc':
            case 'tf':
            case 'smiley':
                $labels = self::labels($q);
                $counts = array_fill(0, count($labels), 0);
                foreach ($rows as $r) {
                    $a = json_decode($r['answer'], true);
                    foreach ($a['choices'] ?? [$a['choice'] ?? -1] as $c) {
                        if (isset($counts[$c])) {
                            $counts[$c]++;
                        }
                    }
                }
                return ['kind' => 'counts', 'labels' => $labels, 'counts' => $counts, 'total' => $total];
            case 'scale':
                $counts = array_fill(0, self::SCALE_MAX - self::SCALE_MIN + 1, 0);
                $sum = 0;
                foreach ($rows as $r) {
                    $v = (int) (json_decode($r['answer'], true)['value'] ?? 0);
                    if ($v >= self::SCALE_MIN && $v <= self::SCALE_MAX) {
                        $counts[$v - self::SCALE_MIN]++;
                        $sum += $v;
                    }
                }
                return ['kind' => 'scale', 'counts' => $counts, 'mean' => $total ? round($sum / $total, 1) : null, 'total' => $total];
            case 'words':
            case 'open':
                $visible = [];
                $entries = [];
                foreach ($rows as $r) {
                    $text = (string) (json_decode($r['answer'], true)['text'] ?? '');
                    if ($withEntries) {
                        $entries[] = ['id' => (int) $r['id'], 'text' => $text, 'hidden' => (bool) $r['hidden'], 'approved' => (bool) $r['approved']];
                    }
                    if (!$r['hidden'] && $r['approved']) {
                        $visible[] = ['id' => (int) $r['id'], 'text' => $text];
                    }
                }
                $res = ['kind' => $q['type'], 'total' => $total, 'pending' => count(array_filter($rows, static fn ($r) => !$r['approved'] && !$r['hidden']))];
                if ($q['type'] === 'words') {
                    // Gleiche Wörter zusammenfassen (Groß-/Kleinschreibung egal), Anzeige in häufigster Schreibweise
                    $groups = [];
                    foreach ($visible as $v) {
                        $k = mb_strtolower($v['text']);
                        $groups[$k] ??= ['text' => $v['text'], 'count' => 0];
                        $groups[$k]['count']++;
                    }
                    usort($groups, static fn ($a, $b) => $b['count'] <=> $a['count'] ?: strcmp($a['text'], $b['text']));
                    $res['words'] = array_slice($groups, 0, 80);
                } else {
                    $res['cards'] = array_slice($visible, -60);
                }
                if ($withEntries) {
                    $res['entries'] = array_slice($entries, -200);
                }
                return $res;
        }
        return ['kind' => 'none', 'total' => 0];
    }

    // ---------------------------------------------------------------- Hilfen

    public static function questions(array $poll): array
    {
        $q = json_decode((string) $poll['questions'], true);
        return is_array($q) ? $q : [];
    }

    public static function settings(array $poll): array
    {
        return self::sanitizeSettings(json_decode((string) ($poll['settings'] ?? ''), true));
    }

    /** Öffentliche Sicht für die Schüler-Seite (ohne Ergebnisse). */
    public static function publicQuestion(array $poll): ?array
    {
        $q = self::questions($poll)[(int) $poll['current_question']] ?? null;
        if ($q === null) {
            return null;
        }
        $out = ['index' => (int) $poll['current_question'], 'type' => $q['type'], 'text' => $q['text']];
        if (in_array($q['type'], ['mc', 'tf', 'smiley'], true)) {
            $out['labels'] = self::labels($q);
        }
        if ($q['type'] === 'mc') {
            $out['multi'] = $q['multi'];
        }
        if ($q['type'] === 'smiley') {
            $out['faces'] = $q['faces'];
        }
        if ($q['type'] === 'scale') {
            $out += ['min' => self::SCALE_MIN, 'max' => self::SCALE_MAX, 'minLabel' => $q['minLabel'], 'maxLabel' => $q['maxLabel']];
        }
        if ($q['type'] === 'words') {
            $out += ['maxLength' => self::WORD_MAX, 'maxEntries' => self::WORDS_PER_DEVICE];
        }
        if ($q['type'] === 'open') {
            $out['maxLength'] = self::OPEN_MAX;
        }
        return $out;
    }

    private static function str(mixed $v, int $max): string
    {
        return is_scalar($v) ? mb_substr(trim((string) $v), 0, $max) : '';
    }
}
