# Refuerzo 3 Dic: por qué salen "duplicados" y cómo resolverlo

## Lo que pasa (comprobado)
- Las 87 butacas del Excel están **libres** en "Grabación 3 de Dic": ninguna está ocupada por nadie. No hay ningún choque de butaca.
- Lo que el importador marca como "posible duplicado" son **personas**, no asientos: las 87 personas del Excel ya están en la sesión en **lista de espera** (vienen de la importación "Envio_Fuera de aforo 3 dic", 2.091 filas).
- Algunas aparecen varias veces (p. ej. Manuela Míguez Salas 3 fichas, Francisco Calvo Martín 4) y 5 ya tienen además una entrada pendiente de envío: Miguel Torres Arellano, María del Carmen Herrera González, Natalia Lorenzo Navajas, María Fénix Corbeto (y una ficha extra de Miguel).
- El aviso es solo informativo: si importas tal cual, entran las 87 con su butaca y QR. El problema es que **su ficha de lista de espera se queda también**, así que podrían recibir a la vez la entrada y el correo de "lista de espera", y la persona quedaría contada dos veces.

## Solución propuesta
1. **Arreglo para esta importación (lo hago yo):** importar las 87 filas con su butaca y QR, y después pasar a "cancelado_figurarte" (motivo "Pasa a entrada en refuerzo 3 dic") solo sus fichas de lista de espera de esta sesión. Las 5 personas que ya tienen entrada pendiente: no se les crea una segunda; se les pone la butaca nueva del Excel solo si la suya actual está vacía, si no se te listan para que decidas.
2. **Mejora del importador para futuros refuerzos:** en el informe de duplicados, marcar aparte "Estaba en lista de espera" y añadir la opción "Dar entrada a quien está en lista de espera" que, en vez de crear una ficha nueva, cierra la de lista de espera y crea la entrada con la butaca del Excel. Se sigue sin deduplicar por email/teléfono/DNI y la protección de butacas (zona + fila + butaca) no cambia.
3. Comprobar después: 87 entradas con QR y butaca, 0 butacas dobles, 0 fichas en lista de espera de esas personas, y que el envío "aceptado pendiente de envío" no les manda nada de lista de espera.

## Detalles técnicos
- Sesión 89216f40-2943-496d-b7c2-f2116bbcba2a; lote lista de espera f1b3c47b; refuerzo previo 14564ec4 (36 filas).
- Paso 1: importación normal (report_only) + UPDATE de event_participants status lista_espera → cancelado_figurarte para person match por nombre+apellido normalizados en la sesión, con log_audit.
- Paso 2: nuevo bloque en import-duplicates (existing status lista_espera) y acción por fila `promote_waitlist` en import-commit.server.ts, con test.
