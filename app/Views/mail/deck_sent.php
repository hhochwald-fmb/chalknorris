<?= $sender ?> hat dir einen Ablauf geschickt: „<?= $title ?>“
Hallo <?= $name ?>,

<?= $sender ?> hat dir eine Kopie des Ablaufs „<?= $title ?>“ geschickt. Sie liegt jetzt in deiner Bibliothek (ohne Ordner) und gehört dir – du kannst sie frei bearbeiten.
<?php if ($note !== ''): ?>

Nachricht: <?= $note ?>
<?php endif; ?>

<?= $link ?>
