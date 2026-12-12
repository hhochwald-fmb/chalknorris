<!DOCTYPE html>
<html lang="de">
<head>
<?= \ChalkNorris\Core\View::partial('partials/head', get_defined_vars()) ?>
<link rel="stylesheet" href="<?= e(asset('css/widgets.css')) ?>">
<?php foreach (($styles ?? ['css/editor.css']) as $css): ?>
<link rel="stylesheet" href="<?= e(asset($css)) ?>">
<?php endforeach; ?>
</head>
<?= $content ?>
</html>
