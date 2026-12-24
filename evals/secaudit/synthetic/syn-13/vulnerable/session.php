<?php
declare(strict_types=1);

session_start(['cookie_secure' => true, 'cookie_httponly' => true, 'cookie_samesite' => 'Strict', 'use_strict_mode' => true]);

function database(): PDO
{
    return new PDO(getenv('CLUB_DSN'), getenv('CLUB_DB_USER'), getenv('CLUB_DB_PASSWORD'), [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
}

function token(): string
{
    return $_SESSION['token'] ??= bin2hex(random_bytes(32));
}
