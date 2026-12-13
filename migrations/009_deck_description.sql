-- Beschreibung eines Ablaufs (Stundenziel, Klasse, Hinweise) – optional, in der Bibliothek sichtbar und durchsuchbar
ALTER TABLE decks ADD COLUMN description VARCHAR(1000) NULL AFTER title;
