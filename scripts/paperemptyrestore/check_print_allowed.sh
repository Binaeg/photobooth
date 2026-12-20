#!/bin/bash
#
# check_print_allowed – Prüfung unmittelbar vor dem Absenden eines Druckjobs.
#
# Wird aufgerufen, wenn ein Gast auf "Drucken" drückt, direkt bevor der Job an
# CUPS geht (in Photobooth: api/print.php, vor dem lp-Aufruf).
#
# Exit-Codes (maschinenlesbar, sprachunabhängig):
#    0  -> drucken: Job ganz normal absenden.
#          (Rolle hat Prints übrig ODER der Stand ist unbekannt)
#   10  -> Rolle leer: Job NICHT absenden. Auf stdout steht genau eine Zeile
#          mit der Meldung für den Gast.
#   Jeder andere Exit-Code (z.B. Skript fehlt, bash fehlt) ist wie 0 zu
#   behandeln: im Zweifel drucken, nie blockieren.
#
# Das Skript gibt nur bei Exit 10 etwas auf stdout aus. Diagnosen gehen nach
# stderr und ins Syslog (journalctl -t photobooth-paper).
#
# Rollenwechsel: CUPS aktualisiert die Marker-Werte nur, während das Backend
# läuft. Nach dem Einlegen einer neuen Rolle steht also weiter "0" drin, bis
# wieder ein Job gedruckt wurde. Damit die Box nicht dauerhaft auf "leer"
# hängen bleibt, setzt paper-roll-changed.sh ein Flag (automatisch per udev,
# sobald der Drucker am USB neu erkannt wird, oder manuell). Ist das Flag
# gesetzt, wird trotz "0" genau EIN Job durchgelassen; dessen Druck frischt den
# Wert in CUPS auf. Das Flag wird dabei verbraucht. Ist die Rolle doch noch
# leer, scheitert dieser eine Job wie bisher (der cups-watchdog räumt auf) und
# der nächste Druckversuch zeigt wieder die Meldung.
#
# Verwendung:
#   check_print_allowed.sh [QUEUE]
#
# Umgebungsvariablen: PRINTER, CUPS_HOST, IPP_TIMEOUT (siehe get_prints_remaining.sh)
#   PAPER_FLAG_FILE   Pfad zum Rollenwechsel-Flag
#                     (Standard: <photobooth>/var/run/paper-roll-changed)

EXIT_PRINT_OK=0
EXIT_PAPER_EMPTY=10

MSG_PAPER_EMPTY="Das Papier ist leer, bitte Rolle wechseln. Die Fotobox kann weiter genutzt werden."

SCRIPT_DIR="$(cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")" && pwd)"
INSTALLFOLDERPATH="$(cd "$SCRIPT_DIR/../.." && pwd)"
FLAG_FILE="${PAPER_FLAG_FILE:-$INSTALLFOLDERPATH/var/run/paper-roll-changed}"

PRINTER="${1:-${PRINTER:-Druckinator3000}}"

log() {
    echo "check_print_allowed: $*" >&2
    command -v logger >/dev/null 2>&1 && logger -t photobooth-paper -- "$*"
    return 0
}

# shellcheck source=get_prints_remaining.sh
if ! source "$SCRIPT_DIR/get_prints_remaining.sh"; then
    log "get_prints_remaining.sh nicht ladbar -> drucken"
    exit "$EXIT_PRINT_OK"
fi

remaining="$(get_prints_remaining "$PRINTER")"

if [[ "$remaining" == "0" ]]; then
    if [[ -e "$FLAG_FILE" ]]; then
        # Neue Rolle gemeldet: einen Job durchlassen, damit CUPS frische Werte bekommt.
        rm -f "$FLAG_FILE" 2>/dev/null || log "Flag $FLAG_FILE nicht löschbar"
        log "Marker meldet 0, aber Rollenwechsel gemeldet -> ein Druck wird durchgelassen"
        exit "$EXIT_PRINT_OK"
    fi
    log "Rolle leer ($PRINTER) -> Druckjob wird nicht abgesendet"
    echo "$MSG_PAPER_EMPTY"
    exit "$EXIT_PAPER_EMPTY"
fi

# Echter Wert > 0: ein evtl. noch liegendes Rollenwechsel-Flag ist überholt.
if [[ "$remaining" != "unknown" && -e "$FLAG_FILE" ]]; then
    rm -f "$FLAG_FILE" 2>/dev/null || true
fi

[[ "$remaining" == "unknown" ]] && log "Medienstand unbekannt ($PRINTER) -> drucken"
exit "$EXIT_PRINT_OK"
