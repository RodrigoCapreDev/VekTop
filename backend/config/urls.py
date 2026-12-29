from django.urls import include, path

# Vercel conserva el prefijo. Agregar las rutas relativas de cada app aquí.
api_patterns = []
urlpatterns = [path("api/", include(api_patterns))]
