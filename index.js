const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { WebcastPushConnection } = require('tiktok-live-connector');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// 1. LISTA DE CLIENTES Y SU CLAVE DE ACCESO
// Para dar acceso a un cliente, agrega: "nombreSala": "claveSecreta"
// Para quitar acceso (si no pagó), borra su línea y guarda en GitHub.
const licenciasActivas = {
  demo: '1234',
  carlos: 'carlos2026',
  chio: 'chio2026'
};

// 2. PREGUNTAS DE LA TRIVIA
const preguntasBase = [
  { p: '¿Cuál es el planeta más grande del sistema solar?', r: 'jupiter' },
  { p: '¿En qué país se encuentra la Torre Eiffel?', r: 'francia' },
  { p: '¿Cuántos lados tiene un hexágono?', r: '6' },
  { p: '¿Cuál es el océano más grande del mundo?', r: 'pacifico' },
  { p: '¿Cuántos días tiene un año bisiesto?', r: '366' }
];

// Estado independiente para cada sala
const salas = {};

function limpiarTexto(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function obtenerSala(salaId) {
  if (!salas[salaId]) {
    salas[salaId] = {
      indicePregunta: 0,
      puntuaciones: {},
      tiktokConn: null,
      usuarioActual: ''
    };
  }
  return salas[salaId];
}

app.get('/sala/:salaId', (req, res) => {
  const { salaId } = req.params;
  const { clave } = req.query;

  if (!licenciasActivas[salaId] || licenciasActivas[salaId] !== clave) {
    return res.status(403).send(`
      <html>
        <body style="background:#0f172a;color:#fff;font-family:sans-serif;text-align:center;padding:60px;">
          <h2>⛔ Acceso denegado o licencia vencida</h2>
          <p>Verifica tu enlace o clave de acceso con el administrador.</p>
        </body>
      </html>
    `);
  }

  res.send(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" />
      <title>Trivia TikTok Live - Sala ${salaId}</title>
      <script src="/socket.io/socket.io.js"></script>
      <style>
        body {
          background: #0f172a;
          color: #f8fafc;
          font-family: system-ui, -apple-system, sans-serif;
          margin: 0;
          padding: 20px;
          text-align: center;
        }
        .card {
          max-width: 520px;
          margin: 16px auto;
          background: #1e293b;
          border-radius: 14px;
          padding: 20px;
          box-shadow: 0 10px 25px rgba(0,0,0,0.35);
        }
        input {
          width: 70%;
          padding: 10px 12px;
          border-radius: 8px;
          border: none;
          font-size: 15px;
          margin-bottom: 10px;
        }
        button {
          padding: 10px 16px;
          border: none;
          border-radius: 8px;
          font-weight: bold;
          cursor: pointer;
          font-size: 15px;
        }
        .btn-red { background: #ef4444; color: #fff; }
        .btn-cyan { background: #06b6d4; color: #0f172a; margin-top: 10px; }
        .pregunta { font-size: 22px; color: #38bdf8; margin: 14px 0; }
        .estado { margin-top: 8px; font-weight: bold; color: #facc15; }
        ul { list-style: none; padding: 0; text-align: left; }
        li {
          background: #0f172a;
          margin: 6px 0;
          padding: 10px 14px;
          border-radius: 8px;
          display: flex;
          justify-content: space-between;
        }
      </style>
    </head>
    <body>
      <h1>🎮 Trivia TikTok Live</h1>
      <p style="color:#94a3b8;">Sala: <strong>${salaId}</strong></p>

      <div class="card">
        <input id="usuario" type="text" placeholder="Usuario de TikTok (sin @)" />
        <br />
        <button class="btn-red" onclick="conectar()">Conectar Live</button>
        <div id="estado" class="estado">Desconectado</div>
      </div>

      <div class="card">
        <div>Pregunta actual:</div>
        <div id="pregunta" class="pregunta">Cargando...</div>
        <button class="btn-cyan" onclick="siguientePregunta()">Siguiente Pregunta</button>
        <div id="acierto" class="estado"></div>
      </div>

      <div class="card">
        <h3>🏆 Tabla de Puntos</h3>
        <ul id="ranking"></ul>
      </div>

      <script>
        const socket = io({
          query: { salaId: "${salaId}", clave: "${clave}" }
        });

        function conectar() {
          const user = document.getElementById('usuario').value.trim().replace(/^@/, '');
          if (!user) return alert('Escribe un usuario de TikTok');
          socket.emit('conectar_tiktok', user);
        }

        function siguientePregunta() {
          socket.emit('siguiente_pregunta');
        }

        socket.on('estado_tiktok', (msg) => {
          document.getElementById('estado').textContent = msg;
        });

        socket.on('pregunta', (preg) => {
          document.getElementById('pregunta').textContent = preg.p;
          document.getElementById('acierto').textContent = '';
        });

        socket.on('acierto', ({ usuario }) => {
          document.getElementById('acierto').textContent = '✅ ¡Punto para @' + usuario + '!';
        });

        socket.on('ranking', (puntuaciones) => {
          const lista = document.getElementById('ranking');
          lista.innerHTML = '';
          const orden = Object.entries(puntuaciones).sort((a, b) => b[1] - a[1]);
          for (const [user, pts] of orden) {
            const li = document.createElement('li');
            li.innerHTML = '<span>@' + user + '</span><strong>' + pts + ' pts</strong>';
            lista.appendChild(li);
          }
        });
      </script>
    </body>
    </html>
  `);
});

app.get('/', (req, res) => {
  res.send(`
    <html>
      <body style="background:#0f172a;color:#f8fafc;font-family:sans-serif;text-align:center;padding:50px;">
        <h2>🎮 Servidor Trivia TikTok Live</h2>
        <p>Usa tu enlace de sala con clave:</p>
        <code>/sala/demo?clave=1234</code>
      </body>
    </html>
  `);
});

io.on('connection', (socket) => {
  const { salaId, clave } = socket.handshake.query || {};

  if (!salaId || !licenciasActivas[salaId] || licenciasActivas[salaId] !== clave) {
    socket.disconnect(true);
    return;
  }

  socket.join(salaId);
  const sala = obtenerSala(salaId);

  socket.emit('pregunta', preguntasBase[sala.indicePregunta]);
  socket.emit('ranking', sala.puntuaciones);
  socket.emit('estado_tiktok', sala.usuarioActual ? `Conectado a @${sala.usuarioActual}` : 'Desconectado');

  socket.on('siguiente_pregunta', () => {
    sala.indicePregunta = (sala.indicePregunta + 1) % preguntasBase.length;
    io.to(salaId).emit('pregunta', preguntasBase[sala.indicePregunta]);
  });

  socket.on('conectar_tiktok', async (username) => {
    const limpio = String(username || '').trim().replace(/^@/, '');
    if (!limpio) return;

    if (sala.tiktokConn) {
      try {
        await sala.tiktokConn.disconnect();
      } catch (_) {}
      sala.tiktokConn = null;
    }

    io.to(salaId).emit('estado_tiktok', `Conectando a @${limpio}...`);

    const conn = new WebcastPushConnection(limpio, {
      enableExtendedGiftInfo: false
    });

    conn.connect()
      .then(() => {
        sala.tiktokConn = conn;
        sala.usuarioActual = limpio;
        io.to(salaId).emit('estado_tiktok', `🟢 Conectado a @${limpio}`);
      })
      .catch(() => {
        io.to(salaId).emit('estado_tiktok', '❌ Error: ¿Estás en vivo ahora?');
      });

    conn.on('chat', (data) => {
      const comentario = limpiarTexto(data && data.comment);
      const correcta = limpiarTexto(preguntasBase[sala.indicePregunta].r);

      if (correcta && comentario.includes(correcta)) {
        const usuario = (data && data.uniqueId) || 'jugador';
        sala.puntuaciones[usuario] = (sala.puntuaciones[usuario] || 0) + 1;

        io.to(salaId).emit('acierto', { usuario });
        io.to(salaId).emit('ranking', sala.puntuaciones);

        sala.indicePregunta = (sala.indicePregunta + 1) % preguntasBase.length;
        setTimeout(() => {
          io.to(salaId).emit('pregunta', preguntasBase[sala.indicePregunta]);
        }, 2000);
      }
    });
  });
});

server.listen(PORT, () => {
  console.log(`Servidor corriendo en el puerto ${PORT}`);
});
