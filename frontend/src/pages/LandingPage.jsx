import React, { useState } from "react"
import { useNavigate } from "react-router-dom"
import Navbar from "../components/Navbar"
import Hero from "../components/Hero"
import Features from "../components/Features"
import HowItWorks from "../components/HowItWorks"
import Footer from "../components/Footer"
import DemoDialog from "../components/DemoDialog"


export default function LandingPage() {
  const go = useNavigate()
  const open = target => target === "Iniciar sesión" ? go("/login") : target === "Demo" ? go("/turnos") : setPage(target)
  const [page, setPage] = useState(null)
  return (
    <>
      <Navbar open={open} />
      <main>
        <Hero onDemo={() => open("Demo")} />
        <Features />
        <HowItWorks />
      </main>
      <Footer open={open} />
      {page && <DemoDialog page={page} open={open} close={() => setPage(null)} />}
    </>
  )
}
