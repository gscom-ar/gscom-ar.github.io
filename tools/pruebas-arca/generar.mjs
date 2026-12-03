// Arma arca.ts (la función de ARCA lista para correr con Node) y la corre contra una base y un ARCA simulados.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const aqui = path.dirname(fileURLToPath(import.meta.url));
const fn = fs.readFileSync(path.join(aqui, '../../supabase/functions/arca/index.ts'), 'utf8')
  .replace('npm:node-forge@1.3.1', 'node-forge').replace('npm:@supabase/supabase-js@2', './falso.ts');
fs.writeFileSync(path.join(aqui, 'arca.ts'), fn);
console.log('arca.ts generado');
