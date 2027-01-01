import React, { useState } from "react"
import { siteLink } from "../domains"
import Navbar from "../components/Navbar"
import Hero from "../components/Hero"
import Features from "../components/Features"
import HowItWorks from "../components/HowItWorks"
import Footer from "../components/Footer"
import DemoDialog from "../components/DemoDialog"


export default function LandingPage() {
  function open(target) {
    if (target === "Iniciar sesión" || target === "Demo") {
      window.location.assign(siteLink("panel", "/login"))
    } else setPage(target)
  }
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
