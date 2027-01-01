# DER lógico de VetLine

[Reglas, procesos y pruebas](README.md) · [Modelo DBML completo](vetline.dbml)

Cada bloque representa un módulo. Las entidades externas se repiten para mostrar las dependencias. Cada fila pertenece a una clínica salvo Clinic. Para facilitar la lectura se omiten las líneas de clinic_id y de auditoría automática.

Todas las entidades tienen id UUID como clave primaria, created_at y updated_at con zona horaria. Las dependientes agregan clinic_id obligatorio. En el diccionario, ? indica opcional y ! indica único por clínica. Las flechas indican la entidad referenciada.

## Organización y accesos

```mermaid
erDiagram
  Clinic ||--o{ Branch : agrupa
  Clinic ||--o{ User : registra
  User ||--o| Veterinarian : user_id
  User |o--o{ AuditEvent : actor_id
```

| Entidad y responsabilidad | Atributos específicos |
|---|---|
| **Clinic** · Clínica que contrata VetLine | `name` varchar · `timezone` varchar · `active` boolean |
| **Branch** · Sede física | `name` varchar · `address` varchar · `phone` varchar · `active` boolean |
| **User** · Cuenta de acceso | `full_name` varchar · `email` varchar · `password` varchar · `role` varchar · `active` boolean |
| **Veterinarian** · Perfil profesional del usuario | `user_id!` → User · `license` varchar · `jurisdiction` varchar · `active` boolean |
| **AuditEvent** · Registro de cambios y accesos sensibles | `actor_id?` → User · `action` varchar · `entity` varchar · `entity_id` uuid · `occurred_at` timestamptz · `reason?` text |

## Tutores y pacientes

```mermaid
erDiagram
  Species ||--o{ Breed : species_id
  Owner ||--o{ Pet : owner_id
  Species ||--o{ Pet : species_id
  Breed |o--o{ Pet : breed_id
  Pet ||--o{ Vaccination : pet_id
  Vaccine ||--o{ Vaccination : vaccine_id
  Encounter |o--o{ Vaccination : encounter_id
  User ||--o{ Vaccination : recorded_by
```

| Entidad y responsabilidad | Atributos específicos |
|---|---|
| **Owner** · Tutor y contacto de referencia | `full_name` varchar · `phone` varchar · `email?` varchar · `document?` varchar · `active` boolean |
| **Species** · Especie del paciente | `name` varchar · `active` boolean |
| **Breed** · Raza dentro de una especie | `species_id` → Species · `name` varchar · `active` boolean |
| **Pet** · Ficha permanente del paciente | `record_number` varchar · `owner_id` → Owner · `name` varchar · `sex` varchar · `species_id` → Species · `breed_id?` → Breed · `birth_date?` date · `estimated_birth` boolean · `neutered?` boolean · `active` boolean |
| **Vaccine** · Catálogo de vacunas | `name` varchar · `active` boolean |
| **Vaccination** · Aplicación o antecedente informado | `pet_id` → Pet · `vaccine_id` → Vaccine · `encounter_id?` → Encounter · `administered_on` date · `dose?` varchar · `lot?` varchar · `next_due_on?` date · `source` varchar · `recorded_by` → User |

## Agenda y recursos

```mermaid
erDiagram
  Branch ||--o{ Room : branch_id
  Veterinarian ||--o{ Shift : veterinarian_id
  Room ||--o{ Shift : room_id
  Veterinarian |o--o{ Block : veterinarian_id
  Room |o--o{ Block : room_id
  Pet ||--o{ Appointment : pet_id
  Owner ||--o{ Appointment : owner_id
  Veterinarian ||--o{ Appointment : veterinarian_id
  Room ||--o{ Appointment : room_id
  User ||--o{ Appointment : created_by
  Appointment ||--o{ Reminder : appointment_id
```

| Entidad y responsabilidad | Atributos específicos |
|---|---|
| **Room** · Consultorio o quirófano de una sede | `branch_id` → Branch · `name` varchar · `kind` varchar · `active` boolean |
| **Shift** · Disponibilidad semanal del profesional | `veterinarian_id` → Veterinarian · `room_id` → Room · `weekday` integer · `start_local` time · `end_local` time · `slot_minutes` integer · `valid_from` date · `valid_to?` date |
| **Block** · Ausencia, mantenimiento o receso | `veterinarian_id?` → Veterinarian · `room_id?` → Room · `starts_at` timestamptz · `ends_at` timestamptz · `reason` varchar |
| **Appointment** · Reserva de un paciente y recursos | `pet_id` → Pet · `owner_id` → Owner · `veterinarian_id` → Veterinarian · `room_id` → Room · `starts_at` timestamptz · `ends_at` timestamptz · `status` varchar · `reason?` text · `internal_notes?` text · `created_by` → User |
| **Reminder** · Envío de recordatorio por horario y canal | `appointment_id` → Appointment · `channel` varchar · `scheduled_at` timestamptz · `target_start` timestamptz · `sent_at?` timestamptz · `status` varchar · `attempts` integer · `provider_ref?` varchar |

## Atención e historia clínica

```mermaid
erDiagram
  Appointment |o--o| Encounter : appointment_id
  Pet ||--o{ Encounter : pet_id
  Owner ||--o{ Encounter : owner_id
  Veterinarian ||--o{ Encounter : veterinarian_id
  Room ||--o{ Encounter : room_id
  Encounter ||--o{ ClinicalNote : encounter_id
  Veterinarian ||--o{ ClinicalNote : author_id
```

| Entidad y responsabilidad | Atributos específicos |
|---|---|
| **Encounter** · Consulta o atención quirúrgica efectiva | `appointment_id?!` → Appointment · `pet_id` → Pet · `owner_id` → Owner · `veterinarian_id` → Veterinarian · `room_id` → Room · `opened_at` timestamptz · `closed_at?` timestamptz · `kind` varchar · `status` varchar |
| **ClinicalNote** · Versión de la evolución clínica | `encounter_id` → Encounter · `version` integer · `author_id` → Veterinarian · `weight_kg?` decimal(12,3) · `temperature_c?` decimal(12,3) · `reason` text · `history?` text · `general_exam?` text · `specific_exam?` text · `treatment?` text · `presumptive_diagnosis?` text · `signed_at?` timestamptz · `amendment_reason?` text |

## Quirófano

```mermaid
erDiagram
  Appointment ||--o| Surgery : appointment_id
  SurgeryType ||--o{ Surgery : surgery_type_id
  User |o--o{ Surgery : confirmed_by
  Surgery ||--o{ PreOp : surgery_id
  Veterinarian ||--o{ PreOp : veterinarian_id
  Surgery ||--o{ SurgeryReport : surgery_id
  Encounter ||--o{ SurgeryReport : encounter_id
  Veterinarian ||--o{ SurgeryReport : surgeon_id
```

| Entidad y responsabilidad | Atributos específicos |
|---|---|
| **SurgeryType** · Procedimiento predefinido | `code` varchar · `name` varchar · `active` boolean |
| **Surgery** · Ficha de cirugía programada | `appointment_id!` → Appointment · `surgery_type_id` → SurgeryType · `status` varchar · `instructions?` text · `confirmed_at?` timestamptz · `confirmed_by?` → User |
| **PreOp** · Evaluación prequirúrgica fechada | `surgery_id` → Surgery · `veterinarian_id` → Veterinarian · `evaluated_at` timestamptz · `result` varchar · `findings` text |
| **SurgeryReport** · Parte posoperatorio y sus rectificaciones | `surgery_id` → Surgery · `encounter_id` → Encounter · `version` integer · `surgeon_id` → Veterinarian · `started_at` timestamptz · `ended_at` timestamptz · `outcome` text · `complications?` text · `aftercare?` text · `signed_at` timestamptz · `amendment_reason?` text |

## Catálogo y presupuestos

```mermaid
erDiagram
  Surgery ||--o{ Estimate : surgery_id
  Estimate ||--o{ EstimateLine : estimate_id
  Item ||--o{ EstimateLine : item_id
```

| Entidad y responsabilidad | Atributos específicos |
|---|---|
| **Item** · Servicio, insumo o producto facturable | `code` varchar · `name` varchar · `kind` varchar · `unit` varchar · `current_price` decimal(16,2) · `active` boolean |
| **Estimate** · Versión del presupuesto quirúrgico | `surgery_id` → Surgery · `version` integer · `status` varchar · `currency` varchar · `issued_at?` timestamptz · `valid_until?` date · `accepted_at?` timestamptz · `deposit_required` decimal(16,2) |
| **EstimateLine** · Detalle presupuestado | `estimate_id` → Estimate · `item_id` → Item · `description` varchar · `quantity` decimal(12,3) · `unit_price` decimal(16,2) |

## Comandas y ventas

```mermaid
erDiagram
  Encounter ||--o| ServiceOrder : encounter_id
  User |o--o{ ServiceOrder : closed_by
  ServiceOrder ||--o{ OrderLine : order_id
  Item ||--o{ OrderLine : item_id
  User ||--o{ OrderLine : added_by
  ServiceOrder ||--o{ InternalDocument : order_id
  ServiceOrder ||--o{ SalesInvoice : order_id
  Owner ||--o{ Payment : owner_id
  Estimate |o--o{ Payment : estimate_id
  User ||--o{ Payment : received_by
  Payment ||--o{ Allocation : payment_id
  ServiceOrder ||--o{ Allocation : order_id
  Payment ||--o{ Refund : payment_id
  User ||--o{ Refund : authorized_by
```

| Entidad y responsabilidad | Atributos específicos |
|---|---|
| **ServiceOrder** · Comanda única de una atención | `encounter_id!` → Encounter · `status` varchar · `currency` varchar · `closed_at?` timestamptz · `closed_by?` → User |
| **OrderLine** · Prestación o consumo real | `order_id` → ServiceOrder · `item_id` → Item · `description` varchar · `quantity` decimal(12,3) · `unit_price` decimal(16,2) · `added_by` → User |
| **InternalDocument** · Comprobante interno X de una comanda | `order_id` → ServiceOrder · `series` varchar · `number` varchar · `issued_at` timestamptz · `recipient` varchar · `total` decimal(16,2) · `status` varchar · `void_reason?` text |
| **SalesInvoice** · Registro de factura fiscal emitida externamente | `order_id` → ServiceOrder · `issuer_tax_id` varchar · `kind` varchar · `point_of_sale` varchar · `number` varchar · `issued_on` date · `recipient` varchar · `total` decimal(16,2) · `status` varchar · `external_ref?` varchar |
| **Payment** · Cobro o seña recibida | `owner_id` → Owner · `estimate_id?` → Estimate · `kind` varchar · `paid_at` timestamptz · `method` varchar · `currency` varchar · `amount` decimal(16,2) · `reference?` varchar · `received_by` → User |
| **Allocation** · Aplicación de un pago a una comanda | `payment_id` → Payment · `order_id` → ServiceOrder · `amount` decimal(16,2) · `applied_at` timestamptz · `reversed_at?` timestamptz · `reversal_reason?` text |
| **Refund** · Devolución total o parcial | `payment_id` → Payment · `amount` decimal(16,2) · `refunded_at` timestamptz · `reason` text · `authorized_by` → User |

## Proveedores y compras

```mermaid
erDiagram
  Supplier ||--o{ SupplierInvoice : supplier_id
  Branch ||--o{ SupplierInvoice : branch_id
  User ||--o{ SupplierInvoice : recorded_by
  SupplierInvoice ||--o{ SupplierInvoiceLine : supplier_invoice_id
  Item |o--o{ SupplierInvoiceLine : item_id
```

| Entidad y responsabilidad | Atributos específicos |
|---|---|
| **Supplier** · Proveedor de la clínica | `business_name` varchar · `tax_id` varchar · `phone?` varchar · `email?` varchar · `active` boolean |
| **SupplierInvoice** · Factura recibida del proveedor | `supplier_id` → Supplier · `branch_id` → Branch · `kind` varchar · `point_of_sale` varchar · `number` varchar · `issued_on` date · `due_on?` date · `currency` varchar · `net` decimal(16,2) · `tax` decimal(16,2) · `other` decimal(16,2) · `total` decimal(16,2) · `attachment_key?` varchar · `status` varchar · `recorded_by` → User |
| **SupplierInvoiceLine** · Detalle de compra | `supplier_invoice_id` → SupplierInvoice · `item_id?` → Item · `description` varchar · `quantity` decimal(12,3) · `unit_cost` decimal(16,2) |
