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
}
