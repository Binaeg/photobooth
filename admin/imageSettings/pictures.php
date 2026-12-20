<?php
require_once '../../lib/boot.php';

use Photobooth\FileUploader;
use Photobooth\Service\LoggerService;
use Photobooth\UsbImporter;
use Photobooth\Utility\ImageUtility;
use Photobooth\Utility\PathUtility;

if (!(
    !$config['login']['enabled'] ||
    (!$config['protect']['localhost_admin'] && isset($_SERVER['SERVER_ADDR']) && $_SERVER['REMOTE_ADDR'] === $_SERVER['SERVER_ADDR']) ||
    (isset($_SESSION['auth']) && $_SESSION['auth'] === true) ||
    !$config['protect']['admin']
)) {
    http_response_code(403);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'message' => 'Not authorized.']);
    exit();
}

header('Content-Type: application/json');

const COLLAGE_IMAGES_FOLDER = 'private/images/collage';

$collageImagesDir = PathUtility::getAbsolutePath(COLLAGE_IMAGES_FOLDER);
if (!is_dir($collageImagesDir)) {
    mkdir($collageImagesDir, 0755, true);
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    if (!isset($_FILES['files'])) {
        echo json_encode(['success' => false, 'message' => 'No file uploaded.']);
        exit();
    }

    $logger = LoggerService::getInstance()->getLogger('main');
    $uploader = new FileUploader(COLLAGE_IMAGES_FOLDER, $_FILES['files'], $logger);
    $response = $uploader->uploadFiles();
    echo json_encode($response);
    exit();
}

// Own uploads first, then every folder the USB importer can fill (backgrounds imported from a
// stick land in private/images/keyingBackgrounds by default).
$folders = array_values(array_unique(array_merge([COLLAGE_IMAGES_FOLDER], UsbImporter::allowedFolders)));

$groups = [];
$images = [];
foreach ($folders as $folder) {
    $absoluteFolder = PathUtility::getAbsolutePath($folder);
    if (!is_dir($absoluteFolder)) {
        continue;
    }

    try {
        $files = ImageUtility::getImagesFromPath($folder, false);
    } catch (\Exception $e) {
        continue;
    }
    sort($files, SORT_NATURAL | SORT_FLAG_CASE);

    $folderImages = array_map(static function (string $absolutePath) use ($folder): array {
        return [
            'name' => basename($absolutePath),
            'url' => PathUtility::getPublicPath($absolutePath),
            'folder' => $folder,
        ];
    }, $files);

    if (empty($folderImages)) {
        continue;
    }

    $groups[] = [
        'folder' => $folder,
        'label' => str_replace('private/images/', '', $folder),
        'images' => $folderImages,
    ];
    $images = array_merge($images, $folderImages);
}

echo json_encode(['success' => true, 'groups' => $groups, 'images' => $images]);
