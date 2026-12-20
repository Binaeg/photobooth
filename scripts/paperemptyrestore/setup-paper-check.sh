#!/bin/bash
#
# Richtet die Papier-leer-Prüfung vor dem Drucken ein (oder entfernt sie):
#   - prüft, ob ipptool vorhanden ist (Paket cups-ipp-utils)
#   - installiert den bestehenden CUPS-Watchdog (gibt die Queue nach
#     Papier-leer automatisch wieder frei, verwirft zu alte Jobs)
#   - udev-Regel: Citizen CZ-01 (USB 1343:000c) neu erkannt -> paper-roll-changed.sh
#
# Die Prüfung selbst (check_print_allowed.sh) ruft api/print.php direkt aus dem
# Repository auf; dafür muss nichts installiert werden.
#
# Verwendung:
#   sudo bash scripts/paperemptyrestore/setup-paper-check.sh            # einrichten
#   sudo bash scripts/paperemptyrestore/setup-paper-check.sh --remove   # udev-Regel entfernen
#   sudo bash scripts/paperemptyrestore/setup-paper-check.sh --status   # Zustand anzeigen

set -u

SCRIPT_DIR="$(cd "$(dirname "$(realpath "$0")")" && pwd)"
INSTALLFOLDERPATH="$(cd "$SCRIPT_DIR/../.." && pwd)"
UDEV_RULE="/etc/udev/rules.d/99-photobooth-paper-roll.rules"
WATCHDOG_BIN="/usr/local/bin/cups-watchdog.sh"
WATCHDOG_UNIT_DIR="/etc/systemd/system"

ok() { echo -e "\e[32m✔\e[0m $*"; }
fail() { echo -e "\e[31m✘\e[0m $*" >&2; }

if [[ $EUID -ne 0 ]]; then
    fail "Bitte mit sudo ausführen: sudo bash $0 ${*:-}"
    exit 1
fi

status() {
    command -v ipptool >/dev/null 2>&1 && ok "ipptool vorhanden" || fail "ipptool fehlt (sudo apt install cups-ipp-utils)"
    [[ -f "$UDEV_RULE" ]] && ok "udev-Regel: $UDEV_RULE" || fail "udev-Regel fehlt"
    systemctl is-active --quiet cups-watchdog.timer && ok "cups-watchdog.timer aktiv" || fail "cups-watchdog.timer nicht aktiv"
    echo
    echo -n "Prints übrig: "
    bash "$SCRIPT_DIR/get_prints_remaining.sh"
    echo -n "Prüfung vor dem Druck: "
    out="$(bash "$SCRIPT_DIR/check_print_allowed.sh" 2>/dev/null)"
    rc=$?
    echo "Exit $rc ${out:+– $out}"
    echo
    echo "Letzte Meldungen:"
    journalctl -t photobooth-paper -t cups-watchdog -n 15 --no-pager 2>/dev/null || true
}

enable() {
    if ! command -v ipptool >/dev/null 2>&1; then
        echo "Installiere cups-ipp-utils (ipptool) ..."
        apt-get install -y cups-ipp-utils >/dev/null 2>&1 && ok "cups-ipp-utils installiert" \
            || fail "cups-ipp-utils konnte nicht installiert werden – ohne ipptool ist der Stand immer 'unbekannt' (es wird dann normal gedruckt)"
    fi

    # Bestehender Mechanismus: Queue nach Papier-leer automatisch reaktivieren.
    install -m 755 "$SCRIPT_DIR/cups-watchdog.sh" "$WATCHDOG_BIN"
    install -m 644 "$SCRIPT_DIR/cups-watchdog.service" "$WATCHDOG_UNIT_DIR/cups-watchdog.service"
    install -m 644 "$SCRIPT_DIR/cups-watchdog.timer" "$WATCHDOG_UNIT_DIR/cups-watchdog.timer"
    systemctl daemon-reload
    systemctl enable --now cups-watchdog.timer >/dev/null 2>&1 && ok "cups-watchdog.timer aktiv" \
        || fail "cups-watchdog.timer konnte nicht aktiviert werden"

    mkdir -p "$INSTALLFOLDERPATH/var/run"
    chown www-data:www-data "$INSTALLFOLDERPATH/var/run" 2>/dev/null || true

    cat >"$UDEV_RULE" <<EOF
# Photobooth: Citizen CZ-01 neu erkannt (Einschalten / USB neu verbunden)
# -> neue Rolle annehmen, nächster Druck frischt den Medienstand in CUPS auf.
ACTION=="add", SUBSYSTEM=="usb", ENV{DEVTYPE}=="usb_device", ATTR{idVendor}=="1343", ATTR{idProduct}=="000c", RUN+="/bin/bash $SCRIPT_DIR/paper-roll-changed.sh"
EOF
    udevadm control --reload-rules >/dev/null 2>&1
    ok "udev-Regel angelegt: $UDEV_RULE"
}

remove() {
    rm -f "$UDEV_RULE"
    udevadm control --reload-rules >/dev/null 2>&1
    ok "udev-Regel entfernt (cups-watchdog bleibt aktiv)"
}

case "${1:-}" in
    --remove) remove ;;
    --status) status ;;
    "") enable; echo; status ;;
    *) fail "Unbekannte Option: $1"; exit 1 ;;
esac
