# Archivo de sesiones antiguas (copia restaurable y liberación de espacio)

## Qué se consigue

Una pantalla de administración desde la que eliges tú qué sesiones pasadas archivar. Archivar significa: guardar una copia completa y compacta de la sesión en el almacenamiento privado, comprobar que la copia es correcta y, solo entonces y con tu confirmación, sacar esos datos de la base principal. La sesión se puede restaurar más adelante tal como estaba, con las mismas butacas, enlaces y QR.

Nada se archiva ni se borra de forma automática.

## Situación comprobada

- Las tablas principales suman unos 285 MB; las comunicaciones ocupan unos 142 MB (unas 54.500 filas). Es la mayor fuente de ahorro.
- El aviso registrado hoy (17:12 UTC) es de entrada/salida de disco, no de disco lleno. Archivar reduce datos y trabajo de lectura, pero no garantiza por sí solo que desaparezcan los picos.
- Ahora mismo la base vuelve a no responder a las consultas, así que no he podido medir cuánto ocupa cada sesión. Esa medición es el primer paso.
- El «archivado» actual solo oculta comunicaciones; no libera espacio.
- Borrar hoy una sesión arrastra fichas, entradas y accesos, pero deja sueltos sus lotes de importación, comunicaciones, incidencias y butacas liberadas. Por eso no se reutiliza ese borrado.
- La pantalla «Reasignar canceladas» calcula la prioridad con el historial de cada persona en sesiones anteriores. Si esas sesiones se archivan sin más, se perdería esa antigüedad.

## Antes del 17 de diciembre (sin coste)

1. Reiniciar el backend: ahora mismo no responde a las consultas. Supone unos minutos sin servicio.
2. Comprobar que vuelve a responder: abrir una entrada real con su QR y el control de acceso.
3. Leer las consultas más pesadas y el estado de memoria y disco, para confirmar qué provoca el exceso de lecturas y escrituras. La causa aún no está confirmada.
4. Corregir solo lo que tenga una causa clara y bajo riesgo (un índice que falte, una pantalla que lea tablas enteras, una tarea por minuto que trabaje de más). Sin tocar inscripción, entradas ni acceso.
5. Medir si hay datos de trabajo ya inútiles (restos de importaciones terminadas) y proponerte su limpieza antes de borrar nada.
6. Si después de esto la base sigue justa, te propondré de nuevo ampliar a Mini para la grabación; se puede volver a bajar después.

## Después del 17 de diciembre: archivo de sesiones

1. Partir de una base estable: sin ella no se puede copiar ni verificar nada.
2. Medir por sesión cuántas fichas, entradas, comunicaciones y lotes tiene, para que la pantalla muestre el ahorro estimado de cada candidata.
3. Guardar un resumen mínimo del historial antes de archivar: por persona y sesión, si estuvo en lista de espera, si tuvo entrada, si asistió o canceló. Así la reasignación de canceladas mantiene las prioridades aunque la sesión esté archivada.
4. Pantalla «Archivo de sesiones» (solo administradores), con tres acciones por sesión:
   - Crear copia: exporta la sesión por partes al almacenamiento privado, sin tocar nada.
   - Verificar copia: relee los archivos y compara el número de filas y una huella de cada tabla con la base. Sin verificación correcta no se habilita el siguiente botón.
   - Liberar espacio: diálogo de acción peligrosa en el que hay que escribir el nombre de la sesión. Elimina los datos de la sesión de la base principal y la deja marcada como «Archivada».
5. Restaurar: desde la misma pantalla, vuelve a cargar la copia por partes con los mismos identificadores, comprueba los totales y quita la marca de archivada. Se puede repetir sin duplicar si se interrumpe.
6. Prueba completa con una sesión ficticia antes de usarlo con datos reales: archivar, liberar, restaurar y comparar que la huella final es idéntica a la inicial. Después, la primera sesión real se archiva contigo delante.
7. Compactar las tablas para que el espacio liberado se devuelva de verdad. Esta operación bloquea las tablas unos minutos, así que se hace en horario sin actividad y nunca cerca de una grabación.

## Qué se archiva y qué se queda

Se archiva y se libera, por sesión: fichas de participantes, acompañantes, entradas y QR, accesos registrados, comunicaciones, lotes de importación con sus filas, envíos de formulario, incidencias, butacas liberadas, ajustes de butacas y propuestas de asignación.

Se queda en la base principal: la sesión (una fila marcada como archivada), el evento, el plano del teatro, las plantillas, los formularios, la auditoría y las personas. Los consentimientos de imagen se quedan también: son la prueba legal y ocupan poco.

Mientras una sesión está archivada: sus enlaces de entrada no abren, no aparece en informes ni en envíos, y en las listas se ve como «Archivada».

## Precauciones

- No se toca nada hasta después de la grabación del 17 de diciembre.
- Solo se ofrecen como candidatas las sesiones ya terminadas; las futuras y la del día no se pueden archivar.
- Las copias diarias automáticas de la base duran unos 14 días y no incluyen el almacenamiento. La copia de archivo es, pasado ese plazo, la única; por eso la verificación es obligatoria antes de liberar y recomiendo descargar además cada copia a vuestro equipo.

## Detalles técnicos

- Bucket privado `session-archives`, sin acceso público; lectura y escritura solo desde funciones de servidor con comprobación de rol admin.
- Formato: un archivo JSON comprimido por tabla y tramo (unas 1.000 filas), más un `manifest.json` con versión de esquema, recuento y huella por tabla y fecha.
- Proceso por tramos con una petición por tramo (navegador abierto o el tick por minuto), igual que las importaciones, para no superar los límites del servidor.
- Migración aditiva: columnas `archived_at` y `archive_path` en `event_sessions`; tabla `session_archive_jobs` para el progreso; tabla `participation_history` (clave de nombre, sesión, resultado) y adaptación de `waitlist_reassign_history` para sumarla.
- Borrado en una función de base de datos por tramos y en orden de dependencias (comunicaciones, accesos, entradas, acompañantes, filas y lotes de importación, envíos de formulario, incidencias, butacas liberadas, fichas), que se niega a ejecutarse si no hay verificación correcta registrada.
- Restauración en orden inverso con `on conflict do nothing`; si una persona fue anonimizada entretanto, se respeta la anonimización.
- Vistas y contadores (informes, panel, envío masivo, páginas públicas `/c`, `/t`) excluyen o avisan de sesiones archivadas.
- Módulo puro con pruebas para el orden de tablas, el manifiesto y la comparación de huellas; auditoría `session.archive.*` en cada paso.
- Compactación con `VACUUM FULL` tabla a tabla, lanzada manualmente.

## Ideas opcionales

- Primera fase reducida: archivar solo las comunicaciones de sesiones pasadas (la mitad del volumen) y dejar el resto para después.
- Botón para descargar la copia de una sesión como un único archivo.
