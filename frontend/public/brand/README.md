# VetLine — recursos para frontend

Paquete de marca preparado a partir de los dos logos proporcionados. Las formas del isotipo y el nombre se vectorizaron tomando como referencia la imagen para fondos claros; la leyenda se reconstruyó en curvas tipográficas para mejorar su nitidez. Los colores y degradados se ajustaron visualmente a cada referencia. No es el archivo maestro original de diseño; hay pequeñas diferencias en curvas y colores.

## Archivos

| Archivo | Uso |
|---|---|
| logo-light.svg / logo-dark.svg | Logo vertical: login, bienvenida, branding |
| logo-horizontal-light.svg / logo-horizontal-dark.svg | Encabezados, navbar, sidebar expandido |
| isotipo-light.svg / isotipo-dark.svg | Sidebar colapsado, botones y avatar de marca |
| Versiones PNG | Alternativa raster con fondo transparente |
| logo-light.webp / logo-dark.webp | Alternativa WebP, con transparencia |
| favicon.svg, favicon.ico, favicon-32.png | Iconos de navegador |
| apple-touch-icon.png | Acceso directo Apple (180 × 180) |
| icon-192.png / icon-512.png | Iconos PWA (fondo sólido) |
| vista-previa.png | Comparación sobre fondos claros y oscuros |

Los SVG son vectores reales, con tipografía local y sin descargas externas. El sufijo **light** identifica la variante para fondos claros; **dark**, la variante para fondos oscuros. Los logos e isotipos tienen fondo transparente.

## Integración recomendada

1. Copiar los recursos necesarios a la carpeta pública de la aplicación (por ejemplo, `public/brand/`).
2. Utilizar los SVG para el logo y el isotipo. No cambiar su proporción.
3. Elegir la variante según el tema efectivo de la aplicación, no necesariamente el del sistema operativo.

### HTML para tema automático del sistema

```html
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="/brand/logo-horizontal-dark.svg">
  <img src="/brand/logo-horizontal-light.svg" alt="VetLine — Toda tu veterinaria conectada." width="220" height="74">
</picture>
```

Para un selector de tema propio, actualizar el atributo `src` al cambiar de tema. Por ejemplo, en React:

```jsx
<img
  src={theme === "dark"
    ? "/brand/logo-horizontal-dark.svg"
    : "/brand/logo-horizontal-light.svg"}
  alt="VetLine — Toda tu veterinaria conectada."
  style={{ width: 220, height: "auto", display: "block" }}
/>
```

Reemplazar `theme` por el estado real de tema del proyecto.

### Favicon

En el elemento `<head>` del HTML:

```html
<link rel="icon" href="/brand/favicon.ico" sizes="any">
<link rel="icon" type="image/svg+xml" href="/brand/favicon.svg">
<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
```

### PWA (solo si corresponde)

Agregar o combinar estas entradas con el manifest existente, sin sobreescribir su configuración:

```json
{
  "icons": [
    { "src": "/brand/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/brand/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" }
  ]
}
```

## Buenas prácticas

- Encabezado horizontal: unos 180–240 px de ancho, según el espacio disponible.
- Login: logo vertical a unos 180–260 px de ancho; usar una versión mayor si la leyenda debe leerse cómodamente.
- Sidebar colapsado: isotipo a 32–48 px. A tamaños de favicon muy pequeños se pierden inevitablemente algunos detalles.
- Mantener `height: auto` y usar el SVG correspondiente al fondo.
- No aplicar un fondo blanco a las imágenes ni invertirlas con filtros CSS.
