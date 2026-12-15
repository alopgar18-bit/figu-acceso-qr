# Importaciones con informe de posibles duplicados

- [x] Permitir inscripciones repetidas sin fusionar personas ni sobrescribir sus butacas.
- [x] Mostrar y descargar un informe resumen de coincidencias para revisión.
- [x] Conservar la protección por zona completa, fila y butaca, y los reintentos seguros.
- [x] Comprobar reglas y flujo de importación sin alterar asistentes reales.

# Lista de espera del 10 de diciembre

- [x] Casillas del importador: no añadir a lista de espera a quien ya tiene entrada; una ficha por persona repetida.
- [x] Lote 20d0bc15 completado: 1.755 filas y 0 errores; cerradas 62 fichas de espera con entrada y 238 repetidas. Quedan 1.455 fichas únicas.
- [x] Comprobar entradas, butacas y QR intactos, sin butacas dobles, y entregar Excel de las 300 fichas cerradas. Las 666 entradas previas se conservan salvo una cancelación del propio asistente durante la revisión: quedan 665; huella anterior reconstruida idéntica y QR sin cambios.
- [ ] Publicar las casillas nuevas del importador para que estén disponibles en figurarte.app (pendiente de publicación por el usuario).

# Reasignar butacas canceladas con la lista de espera

- [x] Excel de propuesta para el 10 de diciembre entregado (60 butacas libres, 60 propuestas).
- [x] Pantalla «Reasignar canceladas» en cada sesión: propuesta, selección, cambio de persona, reservas, exportación y paso al envío de entradas.
- [x] Comprobada de principio a fin con datos de prueba aislados (ya borrados) y en la sesión real sin aplicar.
- [ ] Publicar para usarla en figurarte.app (pendiente del usuario); después, aplicar y enviar desde la pantalla.
- [ ] Tras publicar: comprobar que el control de acceso y una entrada con QR abren con normalidad.

# Rendimiento de la base y archivo de sesiones

- [x] Reiniciar el backend y comprobar una entrada real en figurarte.app.
- [x] Vaciar las respuestas caducadas de la tarea por minuto (201 MB; la base pasa de 645 a 444 MB).
- [x] La tarea por minuto deja de procesar cinco trabajos vacíos en cada ejecución (pendiente de publicar).
- [ ] Vigilar memoria y disco el 16 de diciembre; si sigue justa, proponer ampliar a Mini para la grabación.
- [ ] Después del 17: limpiar el historial de ejecuciones (163 MB desde julio) y dejar una limpieza periódica de ambas tablas técnicas.
- [ ] Después del 17: pantalla «Archivo de sesiones» según el plan aprobado (copia, verificación, liberar espacio, restaurar).
