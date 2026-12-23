<?php
declare(strict_types=1);
require __DIR__ . '/session.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !hash_equals(token(), (string) ($_POST['token'] ?? ''))) {
    http_response_code(400);
    exit;
}
session_destroy();

$pages = ['home' => '/', 'events' => '/events.php'];
header('Location: ' . ($pages[(string) ($_POST['to'] ?? '')] ?? '/'));
