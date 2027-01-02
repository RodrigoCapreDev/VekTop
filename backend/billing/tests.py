from datetime import date, datetime, time, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

from rest_framework.test import APITestCase

from accounts.models import AuditEvent, User, Veterinarian
from appointments.models import Appointment, Room
from catalog.models import Estimate, EstimateLine, Item
from clinical.models import Encounter
from clinics.models import Branch, Clinic
from patients.models import Owner, Pet, Species
from surgery.models import Surgery, SurgeryType
from .models import ServiceOrder


class BillingApiTests(APITestCase):
    def test_open_from_cash_and_pool_preserves_count_difference(self):
        self.client.force_authenticate(self.reception)
        root = "/api/cash-sessions/"
        origin = self.client.post(root + "open/", {"opening_amount": "100"}).data["id"]
        body = {"source_session_id": origin, "name": "Norte", "opening_amount": "110"}
        self.assertEqual(self.client.post(root + "open/", body).status_code, 400)
        self.assertEqual(len(self.client.get(root).data), 1)
        body["opening_amount"] = "80"
        opened = self.client.post(root + "open/", body)
        self.assertEqual(opened.status_code, 201, opened.data)
        self.assertEqual(opened.data["expected_cash"], "80.00")
        self.assertEqual(self.client.get(root + origin + "/").data["expected_cash"], "20.00")
        url = root + opened.data["id"] + "/"
        pool = {"change_left": "10", "counted_cash": "78", "reviewed_cash": "80"}
        self.assertEqual(self.client.post(url + "pool/", pool).data["total"], "68.00")
        closed = self.client.post(url + "close/", {"counted_cash": "10", "reviewed_cash": "12"})
        self.assertEqual(closed.data["difference"], "-2.00")

    def test_cash_registers_transfer_and_close(self):
        from uuid import uuid4
        from .models import CashMovement

        self.client.force_authenticate(self.reception)
        root = "/api/cash-sessions/"

        def start(name, amount):
            res = self.client.post(root + "open/", {"name": name, "opening_amount": amount}, format="json")
            self.assertEqual(res.status_code, 201, res.data)
            return res.data["id"]

        a = start("Principal", "100")
        b = start("Mostrador", "50")
        c = start("Tesorería", "0")
        payment = {"owner_id": str(self.owner.id), "amount": "25.30", "method": "Efectivo"}
        self.assertEqual(self.client.post("/api/payments/", payment, format="json").status_code, 400)
        payment["cash_session_id"] = b
        paid = self.client.post("/api/payments/", payment, format="json")
        self.assertEqual(paid.status_code, 201, paid.data)
        self.assertEqual(str(paid.data["cash_session_id"]), b)
        self.assertEqual(self.client.post(root + "open/", {"name": " principal "}).status_code, 400)

        def balances():
            return {r["id"]: r["expected_cash"] for r in self.client.get(root).data}

        self.assertEqual(balances(), {a: "100.00", b: "75.30", c: "0.00"})
        payload = {"transfer_id": str(uuid4()), "destination": c,
                   "sources": [{"session_id": a, "amount": "70"}, {"session_id": b, "amount": "76"}]}

        def send():
            return self.client.post(root + "transfer/", payload, format="json")

        self.assertEqual(send().status_code, 400)
        self.assertFalse(CashMovement.objects.exists())
        payload["sources"][1]["amount"] = "50.30"
        self.assertEqual(send().status_code, 201)
        self.assertEqual(send().status_code, 400)
        self.assertEqual(CashMovement.objects.count(), 4)
        self.assertEqual(balances(), {a: "30.00", b: "25.00", c: "120.30"})
        close = {"counted_cash": "119.00", "reviewed_cash": "0"}
        self.assertEqual(self.client.post(root + c + "/close/", close).status_code, 400)
        close["reviewed_cash"] = "120.30"
        closed = self.client.post(root + c + "/close/", close)
        self.assertEqual(closed.data["difference"], "-1.30")
        payload.update(transfer_id=str(uuid4()), sources=[{"session_id": a, "amount": "1"}])
        self.assertEqual(send().status_code, 400)
        payload["destination"] = b
        self.assertEqual(send().status_code, 201)
        self.assertEqual(balances(), {a: "29.00", b: "26.00", c: "120.30"})
        url = root + a + "/pool/"
        pool = {"change_left": "9.25", "reviewed_cash": "29"}
        self.assertEqual(self.client.post(url, {**pool, "change_left": "30"}).status_code, 400)
        self.assertEqual(self.client.post(url, {**pool, "reason": " "}).status_code, 400)
        pool["reason"] = "Depósito bancario"
        self.assertEqual(self.client.post(url, pool).data["total"], "19.75")
        self.assertIn(pool["reason"], CashMovement.objects.get(change_left="9.25").description)
        self.assertEqual(self.client.post(url, pool).status_code, 400)
        self.assertEqual(balances(), {a: "9.25", b: "26.00", c: "120.30"})
        self.assertEqual(self.client.post(root + a + "/close/", {"counted_cash": "9.25"}).data["difference"], "0.00")
        self.assertEqual(self.client.post(url, pool).status_code, 400)
        self.client.force_authenticate(self.vet_user)
        self.assertEqual(send().status_code, 403)

    def setUp(self):
        self.clinic = Clinic.objects.create(name="VetLine Central")
        self.branch = Branch.objects.create(clinic=self.clinic, name="Sede Norte")
        self.admin = User.objects.create_user(
            "admin@vetline.test", clinic=self.clinic, role="admin", full_name="Admin"
        )
        self.reception = User.objects.create_user(
            "recep@vetline.test", clinic=self.clinic, role="receptionist", full_name="Recepción"
        )
        self.vet_user = User.objects.create_user(
            "vet@vetline.test", clinic=self.clinic, role="veterinarian", full_name="Dra. Ruiz"
        )
        self.vet = Veterinarian.objects.create(
            clinic=self.clinic, user=self.vet_user, license="MN-101", specialty="Cirugía"
        )
        self.room = Room.objects.create(
            clinic=self.clinic, branch=self.branch, name="Quirófano 1", kind="surgery"
        )
        self.species = Species.objects.create(clinic=self.clinic, name="Perro")
        self.owner = Owner.objects.create(
            clinic=self.clinic, full_name="Lucía Fernández", phone="1155501084", document="34122901"
        )
        self.counter_client = Owner.objects.create(
            clinic=self.clinic, full_name="Roberto Paz", phone="1155501091", document="28450112"
        )
        self.pet = Pet.objects.create(
            clinic=self.clinic,
            record_number="HC-1",
            owner=self.owner,
            name="Milo",
            species=self.species,
        )
        self.item_surg = Item.objects.create(
            clinic=self.clinic,
            code="QX-TEJ",
            name="Cirugía tejidos blandos",
            kind="service",
            unit="procedimiento",
            current_price=Decimal("100000.00"),
        )
        self.item_ins = Item.objects.create(
            clinic=self.clinic,
            code="INS-ANEST",
            name="Insumos anestesia",
            kind="supply",
            unit="kit",
            current_price=Decimal("25000.00"),
        )
        self.item_med = Item.objects.create(
            clinic=self.clinic,
            code="MED-PIP",
            name="Pipeta antiparasitaria",
            kind="product",
            unit="unidad",
            current_price=Decimal("18500.00"),
        )

    def test_open_order_from_patient_card(self):
        self.client.force_authenticate(self.reception)
        body = {
            "owner_id": str(self.counter_client.pk), "pet_id": str(self.pet.pk),
            "lines": [{"item_id": str(self.item_med.pk), "quantity": "1"}],
        }
        self.assertEqual(self.client.post("/api/orders/", body, format="json").status_code, 400)
        body["owner_id"] = str(self.owner.pk)
        result = self.client.post("/api/orders/", body, format="json")
        self.assertEqual(result.status_code, 201, result.data)
        self.assertEqual(result.data["status"], "open")
        self.assertEqual(result.data["pet_id"], str(self.pet.pk))
        self.assertEqual(result.data["pet_name"], self.pet.name)
        self.pet.active = False
        self.pet.save()
        self.assertEqual(self.client.post("/api/orders/", body, format="json").status_code, 400)

    def test_counter_sale_for_zero_pet_client_documents_and_a09_price_snapshot(self):
        self.client.force_authenticate(self.reception)
        res = self.client.post(
            "/api/orders/",
            {
                "owner_id": str(self.counter_client.id),
                "lines": [{"item_id": str(self.item_med.id), "quantity": "2"}],
                "close": True,
                "payment": {"method": "Efectivo", "reference": "CAJA-01"},
                "issue_internal_document": True,
            },
            format="json",
        )
        self.assertEqual(res.status_code, 201, res.data)
        order_id = res.data["id"]
        self.assertEqual(res.data["kind"], "counter")
        self.assertEqual(res.data["total"], "37000.00")
        self.assertEqual(res.data["balance"], "0.00")
        self.assertEqual(res.data["payment_status"], "paid")
        self.assertEqual(res.data["active_internal_document"]["series"], "X-0001")
        self.assertEqual(res.data["active_internal_document"]["number"], "00000001")

        # Register external fiscal invoice
        inv = self.client.post(
            f"/api/orders/{order_id}/sales-invoice/",
            {
                "issuer_tax_id": "30-71122334-9",
                "kind": "FC-B",
                "point_of_sale": "0001",
                "number": "00000123",
            },
            format="json",
        )
        self.assertEqual(inv.status_code, 201, inv.data)
        self.assertEqual(inv.data["active_sales_invoice"]["total"], "37000.00")

        # A09: Changing catalog price after close preserves historical order & document totals.
        self.client.force_authenticate(self.admin)
        upd = self.client.patch(
            f"/api/items/{self.item_med.id}/",
            {"current_price": "24000.00"},
            format="json",
        )
        self.assertEqual(upd.status_code, 200, upd.data)
        reloaded = self.client.get(f"/api/orders/{order_id}/").data
        self.assertEqual(reloaded["total"], "37000.00")
        self.assertEqual(reloaded["lines"][0]["unit_price"], "18500.00")
        self.assertEqual(reloaded["active_internal_document"]["total"], "37000.00")

    def test_cash_revision_changes_only_for_this_clinic(self):
        from django.utils import timezone

        url = "/api/cash-sessions/registers/?revision=1"
        self.client.force_authenticate(self.vet_user)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.reception)
        first_res = self.client.get(url)
        self.assertEqual(first_res["Cache-Control"], "private, no-store")
        first = first_res.json()
        self.assertIn("versions", first)
        ServiceOrder.objects.create(clinic=Clinic.objects.create(name="Otra"), status="open", currency="ARS")
        self.assertEqual(self.client.get(url).json(), first)

        opened = self.client.post("/api/cash-sessions/open/", {"opening_amount": "50"})
        self.assertEqual(opened.status_code, 201)
        second = self.client.get(url).json()
        self.assertNotEqual(second, first)
        self.assertEqual(self.client.get(url).json(), second)

        # Adding and deleting an order line both change the revision (even when count returns to 0).
        order = self.client.post(
            "/api/orders/",
            {"owner_id": str(self.counter_client.id), "lines": [{"item_id": str(self.item_med.id), "quantity": "1"}]},
            format="json",
        )
        self.assertEqual(order.status_code, 201, order.data)
        third = self.client.get(url).json()
        self.assertNotEqual(third, second)
        line_id = order.data["lines"][0]["id"]
        deleted = self.client.delete(f"/api/orders/{order.data['id']}/lines/{line_id}/")
        self.assertEqual(deleted.status_code, 200, deleted.data)
        fourth = self.client.get(url).json()
        self.assertNotEqual(fourth, third)

        # Closing an encounter updates its badge ("En consultorio" -> "Lista para cobrar") in Caja.
        enc = Encounter.objects.create(
            clinic=self.clinic, owner=self.owner, pet=self.pet, veterinarian=self.vet,
            room=self.room, opened_at=timezone.now(), kind="consultation", status="open",
        )
        fifth = self.client.get(url).json()
        self.assertNotEqual(fifth, fourth)
        enc.status = "closed"
        enc.closed_at = timezone.now()
        enc.save(update_fields=["status", "closed_at", "updated_at"])
        sixth = self.client.get(url).json()
        self.assertNotEqual(sixth, fifth)

        self.client.post("/api/cash-sessions/" + opened.data["id"] + "/close/", {"counted_cash": "50"})
        self.assertNotEqual(self.client.get(url).json(), sixth)

    def test_home_by_role(self):
        from django.utils import timezone

        start = timezone.localtime(timezone=ZoneInfo(self.clinic.timezone)).replace(
            hour=11, minute=0, second=0, microsecond=0
        )
        Appointment.objects.create(
            clinic=self.clinic, room=self.room, veterinarian=self.vet, pet=self.pet,
            owner=self.owner, created_by=self.reception, starts_at=start,
            ends_at=start + timedelta(minutes=30), status="confirmed",
        )
        self.client.force_authenticate(self.reception)
        self.client.post("/api/payments/", {"owner_id": str(self.owner.pk), "amount": "15.25",
                                            "method": "Efectivo"}, format="json")
        home = self.client.get("/api/home/").data
        self.assertEqual(home["surgery_count"], 1)
        self.assertIn("orders", home)
        self.assertNotIn("net", home)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.get("/api/home/").data["net"], "15.25")
        self.client.force_authenticate(self.vet_user)
        home = self.client.get("/api/home/").data
        self.assertEqual(home["surgeries"][0]["patient"], "Milo")
        self.assertFalse({"registers", "orders", "net", "sales"} & home.keys())
        other = User.objects.create_user("second@vetline.test", clinic=self.clinic,
                                         role="veterinarian", full_name="Otro")
        Veterinarian.objects.create(clinic=self.clinic, user=other, license="MN-202")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get("/api/home/").data["appointments"], 0)

    def test_surgery_deposit_allocation_a08_refund_and_a12_no_overallocation(self):
        tz = ZoneInfo(self.clinic.timezone)
        start = datetime.combine(date.today() + timedelta(days=1), time(9, 0), tzinfo=tz)
        appt = Appointment.objects.create(
            clinic=self.clinic,
            pet=self.pet,
            owner=self.owner,
            veterinarian=self.vet,
            room=self.room,
            starts_at=start,
            ends_at=start + timedelta(hours=1),
            status="confirmed",
            reason="Cirugía",
            created_by=self.reception,
        )
        stype = SurgeryType.objects.create(clinic=self.clinic, code="TEJ", name="Tejidos blandos")
        surgery = Surgery.objects.create(
            clinic=self.clinic, appointment=appt, surgery_type=stype, status="in_progress"
        )
        estimate = Estimate.objects.create(
            clinic=self.clinic,
            surgery=surgery,
            version=1,
            status="accepted",
            currency="ARS",
            deposit_required=Decimal("30000.00"),
        )
        EstimateLine.objects.create(
            clinic=self.clinic,
            estimate=estimate,
            item=self.item_surg,
            description="Cirugía",
            quantity=Decimal("1"),
            unit_price=Decimal("100000.00"),
        )
        EstimateLine.objects.create(
            clinic=self.clinic,
            estimate=estimate,
            item=self.item_ins,
            description="Insumos base",
            quantity=Decimal("1"),
            unit_price=Decimal("20000.00"),
        )

        # Register $30.000 surgical deposit through surgery API
        self.client.force_authenticate(self.reception)
        dep_res = self.client.post(
            f"/api/surgeries/{surgery.id}/deposits/",
            {"amount": "30000.00", "method": "Transferencia", "reference": "DEP-1"},
            format="json",
        )
        self.assertEqual(dep_res.status_code, 201, dep_res.data)
        deposit_id = dep_res.data["id"]

        # Create encounter & order for that surgery
        enc = Encounter.objects.create(
            clinic=self.clinic,
            appointment=appt,
            pet=self.pet,
            owner=self.owner,
            veterinarian=self.vet,
            room=self.room,
            opened_at=start,
            kind="surgery",
            status="open",
        )
        order = ServiceOrder.objects.create(
            clinic=self.clinic, encounter=enc, owner=self.owner, status="open", currency="ARS"
        )

        # Vet adds real consumables totaling $125.000 (diff +$5.000 vs $120.000 estimate)
        self.client.force_authenticate(self.vet_user)
        self.assertEqual(
            self.client.post(
                f"/api/orders/{order.id}/lines/",
                {"item_id": str(self.item_surg.id), "quantity": "1"},
                format="json",
            ).status_code,
            201,
        )
        self.assertEqual(
            self.client.post(
                f"/api/orders/{order.id}/lines/",
                {"item_id": str(self.item_ins.id), "quantity": "1"},
                format="json",
            ).status_code,
            201,
        )
        # Vet cannot close order
        self.assertEqual(
            self.client.post(f"/api/orders/{order.id}/close/", {}, format="json").status_code,
            403,
        )

        # Reception checks estimate_diff (+5000.00), closes order, applies $30.000 deposit
        self.client.force_authenticate(self.reception)
        fetched = self.client.get(f"/api/orders/{order.id}/").data
        self.assertEqual(fetched["total"], "125000.00")
        self.assertEqual(fetched["accepted_estimate_total"], "120000.00")
        self.assertEqual(fetched["estimate_diff"], "5000.00")
        self.assertEqual(len(fetched["available_deposits"]), 1)

        self.assertEqual(
            self.client.post(f"/api/orders/{order.id}/close/", {}, format="json").status_code, 200
        )

        # A12: Cannot apply more than the deposit received ($30.000)
        over = self.client.post(
            f"/api/payments/{deposit_id}/allocate/",
            {"order_id": str(order.id), "amount": "35000.00"},
            format="json",
        )
        self.assertEqual(over.status_code, 400)

        # Apply exact $30.000 deposit -> $95.000 remaining
        applied = self.client.post(
            f"/api/payments/{deposit_id}/allocate/",
            {"order_id": str(order.id)},
            format="json",
        )
        self.assertEqual(applied.status_code, 201, applied.data)
        self.assertEqual(applied.data["available_amount"], "0.00")
        alloc_id = applied.data["allocations"][0]["id"]

        # Second allocation attempt on same deposit fails (A12)
        second_alloc = self.client.post(
            f"/api/payments/{deposit_id}/allocate/",
            {"order_id": str(order.id), "amount": "1.00"},
            format="json",
        )
        self.assertEqual(second_alloc.status_code, 400)

        mid_order = self.client.get(f"/api/orders/{order.id}/").data
        self.assertEqual(mid_order["balance"], "95000.00")
        self.assertEqual(mid_order["payment_status"], "partial")

        # Pay remaining $95.000 directly linked to order -> balance 0 / paid
        pay_rest = self.client.post(
            "/api/payments/",
            {
                "owner_id": str(self.owner.id),
                "amount": "95000.00",
                "method": "Débito",
                "order_id": str(order.id),
            },
            format="json",
        )
        self.assertEqual(pay_rest.status_code, 201, pay_rest.data)
        paid_order = self.client.get(f"/api/orders/{order.id}/").data
        self.assertEqual(paid_order["balance"], "0.00")
        self.assertEqual(paid_order["payment_status"], "paid")

        # A08: Cannot refund while allocated; reverse allocation then full refund succeeds once.
        self.client.force_authenticate(self.admin)
        self.assertEqual(
            self.client.post(
                f"/api/payments/{deposit_id}/refund/",
                {"amount": "30000.00", "reason": "Devolución"},
                format="json",
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                f"/api/payments/{deposit_id}/allocations/{alloc_id}/reverse/",
                {"reason": "Ajuste de caja"},
                format="json",
            ).status_code,
            200,
        )
        refund1 = self.client.post(
            f"/api/payments/{deposit_id}/refund/",
            {"amount": "30000.00", "reason": "Cancelación acordada"},
            format="json",
        )
        self.assertEqual(refund1.status_code, 201, refund1.data)
        self.assertEqual(refund1.data["available_amount"], "0.00")

        # Second refund fails (A08)
        refund2 = self.client.post(
            f"/api/payments/{deposit_id}/refund/",
            {"amount": "1.00", "reason": "Duplicado"},
            format="json",
        )
        self.assertEqual(refund2.status_code, 400)

    def test_zero_close_requires_reason_and_isolation(self):
        order = ServiceOrder.objects.create(
            clinic=self.clinic, owner=self.owner, encounter=None, status="open", currency="ARS"
        )
        self.client.force_authenticate(self.reception)
        self.assertEqual(
            self.client.post(f"/api/orders/{order.id}/close/", {}, format="json").status_code, 400
        )
        ok = self.client.post(
            f"/api/orders/{order.id}/close/",
            {"reason": "Control postoperatorio sin cargo"},
            format="json",
        )
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(ok.data["payment_status"], "no_charge")
        self.assertTrue(
            AuditEvent.objects.filter(
                clinic=self.clinic,
                action="billing.order.close",
                entity_id=order.pk,
                reason="Control postoperatorio sin cargo",
            ).exists()
        )

        # Tenant isolation
        other_clinic = Clinic.objects.create(name="Otra Clínica")
        other_admin = User.objects.create_user(
            "other@vetline.test", clinic=other_clinic, role="admin", full_name="Other"
        )
        self.client.force_authenticate(other_admin)
        self.assertEqual(self.client.get("/api/orders/").data, [])
        self.assertEqual(self.client.get(f"/api/orders/{order.id}/").status_code, 404)

    def test_daily_cash_session_open_movements_arqueo_and_close(self):
        # Vet cannot operate daily cash register
        self.client.force_authenticate(self.vet_user)
        self.assertEqual(self.client.get("/api/cash-sessions/").status_code, 403)

        # Reception opens today's register with $10.000 initial cash
        self.client.force_authenticate(self.reception)
        opened = self.client.post(
            "/api/cash-sessions/open/",
            {"opening_amount": "10000.00", "opening_notes": "Fondo mañana"},
            format="json",
        )
        self.assertEqual(opened.status_code, 201, opened.data)
        session_id = opened.data["id"]
        self.assertEqual(opened.data["status"], "open")

        # Second open session blocked while first is open
        self.assertEqual(
            self.client.post("/api/cash-sessions/open/", {"opening_amount": "0"}, format="json").status_code,
            400,
        )

        # Collect $18.500 cash + $25.000 transfer + manual cash out $3.500
        self.assertEqual(
            self.client.post(
                "/api/payments/",
                {"owner_id": str(self.counter_client.id), "amount": "18500.00", "method": "Efectivo"},
                format="json",
            ).status_code,
            201,
        )
        self.assertEqual(
            self.client.post(
                "/api/payments/",
                {"owner_id": str(self.owner.id), "amount": "25000.00", "method": "Transferencia"},
                format="json",
            ).status_code,
            201,
        )
        mov = self.client.post(
            f"/api/cash-sessions/{session_id}/movements/",
            {"kind": "out", "amount": "3500.00", "description": "Compra insumos limpieza"},
            format="json",
        )
        self.assertEqual(mov.status_code, 201, mov.data)
        # Expected cash = 10000 + 18500 - 3500 = 25000; expected non-cash = 25000; total = 50000
        self.assertEqual(mov.data["expected_cash"], "25000.00")
        self.assertEqual(mov.data["expected_non_cash"], "25000.00")
        self.assertEqual(mov.data["expected_total"], "50000.00")

        # Close with $24.500 counted -> difference = -500.00 (faltante)
        closed = self.client.post(
            f"/api/cash-sessions/{session_id}/close/",
            {"counted_cash": "24500.00", "closing_notes": "Faltante $500 por cambio"},
            format="json",
        )
        self.assertEqual(closed.status_code, 200, closed.data)
        self.assertEqual(closed.data["status"], "closed")
        self.assertEqual(closed.data["difference"], "-500.00")
        self.assertEqual(len(closed.data["summary"]["by_method"]), 2)

        # Cannot add movement or close again once closed
        self.assertEqual(
            self.client.post(
                f"/api/cash-sessions/{session_id}/movements/",
                {"kind": "in", "amount": "100.00", "description": "Tarde"},
                format="json",
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.post(
                f"/api/cash-sessions/{session_id}/close/",
                {"counted_cash": "24500.00"},
                format="json",
            ).status_code,
            400,
        )

        # Can open a new session after closing previous one
        reopened = self.client.post(
            "/api/cash-sessions/open/", {"opening_amount": "5000.00"}, format="json"
        )
        self.assertEqual(reopened.status_code, 201, reopened.data)
        self.assertFalse(reopened.data["is_previous_day"])

        # Simulate a stale open session from yesterday: must be closed before opening today or adding movements
        stale_id = reopened.data["id"]
        from .models import CashSession

        CashSession.objects.filter(pk=stale_id).update(business_date=date.today() - timedelta(days=1))
        cur = self.client.get("/api/cash-sessions/current/").data["session"]
        self.assertTrue(cur["is_previous_day"])
        self.assertEqual(
            self.client.post(
                f"/api/cash-sessions/{stale_id}/movements/",
                {"kind": "out", "amount": "100.00", "description": "Gasto"},
                format="json",
            ).status_code,
            400,
        )

    def test_discount_by_item_kind_and_multi_payment_checkout(self):
        disc_prod10 = Item.objects.create(
            clinic=self.clinic,
            code="DESC-PROD10",
            name="10% OFF en Productos",
            kind="discount",
            unit="descuento",
            current_price=Decimal("0.00"),
            discount_percent=Decimal("10.00"),
            applies_to_kind="product",
        )
        disc_fixed = Item.objects.create(
            clinic=self.clinic,
            code="DESC-FIJO",
            name="Bonificación fija",
            kind="discount",
            unit="descuento",
            current_price=Decimal("5000.00"),
        )
        self.client.force_authenticate(self.reception)

        # Open cash session to verify multi-payment breakdown by method
        opened = self.client.post(
            "/api/cash-sessions/open/", {"opening_amount": "10000.00"}, format="json"
        )
        self.assertEqual(opened.status_code, 201, opened.data)

        # Create open order with 1 service ($100.000) and 2 products ($18.500 * 2 = $37.000)
        order = ServiceOrder.objects.create(
            clinic=self.clinic, owner=self.owner, encounter=None, status="open", currency="ARS"
        )
        self.assertEqual(
            self.client.post(
                f"/api/orders/{order.id}/lines/",
                {"item_id": str(self.item_surg.id), "quantity": "1"},
                format="json",
            ).status_code,
            201,
        )
        # Applying product-only discount before any products exist fails cleanly
        no_prod = self.client.post(
            f"/api/orders/{order.id}/lines/",
            {"item_id": str(disc_prod10.id), "quantity": "1"},
            format="json",
        )
        self.assertEqual(no_prod.status_code, 400)

        # Add 2 products ($37.000) -> subtotal $137.000
        self.assertEqual(
            self.client.post(
                f"/api/orders/{order.id}/lines/",
                {"item_id": str(self.item_med.id), "quantity": "2"},
                format="json",
            ).status_code,
            201,
        )
        # Apply 10% OFF en Productos -> auto calculates -$3.700 (only on products, not service!)
        disc_res = self.client.post(
            f"/api/orders/{order.id}/lines/",
            {"item_id": str(disc_prod10.id), "quantity": "1"},
            format="json",
        )
        self.assertEqual(disc_res.status_code, 201, disc_res.data)
        self.assertEqual(disc_res.data["subtotal_before_discounts"], "137000.00")
        self.assertEqual(disc_res.data["discount_total"], "3700.00")
        self.assertEqual(disc_res.data["total"], "133300.00")
        self.assertTrue(
            any(line["is_discount"] and line["subtotal"] == "-3700.00" for line in disc_res.data["lines"])
        )

        # Over-discounting beyond order total is rejected
        too_big = self.client.post(
            f"/api/orders/{order.id}/lines/",
            {"item_id": str(disc_fixed.id), "quantity": "1", "unit_price": "200000.00"},
            format="json",
        )
        self.assertEqual(too_big.status_code, 400)

        # Reject multi-payment checkout that exceeds balance
        overpay = self.client.post(
            f"/api/orders/{order.id}/checkout/",
            {
                "close": True,
                "payments": [
                    {"method": "Efectivo", "amount": "100000.00"},
                    {"method": "Transferencia", "amount": "50000.00"},
                ],
            },
            format="json",
        )
        self.assertEqual(overpay.status_code, 400)

        # Atomic checkout: close + 2 payment methods ($50.000 Efectivo + $83.300 Transferencia) + Comprobante X
        checked = self.client.post(
            f"/api/orders/{order.id}/checkout/",
            {
                "close": True,
                "payments": [
                    {"method": "Efectivo", "amount": "50000.00", "reference": "CAJA-1"},
                    {"method": "Transferencia", "amount": "83300.00", "reference": "TRF-2"},
                ],
                "issue_internal_document": True,
            },
            format="json",
        )
        self.assertEqual(checked.status_code, 200, checked.data)
        self.assertEqual(checked.data["status"], "closed")
        self.assertEqual(checked.data["balance"], "0.00")
        self.assertEqual(checked.data["payment_status"], "paid")
        self.assertEqual(len(checked.data["allocations"]), 2)
        self.assertEqual(checked.data["active_internal_document"]["total"], "133300.00")

        # Verify daily cash session reflects both methods separately
        cur = self.client.get("/api/cash-sessions/current/").data["session"]
        self.assertEqual(cur["expected_cash"], "60000.00")  # 10k opening + 50k cash
        self.assertEqual(cur["expected_non_cash"], "83300.00")  # 83.3k transfer

        # Counter sale in one request with discount + 2 payment methods
        counter = self.client.post(
            "/api/orders/",
            {
                "owner_id": str(self.counter_client.id),
                "lines": [
                    {"item_id": str(self.item_med.id), "quantity": "2"},  # 37.000
                    {"item_id": str(disc_prod10.id), "quantity": "1"},   # -3.700
                ],
                "close": True,
                "payments": [
                    {"method": "Efectivo", "amount": "13300.00"},
                    {"method": "Débito", "amount": "20000.00", "reference": "POS-77"},
                ],
                "issue_internal_document": True,
            },
            format="json",
        )
        self.assertEqual(counter.status_code, 201, counter.data)
        self.assertEqual(counter.data["total"], "33300.00")
        self.assertEqual(counter.data["discount_total"], "3700.00")
        self.assertEqual(counter.data["balance"], "0.00")
        self.assertEqual(len(counter.data["allocations"]), 2)

    def test_anonymous_counter_sale_and_payment_consumidor_final(self):
        self.client.force_authenticate(self.reception)

        # Quick counter sale without registering any client (Consumidor final)
        anon_sale = self.client.post(
            "/api/orders/",
            {
                "lines": [{"item_id": str(self.item_med.id), "quantity": "1"}],
                "close": True,
                "payments": [
                    {"method": "Efectivo", "amount": "10000.00"},
                    {"method": "Transferencia", "amount": "8500.00"},
                ],
                "issue_internal_document": True,
            },
            format="json",
        )
        self.assertEqual(anon_sale.status_code, 201, anon_sale.data)
        self.assertIsNone(anon_sale.data["owner_id"])
        self.assertEqual(anon_sale.data["owner_name"], "Consumidor final")
        self.assertEqual(anon_sale.data["balance"], "0.00")
        self.assertEqual(anon_sale.data["active_internal_document"]["recipient"], "Consumidor final")

        # Open anonymous counter order paid later with anonymous payment
        open_anon = self.client.post(
            "/api/orders/",
            {"lines": [{"item_id": str(self.item_med.id), "quantity": "1"}], "close": False},
            format="json",
        )
        self.assertEqual(open_anon.status_code, 201, open_anon.data)
        anon_order_id = open_anon.data["id"]

        # Registered client payment cannot allocate to anonymous order
        mismatch = self.client.post(
            "/api/payments/",
            {
                "owner_id": str(self.owner.id),
                "amount": "18500.00",
                "method": "Efectivo",
                "order_id": anon_order_id,
            },
            format="json",
        )
        self.assertEqual(mismatch.status_code, 400)

        # Anonymous payment allocates cleanly to anonymous order
        anon_pay = self.client.post(
            "/api/payments/",
            {
                "amount": "18500.00",
                "method": "Efectivo",
                "order_id": anon_order_id,
            },
            format="json",
        )
        self.assertEqual(anon_pay.status_code, 201, anon_pay.data)
        self.assertIsNone(anon_pay.data["owner_id"])
        self.assertEqual(anon_pay.data["owner_name"], "Consumidor final")
        refreshed = self.client.get(f"/api/orders/{anon_order_id}/").data
        self.assertEqual(refreshed["balance"], "0.00")

    def test_cash_registers_catalog_and_daily_sessions(self):
        # Vet cannot manage or list registers
        self.client.force_authenticate(self.vet_user)
        self.assertEqual(self.client.get("/api/cash-sessions/registers/").status_code, 403)

        # Reception creates two permanent registers
        self.client.force_authenticate(self.reception)
        r1 = self.client.post("/api/cash-sessions/registers/", {"name": "  Recepción  "}, format="json")
        self.assertEqual(r1.status_code, 200, r1.data)
        self.assertEqual(len(r1.data), 1)
        self.assertEqual(r1.data[0]["name"], "Recepción")
        rec_id = r1.data[0]["id"]

        # Duplicate name (case-insensitive) and blank name rejected
        self.assertEqual(
            self.client.post("/api/cash-sessions/registers/", {"name": "recepción"}, format="json").status_code,
            400,
        )
        self.assertEqual(
            self.client.post("/api/cash-sessions/registers/", {"name": "   "}, format="json").status_code,
            400,
        )

        r2 = self.client.post("/api/cash-sessions/registers/", {"name": "Mostrador"}, format="json")
        self.assertEqual(r2.status_code, 200, r2.data)
        mostrador_id = next(row["id"] for row in r2.data if row["name"] == "Mostrador")

        # Open daily session on Recepción by register_id
        s1 = self.client.post(
            "/api/cash-sessions/open/",
            {"register_id": rec_id, "opening_amount": "12000.00"},
            format="json",
        )
        self.assertEqual(s1.status_code, 201, s1.data)
        self.assertEqual(s1.data["register_id"], rec_id)
        self.assertEqual(s1.data["name"], "Recepción")

        # Second open session on the SAME register is rejected
        self.assertEqual(
            self.client.post(
                "/api/cash-sessions/open/",
                {"register_id": rec_id, "opening_amount": "0"},
                format="json",
            ).status_code,
            400,
        )

        # Opening Mostrador in parallel succeeds (with transfer from Recepción)
        s2 = self.client.post(
            "/api/cash-sessions/open/",
            {
                "register_id": mostrador_id,
                "source_session_id": s1.data["id"],
                "opening_amount": "5000.00",
            },
            format="json",
        )
        self.assertEqual(s2.status_code, 201, s2.data)
        self.assertEqual(s2.data["register_id"], mostrador_id)
        self.assertEqual(s2.data["expected_cash"], "5000.00")

        # Receptionist cannot archive or rename registers (admin only)
        self.assertEqual(
            self.client.post(
                "/api/cash-sessions/registers/", {"id": mostrador_id, "active": False}, format="json"
            ).status_code,
            403,
        )

        # Admin cannot archive while session is open
        self.client.force_authenticate(self.admin)
        self.assertEqual(
            self.client.post(
                "/api/cash-sessions/registers/", {"id": mostrador_id, "active": False}, format="json"
            ).status_code,
            400,
        )

        # Admin can rename open register and open session reflects new name
        renamed = self.client.post(
            "/api/cash-sessions/registers/", {"id": mostrador_id, "name": "Farmacia"}, format="json"
        )
        self.assertEqual(renamed.status_code, 200, renamed.data)
        self.assertTrue(any(row["id"] == mostrador_id and row["name"] == "Farmacia" for row in renamed.data))
        self.assertEqual(
            self.client.get(f"/api/cash-sessions/{s2.data['id']}/").data["name"], "Farmacia"
        )

        # Close Farmacia, then archive -> opening archived register rejected -> restore succeeds
        self.assertEqual(
            self.client.post(
                f"/api/cash-sessions/{s2.data['id']}/close/",
                {"counted_cash": "5000.00", "reviewed_cash": "5000.00"},
                format="json",
            ).status_code,
            200,
        )
        archived = self.client.post(
            "/api/cash-sessions/registers/", {"id": mostrador_id, "active": False}, format="json"
        )
        self.assertEqual(archived.status_code, 200, archived.data)
        self.assertFalse(next(row["active"] for row in archived.data if row["id"] == mostrador_id))
        self.assertEqual(
            self.client.post(
                "/api/cash-sessions/open/",
                {"register_id": mostrador_id, "opening_amount": "0"},
                format="json",
            ).status_code,
            400,
        )
        restored = self.client.post(
            "/api/cash-sessions/registers/", {"id": mostrador_id, "active": True}, format="json"
        )
        self.assertEqual(restored.status_code, 200, restored.data)
        self.assertTrue(next(row["active"] for row in restored.data if row["id"] == mostrador_id))

    def test_periodic_register_multi_day_transfers_movements_and_no_direct_payments(self):
        self.client.force_authenticate(self.reception)
        # Create a daily register and a periodic (monthly/treasury) register
        r_daily = self.client.post(
            "/api/cash-sessions/registers/", {"name": "Mostrador", "kind": "daily"}, format="json"
        )
        self.assertEqual(r_daily.status_code, 200, r_daily.data)
        daily_reg_id = next(row["id"] for row in r_daily.data if row["name"] == "Mostrador")

        r_monthly = self.client.post(
            "/api/cash-sessions/registers/",
            {"name": "Caja del mes", "kind": "periodic"},
            format="json",
        )
        self.assertEqual(r_monthly.status_code, 200, r_monthly.data)
        monthly_row = next(row for row in r_monthly.data if row["name"] == "Caja del mes")
        self.assertEqual(monthly_row["kind"], "periodic")
        monthly_reg_id = monthly_row["id"]

        # Open both sessions
        monthly_open = self.client.post(
            "/api/cash-sessions/open/",
            {"register_id": monthly_reg_id, "opening_amount": "50000.00"},
            format="json",
        )
        self.assertEqual(monthly_open.status_code, 201, monthly_open.data)
        monthly_session_id = monthly_open.data["id"]
        self.assertEqual(monthly_open.data["register_kind"], "periodic")

        daily_open = self.client.post(
            "/api/cash-sessions/open/",
            {"register_id": daily_reg_id, "opening_amount": "10000.00"},
            format="json",
        )
        self.assertEqual(daily_open.status_code, 201, daily_open.data)
        daily_session_id = daily_open.data["id"]
        self.assertEqual(daily_open.data["register_kind"], "daily")

        # Simulate Caja del mes opened 15 days ago: stays operable (is_previous_day is False!)
        from .models import CashSession

        CashSession.objects.filter(pk=monthly_session_id).update(
            business_date=date.today() - timedelta(days=15)
        )
        refreshed_monthly = self.client.get(f"/api/cash-sessions/{monthly_session_id}/").data
        self.assertFalse(refreshed_monthly["is_previous_day"])

        # Direct customer payment explicitly targeting periodic register is rejected
        bad_pay = self.client.post(
            "/api/payments/",
            {
                "owner_id": str(self.owner.id),
                "amount": "5000.00",
                "method": "Efectivo",
                "cash_session_id": monthly_session_id,
            },
            format="json",
        )
        self.assertEqual(bad_pay.status_code, 400)

        # Direct payment WITHOUT cash_session_id auto-picks the open daily register without ambiguity
        ok_pay = self.client.post(
            "/api/payments/",
            {
                "owner_id": str(self.owner.id),
                "amount": "15000.00",
                "method": "Efectivo",
            },
            format="json",
        )
        self.assertEqual(ok_pay.status_code, 201, ok_pay.data)
        self.assertEqual(str(ok_pay.data["cash_session_id"]), daily_session_id)

        # End-of-day transfer from today's daily register into 15-day-old Caja del mes succeeds
        tr = self.client.post(
            "/api/cash-sessions/transfer/",
            {
                "transfer_id": "11111111-1111-4111-8111-111111111111",
                "destination": monthly_session_id,
                "sources": [{"session_id": daily_session_id, "amount": "20000.00"}],
                "reason": "Recaudación del día",
            },
            format="json",
        )
        self.assertEqual(tr.status_code, 201, tr.data)

        # Manual expense and withdrawal (pool) on 15-day-old Caja del mes both succeed
        mov = self.client.post(
            f"/api/cash-sessions/{monthly_session_id}/movements/",
            {"kind": "out", "amount": "8000.00", "description": "Pago proveedor balanceado"},
            format="json",
        )
        self.assertEqual(mov.status_code, 201, mov.data)
        self.assertEqual(mov.data["expected_cash"], "62000.00")  # 50k + 20k - 8k

        pool = self.client.post(
            f"/api/cash-sessions/{monthly_session_id}/pool/",
            {"reviewed_cash": "62000.00", "change_left": "42000.00", "reason": "Depósito banco"},
            format="json",
        )
        self.assertEqual(pool.status_code, 201, pool.data)
        self.assertEqual(pool.data["total"], "20000.00")

        # Close daily register, then open a new daily register taking opening change from Caja del mes
        self.assertEqual(
            self.client.post(
                f"/api/cash-sessions/{daily_session_id}/close/",
                {"counted_cash": "5000.00", "reviewed_cash": "5000.00"},
                format="json",
            ).status_code,
            200,
        )
        reopen_daily = self.client.post(
            "/api/cash-sessions/open/",
            {
                "register_id": daily_reg_id,
                "source_session_id": monthly_session_id,
                "opening_amount": "10000.00",
            },
            format="json",
        )
        self.assertEqual(reopen_daily.status_code, 201, reopen_daily.data)
        self.assertEqual(reopen_daily.data["expected_cash"], "10000.00")

        # Month-end close on Caja del mes reconciles exact balance (42k - 10k = 32k)
        closed_monthly = self.client.post(
            f"/api/cash-sessions/{monthly_session_id}/close/",
            {"counted_cash": "32000.00", "reviewed_cash": "32000.00", "closing_notes": "Cierre mensual"},
            format="json",
        )
        self.assertEqual(closed_monthly.status_code, 200, closed_monthly.data)
        self.assertEqual(closed_monthly.data["difference"], "0.00")

        # Admin can change register kind; receptionist cannot
        self.assertEqual(
            self.client.post(
                "/api/cash-sessions/registers/", {"id": monthly_reg_id, "kind": "daily"}, format="json"
            ).status_code,
            403,
        )
        self.client.force_authenticate(self.admin)
        changed = self.client.post(
            "/api/cash-sessions/registers/", {"id": monthly_reg_id, "kind": "daily"}, format="json"
        )
        self.assertEqual(changed.status_code, 200, changed.data)
        self.assertEqual(
            next(row["kind"] for row in changed.data if row["id"] == monthly_reg_id), "daily"
        )

    def test_cash_movements_non_cash_method_category_and_reference(self):
        self.client.force_authenticate(self.reception)
        opened = self.client.post(
            "/api/cash-sessions/open/", {"opening_amount": "10000.00"}, format="json"
        )
        self.assertEqual(opened.status_code, 201, opened.data)
        session_id = opened.data["id"]

        # Payment by Transferencia ($20.000)
        self.assertEqual(
            self.client.post(
                "/api/payments/",
                {
                    "owner_id": str(self.owner.id),
                    "amount": "20000.00",
                    "method": "Transferencia",
                    "cash_session_id": session_id,
                },
                format="json",
            ).status_code,
            201,
        )

        # Expense paid by Transferencia ($8.000) with category & reference: does NOT affect physical cash!
        trf_out = self.client.post(
            f"/api/cash-sessions/{session_id}/movements/",
            {
                "kind": "out",
                "method": "Transferencia",
                "category": "Proveedores / Mercadería",
                "reference": "FC A 0001-00452",
                "amount": "8000.00",
                "description": "Pago distribuidora balanceado",
            },
            format="json",
        )
        self.assertEqual(trf_out.status_code, 201, trf_out.data)
        self.assertEqual(trf_out.data["expected_cash"], "10000.00")
        self.assertEqual(trf_out.data["expected_non_cash"], "12000.00")
        self.assertEqual(trf_out.data["expected_total"], "22000.00")
        self.assertEqual(trf_out.data["summary"]["non_cash_out"], "8000.00")
        self.assertEqual(trf_out.data["summary"]["net_collected"], "20000.00")
        trf_bucket = next(m for m in trf_out.data["summary"]["by_method"] if m["method"] == "Transferencia")
        self.assertEqual(trf_bucket["net"], "12000.00")
        self.assertEqual(trf_bucket["movements_out"], "8000.00")
        self.assertEqual(trf_out.data["movements"][0]["method"], "Transferencia")
        self.assertEqual(trf_out.data["movements"][0]["category"], "Proveedores / Mercadería")
        self.assertEqual(trf_out.data["movements"][0]["reference"], "FC A 0001-00452")

        # Inflow by Mercado Pago ($5.000) -> adds to non_cash_in without changing physical cash
        mp_in = self.client.post(
            f"/api/cash-sessions/{session_id}/movements/",
            {
                "kind": "in",
                "method": "Mercado Pago",
                "category": "Reintegro",
                "reference": "Op. 99412",
                "amount": "5000.00",
                "description": "Reintegro proveedor",
            },
            format="json",
        )
        self.assertEqual(mp_in.status_code, 201, mp_in.data)
        self.assertEqual(mp_in.data["expected_cash"], "10000.00")
        self.assertEqual(mp_in.data["expected_non_cash"], "17000.00")
        self.assertEqual(mp_in.data["summary"]["non_cash_in"], "5000.00")

        # Cash expense ($3.000) -> reduces physical expected_cash to $7.000
        cash_out = self.client.post(
            f"/api/cash-sessions/{session_id}/movements/",
            {
                "kind": "out",
                "method": "Efectivo",
                "category": "Limpieza / Mantenimiento",
                "amount": "3000.00",
                "description": "Artículos de limpieza",
            },
            format="json",
        )
        self.assertEqual(cash_out.status_code, 201, cash_out.data)
        self.assertEqual(cash_out.data["expected_cash"], "7000.00")
        self.assertEqual(cash_out.data["expected_non_cash"], "17000.00")

        # Close reconciles physical drawer at $7.000 with 0 difference
        closed = self.client.post(
            f"/api/cash-sessions/{session_id}/close/",
            {"counted_cash": "7000.00", "reviewed_cash": "7000.00"},
            format="json",
        )
        self.assertEqual(closed.status_code, 200, closed.data)
        self.assertEqual(closed.data["difference"], "0.00")
        self.assertEqual(closed.data["expected_non_cash"], "17000.00")
