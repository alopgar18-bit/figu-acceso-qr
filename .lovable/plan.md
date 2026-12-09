# Propuesta para cubrir las butacas canceladas del 10 de diciembre con la lista de espera

## Situación comprobada ahora mismo (Grabación 10 de Dic)

- 619 entradas activas, todas con butaca.
- 58 butacas libres por cancelaciones de los propios invitados, ninguna reocupada:
  - Anfiteatro "B": 18
  - Anfiteatro "C": 5
  - Patio de butacas "A": 8
  - Patio de butacas "B": 27
- 1.455 personas en lista de espera, todas del Excel "Envio_fuera de aforo_10 dic".
- Las butacas libres forman unos 14 huecos de dos o más juntas (dos de cuatro en Anfiteatro "B", dos de cuatro en la fila 18 de Patio "B", el resto parejas) y unas 25 butacas sueltas.

## Qué se sabe de la antigüedad

La lista de espera no trae fecha de inscripción, así que no se puede ordenar por día de solicitud. Hay dos datos reales que sí sirven:

- Cuántas grabaciones anteriores ha estado cada persona en lista de espera, y si alguna vez llegó a tener entrada. Hay 345 personas que ya se han quedado fuera dos o más veces sin haber entrado nunca (algunas hasta 8 y 11 veces).
- El orden en que aparecen en el Excel de lista de espera, como desempate.

## Criterios de la propuesta

1. Primero quien más veces se ha quedado en lista de espera sin haber tenido nunca entrada.
2. Después quien ha esperado otras veces pero ya asistió a alguna grabación.
3. Al final quienes cancelaron su entrada en grabaciones anteriores.
4. A igualdad, el orden del Excel.
5. Coherencia de invitados: las personas que se apuntaron juntas (mismo correo en la lista) se tratan como un grupo y se sientan en butacas contiguas de la misma fila. El grupo entra con la prioridad de su miembro más antiguo.
6. Un grupo nunca se parte: si no queda un hueco de su tamaño, pasa el siguiente y ese grupo queda primero en reservas. Las butacas sueltas se dan a personas que se apuntaron solas.
7. Una butaca, una persona: se vuelve a comprobar zona completa + fila + butaca antes de asignar.

## Pasos

1. Generar un Excel de propuesta, sin cambiar nada:
   - Hoja "Propuesta": las 58 butacas (zona, fila, butaca), quién la canceló, persona propuesta, teléfono, correo, con quién viene, veces en lista de espera, si ha asistido antes y motivo de la elección.
   - Hoja "Reservas": las siguientes 30 personas en orden, para ir cubriendo nuevas cancelaciones hasta mañana.
   - Hoja "Resumen": criterios aplicados y butacas que queden sin cubrir, si las hay.
2. Lo revisas y me dices si lo aplico tal cual o con cambios.
3. Solo con tu visto bueno: dar entrada a las personas propuestas con su butaca, enlace y QR, dejándolas listas para enviar. Su ficha deja de estar en lista de espera, así que no recibirán el mensaje de espera.
4. Comprobar que no hay butacas dobles ni se supera el aforo de 700, y pasarte el listado final.

No se envía ninguna comunicación: el envío de entradas lo lanzas tú filtrando por la sesión y "aceptado pendiente de envío".

## Pendiente de confirmar al revisar el Excel

- Se considera que dos butacas con números seguidos de la misma fila están juntas. Si en el teatro la numeración va por pares e impares, dímelo y rehago los huecos.
- Si por "invitados" te referías a otra cosa (por ejemplo, invitados de 16 Escalones frente a público general), indícalo: las 58 canceladas vienen todas del envío General.

## Detalles técnicos

- Sin cambios de código ni migraciones; solo lectura para el Excel y, tras el visto bueno, cambios de datos en `event_participants` y `tickets`.
- Antigüedad: sesiones distintas con estado `lista_espera` por nombre+apellido normalizados (misma regla de duplicados del proyecto), excluyendo la sesión actual; "tuvo entrada" con los estados `APPROVED_LIKE` y `no_presentado`.
- Butacas libres: `released_seats` de la sesión con `released_reason = cancelado_asistente` cuya clave `seat_physical_key` no esté en uso por una ficha activa.
- Aplicación igual que el refuerzo del 3 de diciembre: estado `aceptado_pendiente_envio`, zona/fila/butaca, ticket con QR, registro en `audit_logs`; el trigger `prevent_duplicate_seat` sigue como red de seguridad.
