# Lista de espera del 10 de diciembre: limpiar duplicados sin tocar butacas

## Situación comprobada

- Sesión: Grabación 10 de Dic. Hay 673 entradas con butaca (523 del Excel General y 150 de 16 Escalones), todas en "aceptado pendiente de envío".
- La importación "Envio_fuera de aforo_10 dic.xls" (1.755 filas) sigue en marcha y sin errores. Se paró unos 3 minutos en un tramo y se reanudó sola.
- Cada fila del Excel crea una ficha nueva en lista de espera, sin butaca. Ninguna entrada existente pierde su asiento ni su QR.
- Según el informe de posibles duplicados: 43 personas que ya tienen butaca aparecen también en el Excel (65 filas), y 179 personas están repetidas 2 o 3 veces dentro del propio Excel (417 filas).

- Aviso "La instancia de Cloud necesita atención": el servidor responde con normalidad (memoria 75 %, disco 45 %, pocas conexiones). El aviso corresponde a un pico de escritura en disco del 7 de diciembre.

## Pasos

1. Esperar a que termine la importación y volver a comprobar la salud del servidor. No se envía nada a la lista de espera hasta completar los pasos siguientes.
2. Cerrar las fichas de lista de espera de quienes ya tienen entrada con butaca en la sesión (mismo nombre y apellidos). Pasan a "cancelado por Figurarte" con el motivo "Ya tiene entrada para el 10 dic". Su entrada, butaca y QR no se tocan.
3. De las personas repetidas dentro del Excel, dejar una sola ficha en lista de espera por persona y cerrar las demás con el motivo "Solicitud repetida en lista de espera". Así reciben un único correo.
4. Comprobar el resultado: las 673 entradas con butaca siguen igual, ninguna butaca doble, y nadie con entrada activa queda en lista de espera.
5. Entregar un Excel con las fichas cerradas (persona, contacto, motivo y, si la tiene, su butaca) para revisión.
6. Mejora del importador para próximas semanas: cuando el estado de destino sea "Lista de espera", una casilla marcada por defecto "No añadir a lista de espera a quien ya tiene entrada en esta sesión" y otra "Una sola ficha por persona repetida en el archivo". Las filas omitidas aparecen en el informe de posibles duplicados; no se bloquea la importación.

## Detalles técnicos

- Coincidencia por nombre + apellidos normalizados dentro de la sesión, igual que el resto del importador; nunca por correo, teléfono o DNI.
- Pasos 2 y 3: actualización de datos sobre event_participants limitada al lote 20d0bc15 y al estado lista_espera; se rellenan cancelled_at y cancellation_reason. Sin borrados.
- En el paso 3 se conserva la ficha de la fila más baja del Excel de cada persona.
- Paso 6: nuevas opciones en import-commit.server.ts (rama report_only), imports.functions.ts, importaciones.nueva.tsx e import-duplicates-export.ts, con pruebas en import-commit.server.test.ts.
- Las cifras definitivas se recalculan al terminar la importación; las de arriba salen del informe generado antes de importar.

## Ideas opcionales

- Si el aviso de recursos se repite en días de grabación, ampliar un nivel la capacidad del servidor fuera de horas de importación y envío (reinicio de uno o dos minutos, más créditos por hora).

- Que el envío a lista de espera excluya siempre, como red de seguridad, a quien tenga una entrada activa en la misma sesión.
