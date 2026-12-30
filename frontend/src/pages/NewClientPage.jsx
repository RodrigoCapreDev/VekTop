import React from "react"
import ClientFields from "../components/ClientFields"
import RegistrationPage, { ClientReview } from "../components/RegistrationPage"

export default function NewClientPage({ saveClient }) {
  return <RegistrationPage title="Nuevo cliente" back="/clientes" backLabel="Clientes"
    destination="/clientes/" save={saveClient} submitLabel="Guardar cliente"
    steps={[{
      label: "Cliente", title: "Datos del cliente",
      hint: "Completá el nombre y el teléfono. Podés asociar mascotas después de guardar.",
      fields: <ClientFields/>,
    }]}
    review={(data, edit) => <ClientReview client={data} edit={() => edit(0)}/>}/>
}
