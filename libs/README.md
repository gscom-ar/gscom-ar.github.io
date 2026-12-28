# Librerías de terceros

Copias sin modificar, para que la app no dependa de un CDN (el 28/12/2026 quedó en blanco porque `cdn.jsdelivr.net` dejó de entregar los archivos).
Se bajaron de unpkg.com y se compararon con las huellas SHA-256 publicadas del paquete de npm.

| Archivo | Paquete y versión | Ruta dentro del paquete | Licencia |
|---|---|---|---|
| supabase.js | @supabase/supabase-js 2.121.0 | dist/umd/supabase.js | MIT |
| JsBarcode.all.min.js | jsbarcode 3.11.6 | dist/JsBarcode.all.min.js | MIT |
| qrcode.js | qrcode-generator 1.4.4 | qrcode.js | MIT |
| xlsx.full.min.js | xlsx 0.18.5 | dist/xlsx.full.min.js | Apache-2.0 |
| fflate.js | fflate 0.8.2 | umd/index.js | MIT |

Para actualizar una: bajar la versión nueva desde `https://unpkg.com/<paquete>@<versión>/<ruta>`, reemplazar el archivo, anotar la versión acá y subir el `?v=` de index.html.
