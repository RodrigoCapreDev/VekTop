import "./migrateStorage"
import React from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
import AppLayout from "./components/layout/AppLayout"
import LandingPage from "./pages/LandingPage"
import LoginPage from "./pages/LoginPage"
import AgendaDirectory from "./pages/AgendaDirectory"
import ConsultationPage from "./pages/ConsultationPage"
import ConsultationsDirectory from "./pages/ConsultationsDirectory"
import ConfirmPage from "./pages/ConfirmPage"
import TvPage from "./pages/TvPage"
import ClinicPage from "./pages/ClinicPage"
import { AccountSettings } from "./components/AccountSettings"
import ClinicSettings from "./pages/ClinicSettings"
import PatientDirectory from "./pages/PatientDirectory"
import ClientDirectory from "./pages/ClientDirectory"
import ScheduleDirectory from "./pages/ScheduleDirectory"
import SurgeryDirectory from "./pages/SurgeryDirectory"
import BillingDirectory from "./pages/BillingDirectory"
import CatalogPage from "./pages/CatalogPage"
import { useSession } from "./useSession"
import { clinic } from "./data/mockData"
import "./style.css"

function App() {
  const { account, loading, login, logout, savePractice, updateProfile } = useSession()
  const practice = account ? { ...clinic, ...account } : clinic
  const mine = account?.role === "veterinarian"
  const home = mine ? "/mis-turnos" : "/turnos"

  if (loading) return <main className="p-8">Verificando sesión…</main>
  return (
    <Routes>
      <Route path="/" element={<LandingPage/>}/>
      <Route path="/login" element={account ? <Navigate to={home} replace/> : <LoginPage login={login}/>}/>
      <Route element={account ? <AppLayout account={account} logout={logout}/> : <Navigate to="/login" replace/>}>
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
        <Route path={home} element={account ? <AgendaDirectory account={account}/> : null}/>
        <Route path="/agenda" element={<Navigate to={home} replace/>}/>
        <Route path={!mine ? "/mis-turnos" : "/turnos"} element={<Navigate to={home} replace/>}/>
      </Route>
      <Route path="/confirmar/:token" element={<ConfirmPage clinic={practice} items={[]} save={() => {}}/>}/>
      <Route path="/tv" element={<TvPage clinic={practice}/>}/>
      <Route path="/c/:slug" element={<ClinicPage clinic={practice}/>}/>
      <Route path="*" element={<Navigate to="/" replace/>}/>
    </Routes>
  )
}

const PlatformPage = React.lazy(() => import("./pages/PlatformPage"))

createRoot(document.getElementById("root")).render(<BrowserRouter>
  <React.Suspense fallback={<main className="m-6 h-48 animate-pulse rounded-xl bg-white"/>}>
    <Routes>
      <Route path="/plataforma" element={<PlatformPage/>}/>
      <Route path="/activar" element={<PlatformPage activate/>}/>
      <Route path="*" element={<App/>}/>
    </Routes>
  </React.Suspense>
</BrowserRouter>)
