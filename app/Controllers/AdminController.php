<?php
declare(strict_types=1);

namespace ChalkNorris\Controllers;

use ChalkNorris\Core\Database;
use ChalkNorris\Core\Request;
use ChalkNorris\Core\Response;
use ChalkNorris\Core\View;
use ChalkNorris\Services\Auth;
use ChalkNorris\Services\Maintenance;
use ChalkNorris\Core\Config;

final class AdminController
{
    public function index(Request $req): Response
    {
        $pending = (int) Database::value("SELECT COUNT(*) FROM users WHERE status IN ('pending_email','email_verified')");
        return View::page('admin/index', [
            'title' => 'Administration',
            'user' => Auth::user(),
            'pending' => $pending,
            'cronUrl' => rtrim((string) Config::get('base_url', ''), '/') . '/cron/' . Maintenance::cronToken(),
            'cronLine' => '15 3 * * *  php ' . CN_ROOT . '/bin/cleanup.php',
            'cleanupLast' => Maintenance::lastRun(),
            'scripts' => ['pages/admin.js'],
        ]);
    }
}
