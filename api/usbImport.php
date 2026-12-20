<?php

/** @var array $config */

require_once '../lib/boot.php';

use Photobooth\Service\LoggerService;
use Photobooth\UsbImporter;

header('Content-Type: application/json');

$logger = LoggerService::getInstance()->getLogger('main');
$logger->debug(basename($_SERVER['PHP_SELF']));

// Same access rules as the admin file uploader
if (!(
    !$config['login']['enabled'] ||
    (!$config['protect']['localhost_admin'] && isset($_SERVER['SERVER_ADDR']) && $_SERVER['REMOTE_ADDR'] === $_SERVER['SERVER_ADDR']) ||
    (isset($_SESSION['auth']) && $_SESSION['auth'] === true) || !$config['protect']['admin']
)) {
    http_response_code(403);
    echo json_encode(['success' => false, 'message' => 'usb_import_not_allowed']);
    exit();
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['success' => false, 'message' => 'Method not allowed']);
    exit();
}

$action = $_POST['action'] ?? 'scan';
$folder = $_POST['folder'] ?? 'private/images/keyingBackgrounds';

$importer = new UsbImporter($logger);

switch ($action) {
    case 'scan':
        $result = $importer->scan();
        break;
    case 'import':
        $result = $importer->import($folder);
        break;
    default:
        http_response_code(400);
        $result = ['success' => false, 'message' => 'Unknown action'];
}

$logger->debug('USB import result', ['action' => $action, 'success' => $result['success'], 'message' => $result['message']]);
echo json_encode($result);
