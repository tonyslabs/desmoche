<p align="center">
  <img src="landing/img/icon-192.png" alt="Desmoche" width="96" height="96">
</p>

<h1 align="center">Desmoche</h1>

<p align="center">
  El clásico juego de cartas de barrio, en línea: tríos, escaleras y mucho moche.<br>
  2 a 4 jugadores · contra la CPU o con tus amigos · web, Android, Windows y Linux.
</p>

<p align="center">
  <a href="https://desmochenic.drskxll.io"><b>Jugar en el navegador</b></a> ·
  <a href="https://github.com/tonyslabs/desmoche/releases/latest"><b>Descargar</b></a>
</p>

<p align="center">
  <img src="landing/img/game-clasico-wide.webp" alt="Tema Clásico: mesa y sillas de plástico bajo la noche azul" width="49%">
  <img src="landing/img/game-casino-wide.webp" alt="Tema Casino: fieltro verde, madera y mostaza" width="49%">
</p>

## Cómo se juega

1. **Arma tríos y escaleras.** 3 o 4 cartas del mismo número con colores intercalados, o 3 o más seguidas del mismo palo.
2. **Roba o agarra el descarte.** En tu turno robas del mazo, o tomas el descarte con «Me sirve» si te sirve. Luego sueltas una carta para pasar el turno.
3. **Baja juegos y pega cartas.** Puedes bajar tus juegos en cualquier momento de tu turno y pegarles cartas, también a los de tus rivales.
4. **Baja tus 10 cartas y gana.** Quien primero se queda sin cartas se lleva la partida.

**¿Y eso de «desmochar»?** Es reacomodar los juegos ya bajados en la mesa: mueves una carta de un juego a otro (o la cambias de lugar) siempre que todos queden válidos. Ahí está el ingenio.

## Características

- **Dos temas de mesa:** Clásico (noche azul) y Casino (fieltro verde y madera).
- **Ranking Mundial y de Amigos** con ligas: Bronce, Plata, Oro, Diamante y Leyenda.
- **Perfil y amigos:** avatar, estadísticas, lista de amigos y quién está en línea.
- **Tutorial guiado** contra la CPU, paso a paso.
- **Chat rápido** de mesa con mensajes cortos.
- **Salas con código** para jugar con amigos, o partida contra la CPU cuando quieras.
- **Login** con usuario y contraseña, y opcionalmente con Google.

## Capturas

<p align="center">
  <img src="landing/img/game-phone.webp" alt="Partida en el celular" width="23%">
  <img src="landing/img/tutorial-phone.webp" alt="Tutorial paso a paso" width="23%">
  <img src="landing/img/rank-phone.webp" alt="Ranking con podio" width="23%">
  <img src="landing/img/profile-phone.webp" alt="Perfil" width="23%">
</p>

<p align="center">
  <img src="landing/img/rank-wide.webp" alt="Ranking en escritorio" width="60%">
</p>

## Arquitectura

| Carpeta | Qué es |
|---|---|
| `backend/` | API y juego en tiempo real: **FastAPI**, WebSockets, SQLAlchemy + Alembic, JWT, Argon2. Motor de reglas y CPU en `backend/app/engine`. |
| `app/` | Cliente **Expo / React Native** (React 19): una sola base para web y Android. |
| `desktop/` | Ventana de escritorio (**Electron**) que carga el juego; instaladores para Windows y Linux. |
| `landing/` | Página estática de descargas (HTML/CSS/JS). |
| `deploy/` | Docker Compose y nginx para desplegar el juego y la landing. |
| `scripts/` | Entorno local, compilación del APK y empaquetado de versiones. |

## Empezar en local

Requisitos: Python 3.13, Node.js y npm.

```bash
# 1. Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt -r requirements-dev.txt
cp .env.example .env        # y rellena JWT_SECRET y ADMIN_TOKEN (ver el comentario del archivo)
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# 2. Cliente (web)
cd ../app
npm install
npx expo start --web
```

`scripts/dev-local.sh` levanta ambos con una base SQLite aislada y usuarios demo.

Los scripts y el compose de `deploy/` leen `TAILNET_IP` (la IP donde publicar los puertos de prueba; por defecto `127.0.0.1`). Expórtala en tu máquina y ponla en el `.env` del servidor.

### Variables de entorno

Todas están documentadas en [`backend/.env.example`](backend/.env.example). Las imprescindibles son `JWT_SECRET` y `ADMIN_TOKEN` (genéralas con `python -c "import secrets; print(secrets.token_urlsafe(48))"`). El login con Google queda desactivado mientras `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET` estén vacíos.

## Pruebas

```bash
cd backend && python -m pytest -q
```

La integración continua (GitHub Actions) corre esta suite en cada push a `develop` y `main`.

## Publicar una versión

Ver [`RELEASE.md`](RELEASE.md): APK firmado, instaladores de escritorio y despliegue de la landing.

## Licencia

[MIT](LICENSE). `app/LICENSE` es la licencia del andamiaje de Expo en el que se basa el cliente.
