# Avisos de reservas

Los productos en estado `RESERVA` pueden tener una `reservationReleaseDate`.
Es una fecha de calendario de lanzamiento, no una fecha confirmada de entrega.

`ReservationRemindersService` revisa las reservas cada día a las 09:00 de
`Europe/Madrid`. Usa las mismas variables SMTP, `MAIL_FROM` y `MAIL_TO` que los
avisos de devoluciones. El backend debe estar ejecutándose a esa hora.

- El aviso se envía 20 días antes del lanzamiento.
- Si se registra tarde o una revisión no se ejecuta, el aviso pendiente se
  recupera en la siguiente revisión, hasta el propio día de lanzamiento.
- No se envían avisos de productos que hayan salido del estado `RESERVA`,
  no tengan fecha, hayan pasado su lanzamiento o ya tengan un aviso registrado.
- Al cambiar o borrar la fecha se reinicia el registro del aviso.
- Una reserva reclamada por otra ejecución no vuelve a enviarse. Los fallos de
  correo se dejan pendientes para la siguiente revisión diaria.
- La fecha se conserva si cambia el estado. No se cambia el estado del producto
  automáticamente al llegar al lanzamiento.

La migración `20261103150000_add_reservation_release_date` añade dos campos
opcionales, sin asignar fechas a las reservas existentes. Debe aplicarse antes
de publicar el backend actualizado:

```sh
npx prisma migrate deploy
npx prisma generate
npm run build
```

Pruebas sin envío real de correo:

```sh
npm test -- --runInBand products.service.spec.ts reservation-reminders.service.spec.ts
```
