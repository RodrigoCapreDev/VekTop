import { authenticatedRequest as api } from "../useSession"

export function isCatSpecies(species) {
  const value = String(species || "").trim().toLowerCase()
  return value === "gato" || value === "felino"
}

export async function searchPatients(query) {
  const q = String(query || "").trim()
  if (!q) return []
  const rows = await api("patients?limit=20&q=" + encodeURIComponent(q))
  return rows.map(p => ({
    id: p.id,
    title: `${p.name} · ${p.owner.full_name}`,
    detail: [p.species, p.record_number, p.owner.phone].filter(Boolean).join(" · "),
    raw: p,
  }))
}

export async function searchClients(query) {
  const q = String(query || "").trim()
  if (!q) return []
  const rows = await api("clients?limit=20&q=" + encodeURIComponent(q))
  return rows.map(c => ({
    id: c.id,
    title: c.full_name,
    detail: [
      c.phone,
      c.document ? `DNI ${c.document}` : "",
      c.pets_count === 0 ? "Mostrador" : "",
    ].filter(Boolean).join(" · "),
    raw: c,
  }))
}
