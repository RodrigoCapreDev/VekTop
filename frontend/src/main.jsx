import React, { useEffect, useState } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom"
import AppLayout from "./components/layout/AppLayout"
import LandingPage from "./pages/LandingPage"
import LoginPage from "./pages/LoginPage"
import AgendaPage from "./pages/AgendaPage"
import ConfirmPage from "./pages/ConfirmPage"
import TvPage from "./pages/TvPage"
import ClinicPage from "./pages/ClinicPage"
import ClinicSettings from "./pages/ClinicSettings"
import ClinicLogin from "./pages/ClinicLogin"
import { initial, localDay, clinic } from "./data/mockData"
import PatientsPage from "./pages/PatientsPage"
import PatientPage from "./pages/PatientPage"
import { patientFixtures, newProfile } from "./data/patients"
import { readProfile, agendaPath } from "./components/DemoProfile"
import ShiftsPage from "./pages/ShiftsPage"
import { ShiftContext } from "./data/ShiftContext"
import { defaultShifts, rooms, shiftKey } from "./data/shifts"
import "./style.css"

const storageKey = "vektop-schedule-v2"
const profileKey = "vektop-profiles-v2"
function readItems() {
  return loadBookings().map(a => ({ ...a, room: a.room ?? rooms[a.vet] }))
}

function loadBookings() {
  const stored = JSON.parse(localStorage.getItem(storageKey))
  if (stored) return stored
  const previous = JSON.parse(localStorage.getItem("vektop-demo-" + localDay())) ?? initial
  const entries = previous.some(a => a.vet === 0 && a.start < "12:00" && a.end > "11:30") ? previous : [...previous, { id: 'milo-demo', pet: 'Milo', species: 'Perro', owner: 'Lucía Fernández', day: localDay(), start: '11:30', end: '12:00', vet: 0, reason: 'Control general y vacunación', status: 'confirmed' }]
  return entries.map(item => ({
    ...item, patientId: patientFixtures.find(p => p.pet === item.pet && p.owner === item.owner)?.id || item.id,
  }))
}

function App() {
  const [practice, setPractice] = useState(() => ({
    ...clinic, phone: "", ...JSON.parse(localStorage.getItem("demoClinic") || "{}"),
  }))

  function savePractice(values) {
    localStorage.setItem("demoClinic", JSON.stringify(values))
    setPractice({ ...practice, ...values })
  }

  const [profile, setProfile] = useState(readProfile)
  function switchProfile(value) {
    sessionStorage.setItem("demoProfile", String(value))
    if (localStorage.getItem("rememberDemo") === "yes") localStorage.setItem("demoProfile", String(value))
    else localStorage.removeItem("demoProfile")
    setProfile(value)
  }
  const home = agendaPath(profile)


  const [schedule, setItems] = useState(readItems)
  const [shifts, setShifts] = useState(() =>
    JSON.parse(localStorage.getItem(shiftKey)) ?? defaultShifts(schedule))

  function saveShifts(rows) {
    // Fijar el día y la sala de las reservas de ejemplo antes de cambiar la plantilla.
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(schedule))
    localStorage.setItem(shiftKey, JSON.stringify(rows))
    setShifts(rows)
  }

  const [patients, setPatients] = useState(() => {
    const data = JSON.parse(localStorage.getItem(profileKey)) ?? patientFixtures
    for (const item of schedule) {
      if (!data.some(p => p.id === item.patientId)) data.push(newProfile(item, data))
    }
    return data
  })
  const items = schedule.map(a => {
    const profile = patients.find(p => p.id === a.patientId)
    return profile ? { ...a, pet: profile.pet, owner: profile.owner, species: profile.species } : a
  })

  function update(profile) {
    const next = patients.some(p => p.id === profile.id)
      ? patients.map(p => p.id === profile.id ? profile : p)
      : [...patients, profile]
    localStorage.setItem(profileKey, JSON.stringify(next))
    setPatients(next)
  }
  useEffect(() => {
    function sync(event) {
      if (event.key === shiftKey && event.newValue) setShifts(JSON.parse(event.newValue))
      if (event.key === profileKey && event.newValue) setPatients(JSON.parse(event.newValue))
      if (event.key === storageKey) setItems(readItems())
    }
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [])

  function save(item) {
    if (!localStorage.getItem(shiftKey)) saveShifts(shifts)
    if (!patients.some(p => p.id === item.patientId)) update(newProfile(item, patients))
    const next = [...readItems().filter(a => a.id !== item.id), item]
    localStorage.setItem(storageKey, JSON.stringify(next))
    setItems(next)
  }

  return <ShiftContext.Provider value={shifts}><Routes>
    <Route path="/" element={<LandingPage/>}/>
    <Route path="/cuenta" element={<ClinicLogin/>}/>
    <Route path="/login" element={<LoginPage profile={profile} switchProfile={switchProfile}/>}/>
    <Route element={<AppLayout clinicName={practice.name} key={profile} profile={profile} switchProfile={switchProfile}/>}>
      <Route path="/configuracion" element={<ClinicSettings clinic={practice} save={savePractice}/>}/>
      <Route path="/horarios" element={profile === -1
        ? <ShiftsPage shifts={shifts} items={items} save={saveShifts}/>
        : <Navigate to={home} replace/>}/>
      <Route path="/pacientes" element={<PatientsPage patients={patients} items={items} update={update}/>}/>
      <Route path="/pacientes/:id" element={<PatientPage patients={patients} items={items} update={update} save={save}/>}/>
      <Route path={home} element={<AgendaPage patients={patients} items={items} save={save}/>}/>
      <Route path={profile === -1 ? "/mis-turnos" : "/agenda"} element={<Navigate to={home} replace/>}/>
    </Route>
    <Route path="/confirmar/:token" element={<ConfirmPage clinic={practice} items={items} save={save}/>}/>
    <Route path="/tv" element={<TvPage clinic={practice} items={items}/>}/>
    <Route path="/c/:slug" element={<ClinicPage clinic={practice}/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes></ShiftContext.Provider>
}

createRoot(document.getElementById("root")).render(<BrowserRouter><App/></BrowserRouter>)
