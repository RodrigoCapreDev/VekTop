import "./migrateStorage"
import React from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom"
import AppLayout from "./components/layout/AppLayout"
import HomePage from "./pages/HomePage"
import LoginPage from "./pages/LoginPage"
import { AccountSettings } from "./components/AccountSettings"
import { useSession } from "./useSession"
import { clinic } from "./data/mockData"
import { domainRedirect, siteFor } from "./domains"
import "./style.css"

import { loadSection } from "./sections"

const AgendaDirectory = React.lazy(loadSection.AgendaDirectory)
const ConsultationsDirectory = React.lazy(loadSection.ConsultationsDirectory)
const BillingDirectory = React.lazy(loadSection.BillingDirectory)
const PatientDirectory = React.lazy(loadSection.PatientDirectory)
const ClientDirectory = React.lazy(loadSection.ClientDirectory)
const SurgeryDirectory = React.lazy(loadSection.SurgeryDirectory)
const ClinicSettings = React.lazy(loadSection.ClinicSettings)
const ConsultationPage = React.lazy(loadSection.ConsultationPage)
const CatalogPage = React.lazy(loadSection.CatalogPage)
const ScheduleDirectory = React.lazy(loadSection.ScheduleDirectory)
const TvPage = React.lazy(loadSection.TvPage)
const ConfirmPage = React.lazy(loadSection.ConfirmPage)
const ClinicPage = React.lazy(loadSection.ClinicPage)
const LandingPage = React.lazy(loadSection.LandingPage)

function App() {
  const { account, loading, login, logout, savePractice, updateProfile } = useSession()
  const practice = account ? { ...clinic, ...account } : clinic
  const mine = account?.role === "veterinarian"
  const home = "/inicio"
  const agenda = mine ? "/mis-turnos" : "/agenda"
  const current = useLocation()
  const from = current.state?.from
  const afterLogin = from?.pathname?.startsWith("/") && !from.pathname.startsWith("//") ? from : home

  if (loading) return <main className="p-8">Verificando sesión…</main>
  return (
    <Routes>
      <Route path="/" element={siteFor(location.hostname) === "panel"
        ? <Navigate to={account ? home : "/login"} replace/> : <LandingPage/>}/>
      <Route path="/login" element={account ? <Navigate to={afterLogin} replace/> : <LoginPage login={login}/>}/>
      <Route element={account ? <AppLayout account={account} logout={logout}/> : <Navigate to="/login" state={{ from: { pathname: current.pathname, search: current.search, hash: current.hash } }} replace/>}>
        <Route path="/inicio" element={<HomePage account={account}/>}/>
        <Route path="/cuenta" element={<AccountSettings account={practice}/>}/>
        <Route path="/configuracion" element={<ClinicSettings clinic={practice} save={savePractice} updateProfile={updateProfile}/>}/>
        <Route path="/horarios" element={!mine
          ? <ScheduleDirectory readOnly={account?.role !== "admin"}/>
          : <Navigate to={home} replace/>}/>
        <Route path="/pacientes/:id?" element={<PatientDirectory account={account}/>}/>
        <Route path="/clientes/:id?" element={<ClientDirectory account={account}/>}/>
        <Route path="/caja" element={!mine
          ? <BillingDirectory account={account}/>
          : <Navigate to={home} replace/>}/>
        <Route path="/facturacion" element={<Navigate to="/caja?vista=caja" replace/>}/>
        <Route path="/catalogo" element={!mine
          ? <CatalogPage account={account}/>
          : <Navigate to={home} replace/>}/>
        <Route path="/quirofano" element={account ? <SurgeryDirectory account={account}/> : null}/>
        <Route path="/consultas/:patientId/:encounterId" element={mine || account?.role === "admin"
          ? <ConsultationPage account={account}/>
          : <Navigate to="/consultas" replace/>}/>
        <Route path="/consultas" element={account ? <ConsultationsDirectory account={account}/> : null}/>
        <Route path={agenda} element={account ? <AgendaDirectory account={account}/> : null}/>
        <Route path="/turnos" element={<Navigate to={{ ...current, pathname: agenda }} replace/>}/>
        <Route path={!mine ? "/mis-turnos" : "/agenda"} element={<Navigate to={{ ...current, pathname: agenda }} replace/>}/>
      </Route>
      <Route path="/confirmar/:token" element={<ConfirmPage clinic={practice} items={[]} save={() => {}}/>}/>
      <Route path="/tv" element={<TvPage clinic={practice}/>}/>
      <Route path="/c/:slug" element={<ClinicPage clinic={practice}/>}/>
      <Route path="*" element={<Navigate to="/" replace/>}/>
    </Routes>
  )
}

const PlatformPage = React.lazy(() => import("./pages/PlatformPage"))

function DomainRoutes() {
  const current = useLocation()
  const site = siteFor(location.hostname)
  const redirect = domainRedirect(location.hostname, current)
  React.useEffect(() => {
    if (redirect) window.location.replace(redirect)
  }, [redirect])

  if (redirect) return null
  if (site === "admin") return <PlatformPage/>
  if (site === "web" && current.pathname === "/") return <LandingPage/>
  return <Routes>
    <Route path="/plataforma" element={<PlatformPage/>}/>
    <Route path="/activar" element={<PlatformPage activate/>}/>
    <Route path="*" element={<App/>}/>
  </Routes>
}

createRoot(document.getElementById("root")).render(<BrowserRouter>
  <React.Suspense fallback={<main className="m-6 h-48 animate-pulse rounded-xl bg-white"/>}>
    <DomainRoutes/>
  </React.Suspense>
</BrowserRouter>)
