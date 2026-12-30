// =====================================================================
// GScom — Ayuda: temas que se ven en la pantalla Ayuda (#/ayuda) y desde el botón "?" de arriba.
// Cada tema: id (su dirección, #/ayuda/<id>), titulo, pantalla (la ruta de la app a la que ayuda: el "?"
// de esa pantalla abre este tema), grupo (para ordenarlos) y html (el contenido; texto fijo, sin datos).
// SE ACTUALIZA junto con la app: cada cambio que se note al usarla suma o corrige su tema y, si vale
// la pena avisarlo, una línea en "Novedades" (arriba de todo, la más nueva primero).
// =====================================================================

export const AYUDA_ACTUALIZADA = '2026-12-30';

export const AYUDA = [
  // ------------------------------------------------------------------ General
  {
    id: 'novedades', titulo: 'Novedades', grupo: 'General', pantalla: null,
    html: `
<p>Lo último que se agregó o cambió en GScom, de lo más nuevo a lo más viejo.</p>
<h3>Diciembre 2026</h3>
<ul>
  <li><b>Anticipo mayor que el total:</b> al entregar un service o un encargo, lo que el cliente dejó de más queda como saldo a favor en su cuenta (antes se perdía la diferencia).</li>
  <li><b>Usar saldo a favor en una orden:</b> si el cliente dejó un pago a cuenta antes de cargar la reparación o el equipo nuevo, en <b>Anticipos</b> de la orden aparece <b>Usar saldo a favor</b>, para pasarle todo o una parte (ver <a href="#/ayuda/fichero">Fichero</a>).</li>
  <li><b>Fichero, de qué es el saldo a favor:</b> si es el anticipo de un service o de un encargo sin entregar, se aclara debajo del saldo; en un service, también cuánto falta cobrar (ver <a href="#/ayuda/fichero">Fichero</a>).</li>
  <li><b>Saldo en el seguimiento del cliente:</b> si dejó un anticipo, el saldo pendiente ahora también tiene en cuenta el <b>Detalle final</b> de la orden, no solo el presupuesto, y lo que quedó en cuenta corriente al entregar (ver <a href="#/ayuda/service">Service técnico</a>).</li>
  <li><b>Escanear con la cámara del celular:</b> en el celular o la tablet (Android con Chrome) aparece un botón 📷 en las cajas de código de <b>Vender</b>, <b>Productos</b>, <b>Carga rápida de stock</b>, el alta y la edición de un producto y <b>Escanear los códigos</b>. En Vender la cámara queda abierta para pasar varios productos seguidos (para sumar otra unidad del mismo, sacalo de cuadro y volvé a enfocarlo); en Carga rápida pide la cantidad ahí mismo. La primera vez hay que permitir el uso de la cámara.</li>
  <li><b>Saldo a favor y anticipos:</b> al vender o entregar un service, si el cliente tiene dinero dejado como anticipo de otros encargos o services en curso, ahora se avisa (ese dinero se usa al entregarlos y no se puede aplicar a otra compra). Por eso el saldo que ofrece Vender puede ser menor que el del Fichero, que cuenta todo.</li>
  <li><b>Elegir el domicilio del cliente al facturar:</b> al emitir aparece una lista con los domicilios que informa ARCA, el de la ficha y los que ya salieron en facturas anteriores a ese CUIT. Para una sucursal nueva, escribila en Domicilio: la próxima vez ya está en la lista.</li>
  <li><b>Mantenimiento → Exportar backup:</b> sección nueva en el menú. Baja a tu computadora una copia de todo GScom en un ZIP (ver <a href="#/ayuda/mantenimiento">Mantenimiento</a>).</li>
  <li><b>Eliminar un service cargado por error:</b> botón <b>Eliminar</b> dentro de la orden. Solo si no se entregó y no tiene anticipos ni cobros (ver <a href="#/ayuda/service">Service técnico</a>).</li>
  <li><b>Vender un producto que no está cargado:</b> si escaneás un código que no existe, GScom te deja sumárselo a un producto que ya tenés (con otro código), cargarlo con lo mínimo (nombre y precio) o venderlo como <b>Varios</b>. Lo mismo si escribís un nombre que no está: con <b>Enter</b> sin elegir ninguno se abre el formulario. Lo cargado al vuelo queda <b>A revisar</b> en Productos hasta que completes los datos. Con ↓ y ↑ te movés por la lista y con Enter elegís.</li>
  <li><b>Facturas A y B (Responsable Inscripto):</b> si el emisor es Responsable Inscripto (Ajustes → Facturación electrónica), al emitir cada línea lleva su IVA (21 %, 10,5 %, 27 %, 5 %, 2,5 %, 0 %, exento o no gravado; sale del producto, si el negocio es Responsable Inscripto). GScom emite Factura A a clientes Responsables Inscriptos o Monotributistas (con su CUIT) y Factura B al resto, con el IVA discriminado como pide ARCA. Los precios siguen siendo finales, con IVA incluido. Para un negocio Monotributo no cambia nada.</li>
  <li><b>Importes con centavos:</b> siempre se muestran con los dos decimales ($ 2.390,70, no $ 2.390,7).</li>
</ul>
<h3>Noviembre 2026</h3>
<ul>
  <li><b>Gráficos:</b> pantalla nueva, al lado de Reportes, con la evolución del negocio por período (diario, semanal, mensual, trimestral o anual): lo facturado, lo cobrado, la ganancia y la deuda de los clientes. También se puede ver como tabla. Ver <a href="#/ayuda/graficos">Gráficos</a>.</li>
  <li><b>Reportes:</b> ahora muestra el total y lo cobrado de ventas y de service, y la ganancia incluye el service (productos con su costo y mano de obra).</li>
  <li><b>Facturar desde Vender:</b> en la venta, en Factura, la opción <b>Emitir en ARCA</b>: al cobrar se abre la Factura C con el detalle de la venta para revisarla y emitirla. También hay un botón <b>Emitir factura en ARCA</b> al registrar una venta pendiente de facturar.</li>
  <li><b>Menú nuevo:</b> a la izquierda y agrupado, como en Kioscos y Almacenes (se puede achicar; en el celular, botón ☰). El Inicio ahora es "Hoy", con tarjetas. Atajos de teclado para ir y volver entre el menú y la pantalla (Ctrl + ← / Ctrl + →, configurables).</li>
  <li><b>Verificar en ARCA:</b> botón en cada factura emitida que consulta en ARCA si figura autorizada y coincide.</li>
  <li><b>Detalle de la factura editable:</b> al emitir en ARCA se puede cambiar la descripción, la cantidad y el precio de cada línea, quitar o agregar líneas y cambiar el total, aunque no coincida con lo cobrado.</li>
  <li><b>Facturación electrónica con ARCA:</b> desde <a href="#/ayuda/facturas">Facturas</a> se emite la Factura C de cada emisor, con el mismo formato que la de ARCA (original, duplicado y triplicado, con QR y CAE). Ver <a href="#/ayuda/arca">Configurar la facturación con ARCA</a>.</li>
  <li><b>Datos del cliente desde ARCA:</b> al emitir, GScom consulta el CUIT y completa la razón social, la condición frente al IVA y el domicilio.</li>
  <li><b>Facturas de prueba:</b> las emitidas en el entorno de pruebas no marcan nada como facturado.</li>
  <li><b>Estado de cuenta:</b> PDF y WhatsApp con lo que debe el cliente, concepto por concepto (desde el <a href="#/ayuda/fichero">Fichero</a>).</li>
  <li><b>Recargo por medio de pago:</b> planes por tarjeta, banco y cuotas (ver <a href="#/ayuda/ajustes">Ajustes</a>).</li>
  <li><b>Nueva dirección:</b> GScom ahora está en <b>gscom-ar.github.io</b>. La dirección vieja redirige sola.</li>
</ul>`,
  },
  {
    id: 'inicio', titulo: 'Cómo moverse en GScom', grupo: 'General', pantalla: 'inicio',
    html: `
<p>El <b>menú de la izquierda</b> lleva a cada parte de la app, agrupadas en bloques (el día a día, la mercadería, los números y la tienda, y Ajustes). En la PC se puede achicar a solo íconos con <b>«</b> (y agrandar con <b>»</b>); cada computadora lo recuerda. En el celular, el menú se abre con el botón <b>☰</b> de arriba, que muestra en qué sección estás.</p>
<p><b>Inicio</b> muestra el día: las ventas, el efectivo en caja, los equipos en el taller, lo que está para retirar y lo que deben las cuentas corrientes. Cada tarjeta lleva a su pantalla.</p>
<ul>
  <li><b>Vender:</b> ventas de mostrador.</li>
  <li><b>Service:</b> reparaciones y equipos nuevos (armado, instalación), con seguimiento para el cliente.</li>
  <li><b>Productos:</b> catálogo, precios y stock.</li>
  <li><b>Compras</b> y <b>Pedidos:</b> lo que entra de los proveedores y lo que se les pide.</li>
  <li><b>Encargos:</b> productos que el cliente encarga o reserva, con o sin anticipo.</li>
  <li><b>Clientes</b> y <b>Proveedores:</b> fichas de contacto.</li>
  <li><b>Fichero:</b> cuentas corrientes (lo que deben los clientes).</li>
  <li><b>Facturas:</b> qué falta facturar y emisión en ARCA.</li>
  <li><b>Caja:</b> movimientos de plata del día y cierre.</li>
  <li><b>Reportes</b>, <b>Tienda</b> (la tienda online), <b>Mantenimiento</b> (backups) y <b>Ajustes</b>.</li>
</ul>
<h3>Con el teclado</h3>
<ul>
  <li><b>Ctrl + ←</b> lleva al menú, a la sección en la que estás.</li>
  <li>En el menú, <b>↑ ↓</b> recorren las secciones y las van mostrando; <b>Inicio</b> y <b>Fin</b> van a la primera y la última; <b>Enter</b> abre la elegida.</li>
  <li><b>Ctrl + →</b> lleva a la pantalla abierta, a su primer campo (en Vender, al buscador).</li>
  <li>Los dos atajos se pueden cambiar en <b>Ajustes → Esta computadora → Teclado</b> (cada PC los suyos).</li>
</ul>
<p><b>? Ayuda</b>, abajo en el menú, abre la ayuda de la pantalla en la que estás. Debajo está tu usuario, para cerrar la sesión.</p>
<h3>Sesión</h3>
<ul>
  <li>Se entra con email y contraseña. Si te la olvidaste, en la pantalla de ingreso tocá <b>¿Olvidaste tu contraseña?</b> y te llega un mail para elegir una nueva.</li>
  <li>La sesión se cierra sola después de un tiempo sin uso. Ese tiempo se elige en cada computadora (Ajustes → Esta computadora).</li>
  <li>Si se cierra en medio de una venta, la venta queda guardada y se recupera al volver a entrar.</li>
</ul>`,
  },

  // ------------------------------------------------------------------ Día a día
  {
    id: 'vender', titulo: 'Vender', grupo: 'Día a día', pantalla: 'vender',
    html: `
<ol>
  <li>Buscá el producto por nombre o código (o escaneá el código de barras) y agregalo: con ↓ y ↑ te movés por la lista y con Enter elegís (↑ desde el primero vuelve a la caja). Si apretás Enter sin elegir ninguno, primero te muestra los que coinciden (<b>¿Es alguno de estos?</b>, tocás uno y se agrega), así no se carga un producto repetido sin querer. Si no es ninguno, en el mismo formulario podés cargarlo con lo mínimo, sumarle el código a un producto que ya tenés o venderlo como <b>Varios</b>; lo cargado queda <b>A revisar</b> en Productos. Para algo suelto, también está <b>+ Ítem manual</b>.</li>
  <li>Elegí el cliente si hace falta (es obligatorio para dejarlo en cuenta corriente o para facturar a su nombre).</li>
  <li>Elegí la <b>forma de pago</b>. Se puede combinar más de una (por ejemplo, parte en efectivo y parte con tarjeta).</li>
  <li>Confirmá. Al terminar podés <b>imprimir</b> el ticket: se abre la vista previa de impresión y elegís la impresora.</li>
</ol>
<h3>Para tener en cuenta</h3>
<ul>
  <li><b>Cuenta corriente:</b> la venta queda como deuda del cliente en el <a href="#/ayuda/fichero">Fichero</a> y no entra a la caja.</li>
  <li><b>Recargo:</b> con débito, crédito o Mercado Pago se elige el plan (tarjeta, banco, cuotas) y el recargo se suma solo. El cliente ve el total.</li>
  <li><b>Saldo a favor:</b> si el cliente tiene, se descuenta de lo que paga.</li>
  <li><b>Encargos:</b> si el cliente viene a retirar un encargo o una reserva, se entrega desde <a href="#/ayuda/encargos">Encargos</a> y se le aplica el anticipo.</li>
  <li><b>Facturación:</b> se indica si la venta se factura o no. Las que sí quedan en <a href="#/ayuda/facturas">Facturas</a>. Con la facturación de ARCA configurada aparece <b>Emitir en ARCA</b>: al cobrar se abre la Factura C con el detalle de la venta (se puede cambiar antes de emitir). Si la cerrás sin emitir, la venta queda pendiente en Facturas y se emite desde ahí. Al editar una venta, la factura se emite desde Facturas.</li>
  <li>Una venta se puede <b>editar</b> o <b>anular</b> desde su detalle. Al anularla vuelve el stock y se registra el egreso en caja.</li>
</ul>`,
  },
  {
    id: 'service', titulo: 'Service técnico', grupo: 'Día a día', pantalla: 'service',
    html: `
<p>Hay dos tipos de orden: <b>+ Reparación</b> (un equipo que trae el cliente) y <b>+ Equipo nuevo</b> (armar una PC, instalar software o configurar un equipo).</p>
<h3>El recorrido de una reparación</h3>
<ol>
  <li><b>Recibido:</b> se carga el cliente, el equipo y la falla. Se imprime el comprobante de ingreso con un <b>QR</b>: el cliente lo escanea y ve el estado de su equipo, sin usuario ni contraseña.</li>
  <li><b>En diagnóstico</b> → <b>Presupuesto enviado:</b> el presupuesto se puede imprimir o mandar. El cliente puede responder desde el link de seguimiento.</li>
  <li><b>En reparación</b>, <b>Esperando repuesto</b> o <b>Derivado a laboratorio</b>, según el caso.</li>
  <li><b>Listo para retirar</b> (o <b>Sin reparación</b>).</li>
  <li><b>Entregado:</b> se cobra (o se deja en cuenta corriente) y se descuentan los anticipos.</li>
</ol>
<p>Cada cambio de estado se ve en el seguimiento del cliente. El mensaje que escribas al cambiarlo también lo ve.</p>
<p>Si dejó un anticipo, ve cuánto pagó y el <b>saldo pendiente</b>. En un equipo nuevo, o cuando la orden está lista para retirar, sale del <b>Detalle final</b> (si está vacío, del presupuesto); en una reparación en curso, del presupuesto. Si no hay ningún precio cargado, no se muestra saldo. Una vez entregado, ve lo que quedó en cuenta corriente menos lo que fue pagando; si tiene pagos en el Fichero sin asignar a un concepto, se le pide que consulte en lugar de mostrar un monto.</p>
<ul>
  <li>Una orden cargada por error se borra con <b>Eliminar</b>, dentro de la orden. Se borran su detalle, presupuestos e historial, y el link de seguimiento deja de funcionar; el cliente y su equipo quedan. No se puede si ya se entregó o si alguna vez tuvo anticipos, cobros o una entrega (aunque se hayan anulado), porque esos movimientos quedarían sin su orden.</li>
  <li>Una entrega se puede anular: la orden vuelve a "Listo para retirar", los repuestos vuelven al stock y se descuenta el cobro.</li>
  <li>Los tickets de seguimiento que se imprimieron antes del cambio de dirección siguen funcionando.</li>
</ul>`,
  },
  {
    id: 'encargos', titulo: 'Encargos y reservas', grupo: 'Día a día', pantalla: 'encargos',
    html: `
<ul>
  <li><b>Encargo:</b> un producto que hay que pedir al proveedor. <b>Reserva:</b> uno que está en stock y se aparta para el cliente.</li>
  <li>Se crean con <b>+ Nuevo encargo / reserva</b>. Se puede cobrar un <b>anticipo</b>, que queda a favor del cliente hasta que lo retira.</li>
  <li>Un pedido de varios productos se guarda como un encargo por producto (cada uno con su estado, por si llegan en distintos momentos).</li>
  <li>Al <b>entregar</b>, se pueden entregar juntos varios productos del mismo pedido en una sola venta. El anticipo de cada uno se descuenta solo.</li>
  <li>Si se anula la venta que entregó encargos, vuelven todos a "para retirar" y se libera su anticipo.</li>
</ul>`,
  },
  {
    id: 'caja', titulo: 'Caja', grupo: 'Día a día', pantalla: 'caja',
    html: `
<ul>
  <li>Muestra la plata que entró y salió en el día elegido, por forma de pago. Las ventas, cobros y entregas de service entran solos.</li>
  <li><b>+ Ingreso</b> y <b>− Egreso</b> son para movimientos que no vienen de una venta (por ejemplo, un pago a un proveedor en efectivo).</li>
  <li><b>Cerrar caja</b> registra el cierre del día. Los últimos cierres quedan abajo.</li>
  <li>Lo que se deja en cuenta corriente no entra a la caja: entra cuando el cliente paga.</li>
</ul>`,
  },

  // ------------------------------------------------------------------ Clientes y cuentas
  {
    id: 'clientes', titulo: 'Clientes', grupo: 'Clientes y cuentas', pantalla: 'clientes',
    html: `
<ul>
  <li><b>+ Nuevo cliente</b> crea la ficha: nombre, teléfono (para WhatsApp), CUIT o DNI, condición frente al IVA y dirección.</li>
  <li>En la ficha se ven sus ventas, sus services y, si tiene cuenta corriente, el botón <b>Ver cuenta corriente</b>.</li>
  <li>El CUIT, la condición frente al IVA y la dirección se usan al facturar. Si el cliente es una escuela pública, el CUIT suele ser del Ministerio: la razón social de la factura va a nombre del Ministerio y la escuela en el domicilio.</li>
</ul>`,
  },
  {
    id: 'fichero', titulo: 'Fichero (cuentas corrientes)', grupo: 'Clientes y cuentas', pantalla: 'fichero',
    html: `
<p>Lista de los clientes con cuenta corriente y lo que debe cada uno.</p>
<h3>En la cuenta de un cliente</h3>
<ul>
  <li><b>Qué debe:</b> cada venta o service pendiente, con lo que ya pagó y lo que falta.</li>
  <li><b>Cobrar:</b> se eligen los conceptos que paga y la forma de pago (con recargo si corresponde). Se puede imprimir el recibo.</li>
  <li><b>🖨 Estado de cuenta:</b> un PDF con lo que debe, concepto por concepto, para imprimir o mandar.</li>
  <li><b>Enviar por WhatsApp:</b> le manda el resumen de lo que debe (hace falta el teléfono en la ficha).</li>
  <li><b>+ Cargar deuda:</b> una deuda que no viene de una venta (por ejemplo, un saldo anterior).</li>
  <li><b>+ Saldo a favor:</b> plata que el cliente tiene a favor (una devolución, una nota de crédito). Se descuenta en su próxima compra.</li>
</ul>
<p>Los anticipos de encargos y de service figuran aparte y se descuentan al entregar. Si el saldo a favor es de un anticipo, se aclara debajo del saldo. En un service, además, cuánto falta cobrar: eso se cobra desde la orden, con <b>Entregar y cobrar</b>.</p>
<h3>Un pago a cuenta antes de cargar la venta o la orden</h3>
<ul>
  <li>Se registra con <b>Cobrar</b> en la cuenta del cliente: entra a la caja y, si no debe nada, queda como saldo a favor, sin vincular a nada.</li>
  <li><b>Si es una venta:</b> en Vender, al elegir el cliente, aparece <b>Saldo a favor del cliente</b>. Se escribe cuánto usar, o <b>Todo</b>.</li>
  <li><b>Si es una reparación o un equipo nuevo:</b> en <b>Anticipos</b> de la orden aparece <b>Usar saldo a favor</b>. Se elige cuánto (todo o una parte) y queda como anticipo: el cliente lo ve en el seguimiento y la caja no cambia. Con la <b>×</b> vuelve al saldo a favor. Si no se usó antes, también se ofrece en <b>Entregar y cobrar</b>.</li>
  <li>Al vender o entregar, arranca en 0: si no se completa, se cobra el total y el saldo a favor sigue en la cuenta.</li>
  <li>No hay que cargarlo de nuevo como anticipo de la orden: entraría dos veces a la caja.</li>
</ul>`,
  },
  {
    id: 'facturas', titulo: 'Facturas', grupo: 'Clientes y cuentas', pantalla: 'facturas',
    html: `
<p>Control de qué ventas, entregas de service y recargos de cobros hay que facturar.</p>
<ul>
  <li><b>Pendientes de emitir:</b> lo que todavía no se facturó. Con <b>Agrupar por cliente</b> se juntan los de un mismo cliente.</li>
  <li><b>Emitir en ARCA:</b> emite la Factura C del emisor elegido y la deja marcada con su número. Se pueden juntar varios comprobantes del mismo cliente en una sola factura.</li>
  <li><b>Marcar emitida:</b> para una factura que ya hiciste por otro lado (por ejemplo, en Comprobantes en línea de ARCA).</li>
  <li><b>Detalle para facturar (PDF):</b> el detalle de los pendientes, para armar la factura a mano.</li>
</ul>
<h3>Al emitir en ARCA</h3>
<ol>
  <li>Elegí quién factura (el emisor) y qué comprobantes entran. Debajo de cada uno se ve su detalle (los productos o trabajos), que es lo que se factura y sale impreso: podés cambiar la descripción, la cantidad y el precio de cada línea, quitarlas (✕) o agregar otras (+ Línea).</li>
  <li>El <b>total</b> también se puede cambiar (para facturar de menos, de más o redondear): la diferencia se agrega como una línea "Ajuste" o "Bonificación", que podés editar. Al lado se ve lo cobrado, para comparar.</li>
  <li>GScom consulta el CUIT del cliente en ARCA y completa la razón social, la condición frente al IVA y el domicilio. Si hay más de un domicilio (de ARCA, de la ficha o usado en facturas anteriores a ese CUIT), elegilo de la lista, o escribí otro. Revisalos antes de emitir.</li>
  <li>Elegí la condición de venta (Contado, Cuenta Corriente, etc.) y emití.</li>
  <li>Imprimí la factura: sale en ORIGINAL, DUPLICADO y TRIPLICADO, como la de ARCA. Para solo el original, en la impresión elegí la página 1.</li>
</ol>
<ul>
  <li><b>Verificar en ARCA</b> (en cada factura emitida y al terminar de emitir): consulta en ARCA si la factura figura autorizada y si coincide con GScom (CAE, total, fecha, cliente). Las facturas de GScom no aparecen en <i>Comprobantes en línea</i>: en ARCA se ven en <b>Mis Comprobantes → Emitidos</b> (puede tardar hasta el día siguiente). Las de pruebas no aparecen en ningún servicio de ARCA.</li>
  <li>Una factura emitida no se borra: se anula con una <b>nota de crédito</b>. Por ahora la nota de crédito se hace en <b>Comprobantes en línea</b> de ARCA.</li>
  <li>Las facturas del <b>entorno de pruebas</b> no tienen validez fiscal y no marcan nada como facturado.</li>
  <li>Si la venta "No se factura", su recargo tampoco.</li>
</ul>`,
  },
  {
    id: 'arca', titulo: 'Configurar la facturación con ARCA', grupo: 'Clientes y cuentas', pantalla: null,
    html: `
<p>Se hace una sola vez por emisor (por CUIT), con la clave fiscal del titular. Se configura en <b>Ajustes → Facturación electrónica</b>.</p>
<ol>
  <li><b>GScom:</b> creá el emisor con los datos como figuran en ARCA (razón social, domicilio, inicio de actividades, Ingresos Brutos), entorno <b>Real</b>, y tocá <b>Generar pedido de certificado</b> → <b>Descargar .csr</b>.</li>
  <li><b>ARCA:</b> en <b>Administración de Certificados Digitales</b> (si no está en Mis servicios: Administrador de Relaciones → Adherir servicio → ARCA → Servicios Interactivos), tocá <b>Agregar alias</b> → <b>gscomapp</b>, subí el .csr y descargá el certificado (.crt).</li>
  <li><b>GScom:</b> pegá el contenido del .crt y tocá <b>Guardar certificado</b>.</li>
  <li><b>ARCA:</b> en <b>Administrador de Relaciones → Nueva relación → ARCA → WebServices</b>, creá tres relaciones, cada una con el Computador Fiscal <b>gscomapp</b>: <i>Facturación Electrónica</i>, <i>Consulta de constancia de inscripción</i> y <i>Servicio Consulta Padron A13</i>.</li>
  <li><b>ARCA:</b> creá un punto de venta con el sistema <b>Factura Electronica - Monotributo - Web Services</b> (Administración de puntos de venta y domicilios → A/B/M de puntos de venta → Agregar; Dominio Asociado vacío, el domicilio comercial y la actividad principal). El de Comprobantes en línea ("Factura en Linea - Monotributo") no sirve para GScom, y tampoco el CAEA, que es solo para contingencias.</li>
  <li><b>GScom:</b> tocá <b>Probar conexión</b> y elegí ese punto de venta.</li>
</ol>
<h3>Avisos frecuentes</h3>
<ul>
  <li><b>"No cuenta con Computadores Fiscales registrados":</b> falta crear el certificado (pasos 1 a 3).</li>
  <li><b>"CUIT/CUIL/CDI Inválido":</b> se escribió el alias en el campo de CUIT. Hay que elegirlo en la lista de Computador Fiscal.</li>
  <li><b>"No está autorizado para facturar / consultar el padrón":</b> falta la relación de ese servicio (paso 4).</li>
  <li><b>"No tiene ningún punto de venta habilitado":</b> falta el punto de venta web services (paso 5).</li>
</ul>
<p>Cada CUIT tiene sus propios alias: todos los emisores pueden usar <b>gscomapp</b>.</p>`,
  },

  // ------------------------------------------------------------------ Mercadería
  {
    id: 'productos', titulo: 'Productos y stock', grupo: 'Mercadería', pantalla: 'productos',
    html: `
<ul>
  <li>Lista de productos con precio y stock. Se buscan por nombre, marca o código.</li>
  <li><b>Carga rápida de stock:</b> para contar o corregir el stock de muchos productos seguidos.</li>
  <li><b>Catálogo Elit:</b> el catálogo del mayorista, con márgenes por categoría para pasar productos al catálogo propio.</li>
  <li>Los productos marcados como servicio (mano de obra) no llevan stock.</li>
</ul>`,
  },
  {
    id: 'compras', titulo: 'Compras', grupo: 'Mercadería', pantalla: 'compras',
    html: `
<ul>
  <li><b>Ingresar mercadería:</b> carga lo que llegó de un proveedor. Suma el stock y actualiza el costo.</li>
  <li>La factura del proveedor se puede leer con una foto (desde el celular, escaneando el QR que muestra la PC) o con el PDF: GScom la lee y propone los productos para revisar.</li>
  <li>Una compra se puede editar después.</li>
</ul>`,
  },
  {
    id: 'pedidos', titulo: 'Pedidos a proveedores', grupo: 'Mercadería', pantalla: 'pedidos',
    html: `
<ul>
  <li><b>Armar pedido:</b> la lista de lo que hay que pedirle a un proveedor.</li>
  <li>El pedido se imprime o se manda, y sigue su estado hasta que llega.</li>
  <li>Cuando llega, se ingresa la mercadería desde <a href="#/ayuda/compras">Compras</a>.</li>
</ul>`,
  },
  {
    id: 'proveedores', titulo: 'Proveedores', grupo: 'Mercadería', pantalla: 'proveedores',
    html: `<p><b>+ Nuevo proveedor</b> crea su ficha. Los proveedores se usan al ingresar compras y al armar pedidos.</p>`,
  },

  // ------------------------------------------------------------------ Negocio
  {
    id: 'reportes', titulo: 'Reportes', grupo: 'Negocio', pantalla: 'reportes',
    html: `
<ul>
  <li>Ventas por forma de pago, productos más vendidos y ganancia bruta del período elegido (7, 30, 90 días o el último año).</li>
  <li>La ganancia bruta no cuenta los recargos por medio de pago.</li>
</ul>`,
  },
  {
    id: 'graficos', titulo: 'Gráficos', grupo: 'Negocio', pantalla: 'graficos',
    html: `
<ul>
  <li>Muestra cómo viene el negocio período a período: <b>Facturado</b> (lo vendido y el service entregado), <b>Cobrado</b> (la plata que entró), <b>Ganancia bruta</b> y la <b>Deuda de clientes</b> (cuenta corriente) al cierre de cada período.</li>
  <li><b>Período</b>: últimos 30 o 90 días, 6, 12 o 24 meses, este año, todo el historial o fechas a elección. <b>Agrupar</b>: diario, semanal, mensual, trimestral o anual. Si hay demasiados períodos para que se lea bien, pasa solo al siguiente más grande.</li>
  <li>Pasá el mouse (o tocá) una columna para ver los valores de ese período. <b>Ver → Tabla</b> muestra los mismos números en una tabla.</li>
  <li>Usa los mismos criterios que <a href="#/ayuda/reportes">Reportes</a>: todo sin recargos, y la ganancia usa el costo actual de los productos (la mano de obra no tiene costo). Es lo vendido y entregado, no lo cobrado.</li>
  <li>El primer y el último período pueden estar incompletos (por ejemplo, el mes en curso).</li>
</ul>`,
  },
  {
    id: 'tienda', titulo: 'Tienda online', grupo: 'Negocio', pantalla: 'tienda',
    html: `
<ul>
  <li>Lo que ven los clientes en la tienda online: productos, fotos, descripciones y datos del negocio.</li>
  <li><b>Compartir link / QR:</b> el link de la tienda y un QR para imprimir y poner en el mostrador.</li>
  <li>Los clientes mandan <b>solicitudes</b> desde la tienda. Llegan con aviso y se confirman por WhatsApp.</li>
  <li>La tienda no muestra costos ni datos internos.</li>
</ul>`,
  },
  {
    id: 'mantenimiento', titulo: 'Mantenimiento', grupo: 'Negocio', pantalla: 'mantenimiento',
    html: `
<h3>Exportar backup</h3>
<p>Baja a la computadora una copia de todo GScom en un archivo ZIP. Solo lee: no cambia nada en la app.</p>
<ul>
  <li><b>GScom.xlsx:</b> todos los datos, una hoja por tema (clientes, productos, ventas, service, caja, fichero…), para consultarlos con Excel.</li>
  <li><b>datos.json:</b> los mismos datos, completos. Es el que sirve para restaurar.</li>
  <li><b>fotos</b> y <b>facturas:</b> las fotos de los productos y los archivos de las facturas de compra. Se pueden dejar afuera destildando la opción.</li>
</ul>
<p><b>No incluye</b> las contraseñas de los usuarios ni los certificados de ARCA.</p>
<p>Conviene hacerlo con la app sin uso en las otras computadoras: lo que se cargue mientras se arma puede quedar a medias en la copia. No cierres ni recargues la página hasta que se descargue.</p>
<p>Guardalo en un lugar seguro, porque tiene datos de clientes, costos y cuentas. La pantalla muestra cuándo fue el último hecho desde esa computadora.</p>
<p>Además, todos los días se hace solo un <b>backup automático</b> de los datos (sin fotos ni archivos), que se guarda 30 días fuera de GScom. Restaurar no se hace desde la app: hay que pedirlo.</p>`,
  },
  {
    id: 'ajustes', titulo: 'Ajustes', grupo: 'Negocio', pantalla: 'ajustes',
    html: `
<ul>
  <li><b>Datos del negocio:</b> nombre, dirección, teléfono, WhatsApp y horario (salen en los comprobantes, el seguimiento y la tienda).</li>
  <li><b>Planes de pago (recargos):</b> por medio (crédito, débito, Mercado Pago), marca o banco y cuotas, con su porcentaje. Se puede marcar uno como predeterminado. Para una promoción que suma recargos (por ejemplo, un banco más las cuotas), se carga un plan con el porcentaje sumado.</li>
  <li><b>Facturación electrónica (ARCA):</b> los emisores, su certificado y su punto de venta. Ver <a href="#/ayuda/arca">Configurar la facturación con ARCA</a>.</li>
  <li><b>Usuarios:</b> quién puede entrar y con qué permisos.</li>
  <li><b>Esta computadora:</b> tiempo sin uso para que se cierre la sesión en esta PC, y los atajos de teclado para ir al menú y a la pantalla (de fábrica, Ctrl + ← y Ctrl + →).</li>
</ul>`,
  },
];

// Para el botón "?": el tema de una pantalla (las pantallas que dependen de otra van a la de su padre)
const PADRE = { elit: 'productos', inventario: 'productos' };
export function temaDePantalla(ruta) {
  const r = PADRE[ruta] || ruta;
  return AYUDA.find(t => t.pantalla === r)?.id || null;
}
