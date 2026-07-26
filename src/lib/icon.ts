/**
 * Projekt-Icons werden clientseitig auf 128 px verkleinert und als PNG
 * normalisiert (ProjectForm). Serverseitig wird nur dieses Format akzeptiert.
 */
const ICON_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/;
/** ~220 KB Binärdaten — für ein 128-px-PNG mehr als großzügig. */
const MAX_ICON_CHARS = 300_000;

/** Liefert eine deutsche Fehlermeldung oder null, wenn das Icon okay ist. */
export function validateIconDataUrl(value: string): string | null {
  if (value.length > MAX_ICON_CHARS) {
    return "Das Icon ist zu groß (max. ~200 KB nach Verkleinerung)";
  }
  if (!ICON_RE.test(value)) {
    return "Ungültiges Icon-Format (erwartet: data:image/png;base64,…)";
  }
  return null;
}
