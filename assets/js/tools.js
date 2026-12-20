/* eslint n/no-unsupported-features/node-builtins: "off" */
/* globals remoteBuzzerClient */
const photoboothTools = (function () {
    // vars
    const notificationTimeout = config.ui.notification_timeout * 1000,
        api = {};

    api.translations = null;
    api.sounds = null;
    api.isPrinting = false;

    api.initialize = async function () {
        const resultTranslations = await fetch(environment.publicFolders.api + '/translations.php', {
            cache: 'no-store'
        });
        this.translations = await resultTranslations.json();
        const resultSounds = await fetch(environment.publicFolders.api + '/sounds.php', {
            cache: 'no-store'
        });
        this.sounds = await resultSounds.json();
        this.registerEvents();
    };

    api.registerEvents = () => {
        document.querySelectorAll('[data-command]').forEach((button) => {
            button.addEventListener('click', (event) => {
                const target = event.currentTarget;
                const data = target.dataset;

                // Check if command is in list of supported events
                // This can be dropped after all actions are migrated
                if (!['remotebuzzer', 'reload'].includes(data.command)) {
                    return;
                }

                event.preventDefault();
                event.stopImmediatePropagation();

                const name = 'photobooth.' + data.command;
                const detail = {
                    trigger: target,
                    data: Object.assign({}, data)
                };

                api.console.log('dispatch: ' + name);
                const customEvent = new CustomEvent(name, { detail: detail });
                document.dispatchEvent(customEvent);
            });
        });

        document.addEventListener('photobooth.remotebuzzer', (event) => {
            api.getRequest(
                window.location.protocol +
                    '//' +
                    config.remotebuzzer.serverip +
                    ':' +
                    config.remotebuzzer.port +
                    '/commands/' +
                    event.detail.data.action
            );
        });

        document.addEventListener('photobooth.reload', () => {
            api.reloadPage();
        });
    };

    api.console = {
        log: function (...content) {
            console.log('[', new Date().toISOString(), ']: ' + JSON.stringify(content));
        },
        logDev: function (...content) {
            if (config.dev.loglevel > 0) {
                console.log('[', new Date().toISOString(), ']: ' + JSON.stringify(content));
            }
        }
    };

    api.getTranslation = function (key) {
        if (!this.translations[key]) {
            this.console.logDev('translation key not found: ' + key);

            return key;
        }

        return this.translations[key];
    };

    api.getSound = function (key) {
        if (!this.sounds[key]) {
            this.console.logDev('sound key not found: ' + key);

            return null;
        }

        return this.sounds[key];
    };

    api.overlay = {
        element: null,
        show: (message, type = 'default') => {
            if (api.overlay.element === null) {
                const element = document.createElement('div');
                element.classList.add('overlay');
                document.body.append(element);
                api.overlay.element = element;
            }
            api.overlay.element.innerHTML = message;
            api.overlay.element.dataset.type = type;
        },
        showWaiting: (message) => {
            const spinnerIconClass =
                (config.icons.spinner || '').replace(/\bfa-cog\b/g, 'fa-spinner').trim() || 'fa fa-spinner fa-spin';
            api.overlay.show(
                '<div><i class="' + spinnerIconClass + '"></i></div><div>' + message + '</div>',
                'progress'
            );
        },
        showSuccess: (message) => {
            api.overlay.show(message, 'success');
        },
        showWarning: (message) => {
            api.overlay.show(message, 'warning');
        },
        showError: (message) => {
            api.overlay.show(message, 'error');
        },
        close: () => {
            if (api.overlay.element !== null) {
                api.overlay.element.remove();
                api.overlay.element = null;
            }
        }
    };

    api.button = {
        create: (label, iconClass, severity = 'default', prefix = '') => {
            const button = document.createElement('button');
            button.classList.add(prefix + 'button');
            button.classList.add('rotaryfocus');
            button.dataset.severity = severity;

            const iconWrap = document.createElement('span');
            iconWrap.classList.add(prefix + 'button--icon');
            const icon = document.createElement('i');
            icon.classList = iconClass;
            iconWrap.appendChild(icon);
            button.appendChild(iconWrap);

            if (label === '') {
                return button;
            }

            const labelWrap = document.createElement('span');
            labelWrap.classList.add(prefix + 'button--label');
            labelWrap.innerHTML = api.getTranslation(label);
            button.appendChild(labelWrap);

            return button;
        }
    };

    api.modal = {
        element: null,
        open: (type = 'default') => {
            if (api.modal.element === null) {
                const element = document.createElement('div');
                element.dataset.type = type;
                element.classList.add('modal');
                element.classList.add('rotarygroup');

                const inner = document.createElement('div');
                inner.classList.add('modal-inner');
                element.appendChild(inner);

                const body = document.createElement('div');
                body.classList.add('modal-body');
                inner.appendChild(body);

                const buttonbar = document.createElement('div');
                buttonbar.classList.add('modal-buttonbar');
                const closeButton = api.button.create('close', 'fa fa-times', 'default', 'modal-');
                closeButton.addEventListener('click', () => api.modal.close());
                buttonbar.appendChild(closeButton);
                inner.appendChild(buttonbar);

                document.body.append(element);
                api.modal.element = element;
            }
        },
        close: () => {
            if (api.modal.element !== null) {
                api.modal.element.remove();
                api.modal.element = null;
            }
        }
    };

    api.confirm = async (confirmationText) => {
        return new Promise((resolve) => {
            const element = document.createElement('dialog');
            element.classList.add('dialog');
            element.classList.add('rotarygroup');

            const message = document.createElement('div');
            message.classList.add('dialog-message');
            message.textContent = confirmationText;
            element.appendChild(message);

            const buttonbar = document.createElement('div');
            buttonbar.classList.add('dialog-buttonbar');
            element.appendChild(buttonbar);

            // confirm
            const confirmButton = api.button.create('confirm', 'fa fa-check', 'default', 'dialog-');
            confirmButton.addEventListener('click', () => {
                element.close(true);
                element.remove();
                resolve(true);
            });
            buttonbar.appendChild(confirmButton);

            // cancel
            const cancelButton = api.button.create('cancel', 'fa fa-times', 'default', 'dialog-');
            cancelButton.addEventListener('click', () => {
                element.close(false);
                element.remove();
                resolve(false);
            });
            buttonbar.appendChild(cancelButton);

            element.addEventListener('cancel', function () {
                element.close(false);
                element.remove();
                resolve(false);
            });

            document.body.append(element);
            element.showModal();
        });
    };

    api.alert = async (message) => {
        return new Promise((resolve) => {
            const element = document.createElement('dialog');
            element.classList.add('dialog');
            element.classList.add('rotarygroup');

            const messageElement = document.createElement('div');
            messageElement.classList.add('dialog-message');
            messageElement.textContent = message;
            element.appendChild(messageElement);

            const buttonbar = document.createElement('div');
            buttonbar.classList.add('dialog-buttonbar');
            element.appendChild(buttonbar);

            const okButton = api.button.create('confirm', 'fa fa-check', 'default', 'dialog-');
            okButton.addEventListener('click', () => {
                element.close(true);
                element.remove();
                resolve();
            });
            buttonbar.appendChild(okButton);

            element.addEventListener('cancel', function () {
                element.close(true);
                element.remove();
                resolve();
            });

            document.body.append(element);
            element.showModal();
        });
    };

    api.askCopies = async () => {
        return new Promise((resolve) => {
            const element = document.createElement('dialog');
            element.classList.add('dialog');
            element.classList.add('rotarygroup');

            const message = document.createElement('div');
            message.classList.add('dialog-message');
            message.textContent = api.getTranslation('print:choose_copies');
            element.appendChild(message);

            const inputSection = document.createElement('div');
            inputSection.classList.add('buttonbar--print-copies');
            const minusButton = api.button.create('', 'fa fa-minus', 'default', '');
            const plusButton = api.button.create('', 'fa fa-plus', 'default', '');
            const inputText = document.createElement('input');
            inputText.classList.add('form-input-copies');
            inputText.value = '1';
            minusButton.addEventListener('click', () => {
                const oldValue = parseInt(inputText.value, 10);
                inputText.value = String(Math.max(1, oldValue - 1));
            });
            plusButton.addEventListener('click', () => {
                const oldValue = parseInt(inputText.value, 10);
                inputText.value = String(Math.min(config.print.max_multi, oldValue + 1));
            });
            inputSection.append(minusButton);
            inputSection.append(inputText);
            inputSection.append(plusButton);
            element.append(inputSection);

            const buttonbar = document.createElement('div');
            buttonbar.classList.add('dialog-buttonbar');
            element.appendChild(buttonbar);

            // confirm
            const confirmButton = api.button.create('print', 'fa fa-check', 'default', 'dialog-');
            confirmButton.addEventListener('click', () => {
                element.close(true);
                element.remove();
                resolve(inputText.value);
            });
            buttonbar.appendChild(confirmButton);

            // cancel
            const cancelButton = api.button.create('cancel', 'fa fa-times', 'default', 'dialog-');
            cancelButton.addEventListener('click', () => {
                element.close(false);
                element.remove();
                resolve(false);
            });
            buttonbar.appendChild(cancelButton);

            element.addEventListener('cancel', function () {
                element.close(false);
                element.remove();
                resolve(false);
            });

            document.body.append(element);
            element.showModal();
        });
    };

    api.reloadPage = function () {
        const url = new URL(window.location.href);
        url.searchParams.set('refresh', '1');
        window.location.href = url.toString();
    };

    api.getRequest = function (url) {
        api.console.log('Sending GET request to: ' + url);
        fetch(new Request(url), {
            method: 'GET',
            mode: 'cors',
            credentials: 'same-origin'
        })
            .then(function (response) {
                if (response.status === 200) {
                    return response.text();
                } else if (response.status === 404) {
                    throw new Error('No records found');
                } else {
                    throw new Error('Unhandled request status: ' + response.status);
                }
            })
            .then(function (data) {
                api.console.log(data);
            })
            .catch(function (error) {
                api.console.log('Error occurred: ' + error.message);
            });
    };

    api.isVideoFile = function (filename) {
        const extension = api.getFileExtension(filename);

        return extension === 'mp4' || extension === 'gif';
    };

    api.getFileExtension = function (filename) {
        const parts = filename.split('.');

        return parts[parts.length - 1];
    };

    api.resetPrintErrorMessage = function (cb, to) {
        setTimeout(() => {
            api.overlay.close();
            cb();
            api.isPrinting = false;
        }, to);
    };

    api.getPrintQueueJobCount = async function () {
        try {
            const response = await fetch(environment.publicFolders.api + '/printDB.php?action=getQueueJobCount', {
                cache: 'no-store'
            });
            const data = await response.json();

            return data.jobCount || 0;
        } catch (error) {
            api.console.log('ERROR: Failed to fetch print queue job count: ', error);

            return 0;
        }
    };

    api.printImage = async function (imageSrc, copies, cb) {
        const handlePrintResponse = function (data) {
            api.console.log('Picture processed: ', data);

            if (data.status == 'locking') {
                api.overlay.showWarning(config.print.locking_msg + ' (' + api.getTranslation('printed') + ' ' + data.count + ')');
                api.resetPrintErrorMessage(cb, config.print.time);
                $('.print-unlock-button').removeClass('hidden');
                return;
            }

            if (data.status == 'queued') {
                api.overlay.showWarning(api.getTranslation('print_queued'));
                api.resetPrintErrorMessage(cb, 2000);
                return;
            }

            if (data.status == 'paper_empty') {
                // Roll empty: job was not sent. Show the message once, then carry on as usual.
                api.console.log('Print not sent: paper roll empty.');
                api.overlay.showWarning(data.message);
                api.resetPrintErrorMessage(cb, config.print.time);
                return;
            }

            if (data.status == 'error') {
                if (data.error) {
                    api.console.log('ERROR: An error occurred: ', data.error);
                } else {
                    api.console.log('ERROR: An error occurred on print.');
                }
                api.resetPrintErrorMessage(cb, config.print.time);
                return;
            }

            setTimeout(function () {
                api.overlay.close();
                cb();
                api.isPrinting = false;
            }, config.print.time);
        };

        const extractPrintResponse = function (jqXHR) {
            if (!jqXHR) {
                return null;
            }

            if (jqXHR.responseJSON && jqXHR.responseJSON.status) {
                return jqXHR.responseJSON;
            }

            if (typeof jqXHR.responseText !== 'string' || jqXHR.responseText.length === 0) {
                return null;
            }

            try {
                const parsed = JSON.parse(jqXHR.responseText);
                if (parsed && parsed.status) {
                    return parsed;
                }
            } catch (ignored) {
                api.console.log('Failed to parse response as JSON.', ignored);
                // Continue with relaxed extraction below.
            }

            const matches = jqXHR.responseText.match(/\{[\s\S]*?\}/g);
            if (!matches) {
                return null;
            }

            for (let i = matches.length - 1; i >= 0; i--) {
                try {
                    const candidate = JSON.parse(matches[i]);
                    if (candidate && candidate.status) {
                        return candidate;
                    }
                } catch (ignored) {
                    api.console.log('Failed to parse candidate response as JSON.', ignored);
                    // Try next candidate.
                }
            }

            return null;
        };

        if (api.isVideoFile(imageSrc)) {
            api.console.log('ERROR: An error occurred: attempt to print non printable file.');
            api.overlay.showError(api.getTranslation('no_printing'));
            setTimeout(() => api.overlay.close(), notificationTimeout);
        } else if (api.isPrinting) {
            api.console.log('Printing in progress: ' + api.isPrinting);
        } else {
            const queueJobCount = await api.getPrintQueueJobCount();
            if (queueJobCount > 0) {
                api.console.log('Print blocked: printer queue has ' + queueJobCount + ' pending job(s), likely out of paper.');
                await api.alert(api.getTranslation('print_queue_confirm'));
                if (typeof cb === 'function') {
                    cb();
                }
                return;
            }

            api.overlay.show(api.getTranslation('printing'));
            api.isPrinting = true;
            if (typeof remoteBuzzerClient !== 'undefined') {
                remoteBuzzerClient.inProgress('print');
            }
            $.ajax({
                method: 'GET',
                url: environment.publicFolders.api + '/print.php',
                dataType: 'json',
                data: {
                    filename: imageSrc,
                    copies: copies
                },
                success: (data) => {
                    handlePrintResponse(data);
                },
                error: (jqXHR, textStatus) => {
                    const recoveredResponse = extractPrintResponse(jqXHR);

                    if (recoveredResponse && recoveredResponse.status && recoveredResponse.status !== 'error') {
                        api.console.log('Print finished despite transport/parse error: ', recoveredResponse);
                        handlePrintResponse(recoveredResponse);
                        return;
                    }

                    api.console.log('ERROR: Print failed: ', textStatus);
                    api.resetPrintErrorMessage(cb, notificationTimeout);
                }
            });
        }
    };

    $(document).on('keyup', function (ev) {
        if (config.reload.key && parseInt(config.reload.key, 10) === ev.keyCode) {
            api.reloadPage();
        }
    });

    return api;
})();

// Init on domready
$(function () {
    photoboothTools.initialize().then(() => {
        photoboothTools.console.log('PhotoboothTools: initialized');
        photoboothTools.console.log('Loglevel: ' + config.dev.loglevel);
    });
});
