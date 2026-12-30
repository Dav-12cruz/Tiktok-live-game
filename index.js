const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const { WebcastPushConnection } = require('tiktok-live-connector');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// Lista de preguntas para la Trivia
const preguntas = [
  { p: "¿Cuál es el planeta más grande del sistema solar?", r: "jupiter" },
  { p: "¿En qué país se encuentra la Torre Eiffel?", r: "francia" },
  { p: "¿Cuántos lados tiene un hexágono?", r: "6" },
  { p: "¿Cuál es el océano más grande del mundo?", r: "pacifico" },
  { p: "¿De qué color es el caballo blanco de Napoleón?", r: "blanco" }
];

let indicePregunta = 0;
let puntuaciones = {};
let tiktokConnection = null;

// Función para quitar acentos y pasar a minúsculas (facilita comparar respuestas)
function limpiarTexto(texto) {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

// Interfaz web integrada
app.get('/', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Trivia TikTok Live</title>
      <style>
        body { font-family: system-ui, sans-serif; background: #121212; color: #fff; text-align: center; padding: 20px; }
        .card { background: #1e1e1e; border-radius: 12px; padding: 20px; max-width: 500px; margin: 20px auto; box-shadow: 0 4px 10px rgba(0,0,0,0.5); }
        input, button { padding: 10px; border-radius: 8px; border: none; font-size: 16px; margin: 5px; }
        button { background: #fe2c55; color: white; cursor: pointer; font-weight: bold; }
        button.sec { background: #25f4ee; color: #000; }
        #pregunta { font-size: 22px; margin: 20px 0; color: #25f4ee; }
        #ganador { font-size: 18px; color: #4caf50; min-height: 24px; }
        ul { list-style: none; padding: 0; text-align: left; }
        li { background: #2c2c2c; margin: 5px 0; padding: 8px 12px; border-radius: 6px; display: flex; justify-content: space-between; }
      </style>
    </head>
    <body>
      <h1>🎮 Trivia TikTok Live</h1>
      <div class="card">
        <input type="text" id="username" placeholder="Tu usuario de TikTok (sin @)">
        <button onclick="conectar()">Conectar Live</button>
        <p id="estado" style="color: #aaa;">Desconectado</p>
      </div>

      <div class="card">
        <h3>Pregunta actual:</h3>
        <div id="pregunta">Cargando...</div>
        <div id="ganador"></div>
        <button class="sec" onclick="siguiente()">Siguiente Pregunta</button>
      </div>

      <div class="card">
        <h3>🏆 Tabla de Puntos</h3>
        <ul id="ranking"></ul>
      </div>

      <script src="/socket.io/socket.io.js"></script>
      <script>
        const socket = io();
        
        function conectar() {
          const user = document.getElementById('username').value.trim();
          if(user) socket.emit('conectarTikTok', user);
        }

        function siguiente() {
          socket.emit('siguientePregunta');
        }

        socket.on('estado', (msg) => {
          document.getElementById('estado').innerText = msg;
        });

        socket.on('pregunta', (texto) => {
          document.getElementById('pregunta').innerText = texto;
          document.getElementById('ganador').innerText = '';
        });

        socket.on('acierto', (data) => {
          document.getElementById('ganador').innerText = '¡' + data.usuario + ' acertó! (+1 pt)';
        });

        socket.on('ranking', (puntos) => {
          const ul = document.getElementById('ranking');
          ul.innerHTML = '';
          const ordenados = Object.entries(puntos).sort((a, b) => b[1] - a[1]).slice(0, 10);
          ordenados.forEach(([user, pts]) => {
            const li = document.createElement('li');
            li.innerHTML = '<span>@' + user + '</span><strong>' + pts + ' pts</strong>';
            ul.appendChild(li);
          });
        });
      </script>
    </body>
    </html>
  `);
});

// Comunicación en tiempo real
io.on('connection', (socket) => {
  socket.emit('pregunta', preguntas[indicePregunta].p);
  socket.emit('ranking', puntuaciones);

  socket.on('siguientePregunta', () => {
    indicePregunta = (indicePregunta + 1) % preguntas.length;
    io.emit('pregunta', preguntas[indicePregunta].p);
  });

  socket.on('conectarTikTok', (username) => {
    if (tiktokConnection) {
      tiktokConnection.disconnect();
    }

    io.emit('estado', `Conectando a @${username}...`);
    tiktokConnection = new WebcastPushConnection(username);

    tiktokConnection.connect().then(state => {
      io.emit('estado', `✅ Conectado al Live de @${username}`);
    }).catch(err => {
      io.emit('estado', `❌ Error: ¿Estás en vivo ahora?`);
      console.error('Error TikTok:', err);
    });

    // Escuchar comentarios del chat
    tiktokConnection.on('chat', (data) => {
      const comentario = limpiarTexto(data.comment);
      const respuestaCorrecta = limpiarTexto(preguntas[indicePregunta].r);

      if (comentario.includes(respuestaCorrecta)) {
        const usuario = data.uniqueId;
        puntuaciones[usuario] = (puntuaciones[usuario] || 0) + 1;
        
        io.emit('acierto', { usuario });
        io.emit('ranking', puntuaciones);

        // Pasar a la siguiente pregunta automáticamente tras 2 segundos
        indicePregunta = (indicePregunta + 1) % preguntas.length;
        setTimeout(() => {
          io.emit('pregunta', preguntas[indicePregunta].p);
        }, 2000);
      }
    });
  })
});

server.listen(PORT, () => {
  console.log(`Servidor corriendo en el puerto ${PORT}`);
});
