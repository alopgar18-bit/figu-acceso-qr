# Pantalla "Reasignar butacas canceladas" con la lista de espera

## Qué vas a poder hacer

Desde cada sesión, una pantalla nueva de operación que:

1. Muestra las butacas que han quedado libres porque el invitado canceló su entrada.
2. Propone automáticamente a quién de la lista de espera darle cada butaca.
3. Te deja marcar todas o solo algunas, y cambiar la persona propuesta en cualquier butaca.
4. Al aplicar, da entrada a los seleccionados con su butaca, enlace y QR.
5. Al terminar, te lleva al envío de entradas con esas mismas personas ya seleccionadas.

## Situación comprobada ahora (Grabación 10 de Dic)

- 619 entradas activas con butaca, aforo de 700.
- 58 butacas libres por cancelación del invitado, ninguna reocupada: Anfiteatro "B" 18, Anfiteatro "C" 5, Patio "A" 8, Patio "B" 27.
- Unos 14 huecos de dos o más butacas juntas (cuatro de ellos de cuatro) y unas 25 sueltas.
- 1.455 personas en lista de espera, sin fecha de inscripción. 345 ya se han quedado fuera dos o más veces sin haber entrado nunca.

## Lógica de la propuesta

1. Primero quien más grabaciones lleva en lista de espera sin haber tenido nunca entrada.
2. Después quien ha esperado otras veces pero ya asistió a alguna.
3. Al final quienes cancelaron su entrada en grabaciones anteriores.
4. A igualdad, el orden en que llegaron a la lista de espera.
5. Quienes se apuntaron juntos (mismo correo en la lista) forman un grupo y se sientan en butacas seguidas de la misma fila, con la prioridad de su miembro más antiguo.
6. Un grupo no se parte: si no hay hueco de su tamaño, pasa el siguiente y queda primero en reservas. Las butacas sueltas van a quien se apuntó solo.
7. Una butaca, una persona, y nunca por encima del aforo.

## La pantalla

```text
Sesión > Reasignar canceladas
+--------------------------------------------------------------+
| 58 butacas libres · 58 propuestas · 0 sin candidato          |
| [Recalcular propuesta]            [Seleccionar todas] [ ]    |
+--------------------------------------------------------------+
| [x] Patio B · Fila 18 · 4   Canceló: Ana P.                  |
|     Propuesto: Luis G. (grupo de 4) · 6 esperas, nunca entró |
|     [Cambiar persona]  [Dejar vacía]                         |
| [x] Patio B · Fila 18 · 5   ...                              |
+--------------------------------------------------------------+
| Reservas (siguientes 30 en orden)                            |
+--------------------------------------------------------------+
| [Aplicar a las N seleccionadas]                              |
+--------------------------------------------------------------+
Después de aplicar:
| 58 entradas creadas · [Enviar entradas a estas personas]     |
```

- "Cambiar persona" abre un buscador sobre la lista de espera de la sesión, con el motivo de prioridad de cada candidato; si eliges a alguien de un grupo, avisa de que sus acompañantes quedan sin butaca contigua.
- "Aplicar" pide confirmación con el diálogo de acción delicada, indicando cuántas entradas se crean.
- Si entre la propuesta y la aplicación alguien ocupa una butaca o un candidato deja la lista de espera, esa fila se rechaza y se muestra el motivo; el resto se aplica.
- "Enviar entradas a estas personas" abre el Envío masivo existente con la selección ya cargada. El envío sigue pasando por la cola actual (correo y WhatsApp con su ritmo controlado) y lo autorizas tú allí.
- Acceso desde la ficha de la sesión, junto a "Ver plano". Solo para administradores y coordinadores.

## Qué no cambia

- No se tocan butacas, QR ni estados de quienes ya tienen entrada.
- No se crean estados nuevos: quien recibe butaca pasa de lista de espera a "aceptado pendiente de envío", como en los refuerzos anteriores.
- No se envía nada automáticamente.

## Pasos de construcción

1. Motor de propuesta: función pura con las reglas anteriores y pruebas para cada una (antigüedad, grupos juntos, grupo que no cabe, butaca suelta, aforo).
2. Lectura en servidor: butacas libres por cancelación del invitado, lista de espera con su historial y propuesta calculada.
3. Aplicación en servidor: validar de nuevo cada fila, asignar butaca, cambiar estado, crear QR y dejar registro en auditoría.
4. Pantalla de operación con selección, cambio de persona, reservas y resultado.
5. Enlace al Envío masivo con las personas aplicadas.
6. Comprobación en la sesión del 10 de diciembre: ver la propuesta sin aplicar; la aplicación real la lanzas tú desde la pantalla.

Hará falta publicar para usarla en figurarte.app.

## Pendiente de confirmar

- Se considera que números seguidos de la misma fila son butacas juntas. Si el teatro numera por pares e impares, dímelo antes de aplicar.
- La grabación es mañana. Si prefieres no esperar a la pantalla, puedo sacar hoy la misma propuesta en Excel y aplicarla a mano con tu visto bueno, y dejar la pantalla para las siguientes grabaciones.

## Detalles técnicos

- Ruta nueva `src/routes/_authenticated/sesiones.$sessionId.reasignacion.tsx`; enlace en `eventos.$eventId.sesiones.$sessionId.tsx`.
- `src/lib/waitlist-reassign.ts` (motor puro) + `waitlist-reassign.test.ts`; `src/lib/waitlist-reassign.functions.ts` con `getReassignProposal` y `applyReassignment` (`requireSupabaseAuth` + `requireRole` superadmin/admin_figurarte/coordinador).
- Butacas libres: `released_seats` con `released_reason = 'cancelado_asistente'` cuya clave física no use ninguna ficha activa; comparación con la misma normalización que `seat_physical_key` (zona completa + fila + butaca).
- Antigüedad: sesiones distintas en `lista_espera` por nombre+apellido normalizados (regla de duplicados del proyecto), "tuvo entrada" con `APPROVED_LIKE` + `no_presentado`; desempate por `created_at` y fila del lote. Lecturas paginadas.
- Aplicación fila a fila: comprobar estado `lista_espera`, butaca libre y aforo; actualizar `seat_zone/row/number` y estado `aceptado_pendiente_envio`; QR con la lógica de `generateMissingTickets`; `log_audit` con acción `waitlist.reassign.apply`. El trigger `prevent_duplicate_seat` queda como red de seguridad.
- Envío: reutiliza `selection_key` (sessionStorage) de `comunicaciones.envio.tsx`; sin cambios en la cola ni en plantillas.
- Sin migraciones.
