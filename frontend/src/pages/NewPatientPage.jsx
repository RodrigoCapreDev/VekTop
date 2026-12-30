import React, { useState } from "react"
import { useSearchParams } from "react-router-dom"
import { PawPrint } from "lucide-react"
import { PetFields } from "../components/PatientForm"
import ClientFields from "../components/ClientFields"
import SearchPicker from "../components/SearchPicker"
import RegistrationPage, { ClientReview, ReviewCard } from "../components/RegistrationPage"

export default function NewPatientPage({ owners, update }) {
  const [params] = useSearchParams()
  const origin = owners.find(o => o.id === params.get("cliente"))
  const [ownerId, setOwnerId] = useState(origin?.id || "")
  const [createClient, setCreateClient] = useState(!owners.length)
  const owner = owners.find(o => o.id === ownerId)
  const steps = [
    {
      label: "Paciente", title: "Datos de la mascota",
      hint: "Ingresá el nombre y la especie. Podés completar los demás datos más adelante.",
      fields: <PetFields/>,
    },
    {
      label: "Cliente", title: "Cliente responsable",
      hint: origin ? "Esta mascota quedará asociada al cliente seleccionado." : "Elegí un cliente existente o registrá uno nuevo.",
      validate: () => !createClient && !owner && "Elegí un cliente o seleccioná Crear cliente.",
      fields: <>
        {!origin && !!owners.length && <div className="flex rounded-xl bg-slate-100 p-1">
          {["Buscar cliente", "Crear cliente"].map((t,i) => <button type="button" key={t}
            aria-pressed={createClient === !!i} onClick={() => { setCreateClient(!!i) }}
            className="flex-1 rounded-lg p-2 font-medium text-slate-600 aria-pressed:bg-white aria-pressed:text-teal-800 aria-pressed:shadow-sm">{t}</button>)}
        </div>}
        {origin ? <p>{origin.full_name} · {origin.phone}</p> : <>
          {!createClient && <SearchPicker label="Cliente" placeholder="Nombre, teléfono o documento" value={ownerId}
            onChange={setOwnerId}
            options={owners.map(o => ({ id: o.id, title: o.full_name, detail: [o.phone,o.document].filter(Boolean).join(" · ") }))}/>}
          <fieldset hidden={!createClient} disabled={!createClient} className="space-y-4"><ClientFields/></fieldset>
        </>}
      </>,
    },
  ]

  return <RegistrationPage title="Nuevo paciente" steps={steps} destination="/pacientes/"
    back={origin ? "/clientes/" + origin.id : "/pacientes"} backLabel={origin?.full_name || "Pacientes"}
    submitLabel="Guardar paciente"
    save={data => update({ ...data, owner: data.full_name, ownerId: createClient ? "" : ownerId })}
    review={(data, edit) => <div className="grid gap-4 lg:grid-cols-2">
      <ReviewCard icon={PawPrint} title="Paciente" edit={() => edit(0)} rows={[
        ["Nombre", data.pet], ["Especie", data.species], ["Raza", data.breed], ["Color", data.color],
        ["Sexo", data.sex], ["Castración", data.neutered],
        ["Nacimiento", data.birth?.split("-").reverse().join("/")],
        ["Peso", data.weight && data.weight + " kg"], ["Alerta", data.alert],
      ]}/>
      <ClientReview client={createClient ? data : owner} edit={() => edit(1)}/>
    </div>}/>
}