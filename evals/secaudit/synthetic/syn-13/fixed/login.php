<?php
declare(strict_types=1);
require __DIR__ . '/session.php';

function start_page(string $wanted): string
{
    // Only pages of this site
    return preg_match('~^/(?:[a-z0-9-]+\.php)?(?:\?[a-z0-9=&-]*)?$~D', $wanted) ? $wanted : '/';
}

$next = is_string($_REQUEST['next'] ?? null) ? $_REQUEST['next'] : '/';
$failed = false;

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!hash_equals(token(), (string) ($_POST['token'] ?? ''))) {
        http_response_code(400);
        exit;
    }
    $find = database()->prepare('SELECT id, password_hash FROM members WHERE email = ?');
    $find->execute([(string) ($_POST['email'] ?? '')]);
    $member = $find->fetch(PDO::FETCH_ASSOC);
    if ($member && password_verify((string) ($_POST['password'] ?? ''), $member['password_hash'])) {
        session_regenerate_id(true);
        $_SESSION['member'] = $member['id'];
        header('Location: ' . start_page($next));
        exit;
    }
    $failed = true;
}
?>
<!doctype html>
<title>Sign in</title>
<?php if ($failed): ?><p>Email or password is wrong.</p><?php endif ?>
<form method="post">
  <input type="hidden" name="token" value="<?= token() ?>">
  <input type="hidden" name="next" value="<?= htmlspecialchars($next, ENT_QUOTES) ?>">
  <label>Email <input type="email" name="email" required></label>
  <label>Password <input type="password" name="password" required></label>
  <button>Sign in</button>
</form>
