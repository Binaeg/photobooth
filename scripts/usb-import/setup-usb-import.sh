#!/bin/bash
#
# Sets up (or removes) the automatic USB import:
# when a USB stick is plugged in, images in its folder "Hintergruende" / "Backgrounds"
# are imported into Photobooth (src/UsbImporter.php, bin/photobooth photobooth:usb:import).
#
# Usage:
#   sudo bash scripts/usb-import/setup-usb-import.sh            # enable
#   sudo bash scripts/usb-import/setup-usb-import.sh --remove   # disable
#   sudo bash scripts/usb-import/setup-usb-import.sh --status   # show state
#   sudo bash scripts/usb-import/setup-usb-import.sh --run      # import now from all plugged-in sticks

set -u

INSTALLFOLDERPATH="$(cd "$(dirname "$(realpath "$0")")/../.." && pwd)"
SERVICE_FILE="/etc/systemd/system/photobooth-usb-import@.service"
UDEV_RULE="/etc/udev/rules.d/99-photobooth-usb-import.rules"
PKLA_DIR="/etc/polkit-1/localauthority/50-local.d"
RULES_DIR="/etc/polkit-1/rules.d"

ok() { echo -e "\e[32m✔\e[0m $*"; }
fail() { echo -e "\e[31m✘\e[0m $*" >&2; }

if [[ $EUID -ne 0 ]]; then
    fail "Bitte mit sudo ausführen: sudo bash $0 ${*:-}"
    exit 1
fi

if [[ ! -x "$INSTALLFOLDERPATH/bin/photobooth" && ! -f "$INSTALLFOLDERPATH/bin/photobooth" ]]; then
    fail "Photobooth nicht gefunden in $INSTALLFOLDERPATH (bin/photobooth fehlt)."
    exit 1
fi

reload() {
    systemctl daemon-reload >/dev/null 2>&1
    udevadm control --reload-rules >/dev/null 2>&1
}

status() {
    [[ -f "$SERVICE_FILE" ]] && ok "systemd-Service: $SERVICE_FILE" || fail "systemd-Service fehlt"
    [[ -f "$UDEV_RULE" ]] && ok "udev-Regel: $UDEV_RULE" || fail "udev-Regel fehlt"
    if [[ -f "$PKLA_DIR/photobooth.pkla" || -f "$RULES_DIR/photobooth.rules" ]]; then
        ok "polkit-Regel (www-data darf USB-Sticks mounten)"
    else
        fail "polkit-Regel fehlt"
    fi
    echo
    echo "Letzte Import-Läufe:"
    journalctl -u 'photobooth-usb-import@*' -n 15 --no-pager 2>/dev/null || true
}

create_polkit_rule() {
    if [[ -d "$PKLA_DIR" ]]; then
        cat >"$PKLA_DIR/photobooth.pkla" <<'EOF'
[Allow www-data to mount drives with udisks2]
Identity=unix-user:www-data
Action=org.freedesktop.udisks2.filesystem-mount*;org.freedesktop.udisks2.filesystem-unmount*
ResultAny=yes
ResultInactive=yes
ResultActive=yes
EOF
    elif [[ -d "$RULES_DIR" ]]; then
        cat >"$RULES_DIR/photobooth.rules" <<'EOF'
polkit.addRule(function(action, subject) {
    if (subject.isUser && subject.user == "www-data" &&
        (action.id.indexOf("org.freedesktop.udisks2.filesystem-mount") == 0 ||
         action.id.indexOf("org.freedesktop.udisks2.filesystem-unmount") == 0)) {
        return polkit.Result.YES;
    }
});
EOF
    else
        return 1
    fi
}

enable() {
    local php_bin
    php_bin="$(command -v php)"
    if [[ -z "$php_bin" ]]; then
        fail "php nicht gefunden."
        exit 1
    fi
    if ! command -v udisksctl >/dev/null 2>&1; then
        fail "udisksctl nicht gefunden. Installieren mit: sudo apt install udisks2"
        exit 1
    fi

    if create_polkit_rule; then
        ok "polkit-Regel angelegt"
    else
        fail "Kein polkit-Verzeichnis gefunden - www-data kann den Stick evtl. nicht mounten."
    fi

    cat >"$SERVICE_FILE" <<EOF
[Unit]
Description=Photobooth: import backgrounds from USB stick %I
After=udisks2.service
Wants=udisks2.service

[Service]
Type=oneshot
User=www-data
Group=www-data
WorkingDirectory=$INSTALLFOLDERPATH
ExecStart=$php_bin $INSTALLFOLDERPATH/bin/photobooth photobooth:usb:import /dev/%I
TimeoutStartSec=600
EOF
    ok "systemd-Service angelegt"

    # Only "add" = plugging in. Mounting/unmounting by the USB sync does not trigger it.
    cat >"$UDEV_RULE" <<'EOF'
ACTION=="add", SUBSYSTEM=="block", ENV{ID_BUS}=="usb", ENV{ID_FS_USAGE}=="filesystem", TAG+="systemd", ENV{SYSTEMD_WANTS}+="photobooth-usb-import@%k.service"
EOF
    ok "udev-Regel angelegt"

    reload
    echo
    ok "Automatischer USB-Import ist aktiv."
    echo "  Bilder im Ordner \"Hintergruende\" oder \"Backgrounds\" eines USB-Sticks werden beim Einstecken importiert."
    echo "  Log ansehen:   journalctl -u 'photobooth-usb-import@*' -f"
}

remove() {
    rm -f "$SERVICE_FILE" "$UDEV_RULE"
    reload
    ok "Automatischer USB-Import entfernt (polkit-Regel bleibt für USB-Sync erhalten)."
}

run_now() {
    sudo -u www-data php "$INSTALLFOLDERPATH/bin/photobooth" photobooth:usb:import
}

case "${1:-}" in
    --remove) remove ;;
    --status) status ;;
    --run) run_now ;;
    "" | --enable) enable ;;
    *)
        echo "Usage: sudo bash $0 [--enable|--remove|--status|--run]"
        exit 1
        ;;
esac
