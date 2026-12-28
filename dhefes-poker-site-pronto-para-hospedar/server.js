'use strict';

const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Database = require('better-sqlite3');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET = process.env.JWT_SECRET;
const STARTING_CHIPS = Number(process.env.STARTING_CHIPS || 10000);
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('Configure JWT_SECRET com pelo menos 32 caracteres no ambiente.');
  process.exit(1);
}

const dataDir = path.join(__dirname, 'data');
fs.mkdirSync(dataDir, { recursive: true });
const db = new Database(path.join(dataDir, 'dhefes.sqlite'));
db.pragma('journal_mode = WAL');
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    chips INTEGER NOT NULL DEFAULT ${STARTING_CHIPS},
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);
const findUser = db.prepare('SELECT id, username, password_hash, chips FROM users WHERE username = ?');
const insertUser = db.prepare('INSERT INTO users (username, password_hash, chips) VALUES (?, ?, ?)');
const publicUser = db.prepare('SELECT id, username, chips FROM users WHERE id = ?');
const updateChips = db.prepare('UPDATE users SET chips = ? WHERE id = ?');

const app = express();
app.disable('x-powered-by');
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '10kb' }));
app.use('/api/', rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }));
app.use(express.static(path.join(__dirname, 'public')));

function issueToken(user) {
  return jwt.sign({ sub: user.id, username: user.username }, JWT_SECRET, { expiresIn: '12h', issuer: 'dhefes-poker' });
}
function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  try {
    req.user = jwt.verify(token, JWT_SECRET, { issuer: 'dhefes-poker' });
    next();
  } catch {
    res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
}
app.post('/api/register', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  if (!/^[A-Za-z0-9_]{3,18}$/.test(username)) return res.status(400).json({ error: 'Usuário: 3–18 caracteres, letras, números ou _.' });
  if (password.length < 10 || password.length > 72) return res.status(400).json({ error: 'A senha deve ter entre 10 e 72 caracteres.' });
  try {
    const hash = await bcrypt.hash(password, 12);
    const info = insertUser.run(username, hash, STARTING_CHIPS);
    const user = publicUser.get(info.lastInsertRowid);
    res.status(201).json({ token: issueToken(user), user });
  } catch (e) {
    if (String(e.code).includes('SQLITE_CONSTRAINT')) return res.status(409).json({ error: 'Esse usuário já existe.' });
    res.status(500).json({ error: 'Não foi possível criar a conta.' });
  }
});
app.post('/api/login', async (req, res) => {
  const username = String(req.body.username || '').trim();
  const password = String(req.body.password || '');
  const user = findUser.get(username);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
  const safe = publicUser.get(user.id);
  res.json({ token: issueToken(safe), user: safe });
});
app.get('/api/me', auth, (req, res) => {
  const user = publicUser.get(Number(req.user.sub));
  if (!user) return res.status(401).json({ error: 'Conta não encontrada.' });
  res.json({ user });
});

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: false }, maxHttpBufferSize: 1e5 });
const rooms = new Map();
const socketUsers = new Map();

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth && socket.handshake.auth.token;
    const payload = jwt.verify(token, JWT_SECRET, { issuer: 'dhefes-poker' });
    const user = publicUser.get(Number(payload.sub));
    if (!user) return next(new Error('Conta não encontrada.'));
    socket.user = user;
    next();
  } catch { next(new Error('Autenticação necessária.')); }
});

function freshDeck() {
  const suits = ['♠', '♥', '♦', '♣'];
  const deck = [];
  for (const suit of suits) for (let rank = 2; rank <= 14; rank++) deck.push({ rank, suit });
  // Fisher–Yates com CSPRNG do servidor; cartas nunca são escolhidas pelo cliente.
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}
function safeRoom(room) {
  return {
    id: room.id,
    name: room.name,
    players: [...room.players.values()].map(p => ({
      username: p.username, chips: p.chips, connected: p.connected,
      cards: room.started && (p.id === room.currentPlayerId) ? p.cards : undefined
    })),
    started: room.started,
    community: room.community,
    pot: room.pot,
    status: room.status,
    currentPlayer: room.currentPlayerId ? room.players.get(room.currentPlayerId)?.username : null
  };
}
function broadcast(room) { io.to(room.id).emit('room:update', safeRoom(room)); }
function getRoom(socket) {
  const id = socket.data.roomId;
  return id ? rooms.get(id) : null;
}
function leaveRoom(socket) {
  const room = getRoom(socket);
  if (!room) return;
  room.players.delete(socket.user.id);
  socket.leave(room.id);
  socket.data.roomId = null;
  if (room.players.size === 0) rooms.delete(room.id);
  else broadcast(room);
}
io.on('connection', socket => {
  socketUsers.set(socket.id, socket.user.id);
  socket.emit('session:ready', { user: publicUser.get(socket.user.id) });

  socket.on('room:list', () => {
    socket.emit('room:list', [...rooms.values()].map(r => ({
      id: r.id, name: r.name, count: r.players.size, started: r.started
    })));
  });

  socket.on('room:create', ({ name } = {}) => {
    if (getRoom(socket)) leaveRoom(socket);
    const cleanName = String(name || 'Mesa Dhefes').trim().slice(0, 28) || 'Mesa Dhefes';
    const id = crypto.randomBytes(4).toString('hex').toUpperCase();
    const room = { id, name: cleanName, players: new Map(), started: false, deck: [], community: [], pot: 0, status: 'Aguardando jogadores', currentPlayerId: null };
    rooms.set(id, room);
    socket.join(id); socket.data.roomId = id;
    room.players.set(socket.user.id, { id: socket.user.id, username: socket.user.username, chips: publicUser.get(socket.user.id).chips, connected: true, cards: [] });
    broadcast(room);
    socket.emit('room:joined', { id });
  });

  socket.on('room:join', ({ id } = {}) => {
    const room = rooms.get(String(id || '').toUpperCase());
    if (!room) return socket.emit('app:error', 'Mesa não encontrada.');
    if (room.started) return socket.emit('app:error', 'Esta mão já começou. Aguarde a próxima.');
    if (room.players.size >= 6) return socket.emit('app:error', 'Mesa cheia (máximo de 6 jogadores).');
    if (getRoom(socket)) leaveRoom(socket);
    const user = publicUser.get(socket.user.id);
    room.players.set(user.id, { id: user.id, username: user.username, chips: user.chips, connected: true, cards: [] });
    socket.join(room.id); socket.data.roomId = room.id;
    broadcast(room); socket.emit('room:joined', { id: room.id });
  });

  socket.on('hand:start', () => {
    const room = getRoom(socket);
    if (!room) return socket.emit('app:error', 'Entre em uma mesa primeiro.');
    if (room.started) return socket.emit('app:error', 'A mão já está em andamento.');
    if (room.players.size < 2) return socket.emit('app:error', 'São necessários pelo menos 2 jogadores conectados.');
    const deck = freshDeck();
    room.deck = deck;
    room.community = [];
    room.pot = 0;
    for (const p of room.players.values()) {
      p.cards = [deck.pop(), deck.pop()];
      p.chips = publicUser.get(p.id).chips;
    }
    room.started = true;
    room.status = 'Pré-flop — demonstração';
    room.currentPlayerId = [...room.players.keys()][0];
    broadcast(room);
    // Cada jogador recebe somente as próprias cartas privadas.
    for (const p of room.players.values()) {
      const target = [...io.sockets.sockets.values()].find(s => s.user.id === p.id && s.data.roomId === room.id);
      if (target) target.emit('hand:private', { cards: p.cards });
    }
  });

  socket.on('hand:reveal', ({ street } = {}) => {
    const room = getRoom(socket);
    if (!room || !room.started) return socket.emit('app:error', 'Não há mão em andamento.');
    if (room.currentPlayerId !== socket.user.id) return socket.emit('app:error', 'Aguarde sua vez.');
    const steps = { flop: 3, turn: 1, river: 1 };
    if (!Object.prototype.hasOwnProperty.call(steps, street)) return;
    const count = steps[street];
    if (room.community.length + count > 5) return socket.emit('app:error', 'Todas as cartas comunitárias já foram reveladas.');
    for (let i = 0; i < count; i++) room.community.push(room.deck.pop());
    room.status = street.toUpperCase();
    const ids = [...room.players.keys()];
    const index = ids.indexOf(socket.user.id);
    room.currentPlayerId = ids[(index + 1) % ids.length];
    broadcast(room);
  });

  socket.on('room:leave', () => leaveRoom(socket));
  socket.on('disconnect', () => {
    const room = getRoom(socket);
    if (room && room.players.has(socket.user.id)) {
      room.players.get(socket.user.id).connected = false;
      broadcast(room);
    }
    socketUsers.delete(socket.id);
  });
});

server.listen(PORT, () => console.log(`Dhefes Poker disponível em http://localhost:${PORT}`));
