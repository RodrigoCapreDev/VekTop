export function pickOpenSession(openSessions, selectedId, preferToday = false) {
  if (selectedId) {
    const pinned = openSessions.find(s => s.id === selectedId)
    if (pinned) return pinned
  }
  if (preferToday) {
    const today = openSessions.find(s => !s.is_previous_day)
    if (today) return today
  }
  return openSessions[0] || null
}

export function externalCloseNotice(previous, current, allSessions, locallyClosedId, kind) {
  if (!previous || previous.id === current?.id) return ""
  if (locallyClosedId === previous.id) return ""
  const closed = allSessions.find(s => s.id === previous.id && s.status === "closed")
  if (!closed) return ""
  if (kind === "periodic") {
    return current
      ? `Se cerró ${previous.name} desde otra sesión. Ahora estás viendo ${current.name}.`
      : `Se cerró ${previous.name} desde otra sesión.`
  }
  return current
    ? `Se cerró ${previous.name} desde otra sesión. Ahora estás operando en ${current.name}.`
    : `Se cerró ${previous.name} desde otra sesión. No hay otra caja diaria abierta.`
}
