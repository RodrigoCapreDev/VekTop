const hosts = {
  web: "vetline.app",
  panel: "panel.vetline.app",
  admin: "admin.vetline.app",
}

// Local development, Pages previews and the previous deployment stay self-contained.
export function siteFor(hostname) {
  return Object.keys(hosts).find(key => hosts[key] === hostname)
}

export function siteLink(site, path, hostname = window.location.hostname) {
  return siteFor(hostname) ? "https://" + hosts[site] + path : path
}

export function domainRedirect(hostname, { pathname, search, hash }) {
  const site = siteFor(hostname)
  if (!site || pathname === "/") return null
  const route = pathname.toLowerCase().replace(/\/+$/, "")
  const suffix = search + hash
  if (route === "/plataforma" || (site === "admin" && route === "/login")) {
    return siteLink("admin", "/" + suffix, hostname)
  }
  const target = /^\/(c|confirmar)\//.test(route) ? "web" : "panel"
  return target === site ? null : siteLink(target, pathname + suffix, hostname)
}
