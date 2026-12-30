import React from "react"

export default function ClientFields({ client = {}, nameField = "full_name" }) {
  return <div className="grid gap-5 sm:grid-cols-2">
    <label>Nombre y apellido o razón social
      <input className="field" name={nameField} required maxLength={180} pattern=".*\S.*"
        defaultValue={client.full_name} autoComplete="name"/>
    </label>
    <label>DNI / CUIT
      <input className="field" name="document" maxLength={180} defaultValue={client.document} placeholder="Opcional"/>
    </label>
    <label>Teléfono
      <input className="field" name="phone" type="tel" required maxLength={180} pattern=".*[0-9].*"
        defaultValue={client.phone} autoComplete="tel"/>
    </label>
    <label>Correo electrónico
      <input className="field" name="email" type="email" maxLength={254} autoComplete="email"
        defaultValue={client.email} placeholder="Opcional"/>
    </label>
  </div>
}
