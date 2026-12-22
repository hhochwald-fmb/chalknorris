<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Unit;

use ChalkNorris\Services\ScreenContent;
use PHPUnit\Framework\TestCase;

final class BackgroundTest extends TestCase
{
    public function testAbstractBackgroundKeepsPatternAndColors(): void
    {
        $bg = ScreenContent::normalizeBackground(['type' => 'abstract', 'value' => 'waves', 'c1' => '#AABBCC', 'c2' => '#112233', 'x' => 'weg'], 1);
        $this->assertSame(['type' => 'abstract', 'value' => 'waves', 'c1' => '#aabbcc', 'c2' => '#112233'], $bg);
    }

    public function testAbstractBackgroundRejectsBadValues(): void
    {
        $bg = ScreenContent::normalizeBackground(['type' => 'abstract', 'value' => 'waves', 'c1' => 'red;}', 'c2' => 'url(x)'], 1);
        $this->assertSame('#4facfe', $bg['c1']);
        $this->assertSame('#1e3c72', $bg['c2']);
        $this->assertSame('preset', ScreenContent::normalizeBackground(['type' => 'abstract', 'value' => '../x'], 1)['type']);
    }

    public function testMotionIsKeptOnlyFromWhitelist(): void
    {
        $bg = ScreenContent::normalizeBackground(['type' => 'abstract', 'value' => 'winter', 'c1' => '#1b2a4a', 'c2' => '#eef4ff', 'fx' => 'snow'], 1);
        $this->assertSame('snow', $bg['fx']);
        $this->assertSame(['type' => 'preset', 'value' => 'chalkboard', 'fx' => 'xmas'], ScreenContent::normalizeBackground(['type' => 'preset', 'value' => 'chalkboard', 'fx' => 'xmas'], 1));
        $this->assertArrayNotHasKey('fx', ScreenContent::normalizeBackground(['type' => 'color', 'value' => '#ffffff', 'fx' => 'evil();'], 1));
        // Bewegung bleibt auch erhalten, wenn der Grund-Hintergrund ungültig ist
        $this->assertSame('stars', ScreenContent::normalizeBackground(['type' => 'quatsch', 'fx' => 'stars'], 1)['fx']);
    }

    public function testWidgetLookWhitelist(): void
    {
        $m = new \ReflectionMethod(ScreenContent::class, 'look');
        $this->assertSame(['style' => 'shapes', 'color' => 'teal'], $m->invoke(null, ['style' => 'shapes', 'color' => 'teal']));
        $this->assertSame(['style' => 'auto', 'color' => 'blue'], $m->invoke(null, ['style' => 'evil;}', 'color' => 'blue']));
        $this->assertNull($m->invoke(null, ['style' => 'x', 'color' => 'y']));
    }
}
