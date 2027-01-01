// Prefetch code on navigation intent only. Patient and billing data stay on demand.
export const loadSection = {
  AgendaDirectory: () => import("./pages/AgendaDirectory"),
  ConsultationsDirectory: () => import("./pages/ConsultationsDirectory"),
  BillingDirectory: () => import("./pages/BillingDirectory"),
  PatientDirectory: () => import("./pages/PatientDirectory"),
  ClientDirectory: () => import("./pages/ClientDirectory"),
  SurgeryDirectory: () => import("./pages/SurgeryDirectory"),
  ClinicSettings: () => import("./pages/ClinicSettings"),
  ConsultationPage: () => import("./pages/ConsultationPage"),
  CatalogPage: () => import("./pages/CatalogPage"),
  ScheduleDirectory: () => import("./pages/ScheduleDirectory"),
  TvPage: () => import("./pages/TvPage"),
  ConfirmPage: () => import("./pages/ConfirmPage"),
  ClinicPage: () => import("./pages/ClinicPage"),
  LandingPage: () => import("./pages/LandingPage"),
}

const routes = {
  "/agenda": loadSection.AgendaDirectory,
  "/mis-turnos": loadSection.AgendaDirectory,
  "/consultas": loadSection.ConsultationsDirectory,
  "/caja": loadSection.BillingDirectory,
  "/pacientes": loadSection.PatientDirectory,
  "/clientes": loadSection.ClientDirectory,
  "/quirofano": loadSection.SurgeryDirectory,
  "/configuracion": loadSection.ClinicSettings,
  "/horarios": loadSection.ScheduleDirectory,
  "/catalogo": loadSection.CatalogPage,
}

export function preloadLink(event) {
  const anchor = event.target.closest("a")
  if (!anchor || anchor.origin !== location.origin || navigator.connection?.saveData) return
  const load = routes[anchor.pathname]
  if (typeof load === "function") load().catch(() => {})
}
