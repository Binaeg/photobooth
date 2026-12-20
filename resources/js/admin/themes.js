"use strict";

function _typeof(o) { "@babel/helpers - typeof"; return _typeof = "function" == typeof Symbol && "symbol" == typeof Symbol.iterator ? function (o) { return typeof o; } : function (o) { return o && "function" == typeof Symbol && o.constructor === Symbol && o !== Symbol.prototype ? "symbol" : typeof o; }, _typeof(o); }
/* eslint n/no-unsupported-features/node-builtins: "off" */
/* globals photoboothTools */
$(function () {
  function initThemes() {
    var apiBase = '../api/themes.php';
    var $nameInput = $('#theme-name');
    var $saveButton = $('#theme-save-btn');
    var $loadButton = $('#theme-load-btn');
    var $deleteButton = $('#theme-delete-btn');
    var $select = $('#theme-select');
    var $currentInput = $('input[name="theme[current]"]');
    function updateLoadButtonState() {
      if ($loadButton.length === 0 || $deleteButton.length === 0) {
        return;
      }
      var selected = $select.val();
      var current = $currentInput.length ? $currentInput.val() : '';
      var isDifferent = selected && current && selected !== current;

      // Highlight load button in green when a different theme is selected
      if (isDifferent) {
        $loadButton.addClass('ring-2 ring-green-500');
      } else {
        $loadButton.removeClass('ring-2 ring-green-500');
      }

      // Disable load button when no theme is selected
      if (!selected) {
        $loadButton.prop('disabled', true);
        $loadButton.addClass('opacity-40 cursor-not-allowed');
      } else {
        $loadButton.prop('disabled', false);
        $loadButton.removeClass('opacity-40 cursor-not-allowed');
      }

      // Disable delete button when no theme is selected
      if (!selected) {
        $deleteButton.prop('disabled', true);
        $deleteButton.addClass('opacity-40 cursor-not-allowed');
      } else {
        $deleteButton.prop('disabled', false);
        $deleteButton.removeClass('opacity-40 cursor-not-allowed');
      }
    }
    function getThemeElements() {
      var elements = [];
      $('[data-theme-field="true"]').each(function (_, el) {
        var $el = $(el);
        if ($el.attr('type') === 'hidden') {
          return;
        }
        elements.push(el);
      });
      return elements;
    }
    function parseFieldName(name) {
      var parts = [];
      var regex = /([^[]+)|\[([^\]]*)\]/g;
      var match;
      while ((match = regex.exec(name)) !== null) {
        var key = match[1] || match[2];
        if (key !== '') {
          parts.push(key);
        }
      }
      return parts;
    }
    function setNestedValue(target, path, value) {
      if (!Array.isArray(path) || path.length === 0) {
        return;
      }
      var current = target;
      for (var i = 0; i < path.length - 1; i++) {
        var key = path[i];
        if (!Object.prototype.hasOwnProperty.call(current, key) || _typeof(current[key]) !== 'object' || current[key] === null) {
          current[key] = {};
        }
        current = current[key];
      }
      current[path[path.length - 1]] = value;
    }
    function getNestedValue(source, path) {
      if (!Array.isArray(path) || path.length === 0) {
        return undefined;
      }
      var current = source;
      for (var i = 0; i < path.length; i++) {
        var key = path[i];
        if (!current || !Object.prototype.hasOwnProperty.call(current, key)) {
          return undefined;
        }
        current = current[key];
      }
      return current;
    }
    function collectCurrentTheme() {
      var elements = getThemeElements();
      var data = {};
      elements.forEach(function (el) {
        var $el = $(el);
        var name = $el.attr('name');
        if (!name) {
          return;
        }
        var path = parseFieldName(name);
        if (!path.length) {
          return;
        }
        var value;
        if (el.tagName === 'INPUT') {
          if ($el.attr('type') === 'checkbox') {
            value = $el.is(':checked') ? 'true' : 'false';
          } else {
            value = $el.val();
          }
        } else if (el.tagName === 'SELECT') {
          value = $el.val();
        } else if (el.tagName === 'TEXTAREA') {
          value = $el.val();
        }
        setNestedValue(data, path, value);
      });
      return data;
    }
    function applyTheme(theme) {
      if (!theme || _typeof(theme) !== 'object') {
        return;
      }
      var elements = getThemeElements();
      elements.forEach(function (el) {
        var $el = $(el);
        var name = $el.attr('name');
        if (!name) {
          return;
        }
        var path = parseFieldName(name);
        var value = getNestedValue(theme, path);

        // Fallback for older flat themes
        if (typeof value === 'undefined' && Object.prototype.hasOwnProperty.call(theme, name)) {
          value = theme[name];
        }
        if (typeof value === 'undefined') {
          return;
        }
        if (el.tagName === 'INPUT') {
          if ($el.attr('type') === 'checkbox') {
            $el.prop('checked', value === true || value === 'true');
          } else {
            $el.val(value);
          }
        } else if (el.tagName === 'SELECT') {
          $el.val(value).trigger('change');
        } else if (el.tagName === 'TEXTAREA') {
          $el.val(value);
        }
        $el.trigger('change');
      });
    }
    function refreshSelect() {
      var current = $currentInput.length ? $currentInput.val() : '';
      var previousSelected = $select.val();
      $.getJSON(apiBase, {
        action: 'list',
        _: Date.now()
      }).done(function (data) {
        var themes = Array.isArray(data.themes) ? data.themes : [];
        $select.empty();
        $('<option>', {
          value: '',
          text: photoboothTools.getTranslation('theme_choose')
        }).appendTo($select);
        themes.slice().sort().forEach(function (key) {
          $('<option>', {
            value: key,
            text: key,
            selected: key === previousSelected
          }).appendTo($select);
        });
        if (current && $nameInput.length) {
          $nameInput.val(current);
        }
        updateLoadButtonState();
      }).fail(function () {
        photoboothTools.overlay.showError(photoboothTools.getTranslation('error'));
      });
    }
    $select.on('change', function () {
      updateLoadButtonState();
    });
    $saveButton.on('click', function () {
      var name = $nameInput.val().trim();
      if (!name) {
        return;
      }
      var payload = {
        action: 'save',
        name: name,
        theme: collectCurrentTheme()
      };
      $.ajax({
        url: apiBase,
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify(payload),
        dataType: 'json'
      }).done(function () {
        if ($currentInput.length) {
          $currentInput.val(name);
        }
        $select.val(name);
        $nameInput.val(name);
        refreshSelect();
        updateLoadButtonState();
      }).fail(function () {
        photoboothTools.overlay.showError(photoboothTools.getTranslation('error'));
      });
    });
    $loadButton.on('click', function () {
      var selected = $select.val();
      if (!selected) {
        return;
      }
      $.getJSON(apiBase, {
        action: 'get',
        name: selected,
        _: Date.now()
      }).done(function (data) {
        if (data.status === 'success' && data.theme) {
          applyTheme(data.theme);
          if ($currentInput.length) {
            $currentInput.val(selected);
          }
          if ($nameInput.length) {
            $nameInput.val(selected);
          }
          updateLoadButtonState();
        }
      }).fail(function () {
        photoboothTools.overlay.showError(photoboothTools.getTranslation('error'));
      });
    });
    $deleteButton.on('click', function () {
      var selected = $select.val();
      if (!selected) {
        return;
      }
      var payload = {
        action: 'delete',
        name: selected
      };
      $.ajax({
        url: apiBase,
        method: 'POST',
        contentType: 'application/json',
        data: JSON.stringify(payload),
        dataType: 'json'
      }).done(function () {
        refreshSelect();
        updateLoadButtonState();
      }).fail(function () {
        photoboothTools.overlay.showError(photoboothTools.getTranslation('error'));
      });
    });
    refreshSelect();
    updateLoadButtonState();
  }
  photoboothTools.initialize().then(function () {
    initThemes();
  });
});