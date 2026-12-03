/**
 * Verfolgt eine Zeigerbewegung über das ganze Fenster. `onEnd` läuft beim Loslassen,
 * `onCancel` bei pointercancel. Die zurückgegebene Funktion beendet das Verfolgen, ohne
 * einen der beiden Callbacks aufzurufen.
 *
 * Geteilt zwischen Fehlerbaum- und Zuverlässigkeitsdiagramm-Editor (#61): das Ziehen
 * einer Verbindung soll sich in beiden exakt gleich verhalten, nicht nur ähnlich.
 */
export function track(
  onMove: (event: PointerEvent) => void,
  onEnd: (event: PointerEvent) => void,
  onCancel: () => void,
): () => void {
  function stop() {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', handleUp)
    window.removeEventListener('pointercancel', handleCancel)
  }
  function handleUp(event: PointerEvent) {
    stop()
    onEnd(event)
  }
  function handleCancel() {
    stop()
    onCancel()
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', handleUp)
  window.addEventListener('pointercancel', handleCancel)
  return stop
}
