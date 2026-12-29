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
import { initial, localDay } from "./data/mockData"
import "./style.css"

const storageKey = "vektop-demo-" + localDay()
function readItems() {
  return JSON.parse(localStorage.getItem(storageKey)) ?? initial
}

function App() {
  const [items, setItems] = useState(readItems)
  useEffect(() => {
    function sync(event) {
      if (event.key === storageKey) setItems(readItems())
    }
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [])

  function save(item) {
    const next = [...readItems().filter(a => a.id !== item.id), item]
    localStorage.setItem(storageKey, JSON.stringify(next))
    setItems(next)
  }

  return <Routes>
    <Route path="/" element={<LandingPage/>}/>
    <Route path="/login" element={<LoginPage/>}/>
    <Route element={<AppLayout/>}>
      <Route path="/agenda" element={<AgendaPage items={items} save={save}/>}/>
      <Route path="/mis-turnos" element={<AgendaPage items={items} save={save}/>}/>
    </Route>
    <Route path="/confirmar/:token" element={<ConfirmPage items={items} save={save}/>}/>
    <Route path="/tv" element={<TvPage items={items}/>}/>
    <Route path="/c/:slug" element={<ClinicPage/>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes>
}

createRoot(document.getElementById("root")).render(<BrowserRouter><App/></BrowserRouter>)
