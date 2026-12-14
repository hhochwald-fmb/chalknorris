<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="csrf-token" content="<?= e(\ChalkNorris\Core\Csrf::token()) ?>">
<meta name="cn-sprite" content="<?= e(asset('icons/sprite.svg')) ?>">
<meta name="robots" content="noindex, nofollow">
<?php
// Domains für das Einbetten-Widget (gleiche Prüfung wie die CSP in SecurityHeaders)
$cnEmbed = $cnVideoHosts = $cnPortals = [];
$cnHtmlExt = '0';
try {
    $cnEmbed = \ChalkNorris\Services\Settings::domains('embed_whitelist');
    $cnVideoHosts = \ChalkNorris\Services\Settings::domains('video_hosts');
    $cnHtmlExt = \ChalkNorris\Services\Settings::get('html_external');
    foreach (['youtube', 'vimeo', 'any_https'] as $p) {
        if (\ChalkNorris\Services\Settings::get('video_' . $p) === '1') {
            $cnPortals[] = $p;
        }
    }
} catch (\Throwable) {
}
?>
<meta name="cn-embed" content="<?= e(implode(' ', $cnEmbed)) ?>">
<meta name="cn-video" content="<?= e(implode(' ', $cnPortals)) ?>">
<meta name="cn-html-external" content="<?= $cnHtmlExt === '1' ? '1' : '0' ?>">
<meta name="cn-video-hosts" content="<?= e(implode(' ', $cnVideoHosts)) ?>">
<title><?= e(($title ?? '') !== '' ? $title . ' · ChalkNorris' : 'ChalkNorris') ?></title>
<link rel="icon" href="<?= e(asset('img/favicon.png')) ?>" type="image/png">
<link rel="apple-touch-icon" href="<?= e(asset('img/apple-touch-icon.png')) ?>">
<meta name="theme-color" content="#1f4a3f">
<link rel="stylesheet" href="<?= e(asset('css/fonts.css')) ?>">
<link rel="stylesheet" href="<?= e(asset('css/app.css')) ?>">
<?php foreach (($scripts ?? []) as $s): ?>
<script type="module" src="<?= e(module_url('js/' . $s)) ?>"></script>
<?php endforeach; ?>
