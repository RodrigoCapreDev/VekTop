from importlib import import_module

from django.apps import apps
from django.db.migrations.loader import MigrationLoader
from django.test import SimpleTestCase

from .models import ClinicRecord


class SchemaContractTests(SimpleTestCase):
    def test_migrations_and_tenant_keys(self):
        loader = MigrationLoader(None)
        loader.graph.ensure_not_cyclic()
        state = loader.project_state().apps
        models = [m for m in apps.get_models() if issubclass(m, ClinicRecord)]
        self.assertEqual(len(models), 38)
        expected = set()
        for model in models:
            meta = model._meta
            migrated = state.get_model(meta.label)._meta
            self.assertFalse(meta.get_field("clinic").null)
            self.assertIn(("clinic", "id"), [tuple(c.fields) for c in migrated.constraints if hasattr(c, "fields")])
            for field in meta.concrete_fields:
                if field.is_relation and field.name != "clinic":
                    expected.add((meta.db_table, field.column, field.related_model._meta.db_table))

        links = list(import_module("clinics.migrations.0002_postgres_integrity").LINKS)
        links.extend(import_module("billing.migrations.0004_serviceorder_owner").TENANT_LINKS)
        links.extend(import_module("billing.migrations.0005_cash_sessions").TENANT_LINKS)
        links.extend(import_module("billing.migrations.0009_caja_pozo").TENANT_LINKS)
        links.extend(import_module("billing.migrations.0010_cash_registers").TENANT_LINKS)
        links.extend(import_module("accounts.migrations.0003_userinvitation").TENANT_LINKS)
        links.extend(import_module("billing.migrations.0014_counter_pet_tenant").TENANT_LINKS)
        self.assertEqual(expected, set(links))
