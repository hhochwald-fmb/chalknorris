<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

/** Fehler, der als HTTP-Antwort mit Statuscode und deutscher Meldung endet. */
class HttpException extends \RuntimeException
{
    public function __construct(
        public readonly int $status,
        string $message,
        public readonly array $errors = []
    ) {
        parent::__construct($message, $status);
    }
}
