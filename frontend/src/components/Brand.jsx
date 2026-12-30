import React from "react"

const assets = {
  horizontal: {
    src: "/brand/logo-horizontal-light.svg",
    width: 742,
    height: 250,
    alt: "Vektop — Gestión Veterinaria",
  },
  vertical: {
    src: "/brand/logo-light.svg",
    width: 490,
    height: 436,
    alt: "Vektop — Gestión Veterinaria",
  },
  mark: {
    src: "/brand/isotipo-light.svg",
    width: 250,
    height: 250,
    alt: "Vektop",
  },
}

export default function BrandLogo({ variant = "horizontal", className = "", alt, lazy = false }) {
  const asset = assets[variant] || assets.horizontal
  return (
    <img
      src={asset.src}
      alt={alt ?? asset.alt}
      width={asset.width}
      height={asset.height}
      decoding="async"
      loading={lazy ? "lazy" : undefined}
      className={`block shrink-0 ${className}`.trim()}
    />
  )
}
