#!/bin/bash
#
# paper-roll-changed – meldet "neue Rolle eingelegt".
#
# Setzt das Flag, das check_print_allowed.sh trotz eines alten Marker-Werts von
# 0 genau einen Druck durchlassen lässt (siehe dort). Der Druck frischt den
# Medienstand in CUPS auf.
#
# Wird automatisch per udev aufgerufen, sobald der Citizen CZ-01
# (USB 1343:000c) neu erkannt wird (Einschalten, USB neu einstecken, Boot).
# Manuell:
#   sudo bash scripts/paperemptyrestore/paper-roll-changed.sh

SCRIPT_DIR="$(cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" && pwd)"
INSTALLFOLDERPATH="$(cd "$SCRIPT_DIR/../.." && pwd)"
FLAG_FILE="${PAPER_FLAG_FILE:-$INSTALLFOLDERPATH/var/run/paper-roll-changed}"

mkdir -p "$(dirname "$FLAG_FILE")" || exit 1
date +%s >"$FLAG_FILE" || exit 1

# Der Webserver (www-data) muss das Flag beim Verbrauchen löschen können.
if [[ $EUID -eq 0 ]] && id www-data >/dev/null 2>&1; then
    chown www-data:www-data "$FLAG_FILE" "$(dirname "$FLAG_FILE")" 2>/dev/null || true
fi

command -v logger >/dev/null 2>&1 && logger -t photobooth-paper "Rollenwechsel gemeldet ($FLAG_FILE)"
exit 0
