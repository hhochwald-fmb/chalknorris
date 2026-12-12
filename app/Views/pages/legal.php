<?php
// Text im einfachen Format: Absätze durch Leerzeile getrennt, Überschriften beginnen mit „## “
$showTemplate = trim($text) === '';
$body = $showTemplate ? (string) file_get_contents(CN_ROOT . '/app/Views/' . $placeholder . '.txt') : $text;
?>
<section class="page page-narrow prose">
    <h1><?= e($title) ?></h1>
    <?php if ($showTemplate): ?>
        <p class="notice"><?= icon('info') ?> Noch kein Text hinterlegt. Die Administration kann ihn unter „Administration → Einstellungen“ eintragen. Bis dahin gilt diese Vorlage:</p>
    <?php endif; ?>
    <?php foreach (preg_split('/\n{2,}/', trim(str_replace("\r\n", "\n", $body))) as $para): ?>
        <?php if (str_starts_with($para, '## ')): ?>
            <h2><?= e(substr($para, 3)) ?></h2>
        <?php else: ?>
            <p><?= nl2br(e($para)) ?></p>
        <?php endif; ?>
    <?php endforeach; ?>
</section>
