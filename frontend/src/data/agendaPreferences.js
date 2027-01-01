const key = id => "vetline.agenda." + id

export function readAgendaPreferences(id) {
  try {
    const preferences = id && JSON.parse(localStorage.getItem(key(id)))
    return { week: preferences?.week === true, list: preferences?.list === true }
  } catch {
    return { week: false, list: false }
  }
}

export function saveAgendaPreferences(id, preferences) {
  if (!id) throw new Error("Falta identificar la cuenta.")
  localStorage.setItem(key(id), JSON.stringify(preferences))
}
