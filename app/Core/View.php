<?php
declare(strict_types=1);

namespace ChalkNorris\Core;

/** Rendert PHP-Templates aus app/Views; Ausgabe immer mit e() escapen. */
final class View
{
    public static function render(string $template, array $data = [], ?string $layout = 'layouts/app'): string
    {
        $content = self::partial($template, $data);
        if ($layout === null) {
            return $content;
        }
        return self::partial($layout, $data + ['content' => $content]);
    }

    public static function partial(string $template, array $data = []): string
    {
        $file = CN_ROOT . '/app/Views/' . $template . '.php';
        if (!is_file($file)) {
            throw new \RuntimeException("View $template fehlt");
        }
        extract($data, EXTR_SKIP);
        ob_start();
        require $file;
        return (string) ob_get_clean();
    }

    public static function page(string $template, array $data = [], int $status = 200): Response
    {
        return Response::html(self::render($template, $data), $status);
    }
}
