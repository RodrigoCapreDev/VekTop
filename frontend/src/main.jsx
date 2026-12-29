import React, { useState } from "react"
import { createRoot } from "react-dom/client"
import Navbar from "./components/Navbar"
import Hero from "./components/Hero"
import Features from "./components/Features"
import HowItWorks from "./components/HowItWorks"
import Footer from "./components/Footer"
import DemoDialog from "./components/DemoDialog"
import "./style.css"

function Landing() {
  const [page, setPage] = useState(null)
  return (
    <>
      <Navbar open={setPage} />
      <main>
        <Hero onDemo={() => setPage("Demo")} />
        <Features />
        <HowItWorks />
      </main>
      <Footer open={setPage} />
      {page && <DemoDialog page={page} open={setPage} close={() => setPage(null)} />}
    </>
  )
}

createRoot(document.getElementById("root")).render(<Landing />)
