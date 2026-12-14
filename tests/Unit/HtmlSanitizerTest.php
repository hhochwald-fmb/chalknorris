<?php
declare(strict_types=1);

namespace ChalkNorris\Tests\Unit;

use ChalkNorris\Services\HtmlSanitizer;
use PHPUnit\Framework\TestCase;

final class HtmlSanitizerTest extends TestCase
{
    public function testRemovesScriptsHandlersAndStyles(): void
    {
        $out = HtmlSanitizer::clean('<p onclick="x()">Hallo<script>alert(1)</script><style>p{}</style></p><img src=x onerror=y>');
        $this->assertStringNotContainsString('script', $out);
        $this->assertStringNotContainsString('onclick', $out);
        $this->assertStringNotContainsString('onerror', $out);
        $this->assertStringNotContainsString('<img', $out);
        $this->assertStringNotContainsString('<style', $out);
        $this->assertStringContainsString('Hallo', $out);
    }

    public function testKeepsAllowedFormattingAndClasses(): void
    {
        $out = HtmlSanitizer::clean('<b>fett</b> <i>kursiv</i> <span class="tc-red evil">rot</span><ul><li>Punkt</li></ul>');
        $this->assertStringContainsString('<b>fett</b>', $out);
        $this->assertStringContainsString('<i>kursiv</i>', $out);
        $this->assertStringContainsString('class="tc-red"', $out);
        $this->assertStringNotContainsString('evil', $out);
        $this->assertStringContainsString('<li>Punkt</li>', $out);
    }

    public function testKeepsFontSizeAndMarkerClasses(): void
    {
        $out = HtmlSanitizer::clean('<span class="fz-135 ff-hand hl-yellow ff-Evil fz-1234567890123">x</span>');
        $this->assertStringContainsString('class="fz-135 ff-hand hl-yellow"', $out);
        $this->assertStringNotContainsString('Evil', $out);
        $this->assertStringNotContainsString('1234567890123', $out);
    }

    public function testDropsJavascriptLinksAndStyleAttributes(): void
    {
        $out = HtmlSanitizer::clean('<a href="javascript:alert(1)">x</a><span style="color:red">y</span>');
        $this->assertStringNotContainsString('javascript:', $out);
        $this->assertStringNotContainsString('style=', $out);
    }

    public function testKeepsIconPlaceholdersOnlyOnSpans(): void
    {
        $out = HtmlSanitizer::clean('<span class="ic-atom" contenteditable="false"><svg><use href="x"></use></svg></span><b class="ic-atom">b</b><span class="ic-Bad_Name">z</span>');
        $this->assertStringContainsString('<span class="ic-atom"></span>', $out);
        $this->assertStringNotContainsString('svg', $out);
        $this->assertStringNotContainsString('contenteditable', $out);
        $this->assertStringContainsString('<b>b</b>', $out);
        $this->assertStringNotContainsString('Bad_Name', $out);
    }
}
