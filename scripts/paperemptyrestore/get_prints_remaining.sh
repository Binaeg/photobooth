#!/bin/bash
#
# get_prints_remaining – verbleibende Prints laut CUPS-Marker-Attributen.
#
# Liest NUR die von CUPS zwischengespeicherten Marker-Attribute per IPP
# (marker-message / marker-levels). Es wird bewusst NICHT direkt per USB
# abgefragt, damit nichts mit laufenden Druckjobs kollidiert.
#
# Hinweis: CUPS aktualisiert diese Werte nur, während das Backend läuft
# (also nach jedem Druck). Nach einem Rollenwechsel steht deshalb bis zum
# nächsten Druck noch der alte Wert drin (siehe check_print_allowed.sh).
#
# Ausgabe (stdout, genau eine Zeile):
#   <Zahl>    z.B. "108"  -> Exit-Code 0
#   unknown               -> Exit-Code 3  (kein Wert lesbar; ist NICHT 0!)
#
# Verwendung als Skript:
#   get_prints_remaining.sh [QUEUE]          # Standard-Queue: Druckinator3000
# Verwendung als Funktion:
#   source get_prints_remaining.sh; n=$(get_prints_remaining Druckinator3000)
#
# Umgebungsvariablen:
#   PRINTER        Name der CUPS-Queue        (Standard: Druckinator3000)
#   CUPS_HOST      CUPS-Server                (Standard: localhost)
#   IPP_TIMEOUT    max. Sekunden für ipptool  (Standard: 3)
#
# Benötigt: ipptool (Paket "cups-ipp-utils").

GPR_EXIT_KNOWN=0
GPR_EXIT_UNKNOWN=3

get_prints_remaining() {
    local printer="${1:-${PRINTER:-Druckinator3000}}"
    local host="${CUPS_HOST:-localhost}"
    local ipp_timeout="${IPP_TIMEOUT:-3}"
    local attrs message levels remaining

    if ! command -v ipptool >/dev/null 2>&1; then
        echo "unknown"
        return "$GPR_EXIT_UNKNOWN"
    fi

    # Druckerattribute abfragen. Der timeout sorgt dafür, dass ein hängendes
    # CUPS den Druck-Button nie blockiert; dann ist der Wert eben "unknown".
    attrs="$(timeout "$ipp_timeout" ipptool -tv "ipp://${host}/printers/${printer}" \
        get-printer-attributes.test 2>/dev/null)" || true

    # Wert hinter dem Attributnamen holen. Akzeptiert beide Formate:
    #   "marker-message (textWithoutLanguage) = 108 native prints remaining ..."
    #   "marker-message 108 native prints remaining ..."
    message="$(printf '%s\n' "$attrs" \
        | sed -E -n 's/^[[:space:]]*marker-message([[:space:]]*\([^)]*\))?[[:space:]]*=?[[:space:]]*//p' \
        | head -n 1)"
    levels="$(printf '%s\n' "$attrs" \
        | sed -E -n 's/^[[:space:]]*marker-levels([[:space:]]*\([^)]*\))?[[:space:]]*=?[[:space:]]*//p' \
        | head -n 1 | grep -oE -- '-?[0-9]+' | head -n 1)"

    # 1. Bevorzugt: exakte Zahl aus marker-message ("108 native prints remaining").
    remaining="$(printf '%s\n' "$message" \
        | grep -oiE '[0-9]+[[:space:]]+([a-z]+[[:space:]]+)?prints?[[:space:]]+remaining' \
        | grep -oE '^[0-9]+' | head -n 1)"
    if [[ -n "$remaining" ]]; then
        echo "$((10#$remaining))"
        return "$GPR_EXIT_KNOWN"
    fi

    # 2. Ohne Zahl in der Meldung: marker-levels ist ein Prozentwert und lässt
    #    sich nicht in Prints umrechnen. Eindeutig ist nur 0 = leer.
    #    Negative Werte (-1/-2/-3) bedeuten laut IPP "unbekannt".
    if [[ "$levels" == "0" ]]; then
        echo "0"
        return "$GPR_EXIT_KNOWN"
    fi

    # 3. Nichts verwertbar -> unbekannt (ausdrücklich NICHT 0).
    echo "unknown"
    return "$GPR_EXIT_UNKNOWN"
}

# Direkt ausgeführt (nicht per "source" eingebunden) -> Funktion aufrufen.
if [[ "${BASH_SOURCE[0]}" == "$0" ]]; then
    get_prints_remaining "$@"
    exit $?
fi
