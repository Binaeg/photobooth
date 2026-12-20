"use strict";

/* globals fabric, photoboothTools */
/* eslint n/no-unsupported-features/node-builtins: "off" */
(function () {
  'use strict';

  var editorRoot = document.getElementById('image_settings_editor');
  if (!editorRoot || typeof fabric === 'undefined') {
    return;
  }
  var maxHistoryEntries = 50;
  var history = [];
  var historyIndex = -1;
  var restoringState = false;
  var placeholderCounter = 1;
  var canvas = new fabric.Canvas('image_settings_canvas', {
    preserveObjectStacking: true,
    selection: true,
    uniformScaling: false
  });

  // The CPU filter backend has no texture size limit (WebGL silently skips filters on large
  // images) and uses exactly the same per-pixel math the PHP renderer reimplements.
  if (typeof fabric.setFilterBackend === 'function' && fabric.Canvas2dFilterBackend) {
    fabric.setFilterBackend(new fabric.Canvas2dFilterBackend());
  }
  var modeSelect = document.getElementById('image_settings_mode');
  var widthInput = document.getElementById('image_settings_width');
  var heightInput = document.getElementById('image_settings_height');
  var bgColorInput = document.getElementById('image_settings_background_color');
  var bgImageInput = document.getElementById('image_settings_background_image');
  var bgFitInput = document.getElementById('image_settings_background_fit');
  var modeInput = document.getElementById('editor_mode_input');
  var layoutActionInput = document.getElementById('editor_layout_action');
  var canvasViewport = document.getElementById('image_settings_canvas_viewport');
  var savedLayoutsSelect = document.getElementById('image_settings_saved_layouts');
  var singleLayoutFilesInput = document.getElementById('single_layout_files_json');
  var collageLayoutFilesInput = document.getElementById('collage_layout_files_json');
  var singleLayoutMapInput = document.getElementById('single_layout_map_json');
  var collageLayoutMapInput = document.getElementById('collage_layout_map_json');
  var singleLayoutTargetInput = document.getElementById('editor_layout_file_single');
  var collageLayoutTargetInput = document.getElementById('editor_layout_file_collage');
  var textPropertiesPanel = document.getElementById('text_properties_panel');
  var textContentInput = document.getElementById('is_text_content');
  var textFontSelect = document.getElementById('is_text_font');
  var textSizeInput = document.getElementById('is_text_size');
  var textColorInput = document.getElementById('is_text_color');
  var textOutlineColorInput = document.getElementById('is_text_outline_color');
  var textOutlineWidthInput = document.getElementById('is_text_outline_width');
  function getAppBasePath() {
    var input = document.getElementById('app_base_path');
    return input && input.value ? input.value : '/';
  }
  function toPublicUrl(rawPath) {
    if (!rawPath) {
      return '';
    }
    if (/^(https?:)?\/\//i.test(rawPath) || rawPath.startsWith('data:') || rawPath.startsWith('/')) {
      return rawPath;
    }
    var base = getAppBasePath();
    var normalizedBase = base.endsWith('/') ? base.slice(0, -1) : base;
    return normalizedBase + '/' + rawPath.replace(/^\//, '');
  }
  function clampNumber(value, min, fallback) {
    var parsed = parseInt(value, 10);
    if (Number.isNaN(parsed) || parsed < min) {
      return fallback;
    }
    return parsed;
  }
  function numberOr(value, fallback) {
    return typeof value === 'number' && !Number.isNaN(value) ? value : fallback;
  }
  var photoAspectRatio = 3 / 2;
  function getPhotoAspectRatio() {
    return photoAspectRatio;
  }
  function getMode() {
    return modeSelect ? modeSelect.value : 'single';
  }
  function parseJsonInput(input, fallback) {
    if (!input || !input.value) {
      return fallback;
    }
    try {
      return JSON.parse(input.value);
    } catch (error) {
      console.log('Unable to parse layout metadata', error);
      return fallback;
    }
  }
  var availableFonts = parseJsonInput(document.getElementById('available_fonts_json'), []);
  function getFontOptions() {
    return Array.isArray(availableFonts) ? availableFonts : [];
  }
  function getDefaultFontOrigin() {
    var options = getFontOptions();
    return options.length ? options[0].origin : '';
  }
  function fontFamilyForOrigin(origin) {
    var found = getFontOptions().find(function (font) {
      return font.origin === origin;
    });
    return found ? found.name : 'sans-serif';
  }

  // family name -> Promise resolving once the font file is usable by the canvas
  var fontLoadPromises = {};
  function loadFontFamily(font) {
    if (!font || !font.name) {
      return Promise.resolve();
    }
    if (fontLoadPromises[font.name]) {
      return fontLoadPromises[font.name];
    }
    var promise;
    if (typeof FontFace !== 'undefined' && document.fonts && font.url) {
      // Load the TTF explicitly instead of relying on the @font-face rule: CSS fonts are
      // only fetched once a DOM element uses them, which never happens for canvas text.
      var face = new FontFace(font.name, 'url("' + font.url + '")');
      promise = face.load().then(function (loadedFace) {
        document.fonts.add(loadedFace);
      });
    } else if (document.fonts) {
      promise = document.fonts.load('16px "' + font.name + '"');
    } else {
      promise = Promise.resolve();
    }
    fontLoadPromises[font.name] = promise["catch"](function (error) {
      console.log('Unable to load font ' + font.name, error);
    }).then(function () {
      refreshTextObjectsForFamily(font.name);
    });
    return fontLoadPromises[font.name];
  }
  function ensureFontLoaded(origin) {
    var font = getFontOptions().find(function (entry) {
      return entry.origin === origin;
    });
    return loadFontFamily(font);
  }
  function preloadAllFonts() {
    getFontOptions().forEach(loadFontFamily);
  }

  // Fabric measures glyph widths once per font family and caches them, and groups cache their
  // rendering. Both were captured with the fallback font while the real font was still loading,
  // so they need to be invalidated and the text re-measured once the font becomes available.
  function refreshTextObjectsForFamily(family) {
    if (fabric.cache && typeof fabric.cache.clearFontCache === 'function') {
      fabric.cache.clearFontCache(family);
    }
    canvas.getObjects().forEach(function (obj) {
      if (obj.objectType !== 'text') {
        return;
      }
      var textbox = getGroupTextbox(obj);
      if (!textbox || textbox.fontFamily !== family) {
        return;
      }
      textbox.initDimensions();
      textbox.set('dirty', true);
      layoutTextGroup(obj);
      obj.set('dirty', true);
    });
    canvas.requestRenderAll();
  }
  function populateFontSelect() {
    if (!textFontSelect) {
      return;
    }
    textFontSelect.innerHTML = '';
    getFontOptions().forEach(function (font) {
      var option = document.createElement('option');
      option.value = font.origin;
      option.textContent = font.name;
      textFontSelect.appendChild(option);
    });
  }
  function getSavedLayoutFiles() {
    if (getMode() === 'single') {
      return parseJsonInput(singleLayoutFilesInput, []);
    }
    return parseJsonInput(collageLayoutFilesInput, []);
  }
  function getSavedLayoutMap() {
    if (getMode() === 'single') {
      return parseJsonInput(singleLayoutMapInput, {});
    }
    return parseJsonInput(collageLayoutMapInput, {});
  }
  function getSelectedLayoutTargetInput() {
    return getMode() === 'single' ? singleLayoutTargetInput : collageLayoutTargetInput;
  }
  function getSelectedLayoutFileName() {
    var targetInput = getSelectedLayoutTargetInput();
    return targetInput ? targetInput.value || '' : '';
  }
  function setSelectedLayoutFileName(fileName) {
    var targetInput = getSelectedLayoutTargetInput();
    if (targetInput) {
      targetInput.value = fileName || '';
    }
  }
  function refreshSavedLayoutsSelect() {
    if (!savedLayoutsSelect) {
      return;
    }
    var files = getSavedLayoutFiles();
    var selected = getSelectedLayoutFileName();
    savedLayoutsSelect.innerHTML = '';
    if (!files.length) {
      var option = document.createElement('option');
      option.value = '';
      option.textContent = 'No saved layouts';
      savedLayoutsSelect.appendChild(option);
      savedLayoutsSelect.value = '';
      return;
    }
    files.forEach(function (file) {
      var option = document.createElement('option');
      option.value = file;
      option.textContent = file;
      savedLayoutsSelect.appendChild(option);
    });
    var fallback = files[0];
    savedLayoutsSelect.value = files.includes(selected) ? selected : fallback;
    setSelectedLayoutFileName(savedLayoutsSelect.value);
  }
  function getCanvasDimensions() {
    return {
      width: clampNumber(widthInput ? widthInput.value : 1500, 100, 1500),
      height: clampNumber(heightInput ? heightInput.value : 1000, 100, 1000)
    };
  }
  function getBackgroundPayload() {
    return {
      color: bgColorInput ? bgColorInput.value : '#FFFFFF',
      image: bgImageInput ? bgImageInput.value : '',
      fitMode: bgFitInput ? bgFitInput.value : 'cover'
    };
  }
  function setCornerOnlyControls(object) {
    object.setControlsVisibility({
      mt: false,
      mb: false,
      ml: false,
      mr: false,
      mtr: true,
      tl: true,
      tr: true,
      bl: true,
      br: true
    });
    object.set({
      cornerStyle: 'circle',
      transparentCorners: false,
      padding: 0
    });
  }
  function setPictureControls(object) {
    object.setControlsVisibility({
      mt: true,
      mb: true,
      ml: true,
      mr: true,
      mtr: true,
      tl: true,
      tr: true,
      bl: true,
      br: true
    });
    object.set({
      cornerStyle: 'circle',
      transparentCorners: false,
      padding: 0
    });
  }
  function updateCanvasDimensions() {
    var dimensions = getCanvasDimensions();
    canvas.setDimensions({
      width: dimensions.width,
      height: dimensions.height
    });
    canvas.calcOffset();
    fitCanvasToViewport();
    canvas.requestRenderAll();
  }
  function fitCanvasToViewport() {
    if (!canvasViewport) {
      return;
    }
    var viewportWidth = Math.max(100, canvasViewport.clientWidth - 16);
    var viewportHeight = Math.max(100, canvasViewport.clientHeight - 16);
    var logicalWidth = canvas.getWidth();
    var logicalHeight = canvas.getHeight();
    var scale = Math.min(viewportWidth / logicalWidth, viewportHeight / logicalHeight);
    canvas.setDimensions({
      width: Math.floor(logicalWidth * scale),
      height: Math.floor(logicalHeight * scale)
    }, {
      cssOnly: true
    });
    canvas.calcOffset();
  }
  function applyBackground() {
    var background = getBackgroundPayload();
    canvas.backgroundColor = background.color;
    canvas.requestRenderAll();
    if (!background.image) {
      canvas.backgroundImage = undefined;
      canvas.requestRenderAll();
      return;
    }
    fabric.Image.fromURL(toPublicUrl(background.image), {
      crossOrigin: 'anonymous'
    }).then(function (img) {
      var canvasWidth = canvas.getWidth();
      var canvasHeight = canvas.getHeight();
      var imgWidth = img.width || canvasWidth;
      var imgHeight = img.height || canvasHeight;
      var scaleX = canvasWidth / imgWidth;
      var scaleY = canvasHeight / imgHeight;
      if (background.fitMode === 'contain') {
        var scale = Math.min(scaleX, scaleY);
        img.set({
          originX: 'left',
          originY: 'top',
          left: (canvasWidth - imgWidth * scale) / 2,
          top: (canvasHeight - imgHeight * scale) / 2,
          scaleX: scale,
          scaleY: scale
        });
      } else if (background.fitMode === 'stretch') {
        img.set({
          originX: 'left',
          originY: 'top',
          left: 0,
          top: 0,
          scaleX: scaleX,
          scaleY: scaleY
        });
      } else {
        var _scale = Math.max(scaleX, scaleY);
        img.set({
          originX: 'left',
          originY: 'top',
          left: (canvasWidth - imgWidth * _scale) / 2,
          top: (canvasHeight - imgHeight * _scale) / 2,
          scaleX: _scale,
          scaleY: _scale
        });
      }
      canvas.backgroundImage = img;
      canvas.requestRenderAll();
    })["catch"](function (error) {
      console.log('Unable to load background image', error);
    });
  }
  function buildPlaceholderLabel(index) {
    return new fabric.Text('Photo ' + index, {
      fontSize: 24,
      fill: '#1f2937',
      originX: 'center',
      originY: 'center',
      selectable: false,
      evented: false
    });
  }
  function getDefaultPlaceholderSize() {
    var dimensions = getCanvasDimensions();
    var ratio = getPhotoAspectRatio();
    if (!ratio) {
      return {
        width: dimensions.width,
        height: dimensions.height
      };
    }
    var width = dimensions.width;
    var height = width / ratio;
    if (height > dimensions.height) {
      height = dimensions.height;
      width = height * ratio;
    }
    return {
      width: Math.round(width),
      height: Math.round(height)
    };
  }
  function createPlaceholderObject(left, top, width, height, angle, index) {
    var defaultSize = getDefaultPlaceholderSize();
    var safeWidth = Math.max(120, numberOr(width, defaultSize.width));
    var safeHeight = Math.max(120, numberOr(height, defaultSize.height));
    var safeIndex = index || placeholderCounter;
    var box = new fabric.Rect({
      width: safeWidth,
      height: safeHeight,
      fill: '#dbeafe',
      stroke: '#2563eb',
      strokeDashArray: [10, 8],
      strokeWidth: 3,
      originX: 'center',
      originY: 'center'
    });
    var label = buildPlaceholderLabel(safeIndex);
    var group = new fabric.Group([box, label], {
      objectType: 'placeholder',
      placeholderIndex: safeIndex,
      lockAspectRatio: true,
      layoutManager: new fabric.LayoutManager(new fabric.FixedLayout()),
      width: safeWidth,
      height: safeHeight,
      originX: 'left',
      originY: 'top',
      left: numberOr(left, 80),
      top: numberOr(top, 80),
      angle: numberOr(angle, 0),
      borderColor: '#2563eb',
      cornerColor: '#1d4ed8'
    });
    setCornerOnlyControls(group);
    return group;
  }
  var textBoxPadding = 6;
  function getGroupTextbox(group) {
    return group._objects.find(function (child) {
      return child instanceof fabric.Textbox;
    });
  }
  function getGroupFrame(group) {
    return group._objects.find(function (child) {
      return child instanceof fabric.Rect;
    });
  }

  // Keeps the frame, the inner textbox and the clip path in sync with the group's
  // width/height/verticalAlign. Text is never scaled/stretched: the box just gets
  // wider (text reflows) or taller (text stays the same size, but is repositioned
  // top/middle/bottom within the available space).
  function layoutTextGroup(group) {
    var textbox = getGroupTextbox(group);
    var frame = getGroupFrame(group);
    if (!textbox || !frame) {
      return;
    }
    var width = Math.max(40, group.width || 40);
    var height = Math.max(20, group.height || 20);

    // Children live in the group's local, center-origin coordinate space, so the
    // box's own top-left corner sits at (-width/2, -height/2) there. Every resize
    // has to re-anchor both children to that corner, otherwise they drift away
    // from the group's own (symmetric) selection border as width/height change.
    var localLeft = -width / 2;
    var localTop = -height / 2;
    frame.set({
      left: localLeft,
      top: localTop,
      width: width,
      height: height
    });
    textbox.set({
      width: Math.max(10, width - textBoxPadding * 2)
    });
    var contentHeight = textbox.height || 0;
    var textTop = localTop + textBoxPadding;
    if (group.verticalAlign === 'middle') {
      textTop = localTop + (height - contentHeight) / 2;
    } else if (group.verticalAlign === 'bottom') {
      textTop = localTop + height - contentHeight - textBoxPadding;
    }
    textbox.set({
      left: localLeft + textBoxPadding,
      top: textTop
    });

    // No clipPath here on purpose: the PHP/GD renderer never clips overflowing text
    // either, so leaving it unclipped keeps the preview honest about what will print.
    group.set({
      width: width,
      height: height
    });
    group.setCoords();
  }
  function createTextResizeControls() {
    var cu = fabric.controlsUtils;
    var changeWidthAndHeight = cu.wrapWithFireEvent('resizing', cu.wrapWithFixedAnchor(function (eventData, transform, x, y) {
      var changedWidth = cu.changeObjectWidth(eventData, transform, x, y);
      var changedHeight = cu.changeObjectHeight(eventData, transform, x, y);
      return changedWidth || changedHeight;
    }));
    return {
      ml: new fabric.Control({
        x: -0.5,
        y: 0,
        cursorStyleHandler: cu.scaleSkewCursorStyleHandler,
        actionHandler: cu.changeWidth,
        actionName: 'resizing'
      }),
      mr: new fabric.Control({
        x: 0.5,
        y: 0,
        cursorStyleHandler: cu.scaleSkewCursorStyleHandler,
        actionHandler: cu.changeWidth,
        actionName: 'resizing'
      }),
      mt: new fabric.Control({
        x: 0,
        y: -0.5,
        cursorStyleHandler: cu.scaleSkewCursorStyleHandler,
        actionHandler: cu.changeHeight,
        actionName: 'resizing'
      }),
      mb: new fabric.Control({
        x: 0,
        y: 0.5,
        cursorStyleHandler: cu.scaleSkewCursorStyleHandler,
        actionHandler: cu.changeHeight,
        actionName: 'resizing'
      }),
      tl: new fabric.Control({
        x: -0.5,
        y: -0.5,
        cursorStyleHandler: cu.scaleCursorStyleHandler,
        actionHandler: changeWidthAndHeight,
        actionName: 'resizing'
      }),
      tr: new fabric.Control({
        x: 0.5,
        y: -0.5,
        cursorStyleHandler: cu.scaleCursorStyleHandler,
        actionHandler: changeWidthAndHeight,
        actionName: 'resizing'
      }),
      bl: new fabric.Control({
        x: -0.5,
        y: 0.5,
        cursorStyleHandler: cu.scaleCursorStyleHandler,
        actionHandler: changeWidthAndHeight,
        actionName: 'resizing'
      }),
      br: new fabric.Control({
        x: 0.5,
        y: 0.5,
        cursorStyleHandler: cu.scaleCursorStyleHandler,
        actionHandler: changeWidthAndHeight,
        actionName: 'resizing'
      }),
      mtr: new fabric.Control({
        x: 0,
        y: -0.5,
        actionHandler: cu.rotationWithSnapping,
        cursorStyleHandler: cu.rotationStyleHandler,
        offsetY: -40,
        withConnection: true,
        actionName: 'rotate'
      })
    };
  }
  function setTextControls(group) {
    group.set({
      lockScalingFlip: true,
      // Rendering text groups through a cached bitmap kept showing the fallback font after
      // the real one had loaded; text groups are cheap enough to draw directly.
      objectCaching: false,
      borderColor: '#7c3aed',
      cornerColor: '#6d28d9'
    });
    group.controls = createTextResizeControls();
    group.setControlsVisibility({
      mt: true,
      mb: true,
      ml: true,
      mr: true,
      mtr: true,
      tl: true,
      tr: true,
      bl: true,
      br: true
    });
  }
  function handleTextResizing(e) {
    var target = e.target;
    if (!target || target.objectType !== 'text') {
      return;
    }
    layoutTextGroup(target);
    canvas.requestRenderAll();
  }
  var maxOutlineWidth = 20;
  function normalizeOutlineWidth(value) {
    var parsed = Math.round(Number(value));
    return Number.isFinite(parsed) ? Math.min(maxOutlineWidth, Math.max(0, parsed)) : 0;
  }

  // Outline = stroke painted *behind* the fill, so only the part outside the glyph shows.
  // Fabric centers the stroke on the glyph edge, hence twice the visible outline width.
  // The PHP renderer reproduces it by drawing the text in the outline color offset by up
  // to outlineWidth px in every direction before drawing the fill on top.
  function applyTextOutline(group) {
    var textbox = getGroupTextbox(group);
    if (!textbox) {
      return;
    }
    var outlineWidth = normalizeOutlineWidth(group.outlineWidth);
    var outlineColor = normalizeHexColor(group.outlineColor) || '#000000';
    textbox.set({
      stroke: outlineWidth > 0 ? outlineColor : null,
      strokeWidth: outlineWidth > 0 ? outlineWidth * 2 : 0,
      paintFirst: 'stroke',
      strokeLineJoin: 'round',
      strokeUniform: true,
      dirty: true
    });
    group.set('dirty', true);
  }
  function createTextObject(textValue, left, top, angle, fontSize, color, fontPath, width, boxHeight, textAlign, verticalAlign, outline) {
    var safeFontSize = numberOr(fontSize, 56);
    var safeWidth = Math.max(40, numberOr(width, 360));
    var safeHeight = Math.max(20, numberOr(boxHeight, Math.round(safeFontSize * 1.8)));
    var safeFontPath = fontPath || getDefaultFontOrigin();
    var frame = new fabric.Rect({
      width: safeWidth,
      height: safeHeight,
      fill: 'transparent',
      stroke: '#7c3aed',
      strokeDashArray: [8, 6],
      strokeWidth: 2,
      originX: 'left',
      originY: 'top',
      selectable: false,
      evented: false
    });
    var textbox = new fabric.Textbox(textValue || 'Your text', {
      originX: 'left',
      originY: 'top',
      width: Math.max(10, safeWidth - textBoxPadding * 2),
      fontSize: safeFontSize,
      fill: color || '#111111',
      fontFamily: fontFamilyForOrigin(safeFontPath),
      textAlign: textAlign || 'left',
      selectable: false,
      evented: false
    });
    var group = new fabric.Group([frame, textbox], {
      objectType: 'text',
      fontPath: safeFontPath,
      verticalAlign: verticalAlign || 'top',
      outlineColor: normalizeHexColor(outline && outline.color) || '#000000',
      outlineWidth: normalizeOutlineWidth(outline && outline.width),
      layoutManager: new fabric.LayoutManager(new fabric.FixedLayout()),
      width: safeWidth,
      height: safeHeight,
      originX: 'left',
      originY: 'top',
      left: numberOr(left, 100),
      top: numberOr(top, 100),
      angle: numberOr(angle, 0)
    });
    applyTextOutline(group);
    layoutTextGroup(group);
    setTextControls(group);
    // The object may not be on the canvas yet when the font finishes loading (e.g. while a
    // document is still waiting for its pictures), so re-measure this instance explicitly.
    ensureFontLoaded(safeFontPath).then(function () {
      textbox.initDimensions();
      textbox.set('dirty', true);
      layoutTextGroup(group);
      group.set('dirty', true);
      canvas.requestRenderAll();
    });
    return group;
  }
  function getActiveTextGroup() {
    var active = canvas.getActiveObject();
    return active && active.objectType === 'text' ? active : null;
  }
  function updateAlignButtonsState(textAlign, verticalAlign) {
    [['is_text_align_left', 'left'], ['is_text_align_center', 'center'], ['is_text_align_right', 'right']].forEach(function (pair) {
      var button = document.getElementById(pair[0]);
      if (!button) {
        return;
      }
      button.classList.toggle('bg-violet-600', textAlign === pair[1]);
      button.classList.toggle('text-white', textAlign === pair[1]);
    });
    [['is_text_valign_top', 'top'], ['is_text_valign_middle', 'middle'], ['is_text_valign_bottom', 'bottom']].forEach(function (pair) {
      var button = document.getElementById(pair[0]);
      if (!button) {
        return;
      }
      button.classList.toggle('bg-violet-600', verticalAlign === pair[1]);
      button.classList.toggle('text-white', verticalAlign === pair[1]);
    });
  }
  function updateTextPanel() {
    var group = getActiveTextGroup();
    if (!textPropertiesPanel) {
      return;
    }
    if (!group) {
      textPropertiesPanel.classList.add('hidden');
      return;
    }
    var textbox = getGroupTextbox(group);
    textPropertiesPanel.classList.remove('hidden');
    if (textContentInput) {
      textContentInput.value = textbox.text || '';
    }
    if (textFontSelect) {
      textFontSelect.value = group.fontPath || getDefaultFontOrigin();
    }
    if (textSizeInput) {
      textSizeInput.value = Math.round(textbox.fontSize);
    }
    if (textColorInput) {
      textColorInput.value = textbox.fill || '#111111';
    }
    if (textOutlineColorInput) {
      textOutlineColorInput.value = normalizeHexColor(group.outlineColor) || '#000000';
    }
    if (textOutlineWidthInput) {
      textOutlineWidthInput.value = normalizeOutlineWidth(group.outlineWidth);
    }
    updateAlignButtonsState(textbox.textAlign || 'left', group.verticalAlign || 'top');
  }
  var picturePropertiesPanel = document.getElementById('picture_properties_panel');
  var pictureTransparentEnabledInput = document.getElementById('is_picture_transparent_enabled');
  var pictureTransparentColorInput = document.getElementById('is_picture_transparent_color');
  var pictureTransparentPickButton = document.getElementById('is_picture_transparent_pick');
  var pictureTransparentToleranceInput = document.getElementById('is_picture_transparent_tolerance');
  var pictureTransparentToleranceValue = document.getElementById('is_picture_transparent_tolerance_value');
  var picturePickHint = document.getElementById('is_picture_pick_hint');

  // picture currently waiting for an eyedropper click, or null
  var colorPickTarget = null;
  function getActivePicture() {
    var active = canvas.getActiveObject();
    return active && active.objectType === 'picture' ? active : null;
  }
  function updatePicturePanel() {
    if (!picturePropertiesPanel) {
      return;
    }
    var img = getActivePicture();
    if (!img) {
      picturePropertiesPanel.classList.add('hidden');
      return;
    }
    picturePropertiesPanel.classList.remove('hidden');
    var color = normalizeHexColor(img.transparentColor);
    var tolerance = Math.round(numberOr(img.transparentTolerance, defaultTransparentTolerance));
    if (pictureTransparentEnabledInput) {
      pictureTransparentEnabledInput.checked = color !== '';
    }
    if (pictureTransparentColorInput && color) {
      pictureTransparentColorInput.value = color;
    }
    if (pictureTransparentToleranceInput) {
      pictureTransparentToleranceInput.value = tolerance;
    }
    if (pictureTransparentToleranceValue) {
      pictureTransparentToleranceValue.textContent = tolerance;
    }
  }
  function updatePropertyPanels() {
    if (colorPickTarget && canvas.getActiveObject() !== colorPickTarget) {
      stopColorPick();
    }
    updateTextPanel();
    updatePicturePanel();
  }

  // Writes the panel's state onto the active picture and refreshes the preview filter.
  function applyPicturePanelToActive(commit) {
    var img = getActivePicture();
    if (!img) {
      return;
    }
    var tolerance = clampNumber(pictureTransparentToleranceInput ? pictureTransparentToleranceInput.value : defaultTransparentTolerance, 1, defaultTransparentTolerance);
    if (pictureTransparentToleranceValue) {
      pictureTransparentToleranceValue.textContent = tolerance;
    }
    var enabled = pictureTransparentEnabledInput ? pictureTransparentEnabledInput.checked : false;
    img.set({
      transparentColor: enabled && pictureTransparentColorInput ? normalizeHexColor(pictureTransparentColorInput.value) : '',
      transparentTolerance: Math.min(100, tolerance)
    });
    applyPictureTransparency(img);
    if (commit) {
      saveHistory();
    }
  }
  function startColorPick() {
    var img = getActivePicture();
    if (!img) {
      return;
    }
    colorPickTarget = img;
    canvas.defaultCursor = 'crosshair';
    canvas.hoverCursor = 'crosshair';
    if (picturePickHint) {
      picturePickHint.classList.remove('hidden');
    }
    if (pictureTransparentPickButton) {
      pictureTransparentPickButton.classList.add('bg-emerald-600', 'text-white');
    }
  }
  function stopColorPick() {
    colorPickTarget = null;
    canvas.defaultCursor = 'default';
    canvas.hoverCursor = 'move';
    if (picturePickHint) {
      picturePickHint.classList.add('hidden');
    }
    if (pictureTransparentPickButton) {
      pictureTransparentPickButton.classList.remove('bg-emerald-600', 'text-white');
    }
  }
  function toHex(value) {
    return ('0' + value.toString(16)).slice(-2);
  }

  // Reads the color of the unfiltered source image at the clicked scene point.
  function sampleOriginalPixel(img, scenePoint) {
    var element = typeof img.getOriginalElement === 'function' ? img.getOriginalElement() : img.getElement();
    if (!element) {
      return '';
    }
    var local = fabric.util.transformPoint(scenePoint, fabric.util.invertTransform(img.calcTransformMatrix()));
    var elementWidth = element.naturalWidth || element.width;
    var elementHeight = element.naturalHeight || element.height;
    var px = Math.floor((local.x + img.width / 2) / img.width * elementWidth);
    var py = Math.floor((local.y + img.height / 2) / img.height * elementHeight);
    if (px < 0 || py < 0 || px >= elementWidth || py >= elementHeight) {
      return '';
    }
    var sampler = document.createElement('canvas');
    sampler.width = 1;
    sampler.height = 1;
    var context = sampler.getContext('2d', {
      willReadFrequently: true
    });
    context.drawImage(element, px, py, 1, 1, 0, 0, 1, 1);
    var data = context.getImageData(0, 0, 1, 1).data;
    return '#' + toHex(data[0]) + toHex(data[1]) + toHex(data[2]);
  }
  function handleColorPickMouseDown(opt) {
    if (!colorPickTarget) {
      return;
    }
    var img = colorPickTarget;
    stopColorPick();
    if (opt.target !== img) {
      return;
    }
    var scenePoint = opt.scenePoint || canvas.getScenePoint(opt.e);
    var color = '';
    try {
      color = sampleOriginalPixel(img, scenePoint);
    } catch (error) {
      console.log('Unable to sample picture color', error);
    }
    if (!color) {
      return;
    }
    canvas.setActiveObject(img);
    if (pictureTransparentColorInput) {
      pictureTransparentColorInput.value = color;
    }
    if (pictureTransparentEnabledInput) {
      pictureTransparentEnabledInput.checked = true;
    }
    applyPicturePanelToActive(true);
  }
  var arrowKeyDeltas = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1]
  };
  var arrowMoveHistoryTimer = null;
  function nudgeActiveObject(key, largeStep) {
    var activeObject = canvas.getActiveObject();
    var delta = arrowKeyDeltas[key];
    if (!activeObject || !delta) {
      return false;
    }
    var step = largeStep ? 10 : 1;
    activeObject.set({
      left: (activeObject.left || 0) + delta[0] * step,
      top: (activeObject.top || 0) + delta[1] * step
    });
    activeObject.setCoords();
    canvas.requestRenderAll();

    // Holding an arrow key fires many keydowns; record a single undo step once it settles.
    clearTimeout(arrowMoveHistoryTimer);
    arrowMoveHistoryTimer = setTimeout(function () {
      canvas.fire('object:modified', {
        target: activeObject
      });
    }, 300);
    return true;
  }
  var defaultTransparentTolerance = 10;
  function normalizeHexColor(value) {
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : '';
  }

  // Applies (or clears) the "remove color" filter that previews the transparency the PHP
  // renderer will apply: every pixel whose r, g and b are each within tolerance% of 255
  // from the chosen color becomes fully transparent.
  function applyPictureTransparency(img) {
    var color = normalizeHexColor(img.transparentColor);
    if (color) {
      var tolerance = Math.min(100, Math.max(1, numberOr(img.transparentTolerance, defaultTransparentTolerance)));
      img.filters = [new fabric.filters.RemoveColor({
        color: color,
        distance: tolerance / 100
      })];
    } else {
      img.filters = [];
    }
    img.applyFilters();
    img.set('dirty', true);
    canvas.requestRenderAll();
  }
  function createPictureObject(path, left, top, width, height, angle, transparency, callback) {
    fabric.Image.fromURL(toPublicUrl(path), {
      crossOrigin: 'anonymous'
    }).then(function (img) {
      img.set({
        objectType: 'picture',
        sourcePath: path,
        transparentColor: normalizeHexColor(transparency && transparency.color),
        transparentTolerance: numberOr(transparency && transparency.tolerance, defaultTransparentTolerance),
        originX: 'left',
        originY: 'top',
        left: numberOr(left, 100),
        top: numberOr(top, 100),
        angle: numberOr(angle, 0),
        borderColor: '#059669',
        cornerColor: '#047857'
      });
      var nativeWidth = img.width || 300;
      var nativeHeight = img.height || 220;
      var targetWidth = Math.max(20, numberOr(width, nativeWidth));
      var targetHeight = Math.max(20, numberOr(height, nativeHeight));
      img.set({
        scaleX: targetWidth / nativeWidth,
        scaleY: targetHeight / nativeHeight
      });
      setPictureControls(img);
      if (img.transparentColor) {
        applyPictureTransparency(img);
      }
      callback(img);
    })["catch"](function (error) {
      console.log('Unable to load picture', error);
    });
  }
  function getPlaceholderCount() {
    return canvas.getObjects().filter(function (obj) {
      return obj.objectType === 'placeholder';
    }).length;
  }
  function addPlaceholder() {
    if (getMode() === 'single' && getPlaceholderCount() >= 1) {
      alert('Single-shot mode supports only one placeholder.');
      return;
    }
    var dimensions = getCanvasDimensions();
    var defaultSize = getDefaultPlaceholderSize();
    var left = (dimensions.width - defaultSize.width) / 2;
    var top = (dimensions.height - defaultSize.height) / 2;
    var obj = createPlaceholderObject(left, top, defaultSize.width, defaultSize.height, 0, placeholderCounter);
    placeholderCounter += 1;
    canvas.add(obj);
    canvas.setActiveObject(obj);
    canvas.requestRenderAll();
  }
  function addText() {
    var obj = createTextObject('Your text', 120 + historyIndex * 2, 120 + historyIndex * 2, 0, 56, '#111111', '');
    canvas.add(obj);
    canvas.setActiveObject(obj);
    canvas.requestRenderAll();
  }
  function insertPicture(source) {
    if (!source) {
      return;
    }
    createPictureObject(source, 140, 140, undefined, undefined, 0, null, function (img) {
      canvas.add(img);
      canvas.setActiveObject(img);
      canvas.requestRenderAll();
    });
  }
  var picturePickerModal = document.getElementById('picture_picker_modal');
  var picturePickerGrid = document.getElementById('picture_picker_grid');
  var picturePickerEmpty = document.getElementById('picture_picker_empty');
  var picturePickerUploadInput = document.getElementById('picture_picker_upload_input');
  var picturePickerUploadStatus = document.getElementById('picture_picker_upload_status');
  var picturePickerClose = document.getElementById('picture_picker_close');
  function closePicturePicker() {
    if (picturePickerModal) {
      picturePickerModal.classList.add('hidden');
    }
  }
  function renderPictureGrid(groups) {
    if (!picturePickerGrid) {
      return;
    }
    picturePickerGrid.innerHTML = '';
    var visibleGroups = (Array.isArray(groups) ? groups : []).filter(function (group) {
      return group && Array.isArray(group.images) && group.images.length;
    });
    if (picturePickerEmpty) {
      picturePickerEmpty.classList.toggle('hidden', visibleGroups.length > 0);
    }
    visibleGroups.forEach(function (group) {
      var heading = document.createElement('div');
      heading.className = 'col-span-full text-xs font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200 pb-1 mt-2 first:mt-0';
      heading.textContent = group.label + ' (' + group.images.length + ')';
      picturePickerGrid.appendChild(heading);
      renderPictureButtons(group.images);
    });
  }
  function renderPictureButtons(images) {
    images.forEach(function (image) {
      var button = document.createElement('button');
      button.type = 'button';
      button.title = image.name;
      button.className = 'flex flex-col rounded border border-slate-300 overflow-hidden bg-white hover:border-brand-1 focus:outline-none focus:ring-2 focus:ring-brand-1';

      // Fixed thumbnail height: relying on aspect-ratio alone let the browser squeeze the
      // tiles to zero height inside the height-limited dialog, so they overlapped.
      var thumb = document.createElement('div');
      thumb.style.height = '7rem';
      thumb.style.flexShrink = '0';
      // checkerboard so transparent PNGs are recognizable
      thumb.style.background = 'repeating-conic-gradient(#e2e8f0 0% 25%, #ffffff 0% 50%) 50% / 16px 16px';
      var img = document.createElement('img');
      img.src = image.url;
      img.alt = image.name;
      img.loading = 'lazy';
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'contain';
      thumb.appendChild(img);
      button.appendChild(thumb);
      var caption = document.createElement('span');
      caption.className = 'px-1 py-0.5 text-xs text-slate-600 truncate text-left';
      caption.textContent = image.name;
      button.appendChild(caption);
      button.addEventListener('click', function () {
        insertPicture(image.url);
        closePicturePicker();
      });
      picturePickerGrid.appendChild(button);
    });
  }
  function loadPictureList() {
    return fetch('pictures.php', {
      credentials: 'same-origin'
    }).then(function (response) {
      return response.json();
    }).then(function (data) {
      if (!data || !data.success) {
        renderPictureGrid([]);
        return;
      }
      // Older responses only had a flat list of the editor's own uploads.
      renderPictureGrid(Array.isArray(data.groups) ? data.groups : [{
        label: 'collage',
        images: data.images || []
      }]);
    })["catch"](function (error) {
      console.log('Unable to load pictures', error);
      renderPictureGrid([]);
    });
  }
  function openPicturePicker() {
    if (!picturePickerModal) {
      return;
    }
    picturePickerModal.classList.remove('hidden');
    if (picturePickerUploadStatus) {
      picturePickerUploadStatus.textContent = '';
    }
    loadPictureList();
  }
  function uploadPicture(file) {
    if (!file) {
      return;
    }
    var formData = new FormData();
    formData.append('files[]', file);
    if (picturePickerUploadStatus) {
      picturePickerUploadStatus.textContent = 'Uploading…';
    }
    fetch('pictures.php', {
      method: 'POST',
      body: formData,
      credentials: 'same-origin'
    }).then(function (response) {
      return response.json();
    }).then(function (data) {
      if (picturePickerUploadStatus) {
        picturePickerUploadStatus.textContent = data && data.success ? 'Upload successful' : data && data.message || 'Upload failed';
      }
      return loadPictureList();
    })["catch"](function (error) {
      console.log('Unable to upload picture', error);
      if (picturePickerUploadStatus) {
        picturePickerUploadStatus.textContent = 'Upload failed';
      }
    });
  }
  function addPicture() {
    openPicturePicker();
  }
  function removeSelectedObject() {
    var activeObject = canvas.getActiveObject();
    if (!activeObject) {
      return;
    }
    canvas.remove(activeObject);
    canvas.discardActiveObject();
    canvas.requestRenderAll();
  }
  function saveHistory() {
    if (restoringState) {
      return;
    }
    var snapshot = JSON.stringify(canvas.toObject(['objectType', 'placeholderIndex', 'fontPath', 'verticalAlign', 'sourcePath', 'lockAspectRatio', 'transparentColor', 'transparentTolerance', 'outlineColor', 'outlineWidth']));
    if (history[historyIndex] === snapshot) {
      return;
    }
    if (historyIndex < history.length - 1) {
      history.splice(historyIndex + 1);
    }
    history.push(snapshot);
    if (history.length > maxHistoryEntries) {
      history.shift();
    }
    historyIndex = history.length - 1;
    updateHistoryButtons();
  }
  function restoreHistoryAt(index) {
    if (index < 0 || index >= history.length) {
      return;
    }
    restoringState = true;
    canvas.loadFromJSON(history[index]).then(function () {
      canvas.getObjects().forEach(function (obj) {
        if (obj.objectType === 'text') {
          setTextControls(obj);
          layoutTextGroup(obj);
        } else if (obj.objectType === 'picture') {
          setPictureControls(obj);
        } else {
          setCornerOnlyControls(obj);
        }
      });
      canvas.requestRenderAll();
      restoringState = false;
      historyIndex = index;
      updateHistoryButtons();
      recomputePlaceholderCounter();
      updatePropertyPanels();
    });
  }
  function undo() {
    if (historyIndex <= 0) {
      return;
    }
    restoreHistoryAt(historyIndex - 1);
  }
  function redo() {
    if (historyIndex >= history.length - 1) {
      return;
    }
    restoreHistoryAt(historyIndex + 1);
  }
  function recomputePlaceholderCounter() {
    var maxPlaceholder = canvas.getObjects().filter(function (obj) {
      return obj.objectType === 'placeholder';
    }).reduce(function (max, obj) {
      return Math.max(max, obj.placeholderIndex || 0);
    }, 0);
    placeholderCounter = maxPlaceholder + 1;
  }
  function objectToDocumentItem(obj, zIndex) {
    var width = Math.round((obj.width || 0) * (obj.scaleX || 1));
    var height = Math.round((obj.height || 0) * (obj.scaleY || 1));
    if (obj.objectType === 'placeholder') {
      return {
        type: 'placeholder',
        x: Math.round(obj.left || 0),
        y: Math.round(obj.top || 0),
        width: width,
        height: height,
        rotation: Math.round(obj.angle || 0),
        zIndex: zIndex,
        placeholderIndex: obj.placeholderIndex || zIndex + 1,
        frameEnabled: false
      };
    }
    if (obj.objectType === 'text') {
      var textbox = getGroupTextbox(obj);
      return {
        type: 'text',
        x: Math.round(obj.left || 0),
        y: Math.round(obj.top || 0),
        width: width,
        height: height,
        rotation: Math.round(obj.angle || 0),
        zIndex: zIndex,
        text: textbox && textbox.text || '',
        fontPath: obj.fontPath || '',
        fontSize: Math.round(textbox && textbox.fontSize || 56),
        color: textbox && textbox.fill || '#111111',
        textAlign: textbox && textbox.textAlign || 'left',
        verticalAlign: obj.verticalAlign || 'top',
        outlineColor: normalizeHexColor(obj.outlineColor) || '#000000',
        outlineWidth: normalizeOutlineWidth(obj.outlineWidth)
      };
    }
    if (obj.objectType === 'picture') {
      return {
        type: 'picture',
        x: Math.round(obj.left || 0),
        y: Math.round(obj.top || 0),
        width: width,
        height: height,
        rotation: Math.round(obj.angle || 0),
        zIndex: zIndex,
        path: obj.sourcePath || '',
        transparentColor: normalizeHexColor(obj.transparentColor),
        transparentTolerance: Math.round(numberOr(obj.transparentTolerance, defaultTransparentTolerance))
      };
    }
    return null;
  }
  function buildEditorDocument() {
    var dimensions = getCanvasDimensions();
    var background = getBackgroundPayload();
    var objects = canvas.getObjects().map(function (obj, index) {
      return objectToDocumentItem(obj, index);
    }).filter(function (entry) {
      return entry !== null;
    });
    return {
      schemaVersion: 3,
      mode: getMode(),
      width: dimensions.width,
      height: dimensions.height,
      background: {
        color: background.color,
        image: background.image,
        fitMode: background.fitMode
      },
      objects: objects
    };
  }
  function loadDocument(documentData, preserveMode) {
    if (!documentData || !Number(documentData.schemaVersion)) {
      return false;
    }
    var mode = documentData.mode || 'collage';
    if (!preserveMode && modeSelect) {
      modeSelect.value = mode;
    }
    if (!preserveMode && modeInput) {
      modeInput.value = mode;
    }
    if (widthInput && documentData.width) {
      widthInput.value = documentData.width;
    }
    if (heightInput && documentData.height) {
      heightInput.value = documentData.height;
    }
    if (bgColorInput && documentData.background && documentData.background.color) {
      bgColorInput.value = documentData.background.color;
    }
    if (bgImageInput && documentData.background && documentData.background.image) {
      bgImageInput.value = documentData.background.image;
    }
    if (bgFitInput && documentData.background && documentData.background.fitMode) {
      bgFitInput.value = documentData.background.fitMode;
    }
    updateCanvasDimensions();
    canvas.clear();
    applyBackground();
    var objects = Array.isArray(documentData.objects) ? documentData.objects : [];
    var ordered = objects.sort(function (a, b) {
      return (a.zIndex || 0) - (b.zIndex || 0);
    });

    // Picture objects load asynchronously (image fetch) while placeholders/text are created
    // synchronously. Resolve every object first and only add them to the canvas afterwards,
    // in the sorted order, so stacking order doesn't depend on image load timing.
    var loadPromises = ordered.map(function (item) {
      return new Promise(function (resolve) {
        if (item.type === 'placeholder') {
          resolve(createPlaceholderObject(item.x, item.y, item.width, item.height, item.rotation, item.placeholderIndex));
          return;
        }
        if (item.type === 'text') {
          resolve(createTextObject(item.text, item.x, item.y, item.rotation, item.fontSize, item.color, item.fontPath, item.width, item.height, item.textAlign, item.verticalAlign, {
            color: item.outlineColor,
            width: item.outlineWidth
          }));
          return;
        }
        if (item.type === 'picture' && item.path) {
          createPictureObject(item.path, item.x, item.y, item.width, item.height, item.rotation, {
            color: item.transparentColor,
            tolerance: item.transparentTolerance
          }, resolve);
          return;
        }
        resolve(null);
      });
    });
    Promise.all(loadPromises).then(function (loadedObjects) {
      loadedObjects.forEach(function (obj) {
        if (obj) {
          canvas.add(obj);
        }
      });
      recomputePlaceholderCounter();
      canvas.requestRenderAll();
      saveHistory();
    });
    return true;
  }
  function updateHistoryButtons() {
    var undoButton = document.getElementById('is_undo');
    var redoButton = document.getElementById('is_redo');
    if (undoButton) {
      undoButton.disabled = historyIndex <= 0;
    }
    if (redoButton) {
      redoButton.disabled = historyIndex >= history.length - 1;
    }
  }
  function saveImageSettings() {
    var canSubmit = document.getElementById('can_submit');
    var payload = JSON.stringify(buildEditorDocument(), null, 2);
    if (!modeInput) {
      return;
    }
    modeInput.value = getMode();
    if (layoutActionInput) {
      layoutActionInput.value = 'save';
    }
    if (savedLayoutsSelect) {
      setSelectedLayoutFileName(savedLayoutsSelect.value);
    }
    if (canSubmit && canSubmit.value === '1') {
      var payloadInput = document.getElementById('editor_payload_input');
      if (payloadInput) {
        payloadInput.value = payload;
      }
      var form = document.getElementById('image_settings_form');
      if (form) {
        form.submit();
      }
      return;
    }
    if (typeof photoboothTools !== 'undefined' && photoboothTools.modal) {
      photoboothTools.modal.open();
      var modalBody = photoboothTools.modal.element.querySelector('.modal-body');
      var enableWriteMessage = document.getElementById('enable_write_message');
      var messageDiv = document.createElement('div');
      messageDiv.innerText = enableWriteMessage ? enableWriteMessage.value : 'Configuration file is not writeable.';
      modalBody.appendChild(messageDiv);
      var jsonDiv = document.createElement('div');
      jsonDiv.innerText = payload;
      jsonDiv.style.fontFamily = 'monospace';
      modalBody.appendChild(jsonDiv);
    }
  }
  function saveImageSettingsAs() {
    var mode = getMode();
    var rawName = prompt('Layout file name', mode + '-layout-' + Date.now());
    if (!rawName) {
      return;
    }
    var cleaned = rawName.trim().replace(/[^A-Za-z0-9._-]/g, '');
    if (!cleaned) {
      alert('Invalid file name.');
      return;
    }
    if (!cleaned.toLowerCase().endsWith('.json')) {
      cleaned += '.json';
    }
    setSelectedLayoutFileName(cleaned);
    if (savedLayoutsSelect) {
      var existing = Array.from(savedLayoutsSelect.options).map(function (opt) {
        return opt.value;
      });
      if (!existing.includes(cleaned)) {
        var option = document.createElement('option');
        option.value = cleaned;
        option.textContent = cleaned;
        savedLayoutsSelect.appendChild(option);
      }
      savedLayoutsSelect.value = cleaned;
    }
    saveImageSettings();
  }
  function deleteSelectedLayout() {
    if (!savedLayoutsSelect || !savedLayoutsSelect.value) {
      return;
    }
    var really = confirm('Delete selected layout?');
    if (!really) {
      return;
    }
    setSelectedLayoutFileName(savedLayoutsSelect.value);
    if (layoutActionInput) {
      layoutActionInput.value = 'delete';
    }
    var payloadInput = document.getElementById('editor_payload_input');
    if (payloadInput) {
      payloadInput.value = '{}';
    }
    var form = document.getElementById('image_settings_form');
    if (form) {
      form.submit();
    }
  }
  function openSelectedLayout() {
    if (!savedLayoutsSelect) {
      console.warn('[image-settings] openSelectedLayout: no savedLayoutsSelect element found');
      return;
    }
    var fileName = savedLayoutsSelect.value;
    setSelectedLayoutFileName(fileName);
    var layoutMap = getSavedLayoutMap();
    var selectedLayout = layoutMap[fileName];
    if (!selectedLayout) {
      console.warn('[image-settings] openSelectedLayout: no saved layout found for "' + fileName + '" in map', layoutMap);
      return;
    }
    if (!loadDocument(selectedLayout, true)) {
      console.warn('[image-settings] openSelectedLayout: loadDocument rejected the document for "' + fileName + '"', selectedLayout);
    }
  }
  function onModeChange() {
    if (modeInput) {
      modeInput.value = getMode();
    }
    refreshSavedLayoutsSelect();
    canvas.clear();
    updateCanvasDimensions();
    applyBackground();
    var singleConfigInput = document.getElementById('single_config_json');
    var collageConfigInput = document.getElementById('collage_config_json');
    var source = getMode() === 'single' ? singleConfigInput : collageConfigInput;
    var layoutFileName = getSelectedLayoutFileName();
    var layoutMap = getSavedLayoutMap();
    if (layoutFileName && layoutMap[layoutFileName]) {
      if (loadDocument(layoutMap[layoutFileName], true)) {
        return;
      }
    }
    if (source && source.value) {
      try {
        var parsed = JSON.parse(source.value);
        if (loadDocument(parsed, true)) {
          return;
        }
      } catch (error) {
        console.log('Unable to parse mode config', error);
      }
    }
    if (getMode() === 'single') {
      addPlaceholder();
    } else {
      addPlaceholder();
      addPlaceholder();
    }
    saveHistory();
  }
  var snapThreshold = 10;
  function handleObjectMoving(e) {
    var target = e.target;
    if (!target) {
      return;
    }
    target.setCoords();
    var bounds = target.getBoundingRect();
    var canvasWidth = canvas.getWidth();
    var canvasHeight = canvas.getHeight();
    var dx = 0;
    var dy = 0;
    var leftDelta = 0 - bounds.left;
    var rightDelta = canvasWidth - (bounds.left + bounds.width);
    var hCenterDelta = canvasWidth / 2 - (bounds.left + bounds.width / 2);
    if (Math.abs(leftDelta) < snapThreshold) {
      dx = leftDelta;
    } else if (Math.abs(rightDelta) < snapThreshold) {
      dx = rightDelta;
    } else if (Math.abs(hCenterDelta) < snapThreshold) {
      dx = hCenterDelta;
    }
    var topDelta = 0 - bounds.top;
    var bottomDelta = canvasHeight - (bounds.top + bounds.height);
    var vCenterDelta = canvasHeight / 2 - (bounds.top + bounds.height / 2);
    if (Math.abs(topDelta) < snapThreshold) {
      dy = topDelta;
    } else if (Math.abs(bottomDelta) < snapThreshold) {
      dy = bottomDelta;
    } else if (Math.abs(vCenterDelta) < snapThreshold) {
      dy = vCenterDelta;
    }
    if (dx !== 0 || dy !== 0) {
      target.set({
        left: target.left + dx,
        top: target.top + dy
      });
      target.setCoords();
    }
  }
  function handleObjectScaling(e) {
    var target = e.target;
    if (!target) {
      return;
    }
    if (target.lockAspectRatio) {
      target.set('scaleY', target.scaleX);
    }
    var transform = e.transform;
    if (!transform || !transform.corner || Math.abs(target.angle || 0) > 0.5) {
      target.setCoords();
      return;
    }
    var corner = transform.corner;
    var isRight = corner === 'tr' || corner === 'br' || corner === 'mr';
    var isLeft = corner === 'tl' || corner === 'bl' || corner === 'ml';
    var isBottom = corner === 'bl' || corner === 'br' || corner === 'mb';
    var isTop = corner === 'tl' || corner === 'tr' || corner === 'mt';
    var canvasWidth = canvas.getWidth();
    var canvasHeight = canvas.getHeight();
    target.setCoords();
    var bounds = target.getBoundingRect();

    // Snap the fixed (non-dragged) anchor corner into exact alignment first.
    // Otherwise, if the anchor sits even a few px off a canvas edge, filling
    // to the dragged corner while locked to an aspect ratio will hit one axis
    // exactly and leave a proportional gap on the other.
    var anchorDX = 0;
    var anchorDY = 0;
    if (isRight && Math.abs(bounds.left) < snapThreshold) {
      anchorDX = -bounds.left;
    } else if (isLeft && Math.abs(bounds.left + bounds.width - canvasWidth) < snapThreshold) {
      anchorDX = canvasWidth - (bounds.left + bounds.width);
    }
    if (isBottom && Math.abs(bounds.top) < snapThreshold) {
      anchorDY = -bounds.top;
    } else if (isTop && Math.abs(bounds.top + bounds.height - canvasHeight) < snapThreshold) {
      anchorDY = canvasHeight - (bounds.top + bounds.height);
    }
    if (anchorDX !== 0 || anchorDY !== 0) {
      target.set({
        left: target.left + anchorDX,
        top: target.top + anchorDY
      });
      target.setCoords();
      bounds = target.getBoundingRect();
    }
    var horizontal = null;
    if (isRight && bounds.width > 0) {
      var distance = Math.abs(bounds.left + bounds.width - canvasWidth);
      if (distance < snapThreshold) {
        horizontal = {
          factor: (canvasWidth - bounds.left) / bounds.width,
          distance: distance,
          anchorLeft: null
        };
      }
    } else if (isLeft && bounds.width > 0) {
      var _distance = Math.abs(bounds.left);
      if (_distance < snapThreshold) {
        horizontal = {
          factor: (bounds.left + bounds.width) / bounds.width,
          distance: _distance,
          anchorLeft: 0
        };
      }
    }
    var vertical = null;
    if (isBottom && bounds.height > 0) {
      var _distance2 = Math.abs(bounds.top + bounds.height - canvasHeight);
      if (_distance2 < snapThreshold) {
        vertical = {
          factor: (canvasHeight - bounds.top) / bounds.height,
          distance: _distance2,
          anchorTop: null
        };
      }
    } else if (isTop && bounds.height > 0) {
      var _distance3 = Math.abs(bounds.top);
      if (_distance3 < snapThreshold) {
        vertical = {
          factor: (bounds.top + bounds.height) / bounds.height,
          distance: _distance3,
          anchorTop: 0
        };
      }
    }
    if (target.lockAspectRatio) {
      // Only one uniform factor can be applied at a time, otherwise the
      // second axis silently overrides the first and the object jumps.
      // Prefer whichever edge is actually closer to its snap line.
      var chosen = horizontal && (!vertical || horizontal.distance <= vertical.distance) ? horizontal : vertical;
      if (chosen) {
        var newScale = target.scaleX * chosen.factor;
        target.set({
          scaleX: newScale,
          scaleY: newScale
        });
        if (chosen.anchorLeft !== undefined && chosen.anchorLeft !== null) {
          target.set('left', chosen.anchorLeft);
        }
        if (chosen.anchorTop !== undefined && chosen.anchorTop !== null) {
          target.set('top', chosen.anchorTop);
        }
      }
    } else {
      if (horizontal) {
        target.set('scaleX', target.scaleX * horizontal.factor);
        if (horizontal.anchorLeft !== null) {
          target.set('left', horizontal.anchorLeft);
        }
      }
      if (vertical) {
        target.set('scaleY', target.scaleY * vertical.factor);
        if (vertical.anchorTop !== null) {
          target.set('top', vertical.anchorTop);
        }
      }
    }
    target.setCoords();
  }
  function bindEvents() {
    canvas.on('object:added', saveHistory);
    canvas.on('object:modified', saveHistory);
    canvas.on('object:moving', handleObjectMoving);
    canvas.on('object:scaling', handleObjectScaling);
    canvas.on('object:resizing', handleTextResizing);
    canvas.on('object:removed', saveHistory);
    canvas.on('selection:created', updatePropertyPanels);
    canvas.on('selection:updated', updatePropertyPanels);
    canvas.on('selection:cleared', updatePropertyPanels);
    canvas.on('mouse:down', handleColorPickMouseDown);
    var addPlaceholderButton = document.getElementById('is_add_placeholder');
    if (addPlaceholderButton) {
      addPlaceholderButton.addEventListener('click', addPlaceholder);
    }
    var addTextButton = document.getElementById('is_add_text');
    if (addTextButton) {
      addTextButton.addEventListener('click', addText);
    }
    var addPictureButton = document.getElementById('is_add_picture');
    if (addPictureButton) {
      addPictureButton.addEventListener('click', addPicture);
    }
    if (picturePickerClose) {
      picturePickerClose.addEventListener('click', closePicturePicker);
    }
    if (picturePickerModal) {
      picturePickerModal.addEventListener('click', function (event) {
        if (event.target === picturePickerModal) {
          closePicturePicker();
        }
      });
    }
    if (picturePickerUploadInput) {
      picturePickerUploadInput.addEventListener('change', function () {
        var file = picturePickerUploadInput.files && picturePickerUploadInput.files[0];
        uploadPicture(file);
        picturePickerUploadInput.value = '';
      });
    }
    var undoButton = document.getElementById('is_undo');
    if (undoButton) {
      undoButton.addEventListener('click', undo);
    }
    var redoButton = document.getElementById('is_redo');
    if (redoButton) {
      redoButton.addEventListener('click', redo);
    }
    if (pictureTransparentEnabledInput) {
      pictureTransparentEnabledInput.addEventListener('change', function () {
        applyPicturePanelToActive(true);
      });
    }
    if (pictureTransparentColorInput) {
      pictureTransparentColorInput.addEventListener('input', function () {
        if (pictureTransparentEnabledInput) {
          pictureTransparentEnabledInput.checked = true;
        }
        applyPicturePanelToActive(false);
      });
      pictureTransparentColorInput.addEventListener('change', function () {
        applyPicturePanelToActive(true);
      });
    }
    if (pictureTransparentToleranceInput) {
      pictureTransparentToleranceInput.addEventListener('input', function () {
        applyPicturePanelToActive(false);
      });
      pictureTransparentToleranceInput.addEventListener('change', function () {
        applyPicturePanelToActive(true);
      });
    }
    if (pictureTransparentPickButton) {
      pictureTransparentPickButton.addEventListener('click', function () {
        if (colorPickTarget) {
          stopColorPick();
        } else {
          startColorPick();
        }
      });
    }
    if (textContentInput) {
      textContentInput.addEventListener('input', function () {
        var group = getActiveTextGroup();
        if (!group) {
          return;
        }
        getGroupTextbox(group).set('text', textContentInput.value);
        layoutTextGroup(group);
        canvas.requestRenderAll();
      });
      textContentInput.addEventListener('change', saveHistory);
    }
    if (textFontSelect) {
      textFontSelect.addEventListener('change', function () {
        var group = getActiveTextGroup();
        if (!group) {
          return;
        }
        var textbox = getGroupTextbox(group);
        group.set('fontPath', textFontSelect.value);
        textbox.set('fontFamily', fontFamilyForOrigin(textFontSelect.value));
        layoutTextGroup(group);
        ensureFontLoaded(textFontSelect.value).then(function () {
          textbox.initDimensions();
          layoutTextGroup(group);
          group.set('dirty', true);
          canvas.requestRenderAll();
        });
        canvas.requestRenderAll();
        saveHistory();
      });
    }
    if (textSizeInput) {
      textSizeInput.addEventListener('change', function () {
        var group = getActiveTextGroup();
        if (!group) {
          return;
        }
        var textbox = getGroupTextbox(group);
        textbox.set('fontSize', clampNumber(textSizeInput.value, 1, textbox.fontSize));
        layoutTextGroup(group);
        canvas.requestRenderAll();
        saveHistory();
      });
    }
    if (textColorInput) {
      textColorInput.addEventListener('input', function () {
        var group = getActiveTextGroup();
        if (!group) {
          return;
        }
        getGroupTextbox(group).set('fill', textColorInput.value);
        canvas.requestRenderAll();
      });
      textColorInput.addEventListener('change', saveHistory);
    }
    function updateActiveTextOutline() {
      var group = getActiveTextGroup();
      if (!group) {
        return;
      }
      group.set({
        outlineColor: textOutlineColorInput ? textOutlineColorInput.value : '#000000',
        outlineWidth: normalizeOutlineWidth(textOutlineWidthInput ? textOutlineWidthInput.value : 0)
      });
      applyTextOutline(group);
      canvas.requestRenderAll();
    }
    [textOutlineColorInput, textOutlineWidthInput].forEach(function (input) {
      if (!input) {
        return;
      }
      input.addEventListener('input', updateActiveTextOutline);
      input.addEventListener('change', function () {
        updateActiveTextOutline();
        saveHistory();
      });
    });
    ['left', 'center', 'right'].forEach(function (align) {
      var button = document.getElementById('is_text_align_' + align);
      if (!button) {
        return;
      }
      button.addEventListener('click', function () {
        var group = getActiveTextGroup();
        if (!group) {
          return;
        }
        var textbox = getGroupTextbox(group);
        textbox.set('textAlign', align);
        updateAlignButtonsState(align, group.verticalAlign);
        canvas.requestRenderAll();
        saveHistory();
      });
    });
    ['top', 'middle', 'bottom'].forEach(function (valign) {
      var button = document.getElementById('is_text_valign_' + valign);
      if (!button) {
        return;
      }
      button.addEventListener('click', function () {
        var group = getActiveTextGroup();
        if (!group) {
          return;
        }
        group.set('verticalAlign', valign);
        layoutTextGroup(group);
        updateAlignButtonsState(getGroupTextbox(group).textAlign, valign);
        canvas.requestRenderAll();
        saveHistory();
      });
    });
    [widthInput, heightInput].forEach(function (input) {
      if (input) {
        input.addEventListener('change', function () {
          updateCanvasDimensions();
          applyBackground();
        });
      }
    });
    [bgColorInput, bgImageInput, bgFitInput].forEach(function (input) {
      if (input) {
        input.addEventListener('change', applyBackground);
      }
    });
    if (modeSelect) {
      modeSelect.addEventListener('change', onModeChange);
    }
    if (savedLayoutsSelect) {
      savedLayoutsSelect.addEventListener('change', openSelectedLayout);
    }
    var saveAsButton = document.getElementById('is_save_as');
    if (saveAsButton) {
      saveAsButton.addEventListener('click', saveImageSettingsAs);
    }
    var deleteLayoutButton = document.getElementById('is_delete_layout');
    if (deleteLayoutButton) {
      deleteLayoutButton.addEventListener('click', deleteSelectedLayout);
    }
    window.addEventListener('resize', fitCanvasToViewport);
    document.addEventListener('keydown', function (event) {
      var focusedTag = event.target && event.target.tagName;
      var isFocusInFormControl = focusedTag === 'INPUT' || focusedTag === 'TEXTAREA' || focusedTag === 'SELECT' || event.target && event.target.isContentEditable;
      if (event.key === 'Escape' && colorPickTarget) {
        stopColorPick();
        return;
      }
      if (arrowKeyDeltas[event.key] && !isFocusInFormControl && !event.ctrlKey && !event.metaKey && !event.altKey) {
        if (nudgeActiveObject(event.key, event.shiftKey)) {
          event.preventDefault();
        }
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) {
          redo();
        } else {
          undo();
        }
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redo();
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        var targetTag = event.target && event.target.tagName;
        var isTypingInField = targetTag === 'INPUT' || targetTag === 'TEXTAREA' || event.target && event.target.isContentEditable;
        var activeObject = canvas.getActiveObject();
        var isEditingText = activeObject && activeObject.isEditing;
        if (isTypingInField || isEditingText) {
          return;
        }
        removeSelectedObject();
      }
    });
    window.saveImageSettings = saveImageSettings;
  }
  function initialize() {
    populateFontSelect();
    preloadAllFonts();
    updatePropertyPanels();
    updateCanvasDimensions();
    applyBackground();
    refreshSavedLayoutsSelect();
    onModeChange();
  }
  bindEvents();
  initialize();
})();