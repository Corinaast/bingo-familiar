# Bingo Familiar

Bingo en línea para jugar en familia, cada quien desde su teléfono. Sala de espera con animalitos, partidas individuales o por equipos, turnos con premios y figuras, y un panel para la coordinadora.

## Ponerlo en marcha

1. Crea un proyecto en [Supabase](https://supabase.com) y ejecuta `supabase/esquema.sql` en **SQL Editor**.
2. Copia la URL del proyecto y la clave pública (publishable) en `public/config.js`. Nunca pongas ahí la clave secreta.
3. Sube los cambios a `main`: GitHub Pages publica la página.

## En la PC

- `iniciar.bat` enciende una versión local con su propia base de datos.
- `npm test` comprueba las reglas del juego.

El sorteo, los cartones y los ganadores se resuelven en la base de datos. La app no cobra ni mueve dinero.

Ilustraciones: Fluent Emoji de Microsoft, licencia MIT.
