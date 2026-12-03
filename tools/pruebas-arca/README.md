# Pruebas de la función "arca"

Corren la función de ARCA (`supabase/functions/arca/index.ts`) con una base de datos y un ARCA simulados: no tocan nada real.

```
cd tools/pruebas-arca
npm install
node generar.mjs
npx tsx prueba-c.ts     # Factura C (Monotributo): numeración, reintentos, cortes de conexión, validaciones, concepto
npx tsx prueba-ri.ts    # Factura A y B (Responsable Inscripto): tipo de comprobante, IVA por alícuota, descuentos, exento, errores
```

Cada línea dice `OK` o `FALLA`. Si cambia la función, correrlas antes de publicarla.
