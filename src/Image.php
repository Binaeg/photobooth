<?php

namespace Photobooth;

use GdImage;
use Photobooth\Utility\FontUtility;
use Photobooth\Utility\ImageUtility;
use Photobooth\Utility\PathUtility;
use Photobooth\Utility\QrCodeUtility;

class Image
{
    /**
     * The new filename for the image.
     */
    public string $newFilename;

    /**
     * The debug level for error handling. Set to 0 avoid failing on error.
     */
    public int $debugLevel = 0;

    /**
     * Error counter.
     */
    public int $errorCount = 0;

    /**
     * Array to store error messages.
     */
    public array $errorLog = [];

    /**
     * Indicate source image was modified.
     */
    public bool $imageModified = false;

    /**
     * The quality of the saved jpeg image, from 0 (lowest) to 100 (highest). Default is 80.
     */
    public int $jpegQuality = 80;

    /**
     *
     * Text to Image Difinitions
     *
     */

    /**
     * Font size for the text
     */
    public int $fontSize = 80;

    /**
     * Rotation angle of the font
     */
    public int $fontRotation = 0;

    /**
     * X-coordinate of the starting position for the text
     */
    public int $fontLocationX = 80;

    /**
     * Y-coordinate of the starting position for the text
     */
    public int $fontLocationY = 80;

    /**
     * Color of the font in hexadecimal format (e.g., "#FF0000" for red)
     */
    public string $fontColor = '#ffffff';

    /**
     * File path to the TrueType font file to be used
     */
    public string $fontPath = '';

    /**
     * Text for the first line
     */
    public string $textLine1 = '';

    /**
     * Text for the second line
     */
    public string $textLine2 = '';

    /**
     * Text for the third line
     */
    public string $textLine3 = '';

    /**
     * Vertical spacing between lines of text
     */
    public int $textLineSpacing = 90;

    /**
     *
     * Apply Frame to Image Difinitions
     *
     */

    /**
     * File path to the frame image (PNG)
     */
    public string $framePath = '';

    /**
     * Whether to extend the frame to fit the source image
     */
    public bool $frameExtend = false;

    /**
     * The percentage of extension to the left side of the frame
     */
    public int $frameExtendLeft = 0;

    /**
     * The percentage of extension to the right side of the frame
     */
    public int $frameExtendRight = 0;

    /**
     * The percentage of extension to the bottom of the frame
     */
    public int $frameExtendBottom = 0;

    /**
     * The percentage of extension to the top of the frame
     */
    public int $frameExtendTop = 0;

    /**
     *
     * Add picture to image source Difinitions
     *
     */

    /**
     * The x-coordinate of the top-left corner of the picture to be added.
     */
    public int $addPictureX = 0;

    /**
     * The y-coordinate of the top-left corner of the picture to be added.
     */
    public int $addPictureY = 0;

    /**
     * The width of the picture to be added.
     */
    public int $addPictureWidth = 0;

    /**
     * The height of the picture to be added.
     */
    public int $addPictureHeight = 0;

    /**
     * The rotation angle of the picture to be added (in degrees).
     */
    public int $addPictureRotation = 0;

    /**
     * A flag indicating whether to apply a frame to the picture to be added.
     */
    public bool $addPictureApplyFrame = false;

    /**
     *
     * Add dashed line Definitions
     *
     */

    /**
     * Color of the dashed line.
     */
    public string $dashedLineColor = '';

    /**
     * X-coordinate of the starting point of the dashed line.
     */
    public int $dashedLineStartX = 0;

    /**
     * Y-coordinate of the starting point of the dashed line.
     */
    public int $dashedLineStartY = 0;

    /**
     * X-coordinate of the ending point of the dashed line.
     */
    public int $dashedLineEndX = 0;

    /**
     * Y-coordinate of the ending point of the dashed line.
     */
    public int $dashedLineEndY = 0;

    /**
     *
     * QR Difinitions
     *
     */

    /**
     * Whether or not to rotate the QR code.
     */
    public bool $qrRotate = false;

    /**
     * The position to place the QR code on the image.
     */
    public string $qrPosition = 'bottom-right';

    /**
     * The offset in pixels from the specified QR code position.
     */
    public int $qrOffset = 0;

    /**
     * The size of the QR code, numeric value within the range of 2 to 10 and even.
     */
    public int $qrSize = 4;

    /**
     * @var int $qrMargin The margin size around the QR code, must be in range between 0 and 10.
     */
    public int $qrMargin = 4;

    /**
     * The color to apply to the QR code pixels.
     */
    public string $qrColor = '#ffffff';

    /**
     * The URL to generate a QR code for.
     */
    public string $qrUrl = '';

    /**
     *
     * Polaroid Effect Difinitions
     *
     */

    /**
     * The background color for the polaroid effect in hexadecimal format (e.g., '#c8c8c8').
     */
    public string $polaroidBgColor = '#c8c8c8';

    /**
     * The rotation angle for the polaroid effect in degrees.
     */
    public int $polaroidRotation = 0;

    /**
     * Creates a new filename for the image.
     */
    public static function createNewFilename(string $naming = 'random', string $ext = '.jpg'): string
    {
        if ($naming === 'dateformatted') {
            $name = date('Ymd_His') . $ext;
        } else {
            $name = md5(microtime()) . $ext;
        }
        return $name;
    }

    /**
     * Collect error data and increase errorCount
     */
    public function addErrorData(string|array $errorData): void
    {
        $this->errorCount++;
        $this->errorLog[] = $errorData;
    }

    /**
     * Reset the error count and error log.
     */
    public function errorReset(): void
    {
        $this->errorCount = 0;
        $this->errorLog = [];
    }

    /**
     * Sets the new filename for the image using the specified naming convention.
     */
    public function setNewFilename(string $naming): void
    {
        $this->newFilename = $this->createNewFilename($naming);
    }

    /**
     * Returns the new filename for the image.
     */
    public function getNewFilename(): string
    {
        return $this->newFilename;
    }

    /**
     * Sets the new filename for the image using the specified naming convention and returns the new filename.
     */
    public function setAndGetNewFilename(string $naming): string
    {
        $this->setNewFilename($naming);
        return $this->newFilename;
    }

    /**
     * Parses a hex color string and returns its RGBA components.
     *
     * @param string $hexColor The hex color string to parse.
     * @return array An array containing the red, green, blue, and alpha components.
     * @throws \Exception If the color string is invalid or parsing fails.
     */
    public static function getColorComponents(string $hexColor): array
    {
        try {
            if (strlen($hexColor) < 3) {
                throw new \Exception('Invalid color: too short.');
            }

            if (strlen($hexColor) > 9) {
                throw new \Exception('Invalid color: too long.');
            }

            if ($hexColor[0] !== '#') {
                throw new \Exception('Color HEX must start with "#".');
            }

            while (strlen($hexColor) < 9) {
                $hexColor .= '0';
            }

            $colorComponents = sscanf($hexColor, '#%02x%02x%02x%02x');

            if ($colorComponents !== null) {
                list($r, $g, $b, $a) = $colorComponents;
                return [$r, $g, $b, $a];
            } else {
                throw new \Exception('Color parsing failed: sscanf returned null.');
            }
        } catch (\Exception $e) {

            return [0, 0, 0, 0];
        }
    }

    /**
     * Creates a GD image resource from an image file.
     */
    public function createFromImage(string $image): GdImage|false
    {
        try {
            if (str_contains($image, '/api/randomImg.php')) {
                $query = [];
                parse_str(parse_url($image)['query'] ?? '', $query);
                $dirParam = $query['dir'] ?? null;
                if ($dirParam === null) {
                    throw new \Exception('Missing "dir" parameter for random image path.');
                }
                $path = is_array($dirParam) ? $dirParam[0] ?? '' : $dirParam;
                if ($path === '') {
                    throw new \Exception('Invalid "dir" parameter for random image path.');
                }
                $image = ImageUtility::getRandomImageFromPath($path);
            }

            if (!file_exists($image)) {
                $image = PathUtility::resolveFilePath($image);
            }

            $extension = strtolower(pathinfo($image, PATHINFO_EXTENSION));
            $resource = false;
            switch ($extension) {
                case 'jpg':
                case 'jpeg':
                    $resource = @imagecreatefromjpeg($image);
                    break;
                case 'png':
                    $resource = @imagecreatefrompng($image);
                    break;
                case 'gif':
                    $resource = @imagecreatefromgif($image);
                    break;
                case 'webp':
                    if (function_exists('imagecreatefromwebp')) {
                        $resource = @imagecreatefromwebp($image);
                    }
                    break;
                default:
                    $contents = file_get_contents($image);
                    if ($contents === false) {
                        throw new \Exception('Can\'t read image file: ' . $image);
                    }
                    $resource = @imagecreatefromstring((string)$contents);
                    break;
            }
            if (!$resource) {
                throw new \Exception('Can\'t create GD resource.');
            }
            return $resource;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            return false;
        }
    }

    /**
     * Saves a GD image resource to disk.
     */
    public function saveJpeg(GdImage $sourceResource, string $destination): bool
    {
        try {
            // Save the image to disk
            if (!imagejpeg($sourceResource, $destination, $this->jpegQuality)) {
                throw new \Exception('Error saving image.');
            }

            return true;
        } catch (\Exception $e) {
            // If there is an exception, return false
            $this->addErrorData($e->getMessage());

            return false;
        }
    }

    /**
     * Rotate and resize an image.
     */
    public function rotateResizeImage(GdImage $image, int $degrees, string $bgColor = '#ffffff', bool $useTransparentBackground = false, bool $growCanvas = false): GdImage|false
    {
        if ($degrees % 360 === 0) {
            // No rotation needed for 0, 360, -360, etc.
            return $image;
        }

        $new = $image;
        try {
            // simple rotate if possible and ignore changed dimensions (doesn't need to care about background color)
            $simple_rotate = [-180, -90, 0, 180, 90, 360];
            if (in_array($degrees, $simple_rotate)) {
                $new = imagerotate($image, $degrees, 0);
                if (!$new) {
                    throw new \Exception('Cannot rotate image.');
                }
                // without, 0 degree rotation would loose alpha blending, results in black image
                imagealphablending($new, true);
            } else {
                $old_width = imagesx($image);
                $old_height = imagesy($image);

                if ($useTransparentBackground) {
                    $background = imagecolorallocatealpha($image, 0, 0, 0, 127);
                } else {
                    $colorComponents = self::getColorComponents($bgColor);
                    [$bg_r, $bg_g, $bg_b, $bg_a] = $colorComponents;
                    // color background as defined
                    $background = imagecolorallocatealpha($image, $bg_r, $bg_g, $bg_b, $bg_a);
                }

                // rotate the image
                $rotated = imagerotate($image, $degrees, (int)$background);
                if (!$rotated) {
                    throw new \Exception('Cannot rotate image.');
                }

                if ($growCanvas) {
                    // Keep the full rotated bounding box instead of shrinking it back down to
                    // the original footprint, so tilted placeholders/layers don't get squeezed.
                    if ($useTransparentBackground) {
                        imagesavealpha($rotated, true);
                    }
                    $new = $rotated;
                } else {
                    // Create a new true color image
                    $new = imagecreatetruecolor($old_width, $old_height);
                    if (!$new) {
                        throw new \Exception('Failed to create new image canvas.');
                    }
                    if ($useTransparentBackground) {
                        // Enable transparency
                        imagesavealpha($new, true);
                        imagealphablending($new, false);
                    }
                    if (!imagefill($new, 0, 0, (int)$background)) {
                        throw new \Exception('Cannot fill image.');
                    }

                    // make sure width and/or height fits into old dimensions
                    $rotated = self::resizeImage($rotated, intval($old_width), intval($old_height));
                    if (!$rotated instanceof \GdImage) {
                        throw new \Exception('Failed to resize image.');
                    }
                    // get new dimensions after rotate and resize
                    $new_width = intval(imagesx($rotated));
                    $new_height = intval(imagesy($rotated));

                    // center rotated image
                    $x = intval(($old_width - $new_width) / 2);
                    $y = intval(($old_height - $new_height) / 2);

                    // copy rotated image to new image with old dimensions
                    if (!imagecopy($new, $rotated, $x, $y, 0, 0, $new_width, $new_height)) {
                        throw new \Exception('Cannot copy rotated image to new image.');
                    }
                }
            }
            $this->imageModified = true;
            return $new;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Try to clear cache
            if ($new instanceof \GdImage) {
                unset($new);
            }

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            // Return unmodified resource
            return $image;
        }
    }

    /**
     * Resize an image based on the maximum dimensions.
     */
    public function resizeImage(GdImage $image, int $maxWidth, ?int $maxHeight = null): GdImage|false
    {
        $maxHeight = $maxHeight ?? $maxWidth;
        try {
            $old_width = imagesx($image);
            $old_height = imagesy($image);

            if ($maxWidth <= 0 || $maxHeight <= 0) {
                throw new \Exception('Invalid image maximum dimensions.');
            }

            $scale = min($maxWidth / $old_width, $maxHeight / $old_height);

            $new_width = intval(ceil($scale * $old_width));
            $new_height = intval(ceil($scale * $old_height));

            $new_image = imagescale($image, $new_width, $new_height, IMG_TRIANGLE);
            if (!$new_image) {
                throw new \Exception('Cannot resize image.');
            }
            $this->imageModified = true;
            return $new_image;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            // Return unmodified resource
            return $image;
        }
    }

    /**
     * Resize a PNG image based on the maximum dimensions.
     */
    public function resizePngImage(GdImage $image, int $newWidth, ?int $newHeight = null, bool $keepAspectRatio = false): GdImage|false
    {
        $newHeight = $newHeight ?? $newWidth;
        try {
            $old_width = intval(imagesx($image));
            $old_height = intval(imagesy($image));

            if ($newWidth <= 0 || $newHeight <= 0) {
                throw new \Exception('Invalid image maximum dimensions.');
            }

            if ($keepAspectRatio) {
                $scale = min($newWidth / $old_width, $newHeight / $old_height);
                $newWidth = intval(ceil($scale * $old_width));
                $newHeight = intval(ceil($scale * $old_height));
            }
            $new = imagecreatetruecolor((int)$newWidth, (int)$newHeight);
            if (!$new) {
                throw new \Exception('Cannot create new image.');
            }

            imagealphablending($new, false);
            imagesavealpha($new, true);

            if ($keepAspectRatio) {
                if (!imagecopyresized($new, $image, 0, 0, 0, 0, $newWidth, $newHeight, $old_width, $old_height)) {
                    throw new \Exception('Cannot resize image.');
                }
            } else {
                if (!imagecopyresampled($new, $image, 0, 0, 0, 0, $newWidth, $newHeight, $old_width, $old_height)) {
                    throw new \Exception('Cannot resize image.');
                }
            }

            $this->imageModified = true;
            return $new;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Try to clear cache
            if (isset($new) && $new instanceof \GdImage) {
                unset($new);
            }

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            // Return unmodified resource
            return $image;
        }
    }

    /**
     * Resize and crop an image by center.
     */
    public function resizeCropImage(GdImage $source_file, int $maxWidth, ?int $maxHeight = null): GdImage
    {
        $maxHeight = $maxHeight ?? $maxWidth;
        try {
            $old_width = intval(imagesx($source_file));
            $old_height = intval(imagesy($source_file));

            if ($maxWidth <= 0 || $maxHeight <= 0) {
                throw new \Exception('Invalid image maximum dimensions.');
            }

            $new_width = intval(($old_height * $maxWidth) / $maxHeight);
            $new_height = intval(($old_width * $maxHeight) / $maxWidth);

            settype($maxWidth, 'integer');
            settype($maxHeight, 'integer');

            $new = imagecreatetruecolor(intval($maxWidth), intval($maxHeight));
            if (!$new) {
                throw new \Exception('Cannot create new image.');
            }

            // Keep the source's alpha channel (e.g. PNG logos), instead of compositing it onto
            // the black default background of a fresh truecolor image.
            imagealphablending($new, false);
            imagesavealpha($new, true);
            imagefill($new, 0, 0, (int) imagecolorallocatealpha($new, 0, 0, 0, 127));

            // If the new width is greater than the actual width of the image, then the height is too large and the rest is cut off, or vice versa
            if ($new_width > $old_width) {
                // Cut point by height
                $h_point = intval(($old_height - $new_height) / 2);
                // Copy image
                if (!imagecopyresampled($new, $source_file, 0, 0, 0, $h_point, $maxWidth, $maxHeight, $old_width, $new_height)) {
                    throw new \Exception('Cannot resize and crop image by height.');
                }
            } else {
                // Cut point by width
                $w_point = intval(($old_width - $new_width) / 2);
                if (!imagecopyresampled($new, $source_file, 0, 0, $w_point, 0, $maxWidth, $maxHeight, $new_width, $old_height)) {
                    throw new \Exception('Cannot resize and crop image by width.');
                }
            }

            // Restore default blending so later drawing onto this image composites normally.
            imagealphablending($new, true);

            $this->imageModified = true;
            return $new;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Try to clear cache
            if (isset($new) && $new instanceof GdImage) {
                unset($new);
            }

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            // Return unmodified resource
            return $source_file;
        }
    }

    /**
     * Apply the frame to the source image resource
     */
    public function applyFrame(GdImage $sourceResource): GdImage
    {
        try {
            if ($this->frameExtend) {
                $new_width = intval(imagesx($sourceResource) / (1 - 0.01 * ($this->frameExtendLeft + $this->frameExtendRight)));
                $new_height = intval(imagesy($sourceResource) / (1 - 0.01 * ($this->frameExtendTop + $this->frameExtendBottom)));

                $img = imagecreatetruecolor($new_width, $new_height);
                if (!$img instanceof \GdImage) {
                    throw new \Exception('Cannot create new image.');
                }
                $white = intval(imagecolorallocate($img, 255, 255, 255));

                // We fill in the new white image
                if (!imagefill($img, 0, 0, $white)) {
                    throw new \Exception('Cannot fill image.');
                }

                $image_pos_x = intval(imagesx($img) * 0.01 * $this->frameExtendLeft);
                $image_pos_y = intval(imagesy($img) * 0.01 * $this->frameExtendTop);

                // We copy the image to which we want to apply the frame in our new image.
                if (!imagecopy($img, $sourceResource, $image_pos_x, $image_pos_y, 0, 0, imagesx($sourceResource), imagesy($sourceResource))) {
                    throw new \Exception('Error copying image to new frame.');
                }
            } else {
                $img = $sourceResource;
            }

            $pic_width = imagesx($img);
            $pic_height = imagesy($img);

            $frame = self::createFromImage($this->framePath);
            if (!$frame instanceof \GdImage) {
                throw new \Exception('Failed to create frame from image.');
            }

            $frame = self::resizePngImage($frame, $pic_width, $pic_height);
            if (!$frame) {
                throw new \Exception('Cannot resize Frame.');
            }
            $frame_width = imagesx($frame);
            $frame_height = imagesy($frame);

            $dst_x = 0;
            $dst_y = 0;

            if ($pic_height == $frame_height) {
                $dst_x = intval(($pic_width - $frame_width) / 2);
            } else {
                $dst_y = intval(($pic_height - $frame_height) / 2);
            }

            if (!imagecopy($img, $frame, $dst_x, $dst_y, 0, 0, $frame_width, $frame_height)) {
                throw new \Exception('Error applying frame to image.');
            }

            $this->imageModified = true;
            // Return resource with text applied
            return $img;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Clear cache
            if ($img instanceof GdImage) {
                unset($img);
            }

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            // Return unmodified resource
            return $sourceResource;
        }
    }

    /**
     * Apply text to the source image resource
     */
    public function applyText(GdImage $sourceResource): GdImage
    {
        try {
            $fontPath = PathUtility::getAbsolutePath($this->fontPath);
            $tempFontPath = $_SERVER['DOCUMENT_ROOT'] . '/tempfont.ttf';
            $isTempFont = false;
            $fontSize = $this->fontSize;
            $fontRotation = $this->fontRotation;
            $fontLocationX = $this->fontLocationX;
            $fontLocationY = $this->fontLocationY;
            $textLineSpacing = $this->textLineSpacing;
            // Convert hex color string to RGB values
            $colorComponents = self::getColorComponents($this->fontColor);
            list($r, $g, $b) = $colorComponents;

            // Allocate color and set font
            $color = intval(imagecolorallocate($sourceResource, $r, $g, $b));

            if (PathUtility::isUrl($this->fontPath)) {
                $font = @file_get_contents($this->fontPath);

                if ($font === false) {
                    throw new \Exception('Failed to download font from: ' . $this->fontPath);
                }
                file_put_contents($tempFontPath, $font);
                $fontPath = $tempFontPath;
                $isTempFont = true;
            } else {
                $fontPath = FontUtility::getFontPath($this->fontPath);
            }

            // Add first line of text
            if (!empty($this->textLine1)) {
                if (!imagettftext($sourceResource, $fontSize, $fontRotation, $fontLocationX, $fontLocationY, $color, $fontPath, $this->textLine1)) {
                    throw new \Exception('Could not add first line of text to resource.');
                }
            }

            // Add second line of text
            if (!empty($this->textLine2)) {
                $line2Y = $fontRotation < 45 && $fontRotation > -45 ? $fontLocationY + $textLineSpacing : $fontLocationY;
                $line2X = $fontRotation < 45 && $fontRotation > -45 ? $fontLocationX : $fontLocationX + $textLineSpacing;
                if (!imagettftext($sourceResource, $fontSize, $fontRotation, $line2X, $line2Y, $color, $fontPath, $this->textLine2)) {
                    throw new \Exception('Could not add second line of text to resource.');
                }
            }

            // Add third line of text
            if (!empty($this->textLine3)) {
                $line3Y = $fontRotation < 45 && $fontRotation > -45 ? $fontLocationY + $textLineSpacing * 2 : $fontLocationY;
                $line3X = $fontRotation < 45 && $fontRotation > -45 ? $fontLocationX : $fontLocationX + $textLineSpacing * 2;
                if (!imagettftext($sourceResource, $fontSize, $fontRotation, $line3X, $line3Y, $color, $fontPath, $this->textLine3)) {
                    throw new \Exception('Could not add third line of text to resource.');
                }
            }

            if ($isTempFont && file_exists($tempFontPath)) {
                if (!unlink($tempFontPath)) {
                    $this->addErrorData('Failed to delete tmp font: ' . $tempFontPath);
                }
            }
            $this->imageModified = true;
            // Return resource with text applied
            return $sourceResource;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            // Return unmodified resource
            return $sourceResource;
        }
    }

    /**
     * Apply multiple text objects on the source image resource.
     *
     * @param array<int, array<string, mixed>> $textLayers
     */
    public function applyTextLayers(GdImage $sourceResource, array $textLayers): GdImage
    {
        try {
            foreach ($textLayers as $layer) {
                $text = isset($layer['text']) && is_string($layer['text']) ? $layer['text'] : '';
                if ($text === '') {
                    continue;
                }

                $fontPathSetting = isset($layer['fontPath']) && is_string($layer['fontPath']) && $layer['fontPath'] !== ''
                    ? $layer['fontPath']
                    : $this->fontPath;
                $tempFontPath = $_SERVER['DOCUMENT_ROOT'] . '/tempfont-v2.ttf';
                $isTempFont = false;

                $fontSize = isset($layer['fontSize']) ? max((int) $layer['fontSize'], 1) : $this->fontSize;
                $fontRotation = isset($layer['rotation']) ? (int) $layer['rotation'] : $this->fontRotation;
                $boxX = isset($layer['x']) ? (int) $layer['x'] : $this->fontLocationX;
                $boxY = isset($layer['y']) ? (int) $layer['y'] : $this->fontLocationY;
                $boxWidth = isset($layer['width']) && (int) $layer['width'] > 0 ? (int) $layer['width'] : null;
                $boxHeight = isset($layer['height']) && (int) $layer['height'] > 0 ? (int) $layer['height'] : null;
                $textAlign = isset($layer['textAlign']) && is_string($layer['textAlign']) ? $layer['textAlign'] : 'left';
                $verticalAlign = isset($layer['verticalAlign']) && is_string($layer['verticalAlign']) ? $layer['verticalAlign'] : 'top';
                $fontColor = isset($layer['fontColor']) && is_string($layer['fontColor'])
                    ? $layer['fontColor']
                    : $this->fontColor;

                $colorComponents = self::getColorComponents($fontColor);
                list($r, $g, $b) = $colorComponents;
                $color = intval(imagecolorallocate($sourceResource, $r, $g, $b));

                $outlineWidth = isset($layer['outlineWidth']) ? max(0, min(20, (int) $layer['outlineWidth'])) : 0;
                $outlineColor = $color;
                $outlineOffsets = [];
                if ($outlineWidth > 0) {
                    $outlineColorHex = isset($layer['outlineColor']) && is_string($layer['outlineColor']) ? $layer['outlineColor'] : '#000000';
                    [$or, $og, $ob] = self::getColorComponents($outlineColorHex);
                    $outlineColor = intval(imagecolorallocate($sourceResource, $or, $og, $ob));
                    $outlineOffsets = self::getOutlineOffsets($outlineWidth);
                }

                if (PathUtility::isUrl($fontPathSetting)) {
                    $fontFileData = @file_get_contents($fontPathSetting);
                    if ($fontFileData === false) {
                        throw new \Exception('Failed to download font from: ' . $fontPathSetting);
                    }

                    file_put_contents($tempFontPath, $fontFileData);
                    $fontPath = $tempFontPath;
                    $isTempFont = true;
                } else {
                    $fontPath = FontUtility::getFontPath($fontPathSetting);
                }

                // Re-wrap the text server-side (using the same font/size as the preview) so multi-line
                // boxes break at the same width instead of relying on the raw, un-wrapped string.
                $lines = $boxWidth !== null
                    ? self::wrapTextToWidth($text, $fontSize, $fontPath, $boxWidth)
                    : (preg_split('/\r\n|\r|\n/', $text) ?: [$text]);

                $lineHeight = (int) round($fontSize * 1.16);
                $blockHeight = $lineHeight * count($lines);

                $startY = 0.0;
                if ($boxHeight !== null) {
                    if ($verticalAlign === 'middle') {
                        $startY = ($boxHeight - $blockHeight) / 2;
                    } elseif ($verticalAlign === 'bottom') {
                        $startY = $boxHeight - $blockHeight;
                    }
                }

                $angleRad = deg2rad($fontRotation);
                $cos = cos($angleRad);
                $sin = sin($angleRad);

                foreach ($lines as $index => $line) {
                    if ($line === '') {
                        continue;
                    }

                    $localX = 0.0;
                    if ($boxWidth !== null && $textAlign !== 'left') {
                        $lineWidth = self::measureTextWidth($line, $fontSize, $fontPath);
                        if ($textAlign === 'center') {
                            $localX = ($boxWidth - $lineWidth) / 2;
                        } elseif ($textAlign === 'right') {
                            $localX = $boxWidth - $lineWidth;
                        }
                    }
                    // baseline sits roughly one font size below the top of its own line
                    $localY = $startY + $lineHeight * $index + $fontSize;

                    // rotate the line's offset around the box origin so wrapped/aligned lines
                    // stay stacked along the box's own (possibly rotated) axis
                    $lineX = (int) round($boxX + $localX * $cos + $localY * $sin);
                    $lineY = (int) round($boxY - $localX * $sin + $localY * $cos);

                    // GD has no text stroke: stamp the line in the outline color at every offset
                    // within the outline radius first, then draw the fill on top.
                    foreach ($outlineOffsets as [$offsetX, $offsetY]) {
                        imagettftext($sourceResource, $fontSize, $fontRotation, $lineX + $offsetX, $lineY + $offsetY, $outlineColor, $fontPath, $line);
                    }

                    if (!imagettftext($sourceResource, $fontSize, $fontRotation, $lineX, $lineY, $color, $fontPath, $line)) {
                        throw new \Exception('Could not add v2 text line to resource.');
                    }
                }

                if ($isTempFont && file_exists($tempFontPath)) {
                    if (!unlink($tempFontPath)) {
                        $this->addErrorData('Failed to delete tmp font: ' . $tempFontPath);
                    }
                }
            }

            $this->imageModified = true;
            return $sourceResource;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            if ($this->debugLevel > 1) {
                throw $e;
            }

            return $sourceResource;
        }
    }

    /**
     * Pixel offsets used to fake a text outline of the given radius: points on concentric
     * rings up to $radius, which covers the disc without drawing the text once per pixel of
     * its area.
     *
     * @return array<int, array{0: int, 1: int}>
     */
    private static function getOutlineOffsets(int $radius): array
    {
        $offsets = [];
        // every 2nd ring (always including the outermost) is enough to close the disc, since the
        // glyph shapes themselves are much thicker than a 1px gap
        $radii = range($radius, 1, -2);
        foreach ($radii as $r) {
            // enough angular steps that neighbouring points on this ring are <= 1px apart
            $steps = max(8, (int) ceil(2 * M_PI * $r));
            for ($i = 0; $i < $steps; $i++) {
                $angle = 2 * M_PI * $i / $steps;
                $point = [(int) round(cos($angle) * $r), (int) round(sin($angle) * $r)];
                $offsets[$point[0] . ':' . $point[1]] = $point;
            }
        }

        return array_values($offsets);
    }

    /**
     * Measure the rendered pixel width of a single line of text for the given font/size.
     */
    private static function measureTextWidth(string $text, int $fontSize, string $fontPath): float
    {
        if ($text === '' || $fontPath === '') {
            return 0.0;
        }

        $bbox = imagettfbbox($fontSize, 0, $fontPath, $text);
        if ($bbox === false) {
            return 0.0;
        }

        return (float) abs($bbox[2] - $bbox[0]);
    }

    /**
     * Greedy word-wrap: breaks `$text` into lines that each fit within `$maxWidth` pixels,
     * measured with the same font file/size used for the final render.
     *
     * @return array<int, string>
     */
    private static function wrapTextToWidth(string $text, int $fontSize, string $fontPath, int $maxWidth): array
    {
        $paragraphs = preg_split('/\r\n|\r|\n/', $text) ?: [$text];
        $lines = [];

        foreach ($paragraphs as $paragraph) {
            $words = array_values(array_filter(preg_split('/\s+/', $paragraph) ?: [], static fn (string $word): bool => $word !== ''));

            if (empty($words)) {
                $lines[] = '';
                continue;
            }

            $current = '';
            foreach ($words as $word) {
                $candidate = $current === '' ? $word : $current . ' ' . $word;
                $width = self::measureTextWidth($candidate, $fontSize, $fontPath);

                if ($width > $maxWidth && $current !== '') {
                    $lines[] = $current;
                    $current = $word;
                } else {
                    $current = $candidate;
                }
            }

            if ($current !== '') {
                $lines[] = $current;
            }
        }

        return $lines ?: [''];
    }

    /**
     * Make every pixel close to the given color fully transparent.
     *
     * Mirrors fabric.js' RemoveColor filter used for the editor preview: a pixel is removed when
     * each of its r, g and b channels differs from the target by less than tolerance% of 255.
     *
     * @param float $tolerance Percentage (0-100).
     */
    public function removeColor(GdImage $image, string $hexColor, float $tolerance): GdImage
    {
        [$targetR, $targetG, $targetB] = self::getColorComponents($hexColor);
        $distance = max(0.0, min(100.0, $tolerance)) / 100 * 255;

        if (!imageistruecolor($image)) {
            imagepalettetotruecolor($image);
        }
        imagealphablending($image, false);
        imagesavealpha($image, true);
        $transparent = (int) imagecolorallocatealpha($image, 0, 0, 0, 127);

        $width = imagesx($image);
        $height = imagesy($image);
        for ($y = 0; $y < $height; $y++) {
            for ($x = 0; $x < $width; $x++) {
                $rgba = imagecolorat($image, $x, $y);
                if (
                    abs((($rgba >> 16) & 0xFF) - $targetR) < $distance
                    && abs((($rgba >> 8) & 0xFF) - $targetG) < $distance
                    && abs(($rgba & 0xFF) - $targetB) < $distance
                ) {
                    imagesetpixel($image, $x, $y, $transparent);
                }
            }
        }

        imagealphablending($image, true);
        $this->imageModified = true;

        return $image;
    }

    /**
     * Apply picture layers onto a destination image resource.
     *
     * @param array<int, array<string, mixed>> $imageLayers
     */
    public function applyImageLayers(GdImage $destinationResource, array $imageLayers): GdImage
    {
        try {
            foreach ($imageLayers as $layer) {
                $path = isset($layer['path']) && is_string($layer['path']) ? $layer['path'] : '';
                if ($path === '') {
                    continue;
                }

                $targetX = isset($layer['x']) ? (int) $layer['x'] : 0;
                $targetY = isset($layer['y']) ? (int) $layer['y'] : 0;
                $targetWidth = max(1, isset($layer['width']) ? (int) $layer['width'] : 1);
                $targetHeight = max(1, isset($layer['height']) ? (int) $layer['height'] : 1);
                // Editor rotation angles are clockwise, while GD's imagerotate() rotates
                // counter-clockwise for positive degrees, so the sign must be flipped here.
                $rotation = isset($layer['rotation']) ? -(int) $layer['rotation'] : 0;

                $layerResource = $this->createFromImage($path);
                if (!$layerResource instanceof \GdImage) {
                    continue;
                }

                $layerResource = $this->resizeCropImage($layerResource, $targetWidth, $targetHeight);
                if (!$layerResource instanceof \GdImage) {
                    continue;
                }

                $transparentColor = isset($layer['transparentColor']) && is_string($layer['transparentColor']) ? $layer['transparentColor'] : '';
                if (preg_match('/^#[0-9a-f]{6}$/i', $transparentColor) === 1) {
                    $tolerance = isset($layer['transparentTolerance']) ? (float) $layer['transparentTolerance'] : 10.0;
                    $layerResource = $this->removeColor($layerResource, $transparentColor, $tolerance);
                }

                if ($rotation !== 0) {
                    $layerResource = $this->rotateResizeImage(
                        image: $layerResource,
                        degrees: $rotation,
                        useTransparentBackground: true
                    );
                    if (!$layerResource instanceof \GdImage) {
                        continue;
                    }
                    $targetWidth = imagesx($layerResource);
                    $targetHeight = imagesy($layerResource);
                }

                imagecopy($destinationResource, $layerResource, $targetX, $targetY, 0, 0, $targetWidth, $targetHeight);
            }

            $this->imageModified = true;
            return $destinationResource;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            if ($this->debugLevel > 1) {
                throw $e;
            }

            return $destinationResource;
        }
    }

    /**
     * Set the picture options for adding a picture to image resource.
     */
    public function setAddPictureOptions(int $x, int $y, int $width, int $height, int $rotation, ?bool $applyFrame = null): void
    {
        $this->addPictureX = $x;
        $this->addPictureY = $y;
        $this->addPictureWidth = $width;
        $this->addPictureHeight = $height;
        $this->addPictureRotation = $rotation;
        if ($applyFrame !== null) {
            $this->addPictureApplyFrame = $applyFrame;
        }
    }

    /**
     * Add a picture to the destination image resource.
     */
    public function addPicture(GdImage $imageResource, GdImage $destinationResource): void
    {
        try {
            $dX = (float) $this->addPictureX;
            $dY = (float) $this->addPictureY;
            $width = intval($this->addPictureWidth);
            $height = intval($this->addPictureHeight);
            // The editor's fabric.js group uses originX/originY 'left'/'top', which means the
            // saved x/y is the position of the top-left corner AFTER rotation is applied
            // (fabric rotates around the object's center, then reports where that corner ended
            // up) - not the unrotated corner.
            $angleDeg = (float) $this->addPictureRotation;
            // Editor rotation angles are clockwise, while GD's imagerotate() rotates
            // counter-clockwise for positive degrees, so the sign must be flipped here.
            $degrees = (int) round(-$angleDeg);

            if ($width <= 0 || $height <= 0) {
                throw new \Exception('Invalid image dimensions or maximum dimensions.');
            }

            if (abs($degrees) == 90) {
                $imageResource = self::resizeCropImage($imageResource, $height, $width);
            } else {
                $imageResource = self::resizeCropImage($imageResource, $width, $height);
            }

            if ($this->addPictureApplyFrame) {
                $imageResource = self::applyFrame($imageResource);
            }

            if ($degrees != 0) {
                $imageResource = self::rotateResizeImage(
                    image: $imageResource,
                    degrees: $degrees,
                    useTransparentBackground: true,
                    growCanvas: true
                );
                if (!$imageResource instanceof \GdImage) {
                    throw new \Exception('Failed to rotate and resize image.');
                }
                $newWidth = intval(imagesx($imageResource));
                $newHeight = intval(imagesy($imageResource));
                if (abs($degrees) != 90) {
                    // imagerotate() rotates around the image's center, growing the bounding
                    // box symmetrically. Find where to paste that grown box so the corner point
                    // fabric tracked (the rotated top-left corner of the original, unrotated
                    // box) still lands at (dX, dY).
                    $angleRad = deg2rad($angleDeg);
                    $cosA = cos($angleRad);
                    $sinA = sin($angleRad);
                    // Offset of the unrotated top-left corner from center, rotated by the editor's angle.
                    $cornerOffsetX = (-$width / 2) * $cosA + ($height / 2) * $sinA;
                    $cornerOffsetY = (-$width / 2) * $sinA - ($height / 2) * $cosA;
                    $dX -= $newWidth / 2 + $cornerOffsetX;
                    $dY -= $newHeight / 2 + $cornerOffsetY;
                }
                $width = $newWidth;
                $height = $newHeight;
            }

            $dX = (int) round($dX);
            $dY = (int) round($dY);

            if (!imagecopy($destinationResource, $imageResource, $dX, $dY, 0, 0, $width, $height)) {
                throw new \Exception('Can\'t add image to resource.');
            }
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());
            throw $e;
        }
        $this->imageModified = true;
    }

    /**
     * Draw a dashed line on the specified image resource.
     */
    public function drawDashedLine(GdImage $imageResource): void
    {
        try {
            $dashedLine = [
                $this->dashedLineColor,
                $this->dashedLineColor,
                $this->dashedLineColor,
                $this->dashedLineColor,
                IMG_COLOR_TRANSPARENT,
                IMG_COLOR_TRANSPARENT,
                IMG_COLOR_TRANSPARENT,
                IMG_COLOR_TRANSPARENT,
            ];
            if (!imagesetstyle($imageResource, $dashedLine)) {
                throw new \Exception('Can\'t set the style for line drawing.');
            }
            if (!imageline($imageResource, $this->dashedLineStartX, $this->dashedLineStartY, $this->dashedLineEndX, $this->dashedLineEndY, IMG_COLOR_STYLED)) {
                throw new \Exception('Can\'t draw image line.');
            }
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            return;
        }
        $this->imageModified = true;
    }

    /**
     * Generates a QR code image using the provided URL and configuration settings.
     */
    public function createQr(): GdImage
    {
        try {
            if (empty($this->qrUrl)) {
                throw new \Exception('No URL for QR-Code generation defined.');
            }

            if (!is_numeric($this->qrSize)) {
                throw new \Exception('QR-Size is not numeric.');
            }
            if ($this->qrSize % 2 != 0) {
                throw new \Exception('QR-Size is not even.');
            }
            if ($this->qrSize < 2 || $this->qrSize > 10) {
                throw new \Exception('QR-Size must be 2, 4, 6, 8 or 10.');
            }

            if (!is_numeric($this->qrMargin)) {
                throw new \Exception('QR-Margin is not numeric.');
            }
            if ($this->qrMargin < 0 || $this->qrMargin > 10) {
                throw new \Exception('QR-Size must be in range between 0 and 10.');
            }

            $size = $this->qrSize * 40;
            $margin = (int)($size / 100 * $this->qrMargin);
            $result = QrCodeUtility::create($this->qrUrl, '', $size, $margin);
            $qrCodeImage = imagecreatefromstring($result->getString());

            if (!$qrCodeImage) {
                throw new \Exception('Failed to create image from QR code.');
            }

            if ($this->qrRotate) {
                if (!imagerotate($qrCodeImage, 90, 0)) {
                    throw new \Exception('Unable to rotate QR-Code-Image.');
                }
            }
            if ($this->qrColor != '#ffffff') {
                $qrwidth = imagesx($qrCodeImage);
                $qrheight = imagesy($qrCodeImage);
                $colorComponents = self::getColorComponents($this->qrColor);
                list($r, $g, $b) = $colorComponents;

                $selected = intval(imagecolorallocate($qrCodeImage, $r, $g, $b));

                for ($xpos = 0; $xpos < $qrwidth; $xpos++) {
                    for ($ypos = 0; $ypos < $qrheight; $ypos++) {
                        $currentcolor = intval(imagecolorat($qrCodeImage, $xpos, $ypos));
                        $parts = imagecolorsforindex($qrCodeImage, $currentcolor);

                        if ($parts['red'] == 255 && $parts['green'] == 255 && $parts['blue'] == 255) {
                            imagesetpixel($qrCodeImage, $xpos, $ypos, $selected);
                        }
                    }
                }
            }
            return $qrCodeImage;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());
            throw $e;
        }
    }

    /**
     * Generates a QR code and displays it as a PNG image.
     */
    public function showQR(): void
    {
        try {
            // Generate the QR code
            $qrCode = $this->createQr();

            // Display the QR code as a PNG image
            imagepng($qrCode);
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // If an exception is caught, display the error message
            echo $e->getMessage();
        }
    }

    /**
     * Generates a QR code and saves it to a specified destination path.
     */
    public function saveQr(string $destination): bool
    {
        try {
            if (empty($destination)) {
                throw new \Exception('No destination path given.');
            }

            // Generate the QR code
            $qrCode = $this->createQr();

            // Save the QR code as a PNG image to the specified destination path
            if (!imagepng($qrCode, $destination)) {
                throw new \Exception('Unable to save QR code to ' . $destination);
            }

            // Return true if the QR code was successfully saved
            return true;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // If an exception is caught, return false
            return false;
        }
    }

    /**
     * Applies a generated QR code image to an existing image resource.
     */
    public function applyQr(GdImage $qrCode, GdImage $imageResource): GdImage
    {
        try {
            if (!is_numeric($this->qrOffset)) {
                throw new \Exception('QR-Offset is not numeric.');
            }
            $offset = $this->qrOffset;

            $width = imagesx($imageResource);
            $height = imagesy($imageResource);
            $qrWidth = imagesx($qrCode);
            $qrHeight = imagesy($qrCode);

            switch ($this->qrPosition) {
                case 'topLeft':
                    $x = $offset;
                    $y = $offset;
                    break;
                case 'top':
                    $x = ($width - $qrWidth) / 2;
                    $y = $offset;
                    break;
                case 'topRight':
                    $x = $width - ($qrWidth + $offset);
                    $y = $offset;
                    break;
                case 'right':
                    $x = $width - $qrWidth - $offset;
                    $y = ($height - $qrHeight) / 2;
                    break;
                case 'bottomRight':
                    $x = $width - ($qrWidth + $offset);
                    $y = $height - ($qrHeight + $offset);
                    break;
                case 'bottom':
                    $x = ($width - $qrWidth) / 2;
                    $y = $height - $qrHeight - $offset;
                    break;
                case 'bottomLeft':
                    $x = $offset;
                    $y = $height - ($qrHeight + $offset);
                    break;
                case 'left':
                    $x = $offset;
                    $y = ($height - $qrHeight) / 2;
                    break;
                default:
                    $x = $width - ($qrWidth + $offset);
                    $y = $height - ($qrHeight + $offset);
                    break;
            }

            if (!imagecopy($imageResource, $qrCode, $x, $y, 0, 0, $qrWidth, $qrHeight)) {
                throw new \Exception('Can not apply QR Code onto image.');
            }
            // Try to clear cache
            if ($qrCode instanceof GdImage) {
                unset($qrCode);
            }
            $this->imageModified = true;
            return $imageResource;
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Try to clear cache
            if ($qrCode instanceof GdImage) {
                unset($qrCode);
            }

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            // return unmodified resource
            return $imageResource;
        }
    }

    /**
     * Applies a polaroid effect to the given image resource.
     */
    public function effectPolaroid(GdImage $resource): GdImage
    {
        try {
            // We create a new image
            $img = imagecreatetruecolor(imagesx($resource) + 25, imagesy($resource) + 80);
            if (!$img) {
                throw new \Exception('Cannot create new image.');
            }
            $white = intval(imagecolorallocate($img, 255, 255, 255));

            // We fill in the new white image
            if (!imagefill($img, 0, 0, $white)) {
                throw new \Exception('Cannot fill image.');
            }

            // We copy the image to which we want to apply the polariod effect in our new image.
            if (!imagecopy($img, $resource, 11, 11, 0, 0, imagesx($resource), imagesy($resource))) {
                unset($img);
                throw new \Exception('Cannot copy image.');
            }

            // Border color
            $color = intval(imagecolorallocate($img, 192, 192, 192));
            // We put a gray border to our image.
            if (!imagerectangle($img, 0, 0, imagesx($img) - 4, imagesy($img) - 4, $color)) {
                unset($img);
                throw new \Exception('Cannot add border.');
            }

            // Shade Colors
            $gris1 = intval(imagecolorallocate($img, 208, 208, 208));
            $gris2 = intval(imagecolorallocate($img, 224, 224, 224));
            $gris3 = intval(imagecolorallocate($img, 240, 240, 240));

            // We add a small shadow
            if (
                !imageline($img, 2, imagesy($img) - 3, imagesx($img) - 1, imagesy($img) - 3, $gris1) ||
                !imageline($img, 4, imagesy($img) - 2, imagesx($img) - 1, imagesy($img) - 2, $gris2) ||
                !imageline($img, 6, imagesy($img) - 1, imagesx($img) - 1, imagesy($img) - 1, $gris3) ||
                !imageline($img, imagesx($img) - 3, 2, imagesx($img) - 3, imagesy($img) - 4, $gris1) ||
                !imageline($img, imagesx($img) - 2, 4, imagesx($img) - 2, imagesy($img) - 4, $gris2) ||
                !imageline($img, imagesx($img) - 1, 6, imagesx($img) - 1, imagesy($img) - 4, $gris3)
            ) {
                unset($img);
                throw new \Exception('Cannot add shadow.');
            }

            // Convert hex color string to RGB values
            $colorComponents = self::getColorComponents($this->polaroidBgColor);
            list($rbcc, $gbcc, $bbcc) = $colorComponents;

            // We rotate the image
            $background = intval(imagecolorallocate($img, $rbcc, $gbcc, $bbcc));
            $rotatedImg = imagerotate($img, $this->polaroidRotation, $background);

            if (!$rotatedImg) {
                throw new \Exception('Cannot rotate image.');
            }
        } catch (\Exception $e) {
            $this->addErrorData($e->getMessage());

            // Try to clear cache
            if (isset($img) && $img instanceof GdImage) {
                unset($img);
            }

            // Re-throw exception on loglevel > 1
            if ($this->debugLevel > 1) {
                throw $e;
            }

            // Return unmodified resource
            return $resource;
        }
        $this->imageModified = true;
        // We destroy the image we have been working with
        unset($img);

        // We return the rotated image
        return $rotatedImg;
    }
}
