# Limpieza técnica diaria y revisión de rendimiento

## Qué se hará

Programar una única limpieza técnica diaria a las **03:19 UTC (04:19 en Sevilla)**, fuera del horario de uso:

- Borrar las respuestas HTTP internas de `net._http_response` con más de **24 horas**. Son resultados técnicos de llamadas automáticas; la aplicación no los consulta.
- Borrar el historial de ejecuciones de `cron.job_run_details` con más de **3 días**. Conservamos los últimos días para diagnosticar fallos de importaciones y envíos.
- Limitar el borrado del historial acumulado a **20.000 filas por día**, ordenadas de más antiguas a más recientes, para no provocar otro pico de escritura. El trabajo diario irá reduciendo el atraso y después solo mantendrá la retención.
- No borrar comunicaciones, importaciones, fichas, entradas, QR, accesos ni auditoría. Tampoco archivar sesiones automáticamente.

La limpieza se ejecuta una vez al día; su carga es despreciable frente a la tarea actual que se ejecuta cada minuto. Al ser solo una tarea SQL, no hace falta publicar la aplicación.

## Situación comprobada

- Ahora la base responde: memoria al 59 %, disco al 38 %, 13 de 60 conexiones y ningún reinicio desde la recuperación.
- El aviso de entrada/salida de disco de las 17:12 UTC es histórico; no demuestra que siga habiendo presión ahora.
- `net._http_response` quedó en unos 80 KB tras la limpieza. A las 22:08 UTC tenía 12 respuestas nuevas, generadas entre las 21:57 y las 22:08 por la tarea por minuto.
- `cron.job_run_details` ocupa unos **171 MB**, con 233.216 ejecuciones; **228.898 tienen más de tres días**. Es el siguiente bloque técnico claro que se puede limpiar.
- La mayor tabla de la aplicación sigue siendo `communication_logs`, con unos **149 MB**. Las consultas lentas registradas se concentran en Comunicaciones y en recuentos/paginación de participantes y accesos; algunas tardan entre 3 y 8 segundos.
- La tarea por minuto sigue siendo necesaria para reanudar importaciones y envíos con poca demora. No se cambiará su frecuencia antes de la grabación del 17.

## Verificación

1. Crear la tarea diaria y comprobar que queda activa con el horario previsto.
2. Ejecutar una primera pasada controlada y medir cuántas filas técnicas elimina.
3. Confirmar que se conservan las ejecuciones recientes y que las tablas de la aplicación mantienen sus recuentos.
4. Al día siguiente, revisar tamaño, memoria y disco y comprobar que la tarea por minuto sigue funcionando.
5. No programar `VACUUM FULL`: bloquea tablas. El mantenimiento normal de PostgreSQL recuperará el espacio reutilizable; cualquier compactación se hará manualmente, fuera de horario y con confirmación.

## Qué más puede mejorar el rendimiento

Después de la limpieza, atacar solo lo que siga apareciendo en las mediciones:

1. **Comunicaciones:** revisar el plan de las consultas con filtros por estado, evento y metadatos; añadir un índice específico o simplificar la consulta solo si la medición lo justifica. Un índice acelera lecturas, pero ocupa espacio y encarece ligeramente las escrituras.
2. **Participantes y accesos:** «participantes» son las personas inscritas y «accesos» son los registros de entrada por puerta. Algunas pantallas vuelven a contar miles de fichas cada vez que se abre una página o se cambia de tramo. Eso puede notarse como esperas, indicadores de carga o listados que tardan varios segundos en actualizarse. La mejora consiste en pedir esos totales solo cuando hagan falta y mantener la paginación ordenada. No cambia lo que ve el equipo ni lo que puede hacer: mismas personas, mismos totales, mismos QR y mismo control de acceso, pero con menos espera. Tampoco borra historial de entradas.
3. **Tarea por minuto:** después del 17, valorar que las comprobaciones en vacío sean menos frecuentes o se activen al encolar trabajo, conservando la reanudación automática y sin retrasar los envíos.
4. **Datos históricos:** mantener como proyecto separado el archivo restaurable de sesiones antiguas ya aprobado; no forma parte de esta limpieza automática.

No se propone ampliar la instancia con las métricas actuales. Si vuelve a haber lentitud con memoria, conexiones o disco bajo presión de forma continuada, se medirá de nuevo antes de valorar Mini.

## Detalles técnicos

- Una sola tarea `pg_cron`, `technical-logs-daily-cleanup`, con la expresión `19 3 * * *`.
- Borrado SQL acotado e idempotente: usar `runid` para seleccionar como máximo 20.000 ejecuciones antiguas y `created < now() - interval '24 hours'` para las respuestas HTTP.
- La tabla de respuestas ya tiene índice por `created`; no se añaden índices ni se modifica el esquema interno de PostgreSQL.
- Registrar en la revisión los recuentos antes y después, sin copiar el contenido de las respuestas HTTP ni datos personales.
